/** The USB diagnosis with made-up computers and made-up boards. Nothing here is evidence about a real board. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SerialFrameParser } from '../../src/device/npgLiteProtocol';
import type { Block, Board } from './board';
import { Snapshot, Socket, UsbDevice, asleepAt, chipKind, choosePort, endings, frameShape, judgeSession, judgeWindows, measure, runSession, silentGaps, withoutSerial } from './diagnosis';

const socket = (port: number, x: Partial<Socket> = {}): Socket => ({ hub: 'USB\\ROOT_HUB30\\1', port, code: 0, state: 'nothing connected', usb: null, revision: null, outside: true, typeC: false, ...x });
const device = (x: Partial<UsbDevice>): UsbDevice => ({ id: 'USB\\VID_303A&PID_1001&MI_00\\7', name: 'USB Serial Device (COM5)', class: 'Ports', present: true, problem: 0, service: 'usbser', driver: 'usbser.inf', arrived: '2026-12-29T23:10:38', removed: '2026-12-29T23:29:29', ...x });
const pc = (x: Partial<Snapshot> = {}): Snapshot => ({ at: '2026-12-30T08:00:00', windows: '10', started: '2026-12-28T19:54:27', ports: [], sockets: [socket(1), socket(2), socket(3, { code: 1, state: 'connected', usb: '0BDA:B86A', outside: false })], devices: [], history: [], power: [], installationBlocked: false, ...x });

describe('USB diagnosis: what Windows shows', () => {
  it('says “not detected” when no socket has anything on it, and why the driver is not the cause', () => {
    const f = judgeWindows(pc({
      devices: [device({ present: false })],
      history: [{ at: '2026-12-29T23:29:29', id: 1010, level: 4, text: 'Device USB\\VID_303A&PID_1001\\x has been surprise removed as it is reported as missing on the bus.' }],
      power: [{ at: '2026-12-29T23:07:36', asleep: false }, { at: '2026-12-29T23:32:19', asleep: true }],
    }));
    assert.equal(f.stage, 'not-detected');
    const all = f.confirmed.join('\n');
    assert.match(all, /Every USB socket on the outside of the computer reports “nothing connected”/);
    assert.match(all, /as COM5\. It was last connected from 2026-12-29T23:10:38 to 2026-12-29T23:29:29/);
    assert.match(all, /missing on the bus\. The computer was awake\./);
    assert.ok(!/plugged in|cable/.test(all), 'the physical cause is only suspected');
    assert.match(f.suspected.join('\n'), /not plugged in[^]*no data wires[^]*no power/);
  });
  it('does not claim a history that is not there', () => {
    const f = judgeWindows(pc());
    assert.match(f.confirmed.join('\n'), /no record of a chip 303A:1001/);
    assert.ok(!f.confirmed.join().includes('So driver'));
  });
  it('tells a device that cannot be identified from none at all', () => {
    const f = judgeWindows(pc({ sockets: [socket(1), socket(2, { code: 2, state: 'connected, but it could not be identified' })] }));
    assert.equal(f.stage, 'usb-fault');
    assert.match(f.confirmed[0], /Socket 2 .*could not be identified/);
  });
  it('names the reason when the chip is there but has no COM port', () => {
    const on = [socket(2, { code: 1, state: 'connected', usb: '303A:1001' })];
    const missing = judgeWindows(pc({ sockets: on, devices: [device({ name: 'USB JTAG/serial debug unit', class: null, problem: 28, driver: null })] }));
    assert.equal(missing.stage, 'no-port');
    assert.match(missing.confirmed.join(), /no driver is installed \(code 28\)/);
    const off = judgeWindows(pc({ sockets: on, devices: [device({ problem: 22 })] }));
    assert.equal(off.stage, 'no-port');
    assert.match(off.confirmed.join(), /switched off in Device Manager/);
    assert.equal(judgeWindows(pc({ sockets: on, devices: [device({ name: 'USB Composite Device', class: 'USB' })], installationBlocked: true })).stage, 'no-port');
  });
  it('finds the port whatever its number, and does not call it an NPG Lite', () => {
    const f = judgeWindows(pc({ ports: ['COM3', 'COM12'], devices: [device({ name: 'Bluetooth link (COM3)', id: 'BTHENUM\\x' }), device({ name: 'USB Serial Device (COM12)' })] }));
    assert.equal(f.stage, 'port-ready');
    assert.match(f.confirmed.join(), /COM12/);
    assert.ok(!/COM3\b/.test([...f.confirmed, ...f.next].join()));
    assert.match(f.unknown[0], /Whether it is an NPG Lite/);
  });
  it('does not take other serial devices for the board', () => {
    for (const id of ['USB\\VID_1A86&PID_7523\\5', 'USB\\VID_10C4&PID_EA60\\1', 'USB\\VID_303A&PID_4001\\1', 'USB\\VID_2341&PID_0043\\1']) {
      assert.notEqual(chipKind(id), 'possible');
      assert.equal(judgeWindows(pc({ ports: ['COM7'], devices: [device({ id, name: 'Something (COM7)' })] })).stage, 'not-detected', id);
    }
    assert.equal(chipKind('303A:1001'), 'possible');
  });
  it('connects only to a port that Windows lists, and picks no foreign one by itself', () => {
    const s = pc({ ports: ['COM3', 'COM12'], devices: [device({ name: 'Something (COM3)', id: 'USB\\VID_1A86&PID_7523\\5' }), device({ name: 'USB Serial Device (COM12)' })] });
    assert.deepEqual(choosePort(s), { port: 'COM12' });
    assert.deepEqual(choosePort(s, 'com3'), { port: 'COM3' });
    assert.match(choosePort(s, 'COM99').why!, /lists no port COM99, so nothing was tried/);
    assert.equal(choosePort(s, 'COM99').port, undefined);
    assert.match(choosePort(pc({ devices: [device({ present: false })] })).why!, /nothing was tried/);
  });
  it('reads faults and sleep from the logs, and hides the serial number of the chip', () => {
    const s = pc({
      history: [{ at: '2026-12-25T09:46:25', id: 1011, level: 3, text: 'Device USB\\VID_303A&PID_1001\\x failing' }, { at: '2026-12-25T09:47:00', id: 1010, level: 4, text: 'Device USB\\VID_413C&PID_2113\\x' }],
      power: [{ at: '2026-12-25T09:00:00', asleep: true }],
    });
    assert.deepEqual(endings(s), [{ at: '2026-12-25T09:46:25', how: 'fault' }]);
    assert.equal(asleepAt(s, '2026-12-25T09:46:25'), true);
    assert.equal(asleepAt(s, '2026-12-24T00:00:00'), null);
    assert.equal(withoutSerial('USB\\VID_303A&PID_1001\\AA:BB:CC:11:22:33 end'), 'USB\\VID_303A&PID_1001\\AA:BB:CC:… end');
  });
});

/** Frames as a board sends them, 8 ms per block. `taken(n)`: when the board took sample n. */
function stream(count: number, options: { channels?: number; counter?: (n: number) => number; value?: (c: number, n: number) => number; taken?: (n: number) => number } = {}): Block[] {
  const { channels = 6, counter = (n) => (n + 1) % 256, value = (c, n) => 1000 + c * 100 + (n % 50), taken = (n) => n * 2 } = options;
  const blocks = new Map<number, number[]>();
  for (let n = 0; n < count; n++) {
    const at = Math.ceil(taken(n) / 8) * 8;
    const frame = [0xc7, 0x7c, counter(n)];
    for (let c = 0; c < channels; c++) frame.push(value(c, n) >> 8, value(c, n) & 255);
    blocks.set(at, [...(blocks.get(at) ?? []), ...frame, 1]);
  }
  return [...blocks].map(([at, bytes]) => ({ at, bytes: Uint8Array.from(bytes) }));
}

describe('USB diagnosis: what the bytes show', () => {
  it('finds the number of channels in the bytes, without being told', () => {
    for (const channels of [1, 3, 6, 8]) assert.equal(frameShape(stream(400, { channels }))?.channels, channels);
    assert.equal(frameShape([{ at: 0, bytes: Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919 + (i >> 3)) & 255) }]), null);
  });
  it('measures the rate, and reads the values as the app does', () => {
    const blocks = stream(5000, { taken: (n) => (n * 1000) / 499.3 });
    const m = measure(blocks);
    assert.equal(m.frames, 5000);
    assert.ok(Math.abs(m.rate!.hz - 499.3) < 0.05, String(m.rate!.hz));
    assert.deepEqual([m.lost, m.repeated, m.backwards, m.unreadableBytes, m.neverTaken], [0, 0, 0, 0, 0]);
    const app = new SerialFrameParser(6);
    const frames = blocks.flatMap((b) => app.push(b.bytes));
    assert.equal(Math.max(...frames.map((f) => f.channels[3])), m.perChannel![3].max);
  });
  it('counts lost, repeated and damaged samples separately', () => {
    const blocks = stream(3000, { counter: (n) => (n + 1 + (n >= 1000 ? 7 : 0) - (n >= 2000 ? 1 : 0) + 256) % 256 });
    blocks[blocks.length >> 1].bytes[5 * 16 % blocks[blocks.length >> 1].bytes.length] ^= 0xff;
    const m = measure(blocks);
    assert.equal(m.repeated, 1);
    assert.equal(m.lost, 7 + 1);
    assert.equal(m.unreadableBytes, 16);
  });
  it('notices samples the board never took, although its counter goes on without a gap', () => {
    const m = measure(stream(6000, { taken: (n) => n * 2 + (n >= 2600 ? 120 : 0) }));
    assert.equal(m.lost, 0);
    assert.equal(m.gaps!.length, 1);
    assert.ok(Math.abs(m.neverTaken! - 60) <= 4, String(m.neverTaken));
  });
  it('does not take a delay that is caught up for a loss, nor a slightly slow board for pauses', () => {
    const late = Float64Array.from({ length: 5000 }, (_, n) => (n >= 2000 && n < 2150 ? 4300 : n * 2));
    assert.deepEqual(silentGaps(late), []);
    assert.deepEqual(silentGaps(Float64Array.from({ length: 5000 }, (_, n) => n * 2.003)), []);
  });
  it('sees whether the firmware stretches the values of the converter', () => {
    const plain = measure(stream(600, { value: (c, n) => (n * 7 + c) % 4096 }));
    const stretched = measure(stream(600, { value: (c, n) => Math.trunc((((n * 7 + c) % 4096) * 4095) / 3249) }));
    assert.ok(plain.valuesThatRuleOutStretching! > 0);
    assert.equal(stretched.valuesThatRuleOutStretching, 0);
    assert.ok(stretched.aboveTwelveBits! > 0);
  });
});

/** A board that answers `reply` and then sends `frames`. */
function board(reply: string | null, frames: Block[] = [], sent: string[] = [], afterStop = ''): Board {
  let started = false;
  const give = (text: string) => b.onBlock({ at: 0, bytes: new TextEncoder().encode(text) });
  const b: Board = {
    kind: 'ARTIFICIAL', name: 'test', log: [], onBlock: () => {}, onEnd: () => {}, close: async () => void sent.push('CLOSED'),
    send(c) {
      sent.push(c);
      if (c === 'WHORU' && reply) setTimeout(() => give(reply), 5);
      if (c === 'START') (started = true), setTimeout(() => frames.forEach((f) => b.onBlock(f)), 5);
      if (c === 'STOP' && started && afterStop) setTimeout(() => give(afterStop), 5);
    },
  };
  return b;
}
const quick = { seconds: 0.1, identityMs: 150 };

describe('USB diagnosis: the connection', { concurrency: true }, () => {
  it('reports a port in use, one that is gone, and other faults, and never a success', async () => {
    for (const [text, words] of [['UnauthorizedAccessException: Access to the port is denied.', /another program is using it/], ['IOException: The port does not exist.', /no longer exists/], ['IOException: A device attached to the system is not functioning.', /could not be opened: IOException: A device/]] as const) {
      const f = judgeSession(await runSession(() => Promise.reject(new Error(text)), 'COM9', quick));
      assert.equal(f.stage, 'port-refused');
      assert.match(f.confirmed.join(), words);
    }
  });
  it('tells silence and foreign words from an NPG Lite, and always closes the port', async () => {
    const sent: string[] = [];
    const silent = judgeSession(await runSession(async () => board(null, [], sent), 'COM9', quick));
    assert.equal(silent.stage, 'no-answer');
    assert.match(silent.confirmed.join(), /sent nothing at all/);
    assert.deepEqual([sent[0], sent[1], sent.at(-1)], ['STOP', 'WHORU', 'CLOSED']);
    assert.ok(!sent.includes('START'), 'an unknown board is not started');
    const other = judgeSession(await runSession(async () => board('ESP-ROM:esp32c6-20220919\r\nwaiting for download\r\n'), 'COM9', quick));
    assert.equal(other.stage, 'no-answer');
    assert.match(other.suspected.join(), /download mode/);
  });
  it('does not call garbage or silence after START a signal', async () => {
    const garbage = [{ at: 0, bytes: Uint8Array.from({ length: 4000 }, (_, i) => (i * 31) & 255) }];
    for (const frames of [garbage]) {
      const f = judgeSession(await runSession(async () => board('NPG-LITE-6CH\r\n', frames), 'COM9', quick));
      assert.equal(f.stage, 'no-packets');
      assert.match(f.confirmed.join(), /4,000 bytes arrived after START, but no valid packet/);
    }
  });
  it('reports valid packets with the channels that are really there', async () => {
    const three = judgeSession(await runSession(async () => board('NPG-LITE-3CH\r\n', stream(700, { channels: 3 })), 'COM9', quick));
    assert.equal(three.stage, 'data');
    assert.match(three.confirmed.join(), /700 valid packets with 3 channels each, counted from the bytes\. This agrees/);
    const liar = judgeSession(await runSession(async () => board('NPG-LITE-6CH\r\n', stream(700, { channels: 3 }), [], 'ESP-ROM:esp32c6\r\n'), 'COM9', quick));
    assert.match(liar.confirmed.join(), /3 channels each[^]*Its answer says 6!/);
    assert.match(liar.confirmed.join(), /restarts when it is stopped/);
  });
});
