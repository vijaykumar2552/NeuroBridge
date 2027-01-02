/** Plain descriptions of samples that were received. Nothing here is estimated or smoothed. */

export interface ChannelSummary {
  min: number;
  max: number;
  peakToPeak: number;
  /** Root mean square, measured from zero and not from the resting level. */
  rms: number;
}

/** Null without samples, so that “no data” can never look like a value of zero. */
export function summarize(values: readonly number[]): ChannelSummary | null {
  if (values.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  let squares = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    squares += v * v;
  }
  return { min, max, peakToPeak: max - min, rms: Math.sqrt(squares / values.length) };
}

/**
 * Lowest and highest value in each of `columns` equal parts of a long signal, so that a small
 * picture keeps every peak. Missing values are left out; a part without any is null.
 */
export function envelope(length: number, valueAt: (index: number) => number | null, columns: number): Array<[number, number] | null> {
  const n = Math.min(columns, length);
  return Array.from({ length: n }, (_, c) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = Math.floor((c * length) / n); i < Math.floor(((c + 1) * length) / n); i++) {
      const v = valueAt(i);
      if (v === null) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return lo <= hi ? [lo, hi] : null;
  });
}
