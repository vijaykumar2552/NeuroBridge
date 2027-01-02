import { BiquadCoefficients, designHighPassBiquad, designLowPassBiquad, designNotchBiquad } from '../utils/eogSignalProcessing';
import { SignalHistory } from './signalHistory';

/**
 * Filters for looking at a signal. They work on copies: neither the received samples, nor a recording,
 * nor the recognition of eye movements is touched by them.
 *
 * Every stage is a second-order section made with the bilinear transform. The high-pass and low-pass are
 * Butterworth filters (Q = 1/√2, −3 dB at the cutoff). The notch is 4 Hz wide between its −3 dB points.
 */
export type Band = 'off' | 'eog' | 'ecg' | 'eeg' | 'emg';
export interface DisplayFilter {
  enabled: boolean;
  /** Removes the resting level. 0 is off. */
  highPassHz: 0 | 0.1 | 0.5 | 1;
  band: Band;
  notchHz: 0 | 50 | 60;
}

/** Cutoffs as in Chords, read from its source on 2026-12-29. The EMG setting is a high-pass, the others are low-passes. */
export const BANDS: Record<Exclude<Band, 'off'>, { name: string; kind: 'low' | 'high'; hz: number }> = {
  eog: { name: 'EOG', kind: 'low', hz: 10 },
  ecg: { name: 'ECG', kind: 'low', hz: 30 },
  eeg: { name: 'EEG', kind: 'low', hz: 45 },
  emg: { name: 'EMG', kind: 'high', hz: 70 },
};
export const NOTCH_WIDTH_HZ = 4;
/** The Q that makes the notch exactly this wide after the bilinear transform, which squeezes frequencies together. */
const notchQ = (hz: number, sampleRateHz: number) => Math.sin((2 * Math.PI * hz) / sampleRateHz) / (2 * Math.tan((Math.PI * NOTCH_WIDTH_HZ) / sampleRateHz));
export const EOG_FILTER: DisplayFilter = { enabled: true, highPassHz: 0.1, band: 'eog', notchHz: 50 };

export interface Stage {
  name: string;
  coefficients: BiquadCoefficients;
}

/** The stages in the order they run. One that this sample rate cannot carry is left out and named, never bent. */
export function design(filter: DisplayFilter, sampleRateHz: number): { stages: Stage[]; leftOut: string[] } {
  if (!(Number.isFinite(sampleRateHz) && sampleRateHz > 0)) throw new RangeError('The sample rate must be a positive number.');
  const stages: Stage[] = [];
  const leftOut: string[] = [];
  if (!filter.enabled) return { stages, leftOut };
  const add = (name: string, highestHz: number, make: () => BiquadCoefficients) => {
    if (highestHz < sampleRateHz / 2) stages.push({ name, coefficients: make() });
    else leftOut.push(name);
  };
  if (filter.highPassHz) add(`High-pass ${filter.highPassHz} Hz`, filter.highPassHz, () => designHighPassBiquad(sampleRateHz, filter.highPassHz, Math.SQRT1_2));
  if (filter.notchHz) add(`Notch ${filter.notchHz} Hz`, filter.notchHz + NOTCH_WIDTH_HZ / 2, () => designNotchBiquad(sampleRateHz, filter.notchHz, notchQ(filter.notchHz, sampleRateHz)));
  if (filter.band !== 'off') {
    const { name, kind, hz } = BANDS[filter.band];
    add(`${kind === 'low' ? 'Low-pass' : 'High-pass'} ${hz} Hz (${name})`, hz, () => (kind === 'low' ? designLowPassBiquad : designHighPassBiquad)(sampleRateHz, hz, Math.SQRT1_2));
  }
  return { stages, leftOut };
}

/** Amplitude factor of all stages at one frequency: 1 lets it pass, 0 removes it. */
export function gainAt(stages: Stage[], frequencyHz: number, sampleRateHz: number): number {
  const w = (2 * Math.PI * frequencyHz) / sampleRateHz;
  let gain = 1;
  for (const { coefficients: c } of stages) {
    const size = (x0: number, x1: number, x2: number) =>
      Math.hypot(x0 + x1 * Math.cos(w) + x2 * Math.cos(2 * w), x1 * Math.sin(w) + x2 * Math.sin(2 * w));
    gain *= size(c.b0, c.b1, c.b2) / size(1, c.a1, c.a2);
  }
  return gain;
}

/** Group delay of all stages at one frequency, in ms: how much later a slow movement of this speed comes out. */
export function delayMs(stages: Stage[], frequencyHz: number, sampleRateHz: number): number {
  const w = (2 * Math.PI * frequencyHz) / sampleRateHz;
  /** Delay of p0 + p1·z⁻¹ + p2·z⁻², in samples: the real part of (p1·z⁻¹ + 2·p2·z⁻²) / (p0 + p1·z⁻¹ + p2·z⁻²). */
  const part = (p0: number, p1: number, p2: number) => {
    const [re, im] = [p0 + p1 * Math.cos(w) + p2 * Math.cos(2 * w), -p1 * Math.sin(w) - p2 * Math.sin(2 * w)];
    const [a, b] = [p1 * Math.cos(w) + 2 * p2 * Math.cos(2 * w), -p1 * Math.sin(w) - 2 * p2 * Math.sin(2 * w)];
    return (a * re + b * im) / (re * re + im * im);
  };
  const samples = stages.reduce((sum, { coefficients: c }) => sum + part(c.b0, c.b1, c.b2) - part(1, c.a1, c.a2), 0);
  return (samples * 1000) / sampleRateHz;
}

/** Until a start-up error has shrunk to one percent: the slowest stage is the high-pass that removes the resting level. */
export const settlingSeconds = (filter: DisplayFilter): number => (filter.enabled && filter.highPassHz ? (Math.log(100) * Math.SQRT2) / (2 * Math.PI * filter.highPassHz) : 0);

/** One section, transposed direct form II, which keeps rounding errors small at low cutoffs. */
class Section {
  private z1 = 0;
  private z2 = 0;
  private readonly dcGain: number;
  constructor(private readonly c: BiquadCoefficients) {
    this.dcGain = (c.b0 + c.b1 + c.b2) / (1 + c.a1 + c.a2);
  }
  /** As if this value had always been there, so that starting causes no jump. Returns the output for it. */
  settle(x: number): number {
    const y = this.dcGain * x;
    this.z2 = this.c.b2 * x - this.c.a2 * y;
    this.z1 = this.c.b1 * x - this.c.a1 * y + this.z2;
    return y;
  }
  next(x: number): number {
    const y = this.c.b0 * x + this.z1;
    this.z1 = this.c.b1 * x - this.c.a1 * y + this.z2;
    this.z2 = this.c.b2 * x - this.c.a2 * y;
    return y;
  }
}

/** All stages for one input, with their memory. The result does not depend on how the samples are bundled. */
export class DisplayFilterChain {
  private readonly sections: Section[];
  private primed = false;
  constructor(stages: Stage[]) {
    this.sections = stages.map((s) => new Section(s.coefficients));
  }
  process(x: number): number {
    if (!Number.isFinite(x)) {
      this.reset();
      return NaN;
    }
    if (!this.primed) {
      let at = x;
      for (const s of this.sections) at = s.settle(at);
      this.primed = true;
    }
    let y = x;
    for (const s of this.sections) y = s.next(y);
    return y;
  }
  reset(): void {
    this.primed = false;
  }
}

/** The filtered twin of a history. It follows the history whenever it is read. */
export class FilteredHistory {
  private readonly chains: DisplayFilterChain[];
  private values: Float64Array[];
  private next: number;
  /** Number of the sample at which the filters last started without a past. */
  startedAt: number;

  constructor(
    readonly history: SignalHistory,
    readonly filters: readonly DisplayFilter[],
    readonly rateHz: number
  ) {
    this.chains = filters.map((f) => new DisplayFilterChain(design(f, rateHz).stages));
    this.values = filters.map(() => new Float64Array(history.capacity));
    this.next = this.startedAt = history.first;
  }

  follow(): void {
    const { history } = this;
    if (this.next < history.first) {
      // Not read for so long that samples were overwritten before they were filtered.
      this.next = this.startedAt = history.first;
      this.chains.forEach((c) => c.reset());
    }
    for (; this.next < history.end; this.next++) {
      const n = this.next;
      if (history.isPauseBefore(n)) {
        this.chains.forEach((c) => c.reset());
        this.startedAt = n;
      }
      const i = n % history.capacity;
      for (let c = 0; c < this.chains.length; c++) this.values[c][i] = this.chains[c].process(history.valueAt(c, n));
    }
  }

  valueAt(channel: number, n: number): number {
    return this.values[channel][n % this.history.capacity];
  }

  /** The same values on a copy of the history. */
  cloneOn(history: SignalHistory): FilteredHistory {
    const copy = new FilteredHistory(history, this.filters, this.rateHz);
    copy.values = this.values.map((v) => v.slice());
    copy.next = this.next;
    copy.startedAt = this.startedAt;
    return copy;
  }
}
