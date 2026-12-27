import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CounterUnwrapper,
  NPG_LITE,
  NpgSample,
  SerialFrameParser,
  channelsFromIdentity,
  parseBleNotification,
  routeSample,
} from './npgLiteProtocol';
import { BluetoothDeviceLike, SerialPortLike, openBluetooth, openUsb } from './npgLiteConnection';

/** All byte streams here are synthetic, built from the published frame layout. */
const frame = (counter: number, channels: number[]) =>
  Uint8Array.from([0xc7, 0x7c, counter & 255, ...channels.flatMap((c) => [c >> 8, c & 255]), 0x01]);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

test('serial frames decode identically however the bytes are split', () => {
  const stream = join(...Array.from({ length: 40 }, (_, i) => frame(i, [i * 100, 4095 - i, 0xc77c & 0xfff])));
  for (const size of [1, 2, 3, 7, 10, 11, 64, stream.length]) {
    const parser = new SerialFrameParser(3);
    const out = [];
    for (let i = 0; i < stream.length; i += size) out.push(...parser.push(stream.slice(i, i + size)));
    assert.equal(out.length, 40, `chunk size ${size}`);
    assert.deepEqual(out[3], { counter: 3, channels: [300, 4092, 0x77c] });
    assert.equal(parser.discardedBytes, 0);
  }
});

test('serial parser recovers after garbage, a cut frame and sync bytes inside data', () => {
  const parser = new SerialFrameParser(3);
  const cut = frame(9, [1, 2, 3]).slice(0, 5);
  const out = parser.push(join(Uint8Array.from([1, 0xc7, 0x55]), frame(1, [0xc7c, 5, 6]), cut, frame(2, [7, 8, 9]), frame(3, [10, 11, 12])));
  assert.deepEqual(out.map((p) => p.counter), [1, 2, 3]);
  assert.equal(parser.discardedBytes, 3 + cut.length);
});

test('six-channel frames and Bluetooth blocks', () => {
  assert.deepEqual(new SerialFrameParser(6).push(frame(5, [1, 2, 3, 4, 5, 6]))[0].channels, [1, 2, 3, 4, 5, 6]);
  const sample = (c: number) => Uint8Array.from([c, 0x0f, 0xff, 0x08, 0x00, 0, 1]);
  const block = join(...Array.from({ length: 10 }, (_, i) => sample(250 + i)));
  const packets = parseBleNotification(block, 3)!;
  assert.equal(packets.length, 10);
  assert.deepEqual(packets[0], { counter: 250, channels: [4095, 2048, 1] });
  assert.equal(packets[9].counter, 3);
  assert.equal(parseBleNotification(block.slice(1), 3), null);
  assert.equal(parseBleNotification(new Uint8Array(0), 3), null);
});

test('counter unwraps over 255, counts what it skipped and only suspects gaps longer than one turn', () => {
  const u = new CounterUnwrapper();
  assert.equal(u.next(254, 0), 0);
  assert.equal(u.next(255, 2), 1);
  assert.equal(u.next(0, 4), 2);
  assert.equal(u.next(3, 10), 5);
  assert.equal(u.lost, 2);
  // 600 samples (1.2 s) gone: the counter shows 87 of them. Time alone hints at the other 512,
  // and a busy page would look the same, so they are suspected and not counted.
  u.next((3 + 600) % 256, 10 + 1200);
  assert.equal(u.lost, 2 + 87);
  for (let i = 1; i <= 130; i++) u.next((3 + 600 + i) % 256, 10 + 1200 + i * 2);
  assert.equal(u.next((3 + 731) % 256, 10 + 1462), 5 + 731 - 512);
  assert.deepEqual([u.lost, u.suspected], [2 + 87, 512]);
});

test('identity replies', () => {
  assert.equal(channelsFromIdentity('NPG-LITE-3CH'), 3);
  assert.equal(channelsFromIdentity('NPG-LITE-6CH\r'), 6);
  assert.equal(channelsFromIdentity('NPG-LITE'), 3);
  assert.equal(channelsFromIdentity('UNO-R4'), null);
});

function fakePort(reply: string | null) {
  const written: string[] = [];
  let feed!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const port: SerialPortLike = {
    readable: new ReadableStream<Uint8Array>({ start: (c) => void (feed = c) }),
    writable: new WritableStream<Uint8Array>({
      write(chunk) {
        const command = new TextDecoder().decode(chunk).trim();
        written.push(command);
        if (command === 'WHORU' && reply) feed.enqueue(new TextEncoder().encode(reply));
      },
    }),
    open: async (o) => assert.equal(o.baudRate, 230400),
    close: async () => void (closed = true),
  };
  return { port, written, send: (b: Uint8Array) => feed.enqueue(b), drop: () => feed.error(new Error('gone')), isClosed: () => closed };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

test('USB connection identifies the board, streams, stops and closes', async () => {
  const f = fakePort('NPG-LITE-6CH\r\n');
  const got: NpgSample[] = [];
  const lost: string[] = [];
  const c = await openUsb(f.port, { onSamples: (s) => got.push(...s), onLost: (r) => lost.push(r) });
  assert.equal(c.info.channelCount, 6);
  f.send(join(frame(0, [1, 2, 3, 4, 5, 6]), frame(1, [1, 2, 3, 4, 5, 7])));
  await settle();
  assert.deepEqual(got.map((s) => s.index), [0, 1]);
  await c.close();
  assert.deepEqual(f.written, ['STOP', 'WHORU', 'START', 'STOP']);
  assert.equal(f.isClosed(), true);
  assert.deepEqual(lost, []);
});

test('USB: a silent port is refused, and an unplugged cable is reported once', async () => {
  const silent = fakePort(null);
  await assert.rejects(openUsb(silent.port, { onSamples() {}, onLost() {} }, { identityTimeoutMs: 30 }), /No NPG Lite answered/);
  assert.equal(silent.isClosed(), true);

  const f = fakePort('NPG-LITE-3CH\n');
  const lost: string[] = [];
  await openUsb(f.port, { onSamples() {}, onLost: (r) => lost.push(r) });
  f.drop();
  await settle();
  assert.equal(lost.length, 1);
});

function fakeBluetooth(name: string, withBattery: boolean) {
  const order: string[] = [];
  class Characteristic extends EventTarget {
    value?: DataView;
    constructor(readonly id: string) {
      super();
    }
    async startNotifications() {
      order.push(`notify:${this.id}`);
    }
    async writeValueWithResponse(v: Uint8Array) {
      order.push(new TextDecoder().decode(v));
    }
    emit(bytes: Uint8Array) {
      this.value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      this.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  }
  const data = new Characteristic('data');
  const battery = new Characteristic('battery');
  const control = new Characteristic('control');
  const device = Object.assign(new EventTarget(), {
    name,
    gatt: {
      connected: true,
      disconnect() {
        order.push('disconnect');
        device.dispatchEvent(new Event('gattserverdisconnected'));
      },
      async connect() {
        return {
          async getPrimaryService(uuid: string) {
            assert.equal(uuid, NPG_LITE.serviceUuid);
            return {
              async getCharacteristic(id: string) {
                if (id === NPG_LITE.dataUuid) return data;
                if (id === NPG_LITE.controlUuid) return control;
                if (id === NPG_LITE.batteryUuid && withBattery) return battery;
                throw new Error('not found');
              },
            };
          },
        };
      },
    },
  });
  return { device: device as BluetoothDeviceLike, data, battery, order };
}

test('Bluetooth subscribes before starting, reads battery and reports a lost link once', async () => {
  const f = fakeBluetooth('NPG-Lite-3CH:0A:1B', true);
  const got: NpgSample[] = [];
  const battery: number[] = [];
  const lost: string[] = [];
  const c = await openBluetooth(f.device, { onSamples: (s) => got.push(...s), onBattery: (p) => battery.push(p), onLost: (r) => lost.push(r) });
  assert.deepEqual(f.order, ['notify:data', 'notify:battery', 'START']);
  assert.equal(c.info.channelCount, 3);
  f.data.emit(Uint8Array.from([0, 0, 1, 0, 2, 0, 3, 1, 0, 4, 0, 5, 0, 6]));
  f.data.emit(Uint8Array.from([0, 0, 1]));
  f.battery.emit(Uint8Array.from([87]));
  assert.deepEqual(got.map((s) => s.channels), [[1, 2, 3], [4, 5, 6]]);
  assert.deepEqual(battery, [87]);
  assert.deepEqual(c.stats(), { received: 2, lost: 0, malformed: 1 });
  f.device.dispatchEvent(new Event('gattserverdisconnected'));
  assert.equal(lost.length, 1);
});

test('Bluetooth works without a battery characteristic, and closing is not an error', async () => {
  const f = fakeBluetooth('NPG-Lite-6CH:0A:1B', false);
  const lost: string[] = [];
  const c = await openBluetooth(f.device, { onSamples() {}, onLost: (r) => lost.push(r) });
  assert.equal(c.info.channelCount, 6);
  await c.close();
  assert.deepEqual(f.order.slice(-2), ['STOP', 'disconnect']);
  assert.deepEqual(lost, []);
});

test('channel routing picks, reverses and rejects missing channels', () => {
  const sample = { index: 500, channels: [2100, 1900, 0] };
  const base = { horizontal: 1, vertical: 0, invertHorizontal: false, invertVertical: true };
  assert.deepEqual(routeSample(sample, base), { timeMs: 1000, h: 1900, v: NPG_LITE.adcMid * 2 - 2100 });
  assert.ok(Number.isNaN(routeSample(sample, { ...base, horizontal: 5 }).h));
});

test('USB: an unplugged port is released, so that it can be opened again', async () => {
  const f = fakePort('NPG-LITE-3CH\n');
  let closedWhenTold = false;
  await openUsb(f.port, { onSamples() {}, onLost: () => void (closedWhenTold = f.isClosed()) });
  f.drop();
  await settle();
  assert.equal(closedWhenTold, true);
});
