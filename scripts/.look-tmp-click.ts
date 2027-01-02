// click <SP> <port> <dist> <rounds> : the click of the failed test, five pages at once like in the suite
import { preview } from 'vite';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { Browser, sleep } = await import(pathToFileURL(root + '/scripts/browser.ts').href);
const [SP, port, dist, rounds] = process.argv.slice(2);
process.env.NEUROBRIDGE_USB_HELPER = 'off';
const server = await preview({ root, logLevel: 'error', build: { outDir: SP + '/' + dist }, preview: { port: Number(port) } });
const b = await Browser.launch();
let ok = 0, bad = 0;
const end = Date.now() + 45000;
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let i = 0; i < Number(rounds) && Date.now() < end; i++) {
    const p = await b.page({});
    try {
      await p.goto(server.resolvedUrls!.local[0]);
      await p.click('EOG Control Centre', 'nav');
      await p.until(`document.querySelector('[data-testid=movement-timeline]')`);
      await p.click('Record signal', 'header');
      await p.until(`/Recording\\s*00:0[1-9]/.test(document.querySelector('[data-testid=control-state]').innerText)`);
      await p.eval(`(() => { window.__l = []; const t0 = performance.now(); const btn = () => [...document.querySelectorAll('main button')].find((b) => b.innerText.includes('Mark this moment')); let last = ''; (function look() { const r = btn().getBoundingClientRect(); const head = document.querySelector('header').getBoundingClientRect().height; const now = [Math.round(scrollY), Math.round(r.top + scrollY), Math.round(head), document.documentElement.scrollHeight]; if (now.join() !== last) window.__l.push([Math.round(performance.now() - t0), ...now]); last = now.join(); requestAnimationFrame(look); })(); })()`);
      await p.eval(`document.querySelector('main form input').focus()`);
      await p.type('light on');
      await p.click('Mark this moment', 'main');
      ok++;
    } catch (e) {
      bad++;
      await sleep(300);
      console.log(dist, 'FAILED', String((e as Error).message).slice(0, 260));
      console.log('   [ms, scrollY, place of the button on the page, header height, page height]', JSON.stringify((await p.eval<number[][]>('window.__l')).slice(-14)));
    }
    await p.close();
  }
}));
console.log(dist, 'arrived', ok, 'not arrived', bad);
await b.close(); server.httpServer.close(); process.exit(0);
