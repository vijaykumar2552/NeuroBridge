/**
 * Judges what the USB diagnosis found. No access to Windows or to a port in here, so every case can be tested.
 * A board counts as an NPG Lite only after it has said so itself: its USB number belongs to the chip, and many boards share it.
 */
import type { Block, Board } from './board';
import { Finding, Snapshot, chipKind, comName, withoutSerial } from '../../src/hardware/windowsUsb';
import { decode, describe, rate } from './reference';

export * from '../../src/hardware/windowsUsb';

/** Which of the possible frame sizes the bytes really have. The board’s own statement is not used. */
export function frameShape(blocks: Block[]): { channels: number; frames: number } | null {
  const bytes = Uint8Array.from(blocks.flatMap((b) => [...b.bytes]));
  let best: { channels: number; frames: number } | null = null;
  for (let channels = 1; channels <= 8; channels++) {
    const size = 2 * channels + 4;
    let frames = 0;
    for (let i = 0; i + size + 2 < bytes.length; i++)
      if (bytes[i] === 0xc7 && bytes[i + 1] === 0x7c && bytes[i + size - 1] === 1 && bytes[i + size] === 0xc7 && bytes[i + size + 1] === 0x7c && bytes[i + size + 2] === (bytes[i + 2] + 1) % 256) frames++;
    if (frames && frames > (best?.frames ?? 0)) best = { channels, frames };
  }
  return best;
}

const STEP_MS = 2; // 500 samples a second
/** A shorter pause cannot be told from uneven delivery. */
export const SHORTEST_GAP_MS = 12;

/**
 * Samples that the board never took. Its counter only counts what it sends, so they leave no trace there; but from
 * then on everything arrives later, and never catches up. A delay that is caught up again is not a loss.
 */
export function silentGaps(at: Float64Array, breaks: Array<[number, number]> = []): Array<{ afterFrame: number; ms: number; samples: number }> {
  const steps = new Map(breaks);
  const windows: Array<{ frame: number; delay: number }> = [];
  let position = 0;
  let start = 0;
  let least = Infinity;
  for (let n = 0; n < at.length; n++) {
    if (n) position += steps.get(n) ?? 1;
    // The last frame of a block waited least.
    if (n === at.length - 1 || at[n + 1] !== at[n]) least = Math.min(least, at[n] - at[0] - position * STEP_MS);
    if (n - start === 249) {
      windows.push({ frame: start, delay: least });
      start = n + 1;
      least = Infinity;
    }
  }
  // The least delay from here to the end only ever grows. Where it jumps, time was lost for good.
  for (let i = windows.length - 2; i >= 0; i--) windows[i].delay = Math.min(windows[i].delay, windows[i + 1].delay);
  const gaps: Array<{ afterFrame: number; ms: number; samples: number }> = [];
  // At the very end nobody knows yet whether a delay will be caught up.
  for (let i = 1; i < windows.length - 2; i++) {
    const ms = windows[i].delay - windows[i - 1].delay;
    if (ms < SHORTEST_GAP_MS) continue;
    const before = gaps.at(-1);
    if (before && windows[i - 1].frame === before.afterFrame) {
      // One gap in the middle of a window shows in two steps.
      before.afterFrame = windows[i].frame;
      before.ms += ms;
      before.samples = Math.round(before.ms / STEP_MS);
    } else gaps.push({ afterFrame: windows[i].frame, ms, samples: Math.round(ms / STEP_MS) });
  }
  return gaps;
}

/** Codes that can appear when the firmware stretches 0..3249 to 0..4095, as it does on chip revision 0.1. */
const STRETCHED = new Set(Array.from({ length: 4096 }, (_, x) => Math.trunc((x * 4095) / 3249)));

export function measure(blocks: Block[]) {
  const bytes = blocks.reduce((n, b) => n + b.bytes.length, 0);
  const shape = frameShape(blocks);
  if (!shape) return { bytes, channels: null, frames: 0 } as const;
  const d = decode(blocks, shape.channels);
  let lost = 0, repeated = 0, backwards = 0;
  for (const [, step] of d.breaks) step === 0 ? repeated++ : step > 192 ? backwards++ : (lost += step - 1);
  const values = d.channels.flatMap((c) => [...c]);
  const gaps = silentGaps(d.at, d.breaks);
  return {
    bytes,
    channels: shape.channels,
    frames: d.counters.length,
    firstCounter: d.counters[0],
    bytesBeforeFirstFrame: d.junkBefore,
    unreadableBytes: d.junkLater,
    lost,
    repeated,
    backwards,
    /** Not in the counter, only in the time. */
    neverTaken: gaps.reduce((n, g) => n + g.samples, 0),
    gaps,
    rate: d.counters.length > 500 ? rate(d.at, d.breaks) : null,
    aboveTwelveBits: values.filter((v) => v > 4095).length,
    /** Any such value proves that the converter’s values are sent as they are. */
    valuesThatRuleOutStretching: values.filter((v) => !STRETCHED.has(v)).length,
    perChannel: d.channels.map(describe),
  };
}
export type Measured = ReturnType<typeof measure>;

export interface Session {
  kind: Board['kind'];
  port: string;
  opened: boolean;
  /** The words of Windows when the port did not open. */
  failure: string | null;
  reply: string | null;
  /** Everything the board said before it was started. */
  said: string;
  msUntilReply: number | null;
  msFromStartToData: number | null;
  measured: Measured | null;
  /** The board printed its start message after STOP, so it has restarted. */
  restartedByStop: boolean;
  endedEarly: string | null;
  log: string[];
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Asks a board who it is, lets it send for a while and measures. The commands are the ones of Chords, nothing else. */
export async function runSession(open: () => Promise<Board>, port: string, options: { seconds?: number; identityMs?: number; say?: (text: string) => void; keep?: (b: Block) => void } = {}): Promise<Session> {
  const { seconds = 30, identityMs = 6000, say = () => {}, keep = () => {} } = options;
  const s: Session = { kind: 'REAL', port, opened: false, failure: null, reply: null, said: '', msUntilReply: null, msFromStartToData: null, measured: null, restartedByStop: false, endedEarly: null, log: [] };
  const zero = performance.now();
  const note = (text: string) => {
    s.log.push(`${((performance.now() - zero) / 1000).toFixed(2)} s  ${text}`);
    say(text);
  };
  let board: Board;
  try {
    board = await open();
  } catch (e) {
    s.failure = withoutSerial(e instanceof Error ? e.message : String(e));
    note(`${port} could not be opened.`);
    return s;
  }
  s.opened = true;
  s.kind = board.kind;
  note(`${port} is open (${board.kind}).`);
  let phase: 'asking' | 'sending' | 'stopped' = 'asking';
  let after = '';
  let received = 0;
  const stream: Block[] = [];
  const text = new TextDecoder('latin1');
  board.onBlock = (b) => {
    keep(b);
    received += b.bytes.length;
    if (phase === 'asking') s.said = (s.said + text.decode(b.bytes)).slice(-4000);
    else if (phase === 'sending') stream.push(b);
    else after = (after + text.decode(b.bytes)).slice(-4000);
  };
  board.onEnd = (reason) => {
    s.endedEarly ??= reason;
    note(`The port was closed from outside: ${reason}.`);
  };
  try {
    // A stream left running by another program would hide the answer.
    board.send('STOP');
    const asked = performance.now();
    for (let next = 0; !s.reply && !s.endedEarly && performance.now() - asked < identityMs; await wait(10)) {
      if (performance.now() - asked >= next) {
        board.send('WHORU');
        next += 700;
      }
      s.reply = /NPG-LITE\S*(?=\s*\n)/i.exec(s.said)?.[0] ?? null;
    }
    if (!s.reply) {
      note(received ? `No NPG Lite answered. ${received} bytes of something else arrived.` : 'Nothing arrived.');
      return s;
    }
    s.msUntilReply = performance.now() - asked;
    note(`The board answered “${s.reply}”.`);
    phase = 'sending';
    const started = performance.now();
    board.send('START');
    for (let told = 0; !s.endedEarly; await wait(20)) {
      const now = performance.now() - started;
      if (stream.length && s.msFromStartToData === null) {
        s.msFromStartToData = now;
        note(`First bytes ${Math.round(now)} ms after START.`);
      }
      if (now > (stream.length ? s.msFromStartToData! + seconds * 1000 : 5000)) break;
      if (now - told > 10_000) {
        told = now;
        note(`${stream.reduce((n, b) => n + b.bytes.length, 0)} bytes received.`);
      }
    }
    phase = 'stopped';
    if (!s.endedEarly) {
      board.send('STOP');
      await wait(Math.min(1600, seconds * 1000));
      s.restartedByStop = /ESP-ROM|rst:0x/.test(after);
      if (s.restartedByStop) note('The board restarted after STOP.');
    }
    s.measured = measure(stream);
    note(`${s.measured.frames} valid packets in ${s.measured.bytes} bytes.`);
    return s;
  } finally {
    board.onEnd = () => {};
    await board.close();
  }
}

const n = (v: number, digits = 0) => v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** The port to connect to: the one asked for, if Windows lists it, otherwise the first that could be an NPG Lite. */
export function choosePort(s: Snapshot, wanted?: string): { port?: string; why?: string } {
  if (wanted) {
    const port = s.ports.find((p) => p.toUpperCase() === wanted.toUpperCase());
    return port ? { port } : { why: `Windows lists no port ${wanted}, so nothing was tried.` };
  }
  const own = s.devices.find((d) => d.present && d.class === 'Ports' && chipKind(d.id) === 'possible');
  const port = own && comName(own);
  return port ? { port } : { why: 'There is no port that could be an NPG Lite, so nothing was tried.' };
}

export function judgeSession(s: Session): Finding {
  const f: Finding = { stage: 'port-refused', confirmed: [], suspected: [], unknown: [], next: [] };
  if (!s.opened) {
    const text = s.failure ?? '';
    if (/UnauthorizedAccess|denied/i.test(text)) {
      f.confirmed.push(`Windows refused access to ${s.port}: another program is using it.`);
      f.next.push('Close Chords, the NPG Lite Flasher, the Arduino program and other NeuroBridge tabs, then try again.');
    } else if (/does not exist|cannot find/i.test(text)) {
      f.confirmed.push(`${s.port} no longer exists.`);
      f.next.push('Run the check without --connect to see the present ports.');
    } else {
      f.confirmed.push(`${s.port} could not be opened: ${text.split('\n').find((l) => /Exception|Error/.test(l)) ?? text.split('\n')[0]}`);
      f.next.push('Unplug the board, plug it in again and repeat.');
    }
    return f;
  }
  const said = withoutSerial(s.said).replace(/[^\x20-\x7e]+/g, ' ').trim().slice(-200);
  if (!s.reply) {
    f.stage = 'no-answer';
    f.confirmed.push(`${s.port} opens, but nothing on it called itself NPG Lite.`, said ? `It sent: “${said}”` : 'It sent nothing at all.');
    if (/ESP-ROM/.test(said)) f.suspected.push(/download/i.test(said) ? 'The chip waits for new firmware (download mode). Press RESET once.' : 'The chip restarted and its firmware did not answer.');
    f.suspected.push('The board runs other firmware, for example the one for Bluetooth, or it is another ESP32 board.');
    f.unknown.push('Which firmware is on it.');
    f.next.push('Press RESET on the board once and repeat. Do not flash anything to clear this message.');
    return f;
  }
  f.confirmed.push(`The board calls itself “${s.reply}”.`);
  const m = s.measured;
  if (!m || !m.channels) {
    f.stage = 'no-packets';
    f.confirmed.push(m?.bytes ? `${n(m.bytes)} bytes arrived after START, but no valid packet is among them.` : 'After START nothing arrived.');
    f.suspected.push('The firmware uses another format, or the connection damages the data.');
    if (s.endedEarly) f.confirmed.push(`The connection ended by itself: ${s.endedEarly}.`);
    f.next.push('Repeat with another data cable. If it stays, keep the log: it holds the first bytes.');
    return f;
  }
  f.stage = 'data';
  const announced = Number(/-(\d+)CH/i.exec(s.reply)?.[1]) || null;
  f.confirmed.push(
    `${n(m.frames)} valid packets with ${m.channels} channels each, counted from the bytes.${announced === m.channels ? ' This agrees with its answer.' : announced ? ` Its answer says ${announced}!` : ' Its answer names no number.'}`,
    `By the counter: ${m.lost} lost, ${m.repeated} repeated, ${m.backwards} out of order. ${m.unreadableBytes} unreadable bytes.`,
    m.neverTaken ? `By the clock: about ${m.neverTaken} samples were never taken, in ${m.gaps.length} pause${m.gaps.length > 1 ? 's' : ''}. The counter does not show them.` : `By the clock: no pause of ${SHORTEST_GAP_MS} ms or more.`
  );
  if (m.rate) f.confirmed.push(`${n(m.rate.hz, 3)} ± ${n(m.rate.errorHz, 3)} samples a second, by the clock of this computer, over ${n(m.rate.seconds, 1)} s.`);
  if (m.aboveTwelveBits) f.confirmed.push(`${m.aboveTwelveBits} values are above 4095. This firmware stretches the values of the converter.`);
  else if (m.valuesThatRuleOutStretching) f.confirmed.push('All values lie between 0 and 4095, and they are sent as the converter gives them.');
  m.perChannel.forEach((c, i) => {
    if (c.peakToPeak === 0) f.confirmed.push(`CH${i + 1} always has the value ${c.min}.`);
    else if (c.atBottom + c.atTop > 0.01) f.confirmed.push(`CH${i + 1} is at a limit of the converter in ${n((c.atBottom + c.atTop) * 100, 1)} % of the samples.`);
  });
  if (s.restartedByStop) f.confirmed.push('The board restarts when it is stopped.');
  if (s.endedEarly) f.confirmed.push(`The connection ended by itself: ${s.endedEarly}.`);
  f.unknown.push('What the values mean in microvolts: the board does not report its amplification.', 'Whether an input measures correctly: that needs a known signal.');
  f.next.push(`Compare with Chords: npx.cmd tsx scripts/usb-validation/compare.ts --port=${s.port} --out=usb-result`);
  return f;
}
