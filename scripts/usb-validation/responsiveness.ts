/**
 * How soon the page answers a real click or key, and how long a movement takes to become a command. SIMULATED SIGNAL.
 *
 *   npx tsx scripts/usb-validation/responsiveness.ts [--gpu] [--dist=folder of a finished build]
 *
 * Clicks and keys go through the browser like those of a person. "Answer" is the time from the input to the next picture,
 * as the browser itself reports it (Event Timing, in steps of 8 ms). Events under 16 ms are not reported and count as 16.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, Page, sleep } from '../browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const given = process.argv.find((a) => a.startsWith('--dist='))?.slice(7);
const gpu = process.argv.includes('--gpu');
const dist = given ?? path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
if (!given) await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port: 4198, strictPort: false } });
const browser = await Browser.launch(gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : ['--enable-unsafe-swiftshader']);
const at = (list: number[], p: number) => list.slice().sort((x, y) => x - y)[Math.min(list.length - 1, Math.floor(p * list.length))];
const WATCH = `window.__inputs = []; window.__said = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.interactionId) __inputs.push([e.interactionId, e.duration]); })).observe({ type: 'event', durationThreshold: 16, buffered: true });`;

/** Longest answer of each click or key. */
async function answers(p: Page, run: () => Promise<number>): Promise<number[]> {
  await p.eval('__inputs.length = 0');
  const made = await run();
  await sleep(400);
  const seen = await p.eval<Array<[number, number]>>('__inputs');
  const each = new Map<number, number>();
  for (const [id, ms] of seen) each.set(id, Math.max(each.get(id) ?? 0, ms));
  const list = [...each.values()].slice(0, made);
  while (list.length < made) list.push(16);
  return list;
}
const row = (name: string, l: number[]) => console.log(`${name.padEnd(44)} ${String(l.length).padStart(3)} inputs, middle ${at(l, 0.5)} ms, 95 % within ${at(l, 0.95)} ms, longest ${Math.max(...l)} ms`);

try {
  const p = await browser.page({ width: 1440, height: 1000, before: WATCH });
  await p.goto(server.resolvedUrls!.local[0]);
  await sleep(3000); // the other screens are fetched meanwhile
  const views = await p.eval<string[]>(`[...document.querySelectorAll('aside nav li button')].map((b) => b.innerText.split('\\n')[0].trim())`);
  console.log(`${(await browser.send('Browser.getVersion')).product}, ${gpu ? 'with' : 'without'} graphics card, 1440 × 1000, simulator at 250 samples per second`);
  row('Open another screen', await answers(p, async () => {
    for (let n = 0; n < 2; n++) for (const v of views) { await p.click(v, 'nav'); await sleep(500); }
    return views.length * 2;
  }));
  await p.click('Write', 'nav');
  await sleep(800);
  row('Press a key of the keyboard in Write', await answers(p, async () => {
    for (const k of 'HELLOWORLDAGAINNOWPLEASE') { await p.eval(`window.__key = [...document.querySelectorAll('.nb-key')].find((e) => e.textContent === '${k}')`); await p.click(k, '.nb-keys, main'); await sleep(200); }
    return 24;
  }));
  if (views.includes('EOG Control Centre')) {
    await p.click('EOG Control Centre', 'nav');
    await sleep(1500);
    row('Buttons of the Control Centre, signal running', await answers(p, async () => {
      const all = ['Raw', 'Filtered', 'Both', 'Combined', 'Both', '10 s', '1 s', '5 s', '5 min', '1 min', 'Together', 'Separate'];
      for (const b of all) { await p.click(b, 'main'); await sleep(300); }
      return all.length;
    }));
    // The same movement again and again, seen from outside: from the request to the generator until the words are there.
    const late: number[] = [];
    for (let i = 0; i < 20; i++) {
      const name = ['Look left', 'Look right', 'Blink'][i % 3];
      late.push(await p.eval<number>(`(async () => {
        const list = () => document.querySelector('[data-testid=movement-list]')?.querySelectorAll('button').length ?? 0;
        const before = list(), from = performance.now();
        [...document.querySelectorAll('[aria-label="Simulate an eye movement"] button')].find((b) => b.innerText.trim() === '${name}').click();
        while (list() === before) { await new Promise(requestAnimationFrame); if (performance.now() - from > 6000) return -1; }
        return performance.now() - from;
      })()`));
      await sleep(900);
    }
    const good = late.filter((x) => x > 0);
    console.log(`Movement asked of the simulator to its line in the list: ${good.length} of ${late.length} arrived, middle ${at(good, 0.5).toFixed(0)} ms, longest ${Math.max(...good).toFixed(0)} ms. It contains the movement itself and, for a blink, the wait for a second one.`);
    const detail = await p.eval<string>(`[...document.querySelectorAll('[data-testid=movement-detail] dl div, [data-testid=movement-detail] dl > *')].map((e) => e.innerText.replace(/\\s+/g, ' ')).join(' | ')`);
    console.log(`Newest movement: ${detail}`);
  }
  console.log(`Errors in the page: ${p.errors.length}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
