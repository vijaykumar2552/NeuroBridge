import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { Change, Snapshot } from '../../src/hardware/windowsUsb';

export interface Asked {
  snapshot: Snapshot;
  /** Ends the watching. */
  stop: () => void;
}
export type AskWindows = (watch: boolean, onChange?: (c: Change) => void, onEnd?: () => void) => Promise<Asked>;

/** Runs `windows.ps1`, which only reads. With `watch`, `onChange` is called until `stop`; `onEnd` when it ended by itself. */
export const askWindows: AskWindows = (watch, onChange = () => {}, onEnd = () => {}) => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'windows.ps1');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...(watch ? ['-Watch', '-Parent', String(process.pid)] : [])], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let errors = '';
  let stopped = false;
  const stop = () => {
    stopped = true;
    child.kill();
  };
  child.stderr.on('data', (d) => (errors += d));
  return new Promise((resolve, reject) => {
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (!line.startsWith('{')) return;
      const { kind, ...data } = JSON.parse(line) as { kind: string };
      if (kind === 'change') onChange(data as Change);
      else resolve({ snapshot: data as Snapshot, stop });
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      reject(new Error(`Windows could not be asked (${code}). ${errors.trim().slice(0, 400)}`));
      if (watch && !stopped) onEnd();
    });
  });
};
