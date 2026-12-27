import { noiseFromSecondDifference, toneAmplitude } from './filters';
import { PipelineSample, QualityReport, QualityTier, SourceDescriptor } from './types';

export interface QualityInput {
  samples: PipelineSample[];
  /** Notch-stage output for the same samples, [horizontal, vertical]. */
  afterNotch: Array<[number, number]>;
  /** Deviation from rest outside gestures, measured by the recogniser. */
  unrest: number;
  source: SourceDescriptor;
  mainsHz: 50 | 60;
  /** Smallest gesture threshold. Noise only matters relative to what must be detected. */
  referenceAmplitude: number;
  lossRatio: number;
}

/**
 * Limits as a fraction of the smallest gesture threshold. These are engineering
 * choices checked against synthetic scenarios, not clinical criteria.
 */
export const QUALITY_LIMITS = {
  noise: { fair: 0.1, poor: 0.2 },
  mains: { fair: 0.12, poor: 0.3 },
  drift: { fair: 0.6, poor: 2 },
  unrest: { fair: 0.17, poor: 0.4 },
  loss: { fair: 0.01, poor: 0.05 },
  saturation: { fair: 0.001, poor: 0.02 },
} as const;

export const EMPTY_QUALITY: QualityReport = {
  tier: 'none',
  noise: 0,
  unrest: 0,
  mainsIn: 0,
  mainsOut: 0,
  drift: 0,
  saturation: null,
  lossRatio: 0,
  flatline: false,
  issues: ['No signal yet.'],
};

/** For a device that is connected but has fallen silent. Earlier measurements say nothing about now. */
export const SILENT_QUALITY: QualityReport = { ...EMPTY_QUALITY, issues: ['No data arrives from the device.'] };

export function assessQuality(input: QualityInput): QualityReport {
  const { samples, afterNotch, source, mainsHz, referenceAmplitude, lossRatio } = input;
  if (samples.length < source.sampleRateHz * 0.5) return EMPTY_QUALITY;

  const column = (pick: (s: PipelineSample) => number) => samples.map(pick);
  const rawH = column((s) => s.rawH);
  const rawV = column((s) => s.rawV);
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);
  const worse = Math.max;

  const noise = worse(
    noiseFromSecondDifference(afterNotch.map((p) => p[0])),
    noiseFromSecondDifference(afterNotch.map((p) => p[1]))
  );
  const fs = source.sampleRateHz;
  const mainsIn = worse(toneAmplitude(rawH, mainsHz, fs), toneAmplitude(rawV, mainsHz, fs));
  const mainsOut = worse(
    toneAmplitude(column((s) => s.h), mainsHz, fs),
    toneAmplitude(column((s) => s.v), mainsHz, fs)
  );
  const drift = worse(range(column((s) => s.baseH)), range(column((s) => s.baseV)));

  // A connected, working amplifier always shows some variation on both channels.
  const flatline = range(rawH) < 1e-6 || range(rawV) < 1e-6;

  let saturation: number | null = null;
  if (source.rails) {
    const { min, max } = source.rails;
    let hits = 0;
    for (const s of samples) {
      if (s.rawH <= min || s.rawH >= max || s.rawV <= min || s.rawV >= max) hits += 1;
    }
    saturation = hits / samples.length;
  }

  const ref = Math.max(referenceAmplitude, 1e-6);
  const L = QUALITY_LIMITS;
  const issues: Array<{ rank: number; text: string }> = [];
  const grade = (value: number, limit: { fair: number; poor: number }, fair: string, poor: string) => {
    if (value >= limit.poor) issues.push({ rank: 2, text: poor });
    else if (value >= limit.fair) issues.push({ rank: 1, text: fair });
  };

  if (flatline) issues.push({ rank: 2, text: 'A channel is flat. Check that both channels are connected.' });
  if (saturation !== null) {
    grade(saturation, L.saturation, 'The signal sometimes reaches the converter limit.', 'The signal is clipped at the converter limit.');
  }
  grade(lossRatio, L.loss, 'Some samples are missing.', 'Many samples are missing.');
  grade(noise / ref, L.noise, 'Muscle or motion noise is raised.', 'Muscle or motion noise is too high for reliable detection.');
  grade(input.unrest / ref, L.unrest, 'The signal is restless even without a gesture.', 'The signal is too restless for reliable detection.');
  grade(drift / ref, L.drift, 'The resting level is drifting.', 'The resting level is drifting strongly.');
  grade(mainsOut / ref, L.mains, `Some ${mainsHz} Hz mains hum remains.`, `Strong ${mainsHz} Hz mains hum remains.`);

  issues.sort((a, b) => b.rank - a.rank);
  const worst = issues[0]?.rank ?? 0;
  const tier: QualityTier = worst === 2 ? 'poor' : worst === 1 ? 'fair' : 'good';

  return {
    tier,
    noise,
    unrest: input.unrest,
    mainsIn,
    mainsOut,
    drift,
    saturation,
    lossRatio,
    flatline,
    issues: issues.map((i) => i.text),
  };
}
