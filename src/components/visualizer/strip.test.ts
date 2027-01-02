import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignalHistory } from '../../dsp/signalHistory';
import type { PipelineSample } from '../../engine/types';
import { EogEngine } from '../../engine/engine';
import { Strip, StripFeed, StripPath } from './strip';
import { trace } from './trace';

type Corner = [x: number, y: number];
/** Stands in for a path of the browser and counts how often the app called it. */
class Path implements StripPath {
  lines: Corner[][] = [];
  calls = 0;
  moveTo(x: number, y: number) {
    this.calls += 1;
    this.lines.push([[x, y]]);
  }
  lineTo(x: number, y: number) {
    this.calls += 1;
    this.lines.at(-1)!.push([x, y]);
  }
  addPath(path: StripPath, { a, d, e, f }: { a: number; d: number; e: number; f: number }) {
    for (const l of (path as Path).lines) this.lines.push(l.map(([x, y]) => [x * a + e, y * d + f]));
  }
  get drawn(): Corner[][] {
    return this.lines.filter((l) => l.length > 1);
  }
}

const sample = (timeMs: number, h: number) => ({ timeMs, h, v: -h, rawH: h + 2048, rawV: 2048 - h, baseH: 0, baseV: 0 }) as PipelineSample;
function signal(count: number, missing: (n: number) => boolean = () => false, pause: (n: number) => boolean = () => false) {
  const history = new SignalHistory(250);
  const samples: PipelineSample[] = [];
  for (let n = 0; n < count; n++) {
    if (missing(n)) continue;
    const s = sample(n * 4, Math.sin(n / 30) * 100 + ((n * 7919) % 41));
    samples.push(s);
    history.push(s.timeMs, [s.rawH, s.rawV], pause(n));
  }
  return { history, samples };
}
const round = (lines: Corner[][]) => lines.map((l) => l.map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)]));

for (const [name, msPerPx] of [['with room for each sample', 2], ['with several samples in a column', 9], ['at the width of a laptop', 5.8]] as const) {
  test(`${name}, a strip that grew bit by bit shows the same line as one drawn in one go`, () => {
    const { history, samples } = signal(1500, (n) => n === 400 || (n > 900 && n < 905) || n === 907, (n) => n === 1200);
    const grown = new Strip(msPerPx, history, () => new Path());
    grown.add(samples.slice(0, 50));
    for (let n = 50; n < samples.length; n += 7) {
      grown.line('h', 0, 1, 0);
      assert.ok(grown.follow(samples.slice(n - 3, n + 7)));
    }
    const whole = new Path();
    const isBreak = (n: number) => n > 0 && (samples[n].timeMs - samples[n - 1].timeMs > 6 || samples[n].timeMs === 4800);
    trace(whole, 0, samples.length, (n) => 60 + samples[n].timeMs / msPerPx, (n) => 100 - samples[n].h * 0.5, isBreak);
    assert.equal(whole.drawn.length, 5, 'four breaks');
    assert.deepEqual(round(grown.line('h', 60, 0.5, 100).drawn.map((l) => l)), round(whole.drawn));
  });
}

test('a picture costs the new samples, not all samples', () => {
  const { history, samples } = signal(2000);
  const paths: Path[] = [];
  const strip = new Strip(5.8, history, () => {
    paths.push(new Path());
    return paths.at(-1)!;
  });
  strip.add(samples.slice(0, 1250));
  strip.line('h', 0, 1, 0);
  const calls = () => paths.reduce((sum, p) => sum + p.calls, 0);
  const before = calls();
  for (let n = 1250; n < 1750; n += 5) {
    strip.follow(samples.slice(n - 1, n + 5));
    strip.line('h', 0, 1, 0);
  }
  // 100 pictures of 1,250 samples each would have been 125,000 corners.
  assert.ok(calls() - before < 1500, `${calls() - before} corners for 500 new samples in 100 pictures`);
});

test('a strip does not go on with another signal, nor after a hole in what it was given', () => {
  const { history, samples } = signal(300);
  const strip = new Strip(4, history, () => new Path());
  strip.add(samples.slice(0, 100));
  assert.equal(strip.follow(samples.slice(99, 100)), true, 'nothing new is fine');
  assert.equal(strip.samples.length, 100);
  assert.equal(strip.follow(samples.slice(150, 200)), false, 'samples between are not known');
  assert.equal(strip.follow(signal(100).samples), false, 'the same times, but another signal');
  assert.equal(strip.follow([]), false);
  assert.equal(strip.samples.length, 100, 'nothing was added');
});

test('ten minutes of a real engine: nothing lost, doubled or out of order, and the strip stays small', () => {
  const engine = new EogEngine();
  const feed = new StripFeed(() => new Path());
  const windowMs = 5000;
  const msPerPx = 5.8;
  let compared = 0;
  let strips = 0;
  let before: unknown = null;
  for (let step = 0; engine.history.end < 150_000; step++) {
    // Pictures come irregularly, and sometimes the page is in the background for a while.
    engine.tick(step % 900 === 899 ? 900 : [4, 17, 20, 33, 90][step % 5]);
    const strip = feed.follow(engine.history, windowMs, msPerPx, (ms) => engine.recent(ms));
    if (strip !== before) strips += 1;
    before = strip;
    const real = engine.recent(windowMs);
    const shown = strip.samples.slice(-real.length);
    assert.ok(shown.length === real.length && shown.every((s, i) => s === real[i]), `step ${step}: the very samples of the engine, in their order`);
    assert.ok(strip.samples.length <= (windowMs * 1.1 + 1200) / 4, `${strip.samples.length} samples kept`);
    if (step % 500) continue;
    const whole = new Path();
    const s = strip.samples;
    trace(whole, 0, s.length, (n) => (s[n].timeMs - s[0].timeMs) / msPerPx, (n) => -s[n].h, (n) => strip.breaks[n]);
    assert.deepEqual(round(strip.line('h', 0, 1, 0).drawn), round(whole.drawn));
    compared += 1;
  }
  assert.ok(engine.history.first > 100_000, 'the history has overwritten its oldest samples many times');
  assert.ok(compared > 20 && strips > 100, `${compared} comparisons, ${strips} strips`);
});

test('a stopped picture keeps its strip; another width begins a new one', () => {
  const engine = new EogEngine();
  const feed = new StripFeed(() => new Path());
  const held = engine.recent(15000);
  const a = feed.follow(engine.history, 5000, 5, () => [], held);
  engine.tick(500);
  assert.equal(feed.follow(engine.history, 5000, 5, () => [], held), a);
  assert.deepEqual(a.samples, held);
  assert.notEqual(feed.follow(engine.history, 5000, 4, () => [], held), a);
  const live = feed.follow(engine.history, 5000, 4, (ms) => engine.recent(ms));
  assert.equal(live.samples.at(-1), engine.recent(10).at(-1), 'live again at once');
});

test('whatever happens to the signal, the strip holds exactly the samples of the engine', () => {
  const engine = new EogEngine();
  const feed = new StripFeed(() => new Path());
  const check = (when: string) => {
    const strip = feed.follow(engine.history, 5000, 5.8, (ms) => engine.recent(ms));
    const real = engine.recent(5000);
    const shown = strip.samples.slice(Math.max(0, strip.samples.length - real.length));
    assert.ok(shown.length === real.length && shown.every((s, i) => s === real[i]), when);
    assert.ok(strip.samples.every((s, i) => i === 0 || s.timeMs > strip.samples[i - 1].timeMs), `${when}: times go forward`);
    // Judged by the time stamps alone: a hole in the signal is a hole in the line, and there is no other.
    strip.samples.forEach((s, i) => i > 0 && assert.equal(strip.breaks[i], s.timeMs - strip.samples[i - 1].timeMs > 1.5 * engine.history.periodMs, `${when}: break before ${s.timeMs} ms`));
    strip.line('h', 0, 1, 0);
    return strip;
  };
  const run = (when: string, steps = 40) => {
    for (let i = 0; i < steps; i++) {
      engine.tick(20);
      check(when);
    }
  };
  run('simulator');
  engine.setRunning(false);
  run('paused');
  const paused = check('paused').samples.length;
  engine.setRunning(true);
  run('going on');
  assert.ok(check('going on').samples.length > paused);
  engine.disconnect();
  run('no source', 3);
  assert.equal(check('no source').samples.length, 0);

  const source = { label: 'Artificial', sampleRateHz: 250, unit: 'counts', offset: 2048 } as unknown as Parameters<EogEngine['useLive']>[0];
  const connect = () => {
    const give = engine.useLive(source);
    let t = 0;
    return (count: number, bend: (n: number, timeMs: number) => Partial<{ timeMs: number; h: number; v: number }> | null = () => ({})) => {
      const frames = [];
      for (let n = 0; n < count; n++) {
        t += 4;
        const other = bend(n, t);
        if (other) frames.push({ timeMs: t, h: 2048 + (n % 50), v: 2048 - (n % 30), ...other });
      }
      give(frames);
    };
  };
  const give = connect();
  for (let i = 0; i < 300; i++) {
    give(10);
    check('live');
  }
  for (const [when, bend] of [
    ['lost samples', (n: number) => (n % 9 === 4 ? null : {})],
    ['no numbers', (n: number) => (n % 7 === 3 ? { h: NaN } : n % 7 === 5 ? { v: Infinity } : {})],
    ['times that stand still or go back', (n: number, timeMs: number) => (n % 6 === 2 ? { timeMs: timeMs - 4 } : n % 6 === 4 ? { timeMs: timeMs - 400 } : {})],
    ['irregular times', (n: number, timeMs: number) => ({ timeMs: timeMs + (n % 3) })],
    ['a long silence', (n: number) => (n < 2000 ? null : {})],
  ] as Array<[string, Parameters<typeof give>[1]]>) {
    for (let i = 0; i < 30; i++) {
      give(when === 'a long silence' ? 2010 : 20, bend);
      check(when);
    }
  }
  give(0);
  check('an empty packet');
  // More in one go than fits into the picture, as after a long time in the background.
  give(4000);
  check('sixteen seconds at once');
  engine.disconnect();
  check('disconnected');
  const again = connect();
  give(10);
  assert.equal(check('late samples of the old connection').samples.length, 0);
  again(50);
  assert.equal(check('connected again').samples.length, 50, 'nothing of the old connection');
});
