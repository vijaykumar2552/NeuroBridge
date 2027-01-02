import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkChannel, numbersOf } from './channelCheck';
import { BANDS, DisplayFilter, DisplayFilterChain, EOG_FILTER, FilteredHistory, delayMs, design, gainAt, settlingSeconds } from './displayFilter';
import { Fft } from './fft';
import { RateMeter, SignalHistory, rateForAnalysis } from './signalHistory';
import { Overview } from './overview';
import { EEG_RANGES, amplitudeAt, bandPower, peakOf, peaksOf, rangePowers, segmentsBack, spectrumOf, strongestBelowHz, usualFftSize, welch } from './spectrum';
import { SpectrumHistory } from './spectrumHistory';
import { WINDOW_IDS, WINDOWS, lobeOf, windowFacts, windowValues } from './windows';

const near = (a: number, b: number, tolerance: number, what = '') => assert.ok(Math.abs(a - b) <= tolerance, `${what} ${a} is not ${b} ± ${tolerance}`);
const sine = (n: number, fs: number, f: number, a = 1, phase = 0.3) => Float64Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / fs + phase));
const add = (...parts: Float64Array[]) => parts[0].map((_, i) => parts.reduce((s, p) => s + p[i], 0));
/** Repeatable normal noise. */
function noise(n: number, sigma: number, seed = 7) {
  let s = seed;
  const u = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  return Float64Array.from({ length: n }, () => sigma * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()));
}
const OFF: DisplayFilter = { enabled: true, highPassHz: 0, band: 'off', notchHz: 0 };

describe('FFT', () => {
  it('agrees with the definition of the transform, calculated directly', () => {
    for (const n of [2, 8, 64, 256]) {
      const re = noise(n, 3, 11);
      const im = noise(n, 2, 13);
      const wanted = Array.from({ length: n }, (_, k) => {
        let a = 0;
        let b = 0;
        for (let i = 0; i < n; i++) {
          const w = (-2 * Math.PI * k * i) / n;
          a += re[i] * Math.cos(w) - im[i] * Math.sin(w);
          b += re[i] * Math.sin(w) + im[i] * Math.cos(w);
        }
        return [a, b];
      });
      new Fft(n).transform(re, im);
      wanted.forEach(([a, b], k) => {
        near(re[k], a, 1e-9, `N ${n}, line ${k}:`);
        near(im[k], b, 1e-9);
      });
    }
  });
  it('keeps the energy (Parseval)', () => {
    const re = noise(1024, 5);
    const before = re.reduce((s, x) => s + x * x, 0);
    const im = new Float64Array(1024);
    new Fft(1024).transform(re, im);
    near(re.reduce((s, x, i) => s + x * x + im[i] * im[i], 0) / 1024, before, before * 1e-12);
  });
  it('refuses sizes that are no power of two', () => {
    for (const n of [0, 1, 3, 1000, 2.5, NaN]) assert.throws(() => new Fft(n), RangeError);
  });
});

describe('spectrum', () => {
  it('puts a sine on its frequency with its amplitude, at any sample rate', () => {
    for (const fs of [125, 250, 500, 1000]) {
      const k = 41;
      const f = (k * fs) / 1024;
      const s = spectrumOf(sine(1024, fs, f, 120), fs, 1024)!;
      assert.equal(s.resolutionHz, fs / 1024);
      assert.equal(s.density.length, 513);
      near((s.density.length - 1) * s.resolutionHz, fs / 2, 1e-9, 'the last line is the Nyquist frequency');
      near(peakOf(s, 0, fs / 2)!.frequencyHz, f, 1e-9);
      near(amplitudeAt(s, k), 120, 0.1);
      // Mean square of a sine is a²/2, whatever the sample rate.
      near(bandPower(s, f - 4 * s.resolutionHz, f + 4 * s.resolutionHz)!, 7200, 10);
    }
  });
  it('finds a sine between two lines within half a line', () => {
    const s = spectrumOf(sine(1024, 500, 10.13, 50), 500, 1024)!;
    const p = peakOf(s, 0, 60)!;
    near(p.frequencyHz, 10.13, p.withinHz);
    assert.equal(p.withinHz, 500 / 1024 / 2);
    // The height read from one line may be low, the power may not.
    assert.ok(p.amplitude <= 50 && p.amplitude > 50 * 0.84);
    near(bandPower(s, 7, 13)!, 1250, 5);
  });
  it('tells several sines apart and keeps their proportion', () => {
    const s = spectrumOf(add(sine(4096, 500, 6, 40), sine(4096, 500, 10, 20), sine(4096, 500, 20, 10)), 500, 4096)!;
    near(bandPower(s, 5, 7)!, 800, 4);
    near(bandPower(s, 9, 11)!, 200, 2);
    near(bandPower(s, 19, 21)!, 50, 1);
  });
  it('is not disturbed by a large resting level or a straight drift', () => {
    const clean = sine(1024, 500, 12, 30);
    const s = spectrumOf(clean.map((v, i) => v + 2048 + i * 0.4), 500, 1024)!;
    const wanted = spectrumOf(clean, 500, 1024)!;
    s.density.forEach((d, k) => near(d, wanted.density[k], 1e-6, `line ${k}:`));
    near(bandPower(s, 10, 14)!, 450, 2);
    assert.ok(bandPower(s, 0.5, 4)! < 0.5);
  });
  it('gives nothing but zeros for a constant signal, and no peak', () => {
    const s = spectrumOf(new Float64Array(1024).fill(2048), 500, 1024)!;
    assert.ok(s.density.every((d) => d < 1e-15));
    assert.equal(peakOf(s, 0, 60), null);
  });
  it('spreads white noise evenly: density σ²·2/fs', () => {
    const s = spectrumOf(noise(20_000, 4), 500, 1024, 30)!;
    assert.equal(s.segments, 30);
    near(bandPower(s, 20, 220)! / 200, (16 * 2) / 500, 0.004);
    assert.equal(peakOf(s, 5, 240), null, 'noise has no frequency of its own');
  });
  it('leaks far less through the Hann window than a plain cut would', () => {
    const s = spectrumOf(sine(1024, 500, 20.25, 100), 500, 1024)!;
    // Eleven and a half lines away: −74 dB in theory. A plain cut leaves −31 dB there.
    const top = Math.max(...s.density);
    assert.ok(10 * Math.log10(s.density[Math.round(20.25 / s.resolutionHz) + 12] / top) < -70);
  });
  it('names no frequency on the slope of a slow signal, but finds a tone that stands on it', () => {
    let named = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let level = 0;
      const drift = noise(3000, 4, seed * 97 + 5).map((v) => (level = level * 0.998 + v));
      const s = spectrumOf(drift, 500, 1024, 4)!;
      if (peakOf(s, 0, 60)) named++;
      const p = peakOf(spectrumOf(add(drift, sine(3000, 500, 20, 30)), 500, 1024, 4)!, 0, 60);
      near(p!.frequencyHz, 20, 500 / 1024 / 2 + 1e-9, `seed ${seed}:`);
    }
    assert.ok(named <= 4, `${named} of 200 slopes were taken for a frequency`);
  });
  it('does not take the rounding of the converter for a peak beside a slow signal, and says where the strength lies', () => {
    // Found on 2026-12-30: 1 Hz with 500 counts, rounded to whole counts, was shown as "Highest peak: 13.18 Hz, 0.05 counts".
    for (const hz of [0.5, 1, 1.7]) {
      const s = spectrumOf(sine(3000, 500, hz, 500).map(Math.round), 500, 1024, 4)!;
      assert.equal(peakOf(s, 0, 60), null, `${hz} Hz`);
      near(strongestBelowHz(s, 60)!, 4 * (500 / 1024), 1e-9);
    }
    // A tone of its own is still named, and the slow part is still pointed out.
    const both = spectrumOf(add(sine(3000, 500, 1, 500), sine(3000, 500, 13, 20)), 500, 1024, 4)!;
    near(peakOf(both, 0, 60)!.frequencyHz, 13, 500 / 1024 / 2);
    assert.notEqual(strongestBelowHz(both, 60), null);
    assert.equal(strongestBelowHz(spectrumOf(sine(1024, 500, 10), 500, 1024)!, 60), null);
    assert.equal(strongestBelowHz(spectrumOf(new Float64Array(1024).fill(2048), 500, 1024)!, 60), null);
  });
  it('waits until there are enough samples, and never fills up with zeros', () => {
    assert.equal(spectrumOf(sine(1023, 500, 10), 500, 1024), null);
    assert.notEqual(spectrumOf(sine(1024, 500, 10), 500, 1024), null);
    assert.equal(welch(() => 0, [], 256, 250), null);
  });
  it('refuses an impossible sample rate', () => {
    for (const fs of [0, -500, NaN, Infinity]) assert.throws(() => spectrumOf(sine(256, 500, 10), fs, 256), RangeError);
  });
  it('chooses a size that covers two seconds', () => {
    assert.deepEqual([125, 250, 500, 1000].map(usualFftSize), [256, 512, 1024, 2048]);
  });
  it('steps over holes and unusable samples', () => {
    const hole = 700;
    const bad = 1500;
    const starts = segmentsBack(0, 2000, 256, 20, (n) => n !== bad, (n) => n !== hole);
    assert.ok(starts.length > 5);
    for (const s of starts) {
      assert.ok(!(s < hole && s + 256 > hole), `segment ${s} lies across the hole`);
      assert.ok(!(s <= bad && s + 256 > bad), `segment ${s} contains the bad sample`);
    }
    assert.equal(starts[0], 1744);
    assert.deepEqual(segmentsBack(0, 2000, 256, 20, () => true, (n) => n % 200 !== 0), [], 'holes everywhere: no result');
  });
});

describe('band power', () => {
  const s = spectrumOf(add(noise(8192, 9), sine(8192, 500, 10, 25), sine(8192, 500, 3, 60)), 500, 1024, 15)!;
  it('gives each frequency to one range, and the ranges add up to the whole', () => {
    const parts = EEG_RANGES.map((r) => bandPower(s, r.low, r.high)!);
    near(parts.reduce((a, b) => a + b), bandPower(s, 0.5, 45)!, 1e-9);
    near(bandPower(s, 0, 250)!, s.density.reduce((sum, d, k) => sum + d * s.resolutionHz * (k === 0 || k === 512 ? 0.5 : 1), 0), 1e-9);
  });
  it('counts a line on a limit in part, not twice and not at all', () => {
    const one = { ...s, density: new Float64Array(513) };
    const k = 16; // 7.8125 Hz, its line reaches from 7.568 to 8.057 Hz and so across 8 Hz
    one.density[k] = 1;
    near(bandPower(one, 4, 8)! / one.resolutionHz, (8 - 15.5 * one.resolutionHz) / one.resolutionHz, 1e-9);
    near(bandPower(one, 4, 8)! + bandPower(one, 8, 13)!, one.resolutionHz, 1e-12);
  });
  it('shares add up to one and follow the power', () => {
    const p = rangePowers(s);
    near(p.reduce((a, r) => a + r.share!, 0), 1, 1e-12);
    assert.equal(p.slice().sort((a, b) => b.share! - a.share!)[0].id, 'delta');
    near(p[2].power!, 312.5 + 5 * ((81 * 2) / 500), 6, 'alpha holds the 10 Hz sine');
  });
  it('grows with the square of the signal while the shares stay', () => {
    const x = add(noise(2048, 9), sine(2048, 500, 20, 25));
    const a = rangePowers(spectrumOf(x, 500, 1024, 3)!);
    const b = rangePowers(spectrumOf(x.map((v) => v * 3), 500, 1024, 3)!);
    a.forEach((r, i) => {
      near(b[i].power! / r.power!, 9, 1e-9);
      near(b[i].share!, r.share!, 1e-12);
    });
  });
  it('leaves out ranges the sample rate cannot hold, and then compares nothing', () => {
    const slow = rangePowers(spectrumOf(sine(256, 80, 10), 80, 256)!);
    assert.equal(slow[4].power, null);
    assert.ok(slow[3].power !== null);
    assert.ok(slow.every((r) => r.share === null));
  });
  it('shows no share for a dead signal instead of a number from nowhere', () => {
    const p = rangePowers({ ...s, density: new Float64Array(513) });
    assert.ok(p.every((r) => r.power === 0 && r.share === null));
  });
});

describe('display filters', () => {
  const gain = (f: Partial<DisplayFilter>, hz: number, fs = 500) => gainAt(design({ ...OFF, ...f }, fs).stages, hz, fs);
  it('have −3 dB at every cutoff, at 250 and 500 samples a second', () => {
    for (const fs of [250, 500]) {
      for (const [band, b] of Object.entries(BANDS)) near(gain({ band: band as DisplayFilter['band'] }, b.hz, fs), Math.SQRT1_2, 1e-6, band);
      for (const highPassHz of [0.1, 0.5, 1] as const) near(gain({ highPassHz }, highPassHz, fs), Math.SQRT1_2, 1e-6);
    }
  });
  it('fall by 12 dB for each octave beyond the cutoff', () => {
    near(20 * Math.log10(gain({ band: 'eog' }, 40, 5000) / gain({ band: 'eog' }, 20, 5000)), -12, 0.4);
    near(20 * Math.log10(gain({ highPassHz: 1 }, 0.125) / gain({ highPassHz: 1 }, 0.25)), -12, 0.1);
  });
  it('remove the mains frequency and hardly touch its surroundings', () => {
    for (const notchHz of [50, 60] as const) {
      assert.ok(gain({ notchHz }, notchHz) < 1e-6);
      // Four hertz between the two places with −3 dB.
      const edge = (from: number, to: number) => {
        for (let k = 0; k < 60; k++) gain({ notchHz }, (from + to) / 2) > Math.SQRT1_2 ? (from = (from + to) / 2) : (to = (from + to) / 2);
        return from;
      };
      near(edge(notchHz + 20, notchHz) - edge(notchHz - 20, notchHz), 4, 1e-6);
      near(gain({ notchHz }, 10), 1, 0.01);
    }
  });
  it('say how late they are, as an independent calculation does, and as a bump shows', () => {
    // From scripts/usb-validation/dsp-check-plain.py, which shares no code with the app.
    for (const [hz, ms] of [[0.5, 116.3], [1, 45.7], [2, 29.2], [5, 27.6], [8, 26.9]]) near(delayMs(design(EOG_FILTER, 500).stages, hz, 500), ms, 0.06, `${hz} Hz`);
    near(delayMs(design(EOG_FILTER, 250).stages, 2, 250), 29.2, 0.06);
    assert.equal(delayMs([], 2, 500), 0);
    const chain = new DisplayFilterChain(design(EOG_FILTER, 500).stages);
    const y = Array.from({ length: 2000 }, (_, n) => chain.process(Math.exp(-(((n / 500 - 1) / 0.08) ** 2))));
    const top = y.indexOf(Math.max(...y));
    near((top - 500) * 2, 22, 2.1);
    near(y[top], 0.93, 0.005);
  });
  it('do in time what their curve promises', () => {
    const chain = new DisplayFilterChain(design(EOG_FILTER, 500).stages);
    for (const f of [3, 10, 25, 50]) {
      chain.reset();
      const y = sine(10_000, 500, f, 100, 0).map((v) => chain.process(v));
      near(Math.max(...y.subarray(8000)), 100 * gainAt(design(EOG_FILTER, 500).stages, f, 500), 1.5, `${f} Hz:`);
    }
  });
  it('do not depend on how samples arrive in bundles', () => {
    const x = add(noise(3000, 20), sine(3000, 500, 2, 300)).map((v) => v + 2048);
    const run = (sizes: number[]) => {
      const h = new SignalHistory(500);
      const f = new FilteredHistory(h, [EOG_FILTER], 500);
      for (let i = 0, b = 0; i < x.length; b++) {
        for (let k = 0; k < sizes[b % sizes.length] && i < x.length; k++, i++) h.push(i * 2, [x[i]]);
        f.follow();
      }
      return Array.from(x, (_, n) => f.valueAt(0, n));
    };
    assert.deepEqual(run([1]), run([3000]));
    assert.deepEqual(run([7, 1, 64, 13]), run([3000]));
  });
  it('start without a jump on a signal far from zero', () => {
    const chain = new DisplayFilterChain(design(EOG_FILTER, 500).stages);
    for (let i = 0; i < 2000; i++) near(chain.process(2048), 0, 1e-6);
    const low = new DisplayFilterChain(design({ ...OFF, band: 'eog', notchHz: 50 }, 500).stages);
    for (let i = 0; i < 2000; i++) near(low.process(2048), 2048, 1e-6);
  });
  it('stay stable for ten minutes at the lowest cutoff', () => {
    const chain = new DisplayFilterChain(design({ ...EOG_FILTER, highPassHz: 0.1 }, 1000).stages);
    const x = noise(10_000, 1000);
    let last = 0;
    for (let i = 0; i < 600_000; i++) last = chain.process(x[i % 10_000] + 2048);
    assert.ok(Number.isFinite(last) && Math.abs(last) < 2000);
    for (let i = 0; i < 60_000; i++) last = chain.process(2048);
    near(last, 0, 1e-3);
  });
  it('leave out what the sample rate cannot carry, and say so', () => {
    const { stages, leftOut } = design({ enabled: true, highPassHz: 1, band: 'emg', notchHz: 60 }, 120);
    assert.deepEqual(stages.map((s) => s.name), ['High-pass 1 Hz']);
    assert.deepEqual(leftOut, ['Notch 60 Hz', 'High-pass 70 Hz (EMG)']);
    for (const fs of [0, NaN, -1]) assert.throws(() => design(EOG_FILTER, fs), RangeError);
  });
  it('pass everything when switched off', () => {
    const chain = new DisplayFilterChain(design({ ...EOG_FILTER, enabled: false }, 500).stages);
    assert.deepEqual([1, 5, -3].map((v) => chain.process(v)), [1, 5, -3]);
  });
  it('name the time until the start-up has faded', () => {
    near(settlingSeconds(EOG_FILTER), 10.4, 0.1);
    assert.equal(settlingSeconds({ ...EOG_FILTER, highPassHz: 0 }), 0);
    // The promise holds: a step has gone to about one percent.
    const chain = new DisplayFilterChain(design({ ...OFF, highPassHz: 1 }, 500).stages);
    chain.process(0);
    let y = 0;
    for (let i = 0; i < settlingSeconds({ ...OFF, highPassHz: 1 }) * 500; i++) y = chain.process(100);
    assert.ok(Math.abs(y) < 2);
  });
  it('never change the samples they read', () => {
    const h = new SignalHistory(500);
    for (let i = 0; i < 500; i++) h.push(i * 2, [2048 + i, 5]);
    const f = new FilteredHistory(h, [EOG_FILTER, { ...EOG_FILTER, band: 'emg' }], 500);
    f.follow();
    for (let i = 0; i < 500; i++) assert.deepEqual([h.valueAt(0, i), h.valueAt(1, i)], [2048 + i, 5]);
  });
  it('start again after a pause and after an unusable sample, but not after one missing sample', () => {
    const h = new SignalHistory(500);
    const f = new FilteredHistory(h, [{ ...OFF, highPassHz: 1 }], 500);
    for (let i = 0; i < 100; i++) h.push(i * 2, [100]);
    h.push(202, [100]);
    f.follow();
    assert.equal(f.startedAt, 0);
    h.push(400, [3000]);
    f.follow();
    assert.equal(f.startedAt, 101);
    near(f.valueAt(0, 101), 0, 1e-9, 'no artificial jump after the pause:');
    h.push(402, [NaN]);
    h.push(404, [1500]);
    f.follow();
    assert.ok(Number.isNaN(f.valueAt(0, 102)));
    near(f.valueAt(0, 103), 0, 1e-9);
  });
});

describe('signal history', () => {
  it('holds every input with its own samples, whatever their number', () => {
    for (const inputs of [1, 2, 3, 6, 8]) {
      const h = new SignalHistory(500);
      for (let i = 0; i < 50; i++) h.push(i * 2, Array.from({ length: inputs }, (_, c) => c * 1000 + i));
      assert.equal(h.channelCount, inputs);
      for (let c = 0; c < inputs; c++) assert.equal(h.valueAt(c, 49), c * 1000 + 49);
    }
  });
  it('stays bounded and keeps numbers and times of the newest samples', () => {
    const h = new SignalHistory(500, 2);
    for (let i = 0; i < 5000; i++) h.push(i * 2, [i]);
    assert.deepEqual([h.length, h.first, h.end], [1000, 4000, 5000]);
    for (const n of [4000, 4567, 4999]) assert.deepEqual([h.timeAt(n), h.valueAt(0, n)], [n * 2, n]);
    assert.deepEqual([h.at(-5), h.at(9000), h.at(9001), h.at(1e9)], [4000, 4500, 4501, 5000]);
  });
  it('counts missing, repeated and unusable samples and adds none', () => {
    const h = new SignalHistory(500);
    h.push(0, [1, 1]);
    h.push(2, [1, 1]);
    h.push(10, [1, 1]);
    h.push(10, [1, 1]);
    h.push(4, [1, 1]);
    h.push(NaN, [1, 1]);
    h.push(12, [Infinity, 1]);
    h.push(200, [1, 1]);
    assert.deepEqual([h.length, h.missing, h.rejected, h.invalid], [5, 3 + 93, 3, 1]);
    assert.deepEqual([h.missingBefore(1), h.missingBefore(2), h.isPauseBefore(2), h.isPauseBefore(4)], [0, 3, false, true]);
    assert.ok(Number.isNaN(h.valueAt(0, 3)));
    assert.equal(h.valueAt(1, 3), 1);
  });
  it('begins again when the number of inputs changes', () => {
    const h = new SignalHistory(500);
    h.push(0, [1, 2, 3]);
    h.push(2, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual([h.channelCount, h.length], [6, 1]);
  });
  it('gives a copy that no longer changes, filtered values included', () => {
    const h = new SignalHistory(500, 1);
    const f = new FilteredHistory(h, [EOG_FILTER], 500);
    for (let i = 0; i < 700; i++) h.push(i * 2, [i % 90]);
    f.follow();
    const copy = h.clone();
    const g = f.cloneOn(copy);
    const before = [copy.end, copy.valueAt(0, 650), g.valueAt(0, 650)];
    for (let i = 700; i < 2000; i++) h.push(i * 2, [0]);
    f.follow();
    g.follow();
    assert.deepEqual([copy.end, copy.valueAt(0, 650), g.valueAt(0, 650)], before);
  });
  it('refuses an impossible sample rate', () => {
    for (const fs of [0, NaN, -1, Infinity]) assert.throws(() => new SignalHistory(fs), RangeError);
  });
});

describe('measured sample rate', () => {
  const run = (hz: number, seconds: number, jitterMs = 15) => {
    const m = new RateMeter(500);
    // Late by a changing amount, but in order, as a clock gives it.
    const late = noise(10_000, jitterMs).map(Math.abs);
    let at = 0;
    for (let i = 0; i * 50 < seconds * 1000; i++) m.add((at = Math.max(at, i * 50 + late[i])), ((i * 50 * hz) / 1000) * 2);
    return m.read();
  };
  it('is found within its own uncertainty although packets arrive unevenly', () => {
    for (const hz of [480, 500, 512]) {
      const r = run(hz, 20)!;
      near(r.hz, hz, Math.max(1, 1.5 * r.errorHz));
      assert.ok(r.errorHz < 2);
    }
    assert.equal(run(500, 3), null, 'too short to say anything');
  });
  it('replaces the nominal rate only when it clearly contradicts it', () => {
    assert.deepEqual(rateForAnalysis(500, run(480, 25)), { hz: 480, from: 'measured' });
    assert.deepEqual(rateForAnalysis(500, run(502, 25)), { hz: 500, from: 'nominal' });
    assert.deepEqual(rateForAnalysis(500, run(480, 7)), { hz: 500, from: 'nominal' });
    assert.deepEqual(rateForAnalysis(500, null), { hz: 500, from: 'nominal' });
  });
  it('starts again after silence', () => {
    const m = new RateMeter(500);
    for (let i = 0; i < 200; i++) m.add(i * 50, i * 50);
    assert.notEqual(m.read(), null);
    m.add(30_000, 10_050);
    assert.equal(m.read(), null);
  });
});

describe('check of one input', () => {
  const check = (x: Float64Array) => checkChannel(x, 500, 50, { min: 0, max: 4095 });
  const ids = (x: Float64Array) => check(x)!.findings.map((f) => f.id);
  it('gives the right numbers', () => {
    assert.deepEqual(numbersOf([2, 4, 4, 4, 5, 5, 7, 9]), { samples: 8, min: 2, max: 9, mean: 5, rms: Math.sqrt(29), deviation: 2, peakToPeak: 7 });
    assert.equal(numbersOf([]), null);
    assert.equal(numbersOf([NaN]), null);
    assert.equal(numbersOf([NaN, 3])!.samples, 1);
  });
  it('finds a flat, a clipped, a humming, a noisy and a jumping input', () => {
    const rest = noise(1000, 3).map((v) => 2048 + v);
    assert.deepEqual(ids(new Float64Array(1000).fill(2048)), ['flat']);
    assert.ok(ids(sine(1000, 500, 1, 4000).map((v) => Math.min(4095, Math.max(0, 2048 + v)))).includes('clipped'));
    assert.deepEqual(ids(add(sine(1000, 500, 50, 300), rest)), ['mains']);
    assert.deepEqual(ids(rest), ['noise']);
    assert.deepEqual(ids(add(rest, Float64Array.from({ length: 1000 }, (_, i) => (i > 500 ? 900 : 0)))), ['jump']);
    assert.deepEqual(ids(add(sine(1000, 500, 1, 300), rest)), []);
  });
  it('measures hum and noise', () => {
    const c = check(add(sine(1000, 500, 50, 40), sine(1000, 500, 1, 300)).map((v) => v + 2048))!;
    near(c.mains, 40, 0.5);
    near(check(noise(1000, 6).map((v) => v + 2048))!.noise, 6, 0.5);
  });
  it('says nothing about less than half a second', () => {
    assert.equal(check(noise(200, 3)), null);
  });
});

describe('windows', () => {
  it('have the gain, the width and the error between two lines that their formula promises', () => {
    // Known values, for example from Harris (1978) and Heinzel et al. (2002).
    const known = { rectangular: [1, 1, 0.3634], hann: [0.5, 1.5, 0.1512], hamming: [0.54, 1.3628, 0.1817], blackman: [0.42, 1.7268, 0.1186], flattop: [0.21558, 3.7702, 0.0012] };
    for (const id of WINDOW_IDS) {
      const { coherentGain, noiseWidth, worstLoss } = windowFacts(id);
      near(coherentGain, known[id][0], 1e-4, id);
      near(noiseWidth, known[id][1], 2e-3, id);
      near(worstLoss, known[id][2], 1e-3, id);
      // The same from the values themselves.
      const w = windowValues(id, 1024);
      const sum = w.reduce((s, x) => s + x, 0);
      near(sum / 1024, coherentGain, 1e-12, id);
      near((1024 * w.reduce((s, x) => s + x * x, 0)) / sum ** 2, noiseWidth, 1e-9, id);
      const im = new Float64Array(1024);
      new Fft(1024).transform(w, im);
      near(Math.hypot(w[lobeOf(id)], im[lobeOf(id)]), 0, 1e-9, `${id}: first zero`);
    }
  });
  it('all give the same amplitude on a line and the same power in a band', () => {
    const fs = 500;
    const n = 4096;
    for (const id of WINDOW_IDS) {
      const s = spectrumOf(sine(n, fs, (100 * fs) / n, 40), fs, n, 1, id)!;
      near(amplitudeAt(s, 100), 40, 0.2, WINDOWS[id].name);
      near(bandPower(s, 8, 16)!, 800, 8, WINDOWS[id].name);
      assert.equal(s.window, id);
    }
  });
  it('lose between two lines what they say they lose', () => {
    for (const id of WINDOW_IDS) {
      const s = spectrumOf(sine(4096, 500, (100.5 * 500) / 4096, 40), 500, 4096, 1, id)!;
      near(amplitudeAt(s, 100) / 40, 1 - windowFacts(id).worstLoss, 0.004, id);
    }
  });
});

describe('peaks', () => {
  const fs = 500;
  const three = add(sine(4096, fs, 6, 20), sine(4096, fs, 17, 40), sine(4096, fs, 31, 10), noise(4096, 4));
  it('are listed by strength, with their height above the noise floor', () => {
    const s = spectrumOf(three, fs, 1024, 4)!;
    const { peaks, floor } = peaksOf(s, 0, 60);
    assert.deepEqual(peaks.map((p) => Math.round(p.frequencyHz)), [17, 6, 31]);
    for (const p of peaks) near(p.aboveDb, 10 * Math.log10(s.density[p.line] / floor!), 1e-9);
    // White noise of deviation σ has a density of 2σ²/fs on every line.
    near(10 * Math.log10(floor! / ((2 * 16) / fs)), 0, 1.5, 'noise floor in dB');
    assert.deepEqual(peakOf(s, 0, 60), peaks[0]);
  });
  it('follow the threshold and the range', () => {
    const s = spectrumOf(three, fs, 1024, 4)!;
    const weakest = peaksOf(s, 0, 60).peaks[2].aboveDb;
    assert.equal(peaksOf(s, 0, 60, weakest + 0.5).peaks.length, 2);
    assert.deepEqual(peaksOf(s, 10, 25).peaks.map((p) => Math.round(p.frequencyHz)), [17]);
    assert.deepEqual(peaksOf(s, 20, 22), { floor: null, peaks: [] }, 'five lines say nothing about noise');
  });
  it('are found with every window, and noise has none', () => {
    for (const id of WINDOW_IDS) {
      assert.deepEqual(peaksOf(spectrumOf(three, fs, 1024, 4, id)!, 3, 60).peaks.slice(0, 2).map((p) => Math.round(p.frequencyHz)), [17, 6], id);
      assert.deepEqual(peaksOf(spectrumOf(noise(4096, 4, 5), fs, 1024, 7, id)!, 5, 240).peaks, [], id);
    }
  });
  it('are not confused with a drift, whatever the window', () => {
    for (const id of WINDOW_IDS) {
      const s = spectrumOf(sine(4096, fs, 0.21, 300), fs, 1024, 4, id)!;
      assert.equal(peakOf(s, 0, 60), null, id);
      assert.notEqual(strongestBelowHz(s, 60), null, id);
    }
  });
  it('tell when the strongest part lies below the chosen range', () => {
    const s = spectrumOf(three, fs, 1024, 4)!;
    assert.equal(strongestBelowHz(s, 60, 10), null);
    near(strongestBelowHz(s, 60, 20)!, 20, fs / 1024);
  });
});

describe('spectrum over time', () => {
  const history = (values: Float64Array, skipAt = -1) => {
    const h = new SignalHistory(500);
    values.forEach((v, i) => h.push((i + (skipAt >= 0 && i >= skipAt ? 5 : 0)) * 2, [v]));
    return h;
  };
  it('has a column every quarter of a second, each the spectrum of its own samples', () => {
    const x = add(sine(5000, 500, 10, 30), noise(5000, 2));
    const h = history(x);
    const over = new SpectrumHistory(h, (n) => h.valueAt(0, n), 512, 500);
    assert.equal(over.update(0, h.end, 1000), true);
    const { first, last } = over.stepsBetween(0, h.end);
    assert.deepEqual([first, last], [Math.ceil(512 / 125), 40]);
    for (const step of [first, 20, last]) {
      const wanted = spectrumOf(x.slice(step * 125 - 512, step * 125), 500, 512)!.density;
      assert.deepEqual([...over.column(step)!], [...wanted]);
    }
    assert.equal(over.column(first - 1), undefined);
  });
  it('is calculated in portions and never twice', () => {
    const h = history(noise(5000, 2));
    const over = new SpectrumHistory(h, (n) => h.valueAt(0, n), 512, 500);
    assert.equal(over.update(0, h.end, 10), false);
    assert.equal(over.calculated, 10);
    assert.ok(over.column(40), 'the newest first');
    while (!over.update(0, h.end, 10));
    const all = over.calculated;
    over.update(0, h.end, 1000);
    assert.equal(over.calculated, all);
  });
  it('leaves a gap where samples are missing', () => {
    const h = history(noise(5000, 2), 2500);
    const over = new SpectrumHistory(h, (n) => h.valueAt(0, n), 512, 500);
    over.update(0, h.end, 1000);
    // Sample 2500 follows a hole. Segments that hold it together with an earlier one cannot exist.
    for (let step = 5; step <= 40; step++) assert.equal(over.column(step) === null, step * 125 > 2500 && step * 125 - 512 < 2500, `step ${step}`);
  });
  it('forgets what is no longer held', () => {
    const h = history(noise(1000, 2));
    const over = new SpectrumHistory(h, (n) => h.valueAt(0, n), 256, 500);
    over.update(0, h.end, 1000);
    for (let i = 1000; i < 40_000; i++) h.push(i * 2, [1]);
    over.update(h.first, h.end, 1000);
    assert.equal(over.column(5), undefined);
    assert.ok(over.column(320));
  });
});

describe('overview of the history', () => {
  it('keeps the highest and lowest value of every tenth of a second', () => {
    const h = new SignalHistory(500, 2);
    const over = new Overview(h);
    for (let i = 0; i < 730; i++) h.push(i * 2, [i === 333 ? 900 : i % 7, -i]);
    const bins = over.read();
    assert.equal(bins.length, 15);
    assert.deepEqual([bins[6].lo[0], bins[6].hi[0]], [0, 900], 'a single sample is not lost');
    assert.deepEqual([bins[14].lo[1], bins[14].hi[1], bins[14].endMs], [-729, -700, 1458]);
    assert.equal(over.read()[6], bins[6], 'a full bin is calculated once');
    h.push(1480, [5, NaN]);
    const next = over.read();
    assert.equal(next[14].gap, true, 'missing samples are marked');
    assert.deepEqual([next[14].hi[0], next[14].lo[1]], [6, -729], 'a value that is no number is left out');
  });
  it('follows the history when old samples go, and starts anew with other inputs', () => {
    const h = new SignalHistory(500, 2);
    const over = new Overview(h);
    for (let i = 0; i < 1234; i++) h.push(i * 2, [i]);
    const bins = over.read();
    assert.equal(bins[0].lo[0], h.first);
    assert.equal(bins[bins.length - 1].hi[0], 1233);
    h.push(3000, [1, 2]);
    assert.deepEqual(over.read().map((b) => b.lo.length), [2]);
  });
});
