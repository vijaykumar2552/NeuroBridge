// What the charts of a build draw per second. count <SP> <dist,dist>
import { preview } from 'vite';
const { Browser, sleep } = await import('./browser');
const [SP, dists] = process.argv.slice(2);
const b = await Browser.launch([]);
for (const [i, d] of dists.split(',').entries()) {
  const s = await preview({ root: process.cwd(), logLevel: 'error', build: { outDir: `${SP}/${d}` }, preview: { port: 4490 + i } });
  const p = await b.page({ width: 1440, height: 1000 });
  await p.goto(s.resolvedUrls!.local[0]);
  await p.click('Signal Monitor', 'nav'); await sleep(1500);
  await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
  await p.eval(`(() => { window.__n = {}; for (const f of ['lineTo','stroke','fillText','setTransform']) { const o = CanvasRenderingContext2D.prototype[f]; CanvasRenderingContext2D.prototype[f] = function (...a) { const k = (this.canvas.dataset.testid ?? '?') + ' ' + f; window.__n[k] = (window.__n[k] ?? 0) + 1; return o.apply(this, a); }; } })()`);
  await sleep(1000); await p.eval('window.__n = {}; window.__t = performance.now(); undefined'); await sleep(5000);
  const r: any = await p.eval(`(() => { const s = (performance.now() - window.__t) / 1000; return Object.fromEntries(Object.entries(window.__n).map(([k, v]) => [k, Math.round(v / s)])); })()`);
  console.log(d); for (const [k, v] of Object.entries(r).sort()) console.log('  ', k.padEnd(34), v);
  await p.close(); s.httpServer.close();
}
await b.close(); process.exit(0);
