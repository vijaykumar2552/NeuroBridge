import { useLayoutEffect, useRef, useState } from 'react';
import { gainAt, design, settlingSeconds } from '../../dsp/displayFilter';
import { EEG_RANGES, FftSize, Peak, PeakSearch, RangePower, Spectrum, amplitudeAt, bandPower, peaksOf, rangePowers, segmentsBack, strongestBelowHz, usualFftSize, welch } from '../../dsp/spectrum';
import type { WindowId } from '../../dsp/windows';
import { useEngineSnapshot } from '../../engine/react';
import { isCalm } from './canvasKit';
import { useSignalView } from './useSignalView';

export interface AnalysisOptions {
  of: 'filtered' | 'raw';
  /** `auto` covers two seconds of signal. */
  size: FftSize | 'auto';
  averages: 1 | 2 | 4 | 8;
  window: WindowId;
  /** Frequencies on show, from and to. */
  lowHz: number;
  topHz: number;
  /** How far above the noise floor a peak must be, in dB. */
  thresholdDb: number;
}

export interface Analysis {
  spectrum: Spectrum;
  amplitude: Float64Array;
  bands: RangePower[];
  /** Part of the power in each range that the filters let through, 0 to 1. One without filters. */
  passed: number[];
  peak: Peak | null;
  /** All that stand out, and the noise floor they stand out from. */
  search: PeakSearch;
  /** Set when the strongest part of the signal is slower than this, where no peak is named. */
  slowBelowHz: number | null;
  /** Power of all five ranges together. */
  total: number | null;
  /** Seconds of signal used, and its last moment on the clock of the signal. */
  usedSeconds: number;
  endMs: number;
}

export interface AnalysisState {
  size: number;
  rate: { hz: number; from: 'nominal' | 'measured' };
  /** Samples in a row that are there, of the `size` that are needed. */
  have: number;
  status: 'none' | 'silent' | 'collecting' | 'ready' | 'paused';
  settling: boolean;
  result: Analysis | null;
}

export interface TrendPoint {
  timeMs: number;
  share: number;
}

const EVERY_MS = 100;
/** Digits change more slowly than the curve, so that they can be read. */
const DIGITS_MS = 400;
const TREND_MS = 60_000;

/**
 * Calculates the spectrum of the chosen input ten times a second from the newest complete stretches of samples.
 * `fast` is for curves, `slow` for digits; both are results as calculated, nothing in between is made up.
 */
export function useAnalysis({ of, size: wanted, averages, window: shape, lowHz, topHz, thresholdDb }: AnalysisOptions): { fast: AnalysisState | null; slow: AnalysisState | null; trend: TrendPoint[] } {
  const [view, state] = useSignalView();
  const { source, silent } = useEngineSnapshot();
  const [fast, setFast] = useState<AnalysisState | null>(null);
  const [slow, setSlow] = useState<AnalysisState | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const quiet = useRef(silent);
  useLayoutEffect(() => {
    quiet.current = silent;
  });
  const { channel, filters, paused, backMs } = state;

  // Another input or another calculation: values from before must not stand beside new ones, not even for one
  // picture. So all of this happens before the browser draws.
  useLayoutEffect(() => setTrend([]), [of, wanted, averages, shape, channel, filters, source]);

  useLayoutEffect(() => {
    let last = '';
    let digitsAt = -Infinity;
    const run = () => {
      const { history, filtered, rate, endMs, fromMs, source: shown } = view.look();
      const size = wanted === 'auto' ? usualFftSize(rate.hz) : wanted;
      const input = Math.min(channel, history.channelCount - 1);
      const base = { size, rate, settling: false, result: null };
      const publish = (next: AnalysisState) => {
        setFast(next);
        const now = performance.now();
        // One millisecond spare, because timers are not exact.
        if (now - digitsAt >= DIGITS_MS - 1 || next.status !== 'ready') {
          digitsAt = now;
          setSlow(next);
          if (next.result && next.status === 'ready') {
            const share = next.result.bands.find((b) => b.id === 'beta')!.share;
            const { endMs: timeMs } = next.result;
            if (share !== null) setTrend((t) => (t.length && timeMs <= t[t.length - 1].timeMs ? t : [...t.filter((p) => p.timeMs > timeMs - TREND_MS), { timeMs, share }]));
          }
        }
      };
      const key = `${history.end}|${endMs}|${fromMs}|${rate.hz}|${quiet.current}|${size}`;
      if (key === last) return;
      last = key;
      if (input < 0) return publish({ ...base, have: 0, status: shown.kind === 'DISCONNECTED' ? 'none' : 'collecting' });

      const valueAt = of === 'raw' ? (n: number) => history.valueAt(input, n) : (n: number) => filtered.valueAt(input, n);
      const from = Math.max(history.at(fromMs), history.first);
      const to = history.at(endMs + 1e-6);
      const sound = (n: number) => !Number.isNaN(valueAt(n));
      const continues = (n: number) => !history.isBreakBefore(n);
      const starts = segmentsBack(from, to, size, averages, sound, continues);
      const spectrum = welch(valueAt, starts, size, rate.hz, shape);
      if (!spectrum) {
        let n = to;
        while (n > from && sound(n - 1) && (n === to || continues(n))) n--;
        return publish({ ...base, have: Math.min(size, to - n), status: quiet.current ? 'silent' : 'collecting' });
      }
      const filter = view.filterOf(input);
      const { stages } = design(filter, rate.hz);
      const oldest = starts[starts.length - 1];
      const search = peaksOf(spectrum, lowHz, topHz, thresholdDb);
      publish({
        ...base,
        have: size,
        status: paused ? 'paused' : quiet.current ? 'silent' : 'ready',
        settling: of === 'filtered' && history.timeAt(oldest) - history.timeAt(Math.max(filtered.startedAt, history.first)) < settlingSeconds(filter) * 1000 && filtered.startedAt >= history.first,
        result: {
          spectrum,
          amplitude: Float64Array.from(spectrum.density, (_, k) => amplitudeAt(spectrum, k)),
          bands: rangePowers(spectrum),
          passed: EEG_RANGES.map((r) => {
            if (of === 'raw') return 1;
            let sum = 0;
            for (let i = 0; i < 20; i++) sum += gainAt(stages, r.low + ((i + 0.5) / 20) * (r.high - r.low), rate.hz) ** 2 / 20;
            return sum;
          }),
          peak: search.peaks[0] ?? null,
          search,
          slowBelowHz: strongestBelowHz(spectrum, topHz, lowHz),
          total: bandPower(spectrum, 0.5, 45),
          usedSeconds: (starts[0] + size - oldest) / rate.hz,
          endMs: history.timeAt(starts[0] + size - 1),
        },
      });
    };
    run();
    const id = window.setInterval(run, isCalm() ? 500 : EVERY_MS);
    return () => window.clearInterval(id);
  }, [view, of, wanted, averages, shape, lowHz, topHz, thresholdDb, channel, filters, paused, backMs, source]);

  return { fast, slow, trend };
}
