/**
 * One recording in NeuroBridge and in the Chords CSV Plotter. Both are read out and both pictures are measured, then
 * compared with a third, plain reading of the same file.
 *
 *   git clone https://github.com/upsidedownlabs/Chords-CSV-Plotter DIR       (GPL-3.0: run beside NeuroBridge, never copied into it)
 *   npx tsx scripts/usb-validation/plotter-compare.ts --plotter=DIR --out=DIR [--file=RECORDING.csv]
 *
 * Without --file the recording is made up here, from bytes as a board sends them. Nothing leaves this computer.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { CounterUnwrapper, SerialFrameParser, routeSample } from '../../src/device/npgLiteProtocol';
import { EogEngine } from '../../src/engine/engine';
import { recordingToCsv } from '../../src/engine/recording';
import { Browser, sleep } from '../browser';
import { NeuroBridge } from './pages';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const plotterDir = path.resolve(arg('plotter') ?? '');
const out = path.resolve(arg('out') ?? 'plotter-comparison');
mkdirSync(out, { recursive: true });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** 24 s with spikes of one sample, steps, drift, hum, noise, both ends of the converter and four holes. */
function makeUp(): string {
  let seed = 5;
  const noise = (size: number) => ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * size;
  const code = (v: number) => Math.max(0, Math.min(4095, Math.round(v)));
  const h = (n: number) => (n % 4001 === 2000 ? 3900 : n % 4001 === 3000 ? 130 : code(2048 + 420 * Math.sin(n / 80) + 90 * Math.sin((2 * Math.PI * 50 * n) / 500) + noise(20)));
  const v = (n: number) => code(1700 + n * 0.02 + (n % 1500 < 700 ? 500 : 0) + (n > 10_400 && n < 10_450 ? 4000 : 0) + noise(12));
  const gone = (n: number) => n === 4321 || (n >= 8000 && n < 8005) || (n >= 9_500 && n < 9_560) || (n >= 11_200 && n < 11_212);
  const engine = new EogEngine();
  const routing = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
  const push = engine.useLive({ label: 'made up', unit: 'counts', sampleRateHz: 500, offset: 2048, rails: { min: 0, max: 4095 }, channels: routing });
  const parser = new SerialFrameParser(3);
  const counter = new CounterUnwrapper();
  engine.startRecording();
  for (let n = 0; n < 12_000; n += 20) {
    const bytes = Array.from({ length: 20 }, (_, i) => n + i).filter((k) => !gone(k)).flatMap((k) => [0xc7, 0x7c, k & 255, ...[h(k), v(k), 0].flatMap((x) => [x >> 8, x & 255]), 0x01]);
    push(parser.push(Uint8Array.from(bytes)).map((p) => routeSample({ index: counter.next(p.counter, n * 2), channels: p.channels }, routing)));
  }
  return recordingToCsv(engine.stopRecording()!);
}
const original = arg('file') ? readFileSync(arg('file')!, 'utf8') : makeUp();
const originalFile = path.join(out, 'original.csv');
writeFileSync(originalFile, original);

// The third reading: no code of either program.
const rate = Number(/^# sample_rate_hz=(.+)$/m.exec(original)?.[1]);
const plain = original.split(/\r?\n/).filter((l) => /^-?\d/.test(l)).map((l) => l.split(',').slice(0, 3).map(Number));
const truth = { t: plain.map((r) => r[0]), raw: [plain.map((r) => r[1]), plain.map((r) => r[2])] };
if (!(rate > 0) || plain.length < 2000) throw new Error('The recording must state its rate and hold at least 2000 samples.');

interface Numbers { samples: number; rate: number; durationS: number; max: number; min: number; maxAtS: number; minAtS: number; missing: number }
function numbers(t: ArrayLike<number>, x: ArrayLike<number>): Numbers {
  const at = Array.from(x, (_, i) => i).filter((i) => Number.isFinite(x[i]));
  const top = at.reduce((a, b) => (x[b] > x[a] ? b : a));
  const low = at.reduce((a, b) => (x[b] < x[a] ? b : a));
  const s = (i: number) => (t[i] - t[at[0]]) / 1000;
  const durationS = s(at[at.length - 1]);
  return { samples: at.length, rate, durationS, max: x[top], min: x[low], maxAtS: s(top), minAtS: s(low), missing: Math.round(durationS * rate) + 1 - at.length };
}
/** Straight line through (a, b), and the largest distance of b from it. */
function line(a: number[], b: number[]) {
  const n = a.length;
  const [ma, mb] = [a, b].map((v) => v.reduce((s, x) => s + x, 0) / n);
  const slope = a.reduce((s, x, i) => s + (x - ma) * (b[i] - mb), 0) / a.reduce((s, x) => s + (x - ma) ** 2, 0);
  const at = (x: number) => mb + slope * (x - ma);
  return { slope, at, worst: b.reduce((w, y, i) => Math.max(w, Math.abs(y - at(a[i]))), 0) };
}

const dist = path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port: 4195, strictPort: false } });
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const plotterServer = createServer((q, a) => {
  const file = path.join(plotterDir, path.normalize(decodeURIComponent(new URL(q.url!, 'http://x').pathname)).replace(/^[\\/]$/, 'index.html'));
  try {
    if (!file.startsWith(plotterDir)) throw new Error();
    const body = readFileSync(file);
    a.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    a.writeHead(404).end();
  }
});
await new Promise<void>((r) => plotterServer.listen(0, '127.0.0.1', r));
const plotterUrl = `http://127.0.0.1:${(plotterServer.address() as { port: number }).port}/`;

const browser = await Browser.launch(['--enable-unsafe-swiftshader']);
const report: Record<string, any> = { kind: arg('file') ? 'a recording from a file' : 'a made-up recording', checks: {} };
const check = (name: string, ok: boolean, detail: unknown) => {
  report.checks[name] = { ok, detail };
  console.log(ok ? 'same     ' : 'DIFFERENT', name, JSON.stringify(detail));
};
try {
  const KEEP_FILES = `window.__files = []; { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => __files.push(t)); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () {}; }`;
  const nb = await NeuroBridge.open(browser, server.resolvedUrls!.local[0], { also: KEEP_FILES });
  /** The field can still belong to the page that is just leaving. */
  const setFile = async (page: typeof nb.page, field: string, file: string) => {
    for (let tries = 0; ; tries++) {
      await sleep(400);
      const done = await page.setFile(field, file).then(() => true, (e) => { if (tries > 20) throw e; });
      if (done) return;
    }
  };
  const choose = (file: string) => setFile(nb.page, 'main input[aria-label="Choose a recording"]', file);
  await nb.page.click('Device', 'nav');
  await choose(originalFile);
  await nb.page.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Replay')`);
  await nb.page.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Table').click()`);
  await nb.page.until('__files.length');
  const table = await nb.page.eval<string>('__files[0]');
  const tableFile = path.join(out, 'table.csv');
  writeFileSync(tableFile, table);
  await nb.page.click('Replay', 'main');
  const replayFrom = performance.now();

  const openPlotter = async (file: string, hz: number) => {
    const page = await browser.page({
      width: 1440,
      height: 1000,
      before: `{ const C = CanvasRenderingContext2D.prototype, { beginPath, moveTo, lineTo, stroke } = C; window.__drawn = [];
        C.beginPath = function () { this.__p = []; return beginPath.call(this); };
        C.moveTo = function (x, y) { this.__p?.push(x, y); return moveTo.call(this, x, y); };
        C.lineTo = function (x, y) { this.__p?.push(x, y); return lineTo.call(this, x, y); };
        C.stroke = function (...a) { if (this.canvas.id === 'mainCanvas' && this.__p?.length > 200) __drawn.push(this.__p); return stroke.apply(this, a); }; }`,
    });
    await page.send('Network.setBlockedURLs', { urls: ['*googleapis*', '*gstatic*', '*googletagmanager*', '*google-analytics*'] });
    await page.send('Page.navigate', { url: plotterUrl });
    await page.until(`document.getElementById('csvInput') && typeof S === 'object'`);
    await setFile(page, '#csvInput', file);
    await sleep(1500);
    if (await page.eval<boolean>(`document.getElementById('modalSelect').getClientRects().length > 0`)) {
      await page.eval(`(() => { const e = document.getElementById('modalSrInput'); e.value = '${hz}'; e.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('modalSelect').click(); })()`);
      await sleep(600);
    }
    // The guide that opens by itself.
    await page.eval(`document.getElementById('tourSkip')?.getClientRects().length && document.getElementById('tourSkip').click()`);
    await sleep(300);
    return page;
  };
  const columns = (page: Awaited<ReturnType<typeof openPlotter>>) =>
    page.eval<{ headers: string[]; rows: number; rate: number | null; data: Array<{ name: string; x: Array<number | null> }>; said: string }>(
      `({ headers: S.headers, rows: S.rowCount, rate: S.sampleRate, data: S.numericIdx.map((c) => ({ name: S.headers[c], x: Array.from(S.columns[c], (v) => Number.isFinite(v) ? v : null) })), said: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300) })`
    );

  const plotter = await openPlotter(tableFile, rate);
  const held = await columns(plotter);
  report.plotter = { headers: held.headers, rows: held.rows, rate: held.rate };
  const column = (name: string) => held.data.find((d) => d.name === name)!.x.map((v) => v ?? NaN);
  const theirs = [column('raw_horizontal_CH'), column('raw_vertical_CH')];
  const theirTimes = theirs[0].map((_, i) => (i * 1000) / held.rate!);

  // The replay runs as fast as the recording was made.
  await nb.show('Signal Visualizer');
  await sleep(Math.max(0, truth.t.at(-1)! - truth.t[0] - (performance.now() - replayFrom)));
  await nb.page.until(`__engine.getSnapshot().replay.finished`, 30_000);
  const ours = await nb.held();
  report.keptWholeRecording = ours.timeMs.length === truth.t.length;
  const from = truth.t.length - ours.timeMs.length;

  const rows: Record<string, unknown> = {};
  ['horizontal', 'vertical'].forEach((name, c) => {
    const t = truth.t.slice(from);
    const x = truth.raw[c].slice(from);
    const a = numbers(ours.timeMs, ours.raw[c]);
    const shift = Math.round(((t[0] - truth.t[0]) * rate) / 1000);
    const b = numbers(theirTimes.slice(shift), theirs[c].slice(shift));
    const reference = numbers(t, x);
    // Every sample of both programs at the time it has there.
    const byTime = new Map(theirs[c].map((v, i) => [i, v]));
    let between = 0;
    let wrong = 0;
    for (let i = 0; i < ours.timeMs.length; i++) {
      const other = byTime.get(Math.round(((ours.timeMs[i] - truth.t[0]) * rate) / 1000)) ?? NaN;
      if (!Number.isFinite(other)) wrong += 1;
      else between = Math.max(between, Math.abs(other - ours.raw[c][i]));
    }
    rows[name] = { neurobridge: a, plotter: b, file: reference, largestDifference: between, withoutPartner: wrong };
    const same = (p: Numbers, q: Numbers) => (Object.keys(p) as Array<keyof Numbers>).every((k) => Math.abs(p[k] - q[k]) < 1e-6);
    check(`${name}: count, rate, duration, highest, lowest, their times and holes`, same(a, reference) && same(b, reference), { neurobridge: a, plotter: b, file: reference });
    check(`${name}: every sample against the plotter`, between === 0 && wrong === 0, { largestDifferenceCounts: between, withoutPartner: wrong });
    check(`${name}: every sample against the file`, ours.raw[c].every((v, i) => v === x[i]) && ours.timeMs.every((v, i) => Math.abs(v - t[i]) < 1e-9), { samples: x.length });
  });
  report.numbers = rows;

  // The pictures. Height and place of every point of the line, against the sample it stands for.
  const t0 = truth.t[0];
  const pictures: unknown[] = [];
  await nb.set({ shown: 'raw', zoom: 1, range: 'auto' });
  const last = ours.timeMs[ours.timeMs.length - 1];
  for (const seconds of [1, 10]) {
    for (const endMs of [Math.min(last, t0 + 16_900), Math.min(last, t0 + 22_500)]) {
      await nb.set({ seconds });
      await nb.page.eval(`__view.showUntil(${endMs})`);
      await sleep(700);
      const edge = await nb.page.eval<number>('__view.look().endMs');
      const lines = (await nb.drawn('scope-raw')).filter((l) => l.length > 600).slice(0, 2);
      const first = Math.round(((edge - t0) * rate) / 1000) - seconds * rate;
      await plotter.eval(`(() => { __drawn.length = 0; setHorizontalView(${first}, ${seconds * rate + 1}); renderAll(); })()`);
      await sleep(500);
      const all = (await plotter.eval<number[][]>('__drawn'));
      const names = await plotter.eval<string[]>('visibleSeries().map((s) => s.name)');
      const theirLines = all.slice(-names.length);
      for (const c of [0, 1]) {
        const xs = lines[c].filter((_, i) => i % 2 === 0);
        const ys = lines[c].filter((_, i) => i % 2 === 1);
        const px = theirLines[names.indexOf(['raw_horizontal_CH', 'raw_vertical_CH'][c])];
        const inView = Array.from({ length: seconds * rate + 1 }, (_, i) => first + i).filter((n) => Number.isFinite(theirs[c][n]));
        const plotterY = px.filter((_, i) => i % 2 === 1);
        const plotterX = px.filter((_, i) => i % 2 === 0);
        const value = inView.map((n) => theirs[c][n]);
        const b = line(value, plotterY);
        const bx = line(inView, plotterX);
        const result: Record<string, unknown> = { seconds, until: edge, input: c + 1, samples: inView.length, plotterPoints: plotterY.length, plotterWorstPx: b.worst, plotterWorstTimePx: bx.worst, neurobridgePoints: ys.length };
        if (seconds === 1) {
          // One point for each sample, and one sample before the left edge at most.
          const own = Array.from(ours.timeMs, (t, i) => [t, ours.raw[c][i]]).filter(([t]) => t <= edge + 1e-6).slice(-ys.length);
          const a = line(own.map((o) => o[1]), ys);
          const ax = line(own.map((o) => o[0]), xs);
          const counts = Math.max(...ys.map((y, i) => Math.abs((y - a.at(0)) / a.slope - own[i][1])));
          Object.assign(result, { neurobridgeWorstPx: a.worst, neurobridgeWorstTimePx: ax.worst, neurobridgeWorstCounts: counts });
          check(`picture of 1 s, input ${c + 1}, until ${(edge / 1000).toFixed(2)} s: every sample at its height and time`, a.worst < 0.01 && ax.worst < 0.01 && b.worst < 0.01 && ys.length >= inView.length - 1, result);
        } else {
          // Many samples share a column: its line must reach from their lowest to their highest.
          const at = new Map<number, number[]>();
          xs.forEach((x, i) => at.set(Math.floor(x), [...(at.get(Math.floor(x)) ?? []), ys[i]]));
          const keys = [...at.keys()].sort((p, q) => p - q);
          const box = await nb.page.eval<{ left: number; right: number }>(`(() => { const p = __props((q) => false); return { left: ${Math.min(...keys)}, right: ${Math.max(...keys)} }; })()`);
          const own = Array.from(ours.timeMs, (t, i) => [t, ours.raw[c][i]] as const).filter(([t]) => t <= edge + 1e-6 && t >= edge - seconds * 1000);
          // Place of a sample: the plot is as wide as its columns; the exact edges are found by trying tenths of a pixel.
          let best = { worst: Infinity, left: 0, width: 0, slope: 1 };
          for (let left = box.left - 1; left <= box.left + 1; left += 0.25) {
            for (let right = box.right - 0.5; right <= box.right + 1.5; right += 0.25) {
              const wanted = new Map<number, [number, number]>();
              for (const [t, v] of own) {
                const k = Math.floor(left + ((t - (edge - seconds * 1000)) / (seconds * 1000)) * (right - left));
                const w = wanted.get(k);
                if (!w) wanted.set(k, [v, v]);
                else wanted.set(k, [Math.min(w[0], v), Math.max(w[1], v)]);
              }
              const pairs = keys.filter((k) => wanted.has(k)).flatMap((k) => [[wanted.get(k)![1], Math.min(...at.get(k)!)], [wanted.get(k)![0], Math.max(...at.get(k)!)]]);
              const a = line(pairs.map((p) => p[0]), pairs.map((p) => p[1]));
              if (a.worst < best.worst) best = { worst: a.worst, left, width: right - left, slope: a.slope };
            }
          }
          Object.assign(result, { columns: keys.length, neurobridgeWorstPx: best.worst, neurobridgeWorstCounts: best.worst / Math.abs(best.slope) });
          check(`picture of 10 s, input ${c + 1}, until ${(edge / 1000).toFixed(2)} s: every column reaches its lowest and highest sample`, best.worst < 0.01 && b.worst < 0.01, result);
        }
        pictures.push(result);
      }
      const name = `${seconds}s-until-${Math.round(edge / 1000)}s`;
      await nb.page.eval(`window.scrollTo({ top: document.querySelector('[data-testid=scope-raw]').getBoundingClientRect().top + scrollY - 160, behavior: 'instant' })`);
      await sleep(200);
      await Promise.all([nb.page.screenshot(path.join(out, `neurobridge-${name}.png`)), plotter.screenshot(path.join(out, `plotter-${name}.png`))]);
    }
  }
  report.pictures = pictures;

  // What the plotter does with the ordinary recording file, which begins with notes.
  const misread = await openPlotter(originalFile, rate);
  const m = await columns(misread).catch((e) => ({ headers: [], rows: 0, rate: null, data: [], said: String(e) }));
  report.recordingFileInPlotter = { headers: m.headers, rows: m.rows, columns: m.data.map((d) => d.name), said: m.said };
  console.log('The recording file itself in the plotter:', JSON.stringify(report.recordingFileInPlotter));

  // A file as Chords-Web writes it: counter of one byte, no row for a missing sample.
  const chordsFile = path.join(out, 'as-chords-writes-it.csv');
  writeFileSync(chordsFile, ['Counter,Channel1_ADC_counts,Channel2_ADC_counts', ...truth.t.map((t, i) => `${Math.round(((t - t0) * rate) / 1000) % 256},${truth.raw[0][i]},${truth.raw[1][i]}`)].join('\n') + '\n');
  await nb.page.click('Device', 'nav');
  await choose(chordsFile);
  await nb.page.until(`document.querySelector('form[aria-label="Missing information of the file"]')`);
  await nb.page.screenshot(path.join(out, 'neurobridge-question.png'));
  await nb.page.eval(`document.querySelector('form[aria-label="Missing information of the file"] input').focus()`);
  await nb.page.type(String(rate));
  await nb.page.click('Open with this', 'main');
  await nb.page.until(`document.querySelector('main').innerText.includes('you entered')`);
  await nb.page.eval('__files.length = 0');
  await nb.page.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Table').click()`);
  await nb.page.until('__files.length');
  const again = (await nb.page.eval<string>('__files[0]')).trim().split('\n').slice(1).map((l) => l.split(','));
  const direct = await columns(await openPlotter(chordsFile, rate));
  const full = again.filter((r) => r[2] !== 'NaN');
  check('a Chords file with holes, opened here: numbers and times as in the original', full.length === truth.t.length && full.every((r, i) => Number(r[2]) === truth.raw[0][i] && Number(r[3]) === truth.raw[1][i] && Math.abs(Number(r[1]) * 1000 - (truth.t[i] - t0)) < 1e-3), { samples: full.length, rowsWithoutNumber: again.length - full.length });
  report.chordsFileInPlotter = { rows: direct.rows, durationS: (direct.rows - 1) / rate, realDurationS: (truth.t.at(-1)! - t0) / 1000 };
  console.log('The same file in the plotter:', JSON.stringify(report.chordsFileInPlotter));
  report.errors = { neurobridge: nb.page.errors, plotter: plotter.errors };
  check('no errors in the page of NeuroBridge', nb.page.errors.length === 0, nb.page.errors);
} finally {
  writeFileSync(path.join(out, 'plotter-comparison.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await server.close();
  plotterServer.close();
}
const bad = Object.entries(report.checks as Record<string, { ok: boolean }>).filter(([, c]) => !c.ok);
console.log(`\n${Object.keys(report.checks).length - bad.length} of ${Object.keys(report.checks).length} comparisons agree.`);
process.exit(bad.length ? 1 : 0);
