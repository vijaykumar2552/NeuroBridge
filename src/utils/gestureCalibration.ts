/**
 * Experimental EOG Calibration & Gesture Recognition Engine.
 *
 * IMPORTANT DISCLAIMER:
 * - All thresholds and confidence metrics defined here are EXPERIMENTAL
 *   heuristics calculated directly from captured waveform statistics.
 * - No universal clinical thresholds are assumed or claimed.
 * - Uncertain, noisy, or ambiguous events NEVER activate commands.
 * - The simulator capture helper is kept strictly separate from future
 *   physical NPG Lite acquisition streams (`src/device/`).
 */

import {
  ActiveEogPulse,
  CalibrationProfile,
  EVENT_DURATIONS_MS,
  EogSample,
  SIMULATED_SAMPLE_RATE_HZ,
  SimulationConfig,
  generateEogSample,
} from './eogSimulator';
import type { CalibrationConditions } from '../engine/calibration';
import { ChannelFilter, median } from '../engine/filters';
import { DEFAULT_FILTER_SETTINGS } from '../engine/types';

export type CalibrationStageId =
  | 'baseline'
  | 'noise'
  | 'look_left'
  | 'look_right'
  | 'blink'
  | 'repeated';

export type RecognizedGestureKind =
  | 'left'
  | 'right'
  | 'blink'
  | 'double_blink'
  | 'no_event'
  | 'uncertain';

export interface CalibrationStageCapture {
  stageId: CalibrationStageId;
  sampleCount: number;
  durationMs: number;
  meanHorizontalUv: number;
  meanVerticalUv: number;
  stdDevHorizontalUv: number;
  stdDevVerticalUv: number;
  rmsDiffNoiseUv: number;
  /** Resting level of this step. Absent in older profiles, which measured their peaks from zero. */
  restHorizontalUv?: number;
  restVerticalUv?: number;
  /** Largest distance from the resting level, with its sign. */
  peakHorizontalUv: number;
  peakVerticalUv: number;
  peakCountV: number;
  peakGapMs: number | null;
  /** Full width at half height of the first vertical peak. Absent in older profiles. */
  peakWidthMs?: number | null;
  /** The same for the second peak. */
  secondPeakWidthMs?: number | null;
  source: 'SIMULATED' | 'NPG_LITE';
  capturedAt: string;
}

export interface ExperimentalThresholds {
  baselineHorizontalUv: number;
  baselineVerticalUv: number;
  noiseStdDevUv: number;
  rmsDiffNoiseUv: number;
  horizontalLeftThresholdUv: number;
  horizontalRightThresholdUv: number;
  blinkThresholdUv: number;
  doubleBlinkMinGapMs: number;
  doubleBlinkMaxGapMs: number;
  uncertaintyBandRatio: number;
  maxNoiseRatioFactor: number;
  /**
   * Shortest blink (full width at half height) treated as intentional. Set only
   * when calibration measured an intentional blink; natural blinks tend to be shorter.
   */
  minBlinkWidthMs?: number;
  /** Longest blink accepted. Longer upward deflections are usually a look upwards. */
  maxBlinkWidthMs?: number;
  /** The same as `minBlinkWidthMs`, for each of the two blinks of a double blink. */
  minDoubleBlinkWidthMs?: number;
}

export interface CalibrationQualityReport {
  overallTier: 'Adequate' | 'Marginal' | 'Noisy';
  separationLeft: number;
  separationRight: number;
  separationBlink: number;
  noiseStdDevUv: number;
  rmsDiffNoiseUv: number;
  repeatedPeakCount: number;
  symmetryDiffPct: number;
  warnings: string[];
  formulaNote: string;
}

export interface SavedCalibrationProfile {
  id: string;
  name: string;
  source: 'SIMULATED' | 'NPG_LITE';
  createdAt: string;
  profile: CalibrationProfile;
  thresholds: ExperimentalThresholds;
  qualityReport: CalibrationQualityReport;
  captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>>;
  /** Sample rate, unit and filters used during capture. Absent in older profiles. */
  conditions?: CalibrationConditions;
}

export interface ConfidenceBreakdown {
  thresholdMargin: number;
  noiseSeparation: number;
  channelPurity: number;
  timingMatch?: number;
}

export interface GestureRecognitionOptions {
  minConfidence?: number;
  cooldownActive?: boolean;
  requireConfirmation?: boolean;
  source?: 'SIMULATED' | 'NPG_LITE';
  /** What the numbers of the window are, for the wording only. An uncalibrated device delivers counts. */
  unit?: string;
}

export interface GestureRecognitionResult {
  gesture: RecognizedGestureKind;
  activatedCommand: boolean;
  requiresConfirmation: boolean;
  confidence: number;
  confidenceBreakdown: ConfidenceBreakdown;
  reason: string;
  metrics: {
    peakH: number;
    peakV: number;
    baselineH: number;
    baselineV: number;
    diffRmsNoiseUv: number;
    crossTalkRatio: number;
    peakCountV: number;
    peakGapMs: number | null;
  };
  source: 'SIMULATED' | 'NPG_LITE';
}

export interface ProfileComparisonRow {
  metric: string;
  unit: string;
  valueA: number;
  valueB: number;
  delta: number;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function stdDev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  let sq = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - avg;
    sq += d * d;
  }
  return Math.sqrt(sq / (values.length - 1));
}

function computeRmsDiff(samples: EogSample[]): number {
  if (samples.length < 2) return 0;
  let sumSq = 0;
  for (let i = 1; i < samples.length; i++) {
    const dh = samples[i].horizontalUv - samples[i - 1].horizontalUv;
    const dv = samples[i].verticalUv - samples[i - 1].verticalUv;
    sumSq += (dh * dh + dv * dv) * 0.5;
  }
  return Math.sqrt(sumSq / (samples.length - 1));
}

/**
 * Counts distinct positive vertical peaks exceeding `thresholdUv` with a minimum
 * refractory spacing so noisy shoulders aren't double-counted.
 */
export function detectPositivePeaks(
  samples: EogSample[],
  baselineV: number,
  thresholdUv: number,
  minGapMs = 150
): Array<{ timeMs: number; valueUv: number }> {
  const peaks: Array<{ timeMs: number; valueUv: number }> = [];
  let inPeak = false;
  let bestTime = 0;
  let bestVal = -Infinity;

  for (let i = 0; i < samples.length; i++) {
    const v = samples[i].verticalUv - baselineV;
    if (v >= thresholdUv) {
      if (!inPeak || v > bestVal) {
        bestVal = v;
        bestTime = samples[i].timeMs;
      }
      inPeak = true;
    } else if (inPeak && v < thresholdUv * 0.6) {
      const prev = peaks[peaks.length - 1];
      if (!prev || bestTime - prev.timeMs >= minGapMs) {
        peaks.push({ timeMs: bestTime, valueUv: bestVal });
      } else if (bestVal > prev.valueUv) {
        peaks[peaks.length - 1] = { timeMs: bestTime, valueUv: bestVal };
      }
      inPeak = false;
      bestVal = -Infinity;
    }
  }

  if (inPeak) {
    const prev = peaks[peaks.length - 1];
    if (!prev || bestTime - prev.timeMs >= minGapMs) {
      peaks.push({ timeMs: bestTime, valueUv: bestVal });
    } else if (bestVal > prev.valueUv) {
      peaks[peaks.length - 1] = { timeMs: bestTime, valueUv: bestVal };
    }
  }

  return peaks;
}

/** Part of a step, at its start or end, in which the eyes are taken to rest. */
const REST_MS = 200;

/**
 * Summarizes raw captured samples for any calibration stage. Works identically
 * on synthetic simulator streams or future NPG Lite hardware sample buffers.
 *
 * Movements are measured from the resting level of the same step, because a device
 * does not rest at zero and its resting level moves slowly. That level comes from the
 * start or the end of the step, whichever is nearer to the level of the rest step, so
 * that it still fits when a movement began too early or ended too late.
 */
export function analyzeStageCapture(
  stageId: CalibrationStageId,
  samples: EogSample[],
  source: 'SIMULATED' | 'NPG_LITE',
  capturedAtIso: string,
  referenceBaselineV = 0,
  referenceBaselineH = 0
): CalibrationStageCapture {
  if (samples.length === 0) {
    return {
      stageId,
      sampleCount: 0,
      durationMs: 0,
      meanHorizontalUv: 0,
      meanVerticalUv: 0,
      stdDevHorizontalUv: 0,
      stdDevVerticalUv: 0,
      rmsDiffNoiseUv: 0,
      restHorizontalUv: 0,
      restVerticalUv: 0,
      peakHorizontalUv: 0,
      peakVerticalUv: 0,
      peakCountV: 0,
      peakGapMs: null,
      source,
      capturedAt: capturedAtIso,
    };
  }

  const hVals = samples.map((s) => s.horizontalUv);
  const vVals = samples.map((s) => s.verticalUv);
  const meanH = mean(hVals);
  const meanV = mean(vVals);
  const sdH = stdDev(hVals, meanH);
  const sdV = stdDev(vVals, meanV);
  const rmsDiff = computeRmsDiff(samples);

  const startMs = samples[0].timeMs;
  const endMs = samples[samples.length - 1].timeMs;
  const restOf = (values: number[], reference: number) => {
    const first = median(values.filter((_, i) => samples[i].timeMs - startMs <= REST_MS));
    const last = median(values.filter((_, i) => endMs - samples[i].timeMs <= REST_MS));
    return Math.abs(last - reference) < Math.abs(first - reference) ? last : first;
  };
  const restH = restOf(hVals, referenceBaselineH);
  const restV = restOf(vVals, referenceBaselineV);

  // Use signed peak with largest magnitude
  let peakH = 0;
  let peakV = 0;
  for (let i = 0; i < samples.length; i++) {
    const dh = hVals[i] - restH;
    const dv = vVals[i] - restV;
    if (Math.abs(dh) > Math.abs(peakH)) peakH = dh;
    if (Math.abs(dv) > Math.abs(peakV)) peakV = dv;
  }

  const peakThresh = Math.max(40, Math.abs(peakV) * 0.55);
  const peaks = detectPositivePeaks(samples, restV, peakThresh, 150);
  const peakGapMs =
    peaks.length >= 2 ? Math.round(peaks[1].timeMs - peaks[0].timeMs) : null;

  // Width of a blink-like peak at half its height. Null when the step does not hold all of it.
  const widthOf = (peak: { timeMs: number } | undefined): number | null => {
    if (!peak) return null;
    const at = samples.findIndex((s) => s.timeMs === peak.timeMs);
    const half = (vVals[at] - restV) / 2 + restV;
    let l = at;
    let r = at;
    while (l > 0 && vVals[l] > half) l--;
    while (r < vVals.length - 1 && vVals[r] > half) r++;
    return vVals[l] <= half && vVals[r] <= half ? Math.round(samples[r].timeMs - samples[l].timeMs) : null;
  };

  return {
    stageId,
    sampleCount: samples.length,
    durationMs: Math.round(endMs - startMs),
    meanHorizontalUv: Number(meanH.toFixed(1)),
    meanVerticalUv: Number(meanV.toFixed(1)),
    stdDevHorizontalUv: Number(sdH.toFixed(1)),
    stdDevVerticalUv: Number(sdV.toFixed(1)),
    rmsDiffNoiseUv: Number(rmsDiff.toFixed(1)),
    restHorizontalUv: Number(restH.toFixed(1)),
    restVerticalUv: Number(restV.toFixed(1)),
    peakHorizontalUv: Number(peakH.toFixed(1)),
    peakVerticalUv: Number(peakV.toFixed(1)),
    peakCountV: peaks.length,
    peakGapMs,
    peakWidthMs: widthOf(peaks[0]),
    secondPeakWidthMs: widthOf(peaks[1]),
    source,
    capturedAt: capturedAtIso,
  };
}

/**
 * Estimates per-user experimental thresholds strictly from the user's captured
 * resting baseline, noise estimate, gaze deflections, blink, and repeated gesture.
 *
 * The thresholds are distances from the resting level, so their baseline is zero. In use,
 * the resting level is measured continuously and may differ from the one during calibration.
 */
export function estimateExperimentalThresholds(
  captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>>
): { thresholds: ExperimentalThresholds; qualityReport: CalibrationQualityReport } {
  const base = captures.baseline;
  const noise = captures.noise;
  const left = captures.look_left;
  const right = captures.look_right;
  const blink = captures.blink;
  const repeated = captures.repeated;

  const noiseStdDevUv = Number(
    Math.max(
      1,
      noise
        ? Math.max(noise.stdDevHorizontalUv, noise.stdDevVerticalUv)
        : base
        ? Math.max(base.stdDevHorizontalUv, base.stdDevVerticalUv)
        : 8
    ).toFixed(1)
  );
  const rmsDiffNoiseUv = Number(
    Math.max(0.5, noise?.rmsDiffNoiseUv ?? base?.rmsDiffNoiseUv ?? 4).toFixed(1)
  );

  const leftMag = left ? Math.abs(left.peakHorizontalUv) : 0;
  const rightMag = right ? Math.abs(right.peakHorizontalUv) : 0;
  const blinkMag = blink ? Math.abs(blink.peakVerticalUv) : 0;

  // Experimental rule: threshold must sit above BOTH noise multiple AND fraction of user peak
  const leftDelta = Math.max(noiseStdDevUv * 3.0, leftMag * 0.56);
  const rightDelta = Math.max(noiseStdDevUv * 3.0, rightMag * 0.56);
  const blinkDelta = Math.max(noiseStdDevUv * 3.5, blinkMag * 0.6);

  const measuredGap = repeated?.peakGapMs ?? null;
  const doubleBlinkMinGapMs = 150;
  const doubleBlinkMaxGapMs = measuredGap
    ? Math.max(420, Math.min(950, Math.round(measuredGap * 1.48)))
    : 720;
  const shorterBlinkMs = Math.min(repeated?.peakWidthMs ?? Infinity, repeated?.secondPeakWidthMs ?? Infinity);

  const separationLeft = Number((leftMag / Math.max(noiseStdDevUv, 1)).toFixed(2));
  const separationRight = Number((rightMag / Math.max(noiseStdDevUv, 1)).toFixed(2));
  const separationBlink = Number((blinkMag / Math.max(noiseStdDevUv, 1)).toFixed(2));

  const avgLR = (leftMag + rightMag) * 0.5;
  const symmetryDiffPct =
    avgLR > 1 ? Math.round((Math.abs(leftMag - rightMag) / avgLR) * 100) : 0;

  const warnings: string[] = [];
  let penalties = 0;

  if (!base || !noise || !left || !right || !blink || !repeated) {
    warnings.push('Incomplete calibration: missing one or more gesture stages.');
    penalties += 1;
  }
  if (separationLeft > 0 && separationLeft < 6.5) {
    warnings.push(`Left deflection separation ratio is low (${separationLeft}× noise σ).`);
    penalties += 1;
  }
  if (separationRight > 0 && separationRight < 6.5) {
    warnings.push(`Right deflection separation ratio is low (${separationRight}× noise σ).`);
    penalties += 1;
  }
  if (separationBlink > 0 && separationBlink < 8.0) {
    warnings.push(`Blink separation ratio is low (${separationBlink}× noise σ).`);
    penalties += 1;
  }
  if (symmetryDiffPct > 35) {
    warnings.push(`Left/Right amplitude asymmetry is elevated (${symmetryDiffPct}%).`);
  }
  if (repeated && repeated.peakCountV < 2) {
    warnings.push(
      'Repeated gesture capture detected fewer than 2 distinct peaks — using fallback timing window.'
    );
    penalties += 1;
  }
  if (noiseStdDevUv > 10.5 || rmsDiffNoiseUv > 9.5) {
    warnings.push('Elevated resting noise floor detected — expect more uncertain rejections.');
    penalties += 1;
  }

  const overallTier: CalibrationQualityReport['overallTier'] =
    penalties >= 2 ? 'Noisy' : penalties === 1 ? 'Marginal' : 'Adequate';

  return {
    thresholds: {
      baselineHorizontalUv: 0,
      baselineVerticalUv: 0,
      noiseStdDevUv,
      rmsDiffNoiseUv,
      horizontalLeftThresholdUv: Number((-leftDelta).toFixed(1)),
      horizontalRightThresholdUv: Number(rightDelta.toFixed(1)),
      blinkThresholdUv: Number(blinkDelta.toFixed(1)),
      doubleBlinkMinGapMs,
      doubleBlinkMaxGapMs,
      uncertaintyBandRatio: 0.18,
      maxNoiseRatioFactor: 3.4,
      ...(blink?.peakWidthMs ? {
            minBlinkWidthMs: Math.round(blink.peakWidthMs * 0.75),
            maxBlinkWidthMs: Math.round(blink.peakWidthMs * 2.5),
          } : {}),
      ...(Number.isFinite(shorterBlinkMs) ? { minDoubleBlinkWidthMs: Math.round(shorterBlinkMs * 0.75) } : {}),
    },
    qualityReport: {
      overallTier,
      separationLeft,
      separationRight,
      separationBlink,
      noiseStdDevUv,
      rmsDiffNoiseUv,
      repeatedPeakCount: repeated?.peakCountV ?? 0,
      symmetryDiffPct,
      warnings,
      formulaNote:
        'Separation ratio = |peak − resting level| / max(noiseStdDev, 1). Experimental heuristic only — not clinically validated.',
    },
  };
}

/**
 * A movement must stand out this far from the noise. In 2400 simulated steps without a movement,
 * even noise alone never reached 4.8 times its standard deviation.
 */
const MIN_SEPARATION = 5;

export interface MeasurementProblem {
  text: string;
  /** What the person can do about it. */
  advice: string;
}

/**
 * Reasons why a measurement must not be used to control anything. Empty means it may be used.
 *
 * Every step must show its movement, in the direction that belongs to it: left lowers and right raises the
 * horizontal signal, and a blink raises the vertical one. Missing or damaged values count as a problem.
 */
export function measurementProblems(
  measurement: Pick<SavedCalibrationProfile, 'source' | 'captures' | 'qualityReport'>
): MeasurementProblem[] {
  const { look_left: left, look_right: right, blink, repeated } = measurement.captures ?? {};
  const report = measurement.qualityReport as CalibrationQualityReport | undefined;
  const device = measurement.source === 'NPG_LITE';
  const problems: MeasurementProblem[] = [];
  const repeat = device
    ? 'Repeat this, and move only while “Measuring now” is shown. If it happens again, check the electrodes.'
    : 'Set “Signal condition” to Stable in the Signal Monitor, then measure again.';

  if ([left, right, blink, repeated].every((step) => step?.restHorizontalUv !== undefined)) {
    // Written so that a missing value or one that is not a number fails.
    const shows = (peak: number) => Math.abs(peak) >= MIN_SEPARATION * (report?.noiseStdDevUv ?? NaN);
    const h = [left!.peakHorizontalUv, right!.peakHorizontalUv];
    const v = [blink!.peakVerticalUv, repeated!.peakVerticalUv];

    const still = (['Look left', 'Look right', 'Blink', 'Double blink'] as const).filter((_, i) => !shows([...h, ...v][i]));
    if (still.length > 0) {
      const names = still.map((name) => `“${name}”`).join(', ').replace(/, ([^,]*)$/, ' and $1');
      problems.push({ text: `No clear movement was measured in ${names}.`, advice: repeat });
    }
    if (h.every(shows)) {
      if (h[0] > 0 && h[1] < 0) {
        problems.push({
          text: 'Left and right are exchanged.',
          advice: 'Under Device, switch “Reverse direction” for the horizontal signal. Then measure again.',
        });
      } else if (!(h[0] < 0 && h[1] > 0)) {
        problems.push({ text: '“Look left” and “Look right” moved the signal the same way.', advice: repeat });
      }
    }
    if (v.every(shows)) {
      if (v[0] < 0 && v[1] < 0) {
        problems.push({
          text: 'Blinks move the signal down instead of up.',
          advice: 'Under Device, switch “Reverse direction” for the vertical signal. Then measure again.',
        });
      } else if (!(v[0] > 0 && v[1] > 0)) {
        problems.push({ text: '“Blink” and “Double blink” moved the signal in opposite ways.', advice: repeat });
      } else if (!blink!.peakWidthMs) {
        problems.push({ text: 'No complete blink was measured in “Blink”.', advice: repeat });
      } else if (!(repeated!.peakCountV >= 2 && (repeated!.peakWidthMs || repeated!.secondPeakWidthMs))) {
        problems.push({ text: 'Two complete blinks were not measured in “Double blink”.', advice: repeat });
      }
    }
  } else if (device) {
    problems.push({ text: 'This calibration does not say how its movements were measured.', advice: 'Measure again.' });
  }
  if (problems.length === 0 && report?.overallTier === 'Noisy') {
    problems.push({
      text: 'The signal was too noisy while measuring.',
      advice: device ? 'Sit still, check the electrodes and measure everything again.' : repeat,
    });
  }
  return problems;
}

export function buildSavedCalibrationProfile(options: {
  id: string;
  name: string;
  captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>>;
  source: 'SIMULATED' | 'NPG_LITE';
  createdAtIso: string;
  conditions?: CalibrationConditions;
}): SavedCalibrationProfile {
  const { thresholds, qualityReport } = estimateExperimentalThresholds(options.captures);
  const profile: CalibrationProfile = {
    isCalibrated: true,
    savedAt: options.createdAtIso,
    horizontalLeftThresholdUv: Math.round(thresholds.horizontalLeftThresholdUv),
    horizontalRightThresholdUv: Math.round(thresholds.horizontalRightThresholdUv),
    verticalUpThresholdUv: Math.round(thresholds.baselineVerticalUv + Math.abs(thresholds.blinkThresholdUv - thresholds.baselineVerticalUv) * 0.58),
    verticalDownThresholdUv: Math.round(thresholds.baselineVerticalUv - Math.abs(thresholds.blinkThresholdUv - thresholds.baselineVerticalUv) * 0.58),
    blinkThresholdUv: Math.round(thresholds.blinkThresholdUv),
    baselineNoiseUv: Math.round(thresholds.noiseStdDevUv),
    note: `Experimental profile "${options.name}" (${options.source}) — separation L:${qualityReport.separationLeft}× R:${qualityReport.separationRight}× Blink:${qualityReport.separationBlink}×. Not clinically validated.`,
  };

  return {
    id: options.id,
    name: options.name,
    source: options.source,
    createdAt: options.createdAtIso,
    profile,
    thresholds,
    qualityReport,
    captures: options.captures,
    ...(options.conditions ? { conditions: options.conditions } : {}),
  };
}

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

/** A movement with less confidence than this is never called recognised. */
export const MIN_CONFIDENCE = 0.58;

/**
 * Deterministic experimental gesture recognizer with explicit confidence math
 * and strict false-trigger prevention.
 *
 * Confidence formula (defined & tested):
 *   confidence = 0.45 * thresholdMargin + 0.30 * noiseSeparation + 0.25 * channelPurity
 *   (and for double_blink: weighted 0.85 * baseScore + 0.15 * timingMatch)
 *
 * Any uncertain, noisy, simultaneous H+V artifact, sub-margin, or cooldown-blocked
 * window strictly returns `activatedCommand: false`.
 */
export function recognizeGestureFromWindow(
  samples: EogSample[],
  thresholds: ExperimentalThresholds,
  options: GestureRecognitionOptions = {}
): GestureRecognitionResult {
  const minConfidence = options.minConfidence ?? MIN_CONFIDENCE;
  const source = options.source ?? 'SIMULATED';
  const requireConfirmation = options.requireConfirmation ?? true;
  const emptyBreakdown: ConfidenceBreakdown = {
    thresholdMargin: 0,
    noiseSeparation: 0,
    channelPurity: 0,
  };

  if (samples.length < 6) {
    return {
      gesture: 'no_event',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence: 0,
      confidenceBreakdown: emptyBreakdown,
      reason: 'Window too short to evaluate gesture.',
      metrics: {
        peakH: 0,
        peakV: 0,
        baselineH: thresholds.baselineHorizontalUv,
        baselineV: thresholds.baselineVerticalUv,
        diffRmsNoiseUv: 0,
        crossTalkRatio: 0,
        peakCountV: 0,
        peakGapMs: null,
      },
      source,
    };
  }

  const baseH = thresholds.baselineHorizontalUv;
  const baseV = thresholds.baselineVerticalUv;
  const diffRms = Number(computeRmsDiff(samples).toFixed(1));

  let peakH = 0;
  let peakV = 0;
  for (let i = 0; i < samples.length; i++) {
    const dh = samples[i].horizontalUv - baseH;
    const dv = samples[i].verticalUv - baseV;
    if (Math.abs(dh) > Math.abs(peakH)) peakH = dh;
    if (Math.abs(dv) > Math.abs(peakV)) peakV = dv;
  }

  const leftThreshMag = Math.max(20, Math.abs(thresholds.horizontalLeftThresholdUv - baseH));
  const rightThreshMag = Math.max(20, Math.abs(thresholds.horizontalRightThresholdUv - baseH));
  const blinkThreshMag = Math.max(30, Math.abs(thresholds.blinkThresholdUv - baseV));

  const absH = Math.abs(peakH);
  const absV = Math.abs(peakV);
  const dominantMag = Math.max(absH, absV);
  const otherMag = Math.min(absH, absV);
  const crossTalkRatio = Number((dominantMag > 1 ? otherMag / dominantMag : 0).toFixed(2));

  const peaksV = detectPositivePeaks(samples, baseV, blinkThreshMag * 0.78, thresholds.doubleBlinkMinGapMs);
  const peakGapMs =
    peaksV.length >= 2 ? Math.round(peaksV[1].timeMs - peaksV[0].timeMs) : null;

  const baseMetrics = {
    peakH: Number(peakH.toFixed(1)),
    peakV: Number(peakV.toFixed(1)),
    baselineH: baseH,
    baselineV: baseV,
    diffRmsNoiseUv: diffRms,
    crossTalkRatio,
    peakCountV: peaksV.length,
    peakGapMs,
  };

  // Guard 1: Cooldown prevents rapid repeated activation
  if (options.cooldownActive) {
    return {
      gesture: 'no_event',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence: 0,
      confidenceBreakdown: emptyBreakdown,
      reason: 'Suppressed by active cooldown guard (false-trigger prevention).',
      metrics: baseMetrics,
      source,
    };
  }

  // Guard 2: Reject severely noisy / EMG-like windows
  const maxAllowedDiffRms = Math.max(22, thresholds.rmsDiffNoiseUv * thresholds.maxNoiseRatioFactor);
  if (diffRms > maxAllowedDiffRms) {
    return {
      gesture: 'uncertain',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence: 0.18,
      confidenceBreakdown: {
        thresholdMargin: 0,
        noiseSeparation: 0,
        channelPurity: clamp01(1 - crossTalkRatio),
      },
      reason: `Rejected: high-frequency noise (${diffRms} ${options.unit ?? 'μV'}) exceeds experimental limit (${maxAllowedDiffRms.toFixed(1)} ${options.unit ?? 'μV'}).`,
      metrics: baseMetrics,
      source,
    };
  }

  // Guard 3: Determine if resting (no event)
  const hActiveRatio = peakH < 0 ? absH / leftThreshMag : absH / rightThreshMag;
  const vActiveRatio = peakV > 0 ? absV / blinkThreshMag : 0;

  if (hActiveRatio < 0.72 && vActiveRatio < 0.72) {
    return {
      gesture: 'no_event',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence: 0,
      confidenceBreakdown: emptyBreakdown,
      reason: 'Within resting baseline range — no gesture detected.',
      metrics: baseMetrics,
      source,
    };
  }

  // Guard 4: Ambiguous simultaneous strong H + V excursions (positive OR negative V — motion artifact)
  const vAnyRatio = absV / Math.max(blinkThreshMag * 0.55, 60);
  if (hActiveRatio >= 0.85 && vAnyRatio >= 0.8 && crossTalkRatio > 0.55) {
    return {
      gesture: 'uncertain',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence: 0.25,
      confidenceBreakdown: {
        thresholdMargin: 0.3,
        noiseSeparation: 0.3,
        channelPurity: clamp01(1 - crossTalkRatio),
      },
      reason: 'Uncertain: simultaneous strong H-EOG and V-EOG deflections suggest motion artifact.',
      metrics: baseMetrics,
      source,
    };
  }

  // Choose candidate channel and compute defined confidence score
  let candidate: RecognizedGestureKind = 'uncertain';
  let threshUsed = 1;
  let signalMag = 0;
  let timingMatch: number | undefined;

  if (vActiveRatio >= hActiveRatio && peakV > 0) {
    threshUsed = blinkThreshMag;
    signalMag = absV;
    if (
      peaksV.length >= 2 &&
      peakGapMs !== null &&
      peakGapMs >= thresholds.doubleBlinkMinGapMs &&
      peakGapMs <= thresholds.doubleBlinkMaxGapMs
    ) {
      candidate = 'double_blink';
      const idealGap = (thresholds.doubleBlinkMinGapMs + thresholds.doubleBlinkMaxGapMs) * 0.5;
      const halfSpan = Math.max(80, (thresholds.doubleBlinkMaxGapMs - thresholds.doubleBlinkMinGapMs) * 0.5);
      timingMatch = Number(clamp01(1 - Math.abs(peakGapMs - idealGap) / halfSpan * 0.5).toFixed(2));
    } else if (peaksV.length >= 1) {
      candidate = 'blink';
    }
  } else {
    threshUsed = peakH < 0 ? leftThreshMag : rightThreshMag;
    signalMag = absH;
    candidate = peakH < 0 ? 'left' : 'right';
  }

  // Guard 5: Borderline uncertainty band around the experimental threshold
  const marginRatio = signalMag / threshUsed;
  const uncertaintyLow = 1 - thresholds.uncertaintyBandRatio * 0.5;
  const uncertaintyHigh = 1 + thresholds.uncertaintyBandRatio * 0.5;

  const thresholdMargin = Number(clamp01((marginRatio - 0.85) / 0.75).toFixed(2));
  const noiseSeparation = Number(clamp01((signalMag / Math.max(thresholds.noiseStdDevUv, 1) - 2.5) / 6.5).toFixed(2));
  const channelPurity = Number(clamp01(1 - Math.max(0, crossTalkRatio - 0.15) / 0.85).toFixed(2));

  let confidence = 0.45 * thresholdMargin + 0.3 * noiseSeparation + 0.25 * channelPurity;
  if (candidate === 'double_blink' && timingMatch !== undefined) {
    confidence = confidence * 0.85 + timingMatch * 0.15;
  }
  confidence = Number(clamp01(confidence).toFixed(2));

  const breakdown: ConfidenceBreakdown = {
    thresholdMargin,
    noiseSeparation,
    channelPurity,
    ...(timingMatch !== undefined ? { timingMatch } : {}),
  };

  if (marginRatio < uncertaintyHigh || confidence < minConfidence) {
    const why =
      marginRatio < uncertaintyLow
        ? 'Below experimental activation threshold.'
        : marginRatio < uncertaintyHigh
        ? 'Falls inside threshold uncertainty band — held without activating.'
        : `Confidence (${confidence.toFixed(2)}) below minimum gate (${minConfidence.toFixed(2)}).`;
    return {
      gesture: 'uncertain',
      activatedCommand: false,
      requiresConfirmation: false,
      confidence,
      confidenceBreakdown: breakdown,
      reason: `Uncertain (${candidate}): ${why}`,
      metrics: baseMetrics,
      source,
    };
  }

  // Clear, above-margin gesture detection
  return {
    gesture: candidate,
    activatedCommand: !requireConfirmation,
    requiresConfirmation: requireConfirmation,
    confidence,
    confidenceBreakdown: breakdown,
    reason: requireConfirmation
      ? `Detected ${candidate.replace('_', ' ')} (awaiting user confirmation before command).`
      : `Detected ${candidate.replace('_', ' ')} with defined confidence ${confidence.toFixed(2)}.`,
    metrics: baseMetrics,
    source,
  };
}

/** Runs the pipeline's causal filters over a generated window. Raw fields stay unfiltered. */
function filterWindow(samples: EogSample[], config: Partial<SimulationConfig>): EogSample[] {
  const settings = {
    ...DEFAULT_FILTER_SETTINGS,
    notchEnabled: config.notchFilterEnabled ?? true,
    notchHz: config.powerlineHz ?? DEFAULT_FILTER_SETTINGS.notchHz,
  };
  const h = new ChannelFilter(SIMULATED_SAMPLE_RATE_HZ, settings);
  const v = new ChannelFilter(SIMULATED_SAMPLE_RATE_HZ, settings);
  return samples.map((s) => ({
    ...s,
    horizontalUv: h.process(s.rawHorizontalUv),
    verticalUv: v.process(s.rawVerticalUv),
  }));
}

/**
 * Generates deterministic synthetic sample windows for calibration stages and
 * gesture testing. Isolated from any future NPG Lite physical driver.
 */
export function captureSimulatedStageSamples(
  stageId: CalibrationStageId,
  config: Partial<SimulationConfig>,
  seedOffset = 0
): EogSample[] {
  const fs = SIMULATED_SAMPLE_RATE_HZ;
  const stepMs = 1000 / fs;
  const durationMs =
    stageId === 'repeated' ? 1750 : stageId === 'baseline' || stageId === 'noise' ? 1600 : 1200;

  const pulses: ActiveEogPulse[] = [];
  if (stageId === 'look_left') {
    pulses.push({ id: 1, type: 'look_left', startTimeMs: 220, durationMs: EVENT_DURATIONS_MS.look_left });
  } else if (stageId === 'look_right') {
    pulses.push({ id: 1, type: 'look_right', startTimeMs: 220, durationMs: EVENT_DURATIONS_MS.look_right });
  } else if (stageId === 'blink') {
    pulses.push({ id: 1, type: 'blink', startTimeMs: 360, durationMs: EVENT_DURATIONS_MS.blink });
  } else if (stageId === 'repeated') {
    pulses.push({
      id: 1,
      type: 'double_blink',
      startTimeMs: 420,
      durationMs: EVENT_DURATIONS_MS.double_blink,
    });
  }

  const samples: EogSample[] = [];
  for (let t = 0; t <= durationMs; t += stepMs) {
    samples.push(
      generateEogSample({
        timeMs: t,
        config,
        activePulses: pulses,
        noiseSeedOffset: seedOffset + stageId.length * 3,
      })
    );
  }
  return filterWindow(samples, config);
}

/** Generates a synthetic test window for the Gesture Recognition sandbox. */
export function generateGestureTestWindow(
  scenario:
    | 'left'
    | 'right'
    | 'blink'
    | 'double_blink'
    | 'no_event'
    | 'weak_marginal'
    | 'motion_artifact'
    | 'high_noise',
  config: Partial<SimulationConfig>
): EogSample[] {
  const fs = SIMULATED_SAMPLE_RATE_HZ;
  const stepMs = 1000 / fs;
  const durationMs = 1400;
  const pulses: ActiveEogPulse[] = [];
  let overrideConfig: Partial<SimulationConfig> = { ...config };

  switch (scenario) {
    case 'left':
      pulses.push({ id: 1, type: 'look_left', startTimeMs: 280, durationMs: EVENT_DURATIONS_MS.look_left });
      break;
    case 'right':
      pulses.push({ id: 1, type: 'look_right', startTimeMs: 280, durationMs: EVENT_DURATIONS_MS.look_right });
      break;
    case 'blink':
      pulses.push({ id: 1, type: 'blink', startTimeMs: 420, durationMs: EVENT_DURATIONS_MS.blink });
      break;
    case 'double_blink':
      pulses.push({ id: 1, type: 'double_blink', startTimeMs: 260, durationMs: EVENT_DURATIONS_MS.double_blink });
      break;
    case 'weak_marginal':
      pulses.push({ id: 1, type: 'look_right', startTimeMs: 280, durationMs: EVENT_DURATIONS_MS.look_right });
      overrideConfig = { ...overrideConfig, amplitudeScale: 0.56 };
      break;
    case 'motion_artifact':
      pulses.push({ id: 1, type: 'motion_artifact', startTimeMs: 120, durationMs: EVENT_DURATIONS_MS.motion_artifact });
      break;
    case 'high_noise':
      pulses.push({ id: 1, type: 'artifact_burst', startTimeMs: 140, durationMs: EVENT_DURATIONS_MS.artifact_burst });
      overrideConfig = { ...overrideConfig, noiseUv: 36, motionArtifactLevel: 0.7 };
      break;
    case 'no_event':
      break;
  }

  const samples: EogSample[] = [];
  for (let t = 0; t <= durationMs; t += stepMs) {
    samples.push(
      generateEogSample({
        timeMs: t,
        config: overrideConfig,
        activePulses: pulses,
      })
    );
  }
  return filterWindow(samples, overrideConfig);
}

/** Computes exact numeric deltas between two saved experimental calibration profiles. */
export function compareCalibrationProfiles(
  a: SavedCalibrationProfile,
  b: SavedCalibrationProfile
): ProfileComparisonRow[] {
  const row = (metric: string, unit: string, valueA: number, valueB: number): ProfileComparisonRow => ({
    metric,
    unit,
    valueA: Number(valueA.toFixed(1)),
    valueB: Number(valueB.toFixed(1)),
    delta: Number((valueB - valueA).toFixed(1)),
  });

  return [
    row('Left Threshold', 'μV', a.thresholds.horizontalLeftThresholdUv, b.thresholds.horizontalLeftThresholdUv),
    row('Right Threshold', 'μV', a.thresholds.horizontalRightThresholdUv, b.thresholds.horizontalRightThresholdUv),
    row('Blink Threshold', 'μV', a.thresholds.blinkThresholdUv, b.thresholds.blinkThresholdUv),
    row('Noise Std-Dev (σ)', 'μV', a.thresholds.noiseStdDevUv, b.thresholds.noiseStdDevUv),
    row('Separation Left', '×σ', a.qualityReport.separationLeft, b.qualityReport.separationLeft),
    row('Separation Right', '×σ', a.qualityReport.separationRight, b.qualityReport.separationRight),
    row('Separation Blink', '×σ', a.qualityReport.separationBlink, b.qualityReport.separationBlink),
    row('Double-Blink Max Gap', 'ms', a.thresholds.doubleBlinkMaxGapMs, b.thresholds.doubleBlinkMaxGapMs),
  ];
}
