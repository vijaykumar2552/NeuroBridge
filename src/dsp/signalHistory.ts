/**
 * Everything the active source delivered during the last minute, for looking at it: every input of the
 * board, with its own time stamps, exactly as received. Recognition does not use it, and it never adds,
 * repeats or repairs a sample.
 *
 * Samples are addressed by their number since the start of the source, so a reader can continue where it
 * stopped. Numbers below `first` have been overwritten.
 */
export const HISTORY_SECONDS = 60;
/** More missing samples than this in one place are a pause. Filters start again after it, as in the pipeline. */
export const PAUSE_MS = 40;

export class SignalHistory {
  readonly capacity: number;
  readonly periodMs: number;
  /** Numbers of the oldest sample still held, and of the next one to come. */
  first = 0;
  end = 0;
  /** Samples that are missing according to the time stamps. */
  missing = 0;
  /** Breaks after which nobody knows how many samples are missing, if any. Never turned into a number of samples. */
  unknownPauses = 0;
  /** Samples that came with a time that was not a number, or was not later than the one before. Not kept. */
  rejected = 0;
  /** Kept samples in which at least one input was not a number. */
  invalid = 0;
  private times: Float64Array;
  private before: Uint32Array;
  private unknown: Uint8Array;
  private values: Float64Array[] = [];

  constructor(
    readonly sampleRateHz: number,
    readonly seconds: number = HISTORY_SECONDS
  ) {
    if (!(Number.isFinite(sampleRateHz) && sampleRateHz > 0)) throw new RangeError('The sample rate must be a positive number.');
    this.capacity = Math.ceil(sampleRateHz * seconds);
    this.periodMs = 1000 / sampleRateHz;
    this.times = new Float64Array(this.capacity);
    this.before = new Uint32Array(this.capacity);
    this.unknown = new Uint8Array(this.capacity);
  }

  /** Known from the first sample on, never assumed. */
  get channelCount(): number {
    return this.values.length;
  }

  get length(): number {
    return this.end - this.first;
  }

  push(timeMs: number, channels: ArrayLike<number>, afterPause = false): void {
    // Another number of inputs is another signal. Both cannot be shown as one.
    if (channels.length !== this.values.length) this.restart(channels.length);
    const last = this.end > this.first ? this.timeAt(this.end - 1) : null;
    if (!Number.isFinite(timeMs) || (last !== null && timeMs <= last)) {
      this.rejected += 1;
      return;
    }
    const skipped = last === null ? 0 : Math.max(0, Math.round((timeMs - last) / this.periodMs) - 1);
    this.missing += skipped;
    const i = this.end % this.capacity;
    this.times[i] = timeMs;
    this.before[i] = skipped;
    this.unknown[i] = afterPause && last !== null ? 1 : 0;
    this.unknownPauses += this.unknown[i];
    let sound = true;
    for (let c = 0; c < channels.length; c++) {
      const v = channels[c];
      sound &&= Number.isFinite(v);
      this.values[c][i] = Number.isFinite(v) ? v : NaN;
    }
    if (!sound) this.invalid += 1;
    this.end += 1;
    if (this.end - this.first > this.capacity) this.first = this.end - this.capacity;
  }

  timeAt(n: number): number {
    return this.times[n % this.capacity];
  }

  /** NaN when the source delivered no usable number. */
  valueAt(channel: number, n: number): number {
    return this.values[channel][n % this.capacity];
  }

  /** How many samples are missing right before this one. */
  missingBefore(n: number): number {
    return n === this.first ? 0 : this.before[n % this.capacity];
  }

  /** The source was silent before this one, and its counter cannot tell whether samples were lost in that time. */
  isUnknownPauseBefore(n: number): boolean {
    return n !== this.first && this.unknown[n % this.capacity] === 1;
  }

  /** This sample does not simply follow the one before it. */
  isBreakBefore(n: number): boolean {
    return this.missingBefore(n) > 0 || this.isUnknownPauseBefore(n);
  }

  /** So long that filters start again. */
  isPauseBefore(n: number): boolean {
    return this.isUnknownPauseBefore(n) || this.missingBefore(n) * this.periodMs > PAUSE_MS;
  }

  /** Number of the first sample at or after this time. */
  at(timeMs: number): number {
    let lo = this.first;
    let hi = this.end;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.timeAt(mid) < timeMs) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** A copy that no longer changes, for looking at a moment in peace. */
  clone(): SignalHistory {
    const copy = new SignalHistory(this.sampleRateHz, this.seconds);
    Object.assign(copy, { first: this.first, end: this.end, missing: this.missing, unknownPauses: this.unknownPauses, rejected: this.rejected, invalid: this.invalid });
    copy.times = this.times.slice();
    copy.before = this.before.slice();
    copy.unknown = this.unknown.slice();
    copy.values = this.values.map((v) => v.slice());
    return copy;
  }

  private restart(channelCount: number): void {
    this.values = Array.from({ length: channelCount }, () => new Float64Array(this.capacity));
    this.first = this.end;
  }
}

/**
 * Compares the time stamps of a device with the clock of this computer. The stamps count samples at the
 * nominal rate; when the board really runs faster or slower, the two drift apart.
 */
export class RateMeter {
  private points: Array<{ at: number; timeMs: number }> = [];
  constructor(private readonly nominalHz: number) {}

  add(atMs: number, timeMs: number): void {
    const last = this.points[this.points.length - 1];
    // After silence the two clocks no longer describe one steady flow.
    if (last && (atMs < last.at || atMs - last.at > 1000 || timeMs <= last.timeMs)) this.points = [];
    if (last && this.points.length && atMs - last.at < 40) return;
    this.points.push({ at: atMs, timeMs });
    while (this.points.length > 2 && atMs - this.points[0].at > 30_000) this.points.shift();
  }

  /** Slope of a straight line through at least five seconds of arrivals, or null while that is too uncertain. */
  read(): MeasuredRate | null {
    const p = this.points;
    const n = p.length;
    if (n < 20) return null;
    const spanMs = p[n - 1].at - p[0].at;
    if (spanMs < 5000) return null;
    let mx = 0;
    let my = 0;
    for (const q of p) {
      mx += q.at / n;
      my += q.timeMs / n;
    }
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const q of p) {
      sxx += (q.at - mx) ** 2;
      sxy += (q.at - mx) * (q.timeMs - my);
      syy += (q.timeMs - my) ** 2;
    }
    const slope = sxy / sxx;
    const error = Math.sqrt(Math.max(0, syy - slope * sxy) / (n - 2) / sxx);
    return { hz: this.nominalHz * slope, errorHz: 2 * this.nominalHz * error, spanMs };
  }
}

export interface MeasuredRate {
  hz: number;
  /** Twice the standard error of the slope. */
  errorHz: number;
  spanMs: number;
}

/**
 * The rate that frequencies are calculated with. The nominal rate stands unless the measurement clearly
 * contradicts it: by more than one percent, and by more than its own uncertainty.
 */
export function rateForAnalysis(nominalHz: number, measured: MeasuredRate | null): { hz: number; from: 'nominal' | 'measured' } {
  if (measured && measured.spanMs >= 10_000 && measured.errorHz < nominalHz * 0.005 && Math.abs(measured.hz - nominalHz) > Math.max(nominalHz * 0.01, 2 * measured.errorHz)) {
    // Whole hertz: the last digits of the measurement change all the time and mean nothing.
    return { hz: Math.round(measured.hz), from: 'measured' };
  }
  return { hz: nominalHz, from: 'nominal' };
}
