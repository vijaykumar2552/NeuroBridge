/** Sources of bytes for the validation: the real board through bridge.ps1, a saved capture, or an artificial board. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Block {
  /** Clock of the reading program, in ms. */
  at: number;
  bytes: Uint8Array;
}
export interface Board {
  /** REAL only for a port of this computer. Printed on every result. */
  kind: 'REAL' | 'REPLAY' | 'ARTIFICIAL';
  name: string;
  onBlock: (block: Block) => void;
  onEnd: (reason: string) => void;
  log: string[];
  send(command: string): void;
  close(): Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));

export async function openPort(port: string, signals = false): Promise<Board> {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'bridge.ps1'), '-Port', port, ...(signals ? ['-Signals'] : [])], { stdio: ['pipe', 'pipe', 'pipe'] });
  const board: Board = {
    kind: 'REAL',
    name: port,
    onBlock: () => {},
    onEnd: () => {},
    log: [],
    send: (c) => void child.stdin.write(`${c}\n`),
    async close() {
      if (child.exitCode !== null) return;
      const gone = new Promise((r) => child.once('exit', r));
      child.stdin.write('STOP\nQUIT\n');
      await Promise.race([gone, new Promise((r) => setTimeout(r, 4000))]);
      if (child.exitCode === null) child.kill();
    },
  };
  let rest: Buffer = Buffer.alloc(0);
  child.stdout.on('data', (d: Buffer) => {
    rest = rest.length ? Buffer.concat([rest, d]) : d;
    let i = 0;
    while (rest.length - i >= 12) {
      const n = rest.readInt32LE(i + 8);
      if (rest.length - i < 12 + n) break;
      board.onBlock({ at: rest.readDoubleLE(i), bytes: new Uint8Array(rest.subarray(i + 12, i + 12 + n)) });
      i += 12 + n;
    }
    rest = rest.subarray(i);
  });
  await new Promise<void>((resolve, reject) => {
    child.stderr.on('data', (d) => {
      const text = String(d);
      board.log.push(...text.split(/\r?\n/).filter(Boolean));
      if (text.includes('OPEN ')) resolve();
    });
    child.once('exit', (code) => {
      reject(new Error(`The port ${port} could not be used (${code}).\n${board.log.join('\n')}`));
      board.onEnd(`bridge ended (${code})`);
    });
  });
  return board;
}

/** Channels x samples of made-up signals, with a known answer. `n` counts samples since START. */
export type Signal = (channel: number, n: number) => number;
export const KNOWN_SIGNAL: Signal = (c, n) => {
  const s = (hz: number, peak: number) => peak * Math.sin((2 * Math.PI * hz * n) / 500);
  const v = [
    2048 + s(10.25390625, 400), // exactly on line 21 of 1024
    2048 + s(5, 300) + s(20, 150), // two tones, not on lines
    1500 + s(1, 500), // slow, off centre
    2048 + s(50, 600), // mains hum
    2048 + 2600 * Math.sin((2 * Math.PI * 2 * n) / 500), // too large: clipped
    1234, // flat
  ][c];
  return Math.max(0, Math.min(4095, Math.round(v)));
};

export function artificialBoard(options: { signal?: Signal; channels?: 3 | 6; rateHz?: number; damage?: (frame: number[], n: number) => number[] } = {}): Board {
  const { signal = KNOWN_SIGNAL, channels = 6, rateHz = 500, damage } = options;
  let timer: ReturnType<typeof setInterval> | undefined;
  let busy = Promise.resolve();
  const zero = performance.now();
  const board: Board = {
    kind: 'ARTIFICIAL',
    name: 'artificial board',
    onBlock: () => {},
    onEnd: () => {},
    log: [],
    send(command) {
      busy = busy.then(async () => {
        clearInterval(timer);
        board.log.push(`SENT ${command} ${(performance.now() - zero).toFixed(1)}`);
        if (command === 'STOP') await new Promise((r) => setTimeout(r, 200));
        if (command === 'WHORU') give(new TextEncoder().encode(`NPG-LITE-${channels}CH\r\n`));
        if (command !== 'START') return;
        const start = performance.now();
        let n = 0;
        timer = setInterval(() => {
          const due = Math.floor(((performance.now() - start) * rateHz) / 1000);
          const out: number[] = [];
          for (; n < due; n++) {
            const frame = [0xc7, 0x7c, (n + 1) % 256];
            for (let c = 0; c < channels; c++) {
              const v = signal(c, n);
              frame.push(v >> 8, v & 255);
            }
            frame.push(1);
            out.push(...(damage ? damage(frame, n) : frame));
          }
          if (out.length) give(Uint8Array.from(out));
        }, 8);
      });
    },
    async close() {
      clearInterval(timer);
    },
  };
  const give = (bytes: Uint8Array) => board.onBlock({ at: performance.now() - zero, bytes });
  return board;
}

export function readCapture(file: string): Block[] {
  const data = readFileSync(file);
  const blocks: Block[] = [];
  for (let i = 0; i + 12 <= data.length; ) {
    const n = data.readInt32LE(i + 8);
    blocks.push({ at: data.readDoubleLE(i), bytes: new Uint8Array(data.subarray(i + 12, i + 12 + n)) });
    i += 12 + n;
  }
  return blocks;
}
export function writeBlock({ at, bytes }: Block): Buffer {
  const head = Buffer.alloc(12);
  head.writeDoubleLE(at, 0);
  head.writeInt32LE(bytes.length, 8);
  return Buffer.concat([head, bytes]);
}
