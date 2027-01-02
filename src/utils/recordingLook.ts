/** What is needed to look into one stored recording. Reads it, never changes it. */
import { RecordedFrame, SignalRecording } from '../engine/recording';
import { EVENT_SHORT_LABELS, EogEventType } from './eogSimulator';

/** Time from the first sample to the last, in milliseconds. */
export const lengthOf = ({ frames }: SignalRecording): number => (frames.length > 0 ? frames[frames.length - 1].timeMs - frames[0].timeMs : 0);

export type Kind = 'raw' | 'filtered';

export const valueOf = (f: RecordedFrame, channel: 'h' | 'v', kind: Kind): number | null => (kind === 'filtered' ? f[channel] : channel === 'h' ? f.rawH : f.rawV);

/** What lies in one column of a picture. `joined`: no sample is missing between this column and the sample before it. */
export interface Column {
  lo: number;
  hi: number;
  first: number;
  last: number;
  joined: boolean;
}

/**
 * The samples in equal parts of the time, with the extremes of every part. A part without a sample is null. Whether
 * one is missing there, or the recording is just shorter than the picture is wide, says `joined` of the next part.
 */
export function overTime({ frames, markers, sampleRateHz }: SignalRecording, channel: 'h' | 'v', kind: Kind, columns: number): Array<Column | null> {
  const out: Array<Column | null> = Array.from({ length: columns }, () => null);
  if (frames.length === 0) return out;
  const from = frames[0].timeMs;
  const span = frames[frames.length - 1].timeMs - from || 1;
  // A break is marked at the first sample after it.
  const breaks = new Set(markers.filter((m) => m.label.startsWith('break: ')).map((m) => m.timeMs));
  let before: number | null = null;
  for (const f of frames) {
    const v = valueOf(f, channel, kind);
    if (v === null || !Number.isFinite(v)) {
      before = null;
      continue;
    }
    const c = Math.min(columns - 1, Math.floor(((f.timeMs - from) / span) * columns));
    const at = out[c];
    if (at) {
      at.lo = Math.min(at.lo, v);
      at.hi = Math.max(at.hi, v);
      at.last = v;
    } else out[c] = { lo: v, hi: v, first: v, last: v, joined: before !== null && !breaks.has(f.timeMs) && Math.round(((f.timeMs - before) * sampleRateHz) / 1000) <= 1 };
    before = f.timeMs;
  }
  return out;
}

/** The line through all columns. It touches every extreme and stops where samples are missing. */
export function lineThrough(columns: Array<Column | null>, y: (v: number) => number): string {
  const at = (v: number) => y(v).toFixed(1);
  return columns.map((c, x) => (c ? `${c.joined ? 'L' : 'M'}${x + 0.5} ${at(c.first)}V${at(c.hi)}V${at(c.lo)}V${at(c.last)}` : '')).join('');
}

/** The values at this column, or the nearest ones where the line runs on between two samples. Null inside a hole. */
export function columnAt(columns: Array<Column | null>, x: number): Column | null {
  if (columns[x]) return columns[x];
  let a = x;
  let b = x;
  while (a >= 0 && !columns[a]) a -= 1;
  while (b < columns.length && !columns[b]) b += 1;
  if (a < 0 || !columns[b]?.joined) return null;
  return columns[x - a <= b - x ? a : b];
}

/** Index of the first sample at or after this time from the beginning. */
export function sampleAt({ frames }: SignalRecording, ms: number): number {
  if (frames.length === 0) return 0;
  const t = frames[0].timeMs + ms;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timeMs < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Samples that the time stamps show to be missing. Breaks of unknown length stand in the markers only. */
export function missingByTime({ frames, sampleRateHz }: SignalRecording): { samples: number; places: number } {
  const period = 1000 / sampleRateHz;
  let samples = 0;
  let places = 0;
  for (let i = 1; i < frames.length; i++) {
    const n = Math.round((frames[i].timeMs - frames[i - 1].timeMs) / period) - 1;
    if (n > 0) {
      samples += n;
      places += 1;
    }
  }
  return { samples, places };
}

export const EVENT_NAMES: Record<EogEventType, string> = {
  look_left: 'Look left',
  look_right: 'Look right',
  look_up: 'Look up',
  look_down: 'Look down',
  natural_blink: 'Natural blink',
  blink: 'Deliberate blink',
  double_blink: 'Double blink',
  repeated_gesture: 'Left then right',
  motion_artifact: 'Head movement',
  artifact_burst: 'Muscle noise',
};
const ASKED = new Map(Object.entries(EVENT_SHORT_LABELS).map(([type, label]) => [label, EVENT_NAMES[type as EogEventType]]));
const SEEN = new Map([['left', 'Look left'], ['right', 'Look right'], ['blink', 'Blink'], ['double blink', 'Double blink'], ['?', 'Unclear movement'], ['no event', 'Small movement']]);
const KINDS = { command: 'Used', held: 'Not used', injected: 'Simulator was asked for it', note: 'Note of a person', break: 'Break' } as const;

/** What a marker says, in words. A marker of an unknown form keeps its own words. */
export function markerWords(label: string): { kind: string; text: string } {
  const m = /^(command|held|injected|note|break): (.*)$/.exec(label);
  if (!m) return { kind: 'Marker', text: label };
  const [, kind, text] = m;
  const known = kind === 'injected' ? ASKED.get(text) : kind === 'command' || kind === 'held' ? SEEN.get(text) : undefined;
  return { kind: KINDS[kind as keyof typeof KINDS], text: known ?? text.replace(/^[a-z]/, kind === 'break' ? (c) => c.toUpperCase() : (c) => c) };
}
