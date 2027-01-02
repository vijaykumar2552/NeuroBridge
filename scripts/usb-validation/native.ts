/**
 * One program alone with the real board, through Chrome's own USB access. No stand-in and no hub: the commands are
 * those of the program, and Chrome reads the port.
 *
 *   npx tsx scripts/usb-validation/native.ts --app=neurobridge --out=DIR [--seconds=60]
 *   npx tsx scripts/usb-validation/native.ts --app=chords --out=DIR
 *
 * Chrome normally asks the person which port a page may use. Here the port is allowed beforehand, for one page, in a
 * throwaway browser profile that is deleted afterwards. The person's own Chrome is not touched.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, sleep } from '../browser';
import { CHORDS_URL, Chords, NeuroBridge } from './pages';

const arg = (name: string, other = '') => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other;
const app = arg('app', 'neurobridge');
const out = path.resolve(arg('out', 'usb-validation-result'));
const seconds = Number(arg('seconds', '45'));
mkdirSync(out, { recursive: true });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const found = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `ConvertTo-Json @(Get-PnpDevice -PresentOnly -Class Ports -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'VID_303A&PID_1001' } | Select-Object FriendlyName, InstanceId)`], { encoding: 'utf8' }) || '[]') as Array<{ FriendlyName: string; InstanceId: string }>;
if (!found.length) throw new Error('No board with the USB number 303A:1001 is connected.');
console.log('port', found[0].FriendlyName, found[0].InstanceId);

const port = 4194;
const origin = app === 'chords' ? new URL(CHORDS_URL).origin + ':443' : `http://localhost:${port}`;
let server: Awaited<ReturnType<typeof preview>> | null = null;
if (app !== 'chords') {
  const dist = path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
  await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
  server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port, strictPort: true, host: 'localhost' } });
}
const browser = await Browser.launch(['--enable-unsafe-swiftshader'], {
  profile: { content_settings: { exceptions: { serial_chooser_data: { [`${origin},*`]: { setting: { 'chosen-objects': [{ name: found[0].FriendlyName, device_instance_id: found[0].InstanceId }] } } } } } },
});
/** The allowed port instead of the list to choose from. Everything after that is Chrome's own. */
const ALLOWED = `Object.defineProperty(Object.getPrototypeOf(navigator.serial), 'requestPort', { value: async () => { const [p] = await navigator.serial.getPorts(); if (!p) throw new DOMException('No port is allowed.', 'NotFoundError'); return p; } });`;
const result: Record<string, unknown> = { app, port: found[0], startedAt: new Date().toISOString() };
if (app === 'chords') {
  const c = await Chords.open(browser, { native: ALLOWED });
  result.version = await c.version();
  await c.connect();
  await sleep(8000);
  await c.allChannels(5);
  await c.filter(false, 'circle-off', 'off');
  await c.record();
  await sleep(seconds * 1000);
  await c.record();
  await sleep(500);
  const rows = await c.rows();
  let broken = 0;
  rows.forEach((r, i) => i && (r[0] - rows[i - 1][0] + 256) % 256 !== 1 && broken++);
  Object.assign(result, { settings: await c.settingsNow(), rows: rows.length, seconds, counterBreaks: broken, channels: rows[0]?.slice(1).map((_, k) => { const v = rows.map((r) => r[k + 1] * 2048); return { min: Math.min(...v), max: Math.max(...v), mean: v.reduce((s, x) => s + x, 0) / v.length }; }) });
  await c.filter(true, 'circle-off', 'off');
  await sleep(6000);
  await c.page.screenshot(path.join(out, 'native-chords.png'));
  await c.page.click('Disconnect');
} else {
  const n = await NeuroBridge.open(browser, server!.resolvedUrls!.local[0], { native: ALLOWED });
  await n.connect();
  await n.page.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'LIVE'`, 15000);
  await n.show('Signal Visualizer');
  await n.set({ seconds: 5, shown: 'raw' });
  await sleep(seconds * 1000);
  const held = await n.held();
  Object.assign(result, { source: await n.source(), device: await n.device(), health: await n.health(), measured: held.measured, missing: held.missing, rejected: held.rejected, invalid: held.invalid });
  await n.page.screenshot(path.join(out, 'native-neurobridge.png'));
  // Unplugging is for the person. Here the app lets go of the port properly, and must be able to take it again.
  await n.page.eval(`__props((p) => p.device && typeof p.device.attempts === 'function').device.disconnect()`);
  await sleep(1500);
  await n.connect();
  await n.page.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'LIVE'`, 15000);
  await sleep(3000);
  result.afterReconnect = await n.device();
  result.errors = n.page.errors;
  await n.page.eval(`__props((p) => p.device && typeof p.device.attempts === 'function').device.disconnect()`);
}
await sleep(1500);
await browser.close();
await server?.close();
writeFileSync(path.join(out, `native-${app}.json`), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1).slice(0, 6000));
process.exit(0);
