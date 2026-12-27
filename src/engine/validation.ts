import { RawFrame } from './types';

export interface ValidationCounters {
  accepted: number;
  rejectedNonFinite: number;
  rejectedOutOfOrder: number;
  /** Samples that should have arrived but did not, estimated from timestamps. */
  missing: number;
  gaps: number;
}

export type ValidationOutcome =
  | { ok: true; gap: boolean }
  | { ok: false; reason: 'non_finite' | 'out_of_order' };

/** Rejects unusable frames and reports time gaps so later stages can restart cleanly. */
export class SampleValidator {
  counters: ValidationCounters = emptyCounters();
  private lastTimeMs: number | null = null;
  private readonly periodMs: number;

  constructor(sampleRateHz: number) {
    this.periodMs = 1000 / sampleRateHz;
  }

  check(frame: RawFrame): ValidationOutcome {
    if (!Number.isFinite(frame.timeMs) || !Number.isFinite(frame.h) || !Number.isFinite(frame.v)) {
      this.counters.rejectedNonFinite += 1;
      return { ok: false, reason: 'non_finite' };
    }
    if (this.lastTimeMs !== null && frame.timeMs <= this.lastTimeMs) {
      this.counters.rejectedOutOfOrder += 1;
      return { ok: false, reason: 'out_of_order' };
    }
    let gap = false;
    if (this.lastTimeMs !== null) {
      const missing = Math.round((frame.timeMs - this.lastTimeMs) / this.periodMs) - 1;
      if (missing > 0) this.counters.missing += missing;
      // More than 40 ms without data can hide the start of a blink.
      gap = frame.afterPause === true || frame.timeMs - this.lastTimeMs > Math.max(40, this.periodMs * 3);
      if (gap) this.counters.gaps += 1;
    }
    this.lastTimeMs = frame.timeMs;
    this.counters.accepted += 1;
    return { ok: true, gap };
  }

  reset(): void {
    this.lastTimeMs = null;
    this.counters = emptyCounters();
  }
}

function emptyCounters(): ValidationCounters {
  return { accepted: 0, rejectedNonFinite: 0, rejectedOutOfOrder: 0, missing: 0, gaps: 0 };
}
