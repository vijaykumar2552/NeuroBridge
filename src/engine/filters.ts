import {
  BiquadCoefficients,
  designLowPassBiquad,
  designNotchBiquad,
} from '../utils/eogSignalProcessing';
import { FilterSettings } from './types';

/** Notch Q for streaming use. Lower than the lab default so blinks do not ring for long. */
export const STREAM_NOTCH_Q = 6;

/** Causal, stateful biquad (direct form I), primed with the first sample to avoid a start-up step. */
export class StreamingBiquad {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private primed = false;

  constructor(private readonly c: BiquadCoefficients) {}

  process(x: number): number {
    if (!this.primed) {
      // Both filters used here have unity DC gain, so the steady state equals the input.
      this.x1 = this.x2 = this.y1 = this.y2 = x;
      this.primed = true;
    }
    const { b0, b1, b2, a1, a2 } = this.c;
    const y = b0 * x + b1 * this.x1 + b2 * this.x2 - a1 * this.y1 - a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }

  reset(): void {
    this.primed = false;
  }
}

/** Notch then low-pass for one channel. Stages above Nyquist are skipped, never mis-designed. */
export class ChannelFilter {
  private readonly notch: StreamingBiquad | null;
  private readonly lowPass: StreamingBiquad | null;
  /** Output of the notch stage, kept for noise measurement. */
  afterNotch = 0;

  constructor(sampleRateHz: number, settings: FilterSettings) {
    const nyquist = sampleRateHz / 2;
    this.notch =
      settings.notchEnabled && settings.notchHz < nyquist * 0.95
        ? new StreamingBiquad(designNotchBiquad(sampleRateHz, settings.notchHz, STREAM_NOTCH_Q))
        : null;
    this.lowPass =
      settings.lowPassHz < nyquist * 0.95
        ? new StreamingBiquad(designLowPassBiquad(sampleRateHz, settings.lowPassHz))
        : null;
  }

  process(x: number): number {
    this.afterNotch = this.notch ? this.notch.process(x) : x;
    return this.lowPass ? this.lowPass.process(this.afterNotch) : this.afterNotch;
  }

  reset(): void {
    this.notch?.reset();
    this.lowPass?.reset();
  }
}

/** Middle value. A short movement within the values hardly shifts it, unlike the mean. */
export function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Amplitude of one frequency via a Hann-windowed Goertzel filter. O(n), no allocation. */
export function toneAmplitude(values: ArrayLike<number>, freqHz: number, sampleRateHz: number): number {
  const n = values.length;
  if (n < 8 || freqHz >= sampleRateHz / 2) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  const coeff = 2 * Math.cos((2 * Math.PI * freqHz) / sampleRateHz);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    const s0 = (values[i] - mean) * w + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  // Coherent gain of the Hann window is 0.5.
  return (2 * Math.sqrt(Math.max(0, power))) / (n * 0.5);
}

/**
 * Broadband noise standard deviation from second differences. Slow eye movements
 * almost cancel out, so a gesture does not look like noise. For white noise the
 * second difference has variance 6*sigma^2.
 */
export function noiseFromSecondDifference(values: ArrayLike<number>): number {
  const n = values.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 2; i < n; i++) {
    const d = values[i] - 2 * values[i - 1] + values[i - 2];
    sum += d * d;
  }
  return Math.sqrt(sum / (n - 2) / 6);
}
