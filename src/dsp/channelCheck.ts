import { noiseFromSecondDifference, toneAmplitude } from '../engine/filters';

export interface ChannelNumbers {
  samples: number;
  min: number;
  max: number;
  mean: number;
  /** √(mean of x²), measured from zero. */
  rms: number;
  /** Around the mean. */
  deviation: number;
  peakToPeak: number;
}

export function numbersOf(values: ArrayLike<number>): ChannelNumbers | null {
  let samples = 0;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    samples++;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    squares += v * v;
  }
  if (samples === 0) return null;
  const mean = sum / samples;
  // Second pass around the mean: taking the difference of two large numbers would lose digits.
  let around = 0;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) around += (values[i] - mean) ** 2;
  return { samples, min, max, mean, rms: Math.sqrt(squares / samples), deviation: Math.sqrt(around / samples), peakToPeak: max - min };
}

export type FindingId = 'flat' | 'clipped' | 'mains' | 'noise' | 'jump';
export interface Finding {
  id: FindingId;
  text: string;
}
export interface ChannelCheck {
  numbers: ChannelNumbers;
  /** Part of the samples at the ends of the converter, 0 to 1. Null when the ends are not known. */
  clipped: number | null;
  /** Amplitude at the mains frequency. */
  mains: number;
  /** Standard deviation of fast noise, from second differences. */
  noise: number;
  findings: Finding[];
}

/**
 * What the samples of one input show, before any filter. Limits are relative to the movement of the signal
 * itself, because the scale of the board is not known. They are engineering choices, not clinical ones.
 */
export function checkChannel(values: Float64Array, rateHz: number, mainsHz: 50 | 60, rails: { min: number; max: number } | null): ChannelCheck | null {
  const numbers = numbersOf(values);
  // Half a second at least: less says nothing about a signal this slow.
  if (!numbers || numbers.samples < rateHz / 2) return null;
  const sound = numbers.samples === values.length ? values : values.filter(Number.isFinite);
  let atEnd = 0;
  let largestStep = 0;
  for (let i = 0; i < sound.length; i++) {
    if (rails && (sound[i] <= rails.min || sound[i] >= rails.max)) atEnd++;
    if (i > 0) largestStep = Math.max(largestStep, Math.abs(sound[i] - sound[i - 1]));
  }
  const clipped = rails ? atEnd / sound.length : null;
  const mains = toneAmplitude(sound, mainsHz, rateHz);
  const noise = noiseFromSecondDifference(sound);
  const { peakToPeak, deviation } = numbers;
  const findings: Finding[] = [];
  if (peakToPeak === 0) findings.push({ id: 'flat', text: 'Flat: every sample has the same value.' });
  if (clipped) findings.push({ id: 'clipped', text: `${(clipped * 100).toFixed(clipped < 0.01 ? 2 : 0)} % of the samples are at the end of the converter.` });
  // A pure sine has a deviation of amplitude/√2. Half of the power or more is then mains hum.
  if (peakToPeak > 0 && (mains * mains) / 2 > 0.5 * deviation * deviation) findings.push({ id: 'mains', text: `Mostly ${mainsHz} Hz mains hum.` });
  else if (peakToPeak > 0 && noise > 0.5 * deviation) findings.push({ id: 'noise', text: 'Mostly fast noise.' });
  if (peakToPeak > 0 && largestStep > 0.6 * peakToPeak && largestStep > 12 * noise) findings.push({ id: 'jump', text: 'A sudden jump between two samples.' });
  return { numbers, clipped, mains, noise, findings };
}
