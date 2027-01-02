/** The logic of the Hardware Centre with made-up computers, boards and signals. Nothing here is evidence about a real board. */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { SignalHistory } from '../dsp/signalHistory';
import { StepInput, connectionSteps } from './connectionSteps';
import { asEntries, clock, filterLog, logText, mergeLogs } from './hardwareLog';
import { hardwareStatus } from './hardwareStatus';
import { QualityInput, QualityWatch, SignalQuality, correlation, judgeSignal, longestFlat, trendOf, whenText } from './signalQuality';
import { UsbDiscovery } from './usbDiscovery';
import { Snapshot, Socket, UsbDevice, applyChange, publicChange, publicSnapshot } from './windowsUsb';

const socket = (port: number, x: Partial<Socket> = {}): Socket => ({ hub: 'USB\\ROOT_HUB30\\1', port, code: 0, state: 'nothing connected', usb: null, revision: null, outside: true, typeC: false, ...x });
const board = socket(2, { code: 1, state: 'connected', usb: '303A:1001' });
const com = (x: Partial<UsbDevice> = {}): UsbDevice => ({ id: 'USB\\VID_303A&PID_1001&MI_00\\…', name: 'USB Serial Device (COM7)', class: 'Ports', present: true, problem: 0, service: 'usbser', driver: 'usbser.inf', arrived: null, removed: null, ...x });
const pc = (x: Partial<Snapshot> = {}): Snapshot => ({ at: '2026-12-30T08:00:00', windows: '10', started: '', ports: [], sockets: [socket(1), socket(2), socket(3, { code: 1, state: 'connected', usb: '0BDA:B86A', outside: false })], devices: [], history: [], power: [], installationBlocked: false, ...x });

const IDLE: StepInput['device'] = { phase: 'idle', transport: null, reached: null, receiving: false, unreadable: false, connectedForMs: null, error: null, problem: null, info: null, traffic: null, stats: null };
const ready = (snapshot: Snapshot): StepInput['discovery'] => ({ helper: 'ready', why: null, snapshot, granted: null });
const steps = (x: Partial<StepInput> = {}) => {
  const list = connectionSteps({ discovery: ready(pc()), device: IDLE, attempt: null, serial: true, cleanMs: 0, ...x });
  return { list, states: list.map((s) => s.state).join(' '), of: (id: string) => list.find((s) => s.id === id)! };
};
const FAILED: NonNullable<StepInput['attempt']> = { transport: 'usb', outcome: 'failed', reached: 'open', error: 'No NPG Lite answered.', problem: null, receivedText: 'hello', reply: null, usbChip: '303A:1001', endedBy: null };
const live = (x: Partial<StepInput['device']> = {}): StepInput['device'] => ({
  ...IDLE,
  phase: 'streaming',
  transport: 'usb',
  reached: 'started',
  receiving: true,
  connectedForMs: 4000,
  info: { transport: 'usb', name: 'NPG-LITE', channelCount: 3, channelsReported: true },
  traffic: { bytes: 6400, blocks: 80, packets: 500, repeated: 0, late: 0, jumps: 0, pauses: 0, faults: 0, unreadable: 0, beforeFirst: 0 },
  stats: { lost: 0 } as StepInput['device']['stats'],
  ...x,
});

describe('connection check', () => {
  it('fails at the socket when no socket has the board, and leaves everything after it blocked', () => {
    const { states, of } = steps();
    assert.equal(states, 'failed blocked blocked blocked blocked blocked blocked blocked');
    assert.match(of('socket').evidence[0], /2 of 2 sockets on the outside report “nothing connected”, from Windows/);
    assert.match(of('socket').next!, /some cables only charge/);
    assert.match(of('protocol').text, /Waits for “Access to the port”/);
  });
  it('passes the four Windows steps when the port is there, and does not call the chip an NPG Lite', () => {
    const { states, of } = steps({ discovery: ready(pc({ ports: ['COM7'], sockets: [board], devices: [com()] })) });
    assert.equal(states, 'passed passed passed passed pending blocked blocked blocked');
    assert.match(of('number').evidence[0], /does not prove an NPG Lite/);
    assert.match(of('port').text, /COM7 is present/);
  });
  it('tells an unreadable device, a broken driver and a missing port apart', () => {
    const fault = steps({ discovery: ready(pc({ sockets: [socket(1, { code: 2, state: 'connected, but it could not be identified' })] })) });
    assert.equal(fault.states, 'passed failed blocked blocked blocked blocked blocked blocked');
    const driver = steps({ discovery: ready(pc({ sockets: [board], devices: [com({ problem: 28 })] })) });
    assert.equal(driver.states, 'passed passed failed blocked blocked blocked blocked blocked');
    assert.match(driver.of('interface').text, /no driver is installed/);
    const port = steps({ discovery: ready(pc({ sockets: [board], devices: [com()] })) });
    assert.equal(port.states, 'passed passed passed failed blocked blocked blocked blocked');
    assert.equal(steps({ discovery: ready(pc({ sockets: [socket(1, { code: 9, state: 'being identified' })] })) }).states, 'passed running blocked blocked blocked blocked blocked blocked');
  });
  it('says “blocked”, never “passed”, for what nobody could look at', () => {
    const none = { helper: 'none' as const, why: 'reason', snapshot: null, granted: [] };
    assert.equal(steps({ discovery: none }).states, 'blocked blocked blocked blocked pending blocked blocked blocked');
    assert.deepEqual(steps({ discovery: none }).of('socket').evidence, ['reason']);
    assert.equal(steps({ discovery: { ...none, granted: ['1A86:7523'] } }).of('socket').state, 'blocked', 'another device is no evidence');
    assert.equal(steps({ discovery: { ...none, granted: ['303A:1001'] } }).states, 'passed passed passed passed pending blocked blocked blocked');
    assert.equal(steps({ discovery: none, serial: false }).of('access').state, 'blocked');
  });
  it('names the step at which the last attempt failed, with what was received', () => {
    const s = ready(pc({ ports: ['COM7'], sockets: [board], devices: [com()] }));
    const answer = steps({ discovery: s, attempt: FAILED, device: { ...IDLE, transport: 'usb', error: FAILED.error } });
    assert.equal(answer.states, 'passed passed passed passed passed failed blocked blocked');
    assert.match(answer.of('protocol').evidence.join(' '), /In the last attempt\. Received instead: hello/);
    const busy = steps({ discovery: s, attempt: { ...FAILED, reached: null, error: 'The port is in use.' } });
    assert.equal(busy.of('access').state, 'failed');
    assert.equal(busy.of('access').text, 'The port is in use.');
    assert.match(busy.of('access').next!, /Close Chords/);
    const broke = steps({ discovery: s, attempt: { ...FAILED, outcome: 'readable data received', reached: 'started', endedBy: 'interruption' } });
    assert.equal(broke.states, 'passed passed passed passed passed passed failed blocked');
  });
  it('passes the last step only after ten seconds without a hole', () => {
    const none = { helper: 'none' as const, why: '', snapshot: null, granted: null };
    const at = (cleanMs: number, connectedForMs: number) => steps({ discovery: none, device: live({ connectedForMs }), cleanMs }).of('steady');
    assert.equal(at(4000, 4000).state, 'running');
    assert.equal(at(4000, 4000).progress, 0.4);
    assert.equal(at(10_000, 11_000).state, 'passed');
    assert.equal(at(3000, 26_000).state, 'failed');
    assert.equal(steps({ discovery: none, device: live(), cleanMs: 4000 }).states, 'passed passed passed passed passed passed passed running');
    assert.match(steps({ discovery: none, device: live() }).of('protocol').evidence.join(' '), /It reports 3 channels/);
  });
  it('does not take silence or unreadable bytes for packets', () => {
    assert.equal(steps({ device: live({ receiving: false, traffic: null, connectedForMs: 500 }) }).of('packets').state, 'running');
    assert.equal(steps({ device: live({ receiving: false, traffic: null, connectedForMs: 5000 }) }).of('packets').text, 'Nothing arrives after START.');
    assert.equal(steps({ device: live({ receiving: false }) }).of('packets').text, 'The board has stopped sending.');
    const wrong = steps({ device: live({ receiving: false, unreadable: true }) });
    assert.equal(wrong.of('packets').state, 'failed');
    assert.equal(wrong.of('steady').state, 'blocked');
  });
  it('gives no credit to a Bluetooth connection or the simulator', () => {
    assert.equal(steps({ device: { ...live(), transport: 'bluetooth' } }).of('access').state, 'blocked');
    assert.equal(steps().of('packets').state, 'blocked');
  });
});

describe('hardware status', () => {
  const none = { helper: 'none' as const, why: '', snapshot: null, granted: null };
  const device = { phase: 'idle' as const, receiving: false, unreadable: false, error: null, name: null };
  const state = (d: object, discovery: Parameters<typeof hardwareStatus>[1] = none, verdict: Parameters<typeof hardwareStatus>[2] = 'clear') => hardwareStatus({ ...device, ...d }, discovery, verdict).state;
  it('keeps the seven states apart', () => {
    assert.equal(state({}), 'unknown');
    assert.equal(state({}, ready(pc())), 'not-detected');
    assert.equal(state({}, ready(pc({ sockets: [board] }))), 'detected');
    assert.equal(state({ phase: 'connecting' }), 'connecting');
    assert.equal(state({ phase: 'streaming' }), 'connected');
    assert.equal(state({ phase: 'streaming', receiving: true }), 'receiving');
    assert.equal(state({ phase: 'streaming', receiving: true }, none, 'warning'), 'quality');
    assert.equal(state({ phase: 'streaming', unreadable: true }), 'error');
    assert.equal(state({ error: 'x' }, ready(pc({ sockets: [board] }))), 'error');
  });
  it('never turns a detected device into received data', () => {
    const { text } = hardwareStatus(device, ready(pc({ sockets: [board], devices: [com()], ports: ['COM7'] })), 'none');
    assert.match(text, /Only its answer can show/);
  });
});

describe('hardware log', () => {
  const at = new Date(2026, 11, 30, 9, 5, 7, 42).getTime();
  const log = mergeLogs(
    asEntries([{ at: at + 5, tone: 'bad', text: 'Broken' }, { at, tone: 'ok', text: 'Connected', part: 'Link' }], 'Stream'),
    asEntries([{ at: at + 1, tone: 'warn', text: 'COM7 is gone.', part: 'USB' }], 'USB'),
    asEntries([{ at: at + 2, tone: 'info', text: 'STOP sent' }], 'Protocol', 'DEBUG')
  );
  it('merges by time and keeps severity and component', () => {
    assert.deepEqual(log.map((e) => [e.severity, e.part, e.text]), [['INFO', 'Link', 'Connected'], ['WARNING', 'USB', 'COM7 is gone.'], ['DEBUG', 'Protocol', 'STOP sent'], ['ERROR', 'Stream', 'Broken']]);
  });
  it('filters by severity, component and words', () => {
    assert.equal(filterLog(log, new Set(['ERROR', 'WARNING']), 'all').length, 2);
    assert.equal(filterLog(log, new Set(['ERROR', 'WARNING']), 'USB').length, 1);
    assert.equal(filterLog(log, new Set(['INFO', 'DEBUG', 'WARNING', 'ERROR']), 'all', ' com7 ').length, 1);
    assert.equal(filterLog(log, new Set(), 'all').length, 0);
  });
  it('writes one line with date, time, severity and component', () => {
    assert.equal(clock(at), '09:05:07.042');
    assert.equal(logText(log).split('\n')[0], '2026-12-30 09:05:07.042  INFO     Link      Connected');
  });
});

describe('signal quality', () => {
  const RATE = 500;
  const make = (inputs: Array<(i: number) => number>, n = 1500, skip = (_: number) => 0) => {
    const h = new SignalHistory(RATE, 10);
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += 2 * (1 + skip(i));
      h.push(t, inputs.map((f) => f(i)));
    }
    return h;
  };
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const eyes = (phase: number) => (i: number) => Math.round(2048 + 300 * Math.sin(i / 90 + phase) + 6 * random());
  const judge = (h: SignalHistory, x: Partial<QualityInput> = {}) =>
    judgeSignal({ kind: 'LIVE', silent: false, unit: 'counts', nominalHz: RATE, offset: 2048, rails: { min: 0, max: 4095 }, mainsHz: 50, history: h, from: h.first, to: h.end, measured: { hz: 499.4, errorHz: 0.1, spanMs: 9000 }, traffic: { packets: 1500, repeated: 0, unreadable: 0 }, interruptions: 0, ...x });
  const found = (q: ReturnType<typeof judge>) => [...q.stream, ...q.inputs.flatMap((x) => x.checks)].filter((c) => c.grade === 'warn' || c.grade === 'bad').map((c) => c.id);

  it('finds nothing in a clean signal, and does not call it good', () => {
    const q = judge(make([eyes(0), eyes(2)]));
    assert.deepEqual(found(q), []);
    assert.equal(q.verdict, 'clear');
    assert.ok(!/good|excellent/i.test(JSON.stringify(q)));
  });
  it('explains every warning', () => {
    const q = judge(make([(i) => (i % 7 ? 4095 : 4000), () => 2048], 1500, (i) => (i % 100 === 99 ? 30 : 0)), { measured: { hz: 470, errorHz: 0.2, spanMs: 9000 }, traffic: { packets: 1500, repeated: 2, unreadable: 300 }, interruptions: 1 });
    assert.equal(q.verdict, 'fault');
    for (const c of [...q.stream, ...q.inputs.flatMap((x) => x.checks)]) if (c.grade === 'warn' || c.grade === 'bad') assert.ok(c.why && c.why.length > 20, `${c.id} has a reason`);
    for (const id of ['integrity', 'continuity', 'rate', 'interruption', 'clipping', 'flatline', 'offset']) assert.ok(found(q).includes(id as never), id);
  });
  it('finds each fault by itself', () => {
    const only = (f: (i: number) => number, x: Partial<QualityInput> = {}) => found(judge(make([f]), x));
    assert.deepEqual(only(() => 2048), ['flatline', 'range']);
    assert.deepEqual(only((i) => (i > 500 && i < 800 ? 2100 : eyes(0)(i))), ['flatline'], 'a stretch of 600 ms');
    assert.deepEqual(only((i) => Math.min(4095, 2048 + 2300 * Math.sin(i / 90))), ['clipping'].concat(longestFlat(Array.from({ length: 1500 }, (_, i) => Math.min(4095, 2048 + 2300 * Math.sin(i / 90)))) >= 125 ? ['flatline'] : []));
    assert.deepEqual(only((i) => eyes(0)(i) + 1400), ['offset']);
    assert.deepEqual(only((i) => 2048 + 200 * Math.sin((2 * Math.PI * 50 * i) / RATE)), ['mains']);
    assert.deepEqual(only(() => 2048 + 400 * random()), ['noise']);
    assert.deepEqual(only((i) => (i < 700 ? 1500 : 2500) + 5 * random()), ['jump']);
    assert.deepEqual(only((i) => 2048 + Math.round(2 * Math.sin(i / 90) + 1.2 * random())), ['range']);
  });
  it('finds inputs that are the same, and holes', () => {
    assert.deepEqual(found(judge(make([eyes(0), eyes(0)]))), ['variation']);
    const holes = judge(make([eyes(0)], 1500, (i) => (i === 700 ? 3 : 0)));
    assert.deepEqual(found(holes), ['continuity']);
    assert.match(holes.stream.find((c) => c.id === 'continuity')!.value, /^3 samples missing, 0\.20 %$/);
    assert.deepEqual(found(judge(make([eyes(0)], 1500, (i) => (i === 700 ? 40 : 0)))), ['continuity', 'interruption']);
    assert.equal(judge(make([eyes(0)]), { silent: true }).verdict, 'fault');
  });
  it('says where each finding is, on the clock of the signal', () => {
    const at = (q: ReturnType<typeof judge>, id: string) => [...q.stream, ...q.inputs.flatMap((x) => x.checks)].find((c) => c.id === id)!.when;
    const h = make([(i) => (i >= 900 && i < 903 ? 4095 : i >= 200 && i < 400 ? 2100 : eyes(0)(i))], 1500, (i) => (i === 700 ? 3 : i === 1200 ? 40 : 0));
    const q = judge(h);
    // The first sample has the time 2 ms, and 3 samples are missing before number 700.
    assert.deepEqual(at(q, 'continuity'), { fromMs: 2406, toMs: 2488, count: 2 });
    assert.deepEqual(at(q, 'interruption'), { fromMs: 2406, toMs: 2488, count: 1 });
    assert.equal(h.timeAt(1199) - 2406, 0);
    assert.deepEqual(at(q, 'clipping'), { fromMs: h.timeAt(900), toMs: h.timeAt(902), count: 1 });
    assert.deepEqual(at(q, 'flatline'), { fromMs: h.timeAt(200), toMs: h.timeAt(399), count: 1 });
    assert.equal(at(judge(make([eyes(0)])), 'clipping'), undefined);
    assert.equal(whenText({ fromMs: 1000, toMs: 1006, count: 3 }), '3 places, the last from 1.000 s to 1.006 s');
    assert.equal(whenText({ fromMs: 1000, toMs: 1000, count: 1 }), 'at 1.000 s');
  });
  it('finds a steady drift, and takes neither a slow wave nor a jump nor a signal without a converter for one', () => {
    const drift = (q: ReturnType<typeof judge>) => q.inputs[0].checks.find((c) => c.id === 'drift')!;
    assert.deepEqual(found(judge(make([(i) => eyes(0)(i) * 0.1 + 1700 + i * 0.3]))), ['drift']);
    assert.match(drift(judge(make([(i) => 2400 - i * 0.3 + 5 * random()]))).value, /^−4\d\d counts/);
    assert.equal(drift(judge(make([eyes(0)]))).grade, 'ok');
    assert.equal(drift(judge(make([(i) => (i < 700 ? 1500 : 2500) + 5 * random()]))).grade, 'ok');
    assert.equal(drift(judge(make([(i) => i]), { rails: null })).grade, 'unknown');
    const t = trendOf(Array.from({ length: 101 }, (_, i) => 5 + 2 * i));
    assert.ok(Math.abs(t.change - 200) < 1e-9 && Math.abs(t.share - 1) < 1e-9);
    assert.deepEqual(trendOf([3, 3, 3]), { change: 0, share: 0 });
  });
  it('gives no number of lost samples after a silence the counter cannot measure', () => {
    const h = new SignalHistory(RATE, 10);
    for (let i = 0; i < 1500; i++) h.push(i * 2, [eyes(0)(i)], i === 800);
    const q = judge(h);
    assert.deepEqual(found(q), ['continuity', 'interruption']);
    const c = q.stream.find((x) => x.id === 'continuity')!;
    assert.equal(c.value, 'not known after a pause');
    assert.match(c.why!, /Nobody can say/);
  });
  it('checks the time steps of a recording, and only of a recording', () => {
    const h = new SignalHistory(RATE, 10);
    for (let i = 0; i < 1500; i++) h.push(i * 2 + (i % 2 ? 0.6 : 0), [eyes(0)(i)]);
    const timing = (x: Partial<QualityInput>) => judge(h, x).stream.find((c) => c.id === 'timing');
    assert.equal(timing({}), undefined);
    assert.equal(timing({ kind: 'RECORDED', traffic: null })!.grade, 'warn');
    assert.equal(judge(make([eyes(0)]), { kind: 'RECORDED', traffic: null }).stream.find((c) => c.id === 'timing')!.value, 'even');
  });
  it('a fault of the stream is a finding even when every packet could be read', () => {
    const q = judge(make([eyes(0)]), { traffic: { packets: 1500, repeated: 3, unreadable: 0, late: 1, faults: 2 } });
    assert.deepEqual(found(q), ['integrity']);
    assert.match(q.stream[0].value, /3 packets repeated, 1 of them out of order, 2 faults of the stream/);
  });
  it('judges nothing without enough samples, and measures no rate of a simulator', () => {
    assert.equal(judge(make([eyes(0)], 100)).verdict, 'collecting');
    assert.equal(judge(new SignalHistory(RATE)).verdict, 'collecting');
    assert.equal(judge(make([eyes(0)]), { kind: 'DISCONNECTED' }).verdict, 'none');
    const simulated = judge(make([eyes(0)]), { kind: 'SIMULATED', traffic: null, rails: null, offset: 0, unit: 'uV' });
    for (const id of ['integrity', 'rate']) assert.equal(simulated.stream.find((c) => c.id === id)!.grade, 'unknown');
  });
  it('logs a warning once when it stays, and once when it has gone', () => {
    const watch = new QualityWatch();
    const q = (grade: 'ok' | 'bad'): SignalQuality => ({ verdict: grade === 'ok' ? 'clear' : 'fault', title: '', stream: [], inputs: [{ input: 1, numbers: null, clipped: null, flatMs: 0, noise: 0, mains: 0, checks: [{ id: 'flatline', name: 'Flatline', grade, value: 'never changes', limit: '', why: 'Reason.' }] }] });
    const told = ['ok', 'bad', 'ok', 'bad', 'bad', 'bad', 'ok', 'ok', 'ok'].map((g, i) => watch.look(q(g as 'ok'), i).map((e) => `${e.tone} ${e.text}`));
    assert.deepEqual(told, [[], [], [], [], ['bad CH2: Flatline, never changes. Reason.'], [], [], ['ok CH2: Flatline is no longer noticeable.'], []]);
  });
  it('makes one entry of the same finding on several inputs', () => {
    const watch = new QualityWatch();
    const noisy = judge(make([() => 2048 + 400 * random(), () => 2048 + 400 * random(), eyes(0)]));
    assert.deepEqual(watch.look(noisy, 1), []);
    const [entry, ...more] = watch.look(noisy, 2);
    assert.equal(more.length, 0);
    assert.match(entry.text, /^CH1, CH2: Fast noise, for example /);
  });
  it('calculates correlation', () => {
    assert.equal(correlation([1, 2, 3], [2, 4, 6]), 1);
    assert.ok(Math.abs(correlation([1, 2, 3], [3, 2, 1])! + 1) < 1e-12);
    assert.equal(correlation([1, 1, 1], [1, 2, 3]), null);
    assert.equal(correlation([1, NaN, 3], [1, 5, 3]), 1);
  });
});

describe('what leaves the computer’s inventory', () => {
  const phone = com({ id: 'USB\\VID_18D1&PID_4EE1\\38261FDJH00ABC', name: 'Phone of a person', class: 'WPD', reported: 'Phone of a person' });
  const s = pc({ sockets: [board], devices: [com({ id: 'USB\\VID_303A&PID_1001\\AA:BB:CC:11:22:33' }), phone, com({ id: 'USB\\VID_18D1&PID_4EE1\\OLD', present: false, class: 'WPD' })], history: [{ at: '', id: 1010, level: 4, text: 'Device USB\\VID_18D1&PID_4EE1\\38261FDJH00ABC' }, { at: '', id: 1010, level: 4, text: 'Device USB\\VID_303A&PID_1001\\AA:BB:CC:11:22:33' }] });
  it('holds no serial numbers and no names of other devices', () => {
    const text = JSON.stringify(publicSnapshot(s));
    assert.ok(!/38261FDJH00ABC|11:22:33|Phone of a person|ROOT_HUB|OLD/.test(text), text);
    assert.match(text, /COM7/);
  });
  it('gives a hub the same name in a change', () => {
    const p = publicSnapshot(s);
    const c = publicChange({ at: '', ports: ['COM9'], sockets: [{ ...board, code: 0, usb: null, state: 'nothing connected' }] });
    const after = applyChange(p, c);
    assert.equal(after.sockets.length, 1);
    assert.equal(after.sockets[0].usb, null);
    assert.deepEqual(after.ports, ['COM9']);
    assert.equal(p.sockets[0].usb, '303A:1001', 'the old picture stays as it was');
    assert.equal(applyChange(p, publicChange({ at: '', ports: [], sockets: [{ ...board, hub: 'another' }] })).sockets.length, 2);
  });
});

describe('looking for USB devices from the page', () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  const until = async (d: UsbDiscovery, done: () => boolean) => {
    if (done()) return;
    await new Promise<void>((resolve) => {
      const off = d.subscribe(() => done() && (off(), resolve()));
    });
  };
  const answer = (chunks: string[], close = true) =>
    new Response(new ReadableStream<Uint8Array>({ start: (c) => (chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))), close && c.close()) }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
  const line = (kind: string, data: object) => `${JSON.stringify({ kind, ...data })}\n`;

  it('follows the socket and the port of a board that is plugged in, across chopped lines', async () => {
    const all = line('snapshot', pc()) + line('change', { at: '', sockets: [board], ports: [] }) + line('change', { at: '', sockets: [], ports: ['COM7'] });
    globalThis.fetch = async () => answer([all.slice(0, 90), all.slice(90, 700), all.slice(700)], false);
    const d = new UsbDiscovery('localhost');
    d.start();
    await until(d, () => d.get().snapshot?.ports.length === 1);
    assert.equal(d.get().helper, 'ready');
    assert.equal(d.get().snapshot!.sockets.find((s) => s.port === 2)!.usb, '303A:1001');
    const text = d.get().events.map((e) => e.text).join('\n');
    assert.match(text, /3 USB sockets, 1 with a device\. Serial ports: none/);
    assert.match(text, /No socket reports the number[^]*Socket 2: connected, 303A:1001, the number of the board’s chip\.[^]*COM7 appeared/);
    d.stop();
    assert.equal(d.get().snapshot, null, 'an old look is not shown as the present');
  });
  it('says so when the local server goes away', async () => {
    globalThis.fetch = async () => answer([line('snapshot', pc())]);
    const d = new UsbDiscovery('localhost');
    d.start();
    await until(d, () => d.get().helper === 'lost');
    assert.equal(d.get().snapshot, null);
    d.stop();
  });
  it('asks nobody when the app is not on this computer, and takes a web page for no answer', async () => {
    let asked = 0;
    globalThis.fetch = async () => (asked++, new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    const away = new UsbDiscovery('example.org');
    away.start();
    assert.equal(away.get().helper, 'none');
    assert.equal(asked, 0);
    const page = new UsbDiscovery('localhost');
    page.start();
    await until(page, () => page.get().helper === 'none');
    assert.match(page.get().why!, /npm run dev/);
    globalThis.fetch = async () => answer([line('unavailable', { reason: 'failed', detail: 'No PowerShell.' })]);
    const failed = new UsbDiscovery('localhost');
    failed.start();
    await until(failed, () => failed.get().helper === 'none');
    assert.match(failed.get().events[0].text, /could not be asked\. No PowerShell/);
  });
});
