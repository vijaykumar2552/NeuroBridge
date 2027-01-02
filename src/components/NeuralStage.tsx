import { useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { BrainShape, brainNet, brainShape, flatten } from '../three/brain';
import { use3d } from './effects';
import { useStage } from './useStage';

/** Kept while the page is open, so a stopped picture stays stopped on the next visit. */
let stopped = false;

/**
 * The picture behind the welcome panel. The moving one is loaded after the page and never holds
 * it up. A still drawing takes its place when 3D is not possible or not wanted.
 */
export default function NeuralStage() {
  const engine = useEngine();
  const { source, recording } = useEngineSnapshot();
  const [paused, setPaused] = useState(stopped);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { possible, ready } = useStage(canvas, {
    wanted: use3d(),
    // While a recording runs, the computer has something more important to do.
    paused: paused || recording !== null,
    make: async (common) => {
      // The shape is calculated beside the page, so the page stays quick while it opens.
      const [{ BrainScene }, shape] = await Promise.all([import('../three/BrainScene'), shapeFromWorker()]);
      const stage = new BrainScene({
        ...common,
        shape,
        read: () => {
          const samples = engine.recent(2000);
          const t = engine.getSnapshot().calibration.thresholds;
          return {
            h: samples.map((s) => s.h),
            v: samples.map((s) => s.v),
            limitH: Math.max(1, Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv)),
            limitV: Math.max(1, Math.abs(t.blinkThresholdUv - t.baselineVerticalUv)),
          };
        },
      });
      // Watches what was recognised. It does not listen for commands, so it cannot take one away.
      let newest = engine.getSnapshot().log[0]?.id;
      const end = engine.subscribe(() => {
        const entry = engine.getSnapshot().log[0];
        if (!entry || entry.id === newest) return;
        newest = entry.id;
        stage.react(entry.gesture === 'left' ? -1 : entry.gesture === 'right' ? 1 : 0);
      });
      return { stage, end };
    },
  });
  const moving = possible && ready;

  return (
    <>
      <div aria-hidden="true" className="nb-stage" data-testid="stage" data-3d={moving ? 'on' : 'off'}>
        {!possible && <StillBrain />}
        {possible && <canvas ref={canvas} aria-label="Illustration of a brain" style={{ opacity: ready ? 1 : 0 }} />}
      </div>
      <div className="nb-stage-note">
        <p>
          Illustration, not brain activity.
          {moving && source.kind !== 'DISCONNECTED' && <span className="max-md:hidden"> Its light follows the {source.kind === 'SIMULATED' ? 'simulated ' : ''}eye signal.</span>}
        </p>
        {moving && (
          <button
            type="button"
            className="nb-btn nb-btn-quiet nb-btn-icon"
            aria-label={paused ? 'Move the illustration' : 'Stop the illustration'}
            onClick={() => {
              stopped = !paused;
              setPaused(stopped);
            }}
          >
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
        )}
      </div>
    </>
  );
}

let shape: Promise<BrainShape> | null = null;
function shapeFromWorker(): Promise<BrainShape> {
  shape ??= new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../three/shape.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<BrainShape>) => {
      resolve(e.data);
      worker.terminate();
    };
    worker.onerror = () => {
      reject(new Error('The shape could not be calculated.'));
      worker.terminate();
    };
  });
  return shape;
}

/** The same brain as points and lines, drawn once. */
function StillBrain() {
  const { dots, lines, bright } = useMemo(() => {
    const show = (p: [number, number, number]) => {
      const [x, y] = flatten(p);
      return `${(x * 100).toFixed(1)} ${(-y * 100).toFixed(1)}`;
    };
    const shape = brainShape(76);
    let d = '';
    for (let i = 0; i < shape.folds.length; i++) {
      if (shape.folds[i] > 0.12) continue;
      const p: [number, number, number] = [shape.positions[i * 3], shape.positions[i * 3 + 1], shape.positions[i * 3 + 2]];
      if (flatten(p)[2] > -0.1) d += `M${show(p)}h0`;
    }
    const net = brainNet(130);
    const near = (i: number) => flatten(net.nodes[i])[2] > -0.1;
    return {
      dots: d,
      lines: net.links.filter(([a, b]) => near(a) && near(b)).map(([a, b]) => `M${show(net.nodes[a])}L${show(net.nodes[b])}`).join(''),
      bright: net.nodes.filter((_, i) => near(i)).map((n) => `M${show(n)}h0`).join(''),
    };
  }, []);
  return (
    <svg viewBox="-130 -110 260 220" className="nb-stage-still nb-fade">
      <defs>
        <linearGradient id="nb-still" x1="1" y1="0" x2="0" y2="0.4">
          <stop offset="0" stopColor="#2ad4f5" />
          <stop offset="1" stopColor="#9a78ff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#nb-still)" strokeLinecap="round">
        <path d={dots} strokeWidth="1.1" opacity="0.5" />
        <path d={lines} strokeWidth="0.5" opacity="0.7" />
        <path d={bright} strokeWidth="2.6" />
      </g>
    </svg>
  );
}
