import type { RecordingAnalysis } from '../engine/analysis';
import { falseRate } from '../engine/analysis';
import type { MeantScore, SessionInsight, TrendPoint } from '../engine/insight';
import type { SignalRecording } from '../engine/recording';
import type { FilterSettings, QualityTier } from '../engine/types';

/** What can be said about a session, the same for a stored recording and for the signal that is running now. */
export interface SessionFacts {
  name: string;
  origin: SignalRecording['origin'];
  running: boolean;
  unit: string;
  durationMs: number;
  samples: number;
  missing: number;
  interruptions: number;
  nominalHz: number;
  /** From the time stamps, or from the clock of this computer for a running device. Null: not measured. */
  timedHz: number | null;
  filters: FilterSettings;
  filtersAssumed: boolean;
  calibration: string;
  insight: SessionInsight;
  /** What became a command at the time. Null when the file does not say. */
  then: SessionInsight['counts'] | null;
  /** What the recognition finds in it now. Null for a running signal, which has only its own answers. */
  again: SessionInsight['counts'] | null;
  meant: { then: MeantScore | null; again: MeantScore | null } | null;
}

export const unitWord = (unit: 'uV' | 'counts' | 'unknown') => ({ uV: 'µV', counts: 'counts', unknown: '' })[unit];

export function factsOf(r: SignalRecording, a: RecordingAnalysis, calibration: string): SessionFacts {
  return {
    name: r.name,
    origin: r.origin,
    running: false,
    unit: unitWord(r.unit),
    durationMs: a.durationMs,
    samples: a.samples,
    missing: a.missing,
    interruptions: a.interruptions,
    nominalHz: r.sampleRateHz,
    timedHz: a.timedHz,
    filters: a.filters,
    filtersAssumed: a.filtersAssumed,
    calibration,
    insight: a.again,
    then: Object.values(a.notes.counts).some((c) => c.used + c.held > 0) ? a.notes.counts : null,
    again: a.again.counts,
    meant: a.meant,
  };
}

/** Seconds with enough samples to tell a flat input from a quiet one. */
const told = (trend: readonly TrendPoint[], hz: number) => trend.filter((p) => p.samples >= Math.min(10, hz / 2));

/** Part of the seconds in which a channel delivered changing values. */
export function available(f: SessionFacts): { h: number | null; v: number | null; seconds: number } {
  const seconds = told(f.insight.trend, f.nominalHz);
  if (seconds.length === 0) return { h: null, v: null, seconds: 0 };
  return { h: seconds.filter((p) => !p.flatH).length / seconds.length, v: seconds.filter((p) => !p.flatV).length / seconds.length, seconds: seconds.length };
}

export function qualityShare(f: SessionFacts): { of: Record<Exclude<QualityTier, 'none'>, number | null>; measured: number } {
  const s = f.insight.qualitySeconds();
  const measured = s.good + s.fair + s.poor;
  const part = (n: number) => (measured > 0 ? n / measured : null);
  return { of: { good: part(s.good), fair: part(s.fair), poor: part(s.poor) }, measured };
}

/** The value in the middle of all seconds. */
export function middleOf(f: SessionFacts, of: (p: TrendPoint) => number): number | null {
  const values = told(f.insight.trend, f.nominalHz).map(of).filter(Number.isFinite).sort((a, b) => a - b);
  return values.length ? values[values.length >> 1] : null;
}

export interface Finding {
  tone: 'ok' | 'warn' | 'info';
  text: string;
}

const share = (v: number) => `${(v * 100).toFixed(v > 0 && v < 0.01 ? 2 : 0)} %`;

/** What was found in the samples themselves. There is no overall mark: none was ever validated. */
export function findingsOf(f: SessionFacts): Finding[] {
  const out: Finding[] = [];
  const all = f.samples + f.missing;
  if (f.interruptions === 0 && f.missing === 0) out.push({ tone: 'ok', text: 'No sample is missing, as far as the time stamps show.' });
  else out.push({ tone: 'warn', text: `${f.missing.toLocaleString('en-US')} samples (${share(all ? f.missing / all : 0)}) are missing, with ${f.interruptions} ${f.interruptions === 1 ? 'interruption' : 'interruptions'}.` });
  const a = available(f);
  for (const [name, part] of [['Horizontal', a.h], ['Vertical', a.v]] as const) {
    if (part === null) continue;
    out.push(part === 1 ? { tone: 'ok', text: `${name}: the values changed in every second.` } : { tone: 'warn', text: `${name}: flat in ${share(1 - part)} of the seconds. A flat channel carries no signal.` });
  }
  const q = qualityShare(f);
  if (q.measured > 0) out.push({ tone: q.of.poor! > 0 ? 'warn' : 'ok', text: `Quality good in ${share(q.of.good!)}, fair in ${share(q.of.fair!)} and poor in ${share(q.of.poor!)} of ${q.measured} seconds.` });
  else out.push({ tone: 'info', text: 'Too short to judge the quality.' });
  if (f.timedHz !== null && Math.abs(f.timedHz - f.nominalHz) > f.nominalHz * 0.01) out.push({ tone: 'warn', text: `The times show ${f.timedHz.toFixed(1)} samples per second, not ${f.nominalHz}. Frequencies can be wrong by as much.` });
  if (!f.running) out.push({ tone: 'info', text: 'Values at the converter limit cannot be told: a recording does not hold these limits.' });
  if (f.filtersAssumed) out.push({ tone: 'info', text: 'The file does not say how it was filtered. The standard filters were used here.' });
  if (f.origin === 'SIMULATED') out.push({ tone: 'info', text: 'Simulated values. They say nothing about a person or an electrode.' });
  if (f.origin === 'UNKNOWN') out.push({ tone: 'info', text: 'The file does not say where its samples came from.' });
  return out;
}

export const filterWords = (f: FilterSettings) => `${f.notchEnabled ? `${f.notchHz} Hz mains filter` : 'no mains filter'}, low-pass ${f.lowPassHz} Hz`;

/** The same facts as a file. Numbers that were not measured are null, never zero. */
export function reportJson(f: SessionFacts): string {
  const q = qualityShare(f);
  const a = available(f);
  const score = (s: MeantScore | null | undefined) => s && { intended: s.intended, correct: s.correct, missed: s.missed, uncalled_for: s.falseAnswers, uncalled_for_per_hour: falseRate(s.falseAnswers, f.durationMs).perHour, classes: s.of };
  return JSON.stringify(
    {
      report: 'NeuroBridge recording quality',
      note: 'Research data. Not for diagnosis.',
      name: f.name,
      origin: f.origin,
      unit: f.unit || null,
      duration_ms: Math.round(f.durationMs),
      samples: f.samples,
      missing_samples: f.missing,
      interruptions: f.interruptions,
      nominal_rate_hz: f.nominalHz,
      rate_by_time_stamps_hz: f.timedHz,
      channels_changing: { horizontal: a.h, vertical: a.v },
      quality: { measured_seconds: q.measured, ...q.of },
      processing: { recognition: 'fixed rules with measured limits, no trained model', filters: f.filters, filters_assumed: f.filtersAssumed, calibration: f.calibration },
      movements_at_the_time: f.then,
      movements_found_again: f.again,
      compared_with_what_was_asked: f.meant && { at_the_time: score(f.meant.then), found_again: score(f.meant.again) },
      findings: findingsOf(f).map((x) => x.text),
    },
    null,
    2
  );
}
