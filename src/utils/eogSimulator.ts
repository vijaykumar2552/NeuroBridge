export type SignalCondition = 'stable' | 'drift' | 'artifact';

export type EogEventType =
  | 'look_left'
  | 'look_right'
  | 'look_up'
  | 'look_down'
  | 'natural_blink'
  | 'blink'
  | 'double_blink'
  | 'repeated_gesture'
  | 'motion_artifact'
  | 'artifact_burst';

export interface ActiveEogPulse {
  id: number;
  type: EogEventType;
  startTimeMs: number;
  durationMs: number;
}

export interface EogSample {
  timeMs: number;
  horizontalUv: number;
  verticalUv: number;
  rawHorizontalUv: number;
  rawVerticalUv: number;
  source: 'SIMULATED';
}

export interface SimulationConfig {
  seed: number;
  speed: number;
  amplitudeScale: number;
  driftAmplitudeUv: number;
  driftFrequencyHz: number;
  noiseUv: number;
  motionArtifactLevel: number;
  powerlineHz: 50 | 60;
  powerlineAmplitudeUv: number;
  notchFilterEnabled: boolean;
  autoNaturalBlinks: boolean;
}

export interface EogGeneratorParams {
  timeMs: number;
  condition?: SignalCondition;
  notchFilterEnabled?: boolean;
  config?: Partial<SimulationConfig>;
  activePulses: ActiveEogPulse[];
  noiseSeedOffset?: number;
}

export interface CalibrationProfile {
  isCalibrated: boolean;
  savedAt: string | null;
  horizontalLeftThresholdUv: number;
  horizontalRightThresholdUv: number;
  verticalUpThresholdUv: number;
  verticalDownThresholdUv: number;
  blinkThresholdUv: number;
  baselineNoiseUv: number;
  note: string;
}

export const SIMULATED_SAMPLE_RATE_HZ = 250;

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  seed: 4201,
  speed: 1,
  amplitudeScale: 1.0,
  driftAmplitudeUv: 0,
  driftFrequencyHz: 0.25,
  noiseUv: 8,
  motionArtifactLevel: 0,
  powerlineHz: 50,
  powerlineAmplitudeUv: 11,
  notchFilterEnabled: true,
  autoNaturalBlinks: false,
};

export const CONDITION_PRESETS: Record<
  SignalCondition,
  Pick<
    SimulationConfig,
    'driftAmplitudeUv' | 'driftFrequencyHz' | 'noiseUv' | 'motionArtifactLevel' | 'powerlineAmplitudeUv'
  >
> = {
  stable: {
    driftAmplitudeUv: 0,
    driftFrequencyHz: 0.25,
    noiseUv: 8,
    motionArtifactLevel: 0,
    powerlineAmplitudeUv: 11,
  },
  drift: {
    driftAmplitudeUv: 52,
    driftFrequencyHz: 0.3,
    noiseUv: 10,
    motionArtifactLevel: 0.15,
    powerlineAmplitudeUv: 12,
  },
  artifact: {
    driftAmplitudeUv: 24,
    driftFrequencyHz: 0.4,
    noiseUv: 28,
    motionArtifactLevel: 0.7,
    powerlineAmplitudeUv: 26,
  },
};

export const EVENT_DURATIONS_MS: Record<EogEventType, number> = {
  look_left: 680,
  look_right: 680,
  look_up: 650,
  look_down: 650,
  natural_blink: 240,
  blink: 360,
  double_blink: 760,
  repeated_gesture: 1520,
  motion_artifact: 1200,
  artifact_burst: 1100,
};

export const EVENT_SHORT_LABELS: Record<EogEventType, string> = {
  look_left: 'L',
  look_right: 'R',
  look_up: 'UP',
  look_down: 'DN',
  natural_blink: 'NB',
  blink: 'BLINK',
  double_blink: '2xBLK',
  repeated_gesture: 'L-R-L',
  motion_artifact: 'MOT',
  artifact_burst: 'EMG',
};

export const DEFAULT_CALIBRATION_PROFILE: CalibrationProfile = {
  isCalibrated: false,
  savedAt: null,
  horizontalLeftThresholdUv: -95,
  horizontalRightThresholdUv: 95,
  verticalUpThresholdUv: 90,
  verticalDownThresholdUv: -90,
  blinkThresholdUv: 185,
  baselineNoiseUv: 14,
  note: 'Default synthetic reference thresholds (SIMULATED — not clinically validated).',
};

/**
 * Deterministic Mulberry32 PRNG for reproducible tests and waveforms.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash mapping (index, seed) -> [-1, 1] for stateless random-access noise. */
function seededNoiseAt(bucket: number, seed: number): number {
  let x = Math.imul((bucket | 0) ^ (seed | 0), 0x27d4eb2d);
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x165667b1) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  return (x / 4294967295) * 2 - 1;
}

/** Smooth raised-cosine envelope for realistic saccade/motion shapes */
function pulseEnvelope(progress: number): number {
  if (progress <= 0 || progress >= 1) return 0;
  return Math.sin(progress * Math.PI);
}

/** Asymmetric bell curve shaped like an ocular blink deflection */
function blinkSpike(progress: number, center: number, width: number): number {
  const dist = (progress - center) / width;
  const asymmetry = progress < center ? 1.15 : 0.85;
  return Math.exp(-(dist * dist) * 4.5 * asymmetry);
}

/**
 * Returns synthetic vertical deflection from periodic natural blinks driven purely
 * by (timeMs, seed) so schedules stay reproducible across runs and tests.
 */
export function sampleNaturalAutoBlink(timeMs: number, seed: number): number {
  const periodMs = 4600;
  const cycle = Math.floor(timeMs / periodMs);
  const offsetRng = createSeededRng((seed ^ (cycle * 7919)) >>> 0);
  const blinkCenter = cycle * periodMs + 1400 + offsetRng() * 1900;
  const dur = EVENT_DURATIONS_MS.natural_blink;
  const start = blinkCenter - dur / 2;
  const progress = (timeMs - start) / dur;
  if (progress <= 0 || progress >= 1) return 0;
  return 152 * blinkSpike(progress, 0.44, 0.34);
}

/**
 * Computes a single deterministic, synthetic 2-channel EOG sample (microvolts).
 * Always tagged with `source: 'SIMULATED'`.
 */
export function generateEogSample(params: EogGeneratorParams): EogSample {
  const { timeMs, condition, notchFilterEnabled, config, activePulses, noiseSeedOffset = 0 } = params;
  const preset = condition ? CONDITION_PRESETS[condition] : undefined;

  const cfg: SimulationConfig = {
    ...DEFAULT_SIMULATION_CONFIG,
    ...(preset ?? {}),
    ...(notchFilterEnabled !== undefined ? { notchFilterEnabled } : {}),
    ...(config ?? {}),
  };

  const t = timeMs / 1000;
  const seed = Math.round(cfg.seed + noiseSeedOffset * 100);
  const ampScale = cfg.amplitudeScale;

  // Deterministic colored baseline fluctuation (low-level physiological resting variance)
  const sampleBucket = Math.floor(timeMs / 8);
  const nH = seededNoiseAt(sampleBucket, seed) * 0.5 + seededNoiseAt(sampleBucket + 1, seed) * 0.5;
  const nV =
    seededNoiseAt(sampleBucket, seed + 911) * 0.5 +
    seededNoiseAt(sampleBucket + 1, seed + 911) * 0.5;

  let h =
    Math.sin(t * 2.1 + (seed % 17)) * 3.5 +
    Math.sin(t * 7.3 + (seed % 29)) * 2.2 +
    nH * cfg.noiseUv;
  let v =
    Math.sin(t * 1.9 + (seed % 19)) * 3.2 +
    Math.cos(t * 6.7 + (seed % 31)) * 2.0 +
    nV * cfg.noiseUv;

  // Configurable low-frequency baseline drift
  if (cfg.driftAmplitudeUv > 0) {
    const omega = 2 * Math.PI * cfg.driftFrequencyHz;
    h += Math.sin(omega * t) * cfg.driftAmplitudeUv + Math.cos(omega * 0.41 * t) * (cfg.driftAmplitudeUv * 0.35);
    v += Math.cos(omega * 0.87 * t) * (cfg.driftAmplitudeUv * 0.85) + Math.sin(omega * 0.37 * t) * (cfg.driftAmplitudeUv * 0.3);
  }

  // Configurable continuous motion / electrode shift artifact
  if (cfg.motionArtifactLevel > 0) {
    const m = cfg.motionArtifactLevel;
    h += m * (Math.sin(t * 11.4 + (seed % 7)) * 26 + Math.cos(t * 23.7) * 18 + Math.sin(t * 79.3) * 14);
    v += m * (Math.cos(t * 9.8 + (seed % 11)) * 29 + Math.sin(t * 19.3) * 16 + Math.cos(t * 87.1) * 15);
  }

  // Optional deterministic natural blinks when enabled
  if (cfg.autoNaturalBlinks) {
    const autoBlinkV = sampleNaturalAutoBlink(timeMs, seed);
    if (autoBlinkV > 0) {
      v += autoBlinkV * ampScale;
      h += autoBlinkV * 0.08 * ampScale;
    }
  }

  // Simulated powerline interference (50 Hz or 60 Hz)
  const humH = Math.sin(t * Math.PI * 2 * cfg.powerlineHz) * cfg.powerlineAmplitudeUv;
  const humV = Math.cos(t * Math.PI * 2 * cfg.powerlineHz) * cfg.powerlineAmplitudeUv;

  // Active discrete eye movement, blink, gesture, and artifact pulses
  for (const pulse of activePulses) {
    const elapsed = timeMs - pulse.startTimeMs;
    if (elapsed < 0 || elapsed > pulse.durationMs) continue;
    const p = elapsed / pulse.durationMs;

    switch (pulse.type) {
      case 'look_left':
        h -= 145 * ampScale * Math.pow(pulseEnvelope(p), 0.72);
        break;
      case 'look_right':
        h += 145 * ampScale * Math.pow(pulseEnvelope(p), 0.72);
        break;
      case 'look_up':
        v += 138 * ampScale * Math.pow(pulseEnvelope(p), 0.72);
        break;
      case 'look_down':
        v -= 138 * ampScale * Math.pow(pulseEnvelope(p), 0.72);
        break;
      case 'natural_blink':
        v += 155 * ampScale * blinkSpike(p, 0.44, 0.34);
        h += 12 * ampScale * blinkSpike(p, 0.44, 0.36);
        break;
      case 'blink':
        v += 242 * ampScale * blinkSpike(p, 0.45, 0.34);
        h += 22 * ampScale * blinkSpike(p, 0.45, 0.38);
        break;
      case 'double_blink':
        v += 245 * ampScale * (blinkSpike(p, 0.25, 0.21) + blinkSpike(p, 0.74, 0.21));
        h += 22 * ampScale * (blinkSpike(p, 0.25, 0.24) + blinkSpike(p, 0.74, 0.24));
        break;
      case 'repeated_gesture': {
        // Left -> Right -> Left multi-saccade pattern across normalized duration
        const s1 = p < 0.32 ? -140 * Math.pow(pulseEnvelope(p / 0.32), 0.75) : 0;
        const s2 = p >= 0.34 && p < 0.66 ? 145 * Math.pow(pulseEnvelope((p - 0.34) / 0.32), 0.75) : 0;
        const s3 = p >= 0.68 ? -140 * Math.pow(pulseEnvelope((p - 0.68) / 0.32), 0.75) : 0;
        h += ampScale * (s1 + s2 + s3);
        break;
      }
      case 'motion_artifact': {
        const env = pulseEnvelope(p);
        h += env * ampScale * (Math.sin(t * 9.5) * 95 + Math.cos(t * 17.3) * 42);
        v += env * ampScale * (Math.cos(t * 8.1) * 108 + Math.sin(t * 14.9) * 38);
        break;
      }
      case 'artifact_burst': {
        const env = pulseEnvelope(p);
        h += env * ampScale * (Math.sin(t * 112.4) * 85 + Math.cos(t * 63.2) * 45);
        v += env * ampScale * (Math.cos(t * 105.8) * 90 + Math.sin(t * 71.9) * 42);
        break;
      }
    }
  }

  // The generator only produces raw input. Filtering is done by the signal
  // pipeline (src/engine), so both fields hold the same unfiltered value here.
  const rawHorizontalUv = Number((h + humH).toFixed(2));
  const rawVerticalUv = Number((v + humV).toFixed(2));

  return {
    timeMs,
    horizontalUv: rawHorizontalUv,
    verticalUv: rawVerticalUv,
    rawHorizontalUv,
    rawVerticalUv,
    source: 'SIMULATED',
  };
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}
