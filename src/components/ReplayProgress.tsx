import { EngineSnapshot } from '../engine/engine';
import { formatDurationMs } from '../utils/eogSimulator';

/** Where a replay stands. Replays run forward in real time; there is no seeking. */
export function ReplayProgress({ replay }: { replay: NonNullable<EngineSnapshot['replay']> }) {
  const part = replay.durationMs > 0 ? replay.positionMs / replay.durationMs : 0;
  return (
    <div className="flex min-w-52 flex-1 items-center gap-3">
      <progress className="sr-only" max={1} value={part} aria-label="Replay progress" />
      <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
        <span className="block h-full w-full origin-left transition-transform duration-200 ease-linear" style={{ background: 'var(--nb-accent)', transform: `scaleX(${part})` }} />
      </span>
      <span className="nb-muted font-mono text-xs tabular-nums">
        {formatDurationMs(replay.positionMs)} / {formatDurationMs(replay.durationMs)}
        {replay.finished ? ', finished' : ''}
      </span>
    </div>
  );
}
