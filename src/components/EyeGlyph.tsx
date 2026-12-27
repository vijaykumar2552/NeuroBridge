import { GestureCommand } from '../engine/types';

const OUTLINE = 'M2.5 12C5 7.6 8.2 5.5 12 5.5s7 2.1 9.5 6.5c-2.5 4.4-5.7 6.5-9.5 6.5S5 16.4 2.5 12Z';
const LID = 'M3 11c2.6 3.4 5.6 5 9 5s6.4-1.6 9-5M6.2 14.2 4.8 16.4M12 16v2.7M17.8 14.2l1.4 2.2';

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** The picture of a movement, wherever a movement is explained. Always next to its name. */
export function EyeGlyph({ gesture, className = 'h-5 w-5' }: { gesture: GestureCommand; className?: string }) {
  if (gesture === 'blink') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...line}>
        <path d={LID} />
      </svg>
    );
  }
  if (gesture === 'double_blink') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...line}>
        <path d="M3 5.5c2.6 3 5.6 4.4 9 4.4s6.4-1.4 9-4.4M12 9.9v2" />
        <path d="M3 14c2.6 3 5.6 4.4 9 4.4s6.4-1.4 9-4.4M12 18.4v2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" {...line}>
      <path d={OUTLINE} />
      <circle cx={gesture === 'left' ? 7.8 : 16.2} cy="12" r="2.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** An open eye that repeats the last recognised movement once. Give it a new `key` for each event. */
export function EyeIndicator({ gesture, className = 'h-7 w-7' }: { gesture: GestureCommand | null; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} ${gesture ? `nb-eye-${gesture}` : ''}`} aria-hidden="true" {...line}>
      <g className="nb-eye-lid">
        <path d={OUTLINE} />
        <circle className="nb-eye-pupil" cx="12" cy="12" r="2.9" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

/** What each movement does on this screen. */
export function GestureHints({ hints }: { hints: Array<[GestureCommand | 'look', string]> }) {
  return (
    <ul aria-label="Eye movements on this screen" className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
      {hints.map(([gesture, text]) => (
        <li key={gesture} className="flex items-center gap-2">
          <span className="flex" style={{ color: 'var(--nb-accent-ink)' }}>
            {gesture === 'look' ? (
              <>
                <EyeGlyph gesture="left" />
                <EyeGlyph gesture="right" />
              </>
            ) : (
              <EyeGlyph gesture={gesture} />
            )}
          </span>
          <span>
            <span className="font-semibold">{gesture === 'look' ? 'Left, right' : gesture === 'left' ? 'Left' : gesture === 'right' ? 'Right' : gesture === 'blink' ? 'Blink' : 'Double blink'}</span>
            <span className="nb-muted"> {text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
