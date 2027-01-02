import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PeakHold } from './peakHold';

const lines = (...density: number[]) => ({ density, amplitude: density.map(Math.sqrt) });

test('every line keeps its own highest value', () => {
  const hold = new PeakHold();
  hold.add('a', lines(1, 9, 4));
  hold.add('a', lines(4, 1, 4));
  hold.add('a', lines(2, 2, 16));
  assert.deepEqual([...hold.density], [4, 9, 16]);
  assert.deepEqual([...hold.amplitude], [2, 3, 4]);
  assert.equal(hold.results, 3);
});

test('it starts again with another input or another number of lines', () => {
  const hold = new PeakHold();
  hold.add('a', lines(9, 9));
  hold.add('b', lines(1, 2));
  assert.deepEqual([...hold.density], [1, 2]);
  hold.add('b', lines(1, 1, 1));
  assert.deepEqual([...hold.density], [1, 1, 1]);
  assert.equal(hold.results, 1);
});

test('results that are handed in are copied, and clearing forgets them', () => {
  const hold = new PeakHold();
  const first = lines(1, 2);
  hold.add('a', first);
  first.density[0] = 99;
  assert.equal(hold.density[0], 1);
  assert.ok(hold.fits('a', 2));
  hold.clear();
  assert.ok(!hold.fits('a', 2));
});
