import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CALIBRATION } from '../engine/calibration';
import { EogEngine } from '../engine/engine';
import { DEFAULT_FILTER_SETTINGS } from '../engine/types';
import { BluetoothDeviceLike, NpgLiteError, SerialPortLike, openBluetooth, openUsb } from './npgLiteConnection';
import { CounterUnwrapper, NPG_LITE, NpgSample, SerialFrameParser, channelsFromIdentity, parseBleNotification, routeSample } from './npgLiteProtocol';
import { connectionReport } from '../utils/diagnostics';
import { explain } from './useNpgLite';

/**
 * ARTIFICIAL DATA ONLY. Nothing here has seen a board. The bytes are written out by hand from the
 * frame layout in the published firmware (docs/hardware/NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md).
 */
const USB_3CH = Uint8Array.from([0xc7, 0x7c, 0x05, 0x08, 0x00, 0x0f, 0xff, 0x00, 0x00, 0x01]);
const USB_6CH = Uint8Array.from([0xc7, 0x7c, 0xff, 0x08, 0x01, 0x08, 0x02, 0x08, 0x03, 0x08, 0x04, 0x08, 0x05, 0x08, 0x06, 0x01]);
const usb = (counter: number, a = 2048, b = 2048, c = 2048) =>
  Uint8Array.from([0xc7, 0x7c, counter & 255, a >> 8, a & 255, b >> 8, b & 255, c >> 8, c & 255, 0x01]);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const bytes = (s: string) => new TextEncoder().encode(s);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quiet = { onSamples() {}, onLost() {} };
const problem = (p: string) => (e: unknown) => e instanceof NpgLiteError && e.problem === p;

test('parser: example frames give exactly the values that were written', () => {
  assert.deepEqual(new SerialFrameParser(3).push(USB_3CH), [{ counter: 5, channels: [2048, 4095, 0] }]);
  assert.deepEqual(new SerialFrameParser(6).push(USB_6CH), [{ counter: 255, channels: [2049, 2050, 2051, 2052, 2053, 2054] }]);
});

test('parser: impossible values are refused, stretched saturated ones are kept as they are', () => {
  const p = new SerialFrameParser(3);
  const out = p.push(join(usb(1), usb(2, 0xffff), usb(3, NPG_LITE.usbMax), usb(4, NPG_LITE.usbMax + 1), usb(5)));
  assert.deepEqual(out.map((x) => x.counter), [1, 3, 5]);
  assert.equal(out[1].channels[0], 5161);
  assert.equal(p.damagedBytes, 20);
  const ble = (v: number) => Uint8Array.from([0, v >> 8, v & 255, 8, 0, 8, 0]);
  assert.equal(parseBleNotification(ble(4095), 3)!.length, 1);
  assert.equal(parseBleNotification(ble(4096), 3), null);
});

test('parser: a wrong channel count never turns into samples', () => {
  const three = new SerialFrameParser(3);
  const six = new SerialFrameParser(6);
  const sixes = join(...Array.from({ length: 50 }, (_, i) => Uint8Array.from([0xc7, 0x7c, i, ...USB_6CH.slice(3)])));
  assert.equal(three.push(sixes).length, 0);
  assert.equal(six.push(join(...Array.from({ length: 50 }, (_, i) => usb(i)))).length, 0);
  assert.ok(three.damagedBytes > 700);
  assert.equal(parseBleNotification(new Uint8Array(70), 6), null);
  assert.equal(parseBleNotification(new Uint8Array(130), 3), null);
  // Cut off by a small packet size of the link.
  assert.equal(parseBleNotification(new Uint8Array(20), 3), null);
});

test('parser: text before the first frame is not counted as damage, bytes after it are', () => {
  const p = new SerialFrameParser(3);
  assert.equal(p.push(bytes('NPG-LITE-3CH\r\n')).length, 0);
  p.push(usb(1));
  assert.equal(p.damagedBytes, 0);
  p.push(join(Uint8Array.from([9, 9, 9]), usb(2)));
  assert.equal(p.damagedBytes, 3);
});

test('parser: random bytes keep the buffer short and give nothing', () => {
  const p = new SerialFrameParser(3);
  let seed = 7;
  const noise = Uint8Array.from({ length: 200_000 }, () => (seed = (seed * 48271) % 2147483647) & 255);
  let n = 0;
  for (let i = 0; i < noise.length; i += 997) n += p.push(noise.slice(i, i + 997)).length;
  assert.ok(n <= 1, `${n} frames from noise`);
  assert.ok(p.discardedBytes >= noise.length - 9 - n * 10);
  assert.equal(p.push(new Uint8Array(0)).length, 0);
});

test('counter: a repeated sample is not 255 lost ones, after a pause neither', () => {
  const u = new CounterUnwrapper();
  u.next(10, 0);
  assert.equal(u.next(10, 1), 0);
  assert.equal(u.lost, 0);
  assert.equal(u.next(11, 2), 1);
  assert.equal(u.next(11, 2 + 512), 1);
  assert.equal(u.lost, 0, 'the counter shows no loss, whatever the clock says');
});

test('identity: only firmware with a known channel count is accepted', () => {
  assert.equal(channelsFromIdentity('NPG-LITE-8CH'), null);
  assert.equal(channelsFromIdentity('NPG-LITE-16CH'), null);
  assert.equal(channelsFromIdentity('\u0001\u0008NPG-LITE-3CH\r'), 3);
});

/** Artificial port. `answer` gets each command and may return text for the board to send. */
function port(answer: (command: string) => string | null | Promise<never>) {
  let feed!: ReadableStreamDefaultController<Uint8Array>;
  const make = () => new ReadableStream<Uint8Array>({ start: (c) => void (feed = c) });
  const seen: string[] = [];
  const f = {
    seen,
    opened: 0,
    closed: 0,
    send: (b: Uint8Array) => feed.enqueue(b),
    /** What Chrome does after a full buffer: the stream fails, a new one takes over. */
    overflow() {
      const old = feed;
      f.port.readable = make();
      old.error(new Error('BufferOverrunError'));
    },
    pull() {
      f.port.readable = null;
      feed.error(new Error('NetworkError'));
    },
    port: {
      readable: null,
      writable: null,
      async open() {
        f.opened += 1;
        f.port.readable = make();
        f.port.writable = new WritableStream<Uint8Array>({
          async write(chunk) {
            const command = new TextDecoder().decode(chunk).trim();
            seen.push(command);
            const reply = await answer(command);
            if (reply) feed.enqueue(bytes(reply));
          },
        });
      },
      async close() {
        assert.equal(f.port.readable?.locked ?? false, false, 'reader released');
        assert.equal(f.port.writable?.locked ?? false, false, 'writer released');
        f.closed += 1;
      },
      getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    } as SerialPortLike,
  };
  return f;
}
const board = (reply: string) => (c: string) => (c === 'WHORU' ? `${reply}\r\n` : null);

test('USB: start messages before the reply are ignored; what the board reports is passed on', async () => {
  const f = port((c) => (c === 'STOP' ? 'ESP-ROM:esp32c6\r\nboot: ok\r\n' : board('NPG-LITE-6CH')(c)));
  const c = await openUsb(f.port, quiet);
  assert.deepEqual(c.info, { transport: 'usb', name: 'NPG Lite (6 channels, USB)', channelCount: 6, channelsReported: true, usb: { vendorId: 0x303a, productId: 0x1001 } });
  await c.close();
  const old = await openUsb(port(board('NPG-LITE')).port, quiet);
  assert.deepEqual([old.info.channelCount, old.info.channelsReported], [3, false]);
  await old.close();
});

test('USB: unknown firmware, silence, a port that accepts nothing, and cancelling all free the port', async () => {
  const eight = port(board('NPG-LITE-8CH'));
  await assert.rejects(openUsb(eight.port, quiet), problem('firmware'));
  const other = port(() => 'hello\n');
  await assert.rejects(openUsb(other.port, quiet, { identityTimeoutMs: 40 }), /Something was received/);
  const stuck = port(() => new Promise<never>(() => {}));
  await assert.rejects(openUsb(stuck.port, quiet, { identityTimeoutMs: 40 }), problem('no-answer'));
  const abort = new AbortController();
  const slow = port(() => null);
  setTimeout(() => abort.abort(), 20);
  await assert.rejects(openUsb(slow.port, quiet, { signal: abort.signal }), problem('cancelled'));
  for (const f of [eight, other, stuck, slow]) assert.deepEqual([f.opened, f.closed], [1, 1]);
});

test('USB: a port in use, and one without streams', async () => {
  const taken = port(() => null);
  taken.port.open = async () => {
    throw new DOMException('Failed to open serial port.', 'NetworkError');
  };
  await assert.rejects(openUsb(taken.port, quiet), problem('port'));
  const empty = port(() => null);
  empty.port.open = async () => {};
  await assert.rejects(openUsb(empty.port, quiet), problem('port'));
  assert.equal(empty.closed, 1);
});

test('USB: unplugging during the setup fails at once and is not also reported as a lost link', async () => {
  const f = port(() => null);
  const lost: string[] = [];
  setTimeout(f.pull, 10);
  const t = Date.now();
  await assert.rejects(openUsb(f.port, { ...quiet, onLost: (r) => lost.push(r) }), /connection was lost/);
  assert.ok(Date.now() - t < 1000);
  assert.deepEqual([lost, f.closed], [[], 1]);
});

test('USB: a full browser buffer is survived, the gap is counted, nothing is filled in', async () => {
  const f = port(board('NPG-LITE-3CH'));
  const got: NpgSample[] = [];
  const faults: string[] = [];
  const lost: string[] = [];
  const c = await openUsb(f.port, { onSamples: (s) => got.push(...s), onLost: (r) => lost.push(r), onFault: (t) => faults.push(t) }, { clock: () => 0 });
  f.send(join(usb(1), usb(2), usb(3).slice(0, 6)));
  await wait(5);
  f.overflow();
  await wait(5);
  f.send(join(usb(3).slice(6), usb(8, 100), usb(9)));
  await wait(5);
  assert.deepEqual(got.map((s) => s.index), [0, 1, 7, 8]);
  assert.equal(got[2].channels[0], 100);
  assert.deepEqual([faults.length, lost.length], [1, 0]);
  assert.deepEqual(c.stats(), { received: 4, lost: 5, malformed: 10 });
  f.pull();
  await wait(5);
  assert.deepEqual([lost, f.closed], [['The USB connection was lost.'], 1]);
});

test('USB: the same port connects again and starts a fresh count', async () => {
  const f = port(board('NPG-LITE-3CH'));
  for (const run of [1, 2]) {
    const got: NpgSample[] = [];
    const c = await openUsb(f.port, { ...quiet, onSamples: (s) => got.push(...s) });
    f.send(join(usb(200), usb(201)));
    await wait(5);
    assert.deepEqual(got.map((s) => s.index), [0, 1]);
    await c.close();
    assert.deepEqual([f.opened, f.closed], [run, run]);
  }
});

function bluetooth(name: string, missing: string[] = []) {
  const listeners = new Map<string, number>();
  class Counted extends EventTarget {
    value?: DataView;
    addEventListener(...a: Parameters<EventTarget['addEventListener']>) {
      listeners.set(a[0], (listeners.get(a[0]) ?? 0) + 1);
      super.addEventListener(...a);
    }
    removeEventListener(...a: Parameters<EventTarget['removeEventListener']>) {
      listeners.set(a[0], (listeners.get(a[0]) ?? 0) - 1);
      super.removeEventListener(...a);
    }
    startNotifications = async () => {};
    writeValueWithResponse = async () => {};
    emit(b: Uint8Array) {
      this.value = new DataView(b.buffer);
      this.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  }
  const parts: Record<string, Counted> = { [NPG_LITE.dataUuid]: new Counted(), [NPG_LITE.controlUuid]: new Counted(), [NPG_LITE.batteryUuid]: new Counted() };
  const find = <T,>(id: string, what: T): T => {
    if (missing.includes(id)) throw new DOMException(`No match for ${id}.`, 'NotFoundError');
    return what;
  };
  const device = Object.assign(new Counted(), {
    name,
    disconnected: 0,
    gatt: {
      connected: true,
      connect: async () => ({ getPrimaryService: async (s: string) => find(s, { getCharacteristic: async (id: string) => find(id, parts[id]) }) }),
      disconnect: () => void (device.disconnected += 1),
    },
  });
  return { device, like: device as unknown as BluetoothDeviceLike, data: parts[NPG_LITE.dataUuid], control: parts[NPG_LITE.controlUuid], battery: parts[NPG_LITE.batteryUuid], left: () => [...listeners.values()].reduce((a, b) => a + b, 0) };
}

test('Bluetooth: other firmware under the same name or service is named as the cause', async () => {
  for (const id of [NPG_LITE.serviceUuid, NPG_LITE.controlUuid, NPG_LITE.dataUuid]) {
    const b = bluetooth('NPG-IR', [id]);
    await assert.rejects(openBluetooth(b.like, quiet), problem('firmware'));
    assert.deepEqual([b.device.disconnected, b.left()], [1, 0]);
  }
});

test('Bluetooth: listeners are removed after closing and after a loss; impossible battery values are ignored', async () => {
  for (const how of ['close', 'loss']) {
    const b = bluetooth('NPG-Lite-3CH:00:01');
    const battery: number[] = [];
    const got: NpgSample[] = [];
    const lost: string[] = [];
    const c = await openBluetooth(b.like, { onSamples: (s) => got.push(...s), onBattery: (p) => battery.push(p), onLost: (r) => lost.push(r) });
    b.battery.emit(Uint8Array.from([255]));
    b.battery.emit(Uint8Array.from([55]));
    b.data.emit(new Uint8Array(0));
    b.data.emit(Uint8Array.from([0, 8, 0, 8, 1, 8, 2]));
    if (how === 'close') await c.close();
    else b.device.dispatchEvent(new Event('gattserverdisconnected'));
    b.data.emit(Uint8Array.from([1, 8, 0, 8, 1, 8, 2]));
    assert.deepEqual([battery, got.length, b.left(), lost.length], [[55], 1, 0, how === 'close' ? 0 : 1]);
    assert.deepEqual(c.stats(), { received: 1, lost: 0, malformed: 1 });
  }
});

test('Bluetooth: a link that breaks during the setup is one plain failure', async () => {
  const b = bluetooth('NPG-Lite-3CH:00:01');
  const lost: string[] = [];
  b.control.writeValueWithResponse = async () => {
    b.device.dispatchEvent(new Event('gattserverdisconnected'));
    throw new DOMException('GATT operation failed for unknown reason.', 'NotSupportedError');
  };
  await assert.rejects(openBluetooth(b.like, { ...quiet, onLost: (r) => lost.push(r) }), /lost while it was being set up/);
  assert.deepEqual([lost, b.left()], [[], 0]);
});

test('failures: a refused permission is told apart from a missing adapter and other faults', () => {
  assert.equal(explain(new DOMException('x', 'SecurityError'), 'usb').problem, 'permission');
  assert.equal(explain(new DOMException('User denied the browser permission to scan for Bluetooth devices.', 'NotFoundError'), 'bluetooth').problem, 'permission');
  assert.deepEqual(explain(new DOMException('Bluetooth adapter not available.', 'NotFoundError'), 'bluetooth'), { error: 'Bluetooth adapter not available.', problem: null });
});

test('pipeline: device values reach the signal unchanged, with the time of their counter and the label LIVE', async () => {
  const f = port(board('NPG-LITE-3CH'));
  const engine = new EogEngine();
  let push: ReturnType<EogEngine['useLive']> | null = null;
  const routing = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
  assert.equal(engine.getSnapshot().source.kind, 'SIMULATED');
  const c = await openUsb(f.port, {
    onLost() {},
    onSamples(samples) {
      push ??= engine.useLive({ label: 'NPG Lite', unit: 'counts', sampleRateHz: NPG_LITE.sampleRateHz, offset: NPG_LITE.adcMid, rails: { min: NPG_LITE.adcMin, max: NPG_LITE.adcMax } });
      push(samples.map((s) => routeSample(s, routing)));
    },
  }, { clock: () => 0 });
  assert.equal(engine.getSnapshot().source.kind, 'SIMULATED', 'connected is not yet live');
  f.send(join(usb(0, 2100, 1900), usb(1, 2101, 1901), usb(2, 0xffff, 0xffff), usb(3, 2103, 1903)));
  await wait(5);
  const got = engine.recent(10_000);
  assert.equal(engine.getSnapshot().source.kind, 'LIVE');
  assert.deepEqual(got.map((s) => s.timeMs), [0, 2, 6]);
  assert.deepEqual(got.map((s) => [s.rawH, s.rawV]), [[2100, 1900], [2101, 1901], [2103, 1903]]);
  assert.equal(c.stats().lost, 1, 'the damaged sample is missing, not replaced');
  await c.close();
});

test('USB: what an unknown board said is kept, without control characters', async () => {
  const f = port((c) => (c === 'WHORU' ? 'demo\u0007 v2\r\n' : null));
  await assert.rejects(openUsb(f.port, quiet, { identityTimeoutMs: 40 }), (e) => e instanceof NpgLiteError && e.received === 'demo v2');
  await assert.rejects(openUsb(port(() => null).port, quiet, { identityTimeoutMs: 40 }), (e) => e instanceof NpgLiteError && e.received === null);
});

test('USB: the reply and the first bytes are kept after the connection has ended', async () => {
  const f = port(board('NPG-LITE-3CH'));
  const c = await openUsb(f.port, quiet);
  f.send(join(...Array.from({ length: 20 }, (_, i) => usb(i + 1))));
  await wait(5);
  f.pull();
  await wait(5);
  const { reply, firstBytes } = c.evidence!();
  assert.equal(reply, 'NPG-LITE-3CH');
  assert.equal(firstBytes.split(' ').length, 64);
  assert.ok(firstBytes.startsWith('C7 7C 01 08 00'));
  assert.equal(c.stats().received, 20);
});

test('connection report: names its limits and turns times into text', () => {
  const r = JSON.parse(connectionReport({ state: 'Disconnected', attempts: [{ startedAt: 0, connectedAt: null, firstSampleAt: null, lastSampleAt: null, endedAt: 1000 }], log: [{ at: 0, tone: 'info', text: 'x' }] }, {}, 2000));
  assert.deepEqual([r.createdAt, r.attempts[0].startedAt, r.attempts[0].connectedAt, r.log[0].at], ['1970-01-01T00:00:02.000Z', '1970-01-01T00:00:00.000Z', null, '1970-01-01T00:00:00.000Z']);
  assert.equal(r.limits.length, 3);
});

// --- Late is not lost --------------------------------------------------------------------------

/** Sends samples `from`..`to` in packets of ten. Each packet is processed at `at(time it was made)`. */
function deliver(u: CounterUnwrapper, from: number, to: number, at: (madeMs: number) => number, keep: (n: number) => boolean = () => true) {
  let index = -1;
  for (let n = from; n < to; n++) if (keep(n)) index = u.next(n % 256, at(Math.floor(n / 10) * 20 + 20));
  return index;
}

test('counter: samples that are only processed late are never counted as lost', () => {
  for (const pause of [100, 390, 450, 512, 600, 1000, 1500, 3000]) {
    const u = new CounterUnwrapper();
    const end = 1000 + pause;
    const last = deliver(u, 0, 4000, (made) => (made > 1000 && made < end ? end : made));
    assert.deepEqual([u.lost, last, u.suspected], [0, 3999, 0], `page busy for ${pause} ms`);
  }
});

/** The page works off `chunk` samples in `ms` at best, and stands still from `from` to `to`. Nothing is lost. */
function slowPage(u: CounterUnwrapper, samples: number, chunk: number, cost: (n: number) => number, from = 1000, to = 2000) {
  let free = 0;
  let last = -1;
  for (let n = 0; n < samples; n += chunk) {
    const made = (n + chunk) * 2;
    free = Math.max(made, free + cost(n));
    if (made > from && free < to) free = to;
    for (let k = 0; k < chunk; k++) last = u.next((n + k) % 256, free);
  }
  return last;
}

test('counter: a page that catches up slowly after a freeze has not lost anything either', () => {
  for (const ms of [1, 5, 10, 15, 17, 18, 19, 19.5, 19.9]) {
    const u = new CounterUnwrapper();
    assert.deepEqual([slowPage(u, 60_000, 10, () => ms), u.lost], [59_999, 0], `10 samples in ${ms} ms`);
  }
});

test('counter: whatever the page does with its time, complete data never counts as lost', () => {
  // A fixed sequence, so that a failure can be repeated.
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 300; run++) {
    const u = new CounterUnwrapper();
    const chunk = 1 + Math.floor(random() * 60);
    const usual = random() * chunk * 2.2;
    const samples = chunk * 400;
    const last = slowPage(u, samples, chunk, () => (random() < 0.02 ? random() * 3000 : usual * random() * 2), 500, 500 + random() * 5000);
    assert.deepEqual([u.lost, last], [0, samples - 1], `run ${run}`);
  }
});

test('counter: an hour of data with a freeze every minute, and three samples really missing', () => {
  const u = new CounterUnwrapper();
  const last = deliver(u, 0, 1_800_000, (made) => (made % 60_000 < 900 ? made - (made % 60_000) + 900 : made), (n) => ![1000, 900_000, 1_700_001].includes(n));
  assert.deepEqual([u.lost, last], [3, 1_799_999]);
});

test('counter: a sample repeated after a freeze is not 255 lost ones, but the signal starts afresh', () => {
  const u = new CounterUnwrapper();
  deliver(u, 0, 500, (made) => made);
  assert.equal(u.next(499 % 256, 1600), 499);
  assert.equal(u.lost, 0);
  assert.equal(u.next(500 % 256, 1602), 500);
  assert.deepEqual([u.lost, u.afterPause], [0, true]);
  u.next(501 % 256, 1604);
  assert.equal(u.afterPause, false);
});

test('counter: samples it skipped are counted exactly; whole turns it cannot show are only suspected', () => {
  // [really gone, shown by the counter, suspected from the time]
  for (const [gone, shown, suspected] of [[1, 1, 0], [10, 10, 0], [200, 200, 0], [254, 254, 0], [256, 0, 256], [257, 1, 256], [300, 44, 256], [512, 0, 512], [600, 88, 512], [768, 0, 768], [1300, 20, 1280]]) {
    const u = new CounterUnwrapper();
    const last = deliver(u, 0, 4000, (made) => made, (n) => n < 500 || n >= 500 + gone);
    assert.deepEqual([u.lost, u.suspected, last], [shown, suspected, 3999 - gone + shown], `${gone} samples gone`);
  }
  // Exactly 255: the same counter comes again, which looks like a repeated sample.
  const u = new CounterUnwrapper();
  deliver(u, 0, 4000, (made) => made, (n) => n < 500 || n >= 755);
  assert.deepEqual([u.lost, u.suspected], [0, 256]);
});

test('counter: a pause in which some samples are late and others lost', () => {
  const u = new CounterUnwrapper();
  // The page is busy from 1.0 s to 2.6 s. The buffer keeps the first 400 samples of it, the next 400 are gone.
  const last = deliver(u, 0, 4000, (made) => (made > 1000 && made < 2600 ? 2600 : made), (n) => n < 900 || n >= 1300);
  assert.deepEqual([u.lost, u.suspected, last], [144, 256, 3999 - 256]);
});

test('counter: a loss is not claimed before it is certain, and pauses one after another do not add up', () => {
  const u = new CounterUnwrapper();
  deliver(u, 0, 500, (made) => made);
  u.next(500 % 256, 2200);
  assert.equal(u.lost, 0, 'the rest may still be on its way');
  assert.equal(u.afterPause, true);
  const many = new CounterUnwrapper();
  // Busy for 600 ms out of every 700 ms.
  deliver(many, 0, 10_000, (made) => (made % 700 < 600 ? made - (made % 700) + 600 : made));
  assert.equal(many.lost, 0);
});

test('counter: a board that runs a little faster or slower loses nothing by it', () => {
  for (const rate of [250, 485, 515, 1000]) {
    const u = new CounterUnwrapper();
    for (let n = 0; n < rate * 60; n++) u.next(n % 256, (n * 1000) / rate);
    assert.equal(u.lost, 0, `${rate} per second`);
  }
});

test('counter: out-of-order samples are not a loss of 250, and give back the one they were missed for', () => {
  const u = new CounterUnwrapper();
  assert.deepEqual([254, 255, 1].map((c, i) => u.next(c, i * 2)), [0, 1, 3]);
  assert.equal(u.lost, 1);
  assert.equal(u.next(0, 6), 2, 'the passed-over sample arrives after all');
  assert.equal(u.lost, 0);
  assert.equal(u.next(0, 8), 2, 'and once more');
  assert.equal(u.next(255, 10), 1, 'an old one that was not missing');
  assert.equal(u.lost, 0);
  assert.equal(u.next(2, 12), 4, 'then it goes on');
  assert.equal(u.lost, 0);
  // Something that keeps counting from there is not out of order.
  for (let i = 0; i < 40; i++) u.next((200 + i) % 256, 14 + i * 2);
  assert.equal(u.next(240, 94), 4 + 238);
});

test('USB: late, repeated, out-of-order and lost samples are told apart in the statistics', async () => {
  let now = 0;
  const f = port(board('NPG-LITE-3CH'));
  const got: NpgSample[] = [];
  const said: string[] = [];
  const c = await openUsb(f.port, { ...quiet, onSamples: (s) => got.push(...s), onFault: (t) => said.push(t) }, { clock: () => now });
  const send = async (...counters: number[]) => {
    f.send(join(...counters.map((n) => usb(n, 2000 + (n % 50)))));
    await wait(0);
  };
  const steady = async (from: number, to: number) => {
    for (let n = from; n < to; n += 10) {
      now += 20;
      await send(...Array.from({ length: 10 }, (_, i) => n + i));
    }
  };
  await steady(0, 200);
  // The page is busy for a second; all 500 samples wait in the buffer.
  now += 1000;
  await send(...Array.from({ length: 500 }, (_, i) => 200 + i));
  await steady(700, 1000);
  assert.deepEqual(c.stats(), { received: 1000, lost: 0, malformed: 0 });
  assert.deepEqual(got.filter((s) => s.afterPause).map((s) => s.index), [200]);
  now += 2;
  await send(1000, 1000, 1002, 1001, 1003);
  assert.deepEqual(c.stats(), { received: 1003, lost: 0, malformed: 2 }, 'both arrived but cannot be used');
  // Now 200 samples are really gone.
  now += 400;
  await steady(1204, 1604);
  assert.deepEqual(c.stats(), { received: 1403, lost: 200, malformed: 2 });
  assert.deepEqual(said, [], 'nothing is left unexplained');
  // And 600, of which the counter shows 88. The rest is said in words, once, and not counted.
  now += 1200;
  await steady(2204, 2804);
  assert.deepEqual(c.stats(), { received: 2003, lost: 288, malformed: 2 });
  assert.equal(said.length, 1);
  assert.match(said[0], /About 512 samples may be missing, or this page was busy.*not counted as lost/);
  assert.ok(got.every((s, i) => i === 0 || s.index > got[i - 1].index), 'time only goes forward');
  assert.equal(got.at(-1)!.index, 2803 - 512);
  await c.close();
});

test('pipeline: a long pause starts recognition afresh without reporting missing samples', () => {
  const engine = new EogEngine();
  const routing = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
  const push = engine.useLive({ label: 'x', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: null, channels: routing });
  const feed = (from: number, to: number, height: (n: number) => number, pausedAt = -1) => {
    for (let index = from; index < to; index++) {
      push([routeSample({ index, channels: [2048 + (index % 5), 2048 + (index % 7) + Math.round(height(index)), 0], ...(index === pausedAt ? { afterPause: true as const } : {}) }, routing)]);
    }
  };
  const blink = (n: number) => 320 * Math.exp(-(((n - 1200) / 40) ** 2));
  // The pause falls into the middle of a blink: half of it must not be judged as a movement.
  feed(0, 2500, blink, 1200);
  assert.deepEqual(engine.getSnapshot().log.filter((l) => l.gesture === 'blink'), []);
  assert.equal(engine.getSnapshot().quality.lossRatio, 0);
  feed(2500, 5000, (n) => blink(n - 2000));
  assert.deepEqual(engine.getSnapshot().log.map((l) => l.gesture), ['blink'], 'afterwards it works as before');
});

test('late data: a movement that arrives long after it was made is not used, and a delay is part of its age', async () => {
  let now = 0;
  const b = bluetooth('NPG-Lite-3CH:00:01');
  const routing = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
  const engine = new EogEngine();
  engine.setCalibration({ name: 'T', origin: 'LIVE', thresholds: DEFAULT_CALIBRATION.thresholds, conditions: { sampleRateHz: 500, unit: 'counts', filters: DEFAULT_FILTER_SETTINGS, channels: routing } });
  const push = engine.useLive({ label: 'T', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels: routing });
  engine.setArmed(true);
  /** What the app was told, and how old it was then. */
  const used: Array<{ command: string; ageMs: number; at: number }> = [];
  engine.onCommand((command, { ageMs }) => void used.push({ command, ageMs, at: now }));
  const c = await openBluetooth(b.like, { ...quiet, onSamples: (s) => push(s.map((x) => routeSample(x, routing))) }, () => now);

  let n = 0;
  /** The board measures for `ms` without a break. When `late`, all of it arrives together at the end. */
  const board = (ms: number, looks: Array<[at: number, side: number]> = [], late = false) => {
    if (late) now += ms;
    for (let t = 0; t < ms; t += 20) {
      if (!late) now += 20;
      const block: number[] = [];
      for (let i = 0; i < 10; i++, n++) {
        const h = Math.round(2048 + (n % 5) + looks.reduce((sum, [at, side]) => sum + side * 220 * Math.exp(-(((t + i * 2 - at) / 130) ** 2)), 0));
        block.push(n & 255, h >> 8, h & 255, 8, n % 7, 8, 0);
      }
      b.data.emit(Uint8Array.from(block));
    }
  };
  const taken = () => used.splice(0).map((u) => u.command);
  const note = () => engine.getSnapshot().last?.note;

  board(3000, [[2000, 1]]);
  const usualAge = used[0].ageMs;
  assert.deepEqual(taken(), ['right']);

  // Five seconds arrive at once. The look at their start is more than three seconds old by then.
  board(5000, [[1200, 1]], true);
  assert.deepEqual(taken(), []);
  assert.match(note()!, /^This movement arrived 3\.\d s late, so it was not used\.$/);
  board(3000, [[1500, -1]]);
  assert.deepEqual(taken(), ['left'], 'what comes after that is new again');

  // A short delay does not stop a movement, but the app is told how old it really is.
  board(1700, [[1100, 1]], true);
  assert.equal(used.length, 1);
  const lateBy = used[0].ageMs - usualAge;
  assert.ok(lateBy > 150 && lateBy < 350, `told as ${Math.round(lateBy)} ms older than usual`);
  assert.deepEqual(taken(), ['right']);

  // Two looks in one late bundle: the second was made before the first could have any effect.
  board(2000);
  board(2200, [[1000, 1], [1700, -1]], true);
  assert.deepEqual(taken(), ['right']);
  assert.equal(note(), 'Too soon after the previous command.');

  // Three seconds that never arrive are lost, not late. Afterwards everything works as usual.
  board(2000);
  now += 3000;
  n += 1500;
  board(3000, [[1500, 1]]);
  assert.deepEqual(taken(), ['right']);
  await c.close();
});
