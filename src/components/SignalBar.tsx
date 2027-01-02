import { BENCH_ONLY_TEXT, canControl } from '../engine/commandGate';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { GestureCommand } from '../engine/types';
import { EogEventType } from '../utils/eogSimulator';
import { EyeGlyph, EyeIndicator } from './EyeGlyph';
import { SignalEdge } from './SignalEdge';
import { QualityBadge, SourceBadge, Switch } from './ui';

const PAD: Array<[EogEventType, string, GestureCommand]> = [
  ['look_left', 'Look left', 'left'],
  ['blink', 'Blink', 'blink'],
  ['double_blink', 'Double blink', 'double_blink'],
  ['look_right', 'Look right', 'right'],
];

export const GESTURE_TEXT = {
  left: 'Look left',
  right: 'Look right',
  blink: 'Blink',
  double_blink: 'Double blink',
  uncertain: 'Unclear movement',
  no_event: 'Small movement',
} as const;

/** The movement itself, or null for something that was not recognised as one. */
export const asCommand = (gesture: keyof typeof GESTURE_TEXT): GestureCommand | null =>
  gesture === 'uncertain' || gesture === 'no_event' ? null : gesture;

/**
 * Always-visible state of eye control: where the signal comes from, whether it
 * is usable, whether it may act, and what was recognised last.
 */
export function SignalBar({ theme }: { theme: string }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { kind, benchOnly } = s.source;
  // What was recognised before the device fell silent says nothing about now.
  const last = s.silent ? null : s.last;

  return (
    <section
      aria-label="Eye control"
      className="nb-glass relative isolate flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5 max-sm:gap-x-2 sm:gap-y-1.5 sm:px-8"
      style={{ borderColor: 'var(--nb-line)' }}
    >
      <div className="flex items-center gap-3 max-sm:w-full">
        <SourceBadge kind={kind} />
        <QualityBadge tier={s.quality.tier} silent={s.silent} bench={benchOnly} />
      </div>

      <Switch label="Eye control" checked={s.armed} disabled={!canControl(s.source)} onChange={(on) => engine.setArmed(on)} />

      <div className="flex min-h-10 min-w-0 flex-1 basis-32 items-center gap-2.5 max-sm:basis-[8.5rem] max-sm:gap-1">
        <span className="shrink-0" style={{ color: last?.allowed ? 'var(--nb-ok)' : 'var(--nb-muted)' }}>
          <EyeIndicator key={last?.id ?? 0} gesture={last ? asCommand(last.gesture) : null} />
        </span>
        <p
          key={last?.id ?? 0}
          aria-live="polite"
          data-testid="last-gesture"
          className={`line-clamp-2 min-w-0 flex-1 rounded px-1.5 py-0.5 text-[0.8125rem] leading-snug ${last ? 'nb-arrive' : ''}`}
          title={last?.note}
        >
          {last ? (
            <>
              <span className="font-semibold">{GESTURE_TEXT[last.gesture]}</span>
              <span className="nb-muted"> · {last.allowed ? 'used' : last.note}</span>
            </>
          ) : (
            <span className="nb-muted">
              {s.silent
                ? 'No data arrives from the device. Eye movements have no effect.'
                : benchOnly
                  ? BENCH_ONLY_TEXT
                  : kind === 'DISCONNECTED'
                    ? 'Choose a source under Device.'
                    : 'Waiting for a movement.'}
            </span>
          )}
        </p>
      </div>

      <SimulatePad />
      <SignalEdge theme={theme} />
    </section>
  );
}

/** Test buttons that make the simulated eyes move. Only shown for the simulator. */
export function SimulatePad() {
  const engine = useEngine();
  const s = useEngineSnapshot();
  if (s.source.kind !== 'SIMULATED') return null;
  return (
    <div role="group" aria-label="Simulate an eye movement" className="grid w-full grid-cols-4 items-center gap-1.5 sm:flex sm:w-auto">
      <span className="nb-muted mr-1 text-xs font-medium max-sm:hidden">Simulate</span>
      {PAD.map(([type, label, gesture]) => (
        <button
          key={type}
          type="button"
          disabled={!s.running}
          onClick={() => engine.inject(type)}
          className="nb-btn nb-btn-small !gap-1.5 !px-2 !text-xs max-sm:h-full max-sm:flex-col max-sm:!gap-0.5 max-sm:!px-1 max-sm:!py-1"
        >
          <EyeGlyph gesture={gesture} className="h-[18px] w-[18px] shrink-0" />
          {label}
        </button>
      ))}
    </div>
  );
}
