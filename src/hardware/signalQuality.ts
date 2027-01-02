/**
 * What the received numbers show about the connection and about every input: each check with its value, its limit
 * and the reason for it. The limits are engineering choices. They are not clinical, and no set of passed checks says
 * that a signal is good: none of them can see whether electrodes are attached.
 */
import { ChannelNumbers, numbersOf } from '../dsp/channelCheck';
import type { MeasuredRate, SignalHistory } from '../dsp/signalHistory';
import { noiseFromSecondDifference, toneAmplitude } from '../engine/filters';
import type { DiagnosticEvent } from '../utils/diagnostics';

export type Grade = 'none' | 'ok' | 'warn' | 'bad' | 'unknown';
export type CheckId = 'integrity' | 'continuity' | 'rate' | 'interruption' | 'timing' | 'variation' | 'range' | 'clipping' | 'flatline' | 'noise' | 'mains' | 'offset' | 'drift' | 'jump';

export interface QualityCheck {
  id: CheckId;
  name: string;
  grade: Grade;
  value: string;
  /** What would be a warning. */
  limit: string;
  /** Why this result, in plain words. Always there for a warning. */
  why?: string;
  /** Where it was noticed, on the clock of the signal: the newest place, and how many there are. */
  when?: Places;
}
export interface Places {
  fromMs: number;
  toMs: number;
  count: number;
}
export interface InputQuality {
  input: number;
  numbers: ChannelNumbers | null;
  /** 0 to 1, or null when the ends of the converter are not known. */
  clipped: number | null;
  /** Longest stretch without any change, in ms. */
  flatMs: number;
  noise: number;
  mains: number;
  checks: QualityCheck[];
}
/** There is no “good” here on purpose. `clear` only says that these checks found nothing. */
export type Verdict = 'none' | 'collecting' | 'clear' | 'warning' | 'fault';
export interface SignalQuality {
  verdict: Verdict;
  title: string;
  stream: QualityCheck[];
  inputs: InputQuality[];
}

export interface QualityInput {
  kind: 'SIMULATED' | 'LIVE' | 'RECORDED' | 'DISCONNECTED';
  silent: boolean;
  unit: string;
  nominalHz: number;
  offset: number;
  rails: { min: number; max: number } | null;
  mainsHz: 50 | 60;
  /** Samples `from` to `to − 1` of this history are judged. */
  history: Pick<SignalHistory, 'valueAt' | 'timeAt' | 'missingBefore' | 'isPauseBefore' | 'isUnknownPauseBefore' | 'channelCount' | 'invalid' | 'rejected' | 'periodMs'>;
  from: number;
  to: number;
  measured: MeasuredRate | null;
  /** Counted since the connection began. Null when the source is no device. */
  traffic: { packets: number; repeated: number; unreadable: number; late?: number; faults?: number } | null;
  /** Interruptions of the link since the page was opened. */
  interruptions: number;
}

export const LIMITS = {
  /** Missing samples as part of all that should be there. */
  loss: { warn: 0, bad: 0.05 },
  unreadable: { bad: 0.05 },
  rate: { warn: 0.01, bad: 0.05 },
  clipping: { bad: 0.02 },
  /** Distance of the mean from the middle, as part of half the converter range. */
  offset: { warn: 0.5, bad: 0.85 },
  flatMs: 250,
  /** Part of the standard deviation. */
  noise: 0.5,
  /** Part of the power. */
  mains: 0.5,
  /** A steady trend: its size as part of half the converter range, and how much of the movement it explains. */
  drift: { size: 0.1, share: 0.5 },
  /** Part of the time steps that are no whole number of periods. */
  uneven: 0.01,
  /** Correlation between two inputs. */
  alike: 0.98,
  /** Steps of the converter: less peak to peak hardly shows a shape. */
  steps: 8,
} as const;

/** Samples needed before an input is judged. */
const LEAST_S = 0.5;
const percent = (x: number) => `${(x * 100).toFixed(x > 0 && x < 0.01 ? 2 : x < 0.1 ? 1 : 0)} %`;
const short = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function longestFlat(values: ArrayLike<number>): number {
  let best = values.length ? 1 : 0;
  let run = 1;
  for (let i = 1; i < values.length; i++) {
    run = values[i] === values[i - 1] ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

/** Collects the places of something while the samples are passed in order. */
class PlaceList {
  private last: Places | undefined;
  private at = -2;
  /** `n`: number of the sample. Neighbours form one place. */
  add(n: number, fromMs: number, toMs: number): void {
    if (this.last && n === this.at + 1) this.last.toMs = toMs;
    else this.last = { fromMs, toMs, count: (this.last?.count ?? 0) + 1 };
    this.at = n;
  }
  /** The newest place goes on. */
  extend(toMs: number): void {
    if (this.last) this.last.toMs = toMs;
  }
  get found(): { when?: Places } {
    return this.last ? { when: this.last } : {};
  }
}

/** Size of the straight trend through the values, and the part of their movement that it explains (R²). */
export function trendOf(values: ArrayLike<number>): { change: number; share: number } {
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i] / n;
  const middle = (n - 1) / 2;
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let i = 0; i < n; i++) {
    xy += (i - middle) * (values[i] - mean);
    xx += (i - middle) ** 2;
    yy += (values[i] - mean) ** 2;
  }
  return xx > 0 && yy > 0 ? { change: (xy / xx) * (n - 1), share: (xy * xy) / (xx * yy) } : { change: 0, share: 0 };
}

/** Pearson correlation of two inputs over the moments at which both have a number. Null when one of them does not move. */
export function correlation(a: ArrayLike<number>, b: ArrayLike<number>): number | null {
  let n = 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < a.length; i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) (n++, (ma += a[i]), (mb += b[i]));
  if (n < 2) return null;
  ma /= n;
  mb /= n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) continue;
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : null;
}

export function judgeSignal(q: QualityInput): SignalQuality {
  const { history, from, to } = q;
  if (q.kind === 'DISCONNECTED') return { verdict: 'none', title: 'No signal to check', stream: [], inputs: [] };
  const length = Math.max(0, to - from);
  const live = q.kind === 'LIVE';
  const stream: QualityCheck[] = [];

  const { traffic } = q;
  if (!traffic) stream.push({ id: 'integrity', name: 'Packet integrity', grade: 'unknown', value: 'no packets', limit: 'any that cannot be read', why: 'Only a connected device sends packets.' });
  else {
    const part = traffic.unreadable / Math.max(1, traffic.packets + traffic.unreadable);
    stream.push({
      id: 'integrity',
      name: 'Packet integrity',
      grade: traffic.packets === 0 && traffic.unreadable === 0 ? 'unknown' : part >= LIMITS.unreadable.bad ? 'bad' : traffic.unreadable || traffic.repeated || traffic.faults ? 'warn' : 'ok',
      value: `${count(traffic.unreadable, 'part')} unreadable, ${count(traffic.repeated, 'packet')} repeated${traffic.late ? `, ${traffic.late} of them out of order` : ''}${traffic.faults ? `, ${count(traffic.faults, 'fault')} of the stream` : ''}`,
      limit: 'any',
      ...(traffic.unreadable || traffic.repeated || traffic.faults ? { why: 'Bytes were damaged or lost between the board and the program. The packets carry no checksum, so a damaged number inside a packet would not be noticed.' } : {}),
    });
  }

  let missing = 0;
  let pauses = 0;
  let unknown = 0;
  let uneven = 0;
  const holes = new PlaceList();
  const silences = new PlaceList();
  for (let n = from + 1; n < to; n++) {
    const skipped = history.missingBefore(n);
    const [a, b] = [history.timeAt(n - 1), history.timeAt(n)];
    missing += skipped;
    if (skipped) holes.add(2 * n, a, b);
    if (history.isUnknownPauseBefore(n)) unknown++;
    if (history.isPauseBefore(n)) {
      pauses++;
      silences.add(2 * n, a, b);
    }
    if (Math.abs(b - a - (skipped + 1) * history.periodMs) > 0.2 * history.periodMs) uneven++;
  }
  const loss = missing / Math.max(1, length + missing);
  stream.push({
    id: 'continuity',
    name: 'Sample continuity',
    grade: length === 0 ? 'unknown' : loss >= LIMITS.loss.bad ? 'bad' : loss > LIMITS.loss.warn || unknown ? 'warn' : 'ok',
    value: length === 0 ? '–' : missing ? `${count(missing, 'sample')} missing, ${percent(loss)}` : unknown ? 'not known after a pause' : 'complete',
    limit: 'any missing',
    ...(missing ? { why: 'The counter in the packets jumped. The holes are left open in every picture and calculation, never filled.' } : unknown ? { why: 'The source was silent for longer than one turn of its counter can show. Nobody can say whether samples are missing, so no number is given.' } : {}),
    ...(missing ? holes : silences).found,
  });
  if (q.kind === 'RECORDED') {
    const part = uneven / Math.max(1, length - 1);
    stream.push({
      id: 'timing',
      name: 'Time steps',
      grade: length < 2 ? 'unknown' : part > LIMITS.uneven ? 'warn' : 'ok',
      value: length < 2 ? '–' : part ? `${percent(part)} uneven` : 'even',
      limit: `more than ${percent(LIMITS.uneven)} uneven`,
      ...(part > LIMITS.uneven ? { why: 'The times of the recording do not rise in equal steps. Filters and frequencies expect equal steps and are only approximate.' } : {}),
    });
  }

  const m = q.measured;
  const off = m ? Math.abs(m.hz - q.nominalHz) / q.nominalHz : 0;
  stream.push(
    !live
      ? { id: 'rate', name: 'Effective sample rate', grade: 'unknown', value: `${q.nominalHz} Hz ${q.kind === 'RECORDED' ? 'by the recording' : 'by definition'}`, limit: '1 % off', why: 'Only the rate of a device can be measured.' }
      : {
          id: 'rate',
          name: 'Effective sample rate',
          grade: !m ? 'unknown' : off > LIMITS.rate.bad ? 'bad' : off > LIMITS.rate.warn ? 'warn' : 'ok',
          value: m ? `${m.hz.toFixed(1)} ± ${Math.max(0.1, m.errorHz).toFixed(1)} Hz` : 'measuring',
          limit: `1 % off ${q.nominalHz} Hz`,
          ...(m && off > LIMITS.rate.warn ? { why: `The clock of the board and the clock of this computer disagree by ${percent(off)}. Times and frequencies would be wrong by as much if the nominal rate were used.` } : !m ? { why: 'Needs at least five seconds of samples.' } : {}),
        }
  );

  stream.push({
    id: 'interruption',
    name: 'Interruptions',
    grade: q.silent ? 'bad' : pauses || (live && q.interruptions) ? 'warn' : length ? 'ok' : 'unknown',
    value: q.silent ? 'no data now' : pauses ? `${count(pauses, 'pause')} on show` : live && q.interruptions ? `${count(q.interruptions, 'lost connection')}` : 'none',
    limit: 'any',
    ...(q.silent
      ? { why: 'The connection is open, but nothing has arrived for more than a second.' }
      : pauses
        ? { why: 'Nothing arrived for longer than 40 ms. The filters start again after such a pause.' }
        : live && q.interruptions
          ? { why: 'The connection broke off since this page was opened. The samples on show come from the present one.' }
          : {}),
    ...(q.silent ? {} : silences.found),
  });

  const columns = Array.from({ length: history.channelCount }, (_, c) => Float64Array.from({ length }, (_, i) => history.valueAt(c, from + i)));
  const inputs = columns.map((values, input) => judgeInput(q, values, input, (i) => history.timeAt(from + i)));

  if (columns.length > 1) {
    const enough = inputs.every((x) => x.numbers);
    const alike: string[] = [];
    for (let a = 0; enough && a < columns.length; a++) {
      for (let b = a + 1; b < columns.length; b++) if ((correlation(columns[a], columns[b]) ?? 0) > LIMITS.alike) alike.push(`CH${a + 1} and CH${b + 1}`);
    }
    stream.push({
      id: 'variation',
      name: 'Channel variation',
      grade: !enough ? 'unknown' : alike.length ? 'warn' : 'ok',
      value: !enough ? '–' : alike.length ? `${alike[0]} alike${alike.length > 1 ? `, ${alike.length} pairs in all` : ''}` : 'inputs differ',
      limit: `correlation above ${LIMITS.alike}`,
      ...(alike.length ? { why: 'Two inputs with nearly the same shape measure the same thing. Open inputs that all pick up the same hum look like this.' } : {}),
    });
  }

  const grades = [...stream, ...inputs.flatMap((x) => x.checks)].map((c) => c.grade);
  const verdict: Verdict = grades.includes('bad') ? 'fault' : inputs.length === 0 || inputs.some((x) => !x.numbers) ? 'collecting' : grades.includes('warn') ? 'warning' : 'clear';
  return { verdict, title: { none: '', collecting: 'Not enough samples yet', clear: 'No fault found by these checks', warning: 'Something needs attention', fault: 'Not usable as it is' }[verdict], stream, inputs };
}

function judgeInput(q: QualityInput, all: Float64Array, input: number, timeAt: (i: number) => number): InputQuality {
  const values = all.every(Number.isFinite) ? all : all.filter(Number.isFinite);
  const numbers = values.length >= q.nominalHz * LEAST_S ? numbersOf(values) : null;
  if (!numbers) return { input, numbers: null, clipped: null, flatMs: 0, noise: 0, mains: 0, checks: [] };
  const { rails, offset, unit } = q;
  const { peakToPeak, deviation, mean } = numbers;
  const checks: QualityCheck[] = [];
  const flatMs = longestFlat(values) * q.history.periodMs;
  const still = peakToPeak === 0;
  const flat = new PlaceList();
  const ends = new PlaceList();
  const jumps = new PlaceList();
  const long = Math.ceil(LIMITS.flatMs / q.history.periodMs);
  let run = 0;
  for (let i = 0; i < all.length; i++) {
    run = i && all[i] === all[i - 1] ? run + 1 : 1;
    if (run === long) flat.add(2 * i, timeAt(i - long + 1), timeAt(i));
    else if (run > long) flat.extend(timeAt(i));
    if (rails && (all[i] <= rails.min || all[i] >= rails.max)) ends.add(i, timeAt(i), timeAt(i));
  }
  checks.push({
    id: 'flatline',
    name: 'Flatline',
    grade: still ? 'bad' : flatMs >= LIMITS.flatMs ? 'warn' : 'ok',
    value: still ? 'never changes' : `${flatMs.toFixed(0)} ms at most`,
    limit: `${LIMITS.flatMs} ms without a change`,
    ...(still || flatMs >= LIMITS.flatMs ? { why: 'A connected amplifier always shows some noise. A value that stands still points to an input that is not connected, or to a converter that stopped.', ...flat.found } : {}),
  });

  let atEnd = 0;
  let jump = 0;
  for (let i = 0; i < values.length; i++) {
    if (rails && (values[i] <= rails.min || values[i] >= rails.max)) atEnd++;
    if (i) jump = Math.max(jump, Math.abs(values[i] - values[i - 1]));
  }
  const clipped = rails ? atEnd / values.length : null;
  checks.push({
    id: 'clipping',
    name: 'Clipping',
    grade: clipped === null ? 'unknown' : clipped >= LIMITS.clipping.bad ? 'bad' : clipped > 0 ? 'warn' : 'ok',
    value: clipped === null ? 'not known' : percent(clipped),
    limit: 'any sample at the end of the converter',
    ...(clipped ? { why: `The signal reaches ${rails!.min} or ${rails!.max}, the ends of the converter. What lies beyond is cut off and lost.`, ...ends.found } : clipped === null ? { why: 'This source has no converter with known ends.' } : {}),
  });

  const small = unit === 'counts' && !still && peakToPeak < LIMITS.steps;
  checks.push({
    id: 'range',
    name: 'Signal range',
    grade: still || small ? 'warn' : 'ok',
    value: `${short(peakToPeak)} ${unit}${rails ? `, ${percent(peakToPeak / (rails.max - rails.min))} of the converter` : ''}`,
    limit: unit === 'counts' ? `less than ${LIMITS.steps} steps` : 'no movement',
    ...(still || small ? { why: 'The movement covers only a few steps of the converter, so its shape cannot be seen.' } : {}),
  });

  if (rails) {
    const part = Math.abs(mean - offset) / ((rails.max - rails.min) / 2);
    checks.push({
      id: 'offset',
      name: 'DC offset',
      grade: part >= LIMITS.offset.bad ? 'bad' : part >= LIMITS.offset.warn ? 'warn' : 'ok',
      value: `${mean >= offset ? '+' : '−'}${short(Math.abs(mean - offset))} ${unit} from the middle`,
      limit: `${percent(LIMITS.offset.warn)} of the way to the end`,
      ...(part >= LIMITS.offset.warn ? { why: 'The resting level lies far from the middle of the converter. A larger movement to that side would be cut off.' } : {}),
    });
  } else checks.push({ id: 'offset', name: 'DC offset', grade: 'unknown', value: `${short(mean)} ${unit}`, limit: 'none without a converter', why: 'This source has no converter whose middle could be compared.' });

  const trend = trendOf(values);
  const drifts = rails && !still && Math.abs(trend.change) >= LIMITS.drift.size * ((rails.max - rails.min) / 2) && trend.share >= LIMITS.drift.share;
  const noise = noiseFromSecondDifference(values);
  const mains = toneAmplitude(values, q.mainsHz, q.nominalHz);
  // A pure sine has a deviation of amplitude/√2.
  const hum = still ? 0 : Math.min(1, (mains * mains) / 2 / (deviation * deviation));
  checks.push({
    id: 'mains',
    name: `${q.mainsHz} Hz hum`,
    grade: hum > LIMITS.mains ? 'warn' : 'ok',
    value: `${percent(hum)} of the power`,
    limit: `more than ${percent(LIMITS.mains)}`,
    ...(hum > LIMITS.mains ? { why: 'Most of what is received is hum from the power supply. Open inputs and long leads look like this.' } : {}),
  });
  const fast = still ? 0 : noise / deviation;
  checks.push({
    id: 'noise',
    name: 'Fast noise',
    // Hum moves fast as well. It has its own line above.
    grade: fast > LIMITS.noise && hum <= LIMITS.mains ? 'warn' : 'ok',
    value: `${short(noise)} ${unit}, ${percent(fast)} of the deviation`,
    limit: `more than ${percent(LIMITS.noise)}`,
    ...(fast > LIMITS.noise && hum <= LIMITS.mains ? { why: 'Neighbouring samples differ almost as much as the whole signal moves. There is hardly any shape in it.' } : {}),
  });
  const jumped = !still && jump > 0.6 * peakToPeak && jump > 12 * noise;
  if (jumped) for (let i = 1; i < all.length; i++) if (Math.abs(all[i] - all[i - 1]) === jump) jumps.add(2 * i, timeAt(i - 1), timeAt(i));
  checks.push({
    id: 'drift',
    name: 'Drift',
    grade: !rails ? 'unknown' : drifts && !jumped ? 'warn' : 'ok',
    value: `${trend.change < 0 ? '−' : '+'}${short(Math.abs(trend.change))} ${unit} as a trend`,
    limit: `a steady trend over ${percent(LIMITS.drift.size)} of the way to the end`,
    ...(!rails ? { why: 'This source has no converter that the trend could be compared with.' } : drifts && !jumped ? { why: 'The resting level moves steadily in one direction. The filter of the picture removes it, the received samples keep it.' } : {}),
  });
  if (jumped) checks.push({ id: 'jump', name: 'Sudden jump', grade: 'warn', value: `${short(jump)} ${unit} in one step`, limit: '60 % of the range', why: 'The signal jumped between two samples. Eyes do not move like that; a loose contact does.', ...jumps.found });
  return { input, numbers, clipped, flatMs, noise, mains, checks };
}

/** The place in words, for a list or a log. */
export function whenText({ fromMs, toMs, count: places }: Places): string {
  const s = (ms: number) => (ms / 1000).toFixed(3);
  return `${places > 1 ? `${places} places, the last ` : ''}${toMs > fromMs ? `from ${s(fromMs)} s to ${s(toMs)} s` : `at ${s(fromMs)} s`}`;
}

/**
 * Turns the results of one look after another into log entries: one when a warning has stood for two looks, one when
 * it has been gone for two. A value that wavers around its limit does not fill the log.
 */
export class QualityWatch {
  private seen = new Map<string, { bad: boolean; looks: number; told: boolean }>();

  look(q: SignalQuality, at: number): DiagnosticEvent[] {
    if (q.verdict === 'none' || q.verdict === 'collecting') {
      this.seen.clear();
      return [];
    }
    const told = new Map<string, { c?: QualityCheck; name: string; inputs: string[] }>();
    const all = [...q.stream.map((c) => ({ c, where: '' })), ...q.inputs.flatMap((x) => x.checks.map((c) => ({ c, where: `CH${x.input + 1}` })))];
    const now = new Map(all.map(({ c, where }) => [`${where}|${c.name}`, c]));
    for (const key of new Set([...this.seen.keys(), ...now.keys()])) {
      const c = now.get(key);
      const bad = c?.grade === 'warn' || c?.grade === 'bad';
      const before = this.seen.get(key);
      const looks = before?.bad === bad ? before.looks + 1 : 1;
      let known = before?.told ?? false;
      if (looks >= 2 && bad !== known) {
        known = bad;
        // The same finding on several inputs is one entry.
        const [input, name] = key.split('|');
        const group = `${name}|${bad ? c!.grade : ''}`;
        if (!told.has(group)) told.set(group, { c: bad ? c : undefined, name, inputs: [] });
        if (input) told.get(group)!.inputs.push(input);
      }
      if (!c && !known) this.seen.delete(key);
      else this.seen.set(key, { bad, looks, told: known });
    }
    return [...told.values()].map(({ c, name, inputs }) => {
      const where = inputs.length ? `${inputs.join(', ')}: ` : '';
      return c
        ? { at, tone: c.grade === 'bad' ? 'bad' : 'warn', text: `${where}${name}, ${inputs.length > 1 ? 'for example ' : ''}${c.value}. ${c.why ?? ''}${c.when ? ` Place: ${whenText(c.when)}.` : ''}`.trim(), part: 'Signal' }
        : { at, tone: 'ok', text: `${where}${name} is no longer noticeable.`, part: 'Signal' };
    });
  }
}
