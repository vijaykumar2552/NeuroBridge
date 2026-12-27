import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CalibrationStageId,
  analyzeStageCapture,
  buildSavedCalibrationProfile,
  captureSimulatedStageSamples,
  compareCalibrationProfiles,
  estimateExperimentalThresholds,
  generateGestureTestWindow,
  recognizeGestureFromWindow,
} from './gestureCalibration';
import { DEFAULT_SIMULATION_CONFIG } from './eogSimulator';

function captureFullWorkflow(overrides: Partial<typeof DEFAULT_SIMULATION_CONFIG> = {}) {
  const cfg = { ...DEFAULT_SIMULATION_CONFIG, seed: 7101, ...overrides };
  const stages: CalibrationStageId[] = [
    'baseline',
    'noise',
    'look_left',
    'look_right',
    'blink',
    'repeated',
  ];
  const captures: Partial<Record<CalibrationStageId, ReturnType<typeof analyzeStageCapture>>> = {};
  let baselineV = 0;

  for (const st of stages) {
    const samples = captureSimulatedStageSamples(st, cfg, 1);
    const analyzed = analyzeStageCapture(st, samples, 'SIMULATED', '2026-12-23T10:00:00.000Z', baselineV);
    captures[st] = analyzed;
    if (st === 'baseline') baselineV = analyzed.meanVerticalUv;
  }
  return captures;
}

test('full 6-stage calibration estimates personalized thresholds adapting to user noise and amplitude', () => {
  const cleanCaps = captureFullWorkflow({ noiseUv: 6, amplitudeScale: 1.0 });
  // Windows now pass through the real 20 Hz low-pass, which removes most broadband
  // noise, so it takes a higher input level to leave a noisy resting signal.
  const noisyCaps = captureFullWorkflow({ noiseUv: 60, amplitudeScale: 1.0 });
  const strongCaps = captureFullWorkflow({ noiseUv: 6, amplitudeScale: 1.5 });

  const cleanEst = estimateExperimentalThresholds(cleanCaps);
  const noisyEst = estimateExperimentalThresholds(noisyCaps);
  const strongEst = estimateExperimentalThresholds(strongCaps);

  assert.equal(cleanEst.qualityReport.overallTier, 'Adequate');
  assert.ok(noisyEst.thresholds.noiseStdDevUv > cleanEst.thresholds.noiseStdDevUv);
  assert.ok(noisyEst.qualityReport.warnings.length > 0);
  assert.ok(noisyEst.qualityReport.overallTier !== 'Adequate');

  // Higher user gesture amplitude produces proportionally higher personalized threshold
  assert.ok(
    Math.abs(strongEst.thresholds.horizontalRightThresholdUv) >
      Math.abs(cleanEst.thresholds.horizontalRightThresholdUv)
  );
  assert.ok(cleanEst.qualityReport.repeatedPeakCount >= 2);
});

test('gesture recognizer classifies left, right, blink, double blink, and no_event cleanly', () => {
  const cfg = { ...DEFAULT_SIMULATION_CONFIG, seed: 7101, noiseUv: 6 };
  const caps = captureFullWorkflow({ noiseUv: 6 });
  const { thresholds } = estimateExperimentalThresholds(caps);

  const left = recognizeGestureFromWindow(generateGestureTestWindow('left', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(left.gesture, 'left');
  assert.equal(left.activatedCommand, true);
  assert.ok(left.confidence >= 0.58 && left.confidence <= 1);

  const right = recognizeGestureFromWindow(generateGestureTestWindow('right', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(right.gesture, 'right');
  assert.equal(right.activatedCommand, true);

  const blink = recognizeGestureFromWindow(generateGestureTestWindow('blink', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(blink.gesture, 'blink');
  assert.equal(blink.activatedCommand, true);

  const dbl = recognizeGestureFromWindow(generateGestureTestWindow('double_blink', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(dbl.gesture, 'double_blink');
  assert.equal(dbl.activatedCommand, true);
  assert.ok(dbl.confidenceBreakdown.timingMatch !== undefined);

  const rest = recognizeGestureFromWindow(generateGestureTestWindow('no_event', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(rest.gesture, 'no_event');
  assert.equal(rest.activatedCommand, false);
  assert.equal(rest.confidence, 0);
});

test('false-trigger guards hold uncertain, noisy, artifact, marginal, and cooldown events without activating', () => {
  const cfg = { ...DEFAULT_SIMULATION_CONFIG, seed: 7101, noiseUv: 6 };
  const caps = captureFullWorkflow({ noiseUv: 6 });
  const { thresholds } = estimateExperimentalThresholds(caps);

  // Empty / short window edge case
  const empty = recognizeGestureFromWindow([], thresholds);
  assert.equal(empty.gesture, 'no_event');
  assert.equal(empty.activatedCommand, false);

  // High EMG / broadband noise
  const noisy = recognizeGestureFromWindow(generateGestureTestWindow('high_noise', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(noisy.gesture, 'uncertain');
  assert.equal(noisy.activatedCommand, false);

  // Simultaneous strong H + V motion artifact (calibrated)
  const motion = recognizeGestureFromWindow(generateGestureTestWindow('motion_artifact', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(motion.gesture, 'uncertain');
  assert.equal(motion.activatedCommand, false);

  // Simultaneous strong H + V motion artifact (default uncalibrated thresholds)
  const uncalibratedThresholds = {
    baselineHorizontalUv: 0,
    baselineVerticalUv: 0,
    noiseStdDevUv: 12,
    rmsDiffNoiseUv: 6.6,
    horizontalLeftThresholdUv: -95,
    horizontalRightThresholdUv: 95,
    blinkThresholdUv: 185,
    doubleBlinkMinGapMs: 150,
    doubleBlinkMaxGapMs: 740,
    uncertaintyBandRatio: 0.18,
    maxNoiseRatioFactor: 3.4,
  };
  const motionDefault = recognizeGestureFromWindow(
    generateGestureTestWindow('motion_artifact', DEFAULT_SIMULATION_CONFIG),
    uncalibratedThresholds,
    { requireConfirmation: false }
  );
  assert.equal(motionDefault.gesture, 'uncertain');
  assert.equal(motionDefault.activatedCommand, false);

  // Marginal / weak pulse inside uncertainty band
  const weak = recognizeGestureFromWindow(generateGestureTestWindow('weak_marginal', cfg), thresholds, {
    requireConfirmation: false,
  });
  assert.equal(weak.gesture, 'uncertain');
  assert.equal(weak.activatedCommand, false);

  // Cooldown guard blocks immediate re-activation even on strong right gaze
  const cooled = recognizeGestureFromWindow(generateGestureTestWindow('right', cfg), thresholds, {
    cooldownActive: true,
    requireConfirmation: false,
  });
  assert.equal(cooled.gesture, 'no_event');
  assert.equal(cooled.activatedCommand, false);

  // Confirmation mode prevents direct activation until user confirms
  const confirmedGate = recognizeGestureFromWindow(generateGestureTestWindow('blink', cfg), thresholds, {
    requireConfirmation: true,
  });
  assert.equal(confirmedGate.gesture, 'blink');
  assert.equal(confirmedGate.requiresConfirmation, true);
  assert.equal(confirmedGate.activatedCommand, false);
});

test('compareCalibrationProfiles computes exact threshold and noise deltas', () => {
  const profA = buildSavedCalibrationProfile({
    id: 'p-a',
    name: 'Baseline Clean',
    captures: captureFullWorkflow({ noiseUv: 6, amplitudeScale: 1.0 }),
    source: 'SIMULATED',
    createdAtIso: '2026-12-23T10:00:00.000Z',
  });
  const profB = buildSavedCalibrationProfile({
    id: 'p-b',
    name: 'Higher Amplitude',
    captures: captureFullWorkflow({ noiseUv: 6, amplitudeScale: 1.4 }),
    source: 'SIMULATED',
    createdAtIso: '2026-12-23T10:05:00.000Z',
  });

  const rows = compareCalibrationProfiles(profA, profB);
  const rightRow = rows.find((r) => r.metric === 'Right Threshold');
  assert.ok(rightRow && rightRow.delta > 0);
  assert.equal(rightRow.delta, Number((rightRow.valueB - rightRow.valueA).toFixed(1)));
});
