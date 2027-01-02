import { SignalHistory } from './signalHistory';

export interface Bin {
  /** Per input. NaN when there was no usable number. */
  lo: Float64Array;
  hi: Float64Array;
  /** Samples are missing inside this bin or right before it. */
  gap: boolean;
  startMs: number;
  endMs: number;
}

/**
 * The whole history in small: lowest and highest value of every tenth of a second. No peak gets lost, however short.
 * Each full bin is calculated once.
 */
export class Overview {
  readonly size: number;
  private bins = new Map<number, Bin>();

  constructor(readonly history: SignalHistory) {
    this.size = Math.max(1, Math.round(history.sampleRateHz / 10));
  }

  /** Oldest first. The newest bin may still be growing, the oldest may be partly gone. */
  read(from = this.history.first): Bin[] {
    const { history, size } = this;
    const start = Math.max(from, history.first);
    if (history.end <= start) return [];
    const first = Math.floor(start / size);
    const last = Math.floor((history.end - 1) / size);
    for (const id of this.bins.keys()) if (id < first) this.bins.delete(id);
    const out: Bin[] = [];
    for (let id = first; id <= last; id++) {
      const a = Math.max(start, id * size);
      const b = Math.min(history.end, (id + 1) * size);
      const whole = b - a === size;
      const known = whole ? this.bins.get(id) : undefined;
      const bin = known && known.lo.length === history.channelCount ? known : this.make(a, b);
      if (whole) this.bins.set(id, bin);
      out.push(bin);
    }
    return out;
  }

  private make(a: number, b: number): Bin {
    const { history } = this;
    const count = history.channelCount;
    const lo = new Float64Array(count).fill(NaN);
    const hi = new Float64Array(count).fill(NaN);
    let gap = false;
    for (let n = a; n < b; n++) {
      gap ||= history.isBreakBefore(n);
      for (let c = 0; c < count; c++) {
        const v = history.valueAt(c, n);
        if (!(v >= lo[c])) lo[c] = Number.isNaN(v) ? lo[c] : v;
        if (!(v <= hi[c])) hi[c] = Number.isNaN(v) ? hi[c] : v;
      }
    }
    return { lo, hi, gap, startMs: history.timeAt(a), endMs: history.timeAt(b - 1) };
  }
}
