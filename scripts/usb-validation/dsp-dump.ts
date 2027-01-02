/**
 * Runs the filters and the spectrum of the app on a calculated signal and writes everything down, so that
 * dsp-check.py can repeat it with SciPy:  npx.cmd tsx scripts/usb-validation/dsp-dump.ts FILE.json
 */
import { writeFileSync } from 'node:fs';
import { BANDS, DisplayFilter, DisplayFilterChain, NOTCH_WIDTH_HZ, design } from '../../src/dsp/displayFilter';
import { EEG_RANGES, FFT_SIZES, amplitudeAt, bandPower, spectrumOf } from '../../src/dsp/spectrum';
import { WINDOW_IDS } from '../../src/dsp/windows';
import { ChannelFilter, STREAM_NOTCH_Q } from '../../src/engine/filters';
import { designLowPassBiquad, designNotchBiquad } from '../../src/utils/eogSignalProcessing';

// Whole counts of a 12-bit converter around its middle, as a board sends them: drift, two tones, hum, noise.
let seed = 7;
const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 40;
const signalAt = (fs: number) => Array.from({ length: fs * 40 }, (_, n) => Math.round(2100 + 200 * Math.sin((2 * Math.PI * 0.3 * n) / fs) + 150 * Math.sin((2 * Math.PI * 7.3 * n) / fs) + 60 * Math.sin((2 * Math.PI * 21 * n) / fs) + 80 * Math.sin((2 * Math.PI * 50 * n) / fs) + noise()));

const cases: unknown[] = [];
for (const fs of [250, 500]) {
  const x = signalAt(fs);
  const filters: DisplayFilter[] = [
    ...([0.1, 0.5, 1] as const).map((highPassHz) => ({ enabled: true, highPassHz, band: 'off', notchHz: 0 }) as DisplayFilter),
    ...([50, 60] as const).map((notchHz) => ({ enabled: true, highPassHz: 0, band: 'off', notchHz }) as DisplayFilter),
    ...(['eog', 'ecg', 'eeg', 'emg'] as const).map((band) => ({ enabled: true, highPassHz: 0, band, notchHz: 0 }) as DisplayFilter),
    { enabled: true, highPassHz: 0.1, band: 'eog', notchHz: 50 },
  ];
  for (const f of filters) {
    const chain = new DisplayFilterChain(design(f, fs).stages);
    cases.push({ what: 'display', fs, highPassHz: f.highPassHz, notchHz: f.notchHz, notchWidthHz: NOTCH_WIDTH_HZ, band: f.band === 'off' ? null : BANDS[f.band], coefficients: design(f, fs).stages.map((s) => s.coefficients), y: x.map((v) => chain.process(v)) });
  }
  const eye = new ChannelFilter(fs, { notchEnabled: true, notchHz: 50, lowPassHz: 20 } as never);
  cases.push({ what: 'recognition', fs, notchHz: 50, notchQ: STREAM_NOTCH_Q, lowPassHz: 20, coefficients: [designNotchBiquad(fs, 50, STREAM_NOTCH_Q), designLowPassBiquad(fs, 20)], y: x.map((v) => eye.process(v)) });
  for (const [size, window] of [...FFT_SIZES.map((n) => [n, 'hann'] as const), ...WINDOW_IDS.filter((id) => id !== 'hann').flatMap((id) => [[512, id] as const, [2048, id] as const])]) {
    const s = spectrumOf(x, fs, size, 4, window);
    if (s) cases.push({ what: 'spectrum', fs, size, window: { rectangular: 'boxcar' }[window as string] ?? window, segments: s.segments, density: [...s.density], amplitude: [...s.density].map((_, k) => amplitudeAt(s, k)), bands: EEG_RANGES.map((r) => ({ low: r.low, high: r.high, power: bandPower(s, r.low, r.high) })) });
  }
}
writeFileSync(process.argv[2], JSON.stringify({ x: { 250: ((seed = 7), signalAt(250)), 500: signalAt(500) }, cases }));
