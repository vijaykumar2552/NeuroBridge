/** Opens NeuroBridge and Chords beside each other and reads out what each of them really holds and draws. */
import type { Browser, Page } from '../browser';
import { sleep } from '../browser';
import { PORT } from './hub';

export const CHORDS_URL = 'https://chords.upsidedownlabs.tech/stream';

/** Keeps the app's own objects and every line it draws. Nothing in the app is changed. */
const WATCH_NEUROBRIDGE = `(() => {
  const put = WeakMap.prototype.set;
  WeakMap.prototype.set = function (k, v) {
    if (v && typeof v.look === 'function' && k && typeof k.useLive === 'function') { window.__engine = k; window.__view = v; }
    return put.call(this, k, v);
  };
  const C = CanvasRenderingContext2D.prototype, { setTransform, beginPath, moveTo, lineTo, stroke } = C;
  window.__lines = {};
  C.setTransform = function (...a) { this.__pic = []; return setTransform.apply(this, a); };
  C.beginPath = function () { this.__path = []; this.__kept = false; return beginPath.call(this); };
  C.moveTo = function (x, y) { this.__path?.push(x, y); return moveTo.call(this, x, y); };
  C.lineTo = function (x, y) { this.__path?.push(x, y); return lineTo.call(this, x, y); };
  C.stroke = function (...a) { if (!this.__kept && this.__path?.length > 200 && this.canvas.dataset.testid) { this.__pic?.push(this.__path); window.__lines[this.canvas.dataset.testid] = this.__pic; this.__kept = true; } return stroke.apply(this, a); };
})();`;
const WATCH_CHORDS = `(() => {
  const P = WebGLRenderingContext.prototype;
  window.__lines = {};
  for (const name of ['bufferData', 'bufferSubData']) {
    const real = P[name];
    P[name] = function (...a) { const d = a.find((x) => x instanceof Float32Array); if (d && d.length > 200) window.__lines[this.canvas.id] = d; return real.apply(this, a); };
  }
})();`;
/** Finds a React component by what it was given. */
const FIBER = `window.__props = (ok) => {
  const any = [...document.querySelectorAll('body *')].find((e) => Object.keys(e).some((k) => k.startsWith('__reactFiber$')));
  let top = any[Object.keys(any).find((k) => k.startsWith('__reactFiber$'))];
  while (top.return) top = top.return;
  const todo = [top.stateNode?.current ?? top];
  while (todo.length) {
    const f = todo.pop();
    try { if (f.memoizedProps && typeof f.memoizedProps === 'object' && ok(f.memoizedProps)) return f.memoizedProps; } catch {}
    if (f.sibling) todo.push(f.sibling);
    if (f.child) todo.push(f.child);
  }
  return null;
};
window.__b64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };`;
const floats = (b64: string) => {
  const b = Buffer.from(b64, 'base64');
  return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};

export interface Held {
  /** Number of the first sample, counted from the first one the app used. */
  first: number;
  channels: number;
  timeMs: Float64Array;
  raw: Float64Array[];
  filtered: Float64Array[];
  missing: number;
  rejected: number;
  invalid: number;
  rate: { hz: number; from: string };
  measured: { hz: number; errorHz: number; spanMs: number } | null;
}

export class NeuroBridge {
  private constructor(readonly page: Page) {}
  /** `native`: a script that keeps Chrome's own serial port, for a page in the profile itself. */
  static async open(browser: Browser, base: string, { native, also = '' }: { native?: string; also?: string } = {}): Promise<NeuroBridge> {
    const page = await browser.page({ width: 1440, height: 1000, context: native && 'profile', before: (native ?? PORT) + WATCH_NEUROBRIDGE + FIBER + also });
    await page.goto(base);
    return new NeuroBridge(page);
  }
  /** The way a person connects: Advanced Settings, the safety line, the button. */
  async connect(): Promise<void> {
    const p = this.page;
    await p.click('Advanced Settings', 'nav');
    await p.click('Device Connection', 'nav[aria-label="Advanced sections"]');
    await p.until(`[...document.querySelectorAll('main label')].some((l) => l.innerText.includes('No electrodes are attached'))`);
    await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('No electrodes are attached')).click()`);
    await sleep(600);
    await p.click('Connect by USB', 'main');
  }
  async show(view: string): Promise<void> {
    await this.page.click(view, 'nav');
    await this.page.until(`document.querySelector('h1').innerText === ${JSON.stringify(view)} && window.__view`);
  }
  set = (patch: object) => this.page.eval(`__view.set(${JSON.stringify(patch)})`);
  filter = (patch: object) => this.page.eval(`__view.setFilter('all', ${JSON.stringify(patch)})`);
  pause = () => this.page.eval('__view.pause()');
  live = () => this.page.eval('__view.goLive()');
  async held(): Promise<Held> {
    const r = await this.page.eval<Omit<Held, 'timeMs' | 'raw' | 'filtered'> & { timeMs: string; raw: string[]; filtered: string[] }>(`(() => {
      const { history: h, filtered: f, rate } = __view.look();
      const all = (at) => __b64(Float64Array.from({ length: h.end - h.first }, (_, i) => at(h.first + i)));
      const each = (at) => Array.from({ length: h.channelCount }, (_, c) => all((n) => at(c, n)));
      return { first: h.first, channels: h.channelCount, timeMs: all((n) => h.timeAt(n)), raw: each((c, n) => h.valueAt(c, n)), filtered: each((c, n) => f.valueAt(c, n)), missing: h.missing, rejected: h.rejected, invalid: h.invalid, rate, measured: __view.measured() };
    })()`);
    return { ...r, timeMs: floats(r.timeMs), raw: r.raw.map(floats), filtered: r.filtered.map(floats) };
  }
  /** The points of the lines in the picture, in screen units. */
  drawn = (testId: string) => this.page.eval<number[][]>(`__lines[${JSON.stringify(testId)}] ?? []`);
  /** The result on the screen: spectrum, power of the ranges, named peak. */
  spectrum = () =>
    this.page.eval<{ rateHz: number; size: number; segments: number; density: number[]; bands: Array<{ id: string; power: number; share: number }>; peak: { frequencyHz: number; amplitude: number } | null; text: string } | null>(`(() => {
      const r = __props((p) => p.result?.spectrum?.density)?.result;
      return r && { rateHz: r.spectrum.rateHz, size: r.spectrum.size, segments: r.spectrum.segments, density: [...r.spectrum.density], bands: r.bands, peak: r.peak, text: document.querySelector('[data-testid=spectrum-peak]').innerText };
    })()`);
  health = () => this.page.eval<string>(`document.querySelector('[data-testid=signal-health]').innerText`);
  source = () => this.page.eval<string>(`(document.querySelector('[data-testid=source-badge]')?.dataset.source ?? '?')`);
  /** What the app itself counted and logged about the connection. */
  device = () => this.page.eval<Record<string, unknown> | null>(`(() => { const d = __props((p) => p.device && typeof p.device.attempts === 'function')?.device; return d && { info: d.info, stats: d.stats, attempt: d.attempts().at(-1), events: d.events.map((e) => e.text) }; })()`);
}

export class Chords {
  private constructor(readonly page: Page) {}
  static async open(browser: Browser, { native }: { native?: string } = {}): Promise<Chords> {
    const page = await browser.page({ width: 1440, height: 1000, context: native && 'profile', before: (native ?? PORT) + WATCH_CHORDS + FIBER });
    // Only the program itself is needed, not its visitor statistics.
    await page.send('Network.setBlockedURLs', { urls: ['*googletagmanager*', '*google-analytics*'] });
    await page.send('Page.navigate', { url: CHORDS_URL });
    await page.until(`[...document.querySelectorAll('button')].some((x) => x.innerText.trim() === 'Serial')`, 30000);
    await sleep(500);
    return new Chords(page);
  }
  version = () => this.page.eval<string>(`/v\\d[\\w.]*/.exec(document.body.innerText)?.[0] ?? '?'`);
  connect = () => this.page.click('Serial');
  private async menu(open: string, run: () => Promise<unknown>): Promise<void> {
    await this.page.until(open);
    await this.page.eval(`${open}.click()`);
    await sleep(300);
    await run();
    await sleep(150);
    await this.page.press('Escape');
    await sleep(250);
  }
  private settings = `[...document.querySelectorAll('button')].find((b) => b.querySelector('.lucide-settings') && b.getClientRects().length)`;
  /** All channels: the first row of the filter menu. `band` is the picture on the button. */
  async filter(highPass: boolean, band: 'circle-off' | 'eye' | 'brain', notch: 'off' | '50Hz'): Promise<void> {
    await this.menu(`[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Filter')`, async () => {
      await this.page.eval(`document.querySelector('[aria-label="All channels: high-pass ${highPass ? '0.1 Hz' : 'off'}"]').click()`);
      const row = `document.querySelector('[aria-label="All channels: high-pass off"]').parentElement.parentElement`;
      await this.page.eval(`${row}.children[0].querySelector('.lucide-${band}').closest('button').click()`);
      await this.page.eval(`[...${row}.children[1].querySelectorAll('button')].find((b) => ${notch === 'off' ? `b.querySelector('.lucide-circle-off')` : `b.innerText.trim() === '${notch}'`}).click()`);
    });
  }
  async allChannels(seconds: number): Promise<void> {
    await this.menu(this.settings, async () => {
      await this.page.eval(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Select All')?.click()`);
      await this.page.eval(`(() => { const e = [...document.querySelectorAll('input[type=range]')].at(-1); if (!e) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '${seconds}'); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); })()`);
    });
  }
  channel = (n: number) => this.menu(this.settings, () => this.page.eval(`[...document.querySelectorAll('button')].filter((b) => b.innerText.trim() === 'CH${n}').at(-1).click()`));
  view = (name: string) => this.menu(`[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label')?.startsWith('Switch view'))`, () => this.page.eval(`[...document.querySelectorAll('button')].find((b) => b.innerText.startsWith(${JSON.stringify(name)}) && b.innerText.includes('\\n'))?.click()`));
  record = () => this.page.eval(`document.querySelector('[aria-label="Start recording"], [aria-label="Stop recording"]').click()`);
  /** Rows of the newest recording, as Chords stores them: counter, then one value per channel. */
  rows = () =>
    this.page.eval<number[][]>(`new Promise((done, fail) => {
      const open = indexedDB.open('ChordsRecordings');
      open.onerror = () => fail(new Error('no recordings'));
      open.onsuccess = () => {
        const get = open.result.transaction('DataChunks').objectStore('DataChunks').getAll();
        get.onsuccess = () => {
          const last = get.result.map((c) => c.filename).sort().at(-1);
          open.result.close();
          done(get.result.filter((c) => c.filename === last).sort((a, b) => a.chunkIndex - b.chunkIndex).flatMap((c) => c.data));
        };
      };
    })`);
  /** Heights of the drawn lines, one value per place of the sweep. */
  drawn = () => this.page.eval<Record<string, number[]>>(`Object.fromEntries(Object.entries(__lines).map(([k, xy]) => [k, Array.from({ length: xy.length / 2 }, (_, i) => Number.isNaN(xy[2 * i + 1]) ? null : xy[2 * i + 1])]))`);
  settingsNow = () => this.page.eval<{ rate: number; seconds: number; zoom: number; channels: number[] } | null>(`(() => { const p = __props((p) => 'currentSamplingRate' in p && 'timeBase' in p); return p && { rate: p.currentSamplingRate, seconds: p.timeBase, zoom: p.Zoom, channels: p.selectedChannels }; })()`);
  bins = () => this.page.eval<number[]>(`[...(__props((p) => Array.isArray(p.fftData))?.fftData?.[0] ?? [])]`);
}
