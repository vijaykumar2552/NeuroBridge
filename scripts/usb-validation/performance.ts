/**
 * How fast the picture follows the signal, and what it costs. ARTIFICIAL DATA: six inputs, 500 samples per second, in
 * bundles of 10 as a cable delivers them. The time on the cable and in the board is not part of it.
 *
 *   npx tsx scripts/usb-validation/performance.ts [--seconds=20] [--gpu] [--screen="EOG Control Centre"]
 */
import { mkdtempSync } from 'node:fs';
import { cpus, release, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { CounterUnwrapper, SerialFrameParser } from '../../src/device/npgLiteProtocol';
import { DisplayFilterChain, EOG_FILTER, design } from '../../src/dsp/displayFilter';
import { SignalHistory } from '../../src/dsp/signalHistory';
import { Browser, sleep } from '../browser';
import { NeuroBridge } from './pages';

const seconds = Number(process.argv.find((a) => a.startsWith('--seconds='))?.slice(10) ?? 20);
const screen = process.argv.find((a) => a.startsWith('--screen='))?.slice(9) ?? 'Signal Visualizer';
/** The Control Centre draws the two eye signals only. */
const lanes = screen === 'Signal Visualizer' ? 6 : 2;
const at = (list: number[], p: number) => list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))];
console.log(`Computer: ${cpus()[0].model.trim()}, ${cpus().length} threads, Windows ${release()}, Node ${process.version}`);

// Without a picture: one hour of six inputs as bytes, in pieces of 997 bytes, through parser, counter, memory and filters.
{
  const total = 3600 * 500;
  const parser = new SerialFrameParser(6);
  const counter = new CounterUnwrapper();
  const history = new SignalHistory(500);
  const chains = Array.from({ length: 6 }, () => new DisplayFilterChain(design(EOG_FILTER, 500).stages));
  const value = (n: number, c: number) => (n * (c + 3)) % 4096;
  let n = 0;
  let wrong = 0;
  let sum = 0;
  let block = new Uint8Array(16 * 5000);
  let busy = 0;
  let heap = 0;
  for (let sent = 0; sent < total; sent += 5000) {
    for (let i = 0; i < 5000; i++) {
      const k = sent + i;
      block.set([0xc7, 0x7c, k & 255], i * 16);
      for (let c = 0; c < 6; c++) block.set([value(k, c) >> 8, value(k, c) & 255], i * 16 + 3 + c * 2);
      block[i * 16 + 15] = 1;
    }
    const t = performance.now();
    for (let b = 0; b < block.length; b += 997) {
      for (const p of parser.push(block.subarray(b, b + 997))) {
        const index = counter.next(p.counter, (n * 1000) / 500);
        history.push((index * 1000) / 500, p.channels);
        for (let c = 0; c < 6; c++) {
          if (p.channels[c] !== value(n, c)) wrong += 1;
          sum += chains[c].process(p.channels[c]);
        }
        n += 1;
      }
    }
    busy += performance.now() - t;
    if (sent === total / 2) heap = process.memoryUsage().heapUsed;
  }
  console.log(`One hour of data: ${n.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} samples per input, ${wrong} wrong values, ${history.missing} missing, ${parser.discardedBytes} bytes dropped, ${history.length.toLocaleString('en-US')} held (the last ${history.seconds} s).`);
  console.log(`Needs ${(busy / 1000).toFixed(1)} s, that is ${Math.round(3600 / (busy / 1000)).toLocaleString('en-US')} times as fast as it arrives. Memory from the middle to the end: ${((process.memoryUsage().heapUsed - heap) / 1e6).toFixed(1)} MB. ${Number.isFinite(sum) ? '' : 'FILTERS UNSTABLE'}`);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port: 4197, strictPort: false } });
const gpu = process.argv.includes('--gpu');
const browser = await Browser.launch(gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : ['--enable-unsafe-swiftshader']);
try {
  // The step is seen in the picture as soon as the end of a line of the first lane has moved by 15 pixels.
  const WATCH = `window.__late = []; window.__frames = 0; window.__step = null;
    { const C = CanvasRenderingContext2D.prototype, { beginPath, lineTo, setTransform } = C; let first = true, last = null;
      C.setTransform = function (...a) { if (this.canvas.dataset.testid === 'scope-raw') __frames += 1; return setTransform.apply(this, a); };
      C.beginPath = function () { if (this.canvas.dataset.testid === 'scope-raw') this.__n = 0; return beginPath.call(this); };
      C.lineTo = function (x, y) { if (this.canvas.dataset.testid === 'scope-raw') { this.__n++; const s = __step; if (s && !s.seen && this.__n > 200 && y < s.line && y > 8) { s.seen = true; const made = s.made; requestAnimationFrame(() => __late.push(performance.now() - made)); } } return lineTo.call(this, x, y); }; }`;
  const nb = await NeuroBridge.open(browser, server.resolvedUrls!.local[0], { also: WATCH });
  const version = await browser.send('Browser.getVersion');
  await nb.show(screen);
  await nb.page.eval(`(() => {
    const push = __engine.useLive({ label: 'performance test', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 } });
    const began = performance.now(); let n = 0; window.__level = 2048;
    window.__feed = setInterval(() => { for (; n < (performance.now() - began) / 2 - 10; ) { if (__step && __step.made === null) { __step.made = performance.now(); __level = 3600; }
      push(Array.from({ length: 10 }, () => { const inputs = Array.from({ length: 6 }, (_, c) => (c ? 2048 + 300 * Math.sin(n / 40 + c) : __level) + Math.round(Math.random() * 6)); return { timeMs: n++ * 2, h: inputs[0], v: inputs[1], inputs }; })); } }, 4);
  })()`);
  await nb.set({ seconds: 1, range: 2048, shown: 'both' });
  await sleep(2000);
  const lane = await nb.page.eval<number>(`document.querySelector('[data-testid=scope-raw]').clientHeight`);
  for (let i = 0; i < 15; i++) {
    await nb.page.eval(`__step = { made: null, seen: false, line: 28 + ${(lane - 34) / lanes - 20} * 0.35 }`);
    await sleep(300 + Math.random() * 60);
    await nb.page.eval('__step = null; __level = 2048;');
    // Until the step has left the picture.
    await sleep(1200);
  }
  const late = await nb.page.eval<number[]>('__late');
  await nb.set({ seconds: 5 });
  await sleep(5000);
  const metrics = async () => Object.fromEntries((await nb.page.send('Performance.getMetrics')).metrics.map((m: { name: string; value: number }) => [m.name, m.value]));
  await nb.page.send('Performance.enable');
  await nb.page.send('HeapProfiler.collectGarbage');
  const a = await metrics();
  const from = performance.now();
  const frames = await nb.page.eval<number>('__frames');
  const memory: string[] = [];
  while (performance.now() - from < seconds * 1000) {
    await sleep(Math.min(60_000, from + seconds * 1000 - performance.now()));
    await nb.page.send('HeapProfiler.collectGarbage');
    memory.push(((await metrics()).JSHeapUsedSize / 1e6).toFixed(1));
  }
  const b = await metrics();
  const shown = ((await nb.page.eval<number>('__frames')) - frames) / ((performance.now() - from) / 1000);
  await nb.page.send('HeapProfiler.collectGarbage');
  const c = await metrics();
  const held = await nb.held();
  console.log(`Browser: ${version.product}, ${gpu ? 'with' : 'without'} graphics card, 1440 × 1000, ${screen}, ${lanes} inputs raw and filtered, 5 s on show, ${seconds} s measured`);
  console.log(`From the sample to the picture: middle ${at(late, 0.5).toFixed(0)} ms, longest ${Math.max(...late).toFixed(0)} ms (${late.length} steps)`);
  console.log(`Pictures: ${shown.toFixed(0)} per second. Main thread busy: ${(((b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp)) * 100).toFixed(0)} %. Memory: ${(c.JSHeapUsedSize / 1e6).toFixed(1)} MB, ${((c.JSHeapUsedSize - a.JSHeapUsedSize) / 1e6).toFixed(2)} MB more than at the start (${memory.join(', ')})`);
  console.log(`Samples held: ${held.timeMs.length.toLocaleString('en-US')}, missing ${held.missing}, rejected ${held.rejected}. Errors in the page: ${nb.page.errors.length}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
