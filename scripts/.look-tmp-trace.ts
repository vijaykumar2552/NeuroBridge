import { preview } from 'vite';
const { Browser, sleep } = await import('./browser');
const [SP, dist] = process.argv.slice(2);
const b: any = await Browser.launch([]);
const s = await preview({ root: process.cwd(), logLevel: 'error', build: { outDir: `${SP}/${dist}` }, preview: { port: 4498 } });
const p: any = await b.page({ width: 1440, height: 1000 });
await p.goto(s.resolvedUrls!.local[0]);
await p.click('Signal Monitor', 'nav'); await sleep(1500);
await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
await sleep(1500);
const ws: WebSocket = b.socket ?? b.ws ?? Object.values(b).find((v: any) => v instanceof WebSocket);
const events: any[] = []; let done: () => void; const end = new Promise<void>((r) => (done = r));
ws.addEventListener('message', (m: any) => { const d = JSON.parse(m.data); if (d.method === 'Tracing.dataCollected') events.push(...d.params.value); if (d.method === 'Tracing.tracingComplete') done(); });
ws.send(JSON.stringify({ id: 900001, method: 'Tracing.start', params: { traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'blink', 'cc', 'disabled-by-default-devtools.timeline'] }, transferMode: 'ReportEvents' } }));
await sleep(5000);
ws.send(JSON.stringify({ id: 900002, method: 'Tracing.end' })); await end;
const names = events.filter((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain').map((e) => e.pid + ':' + e.tid);
const count = (k: string) => events.filter((e) => e.pid + ':' + e.tid === k && e.name === 'FunctionCall').length;
const main = names.sort((a, c) => count(c) - count(a))[0];
const list = events.filter((e) => e.pid + ':' + e.tid === main && e.ph === 'X').sort((a, c) => a.ts - c.ts || c.dur - a.dur);
const self = new Map<string, [number, number]>(); const stack: any[] = [];
for (const e of list) { while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop(); const add = (n: string, v: number, c: number) => { const o = self.get(n) ?? [0, 0]; self.set(n, [o[0] + v, o[1] + c]); }; if (stack.length) add(stack.at(-1).name, -e.dur, 0); add(e.name, e.dur, 1); stack.push(e); }
const span = list.at(-1).ts - list[0].ts;
for (const [k, [v, c]] of [...self].sort((a, d) => d[1][0] - a[1][0]).slice(0, 22)) console.log((v / span * 100).toFixed(2).padStart(6), '%', String(Math.round(c / span * 1e6)).padStart(6), '/s', k);
const inc = new Map<string, [number, number]>();
for (const e of list.filter((e) => e.name === 'FunctionCall')) { const d = e.args.data ?? {}; const k = `${d.functionName || '(anon)'} ${(d.url ?? '').split('/').pop()}:${d.lineNumber}`; const o = inc.get(k) ?? [0, 0]; inc.set(k, [o[0] + e.dur, o[1] + 1]); }
console.log('--- callbacks, everything they call included');
for (const [k, [v, c]] of [...inc].sort((a, d) => d[1][0] - a[1][0]).slice(0, 12)) console.log((v / span * 100).toFixed(2).padStart(6), '%', String(Math.round(c / span * 1e6)).padStart(5), '/s', k);
await p.send('Performance.enable');
const m = async () => Object.fromEntries((await p.send('Performance.getMetrics')).metrics.map((x: any) => [x.name, x.value]));
const busy = async (name: string) => { const x = await m(); await sleep(3500); const y = await m(); const q = (k: string) => ((y[k] - x[k]) / (y.Timestamp - x.Timestamp) * 100).toFixed(1); console.log(name.padEnd(44), 'main', q('TaskDuration'), 'script', q('ScriptDuration'), 'layout', q('LayoutDuration'), 'style', q('RecalcStyleDuration')); };
await busy('all');
await p.eval(`document.getAnimations().forEach((a) => a.pause())`); await busy('animations paused');
for (const sel of ['[data-testid=signal-edge]', '[data-testid=channel-scope]', '[data-testid=monitor-waveform]']) { await p.eval(`document.querySelectorAll('${sel}').forEach((e) => (e.style.display = 'none'))`); await busy('and without ' + sel); }
await b.close(); s.httpServer.close(); process.exit(0);
