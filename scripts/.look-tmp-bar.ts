// bar <SP> <port> <dist> : height of the signal bar for every quality word, at several widths
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { Browser, sleep } = await import(pathToFileURL(root + '/scripts/browser.ts').href);
const [SP, port, dist] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: SP + '/' + dist }, preview: { port: Number(port) } });
const b = await Browser.launch();
const p = await b.page({});
await p.goto(server.resolvedUrls!.local[0]); await sleep(1200);
for (const w of [1920, 1440, 1432, 1400, 1366, 1280, 1152, 1024, 900, 768]) {
  await p.size(w, 1000); await sleep(250);
  console.log(dist, w, JSON.stringify(await p.eval(`(() => { const bar = document.querySelector('[aria-label="Eye control"]'); const q = [...bar.querySelectorAll('span')].find((e) => / signal$|measured/i.test(e.innerText) && !e.children.length === false && e.querySelector('svg') && e.className.includes('whitespace-nowrap') && !e.dataset.testid); const t = [...q.childNodes].find((n) => n.nodeType === 3); const was = t.data; const out = {}; for (const word of ['Good signal', 'Fair signal', 'Poor signal', 'Not measured', 'Restless signal', 'Checking signal']) { t.data = word; out[word] = Math.round(bar.getBoundingClientRect().height); } t.data = was; return out; })()`)));
}
await b.close(); server.httpServer.close(); process.exit(0);
