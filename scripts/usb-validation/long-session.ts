/**
 * NeuroBridge left running for a long time. SIMULATED SIGNAL. One line per minute, and a list of everything that was wrong.
 *
 *   npx tsx scripts/usb-validation/long-session.ts [--minutes=30] [--dist=folder of a finished build]
 *
 * The Signal Monitor stays open on its busiest setting. Every minute the samples of the last minute are checked one by
 * one, and the lines that the chart really drew are compared with them. Every five minutes the picture is stopped, the
 * signal is paused, the source is disconnected and connected again, and every screen is visited once.
 */
import { mkdtempSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, sleep } from '../browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const minutes = Number(arg('minutes') ?? 30);
/** Shorter only to try out this script. */
const MINUTE = Number(arg('minute') ?? 60) * 1000;
const dist = arg('dist') ?? path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
if (!arg('dist')) await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port: 4640, strictPort: false } });
const browser = await Browser.launch();
const at = (list: number[], p: number) => list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))] ?? NaN;
const f = (v: number, n = 1) => v.toFixed(n);

/** Remembers the corners that the app gives to its paths, and what the main chart strokes. */
const WATCH = `(() => {
  const w = (window.__w = { pictures: 0, frames: [], waits: [], bad: [], stroked: [] });
  addEventListener('unhandledrejection', (e) => w.bad.push('rejection: ' + e.reason));
  const P = Path2D.prototype, C = CanvasRenderingContext2D.prototype;
  const { moveTo, lineTo, addPath } = P, { stroke, setTransform } = C;
  const corners = new WeakMap(), inside = new WeakMap();
  const keep = (path, x, y) => { const l = corners.get(path); if (l) l.push(x, y); else corners.set(path, [x, y]); };
  P.moveTo = function (x, y) { keep(this, x, y); return moveTo.call(this, x, y); };
  P.lineTo = function (x, y) { keep(this, x, y); return lineTo.call(this, x, y); };
  P.addPath = function (p, m) { inside.set(this, p); return addPath.call(this, p, m); };
  const chart = (c) => c.canvas.dataset?.testid === 'monitor-waveform';
  let arrived = 0, last = 0;
  C.setTransform = function (...a) { if (chart(this)) { w.pictures++; w.stroked = []; if (arrived) { w.waits.push(performance.now() - arrived); arrived = 0; } } return setTransform.apply(this, a); };
  C.stroke = function (p) { if (p && chart(this) && inside.has(p)) w.stroked.push(corners.get(inside.get(p)) ?? []); return p ? stroke.call(this, p) : stroke.call(this); };
  window.__watch = (engine) => {
    window.__engine = engine;
    const tick = engine.tick.bind(engine);
    engine.tick = (ms) => { const h = engine.history, n = h.end; tick(ms); if (!arrived && engine.history.end > n) arrived = performance.now(); };
    const frame = (t) => { if (last) w.frames.push(t - last); last = t; requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  };
  /** Every sample of the last minute: in order, none twice, none missing. */
  window.__samples = (since) => {
    const h = engine().history, from = Math.max(h.first, h.at(since)); let wrong = 0, missing = 0;
    for (let n = from + 1; n < h.end; n++) { const d = h.timeAt(n) - h.timeAt(n - 1); if (!(d > 0)) wrong++; else if (d > 1.5 * h.periodMs) missing += Math.round(d / h.periodMs) - 1; }
    return { count: h.end - from, wrong, missing, first: h.first, end: h.end, lastMs: h.timeAt(h.end - 1) };
  };
  const engine = () => window.__engine;
  /** Every line of the newest picture: its values must be values of the engine, in their order, with the highest and the lowest among them. */
  window.__chart = () => {
    const samples = engine().recent(8000), out = [];
    const lines = [...new Set(w.stroked)];
    for (const line of lines) {
      const values = []; for (let i = 1; i < line.length; i += 2) values.push(line[i]);
      let back = 0; for (let i = 2; i < line.length; i += 2) if (line[i] < line[i - 2] - 2.6) back++;
      // A reading can occur many times, so every sample with the first value is tried as the beginning of the line.
      let found = null, whole = false;
      for (const key of ['h', 'v', 'rawH', 'rawV', 'baseH', 'baseV']) {
        for (let from = samples.length - 1; from >= 0 && !whole; from--) {
          if (samples[from][key] !== values[0]) continue;
          let n = 0, s = from, hi = -Infinity, lo = Infinity;
          for (; s < samples.length && n < values.length; s++) { const v = samples[s][key]; hi = Math.max(hi, v); lo = Math.min(lo, v); while (n < values.length && values[n] === v) n++; }
          if (n < values.length) continue;
          found = key;
          whole = hi === Math.max(...values) && lo === Math.min(...values);
        }
        if (whole) break;
      }
      out.push({ found, whole, back, corners: values.length });
    }
    return out;
  };
})();`;
const FIND = `(() => {
  const el = document.getElementById('root');
  const top = el[Object.keys(el).find((k) => k.startsWith('__reactContainer'))];
  const todo = [top.stateNode?.current ?? top];
  while (todo.length) { const n = todo.pop(); const e = n.memoizedProps?.engine ?? n.memoizedProps?.value; if (e?.tick && e?.history) { __watch(e); return true; } if (n.sibling) todo.push(n.sibling); if (n.child) todo.push(n.child); }
  return false;
})()`;

const p = await browser.page({ width: 1440, height: 1000, before: WATCH });
await p.goto(server.resolvedUrls!.local[0]);
const show = (name: string) => p.eval(`[...document.querySelectorAll('aside nav li button')].find((b) => b.textContent.replace(/\\d+$/, '').trim() === ${JSON.stringify(name)}).click()`);
const names = await p.eval<string[]>(`[...document.querySelectorAll('aside nav li button')].map((b) => b.textContent.replace(/\\d+$/, '').trim())`);
const monitor = async () => {
  await show('Signal Monitor');
  const box = `[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input'))`;
  await p.until(box);
  await p.eval(`(() => { const i = ${box}.querySelector('input'); if (!i || !i.checked) ${box}.click(); })()`);
};
if (!(await p.eval(FIND))) throw new Error('The engine was not found in the page.');
await monitor();
await sleep(6000);
await p.send('Performance.enable');
const wrong: string[] = [];
const expect = (ok: unknown, what: string) => void (ok || wrong.push(what));
const metrics = async () => {
  await p.send('HeapProfiler.collectGarbage');
  return Object.fromEntries(((await p.send('Performance.getMetrics')).metrics as Array<{ name: string; value: number }>).map((m) => [m.name, m.value]));
};
console.log(`${new Date().toString().slice(0, 24)}  ${cpus()[0].model.trim()}, ${cpus().length} threads, ${(await p.eval<string>('navigator.userAgent')).match(/Chrome\/\S+/)?.[0]}, no window, drawn by the processor, 1440 × 1000. SIMULATED SIGNAL.`);
console.log('minute  main %  heap MB  nodes  listeners  pictures/s  frames > 25 ms  sample to picture ms (middle, 95 %, longest)  samples  wrong order  missing  lines right  history from..to');
// The check itself is checked: one reading changed a little, and one line with two readings exchanged, must both be noticed.
const caught = await p.eval<boolean[]>(`(() => { const real = __w.stroked; const change = (how) => { __w.stroked = real.map((l) => l.slice()); how(__w.stroked[1]); const ok = __chart().every((l) => l.found && l.whole && !l.back); __w.stroked = real; return !ok; }; return [change((l) => (l[401] += 0.01)), change((l) => ([l[401], l[601]] = [l[601], l[401]])), !change(() => {})]; })()`);
if (caught.some((ok) => !ok)) throw new Error(`The check of the lines does not work: ${caught}`);
console.log('The check notices a changed reading and exchanged readings, and accepts the real picture.');
const began = Date.now();
let samplesSeen = 0;
for (let minute = 1; minute <= minutes; minute++) {
  const since = await p.eval<number>(`(() => { __w.pictures = 0; __w.frames.length = __w.waits.length = 0; const h = __engine.history; return h.timeAt(h.end - 1); })()`);
  const a = await metrics();
  await sleep(Math.max(1000, began + minute * MINUTE - (minute % 5 === 0 ? 22000 : 0) - Date.now()));
  const seen = await p.eval<{ pictures: number; frames: number[]; waits: number[] }>('({ pictures: __w.pictures, frames: __w.frames, waits: __w.waits })');
  const b = await metrics();
  const s = await p.eval<{ count: number; wrong: number; missing: number; first: number; end: number }>(`__samples(${since})`);
  const lines = await p.eval<Array<{ found: string | null; whole: boolean; back: number }>>('__chart()');
  const right = lines.filter((l) => l.found && l.whole && l.back === 0).length;
  samplesSeen += s.count;
  expect(s.wrong === 0, `minute ${minute}: ${s.wrong} samples out of order or twice`);
  expect(s.missing === 0, `minute ${minute}: ${s.missing} samples missing`);
  expect(right === 4 && lines.length === 4, `minute ${minute}: lines ${JSON.stringify(lines)}`);
  const secs = b.Timestamp - a.Timestamp;
  console.log([minute, f(((b.TaskDuration - a.TaskDuration) / secs) * 100), f(b.JSHeapUsedSize / 1e6, 2), b.Nodes, b.JSEventListeners, f(seen.pictures / secs), `${seen.frames.filter((ms) => ms > 25).length} of ${seen.frames.length}`, `${f(at(seen.waits, 0.5))} ${f(at(seen.waits, 0.95))} ${f(Math.max(...seen.waits))}`, s.count, s.wrong, s.missing, `${right} of ${lines.length}`, `${s.first}..${s.end}`].map((v, i) => String(v).padStart([6, 7, 8, 6, 10, 11, 15, 44, 8, 12, 8, 12, 17][i])).join(' '));
  if (minute % 5) continue;

  // Stopped picture: it stays as it is, and the signal goes on.
  await p.click('Freeze picture', 'main');
  const n0 = await p.eval<number>('__engine.history.end');
  await sleep(1000);
  expect((await p.eval<number>('__engine.history.end')) > n0, `minute ${minute}: the signal stopped with the picture`);
  await p.click('Show live picture', 'main');
  // Paused signal: nothing is added. Going on: no hole.
  const paused = await p.eval<[number, number]>(`(async () => { __engine.setRunning(false); const a = __engine.history.end; await new Promise((r) => setTimeout(r, 2000)); const b = __engine.history.end; __engine.setRunning(true); return [a, b]; })()`);
  expect(paused[0] === paused[1], `minute ${minute}: samples arrived during the pause`);
  // Every screen once.
  for (const name of names) {
    await show(name);
    await sleep(500);
  }
  await monitor();
  // Source away and back.
  await p.eval('__engine.disconnect()');
  await sleep(1000);
  expect((await p.eval<number>('__engine.recent(5000).length')) === 0 && (await p.eval(`document.querySelector('main').innerText.includes('No signal')`)), `minute ${minute}: no word about the missing signal`);
  await p.eval('__engine.useSimulator()');
  await sleep(1500);
  const back = await p.eval<Array<{ found: string | null }>>('__chart()');
  expect(back.length === 4 && back.every((l) => l.found), `minute ${minute}: the chart did not come back`);
  const c = await metrics();
  console.log(`        picture stopped, signal paused, ${names.length} screens visited, source disconnected and connected again. After it: heap ${f(c.JSHeapUsedSize / 1e6, 2)} MB, ${c.Nodes} nodes, ${c.JSEventListeners} listeners`);
}
expect(p.errors.length === 0, `console errors: ${JSON.stringify(p.errors)}`);
const bad = await p.eval<string[]>('__w.bad');
expect(bad.length === 0, `unhandled rejections: ${JSON.stringify(bad)}`);
console.log(`${new Date().toString().slice(0, 24)}  ${MINUTE === 60000 ? '' : 'TRIAL OF THE SCRIPT, NOT A STABILITY TEST. '}ran ${f((Date.now() - began) / 60000)} min, ${samplesSeen} samples checked one by one`);
console.log(wrong.length ? `WRONG (${wrong.length}):\n  ${wrong.join('\n  ')}` : 'Nothing was wrong.');
await browser.close();
server.httpServer.close();
process.exit(wrong.length ? 1 : 0);
