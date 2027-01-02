import { useDeferredValue, useMemo } from 'react';
import { LabDataset, ProcessingParams, SignalProcessingResult, processEogDataset } from '../utils/eogSignalProcessing';

export interface PipelineStage {
  name: string;
  /** What happened there, or null when the step is off. */
  state: string | null;
}

/** Highest and lowest value of each column, so that short peaks stay visible. */
function outline(values: number[], limit: number, columns = 90): string {
  const per = values.length / columns;
  let d = '';
  for (let i = 0; i < columns; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = Math.floor(i * per); k < Math.max(Math.floor(i * per) + 1, Math.floor((i + 1) * per)); k++) {
      if (values[k] < lo) lo = values[k];
      if (values[k] > hi) hi = values[k];
    }
    const y = (v: number) => (20 - Math.max(-1, Math.min(1, v / limit)) * 18).toFixed(1);
    d += `${i ? 'L' : 'M'}${i} ${y(lo)}L${i} ${y(hi)}`;
  }
  return d;
}
const peak = (...lists: number[][]) => lists.reduce((m, l) => l.reduce((n, v) => Math.max(n, Math.abs(v)), m), 1);

/**
 * The real path of the data through `processEogDataset`, in its order. Each picture is the output
 * of that step: the same function runs again with the later steps switched off.
 */
export function PipelineFlow({ dataset, params, result, stages }: { dataset: LabDataset; params: ProcessingParams; result: SignalProcessingResult; stages: PipelineStage[] }) {
  const late = useDeferredValue(params);
  const steps = useMemo(() => {
    const until = (off: Partial<ProcessingParams>) => processEogDataset(dataset, { ...late, ...off });
    const base = until({ highPassEnabled: false, notchEnabled: false, lowPassEnabled: false });
    const high = late.highPassEnabled ? until({ notchEnabled: false, lowPassEnabled: false }) : base;
    const notch = late.notchEnabled ? until({ lowPassEnabled: false }) : high;
    return [base, high, notch];
  }, [dataset, late]);

  const pictures = useMemo(() => {
    const all = [{ h: result.rawH, v: result.rawV }, ...steps.map((r) => ({ h: r.processedH, v: r.processedV })), { h: result.processedH, v: result.processedV }];
    // One scale for all pictures in µV, so what a step takes away can be seen.
    const limit = peak(...all.flatMap((p) => [p.h, p.v]));
    const slope = peak(result.derivativeH, result.derivativeV);
    return [
      ...all.map((p) => ({ h: outline(p.h, limit), v: outline(p.v, limit), most: `±${peak(p.h, p.v).toFixed(0)} µV` })),
      { h: outline(result.derivativeH, slope), v: outline(result.derivativeV, slope), most: `±${slope.toFixed(0)} µV/s` },
    ];
  }, [result, steps]);
  const length = result.timeMs[result.timeMs.length - 1] || 1;

  return (
    <ol className="nb-flow">
      {stages.map(({ name, state }, i) => {
        const picture = pictures[i];
        const tone = state === 'Skipped' ? 'var(--nb-warn)' : state ? 'var(--nb-accent-ink)' : 'var(--nb-muted)';
        return (
          <li key={name} data-stage={name} data-off={state === null || state === 'Skipped' ? '' : undefined}>
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-[0.8125rem] font-semibold">
                <span aria-hidden="true" className="mr-1.5 font-mono text-xs" style={{ color: tone }}>
                  {i + 1}
                </span>
                {name}
              </span>
            </span>
            <svg viewBox="0 0 89 40" preserveAspectRatio="none" aria-hidden="true" className="nb-flow-picture">
              <line x1="0" x2="89" y1="20" y2="20" stroke="var(--nb-line-strong)" strokeWidth="1" opacity="0.4" vectorEffect="non-scaling-stroke" />
              {picture ? (
                <g key={picture.h + picture.v} fill="none" strokeWidth="1.4" className="nb-fade">
                  <path d={picture.v} stroke="var(--nb-channel-v)" vectorEffect="non-scaling-stroke" />
                  <path d={picture.h} stroke="var(--nb-channel-h)" vectorEffect="non-scaling-stroke" />
                </g>
              ) : (
                result.detectedEvents.map((e, k) => <line key={k} className="nb-fade" x1={(e.peakTimeMs / length) * 89} x2={(e.peakTimeMs / length) * 89} y1="6" y2="34" stroke="var(--nb-ok)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />)
              )}
            </svg>
            <span className="nb-muted block text-xs tabular-nums">{state ?? 'Off, passed through'}</span>
            <span className="nb-muted block min-h-4 font-mono text-xs tabular-nums">{picture?.most}</span>
          </li>
        );
      })}
    </ol>
  );
}
