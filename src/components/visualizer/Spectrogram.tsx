import { useEffect, useRef, useState } from 'react';
import { usualFftSize } from '../../dsp/spectrum';
import { SpectrumHistory } from '../../dsp/spectrumHistory';
import { WINDOWS } from '../../dsp/windows';
import { Brush, clockText, decimals, inputColor, isCalm, mono, niceStep, useBrush } from './canvasKit';
import type { AnalysisOptions } from './useAnalysis';
import { useSignalView } from './useSignalView';

const SPAN_MS = 60_000;
/** The scale reaches this far below the strongest line on show. */
const RANGE_DB = 60;
const SHADES = 64;
const minus = (v: number, digits = 0) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
/** One hue, from the colour of the paper to full strength and beyond: lighter on dark paper, darker on light paper. */
function shades(paper: string, own: string): Rgb[] {
  const from = rgb(paper);
  const hue = rgb(own);
  const dark = from[0] + from[1] + from[2] < 380;
  const far = mix(hue, dark ? [255, 255, 255] : [0, 0, 0], dark ? 0.78 : 0.62);
  return Array.from({ length: SHADES }, (_, i) => {
    const t = i / (SHADES - 1);
    return t < 0.66 ? mix(from, hue, t / 0.66) : mix(hue, far, (t - 0.66) / 0.34);
  });
}

/**
 * How the spectrum changed in the last minute. Every column is one transform of N samples that end at its right edge,
 * with the options chosen above; nothing is smoothed between columns or lines. Where samples are missing there is no column.
 */
export function Spectrogram({ options, input, theme, unit, label }: { options: AnalysisOptions; input: number; theme: string; unit: string; label: string }) {
  const [view, state] = useSignalView();
  const { of, size: wanted, window: shape, lowHz, topHz } = options;
  const over = useRef<{ key: unknown[]; columns: SpectrumHistory } | null>(null);
  const hold = useRef<number | null>(null);
  const image = useRef<HTMLCanvasElement | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const plot = useRef({ left: 0, right: 1, top: 0, bottom: 1 });
  const drawnFor = useRef<unknown[]>([]);
  const palette = useRef<{ key: string; colors: Rgb[] } | null>(null);
  const [reading, setReading] = useState<{ x: number; timeMs: number; hz: number; db: number | null } | null>(null);
  const { filters, common, paused, backMs } = state;

  useEffect(() => {
    hold.current = null;
    drawnFor.current = [];
  }, [of, wanted, shape, lowHz, topHz, input, theme]);

  // Calculating is kept apart from drawing. A few columns at a time, the newest first.
  useEffect(() => {
    const run = () => {
      const { history, filtered, rate, endMs, fromMs } = view.look();
      if (input >= history.channelCount) return;
      const size = wanted === 'auto' ? usualFftSize(rate.hz) : wanted;
      const key = [history, of === 'raw' ? history : filtered, history.channelCount, input, size, rate.hz, shape];
      if (!over.current || over.current.key.some((v, i) => v !== key[i])) {
        over.current = { key, columns: new SpectrumHistory(history, of === 'raw' ? (n) => history.valueAt(input, n) : (n) => filtered.valueAt(input, n), size, rate.hz, shape) };
      }
      over.current.columns.update(Math.max(history.at(fromMs), history.at(endMs - SPAN_MS)), history.at(endMs + 1e-6), 24);
    };
    run();
    const id = window.setInterval(run, isCalm() ? 500 : 100);
    return () => window.clearInterval(id);
  }, [view, of, wanted, shape, input, filters, common, paused, backMs]);

  const paint = ({ ctx, w, h, color, k }: Brush) => {
    const { endMs, history } = view.look();
    const columns = over.current?.columns.history === history ? over.current.columns : null;
    const seen = [w, h, k, endMs, columns, columns?.calculated, pointer.current?.x, pointer.current?.y];
    if (seen.every((v, i) => v === drawnFor.current[i])) return;
    drawnFor.current = seen;

    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    const left = Math.ceil((w < 480 ? 50 : 62) * k);
    const right = w - 14;
    const top = 30 * k;
    const bottom = h - 26 * k;
    plot.current = { left, right, top, bottom };
    const plotW = right - left;
    if (plotW < 40) return;
    const start = endMs - SPAN_MS;
    const x = (t: number) => left + ((t - start) / SPAN_MS) * plotW;
    const y = (hz: number) => bottom - ((hz - lowHz) / (topHz - lowHz)) * (bottom - top);
    ctx.fillStyle = color('--nb-plot');
    ctx.fillRect(left, top, plotW, bottom - top);

    const paletteKey = color('--nb-plot') + color(inputColor(input));
    if (palette.current?.key !== paletteKey) palette.current = { key: paletteKey, colors: shades(color('--nb-plot'), color(inputColor(input))) };
    const { colors } = palette.current;

    let hiDb = hold.current;
    const slots = new Map<number, Float64Array | null>();
    let stepMs = 250;
    let df = 1;
    let a = 1;
    let b = 0;
    if (columns) {
      stepMs = columns.step * history.periodMs;
      df = columns.rateHz / columns.size;
      a = Math.max(1, Math.ceil(lowHz / df - 1e-9));
      b = Math.min(columns.size / 2, Math.floor(topHz / df + 1e-9));
      const { first, last } = columns.stepsBetween(history.at(start), history.at(endMs + 1e-6));
      let strongest = 0;
      for (let step = first; step <= last; step++) {
        const column = columns.column(step);
        if (column === undefined) continue;
        slots.set(Math.floor(history.timeAt(columns.endOf(step) - 1) / stepMs), column);
        if (column) for (let i = a; i <= b; i++) if (column[i] > strongest) strongest = column[i];
      }
      if (strongest > 0) {
        const wantedHi = Math.ceil(Math.max(-110, 10 * Math.log10(strongest)) / 5) * 5;
        // It follows upwards at once and downwards late, so that the shades keep their meaning for a while.
        if (hiDb === null || wantedHi > hiDb || wantedHi < hiDb - 5) hiDb = wantedHi;
        hold.current = hiDb;
      }
    }

    if (hiDb !== null && slots.size && b >= a) {
      const numbers = [...slots.keys()];
      const from = Math.min(...numbers);
      const to = Math.max(...numbers);
      const across = to - from + 1;
      // With more lines than pixels, a pixel shows the strongest of its lines, so no line disappears.
      const down = Math.min(b - a + 1, Math.max(1, Math.floor(bottom - top)));
      const paper = (image.current ??= document.createElement('canvas'));
      paper.width = across;
      paper.height = down;
      const own = paper.getContext('2d')!;
      const data = own.createImageData(across, down);
      const lines = (b - a + 1) / down;
      for (let s = from; s <= to; s++) {
        const column = slots.get(s);
        if (!column) continue;
        for (let row = 0; row < down; row++) {
          let v = 0;
          for (let i = a + Math.floor(row * lines); i < Math.max(a + Math.floor((row + 1) * lines), a + Math.floor(row * lines) + 1); i++) if (column[i] > v) v = column[i];
          const share = v > 0 ? (10 * Math.log10(v) - (hiDb - RANGE_DB)) / RANGE_DB : 0;
          const c = colors[Math.min(SHADES - 1, Math.max(0, Math.round(share * (SHADES - 1))))];
          const at = ((down - 1 - row) * across + s - from) * 4;
          data.data[at] = c[0];
          data.data[at + 1] = c[1];
          data.data[at + 2] = c[2];
          data.data[at + 3] = 255;
        }
      }
      own.putImageData(data, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, plotW, bottom - top);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      const y1 = y(Math.min(topHz, (b + 0.5) * df));
      ctx.drawImage(paper, x(from * stepMs), y1, x((to + 1) * stepMs) - x(from * stepMs), y((a - 0.5) * df) - y1);
      // Missing samples: hatched, so that nobody takes it for silence.
      ctx.strokeStyle = color('--nb-warn');
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let s = from; s <= to; s++) {
        if (slots.get(s)) continue;
        const at = x(s * stepMs);
        const wide = x((s + 1) * stepMs) - at;
        for (let d = top; d < bottom; d += 9) {
          ctx.moveTo(at, d + 9);
          ctx.lineTo(at + wide, d);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.font = mono(k);
    ctx.fillStyle = color('--nb-muted');
    ctx.strokeStyle = color('--nb-line-strong');
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const hzStep = niceStep((topHz - lowHz) / Math.max(2, Math.floor((bottom - top) / (34 * k))));
    for (let n = Math.ceil(lowHz / hzStep - 1e-9); n * hzStep <= topHz + 1e-9; n++) {
      const at = y(n * hzStep);
      ctx.beginPath();
      ctx.moveTo(left - 4, at);
      ctx.lineTo(left, at);
      ctx.stroke();
      ctx.fillText(`${(n * hzStep).toFixed(decimals(hzStep))}`, left - 7, Math.min(bottom - 5, at));
    }
    ctx.fillText('Hz', left - 7, top - 13 * k);
    ctx.textAlign = 'center';
    const every = plotW / 6 >= 58 * k ? 10 : plotW / 3 >= 58 * k ? 20 : 30;
    for (let s = 0; s <= 60; s += every) {
      const at = x(endMs - s * 1000);
      ctx.beginPath();
      ctx.moveTo(at, bottom);
      ctx.lineTo(at, bottom + 4);
      ctx.stroke();
      const text = s === 0 ? (paused ? 'end' : 'now') : `−${s} s`;
      const half = ctx.measureText(text).width / 2;
      ctx.fillText(text, Math.min(w - 2 - half, Math.max(half + 2, at)), h - 12 * k);
    }

    if (hiDb !== null && slots.size) {
      const bar = Math.min(150 * k, plotW * 0.34);
      const high = `${minus(hiDb)} dB`;
      ctx.textAlign = 'right';
      ctx.fillText(high, right, top - 13 * k);
      const end = right - ctx.measureText(high).width - 7;
      for (let i = 0; i < SHADES; i++) {
        ctx.fillStyle = `rgb(${colors[i].map(Math.round).join(' ')})`;
        ctx.fillRect(end - bar + (i / SHADES) * bar, top - 19 * k, bar / SHADES + 0.6, 11 * k);
      }
      ctx.strokeStyle = color('--nb-control-line');
      ctx.strokeRect(end - bar, top - 19 * k, bar, 11 * k);
      ctx.fillStyle = color('--nb-muted');
      ctx.fillText(minus(hiDb - RANGE_DB), end - bar - 7, top - 13 * k);
    }

    const p = pointer.current;
    if (p && columns && b >= a) {
      const px = Math.min(right, Math.max(left, p.x));
      const py = Math.min(bottom, Math.max(top, p.y));
      const slot = Math.floor((start + ((px - left) / plotW) * SPAN_MS) / stepMs);
      const line = Math.min(b, Math.max(a, Math.round((lowHz + ((bottom - py) / (bottom - top)) * (topHz - lowHz)) / df)));
      const column = slots.get(slot);
      ctx.strokeStyle = color('--nb-ink');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, bottom);
      ctx.moveTo(left, y(line * df));
      ctx.lineTo(right, y(line * df));
      ctx.stroke();
      const next = { x: px, timeMs: (slot + 1) * stepMs, hz: line * df, db: column ? 10 * Math.log10(Math.max(column[line], 1e-12)) : null };
      setReading((r) => (r && r.x === next.x && r.timeMs === next.timeMs && r.hz === next.hz && r.db === next.db ? r : next));
    } else setReading((r) => (r === null ? r : null));
  };
  const canvas = useBrush(theme, paint);

  const end = () => (pointer.current = null);
  const words = reading ? `${clockText(Math.max(0, reading.timeMs), 2)}, ${reading.hz.toFixed(2)} hertz: ${reading.db === null ? 'no result' : `${minus(reading.db, 1)} decibels`}` : 'Nothing read yet';
  const place = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  return (
    <div className="space-y-3">
      <div className="nb-scope" data-source={view.look().source.kind}>
        <canvas ref={canvas} role="img" aria-label={label} data-testid="spectrogram" className="block w-full" style={{ height: 300 }} />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Read the frequencies over time. Left and right change the time, up and down the frequency"
          aria-valuemin={0}
          aria-valuemax={60}
          aria-valuenow={reading ? Math.round(((reading.x - plot.current.left) / (plot.current.right - plot.current.left)) * 60) : 60}
          aria-valuetext={words}
          className="absolute inset-0 cursor-crosshair rounded-xl"
          style={{ touchAction: 'pan-y' }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || pointer.current) pointer.current = place(e);
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') return;
            const at = place(e);
            pointer.current = pointer.current && Math.hypot(pointer.current.x - at.x, pointer.current.y - at.y) < 22 ? null : at;
          }}
          onPointerLeave={(e) => e.pointerType === 'mouse' && end()}
          onPointerCancel={end}
          onBlur={end}
          onKeyDown={(e) => {
            const { left, right, top, bottom } = plot.current;
            const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (way) {
              const p = pointer.current ?? { x: right, y: (top + bottom) / 2 };
              const by = e.shiftKey ? 30 : 4;
              pointer.current = { x: Math.min(right, Math.max(left, p.x + way[0] * by)), y: Math.min(bottom, Math.max(top, p.y + way[1] * by)) };
            } else if (e.key === 'Escape' && pointer.current) end();
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
        {reading && (
          <div aria-hidden="true" data-testid="spectrogram-reading" className="nb-reading" style={reading.x > (plot.current.left + plot.current.right) / 2 ? { left: plot.current.left + 8, top: 40 } : { right: 20, top: 40 }}>
            <p className="font-semibold">{clockText(Math.max(0, reading.timeMs), 2)}</p>
            <p>{reading.hz.toFixed(2)} Hz</p>
            <p>{reading.db === null ? 'no result' : `${minus(reading.db, 1)} dB`}</p>
          </div>
        )}
      </div>
      <p className="nb-muted text-xs leading-relaxed">
        0 dB = 1 {unit}²/Hz. Each column is one segment with the {WINDOWS[shape].name} window that ends at its right edge; columns follow every quarter of a second and are not averaged. Hatched: samples are missing.
      </p>
    </div>
  );
}
