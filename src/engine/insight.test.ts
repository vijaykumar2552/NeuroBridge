import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENT_SHORT_LABELS } from '../utils/eogSimulator';
import { analyseRecording, falseRate } from './analysis';
import { DEFAULT_CALIBRATION } from './calibration';
import { calibrationState } from './calibrationState';
import { EogEngine } from './engine';
import { IntendedMovement, MOVEMENTS_KEPT, SHAPES_KEPT, SessionInsight, TREND_SECONDS, readNotes, scoreMeant, scoreSoFar } from './insight';
import { parseRecordingCsv, recordingToCsv } from './recording';
import { SIMULATOR_SOURCE, calibrateOnSimulator } from './scenarios';
import { DEFAULT_SIMULATION_CONFIG } from '../utils/eogSimulator';
import { EMPTY_QUALITY } from './quality';
import { PipelineSample, QualityReport } from './types';

const run = (engine: EogEngine, ms: number) => {
  for (let t = 0; t < ms; t += 50) engine.tick(50);
};
const GOOD: QualityReport = { ...EMPTY_QUALITY, tier: 'good', noise: 3, issues: [] };
const at = (timeMs: number, h = 0, v = 0): PipelineSample => ({ timeMs, rawH: h, rawV: v, h, v, baseH: 0, baseV: 0 });

test('insight: a movement is kept with its decision, its limits and the signal it was judged on', () => {
  const engine = new EogEngine();
  engine.onCommand(() => true);
  run(engine, 1000);
  assert.equal(engine.inject('look_left'), true);
  run(engine, 3000);
  const m = engine.insight.movements[engine.insight.movements.length - 1];
  assert.equal(m.gesture, 'left');
  assert.equal(m.used, true);
  assert.equal(m.reason, 'Sent to the app.');
  assert.equal(m.confidence, engine.getSnapshot().last!.confidence);
  assert.deepEqual(m.limits, { left: -95, right: 95, blink: 185 });
  assert.ok(m.workMs !== null && m.workMs >= 0);
  assert.equal(engine.insight.counts.left.used, 1);
  const { t, h } = m.shape!;
  assert.ok(t[0] >= -400 && t[0] < -390, `starts ${t[0]}`);
  assert.ok(t[t.length - 1] > 1190 && t[t.length - 1] <= 1200, `goes on after the decision, to ${t[t.length - 1]}`);
  // The picture holds the same peak the recognition measured, apart from its drift correction.
  assert.ok(Math.abs(Math.min(...h) - m.metrics.peakH) < 15, `${Math.min(...h)} and ${m.metrics.peakH}`);
  for (let i = 1; i < t.length; i++) assert.ok(Math.abs(t[i] - t[i - 1] - 4) < 1e-6, 'every sample once, in order');
});

test('insight: switched-off eye control is the reason that is kept, and nothing is used', () => {
  const engine = new EogEngine();
  engine.setArmed(false);
  engine.inject('blink');
  run(engine, 3000);
  const [m] = engine.insight.movements;
  assert.equal(m.recognised, true);
  assert.equal(m.used, false);
  assert.equal(m.reason, 'Eye control is switched off.');
  assert.deepEqual(engine.insight.counts.blink, { used: 0, held: 1 });
});

test('insight: looking at it changes no decision', () => {
  // The same signal through an engine whose notes are thrown away all the time.
  const decisions = (spoil: boolean) => {
    const engine = new EogEngine();
    const out: string[] = [];
    for (const type of ['look_left', 'blink', 'double_blink', 'look_up', 'motion_artifact', 'look_right'] as const) {
      engine.inject(type);
      run(engine, 2500);
      if (spoil) engine.insight.clearMovements();
      out.push(...engine.getSnapshot().log.map((e) => `${e.timeMs} ${e.gesture} ${e.confidence} ${e.allowed}`));
    }
    return out;
  };
  assert.deepEqual(decisions(true), decisions(false));
});

test('insight: memory is bounded, and the sums still count everything', () => {
  const insight = new SessionInsight();
  for (let s = 0; s < TREND_SECONDS + 50; s++) for (let k = 0; k < 10; k++) insight.sample(at(s * 1000 + k * 100, k), GOOD);
  assert.equal(insight.trend.length, TREND_SECONDS);
  assert.equal(insight.samples, (TREND_SECONDS + 50) * 10);
  assert.equal(insight.qualitySeconds().good, TREND_SECONDS + 50);
  const event = { id: 1, startMs: 0, endMs: 300, blinkWidthMs: null, decision: { allowed: false as const, reason: 'x' }, result: { gesture: 'left' as const, activatedCommand: true, requiresConfirmation: false, confidence: 0.9, confidenceBreakdown: { thresholdMargin: 1, noiseSeparation: 1, channelPurity: 1 }, reason: '', metrics: { peakH: 0, peakV: 0, baselineH: 0, baselineV: 0, diffRmsNoiseUv: 0, crossTalkRatio: 0, peakCountV: 0, peakGapMs: null }, source: 'SIMULATED' as const } };
  for (let i = 0; i < MOVEMENTS_KEPT + 20; i++) {
    insight.movement(event, { id: i, used: false, reason: '', thresholds: DEFAULT_CALIBRATION.thresholds, quality: GOOD, lateMs: 0, workMs: null, wallTime: 0, recent: [at(0), at(4)], periodMs: 4 });
    // Its picture ends, so nothing waits for more of it.
    insight.sample(at(insight.lastMs + 5000), GOOD);
  }
  assert.equal(insight.movements.length, MOVEMENTS_KEPT);
  assert.equal(insight.movements.filter((m) => m.shape).length, SHAPES_KEPT);
  assert.ok(insight.movements[insight.movements.length - 1].shape);
  assert.equal(insight.counts.left.held, MOVEMENTS_KEPT + 20);
});

test('insight: one second keeps its worst quality, its range, its holes and a flat input', () => {
  const insight = new SessionInsight();
  insight.sample(at(0, 5, 1), EMPTY_QUALITY);
  insight.sample(at(100, 5, 2), { ...GOOD, tier: 'poor', noise: 9 });
  insight.sample(at(400, 5, -7), GOOD, 2);
  insight.sample(at(500, 5, 0), GOOD, 0, true);
  insight.sample(at(1000, 6, 0), GOOD);
  const [p] = insight.trend;
  assert.deepEqual([p.tier, p.noise, p.samples, p.missing, p.pauses], ['poor', 9, 4, 2, 1]);
  assert.deepEqual([p.hLo, p.hHi, p.vLo, p.vHi], [5, 5, -7, 2]);
  assert.deepEqual([p.flatH, p.flatV], [true, false]);
  assert.deepEqual(insight.qualitySeconds(), { good: 1, fair: 0, poor: 1, none: 0 });
  assert.deepEqual([insight.missing, insight.pauses], [2, 1]);
});

const meant = (startMs: number, command: IntendedMovement['command'], length = 400): IntendedMovement => ({ startMs, endMs: startMs + length, type: 'blink', command });

test('score: right, wrong, missed and uncalled-for answers are told apart', () => {
  const intended = [meant(1000, 'left'), meant(3000, 'right'), meant(5000, 'blink'), meant(7000, null)];
  const answer = (startMs: number, command: 'left' | 'right' | 'blink') => ({ startMs, endMs: startMs + 300, command });
  const s = scoreMeant([answer(1100, 'left'), answer(3100, 'left'), answer(7100, 'blink'), answer(9000, 'right')], intended);
  assert.deepEqual([s.intended, s.correct, s.missed, s.falseAnswers], [3, 1, 2, 2]);
  assert.deepEqual(s.of.left, { intended: 1, correct: 1, wrong: 1, missed: 0, precision: 0.5, recall: 1 });
  assert.equal(s.of.right.recall, 0);
  assert.equal(s.of.right.precision, 0);
  // Never asked for and never given: there is nothing to calculate, which is not the same as zero.
  assert.equal(s.of.double_blink.precision, null);
  assert.equal(s.of.double_blink.recall, null);
});

test('score: a movement that cannot be decided yet is not missed, and neither it nor its answer counts', () => {
  const intended = [meant(1000, 'blink')];
  assert.equal(scoreMeant([], intended, 2000).intended, 0);
  assert.equal(scoreMeant([{ startMs: 1100, endMs: 1500, command: 'blink' }], intended, 2000).falseAnswers, 0);
  assert.equal(scoreMeant([], intended, 2500).missed, 1);
});

test('score: nothing was asked for, so there is no score', () => {
  const engine = new EogEngine();
  run(engine, 2000);
  assert.equal(scoreSoFar(engine.insight), null);
});

test('analysis: a stored recording gives the same movements as the live signal, and its markers say what was used', () => {
  const engine = new EogEngine();
  engine.startRecording();
  run(engine, 1500);
  for (const type of ['look_left', 'look_right', 'blink', 'double_blink'] as const) {
    engine.inject(type);
    run(engine, 2600);
  }
  engine.note('chin moved; twice');
  run(engine, 500);
  const live = engine.insight.movements;
  const recording = engine.stopRecording()!;
  const a = analyseRecording(recording, DEFAULT_CALIBRATION);
  assert.equal(a.samples, recording.frames.length);
  assert.equal(a.missing, 0);
  assert.equal(a.interruptions, 0);
  assert.ok(Math.abs(a.timedHz! - 250) < 0.01);
  assert.deepEqual(a.again.movements.map((m) => m.gesture), live.map((m) => m.gesture));
  assert.deepEqual(a.notes.notes.map((n) => n.label), ['chin moved twice']);
  assert.equal(a.meant!.then!.correct, 4);
  assert.equal(a.meant!.then!.falseAnswers, 0);
  assert.equal(a.meant!.again.correct, 4);
  assert.equal(a.again.counts.left.used, 0, 'an analysis gives no commands');
  // The file holds the same, in the form it always had.
  const back = parseRecordingCsv(recordingToCsv(recording));
  assert.ok(back.ok);
  assert.deepEqual(readNotes(back.recording.markers).counts, a.notes.counts);
  assert.equal(readNotes(back.recording.markers).notes.length, 1);
});

test('analysis: holes are counted, and a recording of a device gets no score', () => {
  const frames = Array.from({ length: 2000 }, (_, i) => ({ timeMs: i * 2, rawH: 2048 + (i % 7), rawV: 2048, h: null, v: null })).filter((_, i) => i < 500 || i >= 530);
  const a = analyseRecording({ id: 'r', name: 'r', origin: 'LIVE', unit: 'counts', sampleRateHz: 500, offset: 2048, recordedAt: '', frames, markers: [{ timeMs: 100, label: 'injected: L' }] }, DEFAULT_CALIBRATION);
  assert.equal(a.missing, 30);
  assert.equal(a.interruptions, 1);
  assert.equal(a.meant, null);
  assert.equal(a.filtersAssumed, true);
  assert.ok(a.problems.length > 0, 'simulator values do not fit a device');
  assert.ok(a.again.trend.every((p) => p.flatV));
});

test('analysis: a rate per hour is given only for five minutes and more', () => {
  assert.equal(falseRate(1, 60_000).perHour, null);
  assert.equal(falseRate(2, 600_000).perHour, 12);
});

test('notes: the words of the engine are read back, others are left alone', () => {
  const n = readNotes([
    { timeMs: 0, label: `injected: ${EVENT_SHORT_LABELS.natural_blink}` },
    { timeMs: 10, label: 'held: ?' },
    { timeMs: 20, label: 'command: double blink' },
    { timeMs: 30, label: 'break: 3 samples missing' },
    { timeMs: 40, label: 'something else' },
  ]);
  assert.equal(n.intended[0].command, null);
  assert.equal(n.counts.uncertain.held, 1);
  assert.equal(n.counts.double_blink.used, 1);
  assert.equal(n.notes.length, 0);
});

test('a note needs a signal and words, and a new source starts without old ones', () => {
  const engine = new EogEngine();
  run(engine, 500);
  assert.equal(engine.note('  ; '), null);
  assert.equal(engine.note('tired')!.label, 'tired');
  assert.equal(engine.notes.length, 1);
  engine.disconnect();
  assert.equal(engine.note('tired'), null);
  assert.equal(engine.notes.length, 0);
  assert.equal(engine.insight.movements.length, 0);
});

test('calibration state: every state comes from a real condition', () => {
  const own = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);
  const base = { calibration: own, problems: [] as string[], source: SIMULATOR_SOURCE, quality: { ...GOOD, unrest: 1 }, movements: [], measuring: false };
  assert.equal(calibrationState({ ...base, calibration: DEFAULT_CALIBRATION }).id, 'none');
  assert.equal(calibrationState({ ...base, measuring: true }).id, 'running');
  assert.equal(calibrationState(base).id, 'complete');
  assert.deepEqual(calibrationState({ ...base, problems: ['Units differ.'] }).reasons, ['Units differ.']);
  assert.equal(calibrationState({ ...base, problems: ['Units differ.'] }).id, 'invalid');
  const restless = { ...GOOD, unrest: own.thresholds.noiseStdDevUv * 2.5 };
  assert.match(calibrationState({ ...base, quality: restless }).reasons[0], /2\.5 times as restless/);
  assert.equal(calibrationState({ ...base, quality: restless, source: { ...SIMULATOR_SOURCE, kind: 'RECORDED' } }).id, 'complete');
  const unclear = (n: number) => Array.from({ length: 10 }, (_, i) => ({ gesture: i < n ? 'uncertain' : 'left' })) as unknown as Parameters<typeof calibrationState>[0]['movements'];
  assert.equal(calibrationState({ ...base, movements: unclear(5) }).id, 'complete');
  assert.equal(calibrationState({ ...base, movements: unclear(6) }).id, 'recommended');
});
