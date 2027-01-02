import { EogSample } from '../utils/eogSimulator';
import {
  ExperimentalThresholds,
  GestureRecognitionResult,
  detectPositivePeaks,
  recognizeGestureFromWindow,
} from '../utils/gestureCalibration';
import { median } from './filters';
import { PipelineSample } from './types';

export interface RecognitionEvent {
  id: number;
  startMs: number;
  endMs: number;
  result: GestureRecognitionResult;
  /** Full width at half height of the first vertical peak, when there is one. */
  blinkWidthMs: number | null;
}

export interface RecognizerTuning {
  /** Fraction of a gesture threshold that opens a segment. */
  openRatio: number;
  /** Fraction of a gesture threshold below which the signal counts as quiet. */
  closeRatio: number;
  /** Quiet time that closes a segment. */
  quietMs: number;
  /** Samples before the opening point that are included in the segment. */
  preRollMs: number;
  /** A deflection longer than this is not a gesture; the resting level is re-acquired. */
  maxSegmentMs: number;
  /** Baseline window: samples from `baselineFromMs` to `baselineToMs` before now. */
  baselineFromMs: number;
  baselineToMs: number;
}

export const DEFAULT_TUNING: RecognizerTuning = {
  openRatio: 0.5,
  closeRatio: 0.35,
  quietMs: 100,
  preRollMs: 160,
  maxSegmentMs: 2400,
  baselineFromMs: 600,
  baselineToMs: 120,
};

/** Rest needed before the resting level may move again. */
const MIN_REST_MS = 160;

/** Full width at half height around the highest point, by linear interpolation. */
export function peakWidthMs(times: number[], values: number[], peakIndex: number): number | null {
  const half = values[peakIndex] / 2;
  if (!(half > 0)) return null;
  let l = peakIndex;
  while (l > 0 && values[l] > half) l--;
  let r = peakIndex;
  while (r < values.length - 1 && values[r] > half) r++;
  if (values[l] > half || values[r] > half) return null;
  const cross = (i: number, j: number) => {
    const span = values[j] - values[i];
    return span === 0 ? times[i] : times[i] + ((half - values[i]) / span) * (times[j] - times[i]);
  };
  return cross(r - 1, r) - cross(l, l + 1);
}

/**
 * Finds candidate gestures in a continuous stream and classifies each one once.
 *
 * Idle: the resting level is the median of a window that ended slightly in the
 * past, so a starting gesture does not pull it along.
 * Active: the resting level is frozen until the signal is quiet again. After a
 * single blink the segment stays open long enough to see a second blink.
 *
 * Classification itself is delegated to `recognizeGestureFromWindow`, so live
 * use and the calibration sandbox share one set of rules.
 */
export class StreamingRecognizer {
  baseH = 0;
  baseV = 0;
  private history: PipelineSample[] = [];
  private segment: PipelineSample[] | null = null;
  private openCount = 0;
  private quietSinceMs: number | null = null;
  private peakRatio = 0;
  private varH = 0;
  private varV = 0;
  private sinceBaseline = 0;
  private baselineReady = false;
  private firstTimeMs: number | null = null;
  /** Samples before this time belong to a gesture and must not shape the resting level. */
  private restFromMs = -Infinity;
  private nextId = 1;
  private readonly tuning: RecognizerTuning;
  private readonly hLeft: number;
  private readonly hRight: number;
  private readonly vBlink: number;

  constructor(
    readonly thresholds: ExperimentalThresholds,
    readonly sampleRateHz: number,
    readonly source: 'SIMULATED' | 'NPG_LITE' = 'SIMULATED',
    tuning: Partial<RecognizerTuning> = {},
    /** Only for the wording of a refusal. */
    readonly unit: string = 'µV'
  ) {
    this.tuning = { ...DEFAULT_TUNING, ...tuning };
    this.hLeft = Math.abs(thresholds.horizontalLeftThresholdUv - thresholds.baselineHorizontalUv);
    this.hRight = Math.abs(thresholds.horizontalRightThresholdUv - thresholds.baselineHorizontalUv);
    this.vBlink = Math.abs(thresholds.blinkThresholdUv - thresholds.baselineVerticalUv);
  }

  /** Exponentially averaged deviation from rest (about 1.5 s memory), gestures excluded. */
  get unrest(): number {
    return Math.sqrt(Math.max(this.varH, this.varV));
  }

  get isActive(): boolean {
    return this.segment !== null;
  }

  /** Smallest deflection that must be detected, used to scale quality limits. */
  get referenceAmplitude(): number {
    return Math.min(this.hLeft, this.hRight, this.vBlink);
  }

  push(sample: PipelineSample): RecognitionEvent | null {
    const t = this.tuning;
    if (this.firstTimeMs === null) this.firstTimeMs = sample.timeMs;
    this.history.push(sample);
    // Trim in batches to keep the per-sample cost constant on average.
    if (this.history.length > this.sampleRateHz * 2) {
      this.history = this.history.slice(-Math.ceil((this.sampleRateHz * t.baselineFromMs) / 1000) - 2);
    }

    if (!this.segment) this.updateBaseline(sample.timeMs);
    if (!this.baselineReady) return null;

    const dh = sample.h - this.baseH;
    const dv = sample.v - this.baseV;
    const ratio = Math.max(
      Math.abs(dh) / (dh < 0 ? this.hLeft : this.hRight),
      Math.abs(dv) / this.vBlink
    );

    if (!this.segment) {
      const k = 1 / (this.sampleRateHz * 1.5);
      this.varH += (dh * dh - this.varH) * k;
      this.varV += (dv * dv - this.varV) * k;
      this.openCount = ratio >= t.openRatio ? this.openCount + 1 : 0;
      // Three consecutive samples, so one spike cannot open a segment.
      if (this.openCount < 3) return null;
      this.openCount = 0;
      const pre = Math.ceil((t.preRollMs / 1000) * this.sampleRateHz);
      this.segment = this.history.slice(-pre);
      this.quietSinceMs = null;
      this.peakRatio = ratio;
      return null;
    }

    this.segment.push(sample);
    const startMs = this.segment[0].timeMs;

    if (sample.timeMs - startMs > t.maxSegmentMs) {
      const event = this.sustained(startMs, sample.timeMs);
      this.restartBaseline();
      return event;
    }

    this.peakRatio = Math.max(this.peakRatio, ratio);
    if (ratio >= t.closeRatio && !this.hasSettled(ratio)) {
      this.quietSinceMs = null;
      return null;
    }
    if (this.quietSinceMs === null) this.quietSinceMs = sample.timeMs;
    if (sample.timeMs - this.quietSinceMs < t.quietMs) return null;
    if (this.awaitingSecondBlink(sample.timeMs)) return null;

    return this.classify(startMs, sample.timeMs);
  }

  /** Discards any partial segment, for example after a gap in the data. */
  reset(): void {
    this.restartBaseline();
  }

  /**
   * With a drifting electrode the signal may never return to the old resting
   * level. It has settled when it came back most of the way and stopped moving.
   * A held gaze stays near its peak, so it does not count as settled.
   */
  private hasSettled(ratio: number): boolean {
    if (ratio > this.peakRatio * 0.65) return false;
    const n = Math.ceil((this.tuning.quietMs / 1000) * this.sampleRateHz);
    const tail = this.segment!.slice(-n);
    const range = (pick: (s: PipelineSample) => number) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const s of tail) {
        const x = pick(s);
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      return hi - lo;
    };
    return (
      range((s) => s.h) < Math.min(this.hLeft, this.hRight) * 0.25 &&
      range((s) => s.v) < this.vBlink * 0.2
    );
  }

  private updateBaseline(nowMs: number): void {
    const t = this.tuning;
    if (nowMs - (this.firstTimeMs ?? nowMs) < t.baselineFromMs) return;
    // Recomputing 50 times a second is far faster than any real baseline change.
    const every = Math.max(1, Math.round(this.sampleRateHz / 50));
    if (this.baselineReady && ++this.sinceBaseline < every) return;
    this.sinceBaseline = 0;
    const from = Math.max(nowMs - t.baselineFromMs, this.restFromMs);
    const to = nowMs - t.baselineToMs;
    const h: number[] = [];
    const v: number[] = [];
    for (let i = this.history.length - 1; i >= 0; i--) {
      const s = this.history[i];
      if (s.timeMs < from) break;
      if (s.timeMs <= to) {
        h.push(s.h);
        v.push(s.v);
      }
    }
    // Keep the frozen level until enough rest has been seen after a gesture.
    if (h.length < (this.sampleRateHz * MIN_REST_MS) / 1000) return;
    this.baseH = median(h);
    this.baseV = median(v);
    this.baselineReady = true;
  }

  private restartBaseline(): void {
    this.segment = null;
    this.quietSinceMs = null;
    this.openCount = 0;
    this.history = [];
    this.restFromMs = -Infinity;
    this.firstTimeMs = null;
    this.baselineReady = false;
  }

  private peaks(window: EogSample[]) {
    return detectPositivePeaks(
      window,
      0,
      this.vBlink * 0.78,
      this.thresholds.doubleBlinkMinGapMs
    );
  }

  private awaitingSecondBlink(nowMs: number): boolean {
    const peaks = this.peaks(this.toWindow(this.segment!));
    return peaks.length === 1 && nowMs - peaks[0].timeMs < this.thresholds.doubleBlinkMaxGapMs + 60;
  }

  /** Baseline-corrected copy in the shape the shared classifier expects. */
  private toWindow(segment: PipelineSample[]): EogSample[] {
    return segment.map((s) => ({
      timeMs: s.timeMs,
      horizontalUv: s.h - this.baseH,
      verticalUv: s.v - this.baseV,
      rawHorizontalUv: s.rawH,
      rawVerticalUv: s.rawV,
      source: 'SIMULATED' as const,
    }));
  }

  private classify(startMs: number, endMs: number): RecognitionEvent {
    const segment = this.segment!;
    // Slow drift during the gesture: subtract the straight line between the
    // resting level before it and the one after it.
    const restN = Math.ceil((this.tuning.quietMs / 1000) * this.sampleRateHz);
    const rest = segment.slice(-restN);
    const endH = median(rest.map((s) => s.h));
    const endV = median(rest.map((s) => s.v));
    const span = Math.max(1, endMs - startMs);
    const window = this.toWindow(segment).map((s) => {
      const p = (s.timeMs - startMs) / span;
      return {
        ...s,
        horizontalUv: s.horizontalUv - p * (endH - this.baseH),
        verticalUv: s.verticalUv - p * (endV - this.baseV),
      };
    });
    let result = recognizeGestureFromWindow(
      window,
      {
        ...this.thresholds,
        baselineHorizontalUv: 0,
        baselineVerticalUv: 0,
        horizontalLeftThresholdUv: -this.hLeft,
        horizontalRightThresholdUv: this.hRight,
        blinkThresholdUv: this.vBlink,
      },
      { requireConfirmation: false, source: this.source, unit: this.unit }
    );

    const times = window.map((s) => s.timeMs);
    const vertical = window.map((s) => s.verticalUv);
    const horizontal = window.map((s) => s.horizontalUv);
    const peaks = this.peaks(window);
    const widthOf = (peak: { timeMs: number }) => peakWidthMs(times, vertical, times.indexOf(peak.timeMs));
    const blinkWidthMs = peaks.length > 0 ? widthOf(peaks[0]) : null;
    // Of the shorter blink. Two natural blinks that happen to follow each other must not pass as a double blink.
    const pairWidthMs = peaks.length === 2 ? Math.min(...peaks.map((p) => widthOf(p) ?? Infinity)) : Infinity;

    const hold = (reason: string) => {
      result = { ...result, gesture: 'uncertain', activatedCommand: false, requiresConfirmation: false, reason };
    };

    const hMax = Math.max(...horizontal);
    const hMin = Math.min(...horizontal);
    const vMax = Math.max(...vertical);
    const vMin = Math.min(...vertical);
    if (result.activatedCommand) {
      if ((result.gesture === 'left' || result.gesture === 'right') && hMax >= this.hRight * 0.8 && hMin <= -this.hLeft * 0.8) {
        hold('Uncertain: the eyes moved both left and right in one movement.');
      } else if ((result.gesture === 'blink' || result.gesture === 'double_blink') && -vMin > vMax * 0.6) {
        hold('Uncertain: the vertical signal swings both ways, which looks like movement rather than a blink.');
      } else if (peaks.length > 2) {
        hold(`Uncertain: ${peaks.length} vertical peaks do not match a single or double blink.`);
      } else if (peaks.length === 2 && result.gesture === 'blink') {
        hold('Uncertain: two blinks were too far apart for a double blink.');
      } else if (
        result.gesture === 'blink' &&
        this.thresholds.minBlinkWidthMs !== undefined &&
        blinkWidthMs !== null &&
        blinkWidthMs < this.thresholds.minBlinkWidthMs
      ) {
        hold(
          `Ignored: this blink was shorter (${Math.round(blinkWidthMs)} ms) than your intentional blinks (at least ${Math.round(this.thresholds.minBlinkWidthMs)} ms).`
        );
      } else if (
        result.gesture === 'double_blink' &&
        this.thresholds.minDoubleBlinkWidthMs !== undefined &&
        pairWidthMs < this.thresholds.minDoubleBlinkWidthMs
      ) {
        hold(
          `Ignored: one of the two blinks was shorter (${Math.round(pairWidthMs)} ms) than in your intentional double blink (at least ${Math.round(this.thresholds.minDoubleBlinkWidthMs)} ms).`
        );
      } else if (
        result.gesture === 'blink' &&
        this.thresholds.maxBlinkWidthMs !== undefined &&
        (blinkWidthMs === null || blinkWidthMs > this.thresholds.maxBlinkWidthMs)
      ) {
        hold('Uncertain: this lasted longer than your blinks, so it may be a look upwards.');
      }
    }

    this.restFromMs = this.quietSinceMs ?? endMs;
    this.baseH = endH;
    this.baseV = endV;
    this.segment = null;
    this.quietSinceMs = null;
    return { id: this.nextId++, startMs, endMs, result, blinkWidthMs };
  }

  private sustained(startMs: number, endMs: number): RecognitionEvent {
    const window = this.toWindow(this.segment!);
    const result = recognizeGestureFromWindow(window, this.thresholds, { cooldownActive: true, source: this.source });
    return {
      id: this.nextId++,
      startMs,
      endMs,
      blinkWidthMs: null,
      result: {
        ...result,
        gesture: 'uncertain',
        reason: 'Uncertain: the signal stayed away from rest for too long. The resting level is being measured again.',
      },
    };
  }
}
