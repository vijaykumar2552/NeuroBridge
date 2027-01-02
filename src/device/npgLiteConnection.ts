import {
  ChannelCount,
  CounterUnwrapper,
  NPG_LITE,
  NpgSample,
  RawPacket,
  SerialFrameParser,
  channelsFromIdentity,
  parseBleNotification,
} from './npgLiteProtocol';

export type NpgTransport = 'bluetooth' | 'usb';

export interface NpgLiteInfo {
  transport: NpgTransport;
  name: string;
  channelCount: ChannelCount;
  /** False when the board only says "NPG Lite", as older firmware does. Three channels are then assumed. */
  channelsReported: boolean;
  /** USB numbers of the chosen port. They name the USB chip, which other ESP32 boards share. */
  usb?: { vendorId?: number; productId?: number };
}

export type NpgProblem = 'unsupported' | 'permission' | 'port' | 'no-answer' | 'firmware' | 'cancelled';

/** A failure whose cause is known. Everything else keeps the browser's own words. */
export class NpgLiteError extends Error {
  constructor(
    readonly problem: NpgProblem,
    message: string,
    /** Text the board sent instead of the expected reply. */
    readonly received: string | null = null
  ) {
    super(message);
    this.name = 'NpgLiteError';
  }
}

export interface NpgLiteHandlers {
  onSamples: (samples: NpgSample[]) => void;
  onBattery?: (percent: number) => void;
  /** Called once when the link ends for any reason other than `close()`. */
  onLost: (reason: string) => void;
  /** A fault that the connection survived. */
  onFault?: (text: string) => void;
  /** Every step of the setup, as it happens. For looking at it only: nothing waits for it. */
  onTrace?: (text: string, reached?: LinkStage) => void;
}

/** How far the setup of a connection has come. Each stage is reached only when it has really happened. */
export type LinkStage = 'open' | 'identified' | 'started';

/** What went over the connection, counted where it arrives. */
export interface LinkTraffic {
  /** All bytes received, text and unreadable ones included. */
  bytes: number;
  /** Pieces in which the browser delivered them. */
  blocks: number;
  /** Packets that could be read, before their counters were looked at. */
  packets: number;
  /** Readable packets that came twice or out of order. They are not used. */
  repeated: number;
  /** Those of them that came out of order: their counter lay behind the newest one. */
  late: number;
  /** Places at which the counter skipped numbers. */
  jumps: number;
  /** Packets that came after a pause so long that whole turns of the counter may be missing. */
  pauses: number;
  /** USB: faults of the stream that the connection survived, for example a full buffer of the browser. */
  faults: number;
  /** USB: bytes that belong to no packet. Bluetooth: notifications that could not be read. */
  unreadable: number;
  /** USB: bytes between START and the first packet, the end of a text for example. No damage. */
  beforeFirst: number;
}

export interface NpgLiteStats {
  received: number;
  lost: number;
  malformed: number;
}

export interface NpgLiteConnection {
  info: NpgLiteInfo;
  stats: () => NpgLiteStats;
  traffic?: () => LinkTraffic;
  /** USB only: what the board said about itself, and its first bytes after START as hexadecimal numbers. */
  evidence?: () => { reply: string; firstBytes: string };
  close: () => Promise<void>;
}

/* Minimal shapes of the two browser APIs. TypeScript's DOM library does not include them. */
export interface GattCharacteristicLike extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(value: Uint8Array): Promise<void>;
}
export interface BluetoothDeviceLike extends EventTarget {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryService(uuid: string): Promise<{
        getCharacteristic(uuid: string): Promise<GattCharacteristicLike>;
      }>;
    }>;
    disconnect(): void;
  };
}
export interface SerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}
interface DeviceNavigator {
  bluetooth?: { requestDevice(options: unknown): Promise<BluetoothDeviceLike> };
  serial?: { requestPort(): Promise<SerialPortLike> };
}

const hex = (n: number, digits: number) => n.toString(16).toUpperCase().padStart(digits, '0');

/** The numbers of the USB chip, as the browser reports them, or null. */
export const usbChip = (usb: NpgLiteInfo['usb'] | undefined): string | null =>
  usb?.vendorId === undefined || usb.productId === undefined ? null : `${hex(usb.vendorId, 4)}:${hex(usb.productId, 4)}`;

export const usbInfo = (port: SerialPortLike): NpgLiteInfo['usb'] => {
  const id = port.getInfo?.();
  return id ? { vendorId: id.usbVendorId, productId: id.usbProductId } : undefined;
};

const nav = (): DeviceNavigator =>
  typeof navigator === 'undefined' ? {} : (navigator as unknown as DeviceNavigator);

export const isBluetoothSupported = (): boolean => Boolean(nav().bluetooth);
export const isUsbSupported = (): boolean => Boolean(nav().serial);

/** Must be called from a click: the browser shows its own device chooser. */
export function requestBluetoothDevice(): Promise<BluetoothDeviceLike> {
  const api = nav().bluetooth;
  if (!api) throw new NpgLiteError('unsupported', 'This browser does not support Bluetooth devices. Use Chrome or Edge.');
  return api.requestDevice({
    filters: [{ namePrefix: NPG_LITE.bleNamePrefix }],
    optionalServices: [NPG_LITE.serviceUuid],
  });
}

export function requestUsbPort(): Promise<SerialPortLike> {
  const api = nav().serial;
  if (!api) throw new NpgLiteError('unsupported', 'This browser does not support USB serial devices. Use Chrome or Edge.');
  return api.requestPort();
}

const text = new TextEncoder();

function createIntake(handlers: NpgLiteHandlers, clock: () => number) {
  const unwrap = new CounterUnwrapper();
  const stats: NpgLiteStats = { received: 0, lost: 0, malformed: 0 };
  const traffic: LinkTraffic = { bytes: 0, blocks: 0, packets: 0, repeated: 0, late: 0, jumps: 0, pauses: 0, faults: 0, unreadable: 0, beforeFirst: 0 };
  let newest = -1;
  let suspected = 0;
  return {
    stats,
    traffic,
    accept(packets: RawPacket[]) {
      if (packets.length === 0) return;
      traffic.packets += packets.length;
      const now = clock();
      const samples: NpgSample[] = [];
      for (const p of packets) {
        const index = unwrap.next(p.counter, now);
        if (index <= newest) {
          // Repeated or out of order: it cannot be put back into a signal that has moved on.
          stats.malformed += 1;
          traffic.repeated += 1;
          if (index < newest) traffic.late += 1;
          continue;
        }
        newest = index;
        const { afterPause, late } = unwrap;
        if (afterPause) traffic.pauses += 1;
        samples.push({ index, channels: p.channels, ...(afterPause ? { afterPause } : {}), ...(late > 0 ? { lateMs: (late * 1000) / NPG_LITE.sampleRateHz } : {}) });
      }
      stats.lost = unwrap.lost;
      traffic.jumps = unwrap.jumps;
      if (unwrap.suspected > suspected) {
        handlers.onFault?.(
          `Data came later than expected and did not catch up. About ${unwrap.suspected - suspected} samples may be missing, or this page was busy. The board’s counter cannot tell, so they are not counted as lost.`
        );
        suspected = unwrap.suspected;
      }
      if (samples.length === 0) return;
      stats.received += samples.length;
      handlers.onSamples(samples);
    },
  };
}

/** The board was reached, but does not offer this part of the data stream. */
async function offered<T>(what: Promise<T>): Promise<T> {
  try {
    return await what;
  } catch (e) {
    if (!(e instanceof DOMException) || e.name !== 'NotFoundError') throw e;
    throw new NpgLiteError(
      'firmware',
      'The board was reached, but it does not offer the Chords data stream. It probably runs other firmware. NeuroBridge has changed nothing on it.'
    );
  }
}

export async function openBluetooth(
  device: BluetoothDeviceLike,
  handlers: NpgLiteHandlers,
  clock: () => number = () => performance.now()
): Promise<NpgLiteConnection> {
  if (!device.gatt) throw new Error('This device does not offer a data connection.');
  const gatt = device.gatt;
  const name = device.name ?? 'NPG Lite';
  const channelCount: ChannelCount = /6CH/i.test(name) ? 6 : 3;
  const intake = createIntake(handlers, clock);
  const cleanUp: Array<() => void> = [];
  const listen = (target: EventTarget, type: string, run: () => void) => {
    target.addEventListener(type, run);
    cleanUp.push(() => target.removeEventListener(type, run));
  };
  let opened = false;
  let closed = false;
  const finish = () => {
    closed = true;
    cleanUp.splice(0).forEach((run) => run());
  };

  const trace = (text: string, reached?: LinkStage) => handlers.onTrace?.(text, reached);

  try {
    const server = await gatt.connect();
    trace('The Bluetooth link is open.', 'open');
    listen(device, 'gattserverdisconnected', () => {
      if (closed) return;
      finish();
      if (opened) handlers.onLost('The Bluetooth connection was lost.');
    });
    const service = await offered(server.getPrimaryService(NPG_LITE.serviceUuid));
    const control = await offered(service.getCharacteristic(NPG_LITE.controlUuid));
    const data = await offered(service.getCharacteristic(NPG_LITE.dataUuid));
    trace(`The Chords data service was found. The device calls itself “${name}”.`, 'identified');

    listen(data, 'characteristicvaluechanged', () => {
      const view = data.value;
      if (closed || !view) return;
      intake.traffic.blocks += 1;
      intake.traffic.bytes += view.byteLength;
      const packets = parseBleNotification(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), channelCount);
      if (packets) intake.accept(packets);
      else {
        intake.stats.malformed += 1;
        intake.traffic.unreadable += 1;
      }
    });
    // Listen before starting, so the first samples are not missed.
    await data.startNotifications();

    try {
      const battery = await service.getCharacteristic(NPG_LITE.batteryUuid);
      listen(battery, 'characteristicvaluechanged', () => {
        const percent = battery.value && battery.value.byteLength >= 1 ? battery.value.getUint8(0) : null;
        if (!closed && percent !== null && percent <= 100) handlers.onBattery?.(percent);
      });
      await battery.startNotifications();
    } catch {
      // Older firmware has no battery characteristic. Streaming works without it.
    }

    await control.writeValueWithResponse(text.encode('START'));
    if (closed) throw new Error('The Bluetooth connection was lost.');
    trace('START was sent and accepted.', 'started');
    opened = true;
    return {
      info: { transport: 'bluetooth', name, channelCount, channelsReported: /[36]CH/i.test(name) },
      stats: () => ({ ...intake.stats }),
      traffic: () => ({ ...intake.traffic }),
      async close() {
        if (closed) return;
        finish();
        try {
          await control.writeValueWithResponse(text.encode('STOP'));
        } catch {
          // The link may already be down; disconnecting below is what matters.
        }
        gatt.disconnect();
      },
    };
  } catch (error) {
    // The browser words a link that broke during the setup in many ways.
    const dropped = closed;
    finish();
    gatt.disconnect();
    throw dropped ? new Error('The Bluetooth connection was lost while it was being set up.') : error;
  }
}

/** Buffer of the browser for bytes not read yet. Its standard of 255 bytes is full after 51 ms of three channels. */
const USB_BUFFER_BYTES = 8192;
/** Faults in a row, without a byte between them, after which the port is given up. */
const MAX_FAULTS = 5;
/** Enough for four frames of six channels. */
const EVIDENCE_BYTES = 64;

/** Text of an unknown sender, made harmless to show and store. */
const printable = (s: string) => s.replace(/[^\x21-\x7e]+/g, ' ').trim().slice(-300) || null;

const within = (ms: number, work: Promise<unknown>): Promise<boolean> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    const done = () => {
      clearTimeout(timer);
      resolve(true);
    };
    work.then(done, done);
  });

async function openPort(port: SerialPortLike): Promise<void> {
  try {
    await port.open({ baudRate: NPG_LITE.baudRate, bufferSize: USB_BUFFER_BYTES });
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'InvalidStateError' || e.name === 'NetworkError')) {
      throw new NpgLiteError(
        'port',
        'The USB port could not be opened. Close other programs and browser tabs that use the board, check the cable, and choose the port again.'
      );
    }
    throw e;
  }
}

/** USB is for bench tests without a person attached. See docs/hardware/NPG_LITE_INTEGRATION.md. */
export async function openUsb(
  port: SerialPortLike,
  handlers: NpgLiteHandlers,
  options: { clock?: () => number; identityTimeoutMs?: number; signal?: AbortSignal } = {}
): Promise<NpgLiteConnection> {
  const clock = options.clock ?? (() => performance.now());
  const trace = (text: string, reached?: LinkStage) => handlers.onTrace?.(text, reached);
  await openPort(port);
  if (!port.readable || !port.writable) {
    await port.close().catch(() => undefined);
    throw new NpgLiteError('port', 'The USB port could not be opened.');
  }
  trace(`The port is open at ${NPG_LITE.baudRate} baud.`, 'open');
  let stream = port.readable;
  let reader = stream.getReader();
  const writer = port.writable.getWriter();
  /** Commands handed to the port and not finished yet. */
  let writing = 0;
  const command = async (name: string) => {
    writing += 1;
    try {
      await writer.write(text.encode(`${name}\n`));
      trace(`Sent: ${name}`, name === 'START' ? 'started' : undefined);
    } finally {
      writing -= 1;
    }
  };
  const intake = createIntake(handlers, clock);
  let parser = null as SerialFrameParser | null;
  let damaged = 0;
  let opened = false;
  let closed = false;
  let anyBytes = false;
  let identity = '';
  let reply = '';
  const first: number[] = [];
  let identified: (reply: { channelCount: ChannelCount; reported: boolean }) => void = () => {};
  let failSetup: (error: Error) => void = () => {};
  const decoder = new TextDecoder();

  const countDamage = () => {
    if (!parser) return;
    intake.stats.malformed += Math.max(0, parser.damagedBytes - damaged);
    damaged = parser.damagedBytes;
    intake.traffic.unreadable = parser.damagedBytes;
    intake.traffic.beforeFirst = parser.leadingBytes;
  };

  const readIdentity = (bytes: Uint8Array) => {
    identity = (identity + decoder.decode(bytes, { stream: true })).slice(-400);
    // Wait for the line end, so "NPG-LITE" is not taken for a cut-off "NPG-LITE-6CH".
    // Other lines are normal: opening the port can restart the board, which then prints its start messages.
    for (const line of identity.split('\n').slice(0, -1)) {
      const channelCount = channelsFromIdentity(line);
      if (channelCount !== null) {
        reply = /NPG-LITE\S*/i.exec(line)![0];
        trace(`The board answered: ${reply}`, 'identified');
        return identified({ channelCount, reported: /CH\s*$/i.test(line) });
      }
      const other = /NPG-LITE-\w+/i.exec(line);
      if (other) return failSetup(new NpgLiteError('firmware', `The board answered “${other[0]}”. NeuroBridge knows NPG Lite firmware with 3 or 6 channels only.`, printable(identity)));
    }
  };

  /** Frees the port, otherwise it could not be opened again without reloading the page. */
  const release = async () => {
    // A command the board never accepted would keep the port open.
    if (writing > 0) await within(500, writer.abort());
    reader.releaseLock();
    writer.releaseLock();
    await port.close().catch(() => undefined);
  };

  const loop = (async () => {
    let reason = 'The USB device stopped sending data.';
    for (let faults = 0; ; ) {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value.length === 0) continue;
          faults = 0;
          anyBytes = true;
          intake.traffic.blocks += 1;
          intake.traffic.bytes += value.length;
          if (parser) {
            if (first.length < EVIDENCE_BYTES) first.push(...value.slice(0, EVIDENCE_BYTES - first.length));
            const packets = parser.push(value);
            countDamage();
            intake.accept(packets);
          } else {
            readIdentity(value);
          }
        }
      } catch {
        // After an overflow or a damaged byte the browser offers a new stream; after unplugging it offers none.
        const next = port.readable;
        if (!closed && next && next !== stream && ++faults <= MAX_FAULTS) {
          reader.releaseLock();
          stream = next;
          reader = next.getReader();
          intake.traffic.faults += 1;
          parser?.dropPending();
          countDamage();
          handlers.onFault?.('The USB stream had a fault, for example a full buffer. It continues; samples may be missing.');
          continue;
        }
        reason = 'The USB connection was lost.';
      }
      break;
    }
    if (closed) return;
    closed = true;
    await release();
    if (opened) handlers.onLost(reason);
    else failSetup(new Error(reason));
  })();

  const shutDown = async () => {
    if (!closed) {
      closed = true;
      // Already closed by the device: nothing to cancel.
      await reader.cancel().catch(() => undefined);
      await loop;
      await release();
    }
    await loop;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setInterval> | undefined;
  const cancelled = () => failSetup(new NpgLiteError('cancelled', 'The attempt was cancelled.'));
  try {
    // Everything up to START is under one time limit: some ports accept a command and never finish it.
    const answer = await new Promise<{ channelCount: ChannelCount; reported: boolean }>((resolve, reject) => {
      failSetup = reject;
      identified = (r) => {
        clearInterval(retry);
        parser = new SerialFrameParser(r.channelCount);
        command('START').then(() => resolve(r), reject);
        identified = () => {};
      };
      if (options.signal?.aborted) cancelled();
      options.signal?.addEventListener('abort', cancelled);
      timer = setTimeout(
        () =>
          reject(
            new NpgLiteError(
              'no-answer',
              `No NPG Lite answered on this port. ${
                anyBytes
                  ? 'Something was received, but not the expected reply, so the board probably runs other firmware.'
                  : 'Nothing was received. Check the port, the cable, and that the board runs the Chords USB firmware.'
              }`,
              printable(identity)
            )
          ),
        // As long as the manufacturer's web app waits. STOP alone keeps the firmware busy for one second.
        options.identityTimeoutMs ?? 6000
      );
      // A stream left running by an earlier session would hide the reply.
      command('STOP')
        .then(() => command('WHORU'))
        .catch(reject);
      // Opening the port can restart the board, which would miss the first request.
      retry = setInterval(() => void command('WHORU').catch(() => undefined), 700);
    });
    opened = true;
    return {
      info: {
        transport: 'usb',
        name: `NPG Lite (${answer.channelCount} channels, USB)`,
        channelCount: answer.channelCount,
        channelsReported: answer.reported,
        usb: usbInfo(port),
      },
      stats: () => ({ ...intake.stats }),
      traffic: () => ({ ...intake.traffic }),
      evidence: () => ({ reply, firstBytes: first.map((b) => hex(b, 2)).join(' ') }),
      async close() {
        if (closed) return;
        await within(1000, command('STOP'));
        await shutDown();
      },
    };
  } catch (error) {
    clearInterval(retry);
    await shutDown();
    throw error;
  } finally {
    clearTimeout(timer);
    clearInterval(retry);
    options.signal?.removeEventListener('abort', cancelled);
  }
}
