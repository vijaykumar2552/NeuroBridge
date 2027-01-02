// glide <SP> <port> <dist> : how long the page still moves after the field was focused and typed into
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { Browser, sleep } = await import(pathToFileURL(root + '/scripts/browser.ts').href);
const [SP, port, dist] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: SP + '/' + dist }, preview: { port: Number(port) } });
const b = await Browser.launch();
for (let round = 0; round < 3; round++) {
  const p = await b.page({});
  await p.goto(server.resolvedUrls!.local[0]); await sleep(300);
  await p.click('EOG Control Centre', 'nav'); await sleep(900);
  await p.click('Record signal', 'header'); await sleep(1300);
  await p.eval(`(() => { window.__y = []; const t0 = performance.now(); let last = -1; (function look() { const y = Math.round(scrollY); if (y !== last) window.__y.push([Math.round(performance.now() - t0), y]); last = y; requestAnimationFrame(look); })(); })()`);
  await p.eval(`document.querySelector('main form input').focus()`);
  await p.type('light on');
  const typed = await p.eval<number>('window.__y.length');
  await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText.includes('Mark this moment')).scrollIntoView({ block: 'center', behavior: 'instant' }); window.__at = [window.__y.length, Math.round(scrollY)]`);
  await sleep(900);
  const y = await p.eval<number[][]>('window.__y');
  console.log(dist, 'round', round, 'steps when typed', typed, 'centred at', JSON.stringify(await p.eval('window.__at')), 'places', JSON.stringify(y.slice(0, 4)), '…', JSON.stringify(y.slice(-6)));
  await p.close();
}
await b.close(); server.httpServer.close(); process.exit(0);
