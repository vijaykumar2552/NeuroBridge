import { segmentsBack, welch } from './spectrum';
import { SignalHistory } from './signalHistory';
import { WindowId } from './windows';

/**
 * How the spectrum changed over time: one segment of N samples for every step. Steps are counted from the start of the
 * source, so a column that was calculated once stays valid as long as it is on show. A segment that would lie across
 * missing samples is no column but a gap.
 */
export class SpectrumHistory {
  /** Samples from one column to the next: a quarter of a second, in whole samples. */
  readonly step: number;
  /** Density by number of the step. Null: there cannot be one, because samples are missing. */
  private columns = new Map<number, Float64Array | null>();
  /** Steps at which samples had not arrived or were already gone are asked again. */
  calculated = 0;

  constructor(
    readonly history: SignalHistory,
    private readonly valueAt: (n: number) => number,
    readonly size: number,
    readonly rateHz: number,
    readonly window: WindowId = 'hann'
  ) {
    this.step = Math.max(1, Math.round(rateHz / 4));
  }

  /** Number of the newest step that ends at or before sample `end`, and of the oldest whose segment starts at `from`. */
  stepsBetween(from: number, end: number): { first: number; last: number } {
    return { first: Math.ceil((from + this.size) / this.step), last: Math.floor(end / this.step) };
  }

  /** The end of the segment of a step: the number after its last sample. */
  endOf(step: number): number {
    return step * this.step;
  }

  /**
   * Calculates what is missing between two samples, newest first and at most `most` columns at once, so that a new
   * choice never stops the page. Returns whether everything is there.
   */
  update(from: number, end: number, most: number): boolean {
    const { first, last } = this.stepsBetween(Math.max(from, this.history.first), Math.min(end, this.history.end));
    for (const step of this.columns.keys()) if (step < first) this.columns.delete(step);
    for (let step = last; step >= first; step--) {
      if (this.columns.has(step)) continue;
      if (most-- <= 0) return false;
      const to = this.endOf(step);
      const starts = segmentsBack(to - this.size, to, this.size, 1, (n) => !Number.isNaN(this.valueAt(n)), (n) => !this.history.isBreakBefore(n));
      this.columns.set(step, welch(this.valueAt, starts, this.size, this.rateHz, this.window)?.density ?? null);
      this.calculated++;
    }
    return true;
  }

  /** Undefined: not calculated. Null: samples are missing. */
  column(step: number): Float64Array | null | undefined {
    return this.columns.get(step);
  }
}
