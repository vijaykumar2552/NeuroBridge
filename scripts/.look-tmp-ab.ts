// A/B of two builds: main thread on given screens, alternating. ab <SP> <gpu|soft> <screen;screen> <dist,dist> <seconds> <rounds>
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';
const { Browser, sleep } = await import(pathToFileURL(process.cwd() + '/scripts/browser.ts').href);
const [SP, mode, screens, dists, secs, rounds] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const servers: any[] = [];
for (const [i, d] of dists.split(',').entries()) servers.push([d, await preview({ root: process.cwd(), logLevel: 'error', build: { outDir: `${SP}/${d}` }, preview: { port: 4460 + i + (mode === 'gpu' ? 10 : 0) } })]);
const b = await Browser.launch(mode === 'gpu' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : []);
const out: Record<string, number[][]> = {};
for (let r = 0; r < Number(rounds); r++) for (const [d, s] of r % 2 ? [...servers].reverse() : servers) for (const v of screens.split(';')) {
  const p = await b.page({ width: 1440, height: 1000 });
  await p.goto(s.resolvedUrls.local[0]);
  const has = await p.eval(`[...document.querySelectorAll('aside nav button')].some(b=>b.textContent.includes('${v}'))`);
  if (has) {
    await p.click(v, 'nav'); await sleep(1500);
    if (v === 'Signal Monitor') await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
    await sleep(1500); await p.send('Performance.enable');
    const m = async () => { await p.send('HeapProfiler.collectGarbage'); return Object.fromEntries((await p.send('Performance.getMetrics')).metrics.map((x: any) => [x.name, x.value])); };
    const x = await m(); await sleep(Number(secs) * 1000); const y = await m();
    const share = (k: string) => (y[k] - x[k]) / (y.Timestamp - x.Timestamp) * 100;
    (out[`${v} | ${d}`] ??= []).push([share('TaskDuration'), share('ScriptDuration'), share('LayoutDuration') + share('RecalcStyleDuration'), y.JSHeapUsedSize / 1e6]);
  }
  await p.close();
}
for (const [k, l] of Object.entries(out).sort()) console.log(mode, k.padEnd(36), 'main', l.map((x) => x[0].toFixed(1)).join(' '), '| script', l.map((x) => x[1].toFixed(1)).join(' '), '| layout', l.map((x) => x[2].toFixed(1)).join(' '), '| heap', l[l.length - 1][3].toFixed(1));
await b.close(); for (const [, s] of servers) s.httpServer.close(); process.exit(0);
