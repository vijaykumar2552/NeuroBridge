import { Check, Minus } from 'lucide-react';
import type { SeenMovement } from '../../engine/insight';
import { useEngine, useEngineSnapshot } from '../../engine/react';
import { EyeIndicator } from '../EyeGlyph';
import { GESTURE_TEXT, asCommand } from '../SignalBar';
import { useSampled } from '../visualizer/Controls';
import { CLASS, TIER, barLength, percent } from './words';

/** What the recognition is doing this moment, and its newest answer. */
export function RecognitionPanel({ last, onOpen }: { last: SeenMovement | null; onOpen: () => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const moving = useSampled(() => engine.moving, 80, engine);
  const { kind } = s.source;
  const state = kind === 'DISCONNECTED' ? 'No signal source' : s.silent ? 'No data arrives' : !s.running ? 'The source is paused' : moving ? 'Watching a movement' : 'Waiting for a movement';
  const active = moving && s.running && !s.silent;
  return (
    <div className="flex flex-col gap-4" data-testid="recognition-panel">
      <p className="flex items-center gap-2.5 text-sm font-semibold" style={{ color: active ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }} data-testid="recognition-state">
        <span aria-hidden="true" className={`nb-watch ${active ? 'is-on' : ''}`} />
        {state}
      </p>
      {last ? (
        <button type="button" key={last.id} onClick={onOpen} className="nb-answer nb-arrive" data-used={last.used ? '' : undefined}>
          <span className="flex items-center gap-4">
            <span style={{ color: last.used ? 'var(--nb-ok)' : 'var(--nb-muted)' }}>
              <EyeIndicator gesture={asCommand(last.gesture)} className="h-16 w-16" />
            </span>
            <span className="min-w-0 text-left">
              <span className="nb-muted block font-mono text-xs">{CLASS[last.gesture]}</span>
              <span className="block text-[1.375rem] leading-tight font-bold tracking-[-0.02em]">{GESTURE_TEXT[last.gesture]}</span>
            </span>
          </span>
          <span className="mt-4 block">
            <span className="flex items-baseline justify-between text-sm">
              <span className="nb-muted">Confidence</span>
              <span className="font-mono text-lg font-medium tabular-nums">{percent(last.confidence)}</span>
            </span>
            <span aria-hidden="true" className="mt-1.5 block h-2 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
              <span className="nb-fill block h-full origin-left rounded-full" style={{ width: barLength(last.confidence), background: last.used ? 'var(--nb-ok)' : 'var(--nb-warn)' }} />
            </span>
          </span>
          <span className="mt-4 flex items-start gap-2 text-left text-sm leading-snug">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full" style={last.used ? { background: 'var(--nb-ok)', color: 'var(--nb-surface)' } : { border: '1.5px solid var(--nb-warn)', color: 'var(--nb-warn)' }}>
              {last.used ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /> : <Minus className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
            </span>
            <span>
              <span className="font-semibold">{last.used ? 'Used.' : 'Not used.'}</span> <span className="nb-muted">{last.reason}</span>
            </span>
          </span>
          <span className="nb-muted mt-3 block text-left text-xs tabular-nums">
            {new Date(last.wallTime).toLocaleTimeString()} · quality {TIER[last.quality.tier].toLowerCase()}
          </span>
        </button>
      ) : (
        <div className="nb-well flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
          <EyeIndicator gesture={null} className="nb-muted h-14 w-14" />
          <p className="text-[0.9375rem] font-semibold">No movement yet</p>
          <p className="nb-muted text-[0.8125rem] leading-relaxed">{kind === 'DISCONNECTED' ? 'Connect a device or choose the simulator under Device.' : 'The next one that stands out from the resting level appears here.'}</p>
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2 text-center">
        {([['Eye control', s.armed ? 'On' : 'Off', s.armed ? 'var(--nb-ok)' : undefined], ['Used', s.commandCount], ['Not used', s.heldCount]] as const).map(([name, value, tone]) => (
          <div key={name} className="nb-well px-2 py-2">
            <dt className="nb-muted text-xs">{name}</dt>
            <dd className="font-mono text-base font-medium tabular-nums" style={{ color: tone }}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
