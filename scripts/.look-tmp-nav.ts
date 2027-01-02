// nav <SP> <out> <port> <settings> <w>x<h> <steps.json> : every step {js?, wait?, shot?, full?}
import { preview } from 'vite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { Browser, sleep } = await import(pathToFileURL(root + '/scripts/browser.ts').href);
const [SP, out, port, settings, size, steps] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: SP + '/dist-try' }, preview: { port: Number(port) } });
const b = await Browser.launch(process.env.SOFT ? [] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']);
const [width, height] = size.split('x').map(Number);
const p = await b.page({ width, height, before: `localStorage.getItem('neurobridge.settings.v1')??localStorage.setItem('neurobridge.settings.v1',JSON.stringify(${settings}));` });
await p.goto(server.resolvedUrls!.local[0]); await sleep(1200);
await p.eval(`window.w=ms=>new Promise(r=>setTimeout(r,ms));
window.btn=(t,root='body')=>[...document.querySelectorAll(root+' button, '+root+' [role=tab]')].find(b=>!b.closest('[hidden]')&&((b.getAttribute('aria-label')||b.textContent).trim().replace(/(?<=\\D)\\d$/,'')===t));
window.press=(t,root)=>{const b=btn(t,root);b?.click();return b?'':('MISSING '+t)};
window.nav=async n=>{const r=document.querySelector('[role=dialog].nb-drawer')?'[role=dialog]':'aside';const q=()=>[...document.querySelectorAll(r+' nav li button')].find(b=>b.textContent.trim().replace(/\\d$/,'')===n);if(!q())for(const h of document.querySelectorAll(r+' nav button[aria-expanded=false]'))h.click();await w(300);const b=q();b?.click();return b?'':('MISSING '+n)};1`);
let i = 0;
for (const s of JSON.parse(readFileSync(steps, 'utf8'))) {
  if (s.js) { const r = await p.eval<string>(`(async()=>{${s.js}})()`); if (r) console.log(out, i, r); }
  await sleep(s.wait ?? 900);
  if (s.shot === false) continue;
  if (s.full) { const full = await p.eval<number>('document.documentElement.scrollHeight'); await p.size(width, Math.min(5000, full)); await sleep(900); }
  await p.screenshot(`${SP}/look/${out}-${i++}.png`);
  if (s.full) await p.size(width, height);
}
console.log(out, 'errors', p.errors);
await b.close(); server.httpServer.close(); process.exit(0);
