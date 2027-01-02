import { useCallback, useEffect, useRef, useState } from 'react';
import { EogEngine } from '../engine/engine';
import { useConfigurationLocked } from '../engine/react';
import { DiagnosticEvent, SILENCE_MS as QUIET_MS } from '../utils/diagnostics';
import { ChannelMap, LastConnection } from '../utils/storage';
import {
  BluetoothDeviceLike,
  LinkStage,
  LinkTraffic,
  NpgLiteConnection,
  NpgLiteError,
  NpgLiteHandlers,
  NpgLiteInfo,
  NpgLiteStats,
  NpgProblem,
  NpgTransport,
  SerialPortLike,
  openBluetooth,
  openUsb,
  requestBluetoothDevice,
  requestUsbPort,
  usbChip,
  usbInfo,
} from './npgLiteConnection';
import { NPG_LITE, NpgSample, routeSample } from './npgLiteProtocol';

export interface DeviceState {
  /** `choosing`: the browser shows its own list of devices. */
  phase: 'idle' | 'choosing' | 'connecting' | 'reconnecting' | 'streaming';
  transport: NpgTransport | null;
  /** Name given by the chosen device, before and after it is connected. */
  name: string | null;
  info: NpgLiteInfo | null;
  batteryPercent: number | null;
  stats: NpgLiteStats | null;
  traffic: LinkTraffic | null;
  /** What arrived per second, twice a second for the last minute, oldest first. */
  flow: FlowPoint[];
  /** How far this attempt has come. Null before the port or the link is open. */
  reached: LinkStage | null;
  /** Latest value of every channel, so the wiring can be checked. */
  channels: number[];
  /** Readable data arrived within the last moments. */
  receiving: boolean;
  /** Something arrives, but none of it can be read. */
  unreadable: boolean;
  lastSampleAt: number | null;
  connectedAt: number | null;
  /** How long the connection has lasted, as of the last look. */
  connectedForMs: number | null;
  /** The link ended without being asked to. */
  interrupted: boolean;
  error: string | null;
  /** Known cause of `error`. */
  problem: NpgProblem | null;
  /** Something the person should know that is not a fault. */
  hint: string | null;
}

export interface FlowPoint {
  at: number;
  bytesPerSecond: number;
  packetsPerSecond: number;
}
const FLOW_POINTS = 120;

const IDLE: DeviceState = {
  phase: 'idle',
  transport: null,
  name: null,
  info: null,
  batteryPercent: null,
  stats: null,
  traffic: null,
  flow: [],
  reached: null,
  channels: [],
  receiving: false,
  unreadable: false,
  lastSampleAt: null,
  connectedAt: null,
  connectedForMs: null,
  interrupted: false,
  error: null,
  problem: null,
  hint: null,
};

/** What happened in one attempt to connect. It outlives the connection, so that a failure can be examined. */
export interface ConnectionAttempt {
  startedAt: number;
  transport: NpgTransport;
  /** USB chip as reported by the browser. It does not identify the board. */
  usbChip: string | null;
  outcome: 'connecting' | 'cancelled' | 'failed' | 'connected without readable data' | 'readable data received';
  reached: LinkStage | null;
  error: string | null;
  problem: NpgProblem | null;
  /** Text that arrived instead of the expected reply. */
  receivedText: string | null;
  deviceName: string | null;
  channelCount: number | null;
  /** Answer to the question who the board is, word for word. USB only. */
  reply: string | null;
  firstBytes: string | null;
  connectedAt: number | null;
  firstSampleAt: number | null;
  lastSampleAt: number | null;
  /** Average over the samples that were used, or null when there were too few. */
  samplesPerSecond: number | null;
  stats: NpgLiteStats | null;
  traffic: LinkTraffic | null;
  endedAt: number | null;
  endedBy: 'request' | 'interruption' | null;
}

export interface DeviceController extends DeviceState {
  /** Device that can be connected again without the browser's list. Forgotten when the page closes. */
  known: { transport: NpgTransport; name: string } | null;
  /** Connections over which data really arrived since the page was opened. */
  proven: Record<NpgTransport, boolean>;
  /** Counted since the page was opened. */
  history: { reconnections: number; interruptions: number };
  /** Oldest first. */
  events: DiagnosticEvent[];
  /** Single steps and counts, for finding faults. Oldest first. */
  trace: DiagnosticEvent[];
  /** Every attempt since the page was opened, oldest first. */
  attempts: () => ConnectionAttempt[];
  connect: (transport: NpgTransport) => Promise<void>;
  reconnect: () => Promise<void>;
  /** Gives up a connection attempt. */
  cancel: () => void;
  disconnect: () => Promise<void>;
  clearEvents: () => void;
}

type Handle = { transport: 'bluetooth'; device: BluetoothDeviceLike } | { transport: 'usb'; port: SerialPortLike };

const NOTHING_CHOSEN = {
  bluetooth: 'No device was chosen. The list only shows boards that are switched on, in range, and whose name starts with “NPG”.',
  usb: 'No port was chosen. Check that the board is plugged in and that the cable carries data.',
};
const VIA = { bluetooth: 'Bluetooth', usb: 'USB' };
const POLL_MS = 500;
/** How often the trace sums up what arrived. */
const TOLD_MS = 5000;

/**
 * Closing the browser's list, or finding it empty, is not a fault. A missing
 * Bluetooth adapter has the same error name and must still be reported.
 */
const nothingChosen = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError' && !/adapter|not available|disabled|denied/i.test(e.message);

/** What to tell the person about a failure. The browser's own words are kept unless the cause is known. */
export function explain(e: unknown, transport: NpgTransport): { error: string; problem: NpgProblem | null } {
  if (e instanceof NpgLiteError) return { error: e.message, problem: e.problem };
  // Chrome reports a blocked Bluetooth permission as “NotFoundError … denied the browser permission”.
  if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || (e.name === 'NotFoundError' && /denied/i.test(e.message)))) {
    return {
      error: `The browser was not allowed to use ${VIA[transport]}. Allow it for this page with the symbol left of the address, and for the browser in the settings of the computer. Then try again.`,
      problem: 'permission',
    };
  }
  return { error: e instanceof Error && e.message ? e.message : 'The device could not be connected.', problem: null };
}

const lasted = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

const nameOf = (h: Handle) => (h.transport === 'bluetooth' ? h.device.name ?? 'NPG Lite' : 'the chosen USB port');

/** An attempt while it is being recorded. */
interface Track extends Omit<ConnectionAttempt, 'samplesPerSecond' | 'stats' | 'traffic' | 'reply' | 'firstBytes'> {
  connection: NpgLiteConnection | null;
  used: number;
  firstBatch: number;
}
const MAX_ATTEMPTS = 50;
/** Shorter spans say little about the rate, because samples arrive in bundles. */
const MIN_RATE_MS = 2000;

function finishTrack({ connection, used, firstBatch, ...t }: Track): ConnectionAttempt {
  const span = t.firstSampleAt !== null && t.lastSampleAt !== null ? t.lastSampleAt - t.firstSampleAt : 0;
  const { reply = null, firstBytes = null } = connection?.evidence?.() ?? {};
  return {
    ...t,
    reply,
    firstBytes: firstBytes || null,
    samplesPerSecond: span >= MIN_RATE_MS ? Math.round(((used - firstBatch) * 10_000) / span) / 10 : null,
    stats: connection?.stats() ?? null,
    traffic: connection?.traffic?.() ?? null,
  };
}

/** Keeps one NPG Lite connection alive across screens and feeds it into the engine. */
export function useNpgLite(engine: EogEngine, channelMap: ChannelMap, onConnected?: (c: LastConnection) => void): DeviceController {
  const [state, setState] = useState<DeviceState>(IDLE);
  const [known, setKnown] = useState<DeviceController['known']>(null);
  const [proven, setProven] = useState<DeviceController['proven']>({ bluetooth: false, usb: false });
  const [history, setHistory] = useState<DeviceController['history']>({ reconnections: 0, interruptions: 0 });
  const [events, setEvents] = useState<DiagnosticEvent[]>([]);
  const [trace, setTrace] = useState<DiagnosticEvent[]>([]);
  const connection = useRef<NpgLiteConnection | null>(null);
  const handle = useRef<Handle | null>(null);
  /** Changes with every attempt, so that a late answer to an abandoned one is recognised. */
  const attempt = useRef(0);
  const tracks = useRef<Track[]>([]);
  const abort = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const map = useRef(channelMap);
  const report = useRef(onConnected);
  const lastSample = useRef<{ sample: NpgSample; at: number } | null>(null);
  useEffect(() => {
    report.current = onConnected;
  });
  const locked = useConfigurationLocked();
  // Together, so that no sample is routed differently from what the engine believes. Refused
  // during a recording; `locked` then brings it up again when the recording ends.
  useEffect(() => {
    if (engine.setChannels(channelMap)) map.current = channelMap;
  }, [engine, channelMap, locked]);

  const log = useCallback((tone: DiagnosticEvent['tone'], text: string, part: DiagnosticEvent['part'] = 'Link') => {
    setEvents((list) => [...list.slice(-199), { at: Date.now(), tone, text, part }]);
  }, []);
  const note = useCallback((text: string, part: DiagnosticEvent['part']) => {
    setTrace((list) => [...list.slice(-399), { at: Date.now(), tone: 'info', text, part }]);
  }, []);

  const open = useCallback(
    async (h: Handle, id: number, phase: 'connecting' | 'reconnecting') => {
      const { transport } = h;
      const name = nameOf(h);
      const current = () => attempt.current === id;
      setState({ ...IDLE, phase, transport, name });
      log('info', `${phase === 'connecting' ? 'Connecting' : 'Connecting again'} to ${name} by ${VIA[transport]}.`);
      let push: ReturnType<EogEngine['useLive']> | null = null;
      let lost = false;
      let connectedAt = 0;
      const giveUp = new AbortController();
      abort.current = giveUp;
      if (phase === 'reconnecting') setHistory((n) => ({ ...n, reconnections: n.reconnections + 1 }));
      lastSample.current = null;
      const track: Track = {
        startedAt: Date.now(),
        transport,
        usbChip: h.transport === 'usb' ? usbChip(usbInfo(h.port)) : null,
        outcome: 'connecting',
        reached: null,
        error: null,
        problem: null,
        receivedText: null,
        deviceName: transport === 'bluetooth' ? name : null,
        channelCount: null,
        connectedAt: null,
        firstSampleAt: null,
        lastSampleAt: null,
        endedAt: null,
        endedBy: null,
        connection: null,
        used: 0,
        firstBatch: 0,
      };
      tracks.current = [...tracks.current.slice(1 - MAX_ATTEMPTS), track];
      const handlers: NpgLiteHandlers = {
        onSamples(samples) {
          const c = connection.current;
          // Samples that arrive while the connection is still being set up are not used.
          if (!current() || !c) return;
          const at = Date.now();
          lastSample.current = { sample: samples[samples.length - 1], at };
          track.lastSampleAt = at;
          track.used += samples.length;
          if (!push) {
            track.outcome = 'readable data received';
            track.firstSampleAt = at;
            track.firstBatch = samples.length;
            // Only now: nothing may be labelled as a live device before readable samples of it exist.
            push = engine.useLive({
              label: 'NPG Lite',
              unit: 'counts',
              sampleRateHz: NPG_LITE.sampleRateHz,
              offset: NPG_LITE.adcMid,
              rails: { min: NPG_LITE.adcMin, max: NPG_LITE.adcMax },
              channels: map.current,
              benchOnly: transport === 'usb',
            });
            report.current?.({ at: new Date().toISOString(), name: c.info.name, transport });
          }
          push(samples.map((x) => ({ ...routeSample(x, map.current), inputs: x.channels })));
        },
        onFault: (text) => current() && log('warn', text, 'Stream'),
        onTrace(text, reached) {
          if (!current()) return;
          note(text, reached === 'open' ? 'Link' : 'Protocol');
          if (!reached) return;
          track.reached = reached;
          setState((s) => (s.phase === 'idle' ? s : { ...s, reached }));
        },
        onBattery: (percent) => current() && setState((s) => ({ ...s, batteryPercent: percent })),
        onLost(reason) {
          if (!current()) return;
          connection.current = null;
          lost = true;
          Object.assign(track, { endedAt: Date.now(), endedBy: 'interruption', error: reason });
          push = null;
          engine.disconnect();
          setHistory((n) => ({ ...n, interruptions: n.interruptions + 1 }));
          setState({ ...IDLE, transport, name, interrupted: true, error: reason });
          log('bad', `${reason}${connectedAt ? ` It had lasted ${lasted(Date.now() - connectedAt)}.` : ''}`);
        },
      };
      try {
        const opened = transport === 'bluetooth' ? await openBluetooth(h.device, handlers) : await openUsb(h.port, handlers, { signal: giveUp.signal });
        if (!current()) return void opened.close().catch(() => undefined);
        // It broke while it was being set up; onLost has already said so.
        if (lost) return;
        connection.current = opened;
        connectedAt = Date.now();
        Object.assign(track, { connection: opened, connectedAt, outcome: 'connected without readable data', deviceName: opened.info.name, channelCount: opened.info.channelCount });
        // Keep a battery level that arrived while connecting.
        setState((s) => ({ ...s, phase: 'streaming', name: opened.info.name, info: opened.info, connectedAt }));
        setKnown({ transport, name: opened.info.name });
        log('ok', `Connected to ${opened.info.name}. Start command sent.`);
      } catch (e) {
        if (!current()) return;
        // The source stays what it was. After an interruption that is “no source”: a generated
        // signal must not quietly take the place of the device.
        const { error, problem } = explain(e, transport);
        const receivedText = e instanceof NpgLiteError ? e.received : null;
        Object.assign(track, { outcome: 'failed', error, problem, receivedText, endedAt: Date.now() });
        setState({ ...IDLE, transport, name, error, problem });
        log('bad', `Connection failed: ${error}`);
        if (receivedText) log('info', `The board sent: ${receivedText}`, 'Protocol');
      }
    },
    [engine, log, note]
  );

  const connect = useCallback(
    async (transport: NpgTransport) => {
      if (connection.current || busy.current) return;
      busy.current = true;
      const id = ++attempt.current;
      try {
        setState({ ...IDLE, phase: 'choosing', transport });
        log('info', `The browser’s ${VIA[transport]} list was opened.`);
        const h: Handle =
          transport === 'bluetooth' ? { transport, device: await requestBluetoothDevice() } : { transport, port: await requestUsbPort() };
        if (attempt.current !== id) return;
        handle.current = h;
        setKnown(null);
        log('ok', h.transport === 'usb' ? `A USB port was chosen. Its chip: ${usbChip(usbInfo(h.port)) ?? 'not reported by the browser'}.` : `Device chosen: ${nameOf(h)}.`);
        await open(h, id, 'connecting');
      } catch (e) {
        if (attempt.current !== id) return;
        const none = nothingChosen(e);
        const { error, problem } = none ? { error: null, problem: null } : explain(e, transport);
        setState({ ...IDLE, transport, error, problem, hint: none ? NOTHING_CHOSEN[transport] : null });
        log(none ? 'info' : 'bad', error ?? 'No device was chosen.');
      } finally {
        if (attempt.current === id) busy.current = false;
      }
    },
    [log, open]
  );

  const reconnect = useCallback(async () => {
    const h = handle.current;
    if (!h || connection.current || busy.current) return;
    busy.current = true;
    const id = ++attempt.current;
    await open(h, id, 'reconnecting');
    if (attempt.current === id) busy.current = false;
  }, [open]);

  const cancel = useCallback(() => {
    if (!busy.current || connection.current) return;
    attempt.current += 1;
    busy.current = false;
    abort.current?.abort();
    const track = tracks.current.at(-1);
    if (track?.outcome === 'connecting') Object.assign(track, { outcome: 'cancelled', endedAt: Date.now(), endedBy: 'request' });
    const h = handle.current;
    if (h?.transport === 'bluetooth') h.device.gatt?.disconnect();
    setState({ ...IDLE, hint: 'The attempt was cancelled.' });
    log('info', 'The attempt was cancelled.');
  }, [log]);

  const disconnect = useCallback(async () => {
    const c = connection.current;
    connection.current = null;
    if (c) {
      log('info', 'Disconnected on request.');
      Object.assign(tracks.current.at(-1)!, { endedAt: Date.now(), endedBy: 'request' });
    }
    await c?.close().catch(() => undefined);
    engine.useSimulator();
    setState(IDLE);
  }, [engine, log]);

  // Counters are read twice a second. Changes between two looks become log entries.
  useEffect(() => {
    if (state.phase !== 'streaming') return;
    const since = Date.now();
    let lost = 0;
    let malformed = 0;
    let malformedAt = 0;
    let receiving: boolean | null = null;
    let before = { at: since, bytes: 0, packets: 0 };
    let told = { at: since, bytes: 0, packets: 0, blocks: 0 };
    const id = window.setInterval(() => {
      const stats = connection.current?.stats() ?? null;
      if (!stats) return;
      const now = Date.now();
      const last = lastSample.current;
      const arriving = last !== null && now - last.at < QUIET_MS;
      if (arriving && receiving !== true) {
        log('ok', receiving === null ? 'The device is sending data.' : 'Data arrives again.', 'Stream');
        setProven((p) => ({ ...p, [connection.current!.info.transport]: true }));
        receiving = true;
      } else if (!arriving && receiving !== false && now - since > QUIET_MS) {
        log('bad', receiving === null ? 'Connected, but no data has arrived.' : 'The device stopped sending data.', 'Stream');
        receiving = false;
      }
      if (stats.lost > lost) log('warn', `${stats.lost - lost} samples were lost on the way.`, 'Stream');
      if (stats.malformed > malformed) {
        // Once per spell: a wrong firmware would otherwise fill the log.
        if (now - malformedAt > QUIET_MS) log('warn', arriving ? 'Some data could not be read.' : 'Data arrives, but it cannot be read. Nothing of it is used.', 'Protocol');
        malformedAt = now;
      }
      const unreadable = !arriving && malformedAt > 0 && now - malformedAt < QUIET_MS;
      ({ lost, malformed } = stats);
      const traffic = connection.current?.traffic?.() ?? null;
      let point: FlowPoint | null = null;
      if (traffic) {
        const { bytes, packets, blocks } = traffic;
        const perSecond = (n: number) => (n * 1000) / Math.max(1, now - before.at);
        // The first span reaches back into the setup and would show a rate that never was.
        if (before.at !== since) point = { at: now, bytesPerSecond: perSecond(bytes - before.bytes), packetsPerSecond: perSecond(packets - before.packets) };
        before = { at: now, bytes, packets };
        if (now - told.at >= TOLD_MS) {
          note(`${((now - told.at) / 1000).toFixed(1)} s: ${bytes - told.bytes} bytes in ${blocks - told.blocks} pieces, ${packets - told.packets} packets.`, 'Stream');
          told = { at: now, bytes, packets, blocks };
        }
      }
      setState((s) => (s.phase === 'streaming' ? { ...s, traffic, flow: point ? [...s.flow.slice(1 - FLOW_POINTS), point] : s.flow, stats, channels: last?.sample.channels ?? [], lastSampleAt: last?.at ?? null, receiving: arriving, unreadable, connectedForMs: s.connectedAt === null ? null : now - s.connectedAt } : s));
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [log, note, state.phase]);

  useEffect(() => () => void connection.current?.close().catch(() => undefined), []);

  return { ...state, attempts: useCallback(() => tracks.current.map(finishTrack), []), known, proven, history, events, trace, connect, reconnect, cancel, disconnect, clearEvents: useCallback(() => (setEvents([]), setTrace([])), []) };
}
