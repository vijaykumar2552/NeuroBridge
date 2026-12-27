/**
 * Deterministic, reproducible SIMULATED sample datasets for the EOG Signal
 * Processing Laboratory. All data originates strictly from synthetic math.
 */

import {
  ActiveEogPulse,
  EVENT_DURATIONS_MS,
  SIMULATED_SAMPLE_RATE_HZ,
  SimulationConfig,
  generateEogSample,
} from '../utils/eogSimulator';
import { LabDataset, LabRawSample } from '../utils/eogSignalProcessing';

function buildSimulatedDataset(options: {
  id: string;
  name: string;
  description: string;
  durationSec: number;
  config: Partial<SimulationConfig>;
  pulses: Array<Pick<ActiveEogPulse, 'type' | 'startTimeMs'>>;
}): LabDataset {
  const fs = SIMULATED_SAMPLE_RATE_HZ;
  const stepMs = 1000 / fs;
  const totalSamples = Math.round(options.durationSec * fs);

  const activePulses: ActiveEogPulse[] = options.pulses.map((p, idx) => ({
    id: idx + 1,
    type: p.type,
    startTimeMs: p.startTimeMs,
    durationMs: EVENT_DURATIONS_MS[p.type],
  }));

  const samples: LabRawSample[] = [];
  for (let i = 0; i < totalSamples; i++) {
    const timeMs = Number((i * stepMs).toFixed(2));
    const s = generateEogSample({
      timeMs,
      config: {
        ...options.config,
        // Keep raw simulated powerline & noise intact so the lab filters do the real DSP work!
        notchFilterEnabled: false,
      },
      activePulses,
    });
    samples.push({
      timeMs,
      horizontalUv: s.rawHorizontalUv,
      verticalUv: s.rawVerticalUv,
    });
  }

  return {
    id: options.id,
    name: options.name,
    source: 'SIMULATED',
    sampleRateHz: fs,
    samples,
    description: options.description,
    sourceNote: `Deterministic synthetic dataset generated from seed #${options.config.seed ?? 4201} — NOT real patient or NPG Lite data.`,
  };
}

export function getLabSampleDatasets(): LabDataset[] {
  return [
    buildSimulatedDataset({
      id: 'sample-clean-saccades',
      name: 'Clean Saccades & Blinks (Seed #5101)',
      description: '8 s synthetic recording containing horizontal/vertical gaze pulses and blinks with mild baseline wander.',
      durationSec: 8,
      config: {
        seed: 5101,
        noiseUv: 7,
        driftAmplitudeUv: 14,
        driftFrequencyHz: 0.2,
        motionArtifactLevel: 0,
        powerlineHz: 50,
        powerlineAmplitudeUv: 8,
        amplitudeScale: 1.0,
        autoNaturalBlinks: false,
      },
      pulses: [
        { type: 'look_right', startTimeMs: 700 },
        { type: 'look_left', startTimeMs: 2100 },
        { type: 'natural_blink', startTimeMs: 3250 },
        { type: 'blink', startTimeMs: 4100 },
        { type: 'look_up', startTimeMs: 5150 },
        { type: 'look_down', startTimeMs: 6100 },
        { type: 'double_blink', startTimeMs: 7000 },
      ],
    }),
    buildSimulatedDataset({
      id: 'sample-drift-50hz',
      name: 'Severe Drift + 50 Hz Hum (Seed #5204)',
      description: '10 s synthetic recording combining strong 0.22 Hz drift (±68 μV) and heavy 50 Hz powerline hum.',
      durationSec: 10,
      config: {
        seed: 5204,
        noiseUv: 10,
        driftAmplitudeUv: 68,
        driftFrequencyHz: 0.22,
        motionArtifactLevel: 0.08,
        powerlineHz: 50,
        powerlineAmplitudeUv: 32,
        amplitudeScale: 1.05,
        autoNaturalBlinks: false,
      },
      pulses: [
        { type: 'look_right', startTimeMs: 1100 },
        { type: 'blink', startTimeMs: 2700 },
        { type: 'look_left', startTimeMs: 4200 },
        { type: 'repeated_gesture', startTimeMs: 5700 },
        { type: 'double_blink', startTimeMs: 8100 },
      ],
    }),
    buildSimulatedDataset({
      id: 'sample-noisy-60hz',
      name: 'Noisy Motion & 60 Hz Hum (Seed #5309)',
      description: '8 s synthetic stress test with elevated broadband noise, 60 Hz hum, motion, and EMG bursts.',
      durationSec: 8,
      config: {
        seed: 5309,
        noiseUv: 24,
        driftAmplitudeUv: 28,
        driftFrequencyHz: 0.32,
        motionArtifactLevel: 0.45,
        powerlineHz: 60,
        powerlineAmplitudeUv: 28,
        amplitudeScale: 1.0,
        autoNaturalBlinks: false,
      },
      pulses: [
        { type: 'look_left', startTimeMs: 650 },
        { type: 'motion_artifact', startTimeMs: 1800 },
        { type: 'blink', startTimeMs: 3600 },
        { type: 'artifact_burst', startTimeMs: 4700 },
        { type: 'look_right', startTimeMs: 6200 },
        { type: 'natural_blink', startTimeMs: 7200 },
      ],
    }),
  ];
}

/** Exports a raw dataset as CSV so users can inspect/edit it locally and re-import it. */
export function exportDatasetAsRawCsv(dataset: LabDataset): string {
  const lines = [
    `# NeuroBridge EOG Sample Dataset (Source: ${dataset.source})`,
    `# ${dataset.sourceNote}`,
    'time_ms,h_eog_uv,v_eog_uv',
  ];
  for (const s of dataset.samples) {
    lines.push(`${s.timeMs.toFixed(2)},${s.horizontalUv.toFixed(2)},${s.verticalUv.toFixed(2)}`);
  }
  return lines.join('\n');
}
