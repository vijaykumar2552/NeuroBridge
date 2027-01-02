import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { QualityReport } from '../engine/types';
import type { ExperimentalThresholds } from '../utils/gestureCalibration';
import { GaugeState, qualityGauges } from '../utils/qualityGauge';

const STATE: Record<GaugeState, { text: string; tone: string; icon: typeof CircleCheck }> = {
  fine: { text: 'Within the limit', tone: 'var(--nb-ok)', icon: CircleCheck },
  raised: { text: 'Raised', tone: 'var(--nb-warn)', icon: TriangleAlert },
  high: { text: 'Too high', tone: 'var(--nb-bad)', icon: CircleAlert },
};

/** Every measured value on a scale with the limits it is judged by. The scale ends a quarter above the upper limit. */
export function QualityGauges({ quality, thresholds, unit, narrow = false }: { quality: QualityReport; thresholds: ExperimentalThresholds; unit: string; narrow?: boolean }) {
  const waiting = quality.tier === 'none';
  return (
    <ul className={`grid gap-x-6 gap-y-4 ${narrow ? 'md:max-xl:grid-cols-2' : 'sm:grid-cols-2'}`} data-testid="quality-gauges">
      {qualityGauges(quality, thresholds).map((g) => {
        const end = g.poor * 1.25;
        const at = (v: number) => `${Math.min(100, (v / end) * 100)}%`;
        const text = (v: number) => (g.measure === 'share' ? `${(v * 100).toFixed(1)} %` : `${v.toFixed(1)} ${unit}`);
        const { text: words, tone, icon: Icon } = STATE[g.state];
        return (
          <li key={g.id} data-gauge={g.id} data-state={waiting ? 'waiting' : g.state} style={{ '--tone': waiting ? 'var(--nb-line-strong)' : tone } as CSSProperties}>
            <p className="flex items-baseline justify-between gap-3">
              <span className="nb-muted text-xs font-medium">{g.label}</span>
              <span className="font-mono text-[0.9375rem] font-medium whitespace-nowrap tabular-nums">{waiting ? '–' : text(g.value)}</span>
            </p>
            <div className="nb-gauge" aria-hidden="true">
              <span className="nb-gauge-fill" style={{ transform: `scaleX(${waiting ? 0 : Math.min(1, g.value / end)})` }} />
              <i style={{ left: at(g.fair) }} />
              <i style={{ left: at(g.poor) }} />
            </div>
            <p className="nb-muted mt-1.5 flex items-center justify-between gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                {!waiting && <Icon key={g.state} className="nb-pop h-3.5 w-3.5" style={{ color: tone }} aria-hidden="true" />}
                {waiting ? 'Not measured' : words}
              </span>
              <span className="tabular-nums">limits {g.measure === 'share' ? `${+(g.fair * 100).toFixed(1)} and ${+(g.poor * 100).toFixed(1)} %` : `${g.fair.toFixed(1)} and ${g.poor.toFixed(1)}`}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
