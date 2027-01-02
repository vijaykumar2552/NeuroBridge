import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { barLength, percent } from './words';

describe('a share of one', () => {
  it('is written with a space for people and without one for the browser', () => {
    assert.equal(percent(0.634), '63 %');
    assert.equal(barLength(0.634), '63.4%');
    // A length with a space in it is dropped by the browser, and the bar then looks full.
    for (const v of [0, 0.07, 0.58, 1 / 3, 1]) assert.match(barLength(v), /^\d+(\.\d+)?%$/);
  });

  it('never leaves its bar', () => {
    assert.deepEqual([barLength(-0.2), barLength(1.4)], ['0%', '100%']);
  });
});
