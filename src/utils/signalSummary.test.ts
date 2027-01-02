import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { envelope, summarize } from './signalSummary';

describe('signal summary', () => {
  it('describes exactly the values it was given', () => {
    assert.deepEqual(summarize([3, -4, 3, -4]), { min: -4, max: 3, peakToPeak: 7, rms: Math.sqrt(12.5) });
    assert.deepEqual(summarize([5]), { min: 5, max: 5, peakToPeak: 0, rms: 5 });
  });

  it('has no values without samples', () => {
    assert.equal(summarize([]), null);
  });

  it('keeps a single peak in a long signal', () => {
    const signal = Array.from({ length: 10_000 }, (_, i) => (i === 7_777 ? 900 : i % 2));
    const e = envelope(signal.length, (i) => signal[i], 100);
    assert.equal(e.length, 100);
    assert.deepEqual(e[77], [0, 900]);
    assert.ok(e.every((c, i) => i === 77 || c?.[1] === 1));
  });

  it('covers every sample when they do not divide evenly, and never invents columns', () => {
    const seen = new Set<number>();
    envelope(103, (i) => (seen.add(i), i), 10);
    assert.equal(seen.size, 103);
    assert.deepEqual(envelope(2, (i) => i, 50), [[0, 0], [1, 1]]);
    assert.deepEqual(envelope(0, () => 1, 50), []);
  });

  it('leaves a gap where values are missing', () => {
    assert.deepEqual(envelope(4, (i) => (i < 2 ? null : i), 2), [null, [2, 3]]);
  });
});
