import { useEffect, useRef } from 'react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import type { PipelineSample } from '../engine/types';
import { SOURCE_TEXT } from './ui';
import { useStage } from './useStage';

/** The signal of the last seconds in depth: an overview to look at, from the same samples as the flat chart. */
export function SignalRibbons({ seconds, frozen, showH, showV, showLimits, height, onFail }: { seconds: number; frozen: boolean; showH: boolean; showV: boolean; showLimits: boolean; height: number; onFail: () => void }) {
  const engine = useEngine();
  const { source, running } = useEngineSnapshot();
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ seconds, frozen, showH, showV, showLimits });
  const held = useRef<PipelineSample[] | null>(null);
  useEffect(() => {
    latest.current = { seconds, frozen, showH, showV, showLimits };
    held.current = frozen ? held.current ?? engine.recent(15000) : null;
  });
  const { possible, ready } = useStage(canvas, {
    wanted: true,
    paused: false,
    make: async (common) => {
      const { RibbonScene } = await import('../three/RibbonScene');
      return {
        stage: new RibbonScene({
          ...common,
          read: () => {
            const p = latest.current;
            const t = engine.getSnapshot().calibration.thresholds;
            const windowMs = p.seconds * 1000;
            return {
              samples: held.current ?? engine.recent(windowMs),
              windowMs,
              showH: p.showH,
              showV: p.showV,
              limits: p.showLimits
                ? [t.horizontalRightThresholdUv - t.baselineHorizontalUv, t.horizontalLeftThresholdUv - t.baselineHorizontalUv, t.blinkThresholdUv - t.baselineVerticalUv]
                : null,
            };
          },
        }),
      };
    },
  });
  useEffect(() => {
    if (!possible) onFail();
  }, [possible]);
  return (
    <figure className="nb-scope" data-source={source.kind} style={{ background: '#101b30' }}>
      <canvas ref={canvas} role="img" aria-label={`Eye signal of the last ${seconds} seconds in 3D. Source: ${source.label}.`} data-testid="monitor-3d" data-ready={ready} className="block w-full transition-opacity duration-500" style={{ height: `min(${height}px, max(200px, calc(100dvh - 7rem)))`, opacity: ready ? 1 : 0 }} />
      <figcaption className="nb-muted flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3.5 py-2 text-xs" style={{ borderColor: 'var(--nb-line)', background: 'var(--nb-surface)' }}>
        <span>Left: horizontal. Right: vertical. The newest signal is in front, one line on the floor is one second.</span>
        <span className="ml-auto font-mono tabular-nums max-sm:ml-0">
          {SOURCE_TEXT[source.kind]}
          {source.kind !== 'DISCONNECTED' && !running ? ' · paused' : ''}
        </span>
      </figcaption>
    </figure>
  );
}
