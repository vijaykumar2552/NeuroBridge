import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trace } from './trace';

/** A pen that remembers the lines it was told to draw. */
function drawn(values: number[], x: (n: number) => number, isBreak: (n: number) => boolean = () => false) {
  const lines: Array<Array<[number, number]>> = [];
  trace({ moveTo: (a, b) => void lines.push([[a, b]]), lineTo: (a, b) => void lines.at(-1)!.push([a, b]) }, 0, values.length, x, (n) => values[n], isBreak);
  return lines.filter((l) => l.length > 1);
}
const wave = Array.from({ length: 5000 }, (_, n) => Math.sin(n / 90) * 100);

test('with room for each sample, each is a corner at its own place', () => {
  const few = wave.slice(0, 100);
  assert.deepEqual(drawn(few, (n) => n * 3), [few.map((v, n) => [n * 3, v])]);
});

test('with many samples in a column no peak disappears, however short', () => {
  for (const at of [0, 1, 2503, 2504, 2505, 4999]) {
    const spiky = wave.slice();
    spiky[at] = 999;
    spiky[(at + 1700) % 5000] = -999;
    const points = drawn(spiky, (n) => n / 10).flat();
    assert.equal(Math.max(...points.map((p) => p[1])), 999);
    assert.equal(Math.min(...points.map((p) => p[1])), -999);
    const peak = points.find((p) => p[1] === 999)!;
    assert.ok(Math.abs(peak[0] - at / 10) <= 1, 'in the column of its own time');
  }
});

test('every column reaches exactly from its lowest to its highest sample', () => {
  const noisy = Array.from({ length: 4000 }, (_, n) => (n * 7919) % 1009);
  const byColumn = new Map<number, number[]>();
  for (const [x, y] of drawn(noisy, (n) => n / 8)[0]) byColumn.set(Math.floor(x), [...(byColumn.get(Math.floor(x)) ?? []), y]);
  assert.equal(byColumn.size, 500);
  for (const [c, ys] of byColumn) {
    const own = noisy.slice(c * 8, c * 8 + 8);
    assert.deepEqual([Math.min(...ys), Math.max(...ys)], [Math.min(...own), Math.max(...own)]);
  }
});

test('a line never has more corners than there are samples', () => {
  const noisy = Array.from({ length: 1250 }, (_, n) => (n * 7919) % 1009);
  for (const width of [200, 400, 690, 860, 930, 1400]) {
    const corners = drawn(noisy, (n) => (n / 1250) * width).flat().length;
    assert.ok(corners <= 1250, `${corners} corners at ${width} px`);
  }
});

test('the lowest and the highest sample of a column are drawn in the order in which they came', () => {
  assert.deepEqual(drawn([5, 9, 1, 6], (n) => n / 4)[0].map((p) => p[1]), [5, 9, 1, 6]);
  assert.deepEqual(drawn([5, 1, 9, 6], (n) => n / 4)[0].map((p) => p[1]), [5, 1, 9, 6]);
});

test('no line crosses a break or a value that is no number', () => {
  for (const scale of [3, 0.1]) {
    const holed = wave.slice(0, 2000);
    holed[1500] = NaN;
    const lines = drawn(holed, (n) => n * scale, (n) => n === 700);
    assert.equal(lines.length, 3);
    assert.ok(lines[0].at(-1)![0] <= 700 * scale && lines[1][0][0] >= 699.9 * scale - 1 && lines[1].at(-1)![0] <= 1500 * scale + 1);
  }
});

test('a sample between two breaks is still to be seen', () => {
  const lines = drawn([5, 6, 7, 8, 9], (n) => n * 10, (n) => n === 2 || n === 3);
  assert.deepEqual(lines, [[[0, 5], [10, 6]], [[18.75, 7], [21.25, 7]], [[30, 8], [40, 9]]]);
});
