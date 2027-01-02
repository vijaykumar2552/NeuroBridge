/**
 * Neuro PlayGround Lite (NPG Lite) wire format.
 *
 * Written from the protocol facts below, not copied. Sources, read 2026-12-24
 * (details in docs/hardware/NPG_LITE_OFFICIAL_PROTOCOL_RESEARCH.md):
 *  - Chords-Arduino-Firmware 8562ae8 (GPL-3.0): NPG-LITE-Serial.ino, NPG-LITE-BLE.ino
 *  - Chords-Python c2b8b03 (MIT): USB and BLE readers
 *
 * USB serial, 230400 baud:
 *   "WHORU\n" -> "NPG-LITE-3CH" or "NPG-LITE-6CH" ("NPG-LITE" on older firmware)
 *   "START\n" / "STOP\n"
 *   frame: C7 7C | counter | channels x (high, low) | 01
 * Bluetooth LE:
 *   each notification holds one or more samples: counter | channels x (high, low)
 *
 * Samples are 12-bit ADC codes at a nominal 500 per second. The firmware does not
 * report the active rate or the amplifier gain, so values are never shown as uV.
 *
 * Status: tested with synthetic byte streams. One physical board sent data by USB on 2026-12-27,
 * without electrodes. Bluetooth was never tested with a physical board.
 */

export const NPG_LITE = {
  baudRate: 230400,
  sampleRateHz: 500,
  adcMin: 0,
  adcMax: 4095,
  /**
   * Largest value a correct USB frame can hold. On chip revision 0.1 the USB firmware
   * stretches 0..3249 to 0..4095 without a limit, so a saturated input arrives as up to
   * 4095 * 4095 / 3249. Such values are real and count as clipped. Bluetooth is limited to 4095.
   */
  usbMax: 5161,
  /** Middle of the converter range, subtracted before filtering. */
  adcMid: 2048,
  bleNamePrefix: 'NPG',
  serviceUuid: '4fafc201-1fb5-459e-8fcc-c5c9c331914b',
  dataUuid: 'beb5483e-36e1-4688-b7f5-ea07361b26a8',
  controlUuid: '0000ff01-0000-1000-8000-00805f9b34fb',
  batteryUuid: 'f633d0ec-46b4-43c1-a39f-1ca06d0602e1',
} as const;

const SYNC_1 = 0xc7;
const SYNC_2 = 0x7c;
const END = 0x01;

export type ChannelCount = 3 | 6;

export interface NpgSample {
  /** Sample index since START. Jumps when samples were lost. */
  index: number;
  channels: number[];
  /** Came after a long pause, so it does not simply continue the signal before it. */
  afterPause?: true;
  /** How much later than the steady flow it arrived, in ms. Absent when it was on time. */
  lateMs?: number;
}

/**
 * Channel count announced by the board, or null when the line is not a reply with a known
 * channel count. Older firmware answers "NPG-LITE" only and has three channels.
 */
export function channelsFromIdentity(line: string): ChannelCount | null {
  const m = /NPG-LITE(?:-([36])CH)?\s*$/i.exec(line);
  if (!m) return null;
  return m[1] === '6' ? 6 : 3;
}

/** Samples that may be late without a whole turn of the counter being missing. */
const LATE_SAMPLES = 192;
/** How long the flow must be steady before missing time is worth mentioning. */
const SETTLE_MS = 250;
/** Fewer samples than this caught up in `SETTLE_MS` is ordinary unevenness of the delivery. */
const CATCH_UP_SAMPLES = 25;
/** How far back a sample can be and still be recognised as out of order. */
const REORDER_SAMPLES = 64;
/** So many "old" samples in a row are not out of order; the counter really is there now. */
const MAX_OLD_IN_A_ROW = 8;

/**
 * Turns the 8-bit counter into a continuous sample index.
 *
 * `lost` holds only what the counter itself shows: samples it skipped. It shows up to 255 at once.
 * A loss of whole turns (256, 512, ...) leaves no trace in it, only missing time. But time is also
 * missing when this page was busy, and nothing tells the two apart for certain: a slow page may
 * catch up so slowly that the samples seem to arrive steadily. So missing time never adds to
 * `lost` and never moves the index. When it is not made up for, `suspected` says so separately.
 */
export class CounterUnwrapper {
  private last: number | null = null;
  private index = 0;
  private lastArrivalMs = 0;
  /** Samples that time says should have come by now, and that have not. */
  private owed = 0;
  /** State when the flow was last looked at. */
  private look = { at: 0, owed: 0 };
  /** Recent indices that were passed over. */
  private holes: number[] = [];
  private oldInARow = 0;
  /** Length of a pause that ended with a repeated counter, for the next sample. In samples. */
  private pause = 0;
  /** Samples the counter skipped. */
  lost = 0;
  /** Places at which it skipped some. */
  jumps = 0;
  /** Samples that may be missing besides, judged by time alone. Never part of `lost`. */
  suspected = 0;
  /** The last sample came after a pause long enough to hide a whole turn. */
  afterPause = false;

  /**
   * How far the newest sample lags behind the steady flow, in samples. Falls while the delay is made up for, and is
   * zero once it no longer is: then the time was lost, not delayed, and what arrives is new again.
   */
  get late(): number {
    return Math.max(0, this.owed);
  }

  /** Index of the sample. A repeated or out-of-order sample gets an index that is not new. */
  next(counter: number, arrivalMs: number, sampleRateHz: number = NPG_LITE.sampleRateHz): number {
    this.afterPause = false;
    if (this.last === null) {
      this.last = counter;
      this.lastArrivalMs = arrivalMs;
      this.look = { at: arrivalMs, owed: 0 };
      return this.index;
    }
    const elapsed = ((arrivalMs - this.lastArrivalMs) / 1000) * sampleRateHz;
    this.lastArrivalMs = arrivalMs;
    this.owed += elapsed;

    const step = (counter - this.last + 256) % 256;
    if (step === 0) {
      // The same counter again: a repeated sample. After a long pause it could also be a full turn
      // later, but the counter does not show that. Either way the signal does not simply go on.
      this.pause += elapsed;
      return this.index;
    }
    const back = 256 - step;
    // Further ahead than time allows, but just behind the newest: an older sample that comes late.
    if (back <= REORDER_SAMPLES && step > this.owed + REORDER_SAMPLES && this.oldInARow < MAX_OLD_IN_A_ROW) {
      this.oldInARow += 1;
      const index = this.index - back;
      const hole = this.holes.indexOf(index);
      if (hole >= 0) {
        // It was counted as lost when it was passed over. It is not lost.
        this.holes.splice(hole, 1);
        this.lost -= 1;
      }
      return index;
    }
    this.oldInARow = 0;

    this.afterPause = this.pause + elapsed - step > LATE_SAMPLES;
    this.pause = 0;
    this.owed -= step;
    this.suspected += this.unexplainedTurns(arrivalMs, elapsed) * 256;
    this.passOver(step);
    this.index += step;
    this.lost += step - 1;
    if (step > 1) this.jumps += 1;
    this.last = counter;
    return this.index;
  }

  /** Whole turns of the counter that would explain time not made up for, asked once per `SETTLE_MS`. */
  private unexplainedTurns(now: number, elapsed: number): number {
    const { at, owed } = this.look;
    if (elapsed > REORDER_SAMPLES) {
      // After a pause the watch starts again: what is owed may still be on its way.
      this.look = { at: now, owed: this.owed };
      return 0;
    }
    if (now - at < SETTLE_MS) return 0;
    const catchingUp = this.owed > LATE_SAMPLES && this.owed < owed - CATCH_UP_SAMPLES;
    const turns = catchingUp ? 0 : Math.max(0, Math.ceil((this.owed - LATE_SAMPLES) / 256));
    // A small rest is delay, or a board that does not run at exactly the nominal rate. It must not add up.
    if (!catchingUp) this.owed = 0;
    this.look = { at: now, owed: this.owed };
    return turns;
  }

  private passOver(step: number): void {
    const next = this.index + step;
    this.holes = this.holes.filter((i) => i >= next - REORDER_SAMPLES);
    for (let i = Math.max(this.index + 1, next - REORDER_SAMPLES); i < next; i++) this.holes.push(i);
  }

  reset(): void {
    this.last = null;
    this.index = 0;
    this.owed = 0;
    this.holes = [];
    this.oldInARow = 0;
    this.pause = 0;
    this.afterPause = false;
    this.lost = 0;
    this.jumps = 0;
    this.suspected = 0;
  }
}

function readChannels(bytes: Uint8Array, at: number, count: number): number[] {
  const out = new Array<number>(count);
  for (let c = 0; c < count; c++) out[c] = (bytes[at + c * 2] << 8) | bytes[at + c * 2 + 1];
  return out;
}

export interface RawPacket {
  counter: number;
  channels: number[];
}

/** Incremental USB frame parser. Survives frames split at any byte and garbage between frames. */
export class SerialFrameParser {
  private pending = new Uint8Array(0);
  /** Bytes skipped while searching for a valid frame. */
  discardedBytes = 0;
  /** Those of them that came before the first frame: the end of a text reply or of an older stream, not damage. */
  leadingBytes = 0;
  private started = false;
  private readonly frameLength: number;

  constructor(readonly channelCount: ChannelCount) {
    this.frameLength = channelCount * 2 + 4;
  }

  push(chunk: Uint8Array): RawPacket[] {
    const data = new Uint8Array(this.pending.length + chunk.length);
    data.set(this.pending);
    data.set(chunk, this.pending.length);
    const packets: RawPacket[] = [];
    let i = 0;
    while (data.length - i >= this.frameLength) {
      if (
        data[i] === SYNC_1 &&
        data[i + 1] === SYNC_2 &&
        data[i + this.frameLength - 1] === END
      ) {
        const channels = readChannels(data, i + 3, this.channelCount);
        if (channels.every((v) => v <= NPG_LITE.usbMax)) {
          if (!this.started) this.leadingBytes = this.discardedBytes;
          this.started = true;
          packets.push({ counter: data[i + 2], channels });
          i += this.frameLength;
          continue;
        }
      }
      i += 1;
      this.discardedBytes += 1;
    }
    this.pending = data.slice(i);
    return packets;
  }

  /** Damage since the first frame. Before it, everything that could not be read. */
  get damagedBytes(): number {
    return this.started ? this.discardedBytes - this.leadingBytes : this.discardedBytes;
  }

  /** Forgets a half-received frame after an interruption of the stream. */
  dropPending(): void {
    this.discardedBytes += this.pending.length;
    this.pending = new Uint8Array(0);
  }
}

/** Splits one Bluetooth notification into samples. Returns null when its length or a value is impossible. */
export function parseBleNotification(bytes: Uint8Array, channelCount: ChannelCount): RawPacket[] | null {
  const size = channelCount * 2 + 1;
  if (bytes.length === 0 || bytes.length % size !== 0) return null;
  const packets: RawPacket[] = [];
  for (let i = 0; i < bytes.length; i += size) {
    const channels = readChannels(bytes, i + 1, channelCount);
    if (channels.some((v) => v > NPG_LITE.adcMax)) return null;
    packets.push({ counter: bytes[i], channels });
  }
  return packets;
}

/** Which input carries which eye signal, and whether its direction is reversed. */
export interface ChannelRouting {
  horizontal: number;
  vertical: number;
  invertHorizontal: boolean;
  invertVertical: boolean;
}

/** Turns a device sample into a two-channel frame. A missing channel becomes NaN, which validation rejects. */
export function routeSample(sample: NpgSample, routing: ChannelRouting): { timeMs: number; h: number; v: number; afterPause?: true; lateMs?: number } {
  const pick = (channel: number, invert: boolean) => {
    const v = sample.channels[channel] ?? NaN;
    return invert ? NPG_LITE.adcMid * 2 - v : v;
  };
  return {
    timeMs: (sample.index * 1000) / NPG_LITE.sampleRateHz,
    h: pick(routing.horizontal, routing.invertHorizontal),
    v: pick(routing.vertical, routing.invertVertical),
    ...(sample.afterPause ? { afterPause: true } : {}),
    ...(sample.lateMs ? { lateMs: sample.lateMs } : {}),
  };
}
