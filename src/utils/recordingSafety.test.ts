import assert from 'node:assert/strict';
import test from 'node:test';
import { EogEngine } from '../engine/engine';
import { SignalRecording, parseRecordingCsv } from '../engine/recording';
import { exportRecording, recordingFileName, recordingProblem } from './recordingExport';
import { StoredChunk, StoredRecording, assemble, encodeFrames, saveProblem } from './recordingStore';

const CHANNELS = { horizontal: 2, vertical: 0, invertHorizontal: true, invertVertical: false };

/** A device recording that is saved every `every` samples, as the app does it once per second. */
function recordInPieces(total: number, every: number) {
  const engine = new EogEngine();
  const feed = engine.useLive({ label: 'Artificial', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels: CHANNELS });
  const send = (from: number, n: number) => feed(Array.from({ length: n }, (_, i) => ({ timeMs: 1234.5 + (from + i) * 2, h: 2048 + ((from + i) * 7) % 50, v: 2000 + ((from + i) * 3) % 40 })));
  send(0, 100);
  assert.equal(engine.peekRecording(), null, 'nothing to save before it runs');
  engine.startRecording();
  assert.equal(engine.peekRecording(), null, 'nothing to save before the first sample');
  const chunks: StoredChunk[] = [];
  let peeked: SignalRecording | null = null;
  for (let sent = 0; sent < total; sent += every) {
    send(100 + sent, every);
    peeked = engine.peekRecording()!;
    chunks.push({ id: peeked.id, from: sent, data: encodeFrames(peeked.frames, sent, sent + every) });
  }
  const { frames, ...description } = peeked!;
  const row: StoredRecording = { id: description.id, format: 1, complete: false, interrupted: false, exported: null, frameCount: frames.length, description };
  return { engine, row, chunks, finished: engine.stopRecording()! };
}

const fits = () => recordInPieces(600, 200);

test('recording safety: what was saved in pieces equals the finished recording, with id, times and settings', () => {
  const { row, chunks, finished } = fits();
  assert.equal(finished.frames.length, 600);
  assert.deepEqual(finished.channels, CHANNELS);
  const loaded = assemble(structuredClone(row), structuredClone(chunks))!;
  assert.deepEqual(loaded.recording, finished);
  assert.equal(loaded.missing, 0);
});

test('recording safety: a device drives the saving by itself, without the clock of the page', () => {
  const engine = new EogEngine();
  let calls = 0;
  engine.onRecordingProgress = () => void calls++;
  const feed = engine.useLive({ label: 'Artificial', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 } });
  feed([{ timeMs: 0, h: 2048, v: 2048 }]);
  engine.tick(20);
  assert.equal(calls, 0, 'not without a recording');
  engine.startRecording();
  for (let i = 1; i <= 3; i++) feed([{ timeMs: i * 2, h: 2048, v: 2048 }]);
  assert.equal(calls, 3);
  engine.tick(20);
  assert.equal(calls, 4, 'the clock too, so that a failed write is tried again when nothing arrives');
  engine.stopRecording();
  feed([{ timeMs: 8, h: 2048, v: 2048 }]);
  engine.tick(20);
  assert.equal(calls, 4);
});

test('recording safety: saving while recording does not change the recording', () => {
  const quiet = recordInPieces(600, 600).finished;
  const often = recordInPieces(600, 50).finished;
  assert.deepEqual(often.frames, quiet.frames);
});

test('recording safety: unknown filtered values stay unknown', () => {
  const frames = [{ timeMs: 0, rawH: 1, rawV: 2, h: null, v: 3 }, { timeMs: 2, rawH: -0.5, rawV: 1e-9, h: 4, v: null }];
  const { row } = fits();
  const loaded = assemble({ ...row, frameCount: 2 }, [{ id: row.id, from: 0, data: encodeFrames(frames, 0, 2) }])!;
  assert.deepEqual(loaded.recording.frames, frames);
});

test('recording safety: after a missing or damaged piece it ends there and says how much is missing', () => {
  const { row, chunks, finished } = fits();
  const check = (given: unknown[], kept: number, why: string) => {
    const loaded = assemble(row, given);
    if (kept === 0) return assert.equal(loaded, null, why);
    assert.deepEqual(loaded!.recording.frames, finished.frames.slice(0, kept), why);
    assert.equal(loaded!.missing, 600 - kept, why);
  };
  check([chunks[0], chunks[2]], 200, 'piece in the middle missing');
  check([chunks[0], chunks[1]], 400, 'last piece missing');
  check([chunks[1], chunks[2]], 0, 'first piece missing');
  check([chunks[0], chunks[0], chunks[1]], 200, 'a piece twice is never used twice');
  check([chunks[0], { ...chunks[1], data: 'text' }, chunks[2]], 200, 'no numbers');
  check([chunks[0], { ...chunks[1], data: chunks[1].data.slice(0, 7) }], 200, 'cut inside a sample');
  const bad = chunks[1].data.slice();
  bad[5 * 10 + 1] = NaN;
  check([chunks[0], { ...chunks[1], data: bad }, chunks[2]], 210, 'one damaged value');
  const back = chunks[1].data.slice();
  back[5 * 20] = 0;
  check([chunks[0], { ...chunks[1], data: back }, chunks[2]], 220, 'time runs backwards');
  check([], 0, 'no pieces');
});

test('recording safety: a damaged or foreign description is refused, not guessed', () => {
  const { row, chunks } = fits();
  const d = row.description;
  for (const wrong of [null, 'x', { ...row, format: 2 }, { ...row, id: 'other' }, { ...row, description: null }, { ...row, description: { ...d, sampleRateHz: 0 } }, { ...row, description: { ...d, unit: 'volts' } }, { ...row, description: { ...d, markers: [{}] } }]) {
    assert.equal(assemble(wrong, chunks), null);
  }
  assert.equal(assemble({ ...row, exported: { format: 'exe' } }, chunks)!.exported, null, 'an unclear export mark counts as not exported');
});

test('recording safety: full storage is told apart from missing storage', () => {
  assert.equal(saveProblem(new DOMException('', 'QuotaExceededError')), 'full');
  assert.equal(saveProblem(new DOMException('', 'InvalidStateError')), 'unavailable');
  assert.equal(saveProblem(undefined), 'unavailable');
});

test('export: CSV and JSON are handed over complete, and CSV can be opened again', () => {
  const { finished } = fits();
  const files: Array<[string, string, string | undefined]> = [];
  for (const format of ['csv', 'json'] as const) assert.equal(exportRecording(finished, format, (...f) => files.push(f as [string, string, string | undefined])).ok, true);
  assert.deepEqual(files.map((f) => f[0]), [`${recordingFileName(finished)}.csv`, `${recordingFileName(finished)}.json`]);
  const again = parseRecordingCsv(files[0][1]);
  assert.ok(again.ok);
  assert.equal(again.recording.frames.length, 600);
  assert.deepEqual(again.recording.channels, CHANNELS);
  const { format, version, ...data } = JSON.parse(files[1][1]);
  assert.deepEqual([format, version], ['neurobridge-recording', 1]);
  assert.deepEqual(data, JSON.parse(JSON.stringify(finished)));
});

test('export: empty and damaged recordings are refused with the reason, and no download starts', () => {
  const { finished: r } = fits();
  const never = () => assert.fail('no download');
  const frame = (i: number, patch: object) => ({ ...r, frames: r.frames.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
  const cases: Array<[SignalRecording, RegExp]> = [
    [{ ...r, frames: [] }, /no samples/],
    [{ ...r, sampleRateHz: NaN }, /sample rate/],
    [frame(4, { rawH: NaN }), /Sample 5 is damaged/],
    [frame(9, { timeMs: 0 }), /Sample 10 is out of order/],
  ];
  for (const [bad, why] of cases) {
    for (const format of ['csv', 'json'] as const) {
      const result = exportRecording(bad, format, never);
      assert.ok(!result.ok && result.stage === 'data' && why.test(result.message));
    }
  }
  assert.equal(recordingProblem(r), null);
});

test('export: a file that cannot be made and a download that does not start are failures', () => {
  const { finished: r } = fits();
  const never = () => assert.fail('no download');
  // Real errors of the two writers: a name that is no text, and a number JSON cannot hold.
  const csv = exportRecording({ ...r, markers: [{ timeMs: 0, label: 5 as unknown as string }], name: Object.assign(Object.create(null), { toLowerCase: () => 'x' }) }, 'csv', never);
  assert.ok(!csv.ok && csv.stage === 'file');
  const json = exportRecording({ ...r, offset: 1n as unknown as number }, 'json', never);
  assert.ok(!json.ok && json.stage === 'file');
  const blocked = exportRecording(r, 'csv', () => {
    throw new TypeError('blocked');
  });
  assert.ok(!blocked.ok && blocked.stage === 'download');
});
