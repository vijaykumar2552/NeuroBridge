import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SIMULATION_CONFIG, CONDITION_PRESETS } from '../utils/eogSimulator';
import { estimateExperimentalThresholds, analyzeStageCapture, CalibrationStageCapture, CalibrationStageId } from '../utils/gestureCalibration';
import { ActiveCalibration, calibrationProblems, DEFAULT_CALIBRATION, resolveActiveCalibration } from './calibration';
import { EogEngine } from './engine';
import { ChannelFilter, noiseFromSecondDifference, toneAmplitude } from './filters';
import { SignalPipeline } from './pipeline';
import { SignalRecording, csvText, parseRecordingCsv, recordingToCsv, recordingToJson } from './recording';
import { RingBuffer } from './ringBuffer';
import { SIMULATOR_SOURCE, STAGE_EVENT, STAGE_ORDER, buildScenario, calibrateOnSimulator, mergeScores, runScenario } from './scenarios';
import { DEFAULT_FILTER_SETTINGS, GestureCommand, RawFrame } from './types';
import { SampleValidator } from './validation';
import { ChannelRouting, routeSample } from '../device/npgLiteProtocol';
import { SavedCalibrationProfile } from '../utils/gestureCalibration';

const tone = (freq: number, amp: number, fs: number, n: number) =>
  Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / fs));

/** Runs the engine for `ms` of simulated time in realistic 20 ms steps. */
const run = (engine: EogEngine, ms: number) => {
  for (let t = 0; t < ms; t += 20) engine.tick(20);
};

test('filters remove mains hum, keep eye-movement frequencies, and never start with a jump', () => {
  for (const fs of [250, 500]) {
    for (const hz of [50, 60] as const) {
      const f = new ChannelFilter(fs, { ...DEFAULT_FILTER_SETTINGS, notchHz: hz });
      const out = tone(hz, 30, fs, fs * 4).map((x) => f.process(x));
      assert.ok(toneAmplitude(out.slice(-fs), hz, fs) < 0.3, `${hz} Hz at ${fs} samples/s`);
      const g = new ChannelFilter(fs, { ...DEFAULT_FILTER_SETTINGS, notchHz: hz });
      const slow = tone(3, 100, fs, fs * 4).map((x) => g.process(x));
      const amplitude = toneAmplitude(slow.slice(-fs), 3, fs);
      assert.ok(amplitude > 95 && amplitude < 105, `3 Hz passes, got ${amplitude}`);
    }
    const dc = new ChannelFilter(fs, DEFAULT_FILTER_SETTINGS);
    for (let i = 0; i < 100; i++) assert.ok(Math.abs(dc.process(1500) - 1500) < 1e-6);
  }
});

test('a notch above the usable range is skipped instead of producing a broken filter', () => {
  const f = new ChannelFilter(100, DEFAULT_FILTER_SETTINGS);
  assert.ok(tone(5, 10, 100, 500).map((x) => f.process(x)).every(Number.isFinite));
});

test('noise estimate matches white noise and ignores slow eye movement', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const uniform = Array.from({ length: 5000 }, () => rand() * 10); // sigma = 10 / sqrt(3)
  assert.ok(Math.abs(noiseFromSecondDifference(uniform) - 5.77) < 0.4);
  assert.ok(noiseFromSecondDifference(tone(1, 200, 250, 1000)) < 0.2);
});

test('validator rejects bad samples and reports gaps', () => {
  const v = new SampleValidator(250);
  assert.deepEqual(v.check({ timeMs: 0, h: 1, v: 1 }), { ok: true, gap: false });
  assert.equal(v.check({ timeMs: 4, h: NaN, v: 1 }).ok, false);
  assert.equal(v.check({ timeMs: 0, h: 1, v: 1 }).ok, false);
  assert.deepEqual(v.check({ timeMs: 104, h: 1, v: 1 }), { ok: true, gap: true });
  assert.deepEqual(v.counters, { accepted: 2, rejectedNonFinite: 1, rejectedOutOfOrder: 1, missing: 25, gaps: 1 });
});

test('ring buffer keeps the newest items in order', () => {
  const b = new RingBuffer<number>(3);
  [1, 2, 3, 4, 5].forEach((n) => b.push(n));
  assert.deepEqual(b.tail(10), [3, 4, 5]);
  assert.deepEqual(b.tail(2), [4, 5]);
  assert.equal(b.last(), 5);
});

test('raw samples are stored exactly as received', () => {
  const p = new SignalPipeline({ source: { ...SIMULATOR_SOURCE, offset: 2048 } });
  const input: RawFrame[] = Array.from({ length: 300 }, (_, i) => ({ timeMs: i * 4, h: 2048 + (i % 7) * 13, v: 2000 - (i % 5) * 9 }));
  input.forEach((f) => p.push(f));
  assert.deepEqual(p.recent(5000).map((s) => ({ timeMs: s.timeMs, h: s.rawH, v: s.rawV })), input);
});

test('quality is measured from the signal: flat, clipped and missing data are all reported', () => {
  const rails = { min: 0, max: 4095 };
  const feed = (make: (i: number) => RawFrame | null) => {
    const p = new SignalPipeline({ source: { ...SIMULATOR_SOURCE, rails, offset: 2048 } });
    for (let i = 0; i < 1000; i++) {
      const f = make(i);
      if (f) p.push(f);
    }
    return p.quality;
  };
  const wobble = (i: number) => Math.sin(i / 9) * 4;
  const good = feed((i) => ({ timeMs: i * 4, h: 2048 + wobble(i), v: 2048 + wobble(i + 3) }));
  assert.equal(good.tier, 'good');
  assert.equal(good.saturation, 0);
  const flat = feed((i) => ({ timeMs: i * 4, h: 2048, v: 2048 + wobble(i) }));
  assert.equal(flat.tier, 'poor');
  assert.equal(flat.flatline, true);
  const clipped = feed((i) => ({ timeMs: i * 4, h: i % 10 === 0 ? 4095 : 2048 + wobble(i), v: 2048 + wobble(i) }));
  assert.equal(clipped.tier, 'poor');
  assert.ok(clipped.saturation! > 0.05);
  const lossy = feed((i) => (i % 8 === 0 ? null : { timeMs: i * 4, h: 2048 + wobble(i), v: 2048 + wobble(i + 3) }));
  assert.ok(lossy.lossRatio > 0.08);
  assert.equal(lossy.tier, 'poor');
});

test('the three simulator conditions get clearly different quality reports', () => {
  const tier = (c: 'stable' | 'drift' | 'artifact') => {
    const e = new EogEngine();
    e.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, ...CONDITION_PRESETS[c] });
    run(e, 9000);
    return e.getSnapshot().quality;
  };
  assert.equal(tier('stable').tier, 'good');
  assert.notEqual(tier('drift').tier, 'good');
  const artifact = tier('artifact');
  assert.notEqual(artifact.tier, 'good');
  assert.ok(artifact.noise > tier('stable').noise * 2);
});

test('simulated gestures reach the app only by being recognised in the signal', () => {
  const e = new EogEngine();
  const got: GestureCommand[] = [];
  e.onCommand((c) => void got.push(c));
  for (const [type, expected] of [
    ['look_left', 'left'],
    ['look_right', 'right'],
    ['blink', 'blink'],
    ['double_blink', 'double_blink'],
  ] as const) {
    got.length = 0;
    assert.equal(e.inject(type), true);
    assert.deepEqual(got, [], 'injecting alone must not trigger a command');
    run(e, 2500);
    assert.deepEqual(got, [expected]);
  }
});

test('vertical looks, artifacts and left-right sweeps do not become commands', () => {
  const e = new EogEngine();
  const cal = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);
  e.setCalibration(cal);
  const got: GestureCommand[] = [];
  e.onCommand((c) => void got.push(c));
  for (const type of ['look_up', 'look_down', 'repeated_gesture', 'artifact_burst'] as const) {
    e.inject(type);
    run(e, 4000);
  }
  assert.deepEqual(got, []);
  assert.ok(e.getSnapshot().heldCount >= 2);
});

test('switching eye control off stops commands but not recognition', () => {
  const e = new EogEngine();
  let count = 0;
  e.onCommand(() => void count++);
  e.setArmed(false);
  e.inject('blink');
  run(e, 2000);
  assert.equal(count, 0);
  const { last } = e.getSnapshot();
  assert.equal(last?.gesture, 'blink');
  assert.match(last!.note, /switched off/);
});

test('command handlers stack: the newest answers first and may pass a command on', () => {
  const e = new EogEngine();
  const seen: string[] = [];
  e.onCommand((c) => void seen.push(`base:${c}`));
  const off = e.onCommand((c) => {
    seen.push(`top:${c}`);
    return c !== 'left';
  });
  e.inject('blink');
  run(e, 2000);
  e.inject('look_left');
  run(e, 2000);
  off();
  e.inject('blink');
  run(e, 2000);
  assert.deepEqual(seen, ['top:blink', 'top:left', 'base:left', 'base:blink']);
});

test('recordings replay with the same recognition but can never control the app', () => {
  const e = new EogEngine();
  assert.equal(e.startRecording(), true);
  run(e, 1000);
  e.inject('look_left');
  run(e, 2000);
  e.inject('blink');
  run(e, 2500);
  const rec = e.stopRecording()!;
  assert.equal(rec.origin, 'SIMULATED');
  assert.ok(rec.frames.length > 1300);

  const parsed = parseRecordingCsv(recordingToCsv(rec));
  assert.ok(parsed.ok);
  assert.equal(parsed.recording.frames.length, rec.frames.length);
  assert.equal(parsed.recording.frames[500].rawH, rec.frames[500].rawH);
  assert.equal(parsed.recording.origin, 'SIMULATED');

  let count = 0;
  e.onCommand(() => void count++);
  e.useRecording(parsed.recording);
  e.setArmed(true);
  assert.equal(e.getSnapshot().source.kind, 'RECORDED');
  assert.equal(e.getSnapshot().armed, false);
  assert.equal(e.inject('blink'), false, 'recordings cannot be altered');
  run(e, 6500);
  assert.equal(e.getSnapshot().replay?.finished, true);
  assert.deepEqual(e.getSnapshot().log.map((l) => l.gesture), ['blink', 'left']);
  assert.equal(count, 0);
});

test('a live source needs its own calibration and explicit arming', () => {
  const e = new EogEngine();
  e.setCalibration(calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG));
  const channels = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
  const push = e.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels });
  let count = 0;
  e.onCommand(() => void count++);
  assert.equal(e.getSnapshot().source.kind, 'LIVE');
  assert.equal(e.getSnapshot().armed, false);
  assert.equal(e.inject('blink'), false, 'synthetic pulses must never enter a live signal');
  assert.ok(e.getSnapshot().calibrationProblems.length > 0);

  let n = 0;
  const blink = (at: number) => 300 * Math.exp(-(((n - at) / 40) ** 2));
  const feed = (samples: number, at: number) => {
    const end = n + samples;
    const frames: RawFrame[] = [];
    for (; n < end; n++) frames.push({ timeMs: n * 2, h: 2048 + Math.sin(n / 11) * 3, v: 2048 + Math.cos(n / 13) * 3 + blink(at) });
    push(frames);
  };
  feed(500, -9999);
  e.setArmed(true);
  feed(1500, n + 400);
  assert.equal(e.getSnapshot().log[0].gesture, 'blink');
  assert.match(e.getSnapshot().log[0].note, /Calibrate with the connected device/);
  assert.equal(count, 0);

  const sim = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);
  e.setCalibration({ ...sim, origin: 'LIVE' });
  feed(500, -9999);
  feed(1500, n + 400);
  assert.equal(count, 0, 'measured in another unit and at another rate');

  e.setCalibration({ ...sim, origin: 'LIVE', conditions: { sampleRateHz: 500, unit: 'counts', filters: e.filters, channels } });
  feed(500, -9999);
  feed(1500, n + 400);
  assert.equal(count, 1);

  e.useSimulator();
  feed(500, n + 200);
  assert.equal(e.getSnapshot().source.kind, 'SIMULATED');
  assert.ok(e.recent(1000).every((s) => Math.abs(s.rawV) < 200), 'late device data is ignored');
});

test('a data gap resets recognition instead of joining two unrelated pieces', () => {
  const p = new SignalPipeline({ source: SIMULATOR_SOURCE });
  const events: string[] = [];
  let t = 0;
  const feed = (ms: number, v: number) => {
    for (const end = t + ms; t < end; t += 4) {
      const e = p.push({ timeMs: t, h: Math.sin(t / 50), v: v + Math.sin(t / 40) });
      if (e) events.push(e.result.gesture);
    }
  };
  feed(1500, 0);
  feed(60, 250);
  t += 400; // connection drops in the middle of a deflection
  feed(1500, 0);
  assert.deepEqual(events, []);
  assert.equal(p.validator.counters.gaps, 1);
});

test('a refused movement names the unit the source really has', () => {
  const reasons = (unit: 'uV' | 'counts' | 'unknown') => {
    const p = new SignalPipeline({ source: { ...SIMULATOR_SOURCE, unit } });
    const found: string[] = [];
    for (let i = 0; i < 1500; i++) {
      // A wide movement with a strong 15 Hz tremor on it, which the filters let through.
      const inside = i > 700 && i < 850;
      const e = p.push({ timeMs: i * 4, h: inside ? 400 + 250 * Math.sin((2 * Math.PI * 15 * i) / 250) : 0, v: 0 });
      if (e) found.push(e.result.reason);
    }
    return found.filter((r) => r.includes('high-frequency noise'));
  };
  const [volts, counts, unknown] = [reasons('uV'), reasons('counts'), reasons('unknown')];
  assert.ok(volts.length > 0 && volts.every((r) => r.includes('µV')));
  assert.ok(counts.length > 0 && counts.every((r) => r.includes('counts') && !/[µμ]V/.test(r)));
  assert.ok(unknown.length > 0 && unknown.every((r) => r.includes('unit not known') && !/[µμ]V|counts/.test(r)));
});

test('calibration through the engine measures the signal and refuses other sources', async () => {
  const e = new EogEngine();
  const captures: Partial<Record<CalibrationStageId, CalibrationStageCapture>> = {};
  let commands = 0;
  e.onCommand(() => void commands++);
  for (const stage of STAGE_ORDER) {
    const pending = e.captureStage(2000, STAGE_EVENT[stage]);
    run(e, 2600);
    const samples = await pending;
    assert.ok(samples && samples.length >= 500);
    captures[stage] = analyzeStageCapture(stage, samples, 'SIMULATED', '', captures.baseline?.meanVerticalUv ?? 0);
  }
  const { thresholds, qualityReport } = estimateExperimentalThresholds(captures);
  assert.equal(qualityReport.overallTier, 'Adequate');
  assert.ok(thresholds.horizontalLeftThresholdUv < -60 && thresholds.blinkThresholdUv > 110);
  assert.ok(thresholds.minBlinkWidthMs! > 40);
  assert.equal(commands, 0, 'gestures made while calibrating are not commands');

  const cancelled = e.captureStage(2000);
  e.disconnect();
  assert.equal(await cancelled, null);
  assert.equal(await e.captureStage(2000), null);
});

test('calibration compatibility names every mismatch', () => {
  const cal = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);
  assert.deepEqual(calibrationProblems(cal, SIMULATOR_SOURCE, DEFAULT_FILTER_SETTINGS), []);
  assert.deepEqual(calibrationProblems(DEFAULT_CALIBRATION, SIMULATOR_SOURCE, DEFAULT_FILTER_SETTINGS), []);
  const live = { ...SIMULATOR_SOURCE, kind: 'LIVE' as const, unit: 'counts' as const, sampleRateHz: 500 };
  assert.equal(calibrationProblems(cal, live, { ...DEFAULT_FILTER_SETTINGS, notchHz: 60 }).length, 4);
});

test('imported CSV files are checked before they are used', () => {
  const rows = (n: number, step: number) => Array.from({ length: n }, (_, i) => `${i * step},${i},${-i}`).join('\n');
  const plain = parseRecordingCsv(`time_s,ch1,ch2\n${rows(100, 0.004)}`, 'plain.csv');
  assert.ok(plain.ok);
  assert.equal(plain.recording.sampleRateHz, 250);
  assert.equal(plain.recording.origin, 'UNKNOWN');
  assert.ok(plain.warnings.some((w) => /where the samples came from/.test(w)));
  const lie = parseRecordingCsv(`# origin=LIVE\n# sample_rate_hz=1000\ntime_ms,raw_h,raw_v\n${rows(100, 4)}`);
  assert.ok(lie.ok && lie.recording.sampleRateHz === 250);
  const messy = parseRecordingCsv(`time_ms,raw_h,raw_v\n${rows(100, 4)}\nx,y,z\n12,1,1`);
  assert.ok(messy.ok && messy.warnings.some((w) => w.startsWith('2 unusable rows')));
  for (const bad of ['', '# only=comment', 'a,b\n1,2', `time_ms,raw_h,raw_v\n${rows(5, 4)}`, `time_ms,raw_h,raw_v\n${rows(100, 100)}`]) {
    assert.equal(parseRecordingCsv(bad).ok, false);
  }
  const evil = recordingToCsv({ ...plain.recording, markers: [{ timeMs: 0, label: '=HYPERLINK("x")' }] });
  assert.match(evil, /"'=HYPERLINK\(""x""\)"/);
});

test('benchmark guard: held-out synthetic scenarios stay within agreed limits', () => {
  const cal = calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG);
  const score = (condition: 'stable' | 'drift', distractors: Parameters<typeof buildScenario>[0]['distractors'] = []) =>
    mergeScores([9001, 9002].map((seed) => runScenario(buildScenario({ name: '', seed, condition, distractors, gestures: 20 }), cal)));
  const stable = score('stable');
  assert.ok(stable.correct / stable.expected >= 0.97, `stable ${stable.correct}/${stable.expected}`);
  assert.equal(stable.wrong + stable.falseCommands, 0);
  const natural = score('stable', ['natural_blink']);
  assert.ok(natural.falseCommands <= 4, `natural blinks caused ${natural.falseCommands} commands`);
  const drift = score('drift');
  assert.ok(drift.correct / drift.expected >= 0.6, `drift ${drift.correct}/${drift.expected}`);
});

test('command handlers learn how long ago the eyes moved', () => {
  const engine = new EogEngine();
  const ages: number[] = [];
  let during = false;
  engine.onCommand((_, info) => {
    ages.push(info.ageMs);
    during = engine.dispatching;
  });
  engine.inject('blink');
  for (let i = 0; i < 150; i++) engine.tick(20);
  assert.equal(ages.length, 1);
  // One blink is only certain once a second one can be ruled out.
  assert.ok(ages[0] > 500 && ages[0] < 1200, String(ages[0]));
  assert.equal(during, true);
  assert.equal(engine.dispatching, false);
});

test('text in exported recordings cannot run as a spreadsheet formula', () => {
  assert.equal(csvText('=1+1'), "'=1+1");
  assert.equal(csvText('a,"b"'), '"a,""b"""');
});

test('a fallback handler is asked last, even when it registers after the others', () => {
  const engine = new EogEngine();
  const order: string[] = [];
  engine.onCommand(() => (order.push('screen'), false));
  engine.onCommand(() => void order.push('app'), { fallback: true });
  engine.inject('look_right');
  for (let i = 0; i < 120; i++) engine.tick(20);
  assert.deepEqual(order, ['screen', 'app']);
});

test('a running recording is kept when its source ends, for example when the cable is pulled', () => {
  const engine = new EogEngine();
  const kept: SignalRecording[] = [];
  engine.onRecordingCut = (r) => void kept.push(r);
  const push = engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 } });
  engine.disconnect();
  assert.equal(kept.length, 0, 'nothing was being recorded');
  const live = engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 } });
  assert.notEqual(push, live);
  engine.startRecording();
  live(Array.from({ length: 1000 }, (_, i) => ({ timeMs: i * 2, h: 2048 + (i % 7), v: 2048 })));
  engine.disconnect();
  assert.equal(kept.length, 1);
  assert.deepEqual([kept[0].origin, kept[0].unit, kept[0].frames.length], ['LIVE', 'counts', 1000]);
  assert.equal(engine.getSnapshot().recording, null);
  engine.useSimulator();
  assert.equal(kept.length, 1, 'kept once only');
});

// --- A calibration is only valid under the conditions it was made with ------------------------

const STRAIGHT: ChannelRouting = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
const REVERSED: ChannelRouting = { ...STRAIGHT, invertHorizontal: true };

const deviceCalibration = (channels: ChannelRouting | undefined, changed: Partial<NonNullable<ActiveCalibration['conditions']>> = {}): ActiveCalibration => ({
  name: 'Device',
  origin: 'LIVE',
  thresholds: DEFAULT_CALIBRATION.thresholds,
  conditions: { sampleRateHz: 500, unit: 'counts', filters: DEFAULT_FILTER_SETTINGS, ...(channels ? { channels } : {}), ...changed },
});

/**
 * An artificial person at an artificial board. `wired` is the choice of channels that is right for
 * the way the electrodes sit; `used` is the choice made in the app.
 */
function person(wired: ChannelRouting, used: ChannelRouting, calibration: ActiveCalibration) {
  const engine = new EogEngine();
  engine.setCalibration(calibration);
  const push = engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels: used });
  engine.setArmed(true);
  const commands: GestureCommand[] = [];
  engine.onCommand((c) => void commands.push(c));
  let index = 0;
  let routing = used;
  const wait = (ms: number, eyes: (t: number) => { h: number; v: number } = () => ({ h: 0, v: 0 })) => {
    for (let t = 0; t < ms; t += 2, index++) {
      const { h, v } = eyes(t);
      const channels = [2048, 2048, 2048];
      channels[wired.horizontal] = Math.round(2048 + (wired.invertHorizontal ? -h : h) + 3 * Math.sin(index / 11));
      channels[wired.vertical] = Math.round(2048 + (wired.invertVertical ? -v : v) + 3 * Math.cos(index / 13));
      push([routeSample({ index, channels }, routing)]);
    }
  };
  const bump = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));
  wait(1500);
  return {
    engine,
    commands,
    wait,
    choose(next: ChannelRouting) {
      routing = next;
      engine.setChannels(next);
      wait(1500);
    },
    right: () => wait(2000, (t) => ({ h: 220 * bump(t, 400, 130), v: 0 })),
    left: () => wait(2000, (t) => ({ h: -220 * bump(t, 400, 130), v: 0 })),
    blink: () => wait(2000, (t) => ({ h: 0, v: 320 * bump(t, 400, 80) })),
    doubleBlink: () => wait(2500, (t) => ({ h: 0, v: 320 * (bump(t, 400, 70) + bump(t, 750, 70)) })),
  };
}
const ALL = ['right', 'left', 'blink', 'double_blink'];
const doAll = (p: ReturnType<typeof person>) => {
  p.right();
  p.left();
  p.blink();
  p.doubleBlink();
};

test('calibration: normal and reversed directions both work when calibrated that way', () => {
  for (const channels of [STRAIGHT, REVERSED, { ...STRAIGHT, invertVertical: true }, { ...REVERSED, horizontal: 2, vertical: 0 }]) {
    const p = person(channels, channels, deviceCalibration(channels));
    doAll(p);
    assert.deepEqual(p.commands, ALL, JSON.stringify(channels));
    assert.deepEqual(p.engine.getSnapshot().calibrationProblems, []);
  }
});

test('calibration: no other choice of channels or directions lets any command through', () => {
  const choices: ChannelRouting[] = [];
  for (const [horizontal, vertical] of [[0, 1], [1, 0], [0, 2]])
    for (const invertHorizontal of [false, true])
      for (const invertVertical of [false, true]) choices.push({ horizontal, vertical, invertHorizontal, invertVertical });
  let recognised = 0;
  // Four ways of calibrating, each used with all eleven other choices.
  for (const made of [choices[0], choices[2], choices[5], choices[11]]) {
    for (const used of choices) {
      if (made === used) continue;
      const p = person(made, used, deviceCalibration(made));
      doAll(p);
      assert.deepEqual(p.commands, [], `made with ${JSON.stringify(made)}, used with ${JSON.stringify(used)}`);
      const { log } = p.engine.getSnapshot();
      const named = log.filter((l) => /channels or their direction have changed.*calibrate again/i.test(l.note));
      recognised += named.length;
      assert.ok(log.every((l) => !l.allowed));
    }
  }
  assert.ok(recognised > 40, 'the movements were seen, and refused for this reason');
});

test('calibration: reversing a direction while connected blocks at once; only calibrating again helps', () => {
  const p = person(STRAIGHT, STRAIGHT, deviceCalibration(STRAIGHT));
  p.right();
  assert.deepEqual(p.commands, ['right']);
  p.choose(REVERSED);
  assert.deepEqual(p.engine.getSnapshot().calibrationProblems, ['The channels or their direction have changed since calibration.']);
  p.right();
  p.left();
  assert.deepEqual(p.commands, ['right'], 'before the fix, looking right sent “left” here');
  const { last, source, armed } = p.engine.getSnapshot();
  assert.equal(last?.gesture, 'right');
  assert.equal(last?.note, 'The channels or their direction have changed since calibration. Please calibrate again.');
  assert.deepEqual([source.kind, armed], ['LIVE', true], 'the connection goes on');

  // A new calibration under the new conditions. The board is still wired straight, so “right” arrives as left.
  p.engine.setCalibration(deviceCalibration(REVERSED));
  p.wait(1500);
  p.blink();
  assert.deepEqual(p.commands, ['right', 'blink']);
});

test('calibration: a change of filter, rate or unit blocks a device calibration', () => {
  const cases: Array<[RegExp, ActiveCalibration]> = [
    [/Filter settings have changed/, deviceCalibration(STRAIGHT, { filters: { ...DEFAULT_FILTER_SETTINGS, notchEnabled: false } })],
    [/Filter settings have changed/, deviceCalibration(STRAIGHT, { filters: { ...DEFAULT_FILTER_SETTINGS, notchHz: 60 } })],
    [/Filter settings have changed/, deviceCalibration(STRAIGHT, { filters: { ...DEFAULT_FILTER_SETTINGS, lowPassHz: 35 } })],
    [/Sample rates differ/, deviceCalibration(STRAIGHT, { sampleRateHz: 250 })],
    [/Units differ/, deviceCalibration(STRAIGHT, { unit: 'uV' })],
  ];
  for (const [why, calibration] of cases) {
    const p = person(STRAIGHT, STRAIGHT, calibration);
    doAll(p);
    assert.deepEqual(p.commands, [], String(why));
    assert.match(p.engine.getSnapshot().last!.note, why);
  }
  // The same while connected: the hum filter is switched off after calibrating.
  const p = person(STRAIGHT, STRAIGHT, deviceCalibration(STRAIGHT));
  p.engine.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, notchFilterEnabled: false });
  p.wait(1500);
  doAll(p);
  assert.deepEqual(p.commands, []);
});

test('calibration: a device profile from before channels were recorded, or a damaged one, is refused and explained', () => {
  const damaged = { sampleRateHz: undefined, unit: 'counts', filters: undefined, channels: [] } as unknown as ActiveCalibration['conditions'];
  for (const calibration of [deviceCalibration(undefined), { ...deviceCalibration(STRAIGHT), conditions: null }, { ...deviceCalibration(STRAIGHT), conditions: damaged }]) {
    const p = person(STRAIGHT, STRAIGHT, calibration);
    doAll(p);
    assert.deepEqual(p.commands, []);
    assert.match(p.engine.getSnapshot().last!.note, /channels.*calibrate again/i);
  }
  const saved = { name: 'S', source: 'NPG_LITE', thresholds: DEFAULT_CALIBRATION.thresholds, conditions: deviceCalibration(REVERSED).conditions, profile: { isCalibrated: true, savedAt: 'x' } } as SavedCalibrationProfile;
  assert.deepEqual(resolveActiveCalibration(saved.profile, [saved]).conditions?.channels, REVERSED, 'the channels are kept with a saved profile');
});

test('calibration: a simulator profile that does not say how it was made is refused, the standard values are not', () => {
  const old: ActiveCalibration = { ...DEFAULT_CALIBRATION, name: 'Old', origin: 'SIMULATED' };
  for (const [calibration, expected] of [[old, []], [DEFAULT_CALIBRATION, ['blink']]] as const) {
    const e = new EogEngine();
    const got: GestureCommand[] = [];
    e.onCommand((c) => void got.push(c));
    e.setCalibration(calibration);
    run(e, 1500);
    e.inject('blink');
    run(e, 2000);
    assert.deepEqual(got, expected);
    if (calibration === old) assert.match(e.getSnapshot().last!.note, /does not say which settings.*calibrate again/i);
  }
});

test('calibration: a simulator calibration is held to its filter too, the standard values are not', () => {
  const e = new EogEngine();
  const got: GestureCommand[] = [];
  e.onCommand((c) => void got.push(c));
  e.setCalibration(calibrateOnSimulator(DEFAULT_SIMULATION_CONFIG));
  e.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, notchFilterEnabled: false });
  run(e, 1500);
  e.inject('blink');
  run(e, 2000);
  assert.deepEqual(got, []);
  assert.match(e.getSnapshot().last!.note, /Filter settings have changed/);
  e.setCalibration(DEFAULT_CALIBRATION);
  run(e, 1500);
  e.inject('blink');
  run(e, 2000);
  assert.deepEqual(got, ['blink']);
});

test('calibration: changing the channels interrupts a measurement, and late data of an old connection stays out', async () => {
  const p = person(STRAIGHT, STRAIGHT, DEFAULT_CALIBRATION);
  const stage = p.engine.captureStage(2000);
  p.wait(500);
  p.choose(REVERSED);
  assert.equal(await stage, null);
  assert.ok(p.engine.recent(1000).length > 0, 'samples still arrive after the change');
  p.engine.setChannels(REVERSED);
  assert.ok(p.engine.recent(1000).length > 0, 'the same choice again changes nothing');
  p.engine.disconnect();
  p.wait(200);
  assert.equal(p.engine.recent(1000).length, 0);
  p.engine.useSimulator();
  p.engine.setChannels(STRAIGHT);
  assert.equal(p.engine.getSnapshot().source.channels, undefined, 'only a device has channels');
});

// --- One recording, one direction ----------------------------------------------------------------

const OTHER_CHOICES: ChannelRouting[] = [REVERSED, { ...STRAIGHT, invertVertical: true }, { ...STRAIGHT, horizontal: 2 }, { ...STRAIGHT, vertical: 2 }];
const usedChannels = (e: EogEngine) => e.getSnapshot().source.channels;

test('recording: channels and direction can be changed before and after it, never during it', () => {
  for (const other of OTHER_CHOICES) {
    const { engine, wait } = person(STRAIGHT, STRAIGHT, DEFAULT_CALIBRATION);
    assert.equal(engine.configurationLocked, false);
    assert.equal(engine.setChannels(other), true, 'before');
    assert.equal(engine.setChannels(STRAIGHT), true);
    engine.startRecording();
    assert.equal(engine.configurationLocked, true);
    wait(500);
    const samples = engine.recent(400).length;
    assert.equal(engine.setChannels(other), false, 'during');
    assert.deepEqual(usedChannels(engine), STRAIGHT);
    assert.equal(engine.recent(400).length, samples, 'a refused change does not disturb the signal');
    assert.equal(engine.setChannels({ ...STRAIGHT }), true, 'the same choice is no change');
    wait(500);
    const r = engine.stopRecording()!;
    assert.deepEqual([r.channels, r.frames.length], [STRAIGHT, 500]);
    assert.equal(engine.setChannels(other), true, 'after');
    assert.deepEqual(usedChannels(engine), other);
    assert.deepEqual(r.channels, STRAIGHT, 'a finished recording is not touched');
  }
});

test('recording: every sample of it has the direction it names, whatever is tried meanwhile', () => {
  const engine = new EogEngine();
  const push = engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels: REVERSED });
  // As the device hook does it: samples follow a new choice only when the engine took it.
  let used = REVERSED;
  engine.startRecording();
  for (let index = 0; index < 1000; index++) {
    const wanted = OTHER_CHOICES[index % OTHER_CHOICES.length];
    if (engine.setChannels(wanted)) used = wanted;
    push([routeSample({ index, channels: [2500, 2100, 9] }, used)]);
  }
  const r = engine.stopRecording()!;
  assert.deepEqual(r.channels, REVERSED);
  assert.ok(r.frames.length === 1000 && r.frames.every((f) => f.rawH === 4096 - 2500 && f.rawV === 2100));
});

test('recording: however it ends, the lock ends with it', () => {
  const live = () => {
    const p = person(STRAIGHT, STRAIGHT, DEFAULT_CALIBRATION);
    p.engine.startRecording();
    p.wait(100);
    assert.equal(p.engine.configurationLocked, true);
    return p;
  };
  const free = (e: EogEngine, how: string) => {
    assert.equal(e.configurationLocked, false, how);
    assert.equal(e.setChannels(REVERSED), true, how);
  };
  const stopped = live();
  stopped.engine.stopRecording();
  free(stopped.engine, 'stopped');
  // Again and again, and pressing Record twice.
  stopped.engine.setChannels(STRAIGHT);
  for (let i = 0; i < 3; i++) {
    assert.equal(stopped.engine.startRecording(), true);
    assert.equal(stopped.engine.startRecording(), false);
    assert.equal(stopped.engine.setChannels(REVERSED), false);
    stopped.engine.stopRecording();
    assert.equal(stopped.engine.stopRecording(), null);
    assert.equal(stopped.engine.configurationLocked, false);
  }
  const pulled = live();
  let cut: SignalRecording | null = null;
  pulled.engine.onRecordingCut = (r) => void (cut = r);
  pulled.engine.disconnect();
  assert.deepEqual((cut as SignalRecording | null)?.channels, STRAIGHT, 'the kept part names its direction too');
  free(pulled.engine, 'cable pulled');
  // The next connection may use another direction, and a recording of it says so.
  const push = pulled.engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: null, channels: REVERSED });
  pulled.engine.startRecording();
  push([{ timeMs: 0, h: 1, v: 1 }]);
  assert.deepEqual(pulled.engine.stopRecording()!.channels, REVERSED);
  const failing = live();
  failing.engine.onRecordingCut = () => {
    throw new Error('the page could not keep it');
  };
  assert.throws(() => failing.engine.disconnect(), /could not keep/);
  free(failing.engine, 'an error while keeping it');
  const silent = new EogEngine();
  silent.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: null, channels: STRAIGHT });
  silent.startRecording();
  assert.equal(silent.configurationLocked, true);
  assert.equal(silent.stopRecording(), null, 'nothing was received');
  free(silent, 'without a sample');
  const full = live();
  full.engine.onRecordingLimit = () => void full.engine.stopRecording();
  full.wait(10 * 60 * 1000);
  free(full.engine, 'longest length reached');
  // The simulator has no channels, but the rule is the same everywhere.
  const e = new EogEngine();
  e.startRecording();
  assert.equal(e.setChannels(REVERSED), false);
  run(e, 100);
  assert.equal(e.stopRecording()!.channels, undefined);
  free(e, 'simulator');
});

test('recording: other changes during it keep its direction, and the calibration goes on working', () => {
  const p = person(STRAIGHT, STRAIGHT, deviceCalibration(STRAIGHT));
  p.engine.startRecording();
  p.engine.setChannels(REVERSED);
  doAll(p);
  assert.deepEqual(p.commands, ALL, 'the refused change does not invalidate the calibration');
  p.engine.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, notchFilterEnabled: false });
  p.engine.setCalibration(deviceCalibration(REVERSED));
  p.wait(100);
  assert.deepEqual(usedChannels(p.engine), STRAIGHT);
  assert.equal(p.engine.configurationLocked, true);
  assert.deepEqual(p.engine.stopRecording()!.channels, STRAIGHT);
});

test('recording: the direction is kept in both files, and unclear information is not guessed', () => {
  const { engine, wait } = person(STRAIGHT, { ...REVERSED, horizontal: 2 }, DEFAULT_CALIBRATION);
  engine.startRecording();
  wait(400);
  const r = engine.stopRecording()!;
  const csv = recordingToCsv(r);
  assert.match(csv, /^# horizontal_input=channel 3, reversed$/m);
  assert.match(csv, /^# vertical_input=channel 2, normal$/m);
  assert.deepEqual(JSON.parse(recordingToJson(r)).channels, { horizontal: 2, vertical: 1, invertHorizontal: true, invertVertical: false });
  const open = (text: string) => {
    const parsed = parseRecordingCsv(text);
    assert.ok(parsed.ok);
    return [parsed.recording.channels, parsed.warnings.length] as const;
  };
  assert.deepEqual(open(csv), [r.channels, 0]);
  assert.deepEqual(open(csv.replace(/# (horizontal|vertical)_input.*\n/g, '')), [undefined, 0], 'files from before still open');
  assert.deepEqual(open(csv.replace('channel 3, reversed', 'channel 9, maybe')), [undefined, 1]);
  assert.deepEqual(open(csv.replace(/# vertical_input.*\n/, '')), [undefined, 1]);
});

/** The mains filter as the app sets it: on or off, and the frequency. */
const mains = (notchFilterEnabled: boolean, powerlineHz: 50 | 60 = 50) => ({ ...DEFAULT_SIMULATION_CONFIG, notchFilterEnabled, powerlineHz });
const ON = { notchEnabled: true, notchHz: 50, lowPassHz: DEFAULT_FILTER_SETTINGS.lowPassHz };

test('recording: the mains filter can be changed before and after it, never during it', () => {
  const device = () => person(STRAIGHT, STRAIGHT, DEFAULT_CALIBRATION);
  const simulator = () => {
    const engine = new EogEngine();
    run(engine, 1000);
    return { engine, wait: (ms: number) => run(engine, ms) };
  };
  for (const make of [device, simulator]) {
    for (const other of [mains(false), mains(true, 60), mains(false, 60)]) {
      const { engine, wait } = make();
      assert.equal(engine.setSimulation(other), true, 'before');
      assert.deepEqual([engine.filters.notchEnabled, engine.filters.notchHz], [other.notchFilterEnabled, other.powerlineHz]);
      assert.equal(engine.setSimulation(mains(true)), true);
      wait(500);
      engine.startRecording();
      wait(500);
      const samples = engine.recent(400).length;
      assert.equal(engine.setSimulation(other), false, 'during');
      assert.deepEqual(engine.filters, ON);
      assert.equal(engine.recent(400).length, samples, 'a refused change does not disturb the signal');
      assert.equal(engine.setSimulation(mains(true)), true, 'the same choice is no change');
      wait(500);
      const r = engine.stopRecording()!;
      assert.deepEqual(r.filters, ON);
      assert.deepEqual(engine.filters, ON, 'stopping alone changes nothing');
      assert.equal(engine.setSimulation(other), true, 'after');
      assert.deepEqual([engine.filters.notchEnabled, engine.filters.notchHz], [other.notchFilterEnabled, other.powerlineHz]);
      assert.deepEqual(r.filters, ON, 'a finished recording is not touched');
      engine.startRecording();
      wait(200);
      const next = engine.stopRecording()!;
      assert.deepEqual([next.filters!.notchEnabled, next.filters!.notchHz], [other.notchFilterEnabled, other.powerlineHz]);
    }
  }
});

test('recording: every sample is filtered as it says, whatever is tried meanwhile', () => {
  const record = (tryChanges: boolean) => {
    const engine = new EogEngine();
    const push = engine.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: null, channels: STRAIGHT });
    engine.setSimulation(mains(true));
    engine.startRecording();
    for (let index = 0; index < 1500; index++) {
      if (tryChanges && index % 100 === 50) engine.setSimulation(mains(index % 200 === 50, 60));
      push([{ timeMs: index * 2, h: 2048 + 100 * Math.sin((2 * Math.PI * 50 * index) / 500), v: 2048 }]);
    }
    return engine.stopRecording()!;
  };
  const tried = record(true);
  assert.equal(tried.frames.length, 1500);
  assert.deepEqual(tried.filters, ON);
  assert.deepEqual(tried.frames, record(false).frames);
});

test('recording: other simulator settings stay free, and a refused filter change is not taken over later by itself', () => {
  const engine = new EogEngine();
  engine.setSimulation({ ...mains(true), noiseUv: 0, powerlineAmplitudeUv: 0 });
  engine.startRecording();
  run(engine, 200);
  assert.equal(engine.setSimulation({ ...mains(true), noiseUv: 40 }), true, 'only the filter is locked');
  assert.equal(engine.setSimulation({ ...mains(false), noiseUv: 40 }), false);
  run(engine, 3000);
  const r = engine.stopRecording()!;
  const spread = (from: number, to: number) => {
    const d = r.frames.slice(from, to).map((f, i, all) => (i ? Math.abs(f.rawH - all[i - 1].rawH) : 0));
    return d.reduce((a, b) => a + b, 0) / d.length;
  };
  assert.ok(spread(-400, r.frames.length) > 2 * spread(0, 40), 'the noise setting took effect');
  assert.deepEqual([r.filters, engine.filters], [ON, ON]);
});

test('recording: however it ends, the mains filter is free again', () => {
  const live = () => {
    const p = person(STRAIGHT, STRAIGHT, DEFAULT_CALIBRATION);
    p.engine.startRecording();
    p.wait(100);
    assert.equal(p.engine.setSimulation(mains(false)), false);
    return p;
  };
  const free = (e: EogEngine, how: string) => {
    assert.equal(e.configurationLocked, false, how);
    assert.equal(e.setSimulation(mains(false)), true, how);
    assert.equal(e.filters.notchEnabled, false, how);
    e.setSimulation(mains(true));
  };
  const stopped = live();
  assert.equal(stopped.engine.startRecording(), false, 'pressing Record twice');
  assert.equal(stopped.engine.setSimulation(mains(false)), false);
  stopped.engine.stopRecording();
  free(stopped.engine, 'stopped');

  const pulled = live();
  let cut: SignalRecording | null = null;
  pulled.engine.onRecordingCut = (r) => void (cut = r);
  pulled.engine.disconnect();
  assert.deepEqual((cut as SignalRecording | null)?.filters, ON, 'the kept part names its filter too');
  free(pulled.engine, 'disconnected, or the cable was pulled');

  const switched = live();
  switched.engine.onRecordingCut = (r) => void (cut = r);
  switched.engine.useSimulator();
  assert.deepEqual((cut as SignalRecording | null)?.filters, ON);
  free(switched.engine, 'another source');

  const failing = live();
  failing.engine.onRecordingCut = () => {
    throw new Error('the page could not keep it');
  };
  assert.throws(() => failing.engine.disconnect(), /could not keep/);
  free(failing.engine, 'an error while keeping it');

  const silent = new EogEngine();
  silent.useLive({ label: 'Test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: null, channels: STRAIGHT });
  silent.startRecording();
  assert.equal(silent.setSimulation(mains(false)), false);
  assert.equal(silent.stopRecording(), null);
  free(silent, 'without a sample');

  const full = live();
  let kept: SignalRecording | null = null;
  full.engine.onRecordingLimit = () => void (kept = full.engine.stopRecording());
  full.wait(10 * 60 * 1000);
  assert.deepEqual((kept as SignalRecording | null)?.filters, ON);
  free(full.engine, 'longest length reached');
});

test('recording: the filter is kept in both files; older files open as before, unclear ones are not guessed', () => {
  const open = (text: string) => {
    const parsed = parseRecordingCsv(text);
    assert.ok(parsed.ok);
    return [parsed.recording.filters, parsed.warnings.length, parsed.recording.frames.length] as const;
  };
  for (const [config, line] of [[mains(true), 'on, 50 Hz'], [mains(false, 60), 'off, 60 Hz']] as const) {
    const engine = new EogEngine();
    engine.setSimulation(config);
    engine.startRecording();
    run(engine, 1000);
    const r = engine.stopRecording()!;
    const csv = recordingToCsv(r);
    const n = r.frames.length;
    assert.ok(csv.includes(`\n# mains_filter=${line}\n# low_pass_hz=20\n`));
    assert.deepEqual(JSON.parse(recordingToJson(r)).filters, { notchEnabled: config.notchFilterEnabled, notchHz: config.powerlineHz, lowPassHz: 20 });
    assert.deepEqual(open(csv), [r.filters, 0, n]);
    // A recording from before this was noted: no such line, no warning, and none is made up when it is saved again.
    const { filters: _, ...older } = r;
    assert.doesNotMatch(recordingToCsv(older), /mains_filter|low_pass/);
    assert.equal('filters' in JSON.parse(recordingToJson(older)), false);
    assert.deepEqual(open(recordingToCsv(older)), [undefined, 0, n]);
    for (const damaged of [csv.replace(line, 'maybe'), csv.replace(line, 'on, 55 Hz'), csv.replace('low_pass_hz=20', 'low_pass_hz=x'), csv.replace(/# low_pass_hz.*\n/, ''), csv.replace(/# mains_filter.*\n/, '')]) {
      assert.deepEqual(open(damaged), [undefined, 1, n]);
    }
  }
});
