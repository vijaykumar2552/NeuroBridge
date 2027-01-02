import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SignalRecording } from '../engine/recording';
import { columnAt, lengthOf, lineThrough, markerWords, missingByTime, overTime, sampleAt } from './recordingLook';

const recording = (times: number[], h: Array<number | null> = [], markers: SignalRecording['markers'] = []): SignalRecording =>
  ({ sampleRateHz: 100, frames: times.map((timeMs, i) => ({ timeMs, rawH: i, rawV: -i, h: h[i] ?? null, v: null })), markers }) as unknown as SignalRecording;

describe('looking into a recording', () => {
  it('keeps a hole in the time at its place', () => {
    const r = recording([500, 510, 520, 590, 600]);
    assert.equal(lengthOf(r), 100);
    const c = overTime(r, 'h', 'raw', 10);
    assert.deepEqual(c[0], { lo: 0, hi: 0, first: 0, last: 0, joined: false });
    assert.deepEqual(c.slice(3, 9), Array(6).fill(null));
    assert.deepEqual(c[9], { lo: 3, hi: 4, first: 3, last: 4, joined: false });
    assert.equal(columnAt(c, 5), null);
    assert.deepEqual(missingByTime(r), { samples: 6, places: 1 });
  });

  it('shows nothing where a file holds no filtered values', () => {
    assert.deepEqual(overTime(recording([0, 10]), 'h', 'filtered', 2), [null, null]);
    assert.equal(lineThrough([null, null], (v) => v), '');
  });

  it('draws one line through samples in order and stops it only where some are missing', () => {
    const y = (v: number) => v;
    // Three samples in six columns: the recording is short, nothing is missing.
    const short = overTime(recording([0, 10, 20]), 'h', 'raw', 6);
    assert.deepEqual(short.map(Boolean), [true, false, false, true, false, true]);
    assert.equal(lineThrough(short, y), 'M0.5 0.0V0.0V0.0V0.0L3.5 1.0V1.0V1.0V1.0L5.5 2.0V2.0V2.0V2.0');
    assert.equal(columnAt(short, 1), short[0]);
    assert.equal(columnAt(short, 2), short[3]);
    // A time that jumps, and a break whose length nobody knows.
    assert.equal(lineThrough(overTime(recording([0, 10, 40]), 'h', 'raw', 4), y).split('M').length, 3);
    assert.equal(lineThrough(overTime(recording([0, 10, 20], [], [{ timeMs: 10, label: 'break: silence, samples may be missing' }]), 'h', 'raw', 6), y).split('M').length, 3);
  });

  it('keeps the extremes of a column and its first and last value', () => {
    const r = recording([0, 10, 20, 30, 40, 50], [5, 9, -3, 2, 1, 1]);
    assert.deepEqual(overTime(r, 'h', 'filtered', 1), [{ lo: -3, hi: 9, first: 5, last: 1, joined: false }]);
  });

  it('finds the sample at a time', () => {
    const r = recording([500, 510, 520, 590, 600]);
    assert.deepEqual([0, 5, 20, 21, 100, 999].map((t) => sampleAt(r, t)), [0, 1, 2, 3, 4, 4]);
    assert.equal(sampleAt(recording([]), 5), 0);
  });

  it('puts markers into words and keeps unknown ones', () => {
    assert.deepEqual(markerWords('command: left'), { kind: 'Used', text: 'Look left' });
    assert.deepEqual(markerWords('held: ?'), { kind: 'Not used', text: 'Unclear movement' });
    assert.deepEqual(markerWords('injected: 2xBLK'), { kind: 'Simulator was asked for it', text: 'Double blink' });
    assert.deepEqual(markerWords('break: silence, samples may be missing'), { kind: 'Break', text: 'Silence, samples may be missing' });
    assert.deepEqual(markerWords('command: wink'), { kind: 'Used', text: 'wink' });
    assert.deepEqual(markerWords('note: coffee: hot'), { kind: 'Note of a person', text: 'coffee: hot' });
    assert.deepEqual(markerWords('x'), { kind: 'Marker', text: 'x' });
  });
});
