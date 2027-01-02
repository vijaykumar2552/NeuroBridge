import { bandPower } from '../../dsp/spectrum';
import { WINDOWS, WindowId, windowFacts } from '../../dsp/windows';
import { numberText } from './canvasKit';
import type { AnalysisOptions, AnalysisState } from './useAnalysis';

/** The window as a sum of cosines, written with its own numbers. */
export function windowFormula(id: WindowId): string {
  return `w[n] = ${WINDOWS[id].terms.map((a, j) => (j === 0 ? `${a}` : `${j % 2 ? '−' : '+'} ${a}·cos(${j * 2}πn/N)`)).join(' ')}`;
}
const db = (v: number) => (v > 0 ? `${v < 1 ? '−' : ''}${Math.abs(10 * Math.log10(v)).toFixed(1)} dB` : '–');

/**
 * Every number of this screen with its formula and with the values that went into it just now. The right column is
 * calculated from the same result that is drawn, not written down.
 */
export function Formulas({ slow, options, unit }: { slow: AnalysisState; options: AnalysisOptions; unit: string }) {
  const { size: n, rate, result } = slow;
  const id = options.window;
  const { coherentGain, noiseWidth, worstLoss } = windowFacts(id);
  const df = rate.hz / n;
  const { floor } = result?.search ?? { floor: null };
  const peak = result?.peak ?? null;
  const beta = result ? bandPower(result.spectrum, 13, 30) : null;
  const rows: Array<[string, string, string]> = [
    ['Frequency resolution', 'Δf = fs / N', `${rate.hz} / ${n} = ${df.toFixed(4)} Hz`],
    ['Highest frequency (Nyquist)', 'fs / 2', `${rate.hz} / 2 = ${rate.hz / 2} Hz`],
    ['Trend removed', 'x[n] − (mean + slope·n), least squares', 'for every segment by itself'],
    [`Window, ${WINDOWS[id].name}`, windowFormula(id), `mean ${coherentGain.toFixed(4)}`],
    ['Width of a line for noise', 'N·Σw² / (Σw)²', `${noiseWidth.toFixed(2)} lines = ${(noiseWidth * df).toFixed(3)} Hz`],
    ['Transform', 'X[k] = Σ x[n]·w[n]·e^(−2πi·k·n/N)', `line k at k·${df.toFixed(3)} Hz`],
    ['Power density', 'P[k] = 2·|X[k]|² / (fs·Σw²), averaged', result ? `over ${result.spectrum.segments} ${result.spectrum.segments === 1 ? 'segment' : 'segments, each half over the next'}` : '–'],
    ['Amplitude of a sine', 'A[k] = 2·|X[k]| / Σw', `between two lines up to ${(worstLoss * 100).toFixed(1)} % too low`],
    ['Decibels', 'L = 10·log₁₀(P / 1 unit²/Hz)', `unit: ${unit}`],
    ['Noise floor', 'median of P[k] in the range on show', floor === null ? 'needs nine lines or more' : `${numberText(floor)} ${unit}²/Hz = ${db(floor)}`],
    ['Threshold for a peak', `floor + ${options.thresholdDb} dB, falling to ⅙ on both sides`, floor === null ? '–' : `${numberText(floor * 10 ** (options.thresholdDb / 10))} ${unit}²/Hz = ${db(floor * 10 ** (options.thresholdDb / 10))}`],
    ['Dominant frequency', 'k·Δf of the highest peak, ± Δf/2', peak ? `${peak.line} · ${df.toFixed(4)} = ${peak.frequencyHz.toFixed(2)} ± ${peak.withinHz.toFixed(2)} Hz` : 'no peak'],
    ['Power of a range', 'Σ P[k]·Δf from f₁ to f₂', beta === null ? '–' : `13 to 30 Hz: ${numberText(beta)} ${unit}²`],
    ['Share of a range', 'its power / power of all five ranges', result?.total ? `all five: ${numberText(result.total)} ${unit}²` : '–'],
  ];
  return (
    <div className="@container">
      <table className="nb-formulas nb-table-blocks w-full text-left text-[0.8125rem]" data-testid="fft-formulas">
        <caption className="sr-only">Formulas, with the values of this moment</caption>
        <thead>
          <tr className="nb-muted text-xs">
            <th scope="col" className="py-2 pr-4 font-medium">Quantity</th>
            <th scope="col" className="py-2 pr-4 font-medium">Formula</th>
            <th scope="col" className="py-2 font-medium">Now</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, formula, now]) => (
            <tr key={name} className="border-t align-baseline" style={{ borderColor: 'var(--nb-line)' }}>
              <th scope="row" className="py-2.5 pr-4 font-semibold">{name}</th>
              <td data-label="Formula" className="py-2.5 pr-4 font-mono">{formula}</td>
              <td data-label="Now" className="py-2.5 font-mono tabular-nums">{now}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
