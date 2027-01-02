import { useRef } from 'react';
import { Overview } from '../../dsp/overview';
import { Brush, clockText, inputColor, mono, useBrush } from './canvasKit';
import { useSampled } from './Controls';
import { useSignalView } from './useSignalView';

const SPAN_MS = 60_000;

/**
 * The last minute of all inputs on show in small, from the received samples, with a frame around the part in the
 * picture above. Moving the frame stops the picture and never the source.
 */
export function HistoryStrip({ inputs, theme }: { inputs: readonly number[]; theme: string }) {
  const [view, state] = useSignalView();
  const { seconds, backMs, paused, marks } = state;
  const over = useRef<Overview | null>(null);
  const plot = useRef({ newest: 0 });
  const drawnFor = useRef('');
  const look = useSampled(() => {
    const { history, endMs, fromMs } = view.look();
    if (!history.length) return null;
    return { endMs, newest: history.timeAt(history.end - 1), furthest: view.furthestBackMs(), oldest: Math.max(fromMs, history.timeAt(history.first)) };
  }, 500, state);

  const paint = ({ ctx, w, h, color, k }: Brush) => {
    const { history, endMs, fromMs } = view.look();
    const newest = history.length ? history.timeAt(history.end - 1) : 0;
    plot.current = { newest };
    // Ten pictures a second are enough for something that moves by one pixel in that time.
    const key = [w, h, k, Math.floor(newest / 100), endMs === newest ? '' : endMs, fromMs, inputs.join(), marks?.join(), seconds, theme, history.end === 0].join('|');
    if (key === drawnFor.current && over.current?.history === history) return;
    drawnFor.current = key;
    if (over.current?.history !== history) over.current = new Overview(history);
    ctx.fillStyle = color('--nb-plot');
    ctx.fillRect(0, 0, w, h);
    const start = newest - SPAN_MS;
    const x = (t: number) => ((t - start) / SPAN_MS) * w;
    const foot = 17 * k;
    const laneH = (h - foot - 4) / Math.max(1, inputs.length);
    const bins = history.length ? over.current.read(history.at(fromMs)) : [];
    const binMs = (over.current.size * 1000) / history.sampleRateHz;

    inputs.forEach((input, i) => {
      if (input >= history.channelCount) return;
      let lo = Infinity;
      let hi = -Infinity;
      for (const b of bins) {
        if (b.lo[input] < lo) lo = b.lo[input];
        if (b.hi[input] > hi) hi = b.hi[input];
      }
      if (!(lo <= hi)) return;
      const spare = Math.max(1e-9, hi - lo);
      const y0 = 3 + i * laneH;
      const y = (v: number) => y0 + laneH - 1.5 - ((v - lo) / spare) * (laneH - 3);
      ctx.fillStyle = color(inputColor(input));
      for (const b of bins) {
        if (Number.isNaN(b.lo[input])) continue;
        const a = x(b.startMs);
        const top = y(b.hi[input]);
        ctx.fillRect(a, top, Math.max(1, (binMs / SPAN_MS) * w - 0.35), Math.max(1.2, y(b.lo[input]) - top));
      }
    });
    ctx.fillStyle = color('--nb-warn');
    // On the lower edge only: a signal with many holes must stay readable.
    for (const b of bins) if (b.gap) ctx.fillRect(x(b.startMs), h - foot - 4, Math.max(2, (binMs / SPAN_MS) * w), 4);

    // What is not in the picture above steps back.
    const a = x(endMs - seconds * 1000);
    const b = x(endMs);
    ctx.fillStyle = color('--nb-plot');
    ctx.globalAlpha = 0.58;
    ctx.fillRect(0, 0, Math.max(0, a), h - foot);
    ctx.fillRect(b, 0, Math.max(0, w - b), h - foot);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color('--nb-accent-ink');
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.max(1, a), 1, Math.max(3, Math.min(w - 1, b) - Math.max(1, a)), h - foot - 1);
    if (marks) {
      ctx.fillStyle = color('--nb-ink');
      for (const m of marks) ctx.fillRect(x(m) - 0.75, 0, 1.5, h - foot);
    }

    ctx.font = mono(k * 0.9);
    ctx.fillStyle = color('--nb-muted');
    ctx.textBaseline = 'middle';
    const every = w / 6 >= 62 * k ? 10 : 20;
    for (let s = 0; s <= 60; s += every) {
      ctx.textAlign = s === 0 ? 'right' : s === 60 ? 'left' : 'center';
      ctx.fillText(s === 0 ? (paused ? 'stopped here' : 'now') : `−${s} s`, s === 0 ? w - 5 : s === 60 ? 5 : x(newest - s * 1000), h - foot / 2);
    }
  };
  const canvas = useBrush(theme, paint);

  const drag = useRef(false);
  const follow = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    // Running, the strip moves on: what counts is the drawing under the finger. Stopped, its end is known exactly.
    const { history } = view.look();
    const newest = paused && history.length ? history.timeAt(history.end - 1) : plot.current.newest;
    const t = newest - SPAN_MS + ((e.clientX - box.left) / box.width) * SPAN_MS;
    view.showUntil(t + (seconds * 1000) / 2);
  };
  const windowMs = seconds * 1000;
  const endMs = look?.endMs ?? 0;
  return (
    <div
      role="slider"
      tabIndex={look ? 0 : -1}
      aria-label="Part of the last minute in the picture"
      aria-disabled={!look}
      aria-valuemin={0}
      aria-valuemax={Math.round((look?.furthest ?? 0) / 100) / 10}
      aria-valuenow={Math.round(((look?.furthest ?? 0) - backMs) / 100) / 10}
      aria-valuetext={look ? `${clockText(Math.max(0, endMs - windowMs), 1)} to ${clockText(endMs, 1)}${paused ? '' : ', live'}` : 'No samples yet'}
      data-testid="history-strip"
      className="nb-strip"
      onPointerDown={(e) => {
        if (!look || e.button !== 0) return;
        drag.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        // The moment under the finger is that of the picture as it stands, before it stops.
        follow(e);
      }}
      onPointerMove={(e) => drag.current && follow(e)}
      onPointerUp={() => (drag.current = false)}
      onPointerCancel={() => (drag.current = false)}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -1000, ArrowRight: 1000, PageUp: -windowMs, PageDown: windowMs, Home: -Infinity, End: Infinity }[e.key];
        if (by === undefined || !look) return;
        const now = view.look().endMs;
        view.showUntil(now + (e.shiftKey ? by / 10 : by));
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <canvas ref={canvas} aria-label="The last minute at a glance" className="block w-full" style={{ height: `calc(${Math.max(34, inputs.length * 15)}px + 1.25rem)` }} />
    </div>
  );
}
