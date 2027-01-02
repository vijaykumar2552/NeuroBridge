/**
 * Which USB devices this computer has, for looking only. Two sources: the browser, which knows just the ports it was
 * allowed to use, and the local server of this project, which can ask Windows. Connecting is not done in here.
 */
import { SerialPortLike, usbChip, usbInfo } from '../device/npgLiteConnection';
import type { DiagnosticEvent } from '../utils/diagnostics';
import { Change, Snapshot, Socket, USB_HELPER_PATH, applyChange, chipKind } from './windowsUsb';

export interface Discovery {
  /** `none`: Windows cannot be asked from here. `lost`: it could, and the connection to the local server ended. */
  helper: 'off' | 'starting' | 'ready' | 'none' | 'lost';
  why: string | null;
  /** What Windows said last. Old as soon as `helper` is no longer `ready`. */
  snapshot: Snapshot | null;
  /** When this computer last heard from the helper. */
  heardAt: number | null;
  /** USB numbers of the connected serial ports that this page may use. Null when the browser cannot tell. */
  granted: Array<string | null> | null;
  events: DiagnosticEvent[];
}

const WHY = {
  elsewhere: 'Windows can only be asked when the app runs on this computer with “npm run dev” or “npm run preview”.',
  'windows-only': 'The look at the USB sockets is made for Windows. This computer uses another system.',
  off: 'The look at the USB sockets is switched off for this server.',
  failed: 'Windows could not be asked.',
  lost: 'The local server no longer answers.',
};
type Message = ({ kind: 'snapshot' } & Snapshot) | ({ kind: 'change' } & Change) | { kind: 'unavailable'; reason: string; detail?: string };

interface SerialLike {
  getPorts?: () => Promise<SerialPortLike[]>;
  addEventListener?: (type: string, run: () => void) => void;
  removeEventListener?: (type: string, run: () => void) => void;
}
const serial = (): SerialLike | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { serial?: SerialLike }).serial);

const MAX_EVENTS = 200;
const socketName = (x: Socket) => `${x.typeC ? 'USB-C socket' : 'Socket'} ${x.port}${x.outside === false ? ' inside the computer' : ''}`;
/** A device may be named by its number, never by a serial number. */
const what = (usb: string) => `${usb}${chipKind(usb) === 'possible' ? ', the number of the board’s chip' : ', not the board'}`;

export class UsbDiscovery {
  private state: Discovery = { helper: 'off', why: null, snapshot: null, heardAt: null, granted: null, events: [] };
  private listeners = new Set<() => void>();
  private abort: AbortController | null = null;

  constructor(private readonly here = typeof location === 'undefined' ? '' : location.hostname) {}

  subscribe = (run: () => void): (() => void) => {
    this.listeners.add(run);
    return () => this.listeners.delete(run);
  };
  get = (): Discovery => this.state;
  private set(patch: Partial<Discovery>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((run) => run());
  }
  private log(tone: DiagnosticEvent['tone'], text: string): void {
    this.set({ events: [...this.state.events.slice(1 - MAX_EVENTS), { at: Date.now(), tone, text, part: 'USB' }] });
  }
  clearEvents(): void {
    this.set({ events: [] });
  }

  /** Looks until `stop`. Safe to call again: it starts over. */
  start = (): void => {
    this.abort?.abort();
    this.abort = new AbortController();
    const { signal } = this.abort;
    void this.followBrowser(signal);
    void this.followWindows(signal);
  };
  stop = (): void => {
    this.abort?.abort();
    this.abort = null;
    // What Windows said a while ago says nothing about now.
    this.set({ helper: 'off', why: null, snapshot: null });
  };

  private async followBrowser(signal: AbortSignal): Promise<void> {
    const s = serial();
    if (!s?.getPorts) return;
    const look = async () => {
      const ports = await s.getPorts!().catch(() => null);
      if (!signal.aborted) this.set({ granted: ports && ports.map((p) => usbChip(usbInfo(p))) });
    };
    for (const [type, text] of [['connect', 'The browser reports: a serial port that this page may use was plugged in.'], ['disconnect', 'The browser reports: a serial port that this page may use is gone.']] as const) {
      const run = () => {
        this.log(type === 'connect' ? 'ok' : 'warn', text);
        void look();
      };
      s.addEventListener?.(type, run);
      signal.addEventListener('abort', () => s.removeEventListener?.(type, run));
    }
    await look();
  }

  private async followWindows(signal: AbortSignal): Promise<void> {
    const none = (why: string, detail?: string) => {
      if (this.state.why !== why) this.log('info', detail ? `${why} ${detail}` : why);
      this.set({ helper: 'none', why, snapshot: null });
    };
    if (!['localhost', '127.0.0.1', '[::1]'].includes(this.here)) return none(WHY.elsewhere);
    this.set({ helper: 'starting', why: null, snapshot: null });
    try {
      const answer = await fetch(USB_HELPER_PATH, { signal, cache: 'no-store' });
      if (!answer.ok || !answer.body || !answer.headers.get('content-type')?.startsWith('application/x-ndjson')) return none(WHY.elsewhere);
      const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (signal.aborted) return;
        if (done) break;
        const lines = (rest + value).split('\n');
        rest = lines.pop()!;
        for (const line of lines) if (line) this.hear(JSON.parse(line) as Message, none);
        if (this.state.helper === 'none') return;
      }
    } catch (e) {
      if (signal.aborted) return;
      if (this.state.helper === 'starting') return none(WHY.elsewhere, e instanceof Error ? e.message : undefined);
    }
    this.log('warn', WHY.lost);
    this.set({ helper: 'lost', why: WHY.lost, snapshot: null });
  }

  private hear(m: Message, none: (why: string, detail?: string) => void): void {
    if (m.kind === 'unavailable') return none(WHY[m.reason as 'off' | 'failed' | 'windows-only'] ?? WHY.failed, m.detail);
    const before = this.state.snapshot;
    if (m.kind === 'change') {
      if (!before) return;
      for (const s of m.sockets) this.log(s.code >= 2 && s.code <= 8 ? 'bad' : 'info', `${socketName(s)}: ${s.state}${s.usb ? `, ${what(s.usb)}` : ''}.`);
      this.tellPorts(before.ports, m.ports);
      this.set({ snapshot: applyChange(before, m), heardAt: Date.now() });
      return;
    }
    const { kind: _, ...snapshot } = m;
    if (before) this.tellPorts(before.ports, snapshot.ports);
    else {
      const asked = snapshot.sockets.filter((s) => s.code >= 0);
      this.log('info', `Windows was asked: ${asked.length} USB sockets, ${asked.filter((s) => s.usb).length} with a device. Serial ports: ${snapshot.ports.join(', ') || 'none'}.`);
      const board = asked.find((s) => s.usb && chipKind(s.usb) === 'possible');
      this.log(board ? 'ok' : 'warn', board ? `${socketName(board)}: ${what(board.usb!)}.` : 'No socket reports the number of the board’s chip.');
    }
    this.set({ helper: 'ready', why: null, snapshot, heardAt: Date.now() });
  }
  private tellPorts(before: string[], now: string[]): void {
    for (const p of now) if (!before.includes(p)) this.log('ok', `${p} appeared.`);
    for (const p of before) if (!now.includes(p)) this.log('warn', `${p} is gone.`);
  }
}
