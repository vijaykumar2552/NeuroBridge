import { useRef } from 'react';
import type { SeenMovement } from '../../engine/insight';
import { FAIR_QUALITY_MIN_CONFIDENCE } from '../../engine/commandGate';
import { GESTURE_TEXT } from '../SignalBar';
import { Brush, mono, plotEdges, sans, useBrush } from '../visualizer/canvasKit';
import { useSignalView } from '../visualizer/useSignalView';
import { MIN_CONFIDENCE, TIER, TIER_COLOR, percent } from './words';

const SHORT = { left: 'L', right: 'R', blink: 'B', double_blink: '2B', uncertain: '?', no_event: '–' } as const;
const ROWS = { movements: 26, confidence: 52, quality: 14 };

/**
 * What was made of the signal in the picture above, on the same time axis: every movement that was judged, how sure
 * the recognition was, and the worst quality of each second. Pressing a movement opens what is known about it.
 */
export function MovementTimeline({ theme, selected, onSelect }: { theme: string; selected: number | null; onSelect: (m: SeenMovement) => void }) {
  const [view] = useSignalView();
  const drawnFor = useRef('');
  const plot = useRef({ left: 0, right: 1, start: 0, windowMs: 1, movements: [] as readonly SeenMovement[] });

  const paint = ({ ctx, w, h, color, k }: Brush) => {
    const look = view.look();
    const { insight, notes, history } = look;
    const windowMs = view.get().seconds * 1000;
    const end = view.drawn?.history === history ? view.drawn.endMs : look.endMs;
    const start = end - windowMs;
    const [left, right] = plotEdges(w, k);
    const last = insight.trend[insight.trend.length - 1];
    plot.current = { left, right, start, windowMs, movements: insight.movements };
    const key = [w, h, k, start, theme, selected, insight.movements.length, insight.movements[insight.movements.length - 1]?.id, last?.second, last?.tier, notes.length, insight.intended.length].join('|');
    if (key === drawnFor.current) return;
    drawnFor.current = key;
    const plotW = right - left;
    if (plotW < 40) return;
    const x = (t: number) => left + ((t - start) / windowMs) * plotW;
    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);

    const head = 18 * k;
    const seen = insight.movements.filter((m) => m.endMs >= start && m.startMs <= end);
    const title = (text: string, y: number) => {
      ctx.font = sans(k);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color('--nb-muted');
      ctx.fillText(text, left, y + head / 2);
    };
    const ground = (y: number, height: number) => {
      ctx.fillStyle = color('--nb-plot');
      ctx.fillRect(left, y, plotW, height);
    };
    const clipped = (y: number, height: number, draw: () => void) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, y, plotW, height);
      ctx.clip();
      draw();
      ctx.restore();
    };

    let y = 0;
    title('Movements', y);
    y += head;
    const moves = { y, h: ROWS.movements * k };
    ground(moves.y, moves.h);
    clipped(moves.y, moves.h, () => {
      for (const m of insight.intended) {
        if (m.startMs < start || m.startMs > end) continue;
        ctx.fillStyle = color('--nb-muted');
        ctx.beginPath();
        ctx.moveTo(x(m.startMs) - 4, moves.y);
        ctx.lineTo(x(m.startMs) + 4, moves.y);
        ctx.lineTo(x(m.startMs), moves.y + 6);
        ctx.fill();
      }
      for (const m of seen) {
        const a = x(m.startMs);
        const b = x(m.endMs);
        const tone = color(m.used ? '--nb-ok' : '--nb-warn');
        const top = moves.y + 7;
        const high = moves.h - 9;
        ctx.beginPath();
        ctx.roundRect(a + 1, top, Math.max(3, b - a - 2), high, 4);
        ctx.fillStyle = color(m.used ? '--nb-ok-soft' : '--nb-warn-soft');
        ctx.fill();
        ctx.strokeStyle = m.id === selected ? color('--nb-accent-ink') : tone;
        ctx.lineWidth = m.id === selected ? 2.5 : 1.25;
        ctx.setLineDash(m.used || m.id === selected ? [] : [4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = sans(k * 0.95);
        ctx.fillStyle = color('--nb-ink');
        ctx.textAlign = 'center';
        const long = `${m.used ? '✓ ' : ''}${GESTURE_TEXT[m.gesture]}`;
        const text = ctx.measureText(long).width < b - a - 10 ? long : SHORT[m.gesture];
        if (ctx.measureText(text).width < b - a) ctx.fillText(text, (Math.max(a, left) + Math.min(b, right)) / 2, top + high / 2 + 0.5);
      }
    });
    y += moves.h;

    title(w < 480 ? 'Confidence' : 'Confidence of each movement', y);
    y += head;
    const sure = { y, h: ROWS.confidence * k };
    ground(sure.y, sure.h);
    const at = (v: number) => sure.y + sure.h - 4 - v * (sure.h - 8);
    ctx.font = mono(k * 0.92);
    ctx.textAlign = 'right';
    ctx.fillStyle = color('--nb-muted');
    ctx.fillText('100 %', left - 7, at(1) + 4 * k);
    ctx.fillText('0', left - 7, at(0) - 3 * k);
    clipped(sure.y, sure.h, () => {
      for (const [v, dash] of [[MIN_CONFIDENCE, [6, 4]], [FAIR_QUALITY_MIN_CONFIDENCE, [2, 4]]] as const) {
        ctx.strokeStyle = color('--nb-line-strong');
        ctx.lineWidth = 1;
        ctx.setLineDash([...dash]);
        ctx.beginPath();
        ctx.moveTo(left, at(v));
        ctx.lineTo(right, at(v));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const m of seen) {
        const here = x(m.endMs);
        const tone = color(m.used ? '--nb-ok' : '--nb-warn');
        ctx.strokeStyle = tone;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(here, at(0));
        ctx.lineTo(here, at(m.confidence));
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(here, at(m.confidence), m.id === selected ? 6 : 4.5, 0, Math.PI * 2);
        // Filled: used. A ring: not used.
        ctx.fillStyle = m.used ? tone : color('--nb-plot');
        ctx.fill();
        ctx.stroke();
        ctx.font = mono(k * 0.92, 500);
        ctx.fillStyle = color('--nb-ink');
        const text = percent(m.confidence);
        const long = ctx.measureText(text).width;
        const before = here + 10 + long > right;
        ctx.textAlign = before ? 'right' : 'left';
        ctx.fillText(text, here + (before ? -9 : 9), Math.max(sure.y + 8 * k, at(m.confidence)));
      }
    });
    y += sure.h;

    title(w < 480 ? 'Quality' : 'Signal quality, worst of each second', y);
    y += head;
    const strip = { y, h: ROWS.quality * k };
    ground(strip.y, strip.h);
    clipped(strip.y, strip.h, () => {
      let runs: { tier: keyof typeof TIER; from: number; to: number } | null = null;
      const close = () => {
        if (!runs) return;
        const a = x(runs.from);
        const b = x(runs.to);
        ctx.fillStyle = color(TIER_COLOR[runs.tier]);
        // Height repeats the colour: the better, the higher.
        const part = { good: 1, fair: 0.66, poor: 0.33, none: 0.12 }[runs.tier];
        ctx.globalAlpha = 0.55;
        ctx.fillRect(a, strip.y + strip.h * (1 - part), b - a, strip.h * part);
        ctx.globalAlpha = 1;
        ctx.font = sans(k * 0.85);
        ctx.fillStyle = color('--nb-ink');
        ctx.textAlign = 'left';
        const from = Math.max(a, left) + 6;
        if (from + ctx.measureText(TIER[runs.tier]).width < Math.min(b, right)) ctx.fillText(TIER[runs.tier], from, strip.y + strip.h / 2 + 0.5);
      };
      for (const p of insight.trend) {
        const from = p.second * 1000;
        if (from + 1000 < start || from > end) continue;
        const to = p === last ? Math.min(end, from + 1000) : from + 1000;
        if (runs && runs.tier === p.tier && runs.to === from) runs.to = to;
        else {
          close();
          runs = { tier: p.tier, from, to };
        }
      }
      close();
    });
    ctx.strokeStyle = color('--nb-violet');
    ctx.fillStyle = color('--nb-ink');
    for (const n of notes) {
      if (n.timeMs < start || n.timeMs > end) continue;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(x(n.timeMs), 0);
      ctx.lineTo(x(n.timeMs), y + strip.h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = sans(k * 0.92);
      const long = ctx.measureText(n.label).width;
      ctx.textAlign = x(n.timeMs) + long + 8 > right ? 'right' : 'left';
      ctx.fillText(n.label, x(n.timeMs) + (ctx.textAlign === 'right' ? -6 : 6), head / 2);
    }
  };
  const canvas = useBrush(theme, paint);

  const hit = (e: React.MouseEvent<HTMLCanvasElement>): SeenMovement | null => {
    const { left, right, start, windowMs, movements } = plot.current;
    const t = start + ((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / (right - left)) * windowMs;
    const near = (m: SeenMovement) => Math.max(m.startMs - t, t - m.endMs, 0);
    const best = movements.reduce<SeenMovement | null>((a, m) => (a === null || near(m) < near(a) ? m : a), null);
    return best && near(best) < windowMs * 0.03 ? best : null;
  };
  return (
    // The same movements are buttons in the list, so the picture itself does not need the keyboard.
    <canvas
      ref={canvas}
      role="img"
      data-testid="movement-timeline"
      aria-label="Movements, their confidence and the signal quality in the time of the picture above. The list of movements holds the same in words."
      className="block w-full cursor-pointer"
      style={{ height: `calc(${(18 * 3 + ROWS.movements + ROWS.confidence + ROWS.quality) / 16}rem + 2px)` }}
      onClick={(e) => {
        const m = hit(e);
        if (m) onSelect(m);
      }}
    />
  );
}
