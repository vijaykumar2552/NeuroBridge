/**
 * Pure, decoupled EOG Signal Processing Engine for research and testing.
 *
 * IMPORTANT DISCLAIMER:
 * - Every filter setting and threshold in this module is EXPERIMENTAL.
 * - No single filter configuration is universally suitable for EOG analysis
 *   (e.g., aggressive high-pass filtering removes slow DC drift but distorts
 *   sustained gaze shifts).
 * - This module performs no medical diagnosis and uses no clinically validated
 *   thresholds.
 */

import { FileAnswers, FileNeedsAnswers, RATE_LIMITS, indexFromCounter, timingOf, timingWarnings } from './sampleTimes';

export type SignalDatasetSource = 'SIMULATED' | 'IMPORTED_CSV';

export type BaselineMethod = 'none' | 'moving_average' | 'median' | 'exponential';

export interface LabRawSample {
  timeMs: number;
  horizontalUv: number;
  verticalUv: number;
}

export interface LabDataset {
  id: string;
  name: string;
  source: SignalDatasetSource;
  sampleRateHz: number;
  samples: LabRawSample[];
  description: string;
  sourceNote: string;
  importedWarnings?: string[];
}

export interface ProcessingParams {
  baselineMethod: BaselineMethod;
  baselineWindowMs: number;
  subtractBaseline: boolean;
  highPassEnabled: boolean;
  highPassCutoffHz: number;
  lowPassEnabled: boolean;
  lowPassCutoffHz: number;
  notchEnabled: boolean;
  notchFreqHz: 50 | 60;
  notchQ: number;
  zeroPhase: boolean;
  eventThresholdUv: number;
  derivativeThresholdUvPerSec: number;
  minEventDurationMs: number;
  artifactRmsLimitUv: number;
}

export interface ExploratoryPreset {
  id: string;
  label: string;
  note: string;
  params: Partial<ProcessingParams>;
}

export const DEFAULT_PROCESSING_PARAMS: ProcessingParams = {
  baselineMethod: 'moving_average',
  baselineWindowMs: 1400,
  subtractBaseline: true,
  highPassEnabled: false,
  highPassCutoffHz: 0.15,
  lowPassEnabled: true,
  lowPassCutoffHz: 20,
  notchEnabled: true,
  notchFreqHz: 50,
  notchQ: 24,
  zeroPhase: true,
  eventThresholdUv: 85,
  derivativeThresholdUvPerSec: 220,
  minEventDurationMs: 90,
  artifactRmsLimitUv: 28,
};

/**
 * Non-universal exploratory presets for comparing processing trade-offs.
 * None of these are presented as clinically validated defaults.
 */
export const EXPLORATORY_PRESETS: ExploratoryPreset[] = [
  {
    id: 'raw_passthrough',
    label: 'Raw Passthrough',
    note: 'All filtering disabled for unmanipulated inspection of input samples.',
    params: {
      baselineMethod: 'none',
      subtractBaseline: false,
      highPassEnabled: false,
      lowPassEnabled: false,
      notchEnabled: false,
    },
  },
  {
    id: 'gentle_saccade',
    label: 'Exploratory: Wide Passband',
    note: 'Gentle baseline estimate with wide passband to preserve slower gaze plateaus.',
    params: {
      baselineMethod: 'moving_average',
      baselineWindowMs: 1800,
      subtractBaseline: true,
      highPassEnabled: false,
      highPassCutoffHz: 0.1,
      lowPassEnabled: true,
      lowPassCutoffHz: 25,
      notchEnabled: true,
      notchFreqHz: 50,
      notchQ: 25,
      zeroPhase: true,
    },
  },
  {
    id: 'drift_and_50hz',
    label: 'Exploratory: Drift + 50 Hz',
    note: 'Median baseline subtraction, 0.25 Hz high-pass, and 50 Hz notch (may attenuate slow gaze holds).',
    params: {
      baselineMethod: 'median',
      baselineWindowMs: 1500,
      subtractBaseline: true,
      highPassEnabled: true,
      highPassCutoffHz: 0.25,
      lowPassEnabled: true,
      lowPassCutoffHz: 18,
      notchEnabled: true,
      notchFreqHz: 50,
      notchQ: 24,
      zeroPhase: true,
    },
  },
  {
    id: 'noisy_60hz',
    label: 'Exploratory: Heavy Smoothing + 60 Hz',
    note: 'Tighter 12 Hz low-pass and 60 Hz notch for noisy traces (reduces sharp blink peaks).',
    params: {
      baselineMethod: 'exponential',
      baselineWindowMs: 1200,
      subtractBaseline: true,
      highPassEnabled: true,
      highPassCutoffHz: 0.35,
      lowPassEnabled: true,
      lowPassCutoffHz: 12,
      notchEnabled: true,
      notchFreqHz: 60,
      notchQ: 22,
      zeroPhase: true,
    },
  },
];

export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface ChannelSummaryMetrics {
  minUv: number;
  maxUv: number;
  peakToPeakUv: number;
  meanUv: number;
  rmsUv: number;
  diffNoiseRmsUv: number;
  driftRangeUv: number;
  maxAbsDerivativeUvPerSec: number;
  clippingCount: number;
}

export interface ExperimentalQualitySummary {
  tier: 'Clean' | 'Moderate Noise' | 'High Artifact';
  experimentalScoreNote: string;
  driftReductionPct: number;
  noiseReductionPct: number;
  artifactRatioPct: number;
  reasons: string[];
}

export interface ArtifactSegment {
  id: number;
  startTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  peakUv: number;
  localDiffRmsUv: number;
  reason: string;
}

export interface DetectedEvent {
  id: number;
  channel: 'H-EOG' | 'V-EOG';
  polarity: 'positive' | 'negative';
  candidateLabel: string;
  shortTag: string;
  startTimeMs: number;
  peakTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  peakUv: number;
  maxSlopeUvPerSec: number;
  overlapsArtifact: boolean;
  experimentalNote: string;
}

export interface SignalProcessingResult {
  sampleRateHz: number;
  timeMs: number[];
  rawH: number[];
  rawV: number[];
  baselineH: number[];
  baselineV: number[];
  processedH: number[];
  processedV: number[];
  derivativeH: number[];
  derivativeV: number[];
  artifactFlags: boolean[];
  artifactSegments: ArtifactSegment[];
  detectedEvents: DetectedEvent[];
  rawMetricsH: ChannelSummaryMetrics;
  rawMetricsV: ChannelSummaryMetrics;
  processedMetricsH: ChannelSummaryMetrics;
  processedMetricsV: ChannelSummaryMetrics;
  quality: ExperimentalQualitySummary;
  processingNotes: string[];
  paramsUsed: ProcessingParams;
}

const DEFAULT_SATURATION_LIMIT_UV = 480;

/** Design 2nd-order RBJ Butterworth high-pass biquad filter. */
export function designHighPassBiquad(
  sampleRateHz: number,
  cutoffHz: number,
  Q = 0.70710678
): BiquadCoefficients {
  const omega = (2 * Math.PI * cutoffHz) / sampleRateHz;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Q);
  const a0 = 1 + alpha;
  return {
    b0: ((1 + cosW) / 2) / a0,
    b1: (-(1 + cosW)) / a0,
    b2: ((1 + cosW) / 2) / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Design 2nd-order RBJ Butterworth low-pass biquad filter. */
export function designLowPassBiquad(
  sampleRateHz: number,
  cutoffHz: number,
  Q = 0.70710678
): BiquadCoefficients {
  const omega = (2 * Math.PI * cutoffHz) / sampleRateHz;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Q);
  const a0 = 1 + alpha;
  return {
    b0: ((1 - cosW) / 2) / a0,
    b1: (1 - cosW) / a0,
    b2: ((1 - cosW) / 2) / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

/** Design 2nd-order RBJ band-stop notch biquad filter (e.g., 50 Hz or 60 Hz). */
export function designNotchBiquad(
  sampleRateHz: number,
  notchFreqHz: number,
  Q = 24
): BiquadCoefficients {
  const omega = (2 * Math.PI * notchFreqHz) / sampleRateHz;
  const sinW = Math.sin(omega);
  const cosW = Math.cos(omega);
  const alpha = sinW / (2 * Q);
  const a0 = 1 + alpha;
  return {
    b0: 1 / a0,
    b1: (-2 * cosW) / a0,
    b2: 1 / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  };
}

function applyBiquadForward(signal: number[], coeffs: BiquadCoefficients): number[] {
  const out = new Array<number>(signal.length);
  let x1 = signal[0] ?? 0;
  let x2 = x1;
  let y1 = x1;
  let y2 = x1;
  const { b0, b1, b2, a1, a2 } = coeffs;
  // DC-initialized steady-state for smooth start
  for (let i = 0; i < signal.length; i++) {
    const x = signal[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = Number.isFinite(y) ? y : 0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = out[i];
  }
  return out;
}

/**
 * Applies a biquad filter either causally (forward only) or zero-phase
 * (forward + backward with reflected padding to reduce startup transients).
 */
export function applyBiquad(
  signal: number[],
  coeffs: BiquadCoefficients,
  zeroPhase: boolean
): number[] {
  if (signal.length < 4) return signal.slice();
  if (!zeroPhase) {
    return applyBiquadForward(signal, coeffs);
  }

  const padLen = Math.min(signal.length - 1, 64);
  const padded = new Array<number>(signal.length + padLen * 2);
  const first = signal[0];
  const last = signal[signal.length - 1];

  for (let i = 0; i < padLen; i++) {
    padded[i] = 2 * first - signal[padLen - i];
  }
  for (let i = 0; i < signal.length; i++) {
    padded[padLen + i] = signal[i];
  }
  for (let i = 0; i < padLen; i++) {
    padded[padLen + signal.length + i] = 2 * last - signal[signal.length - 2 - i];
  }

  const fwd = applyBiquadForward(padded, coeffs);
  const rev = fwd.slice().reverse();
  const bwd = applyBiquadForward(rev, coeffs).reverse();
  return bwd.slice(padLen, padLen + signal.length);
}

/** Estimate low-frequency baseline drift using the selected experimental method. */
export function estimateBaseline(
  signal: number[],
  sampleRateHz: number,
  method: BaselineMethod,
  windowMs: number
): number[] {
  const n = signal.length;
  if (n === 0 || method === 'none') {
    return new Array<number>(n).fill(0);
  }

  const winSamples = Math.max(3, Math.round((windowMs / 1000) * sampleRateHz));
  const half = Math.floor(winSamples / 2);

  if (method === 'moving_average') {
    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + signal[i];
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const start = Math.max(0, i - half);
      const end = Math.min(n - 1, i + half);
      out[i] = (prefix[end + 1] - prefix[start]) / (end - start + 1);
    }
    return out;
  }

  if (method === 'exponential') {
    const dt = 1 / sampleRateHz;
    const tau = Math.max(0.05, windowMs / 3000);
    const alpha = dt / (tau + dt);
    const fwd = new Array<number>(n);
    fwd[0] = signal[0];
    for (let i = 1; i < n; i++) {
      fwd[i] = fwd[i - 1] + alpha * (signal[i] - fwd[i - 1]);
    }
    const bwd = new Array<number>(n);
    bwd[n - 1] = signal[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      bwd[i] = bwd[i + 1] + alpha * (signal[i] - bwd[i + 1]);
    }
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) out[i] = (fwd[i] + bwd[i]) * 0.5;
    return out;
  }

  // Sliding median with strided anchor interpolation for snappy interactive speed
  const stride = Math.max(1, Math.floor(winSamples / 24));
  const anchorIndices: number[] = [];
  const anchorValues: number[] = [];
  for (let i = 0; i < n; i += stride) {
    const start = Math.max(0, i - half);
    const end = Math.min(n - 1, i + half);
    const sampleStep = Math.max(1, Math.floor((end - start + 1) / 31));
    const slice: number[] = [];
    for (let j = start; j <= end; j += sampleStep) {
      slice.push(signal[j]);
    }
    slice.sort((a, b) => a - b);
    const mid = slice.length >> 1;
    const med = slice.length % 2 === 1 ? slice[mid] : (slice[mid - 1] + slice[mid]) * 0.5;
    anchorIndices.push(i);
    anchorValues.push(med);
  }
  if (anchorIndices[anchorIndices.length - 1] !== n - 1) {
    anchorIndices.push(n - 1);
    anchorValues.push(anchorValues[anchorValues.length - 1]);
  }

  const out = new Array<number>(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    while (k < anchorIndices.length - 2 && anchorIndices[k + 1] < i) k++;
    const i0 = anchorIndices[k];
    const i1 = anchorIndices[k + 1];
    const t = i1 === i0 ? 0 : (i - i0) / (i1 - i0);
    out[i] = anchorValues[k] + t * (anchorValues[k + 1] - anchorValues[k]);
  }
  return out;
}

/** Central-difference first derivative in microvolts per second (μV/s). */
export function computeDerivative(signal: number[], timeMs: number[]): number[] {
  const n = signal.length;
  if (n < 2) return new Array<number>(n).fill(0);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const dtSec = Math.max(1e-6, (timeMs[1] - timeMs[0]) / 1000);
      out[i] = (signal[1] - signal[0]) / dtSec;
    } else if (i === n - 1) {
      const dtSec = Math.max(1e-6, (timeMs[n - 1] - timeMs[n - 2]) / 1000);
      out[i] = (signal[n - 1] - signal[n - 2]) / dtSec;
    } else {
      const dtSec = Math.max(1e-6, (timeMs[i + 1] - timeMs[i - 1]) / 1000);
      out[i] = (signal[i + 1] - signal[i - 1]) / dtSec;
    }
  }
  return out;
}

/** Compute descriptive amplitude, drift, diff-noise, and slope metrics for a channel. */
export function computeChannelMetrics(
  signal: number[],
  derivative: number[],
  baselineForDrift: number[]
): ChannelSummaryMetrics {
  const n = signal.length;
  if (n === 0) {
    return {
      minUv: 0,
      maxUv: 0,
      peakToPeakUv: 0,
      meanUv: 0,
      rmsUv: 0,
      diffNoiseRmsUv: 0,
      driftRangeUv: 0,
      maxAbsDerivativeUvPerSec: 0,
      clippingCount: 0,
    };
  }

  let minUv = Infinity;
  let maxUv = -Infinity;
  let sum = 0;
  let sumSq = 0;
  let clippingCount = 0;
  let diffSqSum = 0;
  let minB = Infinity;
  let maxB = -Infinity;
  let maxAbsDeriv = 0;

  for (let i = 0; i < n; i++) {
    const v = signal[i];
    if (v < minUv) minUv = v;
    if (v > maxUv) maxUv = v;
    sum += v;
    sumSq += v * v;
    if (Math.abs(v) >= DEFAULT_SATURATION_LIMIT_UV) clippingCount++;
    if (i > 0) {
      const d = v - signal[i - 1];
      diffSqSum += d * d;
    }
    const bv = baselineForDrift[i] ?? 0;
    if (bv < minB) minB = bv;
    if (bv > maxB) maxB = bv;
    const ad = Math.abs(derivative[i] ?? 0);
    if (ad > maxAbsDeriv) maxAbsDeriv = ad;
  }

  return {
    minUv: Number(minUv.toFixed(1)),
    maxUv: Number(maxUv.toFixed(1)),
    peakToPeakUv: Number((maxUv - minUv).toFixed(1)),
    meanUv: Number((sum / n).toFixed(1)),
    rmsUv: Number(Math.sqrt(sumSq / n).toFixed(1)),
    diffNoiseRmsUv: Number(Math.sqrt(diffSqSum / Math.max(1, n - 1)).toFixed(1)),
    driftRangeUv: Number((maxB - minB).toFixed(1)),
    maxAbsDerivativeUvPerSec: Number(maxAbsDeriv.toFixed(0)),
    clippingCount,
  };
}

/** Detect experimental artifact windows based on rolling diff-RMS or extreme amplitude. */
function detectArtifacts(
  timeMs: number[],
  processedH: number[],
  processedV: number[],
  sampleRateHz: number,
  rmsLimitUv: number
): { flags: boolean[]; segments: ArtifactSegment[] } {
  const n = timeMs.length;
  const flags = new Array<boolean>(n).fill(false);
  if (n < 6) return { flags, segments: [] };

  const halfWin = Math.max(3, Math.round((0.18 * sampleRateHz) / 2));
  const diffSq = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dh = processedH[i] - processedH[i - 1];
    const dv = processedV[i] - processedV[i - 1];
    diffSq[i] = (dh * dh + dv * dv) * 0.5;
  }
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + diffSq[i];

  const localRmsArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - halfWin);
    const end = Math.min(n - 1, i + halfWin);
    const rms = Math.sqrt((prefix[end + 1] - prefix[start]) / Math.max(1, end - start + 1));
    localRmsArr[i] = rms;
    const extremeAmp =
      Math.abs(processedH[i]) > DEFAULT_SATURATION_LIMIT_UV * 0.85 ||
      Math.abs(processedV[i]) > DEFAULT_SATURATION_LIMIT_UV * 0.85;
    if (rms > rmsLimitUv || extremeAmp) {
      flags[i] = true;
    }
  }

  const segments: ArtifactSegment[] = [];
  let segStart = -1;
  let idCounter = 1;
  for (let i = 0; i <= n; i++) {
    const active = i < n && flags[i];
    if (active && segStart === -1) {
      segStart = i;
    } else if (!active && segStart !== -1) {
      const segEnd = i - 1;
      const durationMs = timeMs[segEnd] - timeMs[segStart];
      if (durationMs >= 40) {
        let peakUv = 0;
        let maxLocalRms = 0;
        let hasExtreme = false;
        for (let j = segStart; j <= segEnd; j++) {
          const m = Math.max(Math.abs(processedH[j]), Math.abs(processedV[j]));
          if (m > peakUv) peakUv = m;
          if (localRmsArr[j] > maxLocalRms) maxLocalRms = localRmsArr[j];
          if (m > DEFAULT_SATURATION_LIMIT_UV * 0.85) hasExtreme = true;
        }
        segments.push({
          id: idCounter++,
          startTimeMs: Math.round(timeMs[segStart]),
          endTimeMs: Math.round(timeMs[segEnd]),
          durationMs: Math.round(durationMs),
          peakUv: Number(peakUv.toFixed(1)),
          localDiffRmsUv: Number(maxLocalRms.toFixed(1)),
          reason: hasExtreme
            ? 'Extreme amplitude excursion (experimental limit)'
            : `Local diff-RMS > ${rmsLimitUv} μV (experimental limit)`,
        });
      }
      segStart = -1;
    }
  }
  return { flags, segments };
}

/**
 * Scan processed H-EOG and V-EOG channels for experimental deflection candidates.
 * Results are strictly labeled as non-clinical exploratory candidates.
 */
function detectExperimentalEvents(
  timeMs: number[],
  processedH: number[],
  processedV: number[],
  derivH: number[],
  derivV: number[],
  artifactFlags: boolean[],
  params: ProcessingParams
): DetectedEvent[] {
  const events: DetectedEvent[] = [];
  let nextId = 1;

  const scanChannel = (
    channel: 'H-EOG' | 'V-EOG',
    sig: number[],
    deriv: number[]
  ) => {
    const n = sig.length;
    const thresh = Math.max(10, params.eventThresholdUv);
    const minSlope = Math.max(0, params.derivativeThresholdUvPerSec);
    const minDur = Math.max(20, params.minEventDurationMs);

    let i = 0;
    while (i < n) {
      const val = sig[i];
      if (Math.abs(val) < thresh) {
        i++;
        continue;
      }
      const polarity: 'positive' | 'negative' = val >= 0 ? 'positive' : 'negative';
      const start = i;
      let peakIdx = i;
      let peakMag = Math.abs(val);
      let maxSlope = Math.abs(deriv[i] ?? 0);
      let overlapsArtifact = artifactFlags[i];

      while (
        i < n &&
        (polarity === 'positive' ? sig[i] >= thresh * 0.55 : sig[i] <= -thresh * 0.55)
      ) {
        const mag = Math.abs(sig[i]);
        if (mag > peakMag) {
          peakMag = mag;
          peakIdx = i;
        }
        const sl = Math.abs(deriv[i] ?? 0);
        if (sl > maxSlope) maxSlope = sl;
        if (artifactFlags[i]) overlapsArtifact = true;
        i++;
      }

      const end = Math.max(start, i - 1);
      const durationMs = timeMs[end] - timeMs[start];
      if (durationMs >= minDur && maxSlope >= minSlope) {
        let candidateLabel = 'Deflection';
        let shortTag = 'EV';
        if (channel === 'H-EOG') {
          candidateLabel =
            polarity === 'positive' ? 'H+ Deflection (right-like)' : 'H− Deflection (left-like)';
          shortTag = polarity === 'positive' ? 'H+' : 'H−';
        } else {
          candidateLabel =
            polarity === 'positive'
              ? peakMag > thresh * 1.9 && durationMs < 460
                ? 'V+ Spike (blink-like)'
                : 'V+ Deflection (up/blink-like)'
              : 'V− Deflection (down-like)';
          shortTag = polarity === 'positive' ? (peakMag > thresh * 1.9 ? 'V+*' : 'V+') : 'V−';
        }

        events.push({
          id: nextId++,
          channel,
          polarity,
          candidateLabel,
          shortTag,
          startTimeMs: Math.round(timeMs[start]),
          peakTimeMs: Math.round(timeMs[peakIdx]),
          endTimeMs: Math.round(timeMs[end]),
          durationMs: Math.round(durationMs),
          peakUv: Number(sig[peakIdx].toFixed(1)),
          maxSlopeUvPerSec: Math.round(maxSlope),
          overlapsArtifact,
          experimentalNote: overlapsArtifact
            ? 'Overlaps flagged artifact window — inspect manually.'
            : 'Experimental threshold candidate (not clinically validated).',
        });
      }
    }
  };

  scanChannel('H-EOG', processedH, derivH);
  scanChannel('V-EOG', processedV, derivV);
  events.sort((a, b) => a.peakTimeMs - b.peakTimeMs);
  return events;
}

/**
 * Full experimental processing pipeline turning raw 2-channel EOG samples into
 * baseline estimates, filtered waveforms, derivatives, quality summaries,
 * artifact segments, and experimental event candidates.
 */
export function processEogDataset(
  dataset: LabDataset,
  paramsInput: Partial<ProcessingParams>
): SignalProcessingResult {
  const params: ProcessingParams = {
    ...DEFAULT_PROCESSING_PARAMS,
    ...paramsInput,
  };
  const fs = dataset.sampleRateHz;
  const nyquist = fs / 2;
  const timeMs = dataset.samples.map((s) => s.timeMs);
  const rawH = dataset.samples.map((s) => s.horizontalUv);
  const rawV = dataset.samples.map((s) => s.verticalUv);
  const processingNotes: string[] = [];

  // 1. Baseline Estimation (always computed if method !== 'none' for visualization)
  const baselineH = estimateBaseline(rawH, fs, params.baselineMethod, params.baselineWindowMs);
  const baselineV = estimateBaseline(rawV, fs, params.baselineMethod, params.baselineWindowMs);

  let procH = params.subtractBaseline ? rawH.map((v, i) => v - baselineH[i]) : rawH.slice();
  let procV = params.subtractBaseline ? rawV.map((v, i) => v - baselineV[i]) : rawV.slice();

  // 2. High-Pass Filter (with Nyquist safety guard)
  if (params.highPassEnabled) {
    if (params.highPassCutoffHz > 0 && params.highPassCutoffHz < nyquist * 0.92) {
      const hp = designHighPassBiquad(fs, params.highPassCutoffHz);
      procH = applyBiquad(procH, hp, params.zeroPhase);
      procV = applyBiquad(procV, hp, params.zeroPhase);
      if (params.highPassCutoffHz > 0.3) {
        processingNotes.push(
          `Experimental trade-off: high-pass cutoff (${params.highPassCutoffHz.toFixed(2)} Hz) may distort slow sustained gaze shifts.`
        );
      }
    } else {
      processingNotes.push(
        `High-pass bypassed: cutoff (${params.highPassCutoffHz} Hz) out of range for ${fs} Hz sample rate.`
      );
    }
  }

  // 3. Notch Filter (50 Hz or 60 Hz)
  if (params.notchEnabled) {
    if (params.notchFreqHz < nyquist * 0.95) {
      const notch = designNotchBiquad(fs, params.notchFreqHz, params.notchQ);
      procH = applyBiquad(procH, notch, params.zeroPhase);
      procV = applyBiquad(procV, notch, params.zeroPhase);
    } else {
      processingNotes.push(
        `${params.notchFreqHz} Hz notch bypassed: exceeds Nyquist limit (${nyquist.toFixed(1)} Hz) for this dataset.`
      );
    }
  }

  // 4. Low-Pass Filter (with Nyquist safety guard)
  if (params.lowPassEnabled) {
    if (params.lowPassCutoffHz > 0 && params.lowPassCutoffHz < nyquist * 0.92) {
      const lp = designLowPassBiquad(fs, params.lowPassCutoffHz);
      procH = applyBiquad(procH, lp, params.zeroPhase);
      procV = applyBiquad(procV, lp, params.zeroPhase);
      if (params.lowPassCutoffHz < 12) {
        processingNotes.push(
          `Experimental trade-off: low-pass cutoff (${params.lowPassCutoffHz.toFixed(1)} Hz) smooths noise but may soften sharp blink peaks.`
        );
      }
    } else {
      processingNotes.push(
        `Low-pass bypassed: cutoff (${params.lowPassCutoffHz} Hz) exceeds safe Nyquist limit (${(nyquist * 0.92).toFixed(1)} Hz).`
      );
    }
  }

  // 5. Derivatives (d/dt in μV/s)
  const rawDerivH = computeDerivative(rawH, timeMs);
  const rawDerivV = computeDerivative(rawV, timeMs);
  const derivativeH = computeDerivative(procH, timeMs);
  const derivativeV = computeDerivative(procV, timeMs);

  // 6. Residual baseline estimate on processed signal for drift comparison
  const residualWindowMs = Math.max(800, params.baselineWindowMs);
  const residualBaseH = estimateBaseline(procH, fs, 'moving_average', residualWindowMs);
  const residualBaseV = estimateBaseline(procV, fs, 'moving_average', residualWindowMs);
  const rawDriftH = estimateBaseline(rawH, fs, 'moving_average', residualWindowMs);
  const rawDriftV = estimateBaseline(rawV, fs, 'moving_average', residualWindowMs);

  const rawMetricsH = computeChannelMetrics(rawH, rawDerivH, rawDriftH);
  const rawMetricsV = computeChannelMetrics(rawV, rawDerivV, rawDriftV);
  const processedMetricsH = computeChannelMetrics(procH, derivativeH, residualBaseH);
  const processedMetricsV = computeChannelMetrics(procV, derivativeV, residualBaseV);

  // 7. Artifact detection & experimental event detection
  const { flags: artifactFlags, segments: artifactSegments } = detectArtifacts(
    timeMs,
    procH,
    procV,
    fs,
    params.artifactRmsLimitUv
  );

  const detectedEvents = detectExperimentalEvents(
    timeMs,
    procH,
    procV,
    derivativeH,
    derivativeV,
    artifactFlags,
    params
  );

  // 8. Quality summary (transparent experimental math)
  const rawDriftAvg = (rawMetricsH.driftRangeUv + rawMetricsV.driftRangeUv) * 0.5;
  const procDriftAvg = (processedMetricsH.driftRangeUv + processedMetricsV.driftRangeUv) * 0.5;
  const driftReductionPct =
    rawDriftAvg > 1 ? Math.round(((rawDriftAvg - procDriftAvg) / rawDriftAvg) * 100) : 0;

  const rawNoiseAvg = (rawMetricsH.diffNoiseRmsUv + rawMetricsV.diffNoiseRmsUv) * 0.5;
  const procNoiseAvg = (processedMetricsH.diffNoiseRmsUv + processedMetricsV.diffNoiseRmsUv) * 0.5;
  const noiseReductionPct =
    rawNoiseAvg > 0.5 ? Math.round(((rawNoiseAvg - procNoiseAvg) / rawNoiseAvg) * 100) : 0;

  const artifactCount = artifactFlags.reduce((acc, f) => acc + (f ? 1 : 0), 0);
  const artifactRatioPct = Number(((artifactCount / Math.max(1, timeMs.length)) * 100).toFixed(1));

  const reasons: string[] = [];
  if (artifactRatioPct > 8) {
    reasons.push(`${artifactRatioPct}% of samples exceed experimental artifact limit.`);
  }
  if (procNoiseAvg > 14) {
    reasons.push(`Residual diff-RMS noise remains elevated (~${procNoiseAvg.toFixed(1)} μV).`);
  }
  if (procDriftAvg > 60) {
    reasons.push(`Residual slow drift remains wide (~${procDriftAvg.toFixed(0)} μV).`);
  }
  if (reasons.length === 0) {
    reasons.push('Processed window shows low residual diff-RMS and bounded drift.');
  }

  const tier: ExperimentalQualitySummary['tier'] =
    artifactRatioPct > 12 || procNoiseAvg > 22
      ? 'High Artifact'
      : artifactRatioPct > 3 || procNoiseAvg > 12 || procDriftAvg > 65
      ? 'Moderate Noise'
      : 'Clean';

  if (dataset.importedWarnings && dataset.importedWarnings.length > 0) {
    processingNotes.push(...dataset.importedWarnings);
  }
  if (!params.subtractBaseline && !params.highPassEnabled && !params.lowPassEnabled && !params.notchEnabled) {
    processingNotes.push('Passthrough mode: processed trace equals raw input trace.');
  }

  return {
    sampleRateHz: fs,
    timeMs,
    rawH,
    rawV,
    baselineH,
    baselineV,
    processedH: procH,
    processedV: procV,
    derivativeH,
    derivativeV,
    artifactFlags,
    artifactSegments,
    detectedEvents,
    rawMetricsH,
    rawMetricsV,
    processedMetricsH,
    processedMetricsV,
    quality: {
      tier,
      experimentalScoreNote:
        'Heuristic experimental indicator only — not a medical or clinical quality score.',
      driftReductionPct,
      noiseReductionPct,
      artifactRatioPct,
      reasons,
    },
    processingNotes,
    paramsUsed: params,
  };
}

/**
 * Parses an imported CSV file into a LabDataset tagged `IMPORTED_CSV`.
 * Supports optional `#` comment lines, time in `ms` or `s`, and flexible
 * H-EOG / V-EOG header naming.
 */
export function parseEogCsv(csvText: string, fileName = 'imported_eog.csv', answers?: FileAnswers): LabDataset {
  const warnings: string[] = [];
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (rawLines.length < 2) {
    throw new Error('CSV must include a header row and at least two numeric data rows.');
  }

  // NeuroBridge recordings state where the samples came from, their unit and their mid-point.
  const meta = (key: string) => new RegExp(`^#\\s*${key}=(.*)$`, 'm').exec(csvText)?.[1].trim();
  const origin = meta('origin');
  const offset = Number(meta('offset') ?? 0) || 0;
  if (offset !== 0) warnings.push(`The mid-point ${offset} stated in the file was subtracted.`);
  if (meta('unit') === 'counts') {
    warnings.push('This file holds device counts, not microvolts. Read every µV label below as counts, and adjust the limits to match.');
  }

  const splitRow = (row: string) => row.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
  const header = splitRow(rawLines[0]).map((h) => h.toLowerCase());

  const hasHeader = header.some((cell) => Number.isNaN(Number(cell)));
  const dataStartIdx = hasHeader ? 1 : 0;

  let timeIdx = -1;
  let timeInSeconds = false;
  let hIdx = -1;
  let vIdx = -1;

  if (hasHeader) {
    header.forEach((col, idx) => {
      if (timeIdx === -1 && /time|timestamp|^t$|sec|ms/.test(col)) {
        timeIdx = idx;
        if (/\(s\)|_s$|sec|^t_s$/.test(col) && !/ms/.test(col)) {
          timeInSeconds = true;
        }
      } else if (
        hIdx === -1 &&
        /raw_h|h_eog|horiz|ch1|channel1|^h$|eog_h/.test(col) &&
        !/baseline|filtered/.test(col)
      ) {
        hIdx = idx;
      } else if (
        vIdx === -1 &&
        /raw_v|v_eog|vert|ch2|channel2|^v$|eog_v/.test(col) &&
        !/baseline|filtered/.test(col)
      ) {
        vIdx = idx;
      }
    });
  }

  if (answers) {
    hIdx = answers.horizontal;
    vIdx = answers.vertical;
  }
  const counterIdx = header.indexOf('counter');
  // Fallback positional mapping if headers are generic
  const sampleCols = splitRow(rawLines[dataStartIdx]).length;
  if (hIdx === -1) {
    if (sampleCols >= 3) {
      timeIdx = timeIdx === -1 ? 0 : timeIdx;
      hIdx = 1;
      vIdx = vIdx === -1 ? 2 : vIdx;
    } else if (sampleCols === 2) {
      hIdx = 0;
      vIdx = 1;
    } else {
      hIdx = 0;
    }
  }
  // How many samples per second a file without times holds is asked, never assumed.
  const dataRows = rawLines.slice(dataStartIdx).map(splitRow);
  if (timeIdx === -1 && !answers) {
    throw new FileNeedsAnswers({ columns: hasHeader ? header : header.map((_, i) => `column ${i + 1}`), horizontal: hIdx, vertical: vIdx, rows: dataRows.length });
  }
  const counted = timeIdx === -1 && counterIdx >= 0 ? indexFromCounter(dataRows.map((r) => Number(r[counterIdx]))) : null;
  if (timeIdx === -1) warnings.push(`The file holds no times. They were calculated with the ${answers!.sampleRateHz} samples per second you entered.`);
  if (vIdx < 0) warnings.push('The file has one channel. The vertical one is shown as zero.');

  const samples: LabRawSample[] = [];
  let skippedRows = 0;

  for (let r = 0; r < dataRows.length; r++) {
    const cols = dataRows[r];
    // An empty cell is no number. Number('') would make it a zero that nobody measured.
    const cell = (at: number) => (cols[at] ? Number(cols[at]) : NaN);
    const hVal = cell(hIdx);
    const vVal = vIdx >= 0 ? cell(vIdx) : 0;
    const place = counted ? counted.index[r] : r;
    const rawT = timeIdx >= 0 ? cell(timeIdx) : place < 0 ? NaN : (place * 1000) / answers!.sampleRateHz;

    if (!Number.isFinite(hVal) || !Number.isFinite(vVal) || !Number.isFinite(rawT)) {
      skippedRows++;
      continue;
    }

    samples.push({
      timeMs: timeInSeconds ? rawT * 1000 : rawT,
      horizontalUv: hVal - offset,
      verticalUv: vVal - offset,
    });
  }

  if (samples.length < 4) {
    throw new Error('Could not parse enough valid numeric rows (need at least 4 samples).');
  }
  if (skippedRows > 0) {
    warnings.push(`Skipped ${skippedRows} malformed or non-numeric row(s).`);
  }

  // Times start at 0 ms. The rate comes from the ordinary steps between them.
  const t0 = samples[0].timeMs;
  for (const s of samples) s.timeMs = Number((s.timeMs - t0).toFixed(3));
  const timing = timingOf(samples.map((s) => s.timeMs));
  if (!timing) throw new Error('The times in this file do not rise, so its sample rate is not known.');
  const inferredFs = Math.round(timing.hz);
  if (inferredFs < 10 || inferredFs > RATE_LIMITS.max) throw new Error(`A sample rate of ${inferredFs} Hz is outside the supported range (10 to ${RATE_LIMITS.max} Hz).`);
  warnings.push(...timingWarnings(timing));
  if (timing.missing > 0) warnings.push('The filters of the Lab run across the missing samples, so the filtered line is not reliable beside them.');

  return {
    id: `csv-${Date.now()}`,
    name: fileName,
    source: 'IMPORTED_CSV',
    sampleRateHz: inferredFs,
    samples,
    description: `User-imported CSV recording (${samples.length} samples, inferred ~${inferredFs} Hz).`,
    sourceNote:
      origin === 'SIMULATED'
        ? 'Imported NeuroBridge recording of the simulator, not of a person.'
        : origin === 'LIVE'
          ? 'Imported NeuroBridge recording of a connected device.'
          : 'Imported local CSV file — origin and sensor calibration are user-provided.',
    importedWarnings: warnings.length > 0 ? warnings : undefined,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value);
  const needsPrefix = /^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s));
  const safe = needsPrefix ? `'${s}` : s;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Export raw, baseline, filtered, derivative, and artifact-flag traces to CSV. */
export function serializeProcessedCsv(
  dataset: LabDataset,
  result: SignalProcessingResult
): string {
  const lines: string[] = [
    `# NeuroBridge EOG Signal Processing Lab Export (Experimental — Not Medical Data)`,
    `# Dataset: ${dataset.name} | Source: ${dataset.source} | SampleRateHz: ${result.sampleRateHz}`,
    [
      'time_ms',
      'source',
      'raw_h_uv',
      'raw_v_uv',
      'baseline_h_uv',
      'baseline_v_uv',
      'filtered_h_uv',
      'filtered_v_uv',
      'dh_dt_uv_s',
      'dv_dt_uv_s',
      'artifact_flag',
    ].join(','),
  ];

  for (let i = 0; i < result.timeMs.length; i++) {
    lines.push(
      [
        result.timeMs[i].toFixed(2),
        dataset.source,
        result.rawH[i].toFixed(2),
        result.rawV[i].toFixed(2),
        result.baselineH[i].toFixed(2),
        result.baselineV[i].toFixed(2),
        result.processedH[i].toFixed(2),
        result.processedV[i].toFixed(2),
        result.derivativeH[i].toFixed(1),
        result.derivativeV[i].toFixed(1),
        result.artifactFlags[i] ? 1 : 0,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

/** Export reproducible analysis summary, parameters, metrics, artifacts, and events as JSON. */
export function serializeAnalysisJson(
  dataset: LabDataset,
  result: SignalProcessingResult
): string {
  return JSON.stringify(
    {
      disclaimer:
        'Experimental signal processing research output only. Not clinically validated or medical data.',
      exportedAt: new Date().toISOString(),
      dataset: {
        id: dataset.id,
        name: dataset.name,
        source: dataset.source,
        sampleRateHz: dataset.sampleRateHz,
        sampleCount: dataset.samples.length,
        durationMs: result.timeMs[result.timeMs.length - 1] ?? 0,
        sourceNote: dataset.sourceNote,
      },
      experimentalParameters: result.paramsUsed,
      metrics: {
        raw: { hEog: result.rawMetricsH, vEog: result.rawMetricsV },
        processed: { hEog: result.processedMetricsH, vEog: result.processedMetricsV },
      },
      qualitySummary: result.quality,
      processingNotes: result.processingNotes,
      artifactSegments: result.artifactSegments,
      detectedExperimentalEvents: result.detectedEvents,
    },
    null,
    2
  );
}
