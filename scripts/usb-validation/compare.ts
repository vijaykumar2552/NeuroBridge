/**
 * NeuroBridge and Chords receive the same bytes of the same board at the same time. Then what both hold, draw and
 * calculate is compared, sample by sample, with a third, independent calculation from the raw bytes.
 *
 *   npx tsx scripts/usb-validation/compare.ts --port=COM5 --out=DIR     the real board, by USB, NO ELECTRODES
 *   npx tsx scripts/usb-validation/compare.ts --port=artificial --out=DIR
 *
 * Needs the internet for the public Chords page. Nothing is sent to it: Chords works inside the browser.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, sleep } from '../browser';
import { artificialBoard, openPort } from './board';
import { frameShape, silentGaps } from './diagnosis';
import { Hub } from './hub';
import { Chords, Held, NeuroBridge } from './pages';
import { butterworth2, decode, describe, dft, difference, filter, fit, plainSpectrum, rate, welchByDefinition } from './reference';

const arg = (name: string, other = '') => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other;
const portName = arg('port');
const out = path.resolve(arg('out', 'usb-validation-result'));
const rawSeconds = Number(arg('raw', '8'));
if (!portName) throw new Error('Say which port: --port=COM5 or --port=artificial');
mkdirSync(out, { recursive: true });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const say = (...a: unknown[]) => console.log(`[${((performance.now()) / 1000).toFixed(1)} s]`, ...a);
const round = (v: number, d = 4) => Number(v.toFixed(d));

const dist = path.join(mkdtempSync(path.join(tmpdir(), 'neurobridge-build-')), 'dist');
await build({ root, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: dist }, preview: { port: 4193, strictPort: false } });
const board = portName === 'artificial' ? artificialBoard() : await openPort(portName);
const hub = new Hub(board);
const browser = await Browser.launch(['--enable-unsafe-swiftshader']);
const report: Record<string, unknown> = { kind: board.kind, port: board.name, startedAt: new Date().toISOString() };
const problems: string[] = [];
const check = (name: string, ok: boolean, detail: unknown) => {
  say(ok ? 'same ' : 'DIFFERENT', name, JSON.stringify(detail));
  if (!ok) problems.push(name);
  ((report.checks ??= {}) as Record<string, unknown>)[name] = { ok, detail };
};
/** Pictures of both pages at the same moment. NeuroBridge is moved so that the named panel fills the window. */
const picture = async (name: string, panel = 'waveform') => {
  await nb.page.eval(`(() => { const h = [...document.querySelectorAll('main h3')].find((e) => e.innerText.toLowerCase().includes(${JSON.stringify(panel)})); const card = h?.closest('section, .nb-card'); if (card) window.scrollTo({ top: card.getBoundingClientRect().top + scrollY - document.querySelector('.nb-header').getBoundingClientRect().height - 12, behavior: 'instant' }); })()`);
  await sleep(150);
  await Promise.all([nb.page.screenshot(path.join(out, `neurobridge-${name}.png`)), chords.page.screenshot(path.join(out, `chords-${name}.png`))]);
};

const [nb, chords] = await Promise.all([NeuroBridge.open(browser, server.resolvedUrls!.local[0]), Chords.open(browser)]);
await hub.attach(nb.page, 'NeuroBridge');
await hub.attach(chords.page, 'Chords');
report.reply = await hub.identify();
const count = /3CH/.test(hub.reply) || /LITE$/.test(hub.reply) ? 3 : 6;
report.chordsVersion = await chords.version();
say(board.kind, 'board answers', hub.reply, '· Chords', report.chordsVersion);
await Promise.all([nb.connect(), chords.connect()]);
for (const end = Date.now() + 15000; !hub.allOpen; await sleep(20)) if (Date.now() > end) throw new Error(`Not both programs asked for data: ${hub.commands.join(' | ')}`);
hub.start();
const zero = performance.now();
const until = async (s: number) => sleep(Math.max(0, zero + s * 1000 - performance.now()));
await sleep(700);
if (!hub.stream.length) throw new Error('The board sends nothing after START.');
await nb.show('Signal Visualizer');
await nb.set({ seconds: 5, zoom: 1, range: 2048, shown: 'raw' });
await chords.allChannels(5);

// Received values. Chords stores what it shows, so its filters are off: value = counts / 2048.
await chords.filter(false, 'circle-off', 'off');
await chords.record();
await sleep(rawSeconds * 1000);
await chords.record();
await sleep(400);
const rawRows = await chords.rows();
report.chordsSettings = await chords.settingsNow();
await picture('raw');
const rawHeld = await nb.held();
report.source = await nb.source();
report.healthText = await nb.health();

// The same filters: 0.1 Hz high-pass and 10 Hz low-pass. Long enough for both to forget how they began.
await chords.filter(true, 'eye', 'off');
await nb.filter({ enabled: true, highPassHz: 0.1, band: 'eog', notchHz: 0 });
await nb.set({ shown: 'filtered' });
// A start from zero at 2048 counts has shrunk below 0.01 counts after 28 seconds.
await until(29);
await chords.record();
await sleep(8000);
await picture('eog');
const chordsLines = await chords.drawn();
await chords.record();
await sleep(400);
const eogRows = await chords.rows();
await nb.set({ seconds: 1 });
await sleep(300);
await nb.pause();
await sleep(300);
const eogHeld = await nb.held();
const nbLines = (await nb.drawn('scope-filtered')).slice(0, count);
await nb.live();
await nb.set({ seconds: 5 });

// The same with the 50 Hz notch, which the two programs design differently.
await chords.filter(true, 'eye', '50Hz');
await nb.filter({ notchHz: 50 });
await sleep(4000);
await chords.record();
await sleep(4000);
await chords.record();
await sleep(300);
const notchRows = await chords.rows();
const notchHeld = await nb.held();

// Spectrum of every channel, 0.1 Hz high-pass and 45 Hz low-pass in both.
await chords.view('FFT Visualizer');
await chords.filter(true, 'brain', 'off');
await nb.show('FFT Visualizer');
await nb.filter({ highPassHz: 0.1, band: 'eeg', notchHz: 0 });
const spectra: Array<{ channel: number; nb: NonNullable<Awaited<ReturnType<NeuroBridge['spectrum']>>>; bins: number[]; end: number; tail: Float64Array; chordsTail: Float64Array }> = [];
for (let c = 0; c < count; c++) {
  await nb.live();
  await nb.set({ channel: c });
  await chords.channel(c + 1);
  // 2 s until the first result, 2 s more until Chords has its 20 spectra; NeuroBridge uses 5.1 s that are there already.
  await sleep(4700);
  const [bins] = await Promise.all([chords.bins(), nb.pause()]);
  await sleep(700);
  const held = await nb.held();
  const spectrum = (await nb.spectrum())!;
  if (c === 0) await picture('fft', 'frequency spectrum');
  spectra.push({ channel: c, nb: spectrum, bins, end: held.first + held.timeMs.length, tail: held.filtered[c].slice(-3000), chordsTail: held.filtered[c].slice(-4500) });
}
report.device = await nb.device();
const errors = { neurobridge: nb.page.errors, chords: chords.page.errors };
const seconds = (performance.now() - zero) / 1000;
await hub.close();
await browser.close();
await server.close();
writeFileSync(path.join(out, 'capture.bin'), hub.file());
say(`${seconds.toFixed(0)} s of data. Comparing.`);

// ---------------------------------------------------------------- comparison
const sent = decode(hub.stream, count);
const total = sent.counters.length;
const shape = frameShape(hub.stream);
check('The bytes hold as many channels as the board says', shape?.channels === count, { answer: hub.reply, inTheBytes: shape?.channels ?? null });
report.reference = {
  frames: total, bytes: sent.bytes, seconds: round(seconds, 1), junkBefore: sent.junkBefore, junkLater: sent.junkLater,
  counterBreaks: sent.breaks.length, neverTaken: silentGaps(sent.at, sent.breaks), lost: sent.breaks.reduce((n, [, s]) => n + s - 1, 0), rate: rate(sent.at, sent.breaks),
  channels: sent.channels.map((x) => { const d = describe(x); return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, round(v)])); }),
  hum50: sent.channels.map((x) => { const n = Math.floor(Math.min(x.length, 10000) / 10) * 10; return round((dft(x.slice(-n).map((v, _, a) => v - a[0]), n / 10) * 2) / n, 2); }),
  steadiness: (() => { const gaps = hub.stream.slice(1).map((b, i) => b.at - hub.stream[i].at); return { blocks: hub.stream.length, longestGapMs: round(Math.max(...gaps), 1), meanBytes: round(sent.bytes / hub.stream.length, 1) }; })(),
};
report.neurobridge = { missing: notchHeld.missing, rejected: notchHeld.rejected, invalid: notchHeld.invalid, rate: notchHeld.rate, measured: notchHeld.measured, channels: notchHeld.channels };

/** Which frame is the app's sample number 0: the start differs only by frames that came before it listened. */
const shiftOf = (held: Held) => {
  for (let s = 0; s < 600; s++) if (held.raw.every((x, c) => [0, 1, 2, 3, 50, 777].every((i) => x[i] === sent.channels[c][held.first + s + i]))) return s;
  return -1;
};
const shift = shiftOf(rawHeld);
check('NeuroBridge: place in the stream found', shift >= 0, { framesBeforeFirstSample: shift });
let wrong = 0;
let compared = 0;
for (const held of [rawHeld, eogHeld, notchHeld]) held.raw.forEach((x, c) => x.forEach((v, i) => { compared++; if (v !== sent.channels[c][held.first + shift + i]) wrong++; }));
check('NeuroBridge: every received value equals the bytes', wrong === 0, { compared, wrong });
const steps = new Map(sent.breaks);
let position = 0;
const times = sent.counters.length ? Array.from(sent.counters, (_, n) => (position += n ? steps.get(n) ?? 1 : 0)) : [];
const timeWrong = rawHeld.timeMs.reduce((n, t, i) => { const f = rawHeld.first + shift + i; return n + (Math.abs(t - rawHeld.timeMs[0] - 2 * (times[f] - times[rawHeld.first + shift])) > 1e-6 ? 1 : 0); }, 0);
check('NeuroBridge: every time stamp follows the counter', timeWrong === 0, { compared: rawHeld.timeMs.length, wrong: timeWrong });

/** Finds recorded rows of Chords in the stream by their counters and the values of `like`. */
const place = (rows: number[][], like: (c: number, n: number) => number, tolerance: number) => {
  let best = -1;
  let least = Infinity;
  for (let s = 0; s + rows.length <= total; s++) {
    if (sent.counters[s] !== rows[0][0]) continue;
    let sum = 0;
    for (let i = 0; i < rows.length; i += 37) for (let c = 0; c < count; c++) sum += Math.abs(rows[i][c + 1] * 2048 - like(c, s + i));
    if (sum < least) { least = sum; best = s; }
  }
  return { at: best, mean: least / Math.ceil(rows.length / 37) / count, ok: least / Math.ceil(rows.length / 37) / count < tolerance };
};
const rawAt = place(rawRows, (c, n) => sent.channels[c][n], 1);
wrong = 0;
rawRows.forEach((r, i) => { for (let c = 0; c < count; c++) if (Math.round(r[c + 1] * 2048 * 1e6) / 1e6 !== sent.channels[c][rawAt.at + i]) wrong++; });
check('Chords: every recorded value times 2048 equals the bytes', rawAt.ok && wrong === 0, { rows: rawRows.length, compared: rawRows.length * count, wrong });
check('Chords: no sample left out while recording', rawRows.every((r, i) => !i || (r[0] - rawRows[i - 1][0] + 256) % 256 === (steps.get(rawAt.at + i) ?? 1)), { rows: rawRows.length });

// Filtered. The reference starts at the first frame, at rest.
const reference = (c: number, high: number, low: number) => filter(filter(sent.channels[c], butterworth2('high', high, 500), sent.channels[c][0]), butterworth2('low', low, 500));
const eog = sent.channels.map((_, c) => reference(c, 0.1, 10));
const eogAt = place(eogRows, (c, n) => eog[c][n], 5);
const inEog = Array.from({ length: count }, (_, c) => {
  const start = eogAt.at;
  const theirs = Float64Array.from(eogRows, (r) => r[c + 1] * 2048);
  const from = start - shift - eogHeld.first;
  const n = Math.min(theirs.length, eogHeld.filtered[c].length - from);
  const ours = eogHeld.filtered[c].slice(from, from + n);
  const ref = eog[c].slice(start, start + n);
  return { channel: c + 1, ours: difference(ours, ref), theirs: difference(theirs.slice(0, n), ref), both: difference(ours, theirs.slice(0, n)), reachMs: n * 2, size: describe(ref).peakToPeak };
});
check('Same filters (0.1 Hz and 10 Hz): NeuroBridge equals the reference', inEog.every((r) => r.ours.largest < 0.5), inEog.map((r) => ({ ch: r.channel, largest: round(r.ours.largest), peakToPeak: round(r.size, 1) })));
check('Same filters: Chords equals the reference', inEog.every((r) => r.theirs.largest < 0.5), inEog.map((r) => ({ ch: r.channel, largest: round(r.theirs.largest) })));
check('Same filters: both programs agree', inEog.every((r) => r.both.largest < 0.5), inEog.map((r) => ({ ch: r.channel, samples: r.both.samples, largest: round(r.both.largest), rms: round(r.both.rms), correlation: r.both.correlation && round(r.both.correlation, 6), sizeRatio: r.both.sizeRatio && round(r.both.sizeRatio, 6) })));

// What is drawn. One second is shown, one point per sample, so every point can be checked against its sample.
const drawn = nbLines.map((xy, c) => {
  const ys = xy.filter((_, i) => i % 2 === 1);
  const values = eogHeld.filtered[c].slice(-ys.length);
  const xs = xy.filter((_, i) => i % 2 === 0);
  return { ch: c + 1, points: ys.length, awayPx: round(fit(values, ys).largest, 6), sidewaysPx: round(fit(xs.map((_, i) => i), xs).largest, 6) };
});
check('NeuroBridge draws every point where its sample is', drawn.length === count && drawn.every((d) => d.points > 480 && d.awayPx < 0.01 && d.sidewaysPx < 0.01), drawn);
const theirDrawing = Array.from({ length: count }, (_, c) => {
  const y = chordsLines[`canvas${c + 1}`] ?? [];
  const have = new Set(Array.from(eogRows, (r) => Math.fround(r[c + 1])));
  const seen = y.filter((v) => v !== null) as unknown as number[];
  return { ch: c + 1, points: seen.length, recordedToo: seen.filter((v) => have.has(Math.fround(v))).length };
});
report.chordsDrawing = theirDrawing;

const notchAt = place(notchRows, (c, n) => eog[c][n], 1e9);
report.notch = Array.from({ length: count }, (_, c) => {
  const theirs = Float64Array.from(notchRows, (r) => r[c + 1] * 2048);
  const from = notchAt.at - shift - notchHeld.first;
  const n = Math.min(theirs.length, notchHeld.filtered[c].length - from);
  const d = difference(notchHeld.filtered[c].slice(from, from + n), theirs.slice(0, n));
  return { ch: c + 1, largest: round(d.largest, 3), rms: round(d.rms, 3), sizeRatio: d.sizeRatio && round(d.sizeRatio, 5) };
});
say('with the 50 Hz notch', JSON.stringify(report.notch));

// Spectrum.
const lines = Array.from({ length: 123 }, (_, k) => k);
const bySpectrum = spectra.map((s) => {
  const ref = welchByDefinition(s.tail, s.nb.rateHz, s.nb.size, s.nb.segments, 123);
  const top = Math.max(...ref);
  const off = Math.max(...lines.map((k) => Math.abs(s.nb.density[k] - ref[k]))) / (top || 1);
  // Chords updates every 50 samples and does not say at which one: find the place where a plain transform fits best.
  const x = s.chordsTail;
  const strong = [...lines.slice(1)].sort((a, b) => s.bins[b] - s.bins[a]).slice(0, 4);
  let end = 0;
  let least = Infinity;
  for (let e = x.length - 700; e <= x.length; e++) {
    const all = plainSpectrum(x, e, 1024, 50, 20, strong.slice(0, 2));
    const d = all.reduce((sum, v, i) => sum + Math.abs(v - s.bins[strong[i]] * 2048), 0);
    if (d < least) { least = d; end = e; }
  }
  const theirs = plainSpectrum(x, end, 1024, 50, 20, lines);
  const theirTop = Math.max(...s.bins.slice(1)) * 2048;
  const theirOff = Math.max(...lines.map((k) => Math.abs(theirs[k] - s.bins[k] * 2048)));
  const strongest = lines.slice(1).reduce((a, b) => (s.bins[b] > s.bins[a] ? b : a), 1);
  const ours = lines.slice(1).reduce((a, b) => (s.nb.density[b] > s.nb.density[a] ? b : a), 1);
  const ww = 0.375 * s.nb.size;
  const amp = (k: number) => Math.sqrt(s.nb.density[k] * s.nb.rateHz * ww * 2) / (s.nb.size / 2);
  const share = (p: (k: number) => number, lo: number, hi: number) => { let sum = 0; for (let k = Math.max(1, Math.ceil(lo * 2.048)); k < hi * 2.048; k++) sum += p(k); return sum; };
  const chordsShare = (lo: number, hi: number) => share((k) => s.bins[k] ** 2, lo, hi) / share((k) => s.bins[k] ** 2, 0.5, 45);
  const bands = [[0.5, 4], [4, 8], [8, 13], [13, 30], [30, 45]];
  return {
    ch: s.channel + 1, size: s.nb.size, segments: s.nb.segments, rate: s.nb.rateHz,
    oursAgainstDefinition: off, theirsAgainstDefinitionCounts: round(theirOff, 4), theirTopCounts: round(theirTop, 2),
    strongestHz: { ours: round((ours * s.nb.rateHz) / s.nb.size, 3), theirs: round((strongest * 500) / 1024, 3) },
    amplitudeCounts: { ours: round(amp(ours), 2), theirs: round(s.bins[strongest] * 2048, 2) },
    shares: bands.map(([lo, hi], i) => ({ band: s.nb.bands[i].id, ours: round(s.nb.bands[i].share * 100, 1), theirs: round(chordsShare(lo, hi) * 100, 1) })),
    peakText: s.nb.text,
  };
});
report.spectrum = bySpectrum;
check('FFT: NeuroBridge equals the definition of the transform', bySpectrum.every((s) => s.oursAgainstDefinition < 1e-9), bySpectrum.map((s) => ({ ch: s.ch, relative: Number(s.oursAgainstDefinition.toExponential(1)) })));
check('FFT: Chords is understood (plain transform, no window)', bySpectrum.every((s) => s.theirsAgainstDefinitionCounts < Math.max(0.5, s.theirTopCounts * 0.02)), bySpectrum.map((s) => ({ ch: s.ch, largest: s.theirsAgainstDefinitionCounts, of: s.theirTopCounts })));
check('FFT: both have the same strongest line, within one line', bySpectrum.every((s) => s.theirTopCounts < 0.01 || Math.abs(s.strongestHz.ours - s.strongestHz.theirs) < 0.5), bySpectrum.map((s) => ({ ch: s.ch, ...s.strongestHz, amplitude: s.amplitudeCounts })));
for (const s of bySpectrum) say(`CH${s.ch} ${s.peakText} · shares`, s.shares.map((b) => `${b.band} ${b.ours}/${b.theirs}`).join(', '));

report.commands = hub.commands;
report.boardLog = board.log;
report.errors = errors;
report.different = problems;
writeFileSync(path.join(out, 'result.json'), JSON.stringify(report, null, 1));
say('reference', JSON.stringify(report.reference));
say('NeuroBridge says', JSON.stringify(report.neurobridge), '· Chords says', JSON.stringify(report.chordsSettings));
say(`${board.kind}: ${problems.length ? `${problems.length} differences: ${problems.join('; ')}` : 'no differences'}. Written to ${out}`);
process.exit(0);
