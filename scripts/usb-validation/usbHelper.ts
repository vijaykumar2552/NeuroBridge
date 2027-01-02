/**
 * Lets the page look at the USB sockets of this computer. A page cannot do that by itself, and it is told only what
 * `windows.ps1` reads: no port is opened, nothing is sent to a device. It is part of the local server of
 * `npm run dev` and `npm run preview` and answers only this computer and only pages of that server.
 *
 * The answer is a stream of JSON lines: `snapshot`, then `change` for every change, and a fresh `snapshot` after it.
 * `unavailable` with a reason when Windows cannot be asked.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { Change, Snapshot, USB_HELPER_PATH, applyChange, publicChange, publicSnapshot } from '../../src/hardware/windowsUsb.ts';
import { AskWindows, askWindows } from './windows.ts';

/** Why a request is refused, or null. Other computers and other websites must not learn what is plugged in here. */
export function refusal(req: Pick<IncomingMessage, 'method' | 'headers'> & { socket: { remoteAddress?: string } }): string | null {
  const from = req.socket.remoteAddress ?? '';
  if (!/^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(from)) return 'not from this computer';
  // Another name for this computer could belong to a website that pointed its address here.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host ?? '')) return 'not under the name localhost';
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return 'from another website';
  return req.method === 'GET' ? null : 'only GET';
}

interface Options {
  ask?: AskWindows;
  platform?: string;
  /** So long the probe goes on after the last page has left, so that changing the screen does not start it anew. */
  lingerMs?: number;
  /** Windows needs a moment to name a new port. */
  settleMs?: number;
}

export class UsbHelper {
  private clients = new Set<ServerResponse>();
  private watching: { stop: () => void } | null = null;
  private starting = false;
  private snapshot: Snapshot | null = null;
  private lookedAt = 0;
  private looking = false;
  private again = false;
  private linger: NodeJS.Timeout | null = null;
  private settle: NodeJS.Timeout | null = null;
  private readonly ask: AskWindows;
  private readonly platform: string;
  private readonly lingerMs: number;
  private readonly settleMs: number;

  constructor({ ask = askWindows, platform = process.platform, lingerMs = 10_000, settleMs = 1500 }: Options = {}) {
    this.ask = ask;
    this.platform = platform;
    this.lingerMs = lingerMs;
    this.settleMs = settleMs;
  }

  handle = (req: IncomingMessage, res: ServerResponse): void => {
    const no = refusal(req);
    if (no) {
      res.writeHead(403, { 'Content-Type': 'text/plain' }).end(`Refused: ${no}.`);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.flushHeaders();
    if (process.env.NEUROBRIDGE_USB_HELPER === 'off' || this.platform !== 'win32') {
      res.end(`${JSON.stringify({ kind: 'unavailable', reason: this.platform === 'win32' ? 'off' : 'windows-only' })}\n`);
      return;
    }
    if (this.linger) clearTimeout(this.linger);
    this.linger = null;
    this.clients.add(res);
    res.once('close', () => {
      this.clients.delete(res);
      if (this.clients.size === 0) this.linger = setTimeout(this.close, this.lingerMs);
    });
    if (this.snapshot && this.watching) {
      res.write(this.line('snapshot', this.snapshot));
      if (Date.now() - this.lookedAt > 3000) void this.look();
    } else void this.start();
  };

  /** Ends the probe and every answer. */
  close = (): void => {
    if (this.linger) clearTimeout(this.linger);
    if (this.settle) clearTimeout(this.settle);
    this.linger = this.settle = null;
    this.watching?.stop();
    this.watching = null;
    this.snapshot = null;
    for (const res of this.clients) res.end();
  };

  private line = (kind: string, data: object) => `${JSON.stringify({ kind, ...data })}\n`;
  private tell(kind: string, data: object): void {
    for (const res of this.clients) res.write(this.line(kind, data));
  }
  private fail(error: unknown): void {
    this.tell('unavailable', { reason: 'failed', detail: error instanceof Error ? error.message : String(error) });
    this.close();
  }

  private async start(): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    try {
      const { snapshot, stop } = await this.ask(true, this.onChange, () => this.fail(new Error('The look at Windows ended unexpectedly.')));
      // Everybody may have left meanwhile, and the time to linger may be over.
      if (this.clients.size === 0 && !this.linger) return stop();
      this.watching = { stop };
      this.take(snapshot);
    } catch (e) {
      this.fail(e);
    } finally {
      this.starting = false;
    }
  }

  private take(s: Snapshot): void {
    this.snapshot = publicSnapshot(s);
    this.lookedAt = Date.now();
    this.tell('snapshot', this.snapshot);
  }

  private onChange = (full: Change): void => {
    if (!this.snapshot) return;
    const c = publicChange(full);
    this.snapshot = applyChange(this.snapshot, c);
    this.tell('change', c);
    if (this.settle) clearTimeout(this.settle);
    this.settle = setTimeout(() => void this.look(), this.settleMs);
  };

  /** Sockets and ports are watched all the time; drivers and names only come with a full look. */
  private async look(): Promise<void> {
    if (this.looking) {
      this.again = true;
      return;
    }
    this.looking = true;
    try {
      do {
        this.again = false;
        const { snapshot } = await this.ask(false);
        if (this.watching) this.take(snapshot);
      } while (this.again && this.watching);
    } catch (e) {
      if (this.watching) this.fail(e);
    } finally {
      this.looking = false;
    }
  }
}

export function usbHelper(): Plugin {
  const helper = new UsbHelper();
  const attach = (server: { middlewares: { use: (path: string, run: typeof helper.handle) => unknown }; httpServer: { once: (event: 'close', run: () => void) => unknown } | null }) => {
    server.middlewares.use(USB_HELPER_PATH, helper.handle);
    server.httpServer?.once('close', helper.close);
  };
  return { name: 'neurobridge-usb-helper', configureServer: attach, configurePreviewServer: attach };
}
