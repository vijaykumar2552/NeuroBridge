import { PipelineSample, SourceDescriptor, SourceKind } from '../engine/types';

export interface DiagnosticEvent {
  /** Wall-clock time in milliseconds. */
  at: number;
  tone: 'info' | 'ok' | 'warn' | 'bad';
  text: string;
  /** Which part of the way from the board to the picture it is about. */
  part?: 'USB' | 'Link' | 'Protocol' | 'Stream' | 'Signal' | 'Source';
}

/** What was observed since diagnostics started. Every number is counted, none is estimated. */
export interface DiagnosticRun {
  startedAt: number;
  stoppedAt: number | null;
  source: { kind: SourceKind; label: string; unit: SourceDescriptor['unit']; sampleRateHz: number };
  /** Samples seen from the current source. */
  samples: number;
  /** Samples that should have come between two others, judged by their time stamps. */
  missing: number;
  /** Times without any new sample for longer than `SILENCE_MS`. */
  interruptions: number;
  firstSampleMs: number | null;
  lastSampleMs: number | null;
  last: { h: number; v: number } | null;
  /** When the newest sample was seen. */
  lastArrivedAt: number | null;
  silent: boolean;
  paused: boolean;
  checkedAt: number;
  events: DiagnosticEvent[];
}

export interface Observation {
  now: number;
  source: SourceDescriptor;
  running: boolean;
  /** Newest samples of the pipeline, oldest first. */
  samples: PipelineSample[];
}

export const SILENCE_MS = 1500;
/** The pipeline keeps 15 seconds. After a longer pause of this page, samples were missed by the check, not by the device. */
export const MAX_CHECK_GAP_MS = 10_000;
const MAX_EVENTS = 200;

const describe = ({ kind, label, unit, sampleRateHz }: SourceDescriptor) => ({ kind, label, unit, sampleRateHz });
const newestMs = (samples: PipelineSample[]) => samples[samples.length - 1]?.timeMs ?? null;

export function startRun({ now, source, running, samples }: Observation): DiagnosticRun {
  return {
    startedAt: now,
    stoppedAt: null,
    source: describe(source),
    samples: 0,
    missing: 0,
    interruptions: 0,
    firstSampleMs: null,
    // Only samples that arrive from now on are counted.
    lastSampleMs: newestMs(samples),
    last: null,
    lastArrivedAt: null,
    silent: false,
    paused: !running,
    checkedAt: now,
    events: [{ at: now, tone: 'info', text: `Diagnostics started. Source: ${source.label}.` }],
  };
}

/** Takes a look at the signal. Reads samples, never changes them. */
export function observe(run: DiagnosticRun, seen: Observation): DiagnosticRun {
  const { now, source, running, samples } = seen;
  const events: DiagnosticEvent[] = [];
  const note = (tone: DiagnosticEvent['tone'], text: string) => events.push({ at: now, tone, text });
  let next: DiagnosticRun = { ...run, checkedAt: now };

  const newest = newestMs(samples);
  const changed = run.source.kind !== source.kind || run.source.label !== source.label;
  const restarted = !changed && newest !== null && run.lastSampleMs !== null && newest < run.lastSampleMs;
  if (changed || restarted) {
    note('info', changed ? `Source changed to ${source.label}. Counting starts again.` : 'The signal started again from the beginning.');
    next = { ...next, source: describe(source), samples: 0, missing: 0, firstSampleMs: null, lastSampleMs: null, last: null, lastArrivedAt: null, silent: false };
  }

  if (running === next.paused) {
    next.paused = !running;
    note('info', running ? 'The source runs again.' : 'The source is paused.');
    next.silent = false;
    next.lastArrivedAt = next.lastArrivedAt === null ? null : now;
  }

  const skipped = now - run.checkedAt > MAX_CHECK_GAP_MS;
  const fresh = samples.filter((s) => next.lastSampleMs === null || s.timeMs > next.lastSampleMs);
  if (skipped) {
    note('warn', `This page was inactive for ${Math.round((now - run.checkedAt) / 1000)} s. Samples from that time were not checked.`);
  }
  if (fresh.length > 0) {
    const period = 1000 / source.sampleRateHz;
    let before = skipped ? null : next.lastSampleMs;
    let missing = 0;
    for (const s of fresh) {
      if (before !== null) missing += Math.max(0, Math.round((s.timeMs - before) / period) - 1);
      before = s.timeMs;
    }
    if (missing > 0) note('warn', `${missing} ${missing === 1 ? 'sample is' : 'samples are'} missing.`);
    if (next.silent) note('ok', 'Data arrives again.');
    else if (next.samples === 0) note('ok', 'Data arrives.');
    const last = fresh[fresh.length - 1];
    next = {
      ...next,
      samples: next.samples + fresh.length,
      missing: next.missing + missing,
      firstSampleMs: next.firstSampleMs ?? fresh[0].timeMs,
      lastSampleMs: last.timeMs,
      last: { h: last.rawH, v: last.rawV },
      lastArrivedAt: now,
      silent: false,
    };
  } else if (!next.silent && running && source.kind !== 'DISCONNECTED' && now - (next.lastArrivedAt ?? run.startedAt) > SILENCE_MS) {
    next.silent = true;
    next.interruptions += 1;
    note('bad', 'No new data. The stream is interrupted.');
  }

  if (events.length > 0) next.events = [...next.events, ...events].slice(-MAX_EVENTS);
  return next;
}

export function stopRun(run: DiagnosticRun, now: number): DiagnosticRun {
  return { ...run, stoppedAt: now, events: [...run.events, { at: now, tone: 'info' as const, text: 'Diagnostics stopped.' }].slice(-MAX_EVENTS) };
}

/** What cannot be told from inside the browser. Part of every connection report. */
const LIMITS = [
  'NeuroBridge cannot tell a real board from an artificial one. Only the person who connected it can.',
  'Received samples are raw converter counts. They do not show that an eye signal was measured.',
  'The sampling rate and the firmware version are not reported by the board.',
];

/** Everything known about the attempts to connect, also after a failure. Contains no signal. */
export function connectionReport(
  connection: { state: string; attempts: ReadonlyArray<{ startedAt: number; connectedAt: number | null; firstSampleAt: number | null; lastSampleAt: number | null; endedAt: number | null }>; log: readonly DiagnosticEvent[] },
  system: Record<string, unknown>,
  now: number
): string {
  const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
  return JSON.stringify(
    {
      format: 'neurobridge-connection',
      version: 1,
      createdAt: iso(now),
      limits: LIMITS,
      state: connection.state,
      attempts: connection.attempts.map((a) => ({
        ...a,
        startedAt: iso(a.startedAt),
        connectedAt: iso(a.connectedAt),
        firstSampleAt: iso(a.firstSampleAt),
        lastSampleAt: iso(a.lastSampleAt),
        endedAt: iso(a.endedAt),
      })),
      log: connection.log.map((e) => ({ ...e, at: iso(e.at) })),
      system,
    },
    null,
    2
  );
}

const ORIGIN: Record<SourceKind, string> = {
  SIMULATED: 'Built-in simulator. These are generated values, not measurements of a device or person.',
  RECORDED: 'Replay of a recording, not a connected device.',
  LIVE: 'Connected device.',
  DISCONNECTED: 'No source.',
};

export function diagnosticReport(run: DiagnosticRun, more: Record<string, unknown>, now: number): string {
  const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
  const { events, startedAt, stoppedAt, lastArrivedAt, checkedAt, ...counted } = run;
  return JSON.stringify(
    {
      format: 'neurobridge-diagnostics',
      version: 1,
      createdAt: iso(now),
      origin: ORIGIN[run.source.kind],
      startedAt: iso(startedAt),
      stoppedAt: iso(stoppedAt),
      lastCheckedAt: iso(checkedAt),
      lastDataAt: iso(lastArrivedAt),
      ...counted,
      events: events.map((e) => ({ ...e, at: iso(e.at) })),
      ...more,
    },
    null,
    2
  );
}
