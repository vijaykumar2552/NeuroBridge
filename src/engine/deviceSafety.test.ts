/**
 * ARTIFICIAL DATA ONLY. The first six of the seven defects described in
 * docs/reliability/SEVEN_DEFECT_FIX_REPORT.md; the seventh (late data) is tested with the device code in
 * src/device/npgLiteHardware.test.ts. Signal sizes are invented, in converter counts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ChannelRouting, routeSample } from '../device/npgLiteProtocol';
import { CONDITION_PRESETS, DEFAULT_SIMULATION_CONFIG, SignalCondition, createSeededRng } from '../utils/eogSimulator';
import { CalibrationStageCapture, CalibrationStageId, SavedCalibrationProfile, analyzeStageCapture, buildSavedCalibrationProfile } from '../utils/gestureCalibration';
import { resolveActiveCalibration } from './calibration';
import { EogEngine } from './engine';
import { STAGE_EVENT, STAGE_ORDER } from './scenarios';
import { GestureCommand } from './types';

type Eyes = (t: number) => { h?: number; v?: number };
type Moves = Partial<Record<CalibrationStageId, Eyes>>;

const bump = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));
const ramp = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** The eyes jump to one side, stay there, and jump back. */
const look = (side: number, from = 400, to = 850): Eyes => (t) => ({ h: side * 200 * (ramp((t - from) / 50) - ramp((t - to) / 50)) });
const blink = (width = 90, at = 500): Eyes => (t) => ({ v: 330 * bump(t, at, width) });
const pair = (first = 80, second = first): Eyes => (t) => ({ v: 330 * (bump(t, 450, first) + bump(t, 850, second)) });
const MOVES = { look_left: look(-1), look_right: look(1), blink: blink(), repeated: pair() };

const STRAIGHT: ChannelRouting = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };

/** An artificial person at an artificial board. `flipH` and `flipV`: the two electrodes of a pair are exchanged. */
function person({ rest = 0, noise = 3, wander = 0, seed = 7, flipH = false, flipV = false, benchOnly = false, channels = STRAIGHT } = {}) {
  const engine = new EogEngine();
  const push = engine.useLive({ label: 'Artificial board', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels, ...(benchOnly ? { benchOnly } : {}) });
  const commands: GestureCommand[] = [];
  engine.onCommand((c) => void commands.push(c));
  const random = createSeededRng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
  let index = 0;
  let level = rest;
  let drift = [0, 0];
  const wait = (ms: number, eyes: Eyes = () => ({})) => {
    for (let t = 0; t < ms; t += 2, index++) {
      const { h = 0, v = 0 } = eyes(t);
      drift = drift.map((d) => d * 0.9995 + wander * gauss());
      const at = (x: number, i: number) => Math.max(0, Math.min(4095, Math.round(2048 + level + x + drift[i] + noise * gauss())));
      push([routeSample({ index, channels: [at(flipH ? -h : h, 0), at(flipV ? -v : v, 1), 2048] }, channels)]);
    }
  };
  /** The six steps of the Calibration screen. The result is taken into use, as "Save and use" does. */
  const calibrate = async (moves: Moves = MOVES, betweenSteps: () => void = () => {}) => {
    const captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>> = {};
    wait(3000);
    for (const stage of STAGE_ORDER) {
      betweenSteps();
      wait(1500);
      const measuring = engine.captureStage(2000);
      wait(2010, moves[stage]);
      const samples = await measuring;
      assert.ok(samples, `${stage} was measured`);
      captures[stage] = analyzeStageCapture(stage, samples, 'NPG_LITE', 'x', captures.baseline?.meanVerticalUv ?? 0, captures.baseline?.meanHorizontalUv ?? 0);
    }
    const saved = buildSavedCalibrationProfile({ id: 'a', name: 'Artificial', captures, source: 'NPG_LITE', createdAtIso: 'x', conditions: { sampleRateHz: 500, unit: 'counts', filters: engine.filters, channels } });
    use(saved);
    return saved;
  };
  const use = (saved: SavedCalibrationProfile) => {
    engine.setCalibration(resolveActiveCalibration(saved.profile, [saved]));
    engine.setArmed(true);
    wait(3000);
    commands.length = 0;
  };
  /** Makes each movement once and returns what the app was told to do. */
  const does = (...movements: Eyes[]) => {
    commands.length = 0;
    for (const m of movements) {
      wait(1200);
      wait(2800, m);
    }
    return [...commands];
  };
  return { engine, commands, wait, calibrate, use, does, shift: (by: number) => void (level += by), problems: () => engine.getSnapshot().calibrationProblems, note: () => engine.getSnapshot().last?.note };
}

const ALL: Eyes[] = [look(-1), look(1), blink(), pair()];
const ALL_COMMANDS = ['left', 'right', 'blink', 'double_blink'];
const limits = ({ thresholds: t }: SavedCalibrationProfile) => [t.baselineHorizontalUv - t.horizontalLeftThresholdUv, t.horizontalRightThresholdUv - t.baselineHorizontalUv, t.blinkThresholdUv - t.baselineVerticalUv];
const near = (a: number[], b: number[], by: number, why: string) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= by, `${why}: ${a} instead of ${b}`));

test('defect 1: calibration measures from the resting level, wherever it lies', async () => {
  const centred = person();
  const reference = limits(await centred.calibrate());
  assert.deepEqual(centred.does(...ALL), ALL_COMMANDS);
  // The last two are the levels the real board showed with nobody connected.
  for (const rest of [40, -40, 100, -100, 300, -300, 767, -796]) {
    const p = person({ rest });
    near(limits(await p.calibrate()), reference, 1, `resting at ${rest}`);
    assert.deepEqual(p.problems(), [], `resting at ${rest}`);
    assert.deepEqual(p.does(...ALL), ALL_COMMANDS, `resting at ${rest}`);
  }
});

test('defect 1: a resting level that moves between the steps, or a movement at the edge of a step, does no harm', async () => {
  const reference = limits(await person().calibrate());
  const moving = person({ rest: 200 });
  near(limits(await moving.calibrate(MOVES, () => moving.shift(25))), reference, 2, 'moving level');
  assert.deepEqual(moving.does(...ALL), ALL_COMMANDS);

  const early = person({ rest: -300 });
  near(limits(await early.calibrate({ ...MOVES, look_left: look(-1, -500, 450), look_right: look(1, -500, 450) })), reference, 4, 'began before the step');
  assert.deepEqual(early.does(...ALL), ALL_COMMANDS);

  const late = person({ rest: 300 });
  near(limits(await late.calibrate({ ...MOVES, look_left: look(-1, 1300, 5000), look_right: look(1, 1300, 5000) })), reference, 4, 'ended after the step');
  assert.deepEqual(late.does(...ALL), ALL_COMMANDS);
});

test('defect 2: exchanged directions are named, and no movement gets through', async () => {
  const cases = [
    [{ flipH: true }, ['Left and right are exchanged.']],
    [{ flipV: true }, ['Blinks move the signal down instead of up.']],
    [{ flipH: true, flipV: true, rest: 767 }, ['Left and right are exchanged.', 'Blinks move the signal down instead of up.']],
  ] as const;
  for (const [wrong, expected] of cases) {
    const p = person(wrong);
    await p.calibrate();
    assert.deepEqual(p.does(...ALL), [], JSON.stringify(wrong));
    assert.deepEqual(p.problems(), expected);
    assert.ok(p.engine.getSnapshot().log.some((l) => l.note === `${expected[0]} Please calibrate again.`), 'the reason is shown');
  }
  // With “Reverse direction” switched as the message says, the same electrodes work.
  const right = person({ flipH: true, flipV: true, rest: 767, channels: { ...STRAIGHT, invertHorizontal: true, invertVertical: true } });
  await right.calibrate();
  assert.deepEqual(right.problems(), []);
  assert.deepEqual(right.does(...ALL), ALL_COMMANDS);

  const same = person();
  await same.calibrate({ ...MOVES, look_right: look(-1), blink: (t) => ({ v: -330 * bump(t, 500, 90) }) });
  assert.deepEqual(same.problems(), ['“Look left” and “Look right” moved the signal the same way.', '“Blink” and “Double blink” moved the signal in opposite ways.']);
});

test('defect 3: a device on a USB cable can be neither calibrated nor used to control the app', async () => {
  const bluetooth = person();
  const saved = await bluetooth.calibrate();
  assert.deepEqual(bluetooth.does(...ALL), ALL_COMMANDS);

  const usb = person({ benchOnly: true });
  usb.wait(1000);
  const measuring = usb.engine.captureStage(200);
  usb.wait(400);
  assert.equal(await measuring, null, 'nothing is measured');
  // Even with a calibration that fits in every other way.
  usb.use(saved);
  assert.equal(usb.engine.getSnapshot().armed, false, 'eye control cannot be switched on');
  assert.deepEqual(usb.does(...ALL), []);
  assert.match(usb.note()!, /By USB, eye control stays off/);
  assert.ok(usb.engine.startRecording(), 'watching and recording stay possible');
  usb.wait(100);
  assert.equal(usb.engine.stopRecording()?.frames.length, 50);
});

test('defect 4: a measurement without movements is refused, and no noise becomes a command', async () => {
  for (const [noise, wander, rest] of [[3, 0, 0], [15, 0, 0], [3, 2, 0], [3, 5, 767], [3, 10, -796]]) {
    for (const seed of [1, 2]) {
      const p = person({ noise, wander, rest, seed });
      await p.calibrate({});
      assert.ok(p.problems().length > 0, `noise ${noise}, wandering ${wander}, seed ${seed}`);
      p.wait(30_000);
      assert.deepEqual(p.commands, []);
    }
  }
});

test('defect 4: one missing movement is enough to refuse, and is named', async () => {
  const none: Eyes = () => ({});
  for (const [stage, name] of [['look_left', 'Look left'], ['look_right', 'Look right'], ['blink', 'Blink'], ['repeated', 'Double blink']] as const) {
    const p = person({ rest: 300 });
    await p.calibrate({ ...MOVES, [stage]: none });
    assert.deepEqual(p.problems(), [`No clear movement was measured in “${name}”.`]);
    assert.deepEqual(p.does(...ALL), []);
  }
  const two = person();
  await two.calibrate({ ...MOVES, look_left: none, blink: none });
  assert.deepEqual(two.problems(), ['No clear movement was measured in “Look left” and “Blink”.']);
  const single = person();
  await single.calibrate({ ...MOVES, repeated: blink() });
  assert.deepEqual(single.problems(), ['Two complete blinks were not measured in “Double blink”.']);
  const cut = person();
  await cut.calibrate({ ...MOVES, blink: blink(90, 2010) });
  assert.deepEqual(cut.problems(), ['No complete blink was measured in “Blink”.']);
});

test('defect 4: “Too noisy” cannot be used, on the simulator neither', async () => {
  // Every movement can be told from the noise, but only just.
  const noisy = person({ noise: 60 });
  const smaller = (eyes: Eyes): Eyes => (t) => ({ h: (eyes(t).h ?? 0) * 0.35 });
  const saved = await noisy.calibrate({ ...MOVES, look_left: smaller(look(-1)), look_right: smaller(look(1)) });
  assert.equal(saved.qualityReport.overallTier, 'Noisy');
  assert.deepEqual(noisy.problems(), ['The signal was too noisy while measuring.']);
  assert.deepEqual(noisy.does(...ALL), []);

  const onSimulator = async (condition: SignalCondition) => {
    const engine = new EogEngine();
    engine.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, ...CONDITION_PRESETS[condition] });
    const tick = (ms: number) => { for (let t = 0; t < ms; t += 20) engine.tick(20); };
    const captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>> = {};
    for (const stage of STAGE_ORDER) {
      const measuring = engine.captureStage(2000, STAGE_EVENT[stage]);
      tick(2500);
      captures[stage] = analyzeStageCapture(stage, (await measuring)!, 'SIMULATED', 'x', captures.baseline?.meanVerticalUv ?? 0, captures.baseline?.meanHorizontalUv ?? 0);
    }
    const profile = buildSavedCalibrationProfile({ id: 'a', name: 'S', captures, source: 'SIMULATED', createdAtIso: 'x', conditions: { sampleRateHz: 250, unit: 'uV', filters: engine.filters } });
    engine.setCalibration(resolveActiveCalibration(profile.profile, [profile]));
    return { profile, problems: engine.getSnapshot().calibrationProblems };
  };
  assert.deepEqual((await onSimulator('stable')).problems, []);
  for (const condition of ['artifact', 'drift'] as const) {
    const { profile, problems } = await onSimulator(condition);
    assert.equal(profile.qualityReport.overallTier, 'Noisy');
    assert.ok(problems.length > 0, condition);
  }
});

test('defect 4: older profiles without this information: the simulator’s still work, a device’s must be measured again', async () => {
  const p = person();
  const saved = await p.calibrate();
  const captures = Object.fromEntries(Object.entries(saved.captures).map(([k, { restHorizontalUv, restVerticalUv, ...old }]) => [k, old]));
  const old = { ...saved, captures } as SavedCalibrationProfile;
  p.use(old);
  assert.deepEqual(p.problems(), ['This calibration does not say how its movements were measured.']);
  assert.deepEqual(p.does(...ALL), []);
  const simulated = { ...old, source: 'SIMULATED' } as const;
  assert.deepEqual(resolveActiveCalibration(simulated.profile, [simulated]).problems, []);
  const tooNoisy = { ...simulated, qualityReport: { ...simulated.qualityReport, overallTier: 'Noisy' } } as SavedCalibrationProfile;
  assert.deepEqual(resolveActiveCalibration(tooNoisy.profile, [tooNoisy]).problems, ['The signal was too noisy while measuring.']);
  // Damaged in storage: no report, no numbers.
  const damaged = { ...saved, qualityReport: undefined } as unknown as SavedCalibrationProfile;
  assert.equal(resolveActiveCalibration(damaged.profile, [damaged]).problems?.length, 1);
});

test('defect 5: a device that falls silent no longer shows a good signal, and goes on by itself', async () => {
  const p = person();
  await p.calibrate();
  const { engine } = p;
  const state = () => { const { quality, silent } = engine.getSnapshot(); return [quality.tier, silent, quality.issues[0]]; };
  const tick = (ms: number) => { for (let t = 0; t < ms; t += 20) engine.tick(20); };
  tick(1400);
  assert.equal(engine.getSnapshot().quality.tier, 'good', 'a short pause is ordinary');
  tick(300);
  assert.equal(engine.getSnapshot().quality.tier, 'none');
  assert.deepEqual(state(), ['none', true, 'No data arrives from the device.']);
  assert.equal(engine.getSnapshot().armed, true);
  p.wait(3000);
  tick(200);
  assert.deepEqual(state(), ['good', false, undefined]);
  assert.deepEqual(p.does(...ALL), ALL_COMMANDS);
  // Only a connected device can fall silent. A paused simulator is paused.
  engine.useSimulator();
  engine.setRunning(false);
  tick(5000);
  assert.equal(engine.getSnapshot().silent, false);
});

test('defect 6: a double blink needs two blinks of the length measured in calibration', async () => {
  const p = person();
  const { thresholds, captures } = await p.calibrate();
  for (const [first, second] of [[45, 45], [45, 80], [80, 45], [55, 55]]) {
    assert.deepEqual(p.does(pair(first, second)), [], `${first} and ${second}`);
    assert.match(p.note()!, /one of the two blinks was shorter \(\d+ ms\) than in your intentional double blink/);
  }
  for (const [first, second] of [[80, 80], [70, 90], [100, 100]]) assert.deepEqual(p.does(pair(first, second)), ['double_blink'], `${first} and ${second}`);
  assert.deepEqual(p.does(blink()), ['blink']);
  const measured = Math.min(captures.repeated!.peakWidthMs!, captures.repeated!.secondPeakWidthMs!);
  assert.equal(thresholds.minDoubleBlinkWidthMs, Math.round(measured * 0.75));
});
