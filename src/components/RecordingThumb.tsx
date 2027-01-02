import { memo, useMemo } from 'react';
import { SignalRecording } from '../engine/recording';
import { envelope } from '../utils/signalSummary';

const COLUMNS = 72;
const HEIGHT = 40;

/**
 * Small picture of a whole recording: the horizontal channel, drawn from its own samples.
 * It has no scale, so it is only for telling recordings apart. The text beside it has the facts.
 */
export const RecordingThumb = memo(function RecordingThumb({ recording, className = '' }: { recording: SignalRecording; className?: string }) {
  const path = useMemo(() => {
    const { frames, offset } = recording;
    const columns = envelope(frames.length, (i) => frames[i].h ?? frames[i].rawH - offset, COLUMNS);
    const peak = columns.reduce((p, c) => (c ? Math.max(p, Math.abs(c[0]), Math.abs(c[1])) : p), 1e-6);
    const y = (v: number) => (HEIGHT / 2 - (v / peak) * (HEIGHT / 2 - 3)).toFixed(1);
    return columns.map((c, i) => (c ? `M${i + 0.5} ${y(c[1])}V${(Number(y(c[0])) + 0.8).toFixed(1)}` : '')).join('');
  }, [recording]);
  return (
    <svg viewBox={`0 0 ${COLUMNS} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className={`nb-well h-10 w-20 shrink-0 ${className}`}>
      <path d={path} stroke="var(--nb-channel-h)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" fill="none" />
    </svg>
  );
});

/** While the browser still reads what it has stored. “None” would be wrong then. */
export function ReadingRecordings() {
  return (
    <div role="status" className="nb-late space-y-3" data-testid="recordings-loading">
      <p className="nb-muted text-sm font-medium">Reading the stored recordings…</p>
      <div aria-hidden="true" className="nb-skeleton h-16" />
    </div>
  );
}
