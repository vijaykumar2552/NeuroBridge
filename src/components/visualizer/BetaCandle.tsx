import { FlaskConical } from 'lucide-react';
import { inputColor } from './canvasKit';
import { AnalysisState, TrendPoint } from './useAnalysis';

const SPAN_MS = 60_000;

/**
 * The share of 13 to 30 Hz as a flame. Size and light follow the calculated share and nothing else; the small
 * flicker of the flame is decoration and is left out with reduced motion.
 */
export function BetaCandle({ fast, slow, trend, input, name, large = false }: {
  fast: AnalysisState | null;
  slow: AnalysisState | null;
  trend: TrendPoint[];
  input: number;
  name: string;
  large?: boolean;
}) {
  const band = (s: AnalysisState | null) => s?.result?.bands.find((b) => b.id === 'beta')?.share ?? null;
  const share = band(fast);
  const digits = band(slow);
  const status = !slow ? 'Starting' : { none: 'No source', silent: 'No data from the device', collecting: `Collecting samples: ${slow.have} of ${slow.size}`, paused: 'Picture stopped', ready: 'Calculated from the newest samples' }[slow.status];
  const end = trend[trend.length - 1]?.timeMs ?? 0;
  const top = Math.max(0.1, ...trend.map((p) => p.share));
  const at = (p: TrendPoint) => `${(300 - ((end - p.timeMs) / SPAN_MS) * 300).toFixed(1)} ${(58 - (p.share / top) * 52).toFixed(1)}`;

  return (
    <div className={`nb-candle ${large ? 'nb-candle-large' : ''}`} data-testid="beta-candle" data-share={digits ?? ''}>
      <div className="nb-candle-picture" style={{ '--share': share ?? 0 } as React.CSSProperties}>
        <svg viewBox="0 0 160 260" role="img" aria-label={digits === null ? 'Candle without a flame: no result' : `Candle: ${(digits * 100).toFixed(0)} percent of the power lies between 13 and 30 hertz`}>
          <defs>
            <linearGradient id="nb-wax" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="var(--nb-control-line)" />
              <stop offset="0.45" stopColor="var(--nb-surface)" />
              <stop offset="1" stopColor="var(--nb-control-line)" />
            </linearGradient>
            <linearGradient id="nb-flame" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#ffb340" />
              <stop offset="0.55" stopColor="#ffdd8a" />
              <stop offset="0.85" stopColor="#8fc7ff" />
              <stop offset="1" stopColor="#2b66f6" />
            </linearGradient>
            <radialGradient id="nb-halo">
              <stop offset="0" stopColor="#ffb340" stopOpacity="0.75" />
              <stop offset="1" stopColor="#ffb340" stopOpacity="0" />
            </radialGradient>
          </defs>
          {share !== null && <circle className="nb-candle-halo" cx="80" cy="105" r="78" fill="url(#nb-halo)" />}
          <rect x="52" y="152" width="56" height="100" rx="9" fill="url(#nb-wax)" stroke="var(--nb-line-strong)" strokeWidth="1" />
          <ellipse cx="80" cy="154" rx="28" ry="7" fill="var(--nb-surface)" stroke="var(--nb-line-strong)" strokeWidth="1" />
          <path d="M80 154v-14" stroke="var(--nb-ink)" strokeWidth="3" strokeLinecap="round" />
          {share !== null && (
            <g className="nb-candle-flame">
              <path className="nb-candle-flicker" d="M80 146C58 146 54 124 62 106C68 92 78 82 80 58C84 82 94 92 99 106C106 124 102 146 80 146Z" fill="url(#nb-flame)" />
            </g>
          )}
        </svg>
      </div>
      <div className="min-w-0 space-y-3">
        <p className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--nb-warn-soft)', color: 'var(--nb-warn)' }}>
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
          Experimental frequency indicator
        </p>
        <div>
          <p className="font-mono text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums">{digits === null ? '–' : `${(digits * 100).toFixed(1)} %`}</p>
          <p className="mt-1.5 text-sm font-medium">of the power lies between 13 and 30 Hz</p>
          <p className="nb-muted text-[0.8125rem]">{name}</p>
        </div>
        <p role="status" className="nb-muted text-[0.8125rem]">
          {status}
        </p>
        <figure>
          <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={trend.length > 1 ? `Share during the last minute, between ${(Math.min(...trend.map((p) => p.share)) * 100).toFixed(1)} and ${(Math.max(...trend.map((p) => p.share)) * 100).toFixed(1)} percent` : 'No history yet'} className="nb-well block h-16 w-full">
            {trend.length > 1 && <path d={`M${trend.map(at).join('L')}`} fill="none" stroke={`var(${inputColor(input)})`} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
          </svg>
          <figcaption className="nb-muted mt-1 flex justify-between text-xs tabular-nums">
            <span>1 min ago</span>
            <span>highest {trend.length ? `${(Math.max(...trend.map((p) => p.share)) * 100).toFixed(1)} %` : '–'}</span>
            <span>now</span>
          </figcaption>
        </figure>
        <p className="nb-muted text-[0.8125rem] leading-relaxed">
          NeuroBridge measures eye movements, not brain activity. The flame does not show attention, concentration or relaxation. Fast eye movements, blinks, muscles and noise make it grow.
        </p>
      </div>
    </div>
  );
}
