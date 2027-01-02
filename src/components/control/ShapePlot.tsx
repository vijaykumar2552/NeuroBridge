import { useRef } from 'react';
import { MovementShape, SHAPE_AFTER_MS, SHAPE_BEFORE_MS, SeenMovement } from '../../engine/insight';
import { Brush, decimals, mono, niceStep, plotEdges, sans, strokeLine, useBrush } from '../visualizer/canvasKit';
import { useReading } from './useReading';

const SPAN = SHAPE_BEFORE_MS + SHAPE_AFTER_MS;
const LANES = [
  ['h', 'Horizontal', '--nb-channel-h'],
  ['v', 'Vertical', '--nb-channel-v'],
] as const;

type Shown = Pick<SeenMovement, 'id' | 'startMs' | 'endMs' | 'limits'> & { shape: MovementShape };

/**
 * Movements laid on the moment at which they began, as the recognition saw them: filtered and measured from the resting
 * level. The last one of the list is drawn strongest. Nothing is averaged, so every line is a movement that happened.
 */
export function ShapePlot({ movements, unit, theme, height, label, testId }: { movements: readonly Shown[]; unit: string; theme: string; height: number; label: string; testId: string }) {
  const drawnFor = useRef('');
  const edges = useRef<[number, number]>([0, 1]);
  const main = movements[movements.length - 1] as Shown | undefined;
  const reading = useReading(() => edges.current, 200);
  const readAt = reading.at === null || !main ? null : nearest(main.shape, reading.at * SPAN - SHAPE_BEFORE_MS);

  const paint = ({ ctx, w, h, color, k, glow }: Brush) => {
    const key = [w, h, k, theme, glow, readAt, movements.map((m) => `${m.id}:${m.shape.t.length}`).join()].join('|');
    if (key === drawnFor.current) return;
    drawnFor.current = key;
    const [left, right] = (edges.current = plotEdges(w, k));
    const plotW = right - left;
    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    if (!main || plotW < 40) return;
    const head = 20 * k;
    const foot = 24 * k;
    const laneH = (h - foot - head * 2 - 6) / 2;
    const x = (t: number) => left + ((t + SHAPE_BEFORE_MS) / SPAN) * plotW;
    // One scale for both channels, so their sizes can be compared.
    let most = Math.max(-main.limits.left, main.limits.right, main.limits.blink) * 1.15;
    for (const m of movements) for (const lane of [m.shape.h, m.shape.v]) for (const v of lane) if (Math.abs(v) > most) most = Math.abs(v);
    most *= 1.08;
    const step = niceStep((2 * most * 26 * k) / laneH);

    LANES.forEach(([key, name, tone], i) => {
      const y0 = i * (laneH + head + 6) + head;
      const y = (v: number) => y0 + laneH / 2 - (v / most) * (laneH / 2);
      ctx.fillStyle = color('--nb-plot');
      ctx.fillRect(left, y0, plotW, laneH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, y0, plotW, laneH);
      ctx.clip();
      ctx.lineWidth = 1;
      // The stretch that was judged.
      if (movements.length === 1) {
        ctx.fillStyle = color('--nb-accent');
        ctx.globalAlpha = 0.09;
        ctx.fillRect(x(0), y0, x(Math.min(SHAPE_AFTER_MS, main.endMs - main.startMs)) - x(0), laneH);
        ctx.globalAlpha = 1;
      }
      for (let t = -SHAPE_BEFORE_MS; t <= SHAPE_AFTER_MS; t += 200) {
        ctx.strokeStyle = color(t === 0 ? '--nb-line-strong' : '--nb-line');
        ctx.beginPath();
        ctx.moveTo(x(t), y0);
        ctx.lineTo(x(t), y0 + laneH);
        ctx.stroke();
      }
      for (let n = Math.ceil(-most / step); n * step <= most; n++) {
        ctx.strokeStyle = color(n === 0 ? '--nb-line-strong' : '--nb-line');
        ctx.beginPath();
        ctx.moveTo(left, y(n * step));
        ctx.lineTo(right, y(n * step));
        ctx.stroke();
      }
      ctx.strokeStyle = color('--nb-warn');
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.25;
      for (const v of key === 'h' ? [main.limits.left, main.limits.right] : [main.limits.blink]) {
        ctx.beginPath();
        ctx.moveTo(left, y(v));
        ctx.lineTo(right, y(v));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      movements.forEach((m, n) => {
        const newest = n === movements.length - 1;
        const line = new Path2D();
        let pen = false;
        m.shape.t.forEach((t, j) => {
          if (Number.isNaN(t)) pen = false;
          else {
            if (pen) line.lineTo(x(t), y(m.shape[key][j]));
            else line.moveTo(x(t), y(m.shape[key][j]));
            pen = true;
          }
        });
        ctx.globalAlpha = newest ? 1 : 0.42;
        strokeLine(ctx, color(tone), newest ? 2 : 1, glow && newest, line);
        ctx.globalAlpha = 1;
      });
      if (readAt !== null) {
        const at = x(main.shape.t[readAt]);
        ctx.strokeStyle = color('--nb-line-strong');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(at, y0);
        ctx.lineTo(at, y0 + laneH);
        ctx.stroke();
        ctx.fillStyle = color('--nb-surface');
        ctx.strokeStyle = color(tone);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(at, y(main.shape[key][readAt]), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      ctx.font = sans(k);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = color(tone);
      ctx.fillRect(left, y0 - head + 3, 3.5, head - 6);
      ctx.fillStyle = color('--nb-ink');
      ctx.fillText(name, left + 11, y0 - head / 2);
      ctx.font = mono(k);
      ctx.fillStyle = color('--nb-muted');
      ctx.textAlign = 'right';
      if (readAt !== null) ctx.fillText(`${main.shape[key][readAt].toFixed(1)} ${unit}`, right, y0 - head / 2);
      const digits = decimals(step);
      for (let n = Math.ceil(-most / step); n * step <= most; n++) {
        const at = y(n * step);
        if (at > y0 + 7 * k && at < y0 + laneH - 7 * k) ctx.fillText(`${n < 0 ? '−' : ''}${Math.abs(n * step).toFixed(digits)}`, left - 7, at);
      }
    });
    ctx.font = mono(k);
    ctx.fillStyle = color('--nb-muted');
    ctx.textAlign = 'center';
    const every = plotW / (SPAN / 200) < 52 * k ? 400 : 200;
    for (let t = -SHAPE_BEFORE_MS; t <= SHAPE_AFTER_MS; t += every) {
      const text = t === 0 ? 'begin' : `${t < 0 ? '−' : '+'}${Math.abs(t)}`;
      const half = ctx.measureText(text).width / 2;
      if (x(t) + half <= w) ctx.fillText(text, Math.max(left + half - 4, x(t)), h - foot / 2);
    }
    ctx.textAlign = 'right';
    ctx.fillText('ms', left - 7, h - foot / 2);
  };
  const canvas = useBrush(theme, paint);
  const t = readAt === null || !main ? null : main.shape.t[readAt];
  return (
    <div className="relative">
      <canvas ref={canvas} role="img" aria-label={label} data-testid={testId} className="block w-full" style={{ height }} />
      {main && (
        <div
          role="slider"
          tabIndex={0}
          aria-label="Read values of the movement"
          aria-valuemin={-SHAPE_BEFORE_MS}
          aria-valuemax={SHAPE_AFTER_MS}
          aria-valuenow={Math.round(t ?? SHAPE_AFTER_MS)}
          aria-valuetext={t === null || readAt === null ? 'Nothing read yet' : `${Math.round(t)} ms: horizontal ${main.shape.h[readAt].toFixed(1)}, vertical ${main.shape.v[readAt].toFixed(1)} ${unit}`}
          className="absolute inset-0 cursor-crosshair rounded-xl"
          {...reading.handlers}
        />
      )}
    </div>
  );
}

/** Index of the sample nearest to this time, never one of the breaks. */
function nearest(shape: MovementShape, t: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < shape.t.length; i++) if (!Number.isNaN(shape.t[i]) && (best === null || Math.abs(shape.t[i] - t) < Math.abs(shape.t[best] - t))) best = i;
  return best;
}
