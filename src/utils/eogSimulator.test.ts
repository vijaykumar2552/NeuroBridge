import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SIMULATION_CONFIG,
  EVENT_DURATIONS_MS,
  EogEventType,
  createSeededRng,
  formatDurationMs,
  generateEogSample,
  sampleNaturalAutoBlink,
} from './eogSimulator';

const quietConfig = {
  ...DEFAULT_SIMULATION_CONFIG,
  noiseUv: 0,
  driftAmplitudeUv: 0,
  powerlineAmplitudeUv: 0,
  motionArtifactLevel: 0,
  autoNaturalBlinks: false,
};

test('seeded RNG and generateEogSample are strictly reproducible', () => {
  const rngA = createSeededRng(12345);
  const rngB = createSeededRng(12345);
  assert.deepEqual(
    [rngA(), rngA(), rngA()],
    [rngB(), rngB(), rngB()]
  );

  const s1 = generateEogSample({ timeMs: 1200, config: { seed: 99 }, activePulses: [] });
  const s2 = generateEogSample({ timeMs: 1200, config: { seed: 99 }, activePulses: [] });
  const s3 = generateEogSample({ timeMs: 1200, config: { seed: 777 }, activePulses: [] });
  assert.deepEqual(s1, s2);
  assert.equal(s1.source, 'SIMULATED');
  assert.notEqual(s1.horizontalUv, s3.horizontalUv);
});

test('all 10 simulated event types generate distinct expected deflections', () => {
  const samplePeak = (type: EogEventType, offsetRatio: number) =>
    generateEogSample({
      timeMs: 1000 + EVENT_DURATIONS_MS[type] * offsetRatio,
      config: quietConfig,
      activePulses: [{ id: 1, type, startTimeMs: 1000, durationMs: EVENT_DURATIONS_MS[type] }],
    });

  // Horizontal saccades
  assert.ok(samplePeak('look_left', 0.5).horizontalUv < -110);
  assert.ok(samplePeak('look_right', 0.5).horizontalUv > 110);

  // Vertical saccades
  assert.ok(samplePeak('look_up', 0.5).verticalUv > 100);
  assert.ok(samplePeak('look_down', 0.5).verticalUv < -100);

  // Natural vs voluntary blink amplitude separation
  const nat = samplePeak('natural_blink', 0.44);
  const vol = samplePeak('blink', 0.45);
  assert.ok(nat.verticalUv > 100 && nat.verticalUv < 190);
  assert.ok(vol.verticalUv > nat.verticalUv + 50);

  // Double blink exhibits two peaks separated by a trough
  const dbPeak1 = samplePeak('double_blink', 0.25).verticalUv;
  const dbMid = samplePeak('double_blink', 0.5).verticalUv;
  const dbPeak2 = samplePeak('double_blink', 0.74).verticalUv;
  assert.ok(dbPeak1 > 180 && dbPeak2 > 180);
  assert.ok(dbMid < 70, `expected trough between blinks, got ${dbMid}`);

  // Repeated horizontal L-R-L gesture switches polarity across segments
  const gLeft1 = samplePeak('repeated_gesture', 0.16).horizontalUv;
  const gRight = samplePeak('repeated_gesture', 0.5).horizontalUv;
  const gLeft2 = samplePeak('repeated_gesture', 0.84).horizontalUv;
  assert.ok(gLeft1 < -90 && gRight > 90 && gLeft2 < -90);

  // Motion artifact and EMG burst inject clear elevated energy
  const motionVals = Array.from({ length: 12 }, (_, i) =>
    Math.abs(samplePeak('motion_artifact', 0.2 + i * 0.05).verticalUv)
  );
  const emgVals = Array.from({ length: 12 }, (_, i) =>
    Math.abs(samplePeak('artifact_burst', 0.2 + i * 0.05).horizontalUv)
  );
  assert.ok(Math.max(...motionVals) > 50);
  assert.ok(Math.max(...emgVals) > 45);
});

test('amplitude scaling, drift and mains hum are generated, and never silently filtered', () => {
  const baseRight = generateEogSample({
    timeMs: 1340,
    config: { ...quietConfig, amplitudeScale: 1.0 },
    activePulses: [{ id: 1, type: 'look_right', startTimeMs: 1000, durationMs: 680 }],
  });
  const scaledRight = generateEogSample({
    timeMs: 1340,
    config: { ...quietConfig, amplitudeScale: 1.5 },
    activePulses: [{ id: 1, type: 'look_right', startTimeMs: 1000, durationMs: 680 }],
  });
  assert.ok(scaledRight.horizontalUv > baseRight.horizontalUv * 1.4);

  // The generator must not pretend to filter: a notch setting changes nothing here.
  // Real attenuation is tested against the pipeline filters in src/engine/engine.test.ts.
  const hum = { ...quietConfig, powerlineHz: 50 as const, powerlineAmplitudeUv: 25 };
  const off = generateEogSample({ timeMs: 5, config: { ...hum, notchFilterEnabled: false }, activePulses: [] });
  const on = generateEogSample({ timeMs: 5, config: { ...hum, notchFilterEnabled: true }, activePulses: [] });
  assert.deepEqual(on, off);
  assert.ok(Math.abs(on.rawHorizontalUv) > 15);

  // 60 Hz peak at t = 1/(4*60) = 4.1667ms
  const raw60 = generateEogSample({
    timeMs: 1000 / 240,
    config: { ...quietConfig, powerlineHz: 60, powerlineAmplitudeUv: 25, notchFilterEnabled: false },
    activePulses: [],
  });
  assert.ok(Math.abs(raw60.rawHorizontalUv) > 18);

  // Drift shifts baseline significantly over time
  const driftSample = generateEogSample({
    timeMs: 1000,
    config: { ...quietConfig, driftAmplitudeUv: 80, driftFrequencyHz: 0.25 },
    activePulses: [],
  });
  assert.ok(Math.abs(driftSample.horizontalUv) > 40);
});

test('auto natural blinks are deterministic for a given seed', () => {
  const samples = Array.from({ length: 500 }, (_, i) => sampleNaturalAutoBlink(i * 10, 4201));
  const repeat = Array.from({ length: 500 }, (_, i) => sampleNaturalAutoBlink(i * 10, 4201));
  assert.deepEqual(samples, repeat);
  assert.ok(Math.max(...samples) > 100, 'expected at least one natural blink within 5 seconds');
});

test('formatDurationMs shows minutes and seconds', () => {
  assert.equal(formatDurationMs(65000), '01:05');
});
