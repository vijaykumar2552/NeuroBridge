/**
 * Windows for the spectrum. All of them are sums of cosines over exactly one period of N samples:
 *
 *   w[n] = a0 − a1·cos(2πn/N) + a2·cos(4πn/N) − …
 *
 * A window trades two things against each other: how close two frequencies may lie and still be told apart, and how
 * well a small one can be seen or measured beside a large one. No window makes the lines closer than fs/N.
 */
export const WINDOW_IDS = ['hann', 'hamming', 'blackman', 'flattop', 'rectangular'] as const;
export type WindowId = (typeof WINDOW_IDS)[number];

export const WINDOWS: Record<WindowId, { name: string; terms: readonly number[]; good: string }> = {
  hann: { name: 'Hann', terms: [0.5, 0.5], good: 'The usual choice: little leakage and narrow lines.' },
  hamming: { name: 'Hamming', terms: [0.54, 0.46], good: 'Less leakage right beside a line than Hann, more of it far away.' },
  blackman: { name: 'Blackman', terms: [0.42, 0.5, 0.08], good: 'For small frequencies beside large ones. Lines are wider.' },
  flattop: { name: 'Flat top', terms: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368], good: 'For reading an amplitude: correct between two lines too. Lines are very wide.' },
  rectangular: { name: 'Rectangular', terms: [1], good: 'No window. The narrowest lines, but strong frequencies leak into all others.' },
};

export function windowValues(id: WindowId, size: number): Float64Array {
  const { terms } = WINDOWS[id];
  return Float64Array.from({ length: size }, (_, n) => terms.reduce((sum, a, j) => sum + (j % 2 ? -a : a) * Math.cos((2 * Math.PI * j * n) / size), 0));
}

/** From the middle of a line to the first zero beside it, in lines. */
export const lobeOf = (id: WindowId): number => WINDOWS[id].terms.length;

export interface WindowFacts {
  /** Mean of the window. Amplitudes are divided by it. */
  coherentGain: number;
  /** Width of a line for noise, in lines. */
  noiseWidth: number;
  /** How much too low, at worst, the amplitude of a sine between two lines reads. 0 to 1. */
  worstLoss: number;
}

/** From the terms alone, for windows much longer than their number of terms. */
export function windowFacts(id: WindowId): WindowFacts {
  const { terms } = WINDOWS[id];
  const [mean, ...rest] = terms;
  const squares = mean * mean + rest.reduce((sum, a) => sum + (a * a) / 2, 0);
  // Response half a line off its middle. A cosine of the window is two copies of the rectangle, j lines to each side;
  // their phase turns by half a circle per line and so cancels the alternating signs of the terms.
  const rectangle = (lines: number) => Math.sin(Math.PI * lines) / (Math.PI * lines);
  const between = terms.reduce((sum, a, j) => sum + (j === 0 ? a * rectangle(0.5) : (a / 2) * (rectangle(0.5 - j) + rectangle(0.5 + j))), 0);
  return { coherentGain: mean, noiseWidth: squares / (mean * mean), worstLoss: 1 - Math.abs(between) / mean };
}
