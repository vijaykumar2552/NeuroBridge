/** Gives the same bytes at the same time to several pages that believe they opened a serial port of their own. */
import type { Page } from '../browser';
import { Block, Board, writeBlock } from './board';

/** A stand-in for Chrome's serial port. Commands go to the hub, bytes come from it. */
export const PORT = `(() => {
  let feed = null;
  const port = Object.assign(new EventTarget(), {
    readable: null, writable: null,
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    async open(o) {
      window.__baud = o.baudRate;
      port.readable = new ReadableStream({ start: (c) => { feed = c; }, cancel: () => { feed = null; } });
      port.writable = new WritableStream({ write: (b) => __toHub(new TextDecoder().decode(b)) });
      __toHub('OPEN');
    },
    async close() { feed = null; port.readable = port.writable = null; __toHub('CLOSE'); },
    async forget() {}, async setSignals() {}, async getSignals() { return {}; },
  });
  window.__fromHub = (b64) => { const s = atob(b64); feed?.enqueue(Uint8Array.from(s, (c) => c.charCodeAt(0))); };
  const serial = Object.assign(new EventTarget(), { requestPort: async () => port, getPorts: async () => [] });
  Object.defineProperty(navigator, 'serial', { value: serial });
})();`;

export class Hub {
  /** Every byte since the port was opened, as it came. */
  readonly capture: Block[] = [];
  /** Everything after START. */
  readonly stream: Block[] = [];
  readonly commands: string[] = [];
  reply = '';
  ended: string | null = null;
  private started = false;
  private readers = new Map<Page, { name: string; open: boolean }>();
  private waiting: number[] = [];
  private flushing: ReturnType<typeof setInterval>;
  private text = '';

  constructor(readonly board: Board) {
    board.onBlock = (block) => {
      this.capture.push(block);
      if (!this.started) {
        this.text += new TextDecoder().decode(block.bytes);
        this.reply = /NPG-LITE\S*(?=\r?\n)/.exec(this.text)?.[0] ?? this.reply;
        return;
      }
      this.stream.push(block);
      this.waiting.push(...block.bytes);
    };
    board.onEnd = (reason) => (this.ended = reason);
    // Bundles of 10 ms, all to every page in the same turn.
    this.flushing = setInterval(() => {
      if (!this.waiting.length) return;
      const bytes = this.waiting;
      this.waiting = [];
      for (const [page, r] of this.readers) if (r.open) this.give(page, Uint8Array.from(bytes));
    }, 10);
  }

  private give(page: Page, bytes: Uint8Array): void {
    void page.send('Runtime.evaluate', { expression: `__fromHub('${Buffer.from(bytes).toString('base64')}')` }).catch(() => undefined);
  }

  async attach(page: Page, name: string): Promise<void> {
    const reader = { name, open: false };
    this.readers.set(page, reader);
    await page.send('Runtime.addBinding', { name: '__toHub' });
    const before = page.onEvent.bind(page);
    page.onEvent = (method, p) => {
      if (method !== 'Runtime.bindingCalled' || p.name !== '__toHub') return before(method, p);
      const command = String(p.payload).trim();
      this.commands.push(`${name}: ${command}`);
      // The board has been asked already. Its own words are passed on.
      if (command === 'WHORU') this.give(page, new TextEncoder().encode(`${this.reply}\r\n`));
      if (command === 'START') reader.open = true;
      if (command === 'STOP' || command === 'CLOSE') reader.open = false;
    };
  }

  /** Asks the board who it is, as both programs do. */
  async identify(): Promise<string> {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    this.board.send('STOP');
    await wait(1200);
    for (let i = 0; i < 8 && !this.reply; i++) {
      this.board.send('WHORU');
      await wait(700);
    }
    if (!this.reply) throw new Error(`No reply to WHORU. Received: ${JSON.stringify(this.text.slice(-300))}`);
    return this.reply;
  }

  get allOpen(): boolean {
    return [...this.readers.values()].every((r) => r.open);
  }

  start(): void {
    this.started = true;
    this.board.send('START');
  }

  file(): Buffer {
    return Buffer.concat(this.capture.map(writeBlock));
  }

  async close(): Promise<void> {
    clearInterval(this.flushing);
    await this.board.close();
  }
}
