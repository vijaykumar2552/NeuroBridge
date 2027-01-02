import { ListChecks, Microscope } from 'lucide-react';
import type { SeenMovement } from '../../engine/insight';
import { EyeGlyph } from '../EyeGlyph';
import { GESTURE_TEXT, asCommand } from '../SignalBar';
import { Card, EmptyState, Fact, Notice } from '../ui';
import { clockText } from '../visualizer/canvasKit';
import { ShapePlot } from './ShapePlot';
import { CLASS, MIN_CONFIDENCE, PARTS, TIER, barLength, blinkWords, percent } from './words';

/** Every movement as a button, newest first. */
export function MovementList({ movements, selected, onSelect }: { movements: readonly SeenMovement[]; selected: number | null; onSelect: (m: SeenMovement) => void }) {
  if (movements.length === 0)
    return (
      <EmptyState icon={ListChecks} title="No movements yet">
        Every movement that stands out from the resting level is listed here, also the ones that are not used.
      </EmptyState>
    );
  return (
    <ul className="max-h-[26rem] space-y-1 overflow-y-auto pr-1" data-testid="movement-list">
      {movements.slice(-50).reverse().map((m) => {
        const command = asCommand(m.gesture);
        return (
          <li key={m.id}>
            <button
              type="button"
              aria-pressed={m.id === selected}
              onClick={() => onSelect(m)}
              className="nb-row flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3 py-1.5 text-left text-sm"
            >
              <span className={`nb-icon h-8! w-8! ${m.used ? 'nb-tone-ok' : 'nb-tone-idle'}`}>{command ? <EyeGlyph gesture={command} /> : <span aria-hidden="true" className="font-bold">?</span>}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{GESTURE_TEXT[m.gesture]}</span>
                <span className="nb-muted block truncate text-xs">{m.used ? 'Used' : `Not used. ${m.reason}`}</span>
              </span>
              <span className="text-right font-mono text-xs tabular-nums">
                <span className="block font-medium">{percent(m.confidence)}</span>
                <span className="nb-muted block">{clockText(m.startMs, 1)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Why one movement was used or not, with the signal it was judged on. */
export function MovementDetail({ movement: m, unit, theme, onShow }: { movement: SeenMovement | null; unit: string; theme: string; onShow?: (m: SeenMovement) => void }) {
  if (!m)
    return (
      <Card title="Why it was used or not" icon={Microscope}>
        <EmptyState icon={Microscope} title="Nothing to look at yet">
          Choose a movement to see its signal, its limits and the reason for the decision.
        </EmptyState>
      </Card>
    );
  const value = (v: number) => `${v.toFixed(1)} ${unit}`;
  const blink = blinkWords(m);
  return (
    <Card
      title="Why it was used or not"
      icon={Microscope}
      aside={
        onShow && (
          <button type="button" className="nb-btn nb-btn-small" onClick={() => onShow(m)}>
            Show it in the signal
          </button>
        )
      }
    >
      <div className="space-y-5" data-testid="movement-detail" data-movement={m.id}>
        <div key={m.id} className="nb-fade">
          <Notice tone={m.used ? 'ok' : 'warn'}>
            <p className="font-semibold">
              {GESTURE_TEXT[m.gesture]} <span className="nb-muted font-mono text-xs font-normal">{CLASS[m.gesture]}</span> · {m.used ? 'used' : 'not used'}
            </p>
            <p className="text-sm">{m.reason}</p>
          </Notice>
        </div>
        {m.shape && m.shape.t.length > 1 ? (
          <ShapePlot
            movements={[{ ...m, shape: m.shape }]}
            unit={unit}
            theme={theme}
            height={300}
            testId="movement-shape"
            label={`${GESTURE_TEXT[m.gesture]}: horizontal and vertical signal from ${0.4} seconds before its beginning, with the limits it had to reach.`}
          />
        ) : (
          <p className="nb-muted text-sm">The signal of this movement is no longer kept. The newest 40 keep theirs.</p>
        )}
        <p className="nb-muted text-xs leading-relaxed">Filtered as the recognition sees it, measured from the resting level. Dashed: the limits of the calibration. Shaded: the stretch that was judged.</p>

        <div>
          <h4 className="mb-2 flex items-baseline justify-between text-sm font-semibold">
            Confidence
            <span className="font-mono text-base tabular-nums">{percent(m.confidence)}</span>
          </h4>
          {m.confidence > 0 ? (
            <ul className="space-y-2.5">
              {PARTS.map(([id, name, says]) => {
                const v = m.parts[id];
                if (v === undefined) return null;
                return (
                  <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[0.8125rem]">
                    <span>
                      <span className="font-medium">{name}</span> <span className="nb-muted">{says}</span>
                    </span>
                    <span className="font-mono tabular-nums">{percent(v)}</span>
                    <span aria-hidden="true" className="col-span-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
                      <span key={m.id} className="nb-fill block h-full origin-left rounded-full" style={{ width: barLength(v), background: 'var(--nb-accent)' }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="nb-muted text-[0.8125rem]">Not calculated: the movement was turned down before that.</p>
          )}
          <p className="nb-muted mt-2 text-xs leading-relaxed">
            A sum of these parts by fixed rules, not a probability and not a measured accuracy. Below {percent(MIN_CONFIDENCE)} a movement counts as unclear.
          </p>
        </div>

        <dl className="nb-readout">
          <Fact label="Largest, horizontal">{value(m.metrics.peakH)}</Fact>
          <Fact label="Largest, vertical">{value(m.metrics.peakV)}</Fact>
          <Fact label="Other channel">{percent(m.metrics.crossTalkRatio)}</Fact>
          <Fact label="Quality then">{TIER[m.quality.tier]}</Fact>
          <Fact label="Decided after">{Math.round(m.endMs - m.startMs)} ms</Fact>
          <Fact label="Arrived late">{m.lateMs > 0 ? `${Math.round(m.lateMs)} ms` : 'No'}</Fact>
          <Fact label="Computing time">{m.workMs === null ? 'Not measured' : m.workMs < 0.1 ? 'under 0.1 ms' : `${m.workMs.toFixed(1)} ms`}</Fact>
          {m.metrics.peakGapMs !== null && <Fact label="Gap of the blinks">{m.metrics.peakGapMs} ms</Fact>}
        </dl>
        {blink && <p className="nb-muted text-[0.8125rem] leading-relaxed">Blink: {blink}</p>}
        {m.quality.issues.length > 0 && m.quality.tier !== 'none' && <p className="nb-muted text-[0.8125rem] leading-relaxed">Signal then: {m.quality.issues.join(' ')}</p>}
        <p className="nb-muted text-xs leading-relaxed">“Decided after” counts from the beginning of the movement in the signal. A blink has to wait until a second one can be ruled out.</p>
      </div>
    </Card>
  );
}
