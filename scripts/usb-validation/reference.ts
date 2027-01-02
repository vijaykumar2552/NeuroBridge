/**
 * The independent side of the validation. Nothing here is taken from NeuroBridge or from Chords: frames are read,
 * counted, filtered and transformed a second time from the raw bytes, by plain textbook formulas.
 */
import type { Block } from './board';

export interface Decoded {
  counters: Uint8Array;
  /** channels[c][n], as sent. */
  channels: Float64Array[];
  /** Arrival of the block that completed each frame, in ms. */
  at: Float64Array;
  junkBefore: number;
  junkLater: number;
  /** Places where the counter did not go on by one: [frame, step]. */
  breaks: Array<[number, number]>;
  bytes: number;
}

/** Looks for frames in the whole recording at once, not block by block as the apps must. */
export function decode(blocks: Block[], channelCount: number): Decoded {
  const bytes = new Uint8Array(blocks.reduce((n, b) => n + b.bytes.length, 0));
  const ends: number[] = [];
  let fill = 0;
  for (const b of blocks) {
    bytes.set(b.bytes, fill);
    fill += b.bytes.length;
    ends.push(fill);
  }
  const size = 2 * channelCount + 4;
  const found: number[] = [];
  let junkBefore = 0;
  let junkLater = 0;
  for (let i = 0; i < bytes.length; ) {
    if (i + size <= bytes.length && bytes[i] === 199 && bytes[i + 1] === 124 && bytes[i + size - 1] === 1) {
      found.push(i);
      i += size;
    } else {
      if (i + size <= bytes.length) found.length ? junkLater++ : junkBefore++;
      i++;
    }
  }
  const at = new Float64Array(found.length);
  let block = 0;
  found.forEach((i, n) => {
    while (ends[block] < i + size) block++;
    at[n] = blocks[block].at;
  });
  const view = new DataView(bytes.buffer);
  const counters = Uint8Array.from(found, (i) => bytes[i + 2]);
  const breaks: Array<[number, number]> = [];
  for (let n = 1; n < counters.length; n++) {
    const step = (counters[n] - counters[n - 1] + 256) % 256;
    if (step !== 1) breaks.push([n, step]);
  }
  return { counters, at, junkBefore, junkLater, breaks, bytes: bytes.length, channels: Array.from({ length: channelCount }, (_, c) => Float64Array.from(found, (i) => view.getUint16(i + 3 + 2 * c))) };
}

/** Least squares line through arrival times: samples per second by the clock of this computer, with twice its standard error. */
export function rate(at: Float64Array, breaks: Array<[number, number]> = []): { hz: number; errorHz: number; seconds: number } {
  // Position by the counter, so that lost samples do not lower the rate.
  const position = new Float64Array(at.length);
  const steps = new Map(breaks);
  for (let n = 1; n < at.length; n++) position[n] = position[n - 1] + (steps.get(n) ?? 1);
  // Only the last frame of every block: the others came earlier than their block was handed over.
  const use: number[] = [];
  for (let n = 0; n < at.length; n++) if (n === at.length - 1 || at[n + 1] !== at[n]) use.push(n);
  const N = use.length;
  const mx = use.reduce((s, n) => s + at[n], 0) / N;
  const my = use.reduce((s, n) => s + position[n], 0) / N;
  let xx = 0, xy = 0, yy = 0;
  for (const n of use) {
    xx += (at[n] - mx) ** 2;
    xy += (at[n] - mx) * (position[n] - my);
    yy += (position[n] - my) ** 2;
  }
  const slope = xy / xx;
  return { hz: slope * 1000, errorHz: 2000 * Math.sqrt(Math.max(0, yy - slope * xy) / (N - 2) / xx), seconds: (at[at.length - 1] - at[0]) / 1000 };
}

export function describe(x: Float64Array) {
  const n = x.length;
  const mean = x.reduce((s, v) => s + v, 0) / n;
  let min = Infinity, max = -Infinity, around = 0, squares = 0, low = 0, high = 0, run = 1, longest = 1;
  const values = new Set<number>();
  for (let i = 0; i < n; i++) {
    const v = x[i];
    min = Math.min(min, v);
    max = Math.max(max, v);
    around += (v - mean) ** 2;
    squares += v * v;
    if (v <= 0) low++;
    if (v >= 4095) high++;
    run = i && v === x[i - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
    if (values.size < 6000) values.add(v);
  }
  return { min, max, mean, rms: Math.sqrt(squares / n), deviation: Math.sqrt(around / n), peakToPeak: max - min, atBottom: low / n, atTop: high / n, longestSameValue: longest, differentValues: values.size };
}

/** Second-order Butterworth by the bilinear transform with prewarping, in direct form I. */
export type Coefficients = [b0: number, b1: number, b2: number, a1: number, a2: number];
export function butterworth2(kind: 'low' | 'high', hz: number, fs: number): Coefficients {
  const w = Math.tan((Math.PI * hz) / fs);
  const d = 1 + Math.SQRT2 * w + w * w;
  const g = kind === 'low' ? (w * w) / d : 1 / d;
  return [g, kind === 'low' ? 2 * g : -2 * g, g, (2 * (w * w - 1)) / d, (1 - Math.SQRT2 * w + w * w) / d];
}
/** `rest`: the value taken as always having been there before, or 0 for a filter that starts empty. */
export function filter(x: ArrayLike<number>, [b0, b1, b2, a1, a2]: Coefficients, rest = 0): Float64Array {
  const y = new Float64Array(x.length);
  const settled = (rest * (b0 + b1 + b2)) / (1 + a1 + a2);
  for (let n = 0; n < x.length; n++) {
    const px = (i: number) => (i >= 0 ? x[i] : rest);
    const py = (i: number) => (i >= 0 ? y[i] : settled);
    y[n] = b0 * x[n] + b1 * px(n - 1) + b2 * px(n - 2) - a1 * py(n - 1) - a2 * py(n - 2);
  }
  return y;
}

/** Magnitude of the transform straight from its definition, only for the lines asked for. */
export function dft(x: ArrayLike<number>, k: number): number {
  let re = 0, im = 0;
  for (let n = 0; n < x.length; n++) {
    const a = (2 * Math.PI * ((k * n) % x.length)) / x.length;
    re += x[n] * Math.cos(a);
    im -= x[n] * Math.sin(a);
  }
  return Math.hypot(re, im);
}

/** Welch spectrum by definition: straight line removed, Hann window, half overlapping, newest samples last. In unit²/Hz. */
export function welchByDefinition(x: Float64Array, fs: number, size: number, segments: number, lines: number): Float64Array {
  const out = new Float64Array(lines);
  const w = Float64Array.from({ length: size }, (_, i) => Math.sin((Math.PI * i) / size) ** 2);
  const ww = w.reduce((s, v) => s + v * v, 0);
  for (let m = 0; m < segments; m++) {
    const end = x.length - (m * size) / 2;
    const part = x.slice(end - size, end);
    // Straight line by the normal equations.
    let s0 = 0, s1 = 0, sy = 0, sty = 0, s2 = 0;
    for (let i = 0; i < size; i++) { s0++; s1 += i; s2 += i * i; sy += part[i]; sty += i * part[i]; }
    const b = (s0 * sty - s1 * sy) / (s0 * s2 - s1 * s1);
    const a = (sy - b * s1) / s0;
    for (let i = 0; i < size; i++) part[i] = (part[i] - a - b * i) * w[i];
    for (let k = 0; k < lines; k++) out[k] += ((k === 0 || k === size / 2 ? 1 : 2) * dft(part, k) ** 2) / (fs * ww) / segments;
  }
  return out;
}

/** What Chords is known to do: mean removed, no window, |X|·2/N, average of up to 20 spectra 50 samples apart. */
export function plainSpectrum(x: ArrayLike<number>, end: number, size: number, hop: number, frames: number, lines: number[]): number[] {
  const sum = lines.map(() => 0);
  for (let m = 0; m < frames; m++) {
    const from = end - m * hop - size;
    const part = Float64Array.from({ length: size }, (_, i) => x[from + i]);
    const mean = part.reduce((s, v) => s + v, 0) / size;
    for (let i = 0; i < size; i++) part[i] -= mean;
    lines.forEach((k, j) => (sum[j] += (dft(part, k) * 2) / size / frames));
  }
  return sum;
}

export function difference(a: ArrayLike<number>, b: ArrayLike<number>) {
  let most = 0, squares = 0, ab = 0, aa = 0, bb = 0;
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i] / n; mb += b[i] / n; }
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    most = Math.max(most, Math.abs(d));
    squares += d * d;
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return { samples: n, largest: most, rms: Math.sqrt(squares / n), correlation: aa && bb ? ab / Math.sqrt(aa * bb) : null, sizeRatio: bb ? Math.sqrt(aa / bb) : null };
}

/** Straight-line fit y = a + b·x and what is left over. */
export function fit(x: ArrayLike<number>, y: ArrayLike<number>) {
  const n = x.length;
  let mx = 0, my = 0, xx = 0, xy = 0;
  for (let i = 0; i < n; i++) { mx += x[i] / n; my += y[i] / n; }
  for (let i = 0; i < n; i++) { xx += (x[i] - mx) ** 2; xy += (x[i] - mx) * (y[i] - my); }
  const b = xx ? xy / xx : 0;
  let largest = 0;
  for (let i = 0; i < n; i++) largest = Math.max(largest, Math.abs(y[i] - my - b * (x[i] - mx)));
  return { slope: b, largest };
}
