/**
 * What the Signal Monitor costs on its busiest setting, and how soon “Stop” silences the voice. SIMULATED SIGNAL.
 * Builds are measured in turn, in changing order, because the speed of a laptop changes by itself.
 *
 *   npx tsx scripts/usb-validation/monitor-load.ts [--dist=folder,folder] [--rounds=4] [--seconds=8] [--gpu] [--long=300]
 *
 * --long measures one page for that many seconds, in steps of 30, instead of comparing.
 */
import { mkdtempSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, Page, sleep } from '../browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const gpu = process.argv.includes('--gpu');
const rounds = Number(arg('rounds') ?? 4);
const seconds = Number(arg('seconds') ?? 8);
const long = Number(arg('long') ?? 0);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const dists = arg('dist')?.split(',') ?? [path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist')];
if (!arg('dist')) await build({ root, logLevel: 'error', build: { outDir: dists[0], emptyOutDir: true } });
const at = (list: number[], p: number) => list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))] ?? NaN;
const f = (v: number, n = 1) => v.toFixed(n);

const browser = await Browser.launch(gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : []);
const sites = await Promise.all(dists.map(async (outDir, i) => ({ name: path.basename(outDir), server: await preview({ root, logLevel: 'error', build: { outDir }, preview: { port: 4610 + i, strictPort: false } }) })));
console.log(`Computer: ${cpus()[0].model.trim()}, ${cpus().length} threads. Chrome without window, ${gpu ? 'graphics card' : 'drawn by the processor'}, 1440 × 1000`);

/** Counts what the main chart draws, when, and how long a new sample waits for its picture. */
const WATCH = `(() => {
  const w = (window.__w = { pictures: 0, corners: 0, frames: [], waits: [], from: 0 });
  let arrived = 0, last = 0;
  const chart = (c) => c.canvas.dataset?.testid === 'monitor-waveform';
  const proto = CanvasRenderingContext2D.prototype;
  const set = proto.setTransform, to = proto.lineTo, pathTo = Path2D.prototype.lineTo;
  proto.setTransform = function (...a) { if (chart(this)) { w.pictures++; if (arrived) { w.waits.push(performance.now() - arrived); arrived = 0; } } return set.apply(this, a); };
  proto.lineTo = function (...a) { if (chart(this)) w.corners++; return to.apply(this, a); };
  Path2D.prototype.lineTo = function (...a) { w.corners++; return pathTo.apply(this, a); };
  const engine = window.__engine, tick = engine.tick.bind(engine);
  engine.tick = (ms) => { const n = engine.history.end; tick(ms); if (!arrived && engine.history.end > n) arrived = performance.now(); };
  const frame = (t) => { if (last) w.frames.push(t - last); last = t; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  window.__zero = () => { w.pictures = w.corners = 0; w.frames.length = w.waits.length = 0; w.from = performance.now(); w.first = engine.history.end; };
})()`;
/** The engine, found through the page itself. */
const ENGINE = `(() => {
  const el = document.getElementById('root');
  let fiber = el[Object.keys(el).find((k) => k.startsWith('__reactContainer'))];
  const todo = [fiber.stateNode?.current ?? fiber];
  while (todo.length) { const n = todo.pop(); const e = n.memoizedProps?.engine ?? n.memoizedProps?.value; if (e?.tick && e?.history) { window.__engine = e; return true; } if (n.sibling) todo.push(n.sibling); if (n.child) todo.push(n.child); }
  return false;
})()`;

async function open(url: string, watch: boolean): Promise<Page> {
  const p = await browser.page({ width: 1440, height: 1000 });
  await p.goto(url);
  await p.click('Signal Monitor', 'nav');
  await p.until(`[...document.querySelectorAll('main label')].some((l) => l.textContent.includes('Unfiltered input'))`);
  await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
  if (watch) {
    if (!(await p.eval(ENGINE))) throw new Error('The engine was not found in the page.');
    await p.eval(`${WATCH}; undefined`);
  }
  await sleep(1500);
  await p.send('Performance.enable');
  return p;
}
async function metrics(p: Page): Promise<Record<string, number>> {
  await p.send('HeapProfiler.collectGarbage');
  const { metrics } = await p.send('Performance.getMetrics');
  return Object.fromEntries((metrics as Array<{ name: string; value: number }>).map((m) => [m.name, m.value]));
}
interface Step { main: number; script: number; heap: number; nodes: number; listeners: number; pictures: number; corners: number; frames: number[]; waits: number[]; samples: number }
async function measure(p: Page, secs: number, watch: boolean): Promise<Step> {
  if (watch) await p.eval('__zero(); undefined');
  const a = await metrics(p);
  await sleep(secs * 1000);
  const seen = watch ? await p.eval<{ s: number; pictures: number; corners: number; frames: number[]; waits: number[]; samples: number }>(`({ s: (performance.now() - __w.from) / 1000, pictures: __w.pictures, corners: __w.corners, frames: __w.frames, waits: __w.waits, samples: __engine.history.end - __w.first })`) : null;
  const b = await metrics(p);
  const share = (k: string) => ((b[k] - a[k]) / (b.Timestamp - a.Timestamp)) * 100;
  return { main: share('TaskDuration'), script: share('ScriptDuration'), heap: b.JSHeapUsedSize / 1e6, nodes: b.Nodes, listeners: b.JSEventListeners, pictures: (seen?.pictures ?? 0) / (seen?.s ?? 1), corners: (seen?.corners ?? 0) / (seen?.s ?? 1), frames: seen?.frames ?? [], waits: seen?.waits ?? [], samples: (seen?.samples ?? 0) / (seen?.s ?? 1) };
}
const late = (frames: number[]) => frames.filter((ms) => ms > 25).length;

if (long) {
  const p = await open(sites[0].server.resolvedUrls!.local[0], true);
  console.log(`\nOne page for ${long} s\n  second   main %  script %   heap MB  nodes  listeners  pictures/s  corners/s  samples/s  frames > 25 ms  sample to picture: middle / 95 % / longest ms`);
  for (let t = 30; t <= long; t += 30) {
    const m = await measure(p, 30, true);
    console.log([t, f(m.main), f(m.script), f(m.heap, 2), m.nodes, m.listeners, f(m.pictures), f(m.corners, 0), f(m.samples), `${late(m.frames)} of ${m.frames.length}`, `${f(at(m.waits, 0.5))} / ${f(at(m.waits, 0.95))} / ${f(Math.max(...m.waits))}`].map((v, i) => String(v).padStart([8, 8, 9, 9, 6, 10, 11, 10, 10, 15, 24][i])).join(' '));
  }
  console.log('errors in the page:', JSON.stringify(p.errors));
} else {
  // First without any counting in the page, so that the counting is not measured.
  const plain = new Map<string, Step[]>(sites.map((s) => [s.name, []]));
  const counted = new Map<string, Step[]>(sites.map((s) => [s.name, []]));
  for (let r = 0; r < rounds; r++) for (const s of r % 2 ? [...sites].reverse() : sites) {
    const p = await open(s.server.resolvedUrls!.local[0], false);
    plain.get(s.name)!.push(await measure(p, seconds, false));
    await p.close();
  }
  for (const s of sites) {
    const p = await open(s.server.resolvedUrls!.local[0], true);
    counted.get(s.name)!.push(await measure(p, seconds, true));
    await p.close();
  }
  for (const [name, l] of plain) console.log(`\n${name}\n  main thread %   ${l.map((m) => f(m.main)).join('  ')}   middle ${f(at(l.map((m) => m.main), 0.5))}\n  script %        ${l.map((m) => f(m.script)).join('  ')}\n  heap MB         ${l.map((m) => f(m.heap, 2)).join('  ')}`);
  for (const [name, [m]] of counted) console.log(`\n${name}, with counting\n  ${f(m.pictures)} pictures/s, ${f(m.corners, 0)} corners/s, ${f(m.samples)} samples/s\n  ${m.frames.length} frames, ${late(m.frames)} longer than 25 ms, longest ${f(Math.max(...m.frames))} ms\n  sample to picture: middle ${f(at(m.waits, 0.5))} ms, 95 % within ${f(at(m.waits, 0.95))} ms, longest ${f(Math.max(...m.waits))} ms (${m.waits.length} pictures)`);

  // “Stop” on the Read screen: real mouse presses, until the voice is told to be silent and until the button has changed.
  for (const s of sites) {
    const p = await browser.page({ width: 1440, height: 1000 });
    await p.goto(s.server.resolvedUrls!.local[0]);
    await p.click('Read', 'nav');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Read aloud')`);
    await p.eval(`(() => { window.__stops = []; let down = 0; Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], speaking: true, speak(u) { setTimeout(() => u.onstart?.(), 5); }, cancel() { if (down) { __stops.push([performance.now() - down]); down = 0; const mine = __stops.at(-1); const look = () => ([...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Read aloud') ? mine.push(performance.now() - window.__up) : setTimeout(look)); setTimeout(look); } } } }); addEventListener('pointerup', (e) => { if ([...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop')) window.__up = down = e.timeStamp; }, true); })()`);
    for (let i = 0; i < 20; i++) {
      await p.click('Read aloud', 'main');
      await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
      await p.click('Stop', 'main');
      await p.until(`__stops.length === ${i + 1} && __stops.at(-1).length === 2`);
      await sleep(600);
    }
    const stops = await p.eval<number[][]>('__stops');
    console.log(`\n${s.name}, “Stop” pressed ${stops.length} times\n  voice told to stop after ms:  ${stops.map((x) => f(x[0])).join(' ')}\n  button changed after ms:      ${stops.map((x) => f(x[1])).join(' ')}`);
    await p.close();
  }
}
await browser.close();
for (const s of sites) s.server.httpServer.close();
process.exit(0);
