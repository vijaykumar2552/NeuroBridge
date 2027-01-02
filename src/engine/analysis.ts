import { timingOf } from '../utils/sampleTimes';
import { ActiveCalibration, calibrationProblems } from './calibration';
import { MeantScore, RecordedNotes, SessionInsight, answersOf, readNotes, scoreMeant } from './insight';
import { SignalPipeline } from './pipeline';
import { SignalRecording, isPauseMark, recordingSource } from './recording';
import { DEFAULT_FILTER_SETTINGS, FilterSettings } from './types';

export interface RecordingAnalysis {
  durationMs: number;
  samples: number;
  missing: number;
  /** Places where samples are missing or the source was silent. */
  interruptions: number;
  /** From the time stamps of the file. */
  timedHz: number | null;
  /** Filters used here. `assumed`: the recording does not say how it was filtered. */
  filters: FilterSettings;
  filtersAssumed: boolean;
  /** Calculated now, with the filters of the recording and the calibration in use. */
  again: SessionInsight;
  /** Why that calibration does not fit this recording. */
  problems: string[];
  /** What the markers say about the time of the recording. */
  notes: RecordedNotes;
  /** Only when the recording comes from the simulator and holds what was asked of it. Nothing else knows what was meant. */
  meant: { then: MeantScore | null; again: MeantScore } | null;
}

/** Runs a stored recording through the same pipeline as a live signal. The recording itself is only read. */
export function analyseRecording(r: SignalRecording, calibration: ActiveCalibration): RecordingAnalysis {
  const work = analysing(r, calibration);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** Samples between two breaths of `analysing`: a few thousandths of a second of work. */
const SLICE = 4000;

/** The same in small steps, so that the page can go on with eye control in between. Yields the part that is done. */
export function* analysing(r: SignalRecording, calibration: ActiveCalibration): Generator<number, RecordingAnalysis> {
  const source = recordingSource(r);
  const filters = r.filters ?? DEFAULT_FILTER_SETTINGS;
  const pipeline = new SignalPipeline({ source, filters, calibration });
  const again = new SessionInsight({ trend: Infinity, movements: Infinity });
  const pauses = new Set(r.markers.filter((m) => isPauseMark(m.label)).map((m) => m.timeMs));
  const periodMs = 1000 / r.sampleRateHz;
  let interruptions = 0;
  let id = 0;
  let done = 0;
  for (const f of r.frames) {
    if (++done % SLICE === 0) yield done / r.frames.length;
    const before = pipeline.validator.counters.missing;
    const last = pipeline.buffer.last();
    const afterPause = pauses.has(f.timeMs);
    const event = pipeline.push({ timeMs: f.timeMs, h: f.rawH, v: f.rawV, ...(afterPause ? { afterPause: true } : {}) });
    const sample = pipeline.buffer.last();
    if (!sample || sample === last) continue;
    const missing = pipeline.validator.counters.missing - before;
    if (last && (missing > 0 || afterPause)) interruptions += 1;
    again.sample(sample, pipeline.quality, last ? missing : 0, afterPause && last !== undefined);
    if (event) {
      again.movement(event, {
        id: ++id,
        used: false,
        reason: event.result.reason,
        thresholds: calibration.thresholds,
        quality: pipeline.quality,
        lateMs: 0,
        workMs: null,
        wallTime: 0,
        recent: pipeline.recent(event.endMs - event.startMs + 500),
        periodMs,
      });
    }
  }
  const durationMs = r.frames[r.frames.length - 1].timeMs - r.frames[0].timeMs;
  const notes = readNotes(r.markers);
  const until = r.frames[r.frames.length - 1].timeMs;
  const knows = r.origin === 'SIMULATED' && notes.intended.length > 0;
  const judged = Object.values(notes.counts).some((c) => c.used + c.held > 0);
  return {
    durationMs,
    samples: r.frames.length,
    missing: again.missing,
    interruptions,
    timedHz: timingOf(r.frames.map((f) => f.timeMs))?.hz ?? null,
    filters,
    filtersAssumed: !r.filters,
    again,
    problems: calibrationProblems(calibration, source, filters),
    notes,
    meant: knows
      ? { then: judged ? scoreMeant(notes.answers, notes.intended, until) : null, again: scoreMeant(answersOf(again.movements, 'recognised'), notes.intended, until) }
      : null,
  };
}

/** `perHour` only for a time long enough to say something about an hour. */
export function falseRate(falseAnswers: number, durationMs: number): { perHour: number | null; minutes: number } {
  const minutes = durationMs / 60_000;
  return { minutes, perHour: minutes >= 5 ? falseAnswers / (minutes / 60) : null };
}
