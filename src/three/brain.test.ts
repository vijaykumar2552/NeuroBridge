import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { brainNet, brainShape, flatten, lightPaths, seeded } from './brain';
import { Pace } from './pace';
import { inSteps } from './RibbonScene';

describe('the drawn brain', () => {
  it('is the same every time and has no broken points', () => {
    const a = brainShape(60);
    assert.deepEqual(a, brainShape(60));
    assert.ok(a.positions.every((v) => Number.isFinite(v) && Math.abs(v) < 1.6));
    assert.equal(a.folds.length * 3, a.positions.length);
    assert.ok(a.folds.every((f) => f >= 0 && f <= 1));
    assert.ok(a.indices.every((i) => i < a.folds.length));
  });

  it('has two halves of equal width and both ridges and furrows', () => {
    const { positions, folds } = brainShape(60);
    const xs = [...positions].filter((_, i) => i % 3 === 0);
    assert.ok(Math.abs(Math.max(...xs) + Math.min(...xs)) < 0.06);
    const share = folds.filter((f) => f > 0.5).length / folds.length;
    assert.ok(share > 0.1 && share < 0.7, String(share));
  });

  it('connects every node only to near neighbours, never twice', () => {
    const { nodes, links } = brainNet(120);
    assert.equal(nodes.length, 120);
    const seen = new Set(links.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
    assert.equal(seen.size, links.length);
    for (const [a, b] of links) assert.ok(Math.hypot(...nodes[a].map((v, i) => v - nodes[b][i])) < 0.34);
  });

  it('gives each channel a path from each eye', () => {
    assert.deepEqual(lightPaths().map((p) => p.channel), ['h', 'v', 'h', 'v']);
  });

  it('turns points without changing their distance from the middle', () => {
    assert.ok(Math.abs(Math.hypot(...flatten([0.3, -0.7, 1.1])) - Math.hypot(0.3, -0.7, 1.1)) < 1e-9);
    const r = seeded(1);
    assert.ok(Array.from({ length: 100 }, r).every((v) => v >= 0 && v < 1));
  });
});

describe('the pace of the 3D pictures', () => {
  const run = (span: number, frames: number) => {
    const levels: number[] = [];
    const pace = new Pace((l) => levels.push(l));
    for (let i = 1; i <= frames; i++) pace.frame(i * span);
    return levels;
  };
  it('leaves a smooth picture alone', () => assert.deepEqual(run(16.7, 600), []));
  it('asks for less, step by step, and gives up last', () => {
    assert.deepEqual(run(40, 400), [1, 2]);
    assert.deepEqual(run(120, 400), [1, 2, 3]);
  });
  it('steps back when each picture takes too much time from the page', () => {
    const levels: number[] = [];
    const pace = new Pace((l) => levels.push(l));
    for (let i = 1; i < 400; i++) pace.frame(i * 17, 9);
    assert.deepEqual(levels, [1, 2]);
  });
  it('does not mistake a hidden page or a single hitch for a slow computer', () => {
    assert.deepEqual(run(900, 200), []);
    const levels: number[] = [];
    const pace = new Pace((l) => levels.push(l));
    for (let i = 0, t = 1; i < 300; i++) pace.frame((t += i % 10 ? 16 : 200));
    assert.deepEqual(levels, []);
  });
});

describe('samples in the 3D view', () => {
  const sample = (timeMs: number, h: number) => ({ timeMs, h, v: 0 });
  it('puts the newest first, averages a step and leaves gaps open', () => {
    const out = new Float32Array(5);
    inSteps([sample(5, 1), sample(12, 10), sample(18, 20), sample(45, 7)], 'h', 50, 5, out);
    assert.deepEqual([...out], [7, NaN, NaN, 15, 1]);
  });
  it('shows nothing without samples', () => {
    const out = new Float32Array(4);
    inSteps([], 'v', 100, 4, out);
    assert.ok(out.every(Number.isNaN));
  });
});
