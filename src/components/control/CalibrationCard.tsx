import { CircleCheck, CircleDashed, CircleX, LoaderCircle, LucideIcon, RotateCcw } from 'lucide-react';
import { CalibrationState, CalibrationStateId } from '../../engine/calibrationState';

export const CALIBRATION_LOOK: Record<CalibrationStateId, { icon: LucideIcon; tone: string; color: string }> = {
  none: { icon: CircleDashed, tone: 'nb-tone-idle', color: 'var(--nb-ink)' },
  running: { icon: LoaderCircle, tone: '', color: 'var(--nb-accent-ink)' },
  complete: { icon: CircleCheck, tone: 'nb-tone-ok', color: 'var(--nb-ok)' },
  invalid: { icon: CircleX, tone: 'nb-tone-bad', color: 'var(--nb-bad)' },
  recommended: { icon: RotateCcw, tone: 'nb-tone-warn', color: 'var(--nb-warn)' },
};

/** One of five states, with the condition it comes from. */
export function CalibrationWords({ state }: { state: CalibrationState }) {
  const { icon: Icon, tone, color } = CALIBRATION_LOOK[state.id];
  return (
    <div className="flex items-start gap-3" data-testid="calibration-state" data-state={state.id}>
      <span key={state.id} className={`nb-icon nb-pop ${tone}`}>
        <Icon className={`h-[18px] w-[18px] ${state.id === 'running' ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-bold" style={{ color }}>{state.title}</p>
        {state.reasons.map((r) => (
          <p key={r} className="nb-muted text-[0.8125rem] leading-relaxed">{r}</p>
        ))}
      </div>
    </div>
  );
}
