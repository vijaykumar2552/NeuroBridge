import { recordingToCsv } from '../engine/recording';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LabDataset,
  applyBiquad,
  computeDerivative,
  designHighPassBiquad,
  designLowPassBiquad,
  designNotchBiquad,
  estimateBaseline,
  parseEogCsv,
  processEogDataset,
  serializeAnalysisJson,
  serializeProcessedCsv,
} from './eogSignalProcessing';
import { exportDatasetAsRawCsv, getLabSampleDatasets } from '../data/eogLabSamples';

function rms(values: number[]): number {
  if (values.length === 0) return 0;
  const sumSq = values.reduce((acc, v) => acc + v * v, 0);
  return Math.sqrt(sumSq / values.length);
}

test('reproducible sample datasets are strictly deterministic and tagged SIMULATED', () => {
  const first = getLabSampleDatasets();
  const second = getLabSampleDatasets();

  assert.equal(first.length, 3);
  assert.equal(second.length, 3);
  for (let i = 0; i < first.length; i++) {
    assert.equal(first[i].source, 'SIMULATED');
    assert.equal(first[i].samples.length, second[i].samples.length);
    assert.deepEqual(first[i].samples.slice(0, 50), second[i].samples.slice(0, 50));
    assert.deepEqual(first[i].samples.slice(-50), second[i].samples.slice(-50));
  }
});

test('baseline estimation tracks slow DC drift accurately across methods', () => {
  const fs = 250;
  const n = fs * 6;
  const drift = Array.from({ length: n }, (_, i) => 60 + 45 * Math.sin((2 * Math.PI * 0.15 * i) / fs));

  for (const method of ['moving_average', 'median', 'exponential'] as const) {
    const est = estimateBaseline(drift, fs, method, 1200);
    const residual = drift.map((v, i) => v - est[i]).slice(250, n - 250);
    assert.ok(rms(residual) < 12, `Expected ${method} residual RMS < 12, got ${rms(residual).toFixed(2)}`);
  }

  const noneEst = estimateBaseline(drift, fs, 'none', 1200);
  assert.ok(noneEst.every((v) => v === 0));
});

test('high-pass filter removes DC offset and attenuates 0.05 Hz drift', () => {
  const fs = 250;
  const n = fs * 10;
  const lowSig = Array.from({ length: n }, (_, i) => 80 + 50 * Math.sin((2 * Math.PI * 0.05 * i) / fs));
  const hp = designHighPassBiquad(fs, 0.35);
  const filtered = applyBiquad(lowSig, hp, true);

  const rawRms = rms(lowSig.slice(500, n - 500));
  const filtRms = rms(filtered.slice(500, n - 500));
  assert.ok(filtRms < rawRms * 0.25, `Expected HP attenuation, raw=${rawRms.toFixed(1)}, filt=${filtRms.toFixed(1)}`);
});

test('low-pass filter attenuates 45 Hz noise while preserving 1 Hz signal', () => {
  const fs = 250;
  const n = fs * 4;
  const clean1Hz = Array.from({ length: n }, (_, i) => 100 * Math.sin((2 * Math.PI * 1 * i) / fs));
  const noisy = clean1Hz.map((v, i) => v + 60 * Math.sin((2 * Math.PI * 45 * i) / fs));

  const lp = designLowPassBiquad(fs, 12);
  const filtered = applyBiquad(noisy, lp, true);

  const highNoiseOnly = Array.from({ length: n }, (_, i) => 60 * Math.sin((2 * Math.PI * 45 * i) / fs));
  const highAfterLp = applyBiquad(highNoiseOnly, lp, true);
  assert.ok(rms(highAfterLp.slice(200, n - 200)) < 6, '45 Hz tone should be strongly attenuated');
  assert.ok(rms(filtered.slice(200, n - 200)) > 60, '1 Hz signal should be preserved');
});

test('50 Hz and 60 Hz notch filters selectively attenuate target powerline tones', () => {
  const fs = 250;
  const n = fs * 4;

  const tone50 = Array.from({ length: n }, (_, i) => 40 * Math.sin((2 * Math.PI * 50 * i) / fs));
  const tone60 = Array.from({ length: n }, (_, i) => 40 * Math.sin((2 * Math.PI * 60 * i) / fs));

  const notch50 = designNotchBiquad(fs, 50, 24);
  const notch60 = designNotchBiquad(fs, 60, 24);

  const after50on50 = applyBiquad(tone50, notch50, true).slice(250, n - 250);
  const after50on60 = applyBiquad(tone60, notch50, true).slice(250, n - 250);
  const after60on60 = applyBiquad(tone60, notch60, true).slice(250, n - 250);

  assert.ok(rms(after50on50) < 3, `Expected 50 Hz notch to suppress 50 Hz, got ${rms(after50on50).toFixed(2)}`);
  assert.ok(rms(after50on60) > 22, `Expected 50 Hz notch to preserve 60 Hz, got ${rms(after50on60).toFixed(2)}`);
  assert.ok(rms(after60on60) < 3, `Expected 60 Hz notch to suppress 60 Hz, got ${rms(after60on60).toFixed(2)}`);
});

test('computeDerivative matches exact slope of a linear ramp', () => {
  const timeMs = [0, 10, 20, 30, 40, 50];
  // +200 μV/s ramp => +2 μV per 10 ms step
  const signal = timeMs.map((t) => t * 0.2);
  const deriv = computeDerivative(signal, timeMs);
  for (const d of deriv) {
    assert.ok(Math.abs(d - 200) < 1e-6, `Expected 200 μV/s, got ${d}`);
  }
});

test('Nyquist guard safely bypasses invalid filter cutoffs and records notes', () => {
  const lowRateDataset: LabDataset = {
    id: 'low-fs',
    name: 'Low Fs Test',
    source: 'SIMULATED',
    sampleRateHz: 80,
    description: 'Low sample rate test dataset',
    sourceNote: 'Synthetic test',
    samples: Array.from({ length: 160 }, (_, i) => ({
      timeMs: i * 12.5,
      horizontalUv: Math.sin(i * 0.2) * 50,
      verticalUv: Math.cos(i * 0.2) * 40,
    })),
  };

  const result = processEogDataset(lowRateDataset, {
    highPassEnabled: false,
    lowPassEnabled: true,
    lowPassCutoffHz: 55, // exceeds Nyquist (40 Hz)
    notchEnabled: true,
    notchFreqHz: 50, // exceeds Nyquist (40 Hz)
  });

  assert.ok(result.processedH.every(Number.isFinite));
  assert.ok(result.processingNotes.some((n) => n.toLowerCase().includes('notch bypassed')));
  assert.ok(result.processingNotes.some((n) => n.toLowerCase().includes('low-pass bypassed')));
});

test('processEogDataset detects scripted events and flags artifacts on stress sample', () => {
  const [clean, drift50, noisy60] = getLabSampleDatasets();

  const cleanResult = processEogDataset(clean, {
    baselineMethod: 'moving_average',
    subtractBaseline: true,
    highPassEnabled: false,
    lowPassEnabled: true,
    lowPassCutoffHz: 20,
    notchEnabled: true,
    notchFreqHz: 50,
    eventThresholdUv: 80,
    derivativeThresholdUvPerSec: 180,
    minEventDurationMs: 80,
  });

  assert.ok(cleanResult.detectedEvents.some((e) => e.channel === 'H-EOG' && e.polarity === 'positive'));
  assert.ok(cleanResult.detectedEvents.some((e) => e.channel === 'H-EOG' && e.polarity === 'negative'));
  assert.ok(cleanResult.detectedEvents.some((e) => e.channel === 'V-EOG' && e.polarity === 'positive'));

  const driftResult = processEogDataset(drift50, {
    baselineMethod: 'median',
    baselineWindowMs: 1500,
    subtractBaseline: true,
    highPassEnabled: true,
    highPassCutoffHz: 0.2,
    lowPassEnabled: true,
    lowPassCutoffHz: 18,
    notchEnabled: true,
    notchFreqHz: 50,
  });
  assert.ok(driftResult.quality.driftReductionPct > 30, 'Expected substantial drift reduction');
  assert.ok(driftResult.quality.noiseReductionPct > 30, 'Expected substantial 50 Hz noise reduction');

  const noisyResult = processEogDataset(noisy60, {
    baselineMethod: 'none',
    subtractBaseline: false,
    highPassEnabled: false,
    lowPassEnabled: false,
    notchEnabled: false,
    artifactRmsLimitUv: 20,
  });
  assert.ok(noisyResult.artifactSegments.length > 0, 'Expected artifact segments to be flagged');
});

test('CSV import parser handles headers, seconds timestamps, comments, and round-trip export', () => {
  const [clean] = getLabSampleDatasets();
  const rawCsv = exportDatasetAsRawCsv(clean);
  const reimported = parseEogCsv(rawCsv, 'roundtrip.csv');

  assert.equal(reimported.source, 'IMPORTED_CSV');
  assert.equal(reimported.sampleRateHz, 250);
  assert.equal(reimported.samples.length, clean.samples.length);
  assert.ok(Math.abs(reimported.samples[100].horizontalUv - clean.samples[100].horizontalUv) < 0.05);

  const secCsv = [
    '# seconds format',
    'time_s,ch1,ch2',
    '0.000,10,20',
    '0.004,15,25',
    '0.008,20,30',
    '0.012,bad,35',
    '0.016,25,40',
  ].join('\n');
  const parsedSec = parseEogCsv(secCsv, 'seconds.csv');
  assert.equal(parsedSec.source, 'IMPORTED_CSV');
  assert.equal(parsedSec.samples.length, 4);
  assert.equal(parsedSec.sampleRateHz, 250);
  assert.ok(parsedSec.importedWarnings?.some((w) => w.includes('Skipped 1')));

  const result = processEogDataset(reimported, {});
  const outCsv = serializeProcessedCsv({ ...reimported, name: '=FORMULA_TEST' }, result);
  assert.ok(outCsv.includes('raw_h_uv,raw_v_uv,baseline_h_uv'));
  assert.ok(outCsv.includes('IMPORTED_CSV'));

  const outJson = serializeAnalysisJson(reimported, result);
  const parsedJson = JSON.parse(outJson);
  assert.equal(parsedJson.dataset.source, 'IMPORTED_CSV');
  assert.ok(parsedJson.disclaimer.toLowerCase().includes('experimental'));
});

test('the lab reads NeuroBridge recordings: mid-point removed, counts and origin stated', () => {
  const csv = recordingToCsv({
    id: 'r', name: 'Bench', origin: 'LIVE', unit: 'counts', sampleRateHz: 500, offset: 2048,
    recordedAt: '2026-01-01T00:00:00Z',
    frames: Array.from({ length: 60 }, (_, i) => ({ timeMs: i * 2, rawH: 2048 + i, rawV: 2040, h: i, v: -8 })),
    markers: [{ timeMs: 4, label: 'a, "b"' }],
  });
  const d = parseEogCsv(csv, 'rec.csv');
  assert.equal(d.samples.length, 60);
  assert.equal(d.sampleRateHz, 500);
  assert.equal(d.samples[5].horizontalUv, 5);
  assert.equal(d.samples[5].verticalUv, -8);
  assert.match(d.sourceNote, /connected device/);
  assert.ok(d.importedWarnings?.some((w) => /counts, not microvolts/.test(w)));
});
