import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SignalHistory } from '../dsp/signalHistory';
import type { Look } from '../dsp/signalView';
import { PAUSE_MARK, SignalRecording, isPauseMark, parseRecordingCsv, recordingSource } from '../engine/recording';
import { parseEogCsv } from './eogSignalProcessing';
import { FileNeedsAnswers, indexFromCounter, timingOf } from './sampleTimes';
import { recordingTable, windowTable } from './signalTable';

const open = (csv: string, answers?: Parameters<typeof parseRecordingCsv>[2]) => {
  const r = parseRecordingCsv(csv, 'file.csv', answers);
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r;
};
const rows = (n: number, row: (i: number) => string | null) => Array.from({ length: n }, (_, i) => row(i)).filter((r) => r !== null).join('\n');
/** As Chords-Web writes it: a counter of one byte, no times, no rate. */
const chords = (skip: number[] = []) => `Counter,Channel1,Channel2,Channel3\n${rows(600, (i) => (skip.includes(i) ? null : `${i % 256},${i},${1000 + i},${2000 + i}`))}`;

describe('times of a file', () => {
  it('give the rate without being misled by holes, and say where samples are missing', () => {
    const t = timingOf(Array.from({ length: 1000 }, (_, i) => i * 2 + (i >= 300 ? 10 : 0) + (i >= 700 ? 40 : 0)))!;
    assert.deepEqual([t.hz, t.missing, t.places, t.uneven], [500, 25, 2, 0]);
  });
  it('rounded times are even enough, shaken ones are not', () => {
    assert.ok(Math.abs(timingOf(Array.from({ length: 1000 }, (_, i) => Math.round(i * 4.0005 * 100) / 100))!.uneven) < 0.001);
    assert.ok(timingOf(Array.from({ length: 1000 }, (_, i) => i * 4 + (i % 2)))!.uneven > 0.9);
    assert.equal(timingOf([5]), null);
  });
  it('a counter of one byte turns over, a longer one goes on, and a repeated row is no new sample', () => {
    assert.deepEqual(indexFromCounter([254, 255, 0, 1, 4]), { index: [0, 1, 2, 3, 6], repeated: 0 });
    assert.deepEqual(indexFromCounter([10, 11, 11, 300, 299]), { index: [0, 1, -1, 290, -1], repeated: 2 });
  });
});

describe('a file that does not say its rate', () => {
  it('is asked about and never guessed, in the recordings and in the lab', () => {
    const r = parseRecordingCsv(chords());
    assert.ok(!r.ok && r.question);
    assert.deepEqual(r.question, { columns: ['counter', 'channel1', 'channel2', 'channel3'], horizontal: 1, vertical: 2, rows: 600 });
    assert.throws(() => parseEogCsv(chords()), (e) => e instanceof FileNeedsAnswers && e.question.rows === 600);
  });
  it('opens with the answers, keeps the numbers, and says what was entered and what is unknown', () => {
    const r = open(chords(), { sampleRateHz: 500, horizontal: 3, vertical: 1 });
    assert.deepEqual(r.recording.frames[599], { timeMs: 1198, rawH: 2599, rawV: 599, h: null, v: null });
    assert.deepEqual([r.recording.sampleRateHz, r.recording.origin, r.recording.unit], [500, 'UNKNOWN', 'unknown']);
    const said = r.warnings.join(' ');
    assert.match(said, /500 samples per second you entered/);
    assert.match(said, /where the samples came from/);
    assert.match(said, /which unit/);
    assert.match(said, /Not used: channel2/);
    const lab = parseEogCsv(chords(), 'file.csv', { sampleRateHz: 500, horizontal: 3, vertical: 1 });
    assert.deepEqual([lab.sampleRateHz, lab.samples.length, lab.samples[599].timeMs], [500, 600, 1198]);
  });
  it('leaves the holes open that its counter shows', () => {
    const r = open(chords([100, 101, 102, 400]), { sampleRateHz: 500, horizontal: 1, vertical: 2 });
    assert.equal(r.recording.frames.length, 596);
    assert.ok(r.recording.frames.every((f) => f.timeMs === f.rawH * 2));
    assert.match(r.warnings.join(' '), /4 samples are missing in 2 places/);
  });
  it('refuses impossible answers and a table without names', () => {
    for (const a of [{ sampleRateHz: 0, horizontal: 1, vertical: 2 }, { sampleRateHz: 500, horizontal: 1, vertical: 1 }, { sampleRateHz: NaN, horizontal: 1, vertical: 2 }]) assert.equal(parseRecordingCsv(chords(), 'x', a).ok, false);
    const bare = parseRecordingCsv(rows(100, (i) => `${i},${i}`));
    assert.ok(!bare.ok && !bare.question);
    const short = parseRecordingCsv('hello,world\n1,2\n');
    assert.ok(!short.ok && !short.question && /No time column/.test(short.error));
  });
});

describe('a file with times', () => {
  const file = (time: (i: number) => number, head = '') => `${head}time_ms,raw_h,raw_v\n${rows(500, (i) => `${time(i)},${i},${-i}`)}`;
  it('says when its rate was calculated, and when it contradicts the file', () => {
    assert.match(open(file((i) => i * 4)).warnings.join(' '), /does not state its sample rate\. 250 per second was calculated/);
    assert.match(open(file((i) => i * 2.05, '# sample_rate_hz=500\n')).warnings.join(' '), /says 500 .* its times show 487\.8/);
    assert.doesNotMatch(open(file((i) => i * 2, '# sample_rate_hz=500\n')).warnings.join(' '), /rate|uneven|missing/);
  });
  it('names uneven times and skipped rows with the reason', () => {
    assert.match(open(file((i) => i * 4 + (i % 2))).warnings.join(' '), /uneven, with steps from 3\.00 to 5\.00 ms/);
    const broken = `time_ms,raw_h,raw_v\n${rows(200, (i) => `${i === 50 ? 2 * 49 : i * 2},${i === 60 ? '' : i === 61 ? 'x' : i},1`)}`;
    const r = open(broken);
    assert.match(r.warnings.join(' '), /3 unusable rows were skipped: 2 without a number, 1 not later than the row before/);
    assert.equal(r.recording.frames.length, 197);
  });
  it('shows numbers of an unknown unit without one, never as microvolts', () => {
    const r = open(file((i) => i * 4));
    assert.equal(recordingSource(r.recording).unit, 'unknown');
    const counts = open(chords().replace(/Channel(\d)/g, 'Channel$1_ADC_counts'), { sampleRateHz: 500, horizontal: 1, vertical: 2 });
    assert.equal(counts.recording.unit, 'counts');
  });
  it('takes an empty cell for a missing value, never for a zero, in both places', () => {
    const csv = `time_ms,raw_h,raw_v\n${rows(200, (i) => `${i * 4},${i === 100 ? '' : 500},${i === 120 ? 'NaN' : 700}`)}`;
    assert.ok(open(csv).recording.frames.every((f) => f.rawH === 500 && f.rawV === 700));
    const lab = parseEogCsv(csv);
    assert.equal(lab.samples.length, 198);
    assert.ok(lab.samples.every((s) => s.horizontalUv === 500 && s.verticalUv === 700));
  });
  it('a fast recording keeps its rate in the lab', () => {
    assert.equal(Math.round(parseEogCsv(`time_ms,h,v\n${rows(400, (i) => `${i * 0.25},${i},1`)}`).sampleRateHz), 4000);
  });
});

describe('a table for other programs', () => {
  const recording: SignalRecording = {
    id: 'r', name: 'n', origin: 'SIMULATED', unit: 'counts', sampleRateHz: 500, offset: 0, recordedAt: '',
    frames: Array.from({ length: 200 }, (_, i) => i).filter((i) => i < 50 || i > 52).map((i) => ({ timeMs: i * 2, rawH: i, rawV: 9 - i, h: i / 3, v: i < 10 ? null : 1 })),
    markers: [{ timeMs: 200, label: `held: x; ${PAUSE_MARK}` }],
  };
  const pauses = new Set(recording.markers.filter((m) => isPauseMark(m.label)).map((m) => m.timeMs));
  it('has the names in the first row, one row for each period, and NaN where samples are missing', () => {
    const lines = recordingTable(recording, (t) => pauses.has(t)).trim().split('\n');
    assert.equal(lines.length, 201);
    assert.equal(lines[0], 'Counter,time_s,raw_horizontal_CH,raw_vertical_CH,filtered_horizontal_CH,filtered_vertical_CH,after_pause');
    assert.equal(lines[1], '0,0.000000,0,9,0.000,NaN,0');
    assert.deepEqual(lines.slice(51, 55), ['50,0.100000,NaN,NaN,NaN,NaN,0', '51,0.102000,NaN,NaN,NaN,NaN,0', '52,0.104000,NaN,NaN,NaN,NaN,0', '53,0.106000,53,-44,17.667,1.000,0']);
    assert.equal(lines[101], '100,0.200000,100,-91,33.333,1.000,1');
    assert.ok(lines.every((l) => l.split(',').length === 7));
    assert.doesNotMatch(recordingTable(recording, () => false), /after_pause/);
  });
  it('has no empty cell, because other programs read one as zero', () => {
    for (const t of [recordingTable(recording, (ms) => pauses.has(ms)), recordingTable(recording, () => false)]) assert.ok(t.trim().split('\n').every((l) => l.split(',').every((c) => c !== '')));
  });
  it('can be opened here again: same numbers, same times, same holes', () => {
    const r = open(recordingTable(recording, () => false));
    assert.deepEqual(r.recording.frames.map((f) => [f.rawH, f.rawV]), recording.frames.map((f) => [f.rawH, f.rawV]));
    r.recording.frames.forEach((f, i) => assert.ok(Math.abs(f.timeMs - recording.frames[i].timeMs) < 1e-6));
    assert.match(r.warnings.join(' '), /3 samples are missing in one place/);
  });
  it('writes the part on show with every input, and its name tells made-up signals from measured ones', () => {
    const history = new SignalHistory(500);
    for (let i = 0; i < 1000; i++) if (i < 700 || i > 709) history.push(i * 2, [i, NaN, 3 * i]);
    const look = (kind: 'LIVE' | 'SIMULATED') => ({ source: { kind, sampleRateHz: 500 }, history, filtered: { valueAt: (c: number, n: number) => history.valueAt(c, n) / 2 }, endMs: 1998, fromMs: -Infinity }) as unknown as Look;
    const t = windowTable(look('SIMULATED'), 1000)!;
    const lines = t.content.trim().split('\n');
    assert.equal(lines[0], 'Counter,time_s,CH1_raw,CH2_raw,CH3_raw,CH1_filtered,CH2_filtered,CH3_filtered');
    assert.equal(t.samples, 491);
    assert.equal(lines.length, 1 + 501);
    assert.equal(lines[1], '0,0.998000,499,NaN,1497,249.500,NaN,748.500');
    assert.equal(lines.filter((l) => l.endsWith(',NaN,NaN,NaN,NaN,NaN,NaN')).length, 10);
    assert.match(t.name, /^neurobridge-simulated-1\.00s-to-2\.00s-500hz\.csv$/);
    assert.match(windowTable(look('LIVE'), 1000)!.name, /^neurobridge-device-/);
    assert.equal(windowTable({ ...look('LIVE'), history: new SignalHistory(500) }, 1000), null);
  });
});
