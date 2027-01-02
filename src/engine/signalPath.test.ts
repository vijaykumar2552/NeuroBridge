/**
 * One made-up signal through the whole path: bytes as the board sends them, samples, picture, recording, file, replay.
 * Every step is compared with what was put in. ARTIFICIAL DATA ONLY: this shows that the program loses and changes
 * nothing. It says nothing about a real board, about electrodes or about eyes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openUsb, SerialPortLike } from '../device/npgLiteConnection';
import { NpgSample, routeSample } from '../device/npgLiteProtocol';
import { SignalView } from '../dsp/signalView';
import { parseRecordingCsv, PAUSE_MARK, recordingToCsv, SignalRecording } from './recording';
import { EogEngine } from './engine';

const RATE = 500;
const ROUTING = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
let seed = 11;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const code = (v: number) => Math.max(0, Math.min(4095, Math.round(v)));
const sine = (hz: number, size: number) => (n: number) => code(2048 + size * Math.sin((2 * Math.PI * hz * n) / RATE));

/** Signals with a known answer. */
const SIGNALS: Record<string, (n: number) => number> = {
  sine: sine(7, 600),
  square: (n) => (n % 250 < 125 ? 1500 : 2600),
  impulse: (n) => (n % 500 === 250 ? 3000 : 2048),
  step: (n) => (n < 1500 ? 2048 : 2700),
  drift: (n) => code(1500 + n * 0.3),
  several: (n) => code(2048 + 300 * Math.sin((2 * Math.PI * 1.5 * n) / RATE) + 150 * Math.sin((2 * Math.PI * 12 * n) / RATE) + 60 * Math.sin((2 * Math.PI * 50 * n) / RATE)),
  noise: () => code(2048 + 400 * (random() - 0.5)),
  clipped: (n) => code(2048 + 3000 * Math.sin((2 * Math.PI * 2 * n) / RATE)),
  flat: () => 2048,
};

const frame = (n: number, values: number[]) => [0xc7, 0x7c, n & 255, ...values.flatMap((v) => [v >> 8, v & 255]), 0x01];

/** A board at the end of a made-up cable. The clock runs with the samples. */
async function link(channels: 3 | 6 = 3) {
  let feed!: ReadableStreamDefaultController<Uint8Array>;
  const clock = { now: 0 };
  const port = {
    readable: null,
    writable: null,
    async open() {
      port.readable = new ReadableStream<Uint8Array>({ start: (c) => void (feed = c) });
      port.writable = new WritableStream<Uint8Array>({ write: (b) => void (new TextDecoder().decode(b).trim() === 'WHORU' && feed.enqueue(new TextEncoder().encode(`NPG-LITE-${channels}CH\r\n`))) });
    },
    async close() {},
  } as SerialPortLike;
  const engine = new EogEngine();
  const samples: NpgSample[] = [];
  const push = engine.useLive({ label: 'made-up board', unit: 'counts', sampleRateHz: RATE, offset: 2048, rails: { min: 0, max: 4095 }, channels: ROUTING });
  const connection = await openUsb(
    port,
    {
      onLost() {},
      onSamples(list) {
        samples.push(...list);
        push(list.map((s) => ({ ...routeSample(s, ROUTING), inputs: s.channels })));
      },
    },
    { clock: () => clock.now }
  );
  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  };
  return {
    engine,
    samples,
    connection,
    clock,
    /** Sends bytes in pieces of any size, as a cable does. */
    async send(bytes: number[], pieces = true) {
      const all = Uint8Array.from(bytes);
      for (let i = 0; i < all.length; ) {
        const size = pieces ? 1 + Math.floor(random() * 90) : all.length;
        feed.enqueue(all.slice(i, i + size));
        i += size;
      }
      await settle();
    },
  };
}
const run = (from: number, to: number, values: (n: number) => number[]) => Array.from({ length: to - from }, (_, i) => frame(from + i, values(from + i))).flat();

async function replayed(r: SignalRecording) {
  const engine = new EogEngine();
  engine.useRecording(r);
  for (let i = 0; i < 200 && !engine.getSnapshot().replay?.finished; i++) engine.tick(1000);
  return engine;
}

describe('the whole path of a signal', () => {
  for (const [name, signal] of Object.entries(SIGNALS)) {
    it(`${name}: every number, every time and every channel arrives as it was sent`, async () => {
      const total = 3000;
      const sent = Array.from({ length: total }, (_, n) => [signal(n), (n * 7) % 4096, 4095 - (n % 4096)]);
      const l = await link();
      l.engine.startRecording();
      for (let n = 0; n < total; n += 50) {
        l.clock.now = (n + 50) * 2;
        await l.send(run(n, n + 50, (k) => sent[k]));
      }
      const { history } = l.engine;
      assert.equal(history.length, total);
      assert.deepEqual([history.missing, history.unknownPauses, history.rejected, history.invalid], [0, 0, 0, 0]);
      for (let n = 0; n < total; n++) {
        assert.equal(history.timeAt(n), (n * 1000) / RATE);
        for (let c = 0; c < 3; c++) assert.equal(history.valueAt(c, n), sent[n][c]);
      }
      // The picture filters a copy.
      const look = new SignalView(l.engine).look();
      assert.equal(look.filtered.valueAt(0, total - 1) === sent[total - 1][0], false);
      assert.equal(history.valueAt(0, total - 1), sent[total - 1][0]);

      const r = l.engine.stopRecording()!;
      assert.deepEqual(r.frames.map((f) => [f.rawH, f.rawV]), sent.map((s) => s.slice(0, 2)));
      assert.deepEqual([r.frames.at(-1)!.timeMs, r.sampleRateHz, r.unit, r.origin], [((total - 1) * 1000) / RATE, RATE, 'counts', 'LIVE']);
      const opened = parseRecordingCsv(recordingToCsv(r));
      assert.ok(opened.ok);
      assert.deepEqual(opened.warnings, []);
      assert.deepEqual(opened.recording.frames.map((f) => [f.timeMs, f.rawH, f.rawV]), r.frames.map((f) => [f.timeMs, f.rawH, f.rawV]));
      const again = (await replayed(opened.recording)).recent(6000);
      assert.equal(again.length, total);
      again.forEach((s, n) => {
        assert.equal(s.rawH, sent[n][0]);
        assert.equal(s.h, r.frames[n].h, `filtered sample ${n}`);
        assert.equal(s.v, r.frames[n].v);
      });
    });
  }

  it('six channels keep their order, and the counter may turn over as often as it likes', async () => {
    const l = await link(6);
    for (let n = 0; n < 2000; n += 50) {
      l.clock.now = (n + 50) * 2;
      await l.send(run(n, n + 50, (k) => [0, 1, 2, 3, 4, 5].map((c) => c * 600 + (k % 500))));
    }
    assert.equal(l.engine.history.channelCount, 6);
    for (let n = 0; n < 2000; n++) for (let c = 0; c < 6; c++) assert.equal(l.engine.history.valueAt(c, n), c * 600 + (n % 500));
    assert.deepEqual([l.connection.stats().lost, l.connection.traffic!().jumps], [0, 0]);
  });

  it('missing, repeated, late and damaged packets are counted apart; the hole stays open up to the file and the replay', async () => {
    const l = await link();
    const value = SIGNALS.several;
    const at = (n: number) => frame(n, [value(n), n % 4096, 0]);
    l.engine.startRecording();
    const steady = async (from: number, to: number) => {
      for (let n = from; n < to; n += 40) {
        l.clock.now = (n + 40) * 2;
        await l.send(run(n, n + 40, (k) => [value(k), k % 4096, 0]));
      }
    };
    await steady(0, 1000);
    l.clock.now = 2100;
    const damaged = at(1030);
    damaged[9] = 0x55;
    // 1000 to 1004, 1004 again, 1006 before 1005, 1030 with a damaged end, then 30 that never come.
    await l.send([...[1000, 1001, 1002, 1003, 1004, 1004, 1006, 1005].flatMap(at), ...run(1007, 1030, (n) => [value(n), n % 4096, 0]), ...damaged, ...run(1031, 1050, (n) => [value(n), n % 4096, 0])]);
    await steady(1080, 2000);
    const t = l.connection.traffic!();
    assert.deepEqual([t.repeated, t.late, t.jumps, t.pauses, t.unreadable, l.connection.stats().lost], [2, 1, 3, 0, 10, 31]);
    assert.equal(t.packets, 2000 - 31 + 1);
    const { history } = l.engine;
    // 1005 did arrive, but after 1006. It cannot be used any more, so its place is open as well.
    assert.equal(history.missing, 32);
    const r = l.engine.stopRecording()!;
    assert.equal(r.frames.length, 2000 - 32);
    assert.ok(r.frames.every((f) => f.rawV === Math.round(f.timeMs / 2) % 4096), 'every number has kept its own time');
    assert.deepEqual(r.markers.filter((m) => m.label.startsWith('break')), [
      { timeMs: 2012, label: 'break: 1 sample missing' },
      { timeMs: 2062, label: 'break: 1 sample missing' },
      { timeMs: 2160, label: 'break: 30 samples missing' },
    ]);
    const opened = parseRecordingCsv(recordingToCsv(r));
    assert.ok(opened.ok);
    assert.match(opened.warnings.join(' '), /32 samples are missing in 3 places\. They are left open\./);
    const again = await replayed(opened.recording);
    assert.equal(again.history.missing, 32);
    again.recent(4000).forEach((s, i) => assert.equal(s.h, r.frames[i].h));
  });

  it('a silence that the counter cannot measure gets no number, is noted in the recording, and replays exactly alike', async () => {
    const l = await link();
    const value = SIGNALS.sine;
    l.engine.startRecording();
    l.clock.now = 2000;
    await l.send(run(0, 1000, (n) => [value(n), value(n + 30), 0]));
    l.clock.now = 9000;
    await l.send(run(1000, 2000, (n) => [value(n + 77), value(n), 0]));
    const { history } = l.engine;
    assert.deepEqual([history.missing, history.unknownPauses, l.connection.traffic!().pauses, l.connection.stats().lost], [0, 1, 1, 0]);
    assert.ok(history.isUnknownPauseBefore(1000) && history.isBreakBefore(1000) && !history.isBreakBefore(1001));
    assert.equal(history.missingBefore(1000), 0);
    const r = l.engine.stopRecording()!;
    assert.deepEqual(r.markers, [{ timeMs: 2000, label: PAUSE_MARK }]);
    for (const kept of [r, (parseRecordingCsv(recordingToCsv(r)) as { recording: SignalRecording }).recording]) {
      const again = await replayed(kept);
      assert.equal(again.history.unknownPauses, 1);
      again.recent(4000).forEach((s, i) => assert.equal(s.h, r.frames[i].h, `sample ${i}`));
    }
    // Without the note the filters would run through the break.
    const unmarked = (await replayed({ ...r, markers: [] })).recent(4000);
    assert.ok(Math.max(...unmarked.map((s, i) => Math.abs(s.h - r.frames[i].h!))) > 50);
  });

  it('a new connection starts a new signal, and nothing of the old one gets into it', async () => {
    const one = await link();
    await one.send(run(0, 300, () => [1, 2, 3]));
    const old = one.engine.history;
    const push = one.engine.useLive({ label: 'again', unit: 'counts', sampleRateHz: RATE, offset: 2048, rails: null, channels: ROUTING });
    await one.send(run(300, 600, () => [1, 2, 3]));
    push([{ timeMs: 0, h: 9, v: 9, inputs: [9, 9, 9] }]);
    assert.deepEqual([old.length, one.engine.history.length, one.engine.history.valueAt(0, 0)], [300, 1, 9]);
  });
});
