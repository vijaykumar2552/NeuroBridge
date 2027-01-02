import { Fft } from './fft';
import { WindowId, lobeOf, WINDOWS, windowValues } from './windows';

/**
 * Frequency content of a stretch of signal, by Welch's method: overlapping segments of N samples, each with
 * its straight line removed and weighted with a window (Hann, unless another is chosen), transformed, and averaged
 * as power.
 *
 *   w[n] = 0.5 − 0.5·cos(2πn/N)   (Hann; the others are in windows.ts)
 *   density[k]   = c·|X[k]|² / (fs·Σw²)      in unit²/Hz,  c = 2, but 1 for k = 0 and k = N/2
 *   amplitude[k] = c·|X[k]| / Σw             in units, the height of a steady sine on that frequency
 *   Δf = fs/N,  f[k] = k·Δf,  highest frequency fs/2
 */
export const FFT_SIZES = [256, 512, 1024, 2048, 4096] as const;
export type FftSize = (typeof FFT_SIZES)[number];

/** Two seconds of signal, rounded up. Then slow eye signals still have some lines of their own. */
export const usualFftSize = (rateHz: number): FftSize => FFT_SIZES.find((n) => n >= rateHz * 2) ?? 4096;

export interface Spectrum {
  rateHz: number;
  size: number;
  /** Δf = fs/N. Averaging and drawing do not make it finer. */
  resolutionHz: number;
  segments: number;
  window: WindowId;
  /** Power spectral density in unit²/Hz, one-sided, N/2 + 1 values. */
  density: Float64Array;
}

const ffts = new Map<number, Fft>();
const shapes = new Map<string, { window: Float64Array; sumSquares: number }>();
function toolsFor(size: number, id: WindowId) {
  let fft = ffts.get(size);
  if (!fft) ffts.set(size, (fft = new Fft(size)));
  const key = `${id} ${size}`;
  let shape = shapes.get(key);
  if (!shape) {
    const window = windowValues(id, size);
    shapes.set(key, (shape = { window, sumSquares: window.reduce((s, w) => s + w * w, 0) }));
  }
  return { fft, ...shape };
}

/** Subtracts the straight line that fits best (least squares), and with it the resting level. */
export function removeLine(x: Float64Array): void {
  const n = x.length;
  const mid = (n - 1) / 2;
  let mean = 0;
  let slope = 0;
  for (let i = 0; i < n; i++) {
    mean += x[i] / n;
    slope += (i - mid) * x[i];
  }
  slope /= (n * (n * n - 1)) / 12;
  for (let i = 0; i < n; i++) x[i] -= mean + slope * (i - mid);
}

/**
 * The newest segments without a hole, newest first. `soundBefore(n)` tells whether sample n is usable and follows
 * directly on the one before. A segment never bridges a hole and is never filled up with zeros.
 */
export function segmentsBack(from: number, to: number, size: number, most: number, isSound: (n: number) => boolean, continues: (n: number) => boolean): number[] {
  const starts: number[] = [];
  let end = to;
  while (starts.length < most && end - size >= from) {
    let start = end - size;
    let broken = -1;
    for (let n = end - 1; n >= start; n--) {
      if (!isSound(n)) {
        broken = n;
        break;
      }
      if (n > start && !continues(n)) {
        broken = n;
        break;
      }
    }
    if (broken >= 0) {
      end = broken;
      continue;
    }
    starts.push(start);
    end -= size / 2;
  }
  return starts;
}

/** Null when there is not one complete segment. */
export function welch(valueAt: (n: number) => number, starts: readonly number[], size: number, rateHz: number, windowId: WindowId = 'hann'): Spectrum | null {
  if (!(Number.isFinite(rateHz) && rateHz > 0)) throw new RangeError('The sample rate must be a positive number.');
  if (starts.length === 0) return null;
  const { fft, window, sumSquares } = toolsFor(size, windowId);
  const density = new Float64Array(size / 2 + 1);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (const start of starts) {
    for (let i = 0; i < size; i++) re[i] = valueAt(start + i);
    im.fill(0);
    removeLine(re);
    for (let i = 0; i < size; i++) re[i] *= window[i];
    fft.transform(re, im);
    for (let k = 0; k <= size / 2; k++) {
      const sides = k === 0 || k === size / 2 ? 1 : 2;
      density[k] += (sides * (re[k] * re[k] + im[k] * im[k])) / (rateHz * sumSquares) / starts.length;
    }
  }
  return { rateHz, size, resolutionHz: rateHz / size, segments: starts.length, window: windowId, density };
}

/** For plain lists of evenly spaced samples. */
export function spectrumOf(samples: ArrayLike<number>, rateHz: number, size: number, most = 1, windowId: WindowId = 'hann'): Spectrum | null {
  const starts = segmentsBack(0, samples.length, size, most, (n) => Number.isFinite(samples[n]), () => true);
  return welch((n) => samples[n], starts, size, rateHz, windowId);
}

/** Height of a steady sine on line k. Between two lines it reads too low, up to 15 % with a Hann window (`worstLoss`). */
export function amplitudeAt(s: Spectrum, k: number): number {
  return amplitudeOf(s, s.density[k], k === 0 || k === s.size / 2 ? 1 : 2);
}

/** The same for any density, for example that of a threshold. */
export function amplitudeOf(s: Spectrum, density: number, sides: 1 | 2 = 2): number {
  const { sumSquares } = toolsFor(s.size, s.window);
  // The cosines of a window add up to nothing over a whole period, so its sum is the first term times N.
  const sum = s.size * WINDOWS[s.window].terms[0];
  return Math.sqrt(density * s.rateHz * sumSquares * sides) / sum;
}

/**
 * Power between two frequencies in unit²: the density times width of every line, where a line reaches half of Δf
 * to each side. A line across a limit counts with the part that lies inside, so neighbouring bands add up exactly.
 * Null when the signal cannot hold these frequencies.
 */
export function bandPower(s: Spectrum, lowHz: number, highHz: number): number | null {
  if (highHz > s.rateHz / 2) return null;
  const df = s.resolutionHz;
  let power = 0;
  const last = Math.min(s.density.length - 1, Math.ceil(highHz / df + 0.5));
  for (let k = Math.max(0, Math.floor(lowHz / df - 0.5)); k <= last; k++) {
    const inside = Math.min(highHz, (k + 0.5) * df) - Math.max(lowHz, (k - 0.5) * df);
    if (inside > 0) power += s.density[k] * inside;
  }
  return power;
}

/** Reference ranges from EEG. For an eye signal they are ranges of frequency and nothing more. */
export const EEG_RANGES = [
  { id: 'delta', name: 'Delta', low: 0.5, high: 4 },
  { id: 'theta', name: 'Theta', low: 4, high: 8 },
  { id: 'alpha', name: 'Alpha', low: 8, high: 13 },
  { id: 'beta', name: 'Beta', low: 13, high: 30 },
  { id: 'gamma', name: 'Gamma', low: 30, high: 45 },
] as const;
export type RangeId = (typeof EEG_RANGES)[number]['id'];

export interface RangePower {
  id: RangeId;
  /** In unit². */
  power: number | null;
  /** Part of the power of all five ranges together, 0 to 1. */
  share: number | null;
}

export function rangePowers(s: Spectrum): RangePower[] {
  const powers = EEG_RANGES.map((r) => bandPower(s, r.low, r.high));
  // Without all five there is no common whole to compare with.
  const total = powers.some((p) => p === null) ? 0 : powers.reduce<number>((sum, p) => sum + p!, 0);
  return EEG_RANGES.map((r, i) => ({ id: r.id, power: powers[i], share: total > 0 ? powers[i]! / total : null }));
}

/** The lowest line that can be a peak: the slope below it must still fit in between it and line 0. */
const lowestPeakLine = (s: Spectrum) => lobeOf(s.window) + 2;

export interface Peak {
  /** Number of its line. */
  line: number;
  frequencyHz: number;
  /** The peak lies within this distance: half of Δf. */
  withinHz: number;
  amplitude: number;
  /** Height above the noise floor in dB. */
  aboveDb: number;
}
export interface PeakSearch {
  /** Density of the middle line of the range, in unit²/Hz: half of the lines are weaker. Null with too few lines. */
  floor: number | null;
  /** Strongest first. */
  peaks: Peak[];
}

/** A peak is at least this far above the noise floor, unless something else is chosen. */
export const PEAK_THRESHOLD_DB = 10;

/**
 * The frequency below which no peak is named, if the strongest line up to `highHz` lies there. Null otherwise.
 * Without this, the highest peak that can be named would pass for the strongest part of a slow signal.
 */
export function strongestBelowHz(s: Spectrum, highHz: number, lowHz = 0): number | null {
  const lowest = Math.max(lowestPeakLine(s), Math.ceil(lowHz / s.resolutionHz - 1e-9));
  const to = Math.min(s.density.length - 1, Math.floor(highHz / s.resolutionHz));
  if (lowest > to) return null;
  const slow = Math.max(...s.density.subarray(1, lowest));
  // A flat signal leaves nothing but the last digits of the calculation.
  return slow > 1e-12 && slow > Math.max(...s.density.subarray(lowest, to + 1)) ? lowest * s.resolutionHz : null;
}

/**
 * Single frequencies that stand out: `thresholdDb` or more above the middle line of the range on show, and falling to
 * a sixth or less on both sides within the width that the window gives a line. A slow signal is strongest at its low
 * end anyway; that slope has only one side and is no frequency of its own. So nothing below line 4 (Hann) is named.
 *
 * A peak with less than a hundredth of the height of the strongest line, slow ones included, is not named either: beside
 * a slow signal, the rounding of the converter alone makes such peaks.
 */
export function peaksOf(s: Spectrum, lowHz: number, highHz: number, thresholdDb = PEAK_THRESHOLD_DB, most = 5): PeakSearch {
  const from = Math.max(lowestPeakLine(s), Math.ceil(lowHz / s.resolutionHz));
  const to = Math.min(s.density.length - 2, Math.floor(highHz / s.resolutionHz));
  if (to - from < 8) return { floor: null, peaks: [] };
  const d = s.density;
  const wide = lobeOf(s.window) + 1;
  const strongest = Math.max(...d.subarray(1, to + 1));
  const floor = Array.from(d.subarray(from, to + 1)).sort((a, b) => a - b)[Math.floor((to - from + 1) / 2)];
  const factor = 10 ** (thresholdDb / 10);
  const falls = (k: number, side: 1 | -1) => Array.from({ length: wide }, (_, i) => i + 1).some((i) => d[k + side * i] * 6 <= d[k]);
  const lines: number[] = [];
  for (let k = from; k <= to; k++) {
    if (d[k] > factor * floor && d[k] * 10_000 >= strongest && d[k] >= d[k - 1] && d[k] >= d[k + 1] && falls(k, -1) && falls(k, 1)) lines.push(k);
  }
  lines.sort((a, b) => d[b] - d[a] || a - b);
  // Two equal lines side by side are one frequency between them.
  const single = lines.filter((k, i) => !lines.slice(0, i).some((other) => Math.abs(other - k) < wide));
  return {
    floor,
    peaks: single.slice(0, most).map((line) => ({
      line,
      frequencyHz: line * s.resolutionHz,
      withinHz: s.resolutionHz / 2,
      amplitude: amplitudeAt(s, line),
      aboveDb: 10 * Math.log10(d[line] / floor),
    })),
  };
}

/** The highest of them, if there is one. */
export const peakOf = (s: Spectrum, lowHz: number, highHz: number, thresholdDb = PEAK_THRESHOLD_DB): Peak | null => peaksOf(s, lowHz, highHz, thresholdDb, 1).peaks[0] ?? null;
