// view <SP> <out> <port> <settings> <w>x<h> <screen;screen> ; env JS (after navigation), BOARD=1, WAIT ms, SOFT
import { preview } from 'vite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { Browser, sleep } = await import(pathToFileURL(root + '/scripts/browser.ts').href);
const [SP, out, port, settings, size, screens] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: SP + '/dist-try' }, preview: { port: Number(port) } });
const b = await Browser.launch(process.env.SOFT ? [] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']);
const [width, height] = size.split('x').map(Number);
const src = readFileSync('scripts/e2e.ts', 'utf8');
const stub = (n: string) => { const a = src.indexOf(`const ${n} = \``) + n.length + 10; return (0, eval)('`' + src.slice(a, src.indexOf('`;', a)) + '`'); };
const p = await b.page({ width, height, before: `localStorage.getItem('neurobridge.settings.v1')??localStorage.setItem('neurobridge.settings.v1',JSON.stringify(${settings}));` + (process.env.BOARD ? stub('USB_STUB') : '') });
await p.goto(server.resolvedUrls!.local[0]); await sleep(500);
// A screen by its exact name in the side column; folded groups are opened first. "Screen>Tab" also opens a tab or button in the screen.
const go = async (n: string) => {
  const [screen, ...tabs] = n.split('>');
  const hit = await p.eval<boolean>(`(()=>{const all=()=>[...document.querySelectorAll('aside nav button')];const q=()=>all().find(b=>!b.hasAttribute('aria-expanded')&&b.textContent.trim().replace(/\\d$/,'')==='${screen}');if(!q())for(const h of all().filter(b=>b.getAttribute('aria-expanded')==='false'))h.click();return new Promise(r=>setTimeout(()=>{const b=q();b?.click();r(!!b)},300))})()`);
  if (!hit) console.log('NOT FOUND', screen);
  for (const t of tabs) { await sleep(900); const ok = await p.eval<boolean>(`(()=>{const b=[...document.querySelectorAll('main button, main [role=tab], main a')].find(b=>(b.textContent.trim()||b.getAttribute('aria-label'))==='${t}');b?.click();return !!b})()`); if (!ok) console.log('NO TAB', t); }
};
if (process.env.BOARD) {
  if (process.env.BOARDJS) await p.eval(process.env.BOARDJS);
  await go('Device'); await sleep(600);
  await p.eval(`document.querySelector('main .nb-check input').click()`); await sleep(100);
  await p.eval(`[...document.querySelectorAll('main button')].find(b=>b.innerText.includes('Connect by USB')).click()`);
}
await sleep(Number(process.env.WAIT ?? 4000));
let i = 0;
for (const s of screens.split(';')) {
  await go(s); await sleep(1500);
  if (process.env.JS) { console.log(await p.eval(process.env.JS)); await sleep(Number(process.env.AFTER ?? 2500)); }
  const full = await p.eval<number>('document.documentElement.scrollHeight');
  await p.size(width, Math.min(5000, full)); await sleep(1500);
  await p.screenshot(`${SP}/look/${out}-${i++}.png`);
  await p.size(width, height);
}
console.log(out, 'errors', p.errors);
await b.close(); server.httpServer.close(); process.exit(0);
