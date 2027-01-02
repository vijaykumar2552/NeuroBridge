import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyseRecording, analysing } from '../engine/analysis';
import { DEFAULT_CALIBRATION } from '../engine/calibration';
import { EogEngine } from '../engine/engine';
import type { SignalRecording } from '../engine/recording';
import { movementTable } from './movementTable';
import { asSentence, phraseGroups } from './phraseBoard';
import { available, factsOf, findingsOf, qualityShare, reportJson } from './sessionReport';

const run = (engine: EogEngine, ms: number) => {
  for (let t = 0; t < ms; t += 50) engine.tick(50);
};
/** Eight seconds of the simulator with three movements that were asked for. */
const simulated = (): SignalRecording => {
  const engine = new EogEngine();
  engine.onCommand(() => true);
  run(engine, 1500);
  engine.startRecording();
  for (const event of ['look_left', 'blink', 'look_right'] as const) {
    run(engine, 500);
    engine.inject(event);
    run(engine, 2000);
  }
  return engine.stopRecording()!;
};

test('analysis in steps gives the same as in one go, and lets the page breathe', () => {
  const r = simulated();
  const long = { ...r, frames: Array.from({ length: 6 }, (_, k) => r.frames.map((f) => ({ ...f, timeMs: f.timeMs + k * 7504 }))).flat() };
  const parts: number[] = [];
  const work = analysing(long, DEFAULT_CALIBRATION);
  let end = work.next();
  for (; !end.done; end = work.next()) parts.push(end.value);
  assert.ok(parts.length >= 2, `${parts.length} breaks in ${long.frames.length} samples`);
  assert.deepEqual(parts, [...parts].sort((a, b) => a - b));
  const once = analyseRecording(long, DEFAULT_CALIBRATION);
  assert.deepEqual(end.value.again.counts, once.again.counts);
  assert.deepEqual(end.value.again.trend, once.again.trend);
  assert.equal(end.value.samples, long.frames.length);
});

test('report: simulated sessions are compared with what was asked for, others never', () => {
  const r = simulated();
  const facts = factsOf(r, analyseRecording(r, DEFAULT_CALIBRATION), 'Simulator defaults');
  assert.equal(facts.meant?.then?.intended, 3);
  const json = JSON.parse(reportJson(facts));
  assert.equal(json.origin, 'SIMULATED');
  assert.equal(json.samples, r.frames.length);
  assert.equal(json.compared_with_what_was_asked.at_the_time.intended, 3);
  assert.equal(json.compared_with_what_was_asked.at_the_time.uncalled_for_per_hour, null, 'eight seconds say nothing about an hour');
  assert.match(json.processing.recognition, /no trained model/);
  const device: SignalRecording = { ...r, origin: 'LIVE' };
  const measured = factsOf(device, analyseRecording(device, DEFAULT_CALIBRATION), 'Simulator defaults');
  assert.equal(measured.meant, null);
  assert.equal(JSON.parse(reportJson(measured)).compared_with_what_was_asked, null);
  assert.ok(!findingsOf(measured).some((f) => f.text.includes('Simulated')));
});

test('report: a hole and a flat channel are found, and quality shares add up', () => {
  const r = simulated();
  const broken: SignalRecording = { ...r, frames: r.frames.filter((_, i) => i < 800 || i >= 900).map((f) => ({ ...f, rawV: 7 })) };
  const facts = factsOf(broken, analyseRecording(broken, DEFAULT_CALIBRATION), 'x');
  assert.equal(facts.missing, 100);
  assert.equal(facts.interruptions, 1);
  assert.equal(available(facts).v, 0);
  assert.equal(available(facts).h, 1);
  const words = findingsOf(facts).map((f) => f.text).join(' ');
  assert.match(words, /100 samples .* are missing, with 1 interruption\./);
  assert.match(words, /Vertical: flat in 100 % of the seconds/);
  const { of, measured } = qualityShare(facts);
  assert.ok(measured > 0);
  assert.ok(Math.abs(of.good! + of.fair! + of.poor! - 1) < 1e-9);
});

test('report: too short a session has no shares instead of zeros', () => {
  const r = simulated();
  const short: SignalRecording = { ...r, frames: r.frames.slice(0, 5), markers: [] };
  const facts = factsOf(short, analyseRecording(short, DEFAULT_CALIBRATION), 'x');
  assert.deepEqual(available(facts), { h: null, v: null, seconds: 0 });
  assert.equal(qualityShare(facts).of.good, null);
  assert.equal(JSON.parse(reportJson(facts)).quality.good, null);
});

test('table of movements: one line each, and as many fields as the head names', () => {
  const engine = new EogEngine();
  engine.onCommand(() => true);
  run(engine, 1000);
  engine.inject('double_blink');
  run(engine, 3000);
  engine.setArmed(false);
  engine.inject('look_left');
  run(engine, 3000);
  const lines = movementTable(engine.insight.movements, 'µV').trim().split('\n');
  assert.equal(lines.length, engine.insight.movements.length + 1);
  assert.match(lines[0], /peak_horizontal_µV/);
  assert.match(lines[1], /,double_blink,1,/);
  assert.match(lines[lines.length - 1], /,left,0,/);
  for (const line of lines) assert.equal(line.replace(/"[^"]*"/g, '').split(',').length, lines[0].split(',').length);
});

test('phrase board: short groups, nothing called “often used” before it was used, and readable sentences', () => {
  const groups = phraseGroups({});
  assert.ok(!groups.some((g) => g.id === 'used'));
  assert.ok(groups.every((g) => g.phrases.length >= 4 && g.phrases.length <= 6));
  const every = groups.flatMap((g) => g.phrases);
  assert.equal(new Set(every).size, every.length, 'no sentence in two groups');
  const used = phraseGroups({ 'I AM TIRED': 3, 'GOOD NIGHT': 1 }).find((g) => g.id === 'used');
  assert.deepEqual(used?.phrases, ['I AM TIRED', 'GOOD NIGHT']);
  assert.equal(asSentence('I AM FEELING COLD'), 'I am feeling cold.');
  assert.equal(asSentence('WHAT TIME IS IT?'), 'What time is it?');
  assert.equal(asSentence('PLEASE CALL MY CAREGIVER'), 'Please call my caregiver.');
});
