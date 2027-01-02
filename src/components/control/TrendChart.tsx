import { useRef } from 'react';
import type { SessionInsight, TrendPoint } from '../../engine/insight';
import type { RecordingMarker } from '../../engine/recording';
import { GESTURE_TEXT } from '../SignalBar';
import { Brush, clockText, decimals, mono, niceStep, numberText, plotEdges, sans, useBrush } from '../visualizer/canvasKit';
import { TIER, TIER_COLOR, percent } from './words';
import { useReading } from './useReading';

/** Highest minus lowest filtered value of a second. */
const sizeOf = (p: TrendPoint, c: 'h' | 'v') => (c === 'h' ? p.hHi - p.hLo : p.vHi - p.vLo);

/**
 * A whole session at a glance, one point for each second: quality, size of the signal, noise, and the movements that
 * were found. Every picture has its own axis, all share the time.
 */
export function TrendChart({ insight, unit, theme, spanS, marks = [], complete = false, label, testId }: {
  insight: Pick<SessionInsight, 'trend' | 'movements' | 'lastMs'>;
  unit: string;
  theme: string;
  /** Seconds on show, or everything there is. */
  spanS: number | 'all';
  /** Moments a person marked. */
  marks?: readonly RecordingMarker[];
  /** Nothing will be added. Of a running signal the last second is not finished yet and is left out. */
  complete?: boolean;
  label: string;
  testId: string;
}) {
  const edges = useRef<[number, number]>([0, 1]);
  const drawnFor = useRef('');
  const range = (): { from: number; to: number; points: TrendPoint[] } => {
    const all = complete ? insight.trend : insight.trend.slice(0, -1);
    const to = all.length ? all[all.length - 1].second + 1 : 0;
    const first = all[0]?.second ?? 0;
    // A young session fills the width instead of waiting at the edge.
    const from = spanS === 'all' ? first : Math.max(to - spanS, Math.min(first, to - 30));
    return { from, to: Math.max(to, from + 1), points: all.filter((p) => p.second >= from) };
  };
  const reading = useReading(() => edges.current, 120);
  const seen = (() => {
    if (reading.at === null) return null;
    const { from, to, points } = range();
    const second = Math.min(to - 1, Math.floor(from + reading.at * (to - from)));
    return points.find((p) => p.second === second) ?? null;
  })();

  const paint = ({ ctx, w, h, color, k }: Brush) => {
    const { from, to, points } = range();
    const moves = insight.movements;
    const key = [w, h, k, theme, from, to, points.length, points[0]?.second, moves.length, moves[moves.length - 1]?.id, seen?.second, marks.length, complete && insight.lastMs].join('|');
    if (key === drawnFor.current) return;
    drawnFor.current = key;
    const [left, right] = (edges.current = plotEdges(w, k));
    const plotW = right - left;
    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    if (plotW < 40) return;
    const x = (second: number) => left + ((second - from) / (to - from)) * plotW;
    const head = 20 * k;
    const foot = 24 * k;
    const strip = 16 * k;
    const room = h - foot - strip - head * 4 - 18;
    const laneH = [room * 0.44, room * 0.24, room * 0.32];

    const title = (y: number, parts: Array<[string, string | null, boolean?]>) => {
      let at = left;
      ctx.font = sans(k);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      for (const [text, tone, ring] of parts) {
        if (tone) {
          ctx.beginPath();
          ctx.arc(at + 5, y + head / 2, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = color(tone);
          ctx.strokeStyle = color(tone);
          ctx.lineWidth = 1.75;
          if (ring) ctx.stroke();
          else ctx.fill();
          at += 14;
        }
        ctx.fillStyle = color(tone ? '--nb-muted' : '--nb-ink');
        ctx.fillText(text, at, y + head / 2);
        at += ctx.measureText(text).width + 14;
      }
    };
    const timeStep = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find((s) => (s / (to - from)) * plotW >= 64 * k) ?? 7200;
    const times: number[] = [];
    for (let t = Math.ceil(from / timeStep) * timeStep; t <= to; t += timeStep) if (t >= 0) times.push(t);
    const field = (y: number, height: number, draw: () => void) => {
      ctx.fillStyle = color('--nb-plot');
      ctx.fillRect(left, y, plotW, height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, y, plotW, height);
      ctx.clip();
      ctx.strokeStyle = color('--nb-line');
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const t of times) {
        ctx.moveTo(x(t), y);
        ctx.lineTo(x(t), y + height);
      }
      ctx.stroke();
      draw();
      if (seen) {
        ctx.strokeStyle = color('--nb-line-strong');
        ctx.beginPath();
        ctx.moveTo(x(seen.second + 0.5), y);
        ctx.lineTo(x(seen.second + 0.5), y + height);
        ctx.stroke();
      }
      ctx.restore();
    };
    /** Values from zero up, with their own axis. Each second is one point in its middle. */
    const lines = (y: number, height: number, series: Array<[(p: TrendPoint) => number, string]>) => {
      let most = 0;
      for (const [of] of series) for (const p of points) most = Math.max(most, of(p));
      if (!(most > 0)) most = 1;
      most *= 1.1;
      const at = (v: number) => y + height - (v / most) * height;
      const step = niceStep((most * 24 * k) / height);
      field(y, height, () => {
        ctx.strokeStyle = color('--nb-line');
        for (let n = 1; n * step < most; n++) {
          ctx.beginPath();
          ctx.moveTo(left, at(n * step));
          ctx.lineTo(right, at(n * step));
          ctx.stroke();
        }
        for (const [of, tone] of series) {
          ctx.beginPath();
          let before: number | null = null;
          for (const p of points) {
            const px = x(p.second + 0.5);
            if (before !== null && p.second === before + 1) ctx.lineTo(px, at(of(p)));
            else {
              ctx.moveTo(px - 1, at(of(p)));
              ctx.lineTo(px, at(of(p)));
            }
            before = p.second;
          }
          ctx.strokeStyle = color(tone);
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.stroke();
          if (!seen) continue;
          ctx.fillStyle = color(tone);
          ctx.beginPath();
          ctx.arc(x(seen.second + 0.5), at(of(seen)), 4, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.font = mono(k);
      ctx.textAlign = 'right';
      ctx.fillStyle = color('--nb-muted');
      for (let n = 0; n * step < most; n++) {
        const place = at(n * step) - (n === 0 ? 5 * k : 0);
        if (place > y + 6 * k) ctx.fillText((n * step).toFixed(decimals(step)), left - 7, place);
      }
    };

    let y = 0;
    title(y, [['Quality', null], ['good', '--nb-ok'], ['fair', '--nb-warn'], ['poor', '--nb-bad']]);
    y += head;
    field(y, strip, () => {
      for (const p of points) {
        const part = { good: 1, fair: 0.66, poor: 0.33, none: 0.12 }[p.tier];
        ctx.fillStyle = color(TIER_COLOR[p.tier]);
        ctx.globalAlpha = 0.75;
        ctx.fillRect(x(p.second), y + strip * (1 - part), Math.max(1, x(p.second + 1) - x(p.second) + 0.5), strip * part);
        ctx.globalAlpha = 1;
      }
      // Places where samples are missing.
      ctx.fillStyle = color('--nb-ink');
      for (const p of points) if (p.missing + p.pauses > 0) ctx.fillRect(x(p.second + 0.5) - 1, y, 2, strip);
    });
    y += strip + 6;
    title(y, [[w < 560 ? 'Size in a second' : `Size of the filtered signal in each second, ${unit || 'unit not known'}`, null], [w < 560 ? 'H' : 'horizontal', '--nb-channel-h'], [w < 560 ? 'V' : 'vertical', '--nb-channel-v']]);
    y += head;
    lines(y, laneH[0], [[(p) => sizeOf(p, 'h'), '--nb-channel-h'], [(p) => sizeOf(p, 'v'), '--nb-channel-v']]);
    y += laneH[0] + 6;
    title(y, [[`Fast noise, ${unit || 'unit not known'}`, null]]);
    y += head;
    lines(y, laneH[1], [[(p) => p.noise, '--nb-accent-ink']]);
    y += laneH[1] + 6;
    title(y, [[w < 560 ? 'Confidence' : 'Confidence of each movement', null], ...(complete ? ([['recognised', '--nb-ok'], ['unclear', '--nb-warn', true]] as Array<[string, string, boolean?]>) : ([['used', '--nb-ok'], ['not used', '--nb-warn', true]] as Array<[string, string, boolean?]>))]);
    y += head;
    const sure = y;
    field(y, laneH[2], () => {
      const at = (v: number) => sure + laneH[2] - 6 - v * (laneH[2] - 12);
      for (const m of moves) {
        if (m.endMs / 1000 < from) continue;
        const good = complete ? m.recognised : m.used;
        ctx.strokeStyle = ctx.fillStyle = color(good ? '--nb-ok' : '--nb-warn');
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(x(m.endMs / 1000), at(m.confidence), 4, 0, Math.PI * 2);
        if (good) ctx.fill();
        else ctx.stroke();
      }
    });
    ctx.font = mono(k);
    ctx.textAlign = 'right';
    ctx.fillStyle = color('--nb-muted');
    ctx.fillText('100 %', left - 7, sure + 8 * k);
    ctx.fillText('0', left - 7, sure + laneH[2] - 7 * k);
    ctx.strokeStyle = color('--nb-violet');
    ctx.setLineDash([2, 4]);
    ctx.lineWidth = 1.5;
    for (const m of marks) {
      const at = x(m.timeMs / 1000);
      if (at < left || at > right) continue;
      ctx.beginPath();
      ctx.moveTo(at, head);
      ctx.lineTo(at, h - foot);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.fillStyle = color('--nb-muted');
    for (const t of times) {
      const text = clockText(t * 1000, 0);
      const half = ctx.measureText(text).width / 2;
      if (x(t) - half >= left - 20 && x(t) + half <= w) ctx.fillText(text, x(t), h - foot / 2);
    }
  };
  const canvas = useBrush(theme, paint);
  const inside = seen ? insight.movements.filter((m) => m.endMs >= seen.second * 1000 && m.endMs < (seen.second + 1) * 1000) : [];
  const words = seen
    ? `${clockText(seen.second * 1000, 0)}: quality ${TIER[seen.tier].toLowerCase()}, horizontal ${numberText(sizeOf(seen, 'h'))}, vertical ${numberText(sizeOf(seen, 'v'))}, noise ${numberText(seen.noise)} ${unit}${seen.missing ? `, ${seen.missing} samples missing` : ''}${inside.length ? `, ${inside.map((m) => `${GESTURE_TEXT[m.gesture]} ${percent(m.confidence)}`).join(', ')}` : ''}`
    : null;
  return (
    <div>
      <div className="relative">
        <canvas ref={canvas} role="img" aria-label={label} data-testid={testId} className="block w-full" style={{ height: '24rem' }} />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Read one second of the trend"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((reading.at ?? 1) * 100)}
          aria-valuetext={words ?? 'Nothing read yet'}
          className="absolute inset-0 cursor-crosshair rounded-xl"
          {...reading.handlers}
        />
      </div>
      <p aria-hidden="true" data-testid={`${testId}-reading`} className="nb-muted mt-2 min-h-5 text-xs tabular-nums">
        {words ?? 'Point at the picture, or use the arrow keys on it, to read one second.'}
      </p>
    </div>
  );
}
