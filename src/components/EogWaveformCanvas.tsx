import { useEffect, useRef, useState } from 'react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { PipelineSample } from '../engine/types';
import { SOURCE_TEXT } from './ui';
import { drawGroundWord, groundWord, unitText, useFadingPicture } from './visualizer/canvasKit';
import { StripFeed, StripLine } from './visualizer/strip';

interface EogWaveformCanvasProps {
  /** Changes when colours change, so they are read again. */
  theme: string;
  /** Stops the picture for a closer look. The signal itself keeps running. */
  frozen?: boolean;
  /** The part shown of a frozen picture: how much, and how long before its end. */
  part?: { seconds: number; back: number };
  /** Asked for by dragging or pinching on a frozen picture. */
  onPart?: (part: { seconds: number; back: number }) => void;
  timeWindowSec?: number;
  /** Vertical range in signal units. `auto` follows the signal. */
  amplitude?: number | 'auto';
  showHorizontal?: boolean;
  showVertical?: boolean;
  showRaw?: boolean;
  showMarkers?: boolean;
  showThresholds?: boolean;
  /** The slow resting level that movements are measured from. */
  showBaseline?: boolean;
  splitChannels?: boolean;
  height?: number;
  /** Take the height that is left in a card, at least `height`. */
  fill?: boolean;
  label: string;
  testId?: string;
}

const COLORS = ['--nb-surface', '--nb-plot', '--nb-line', '--nb-line-strong', '--nb-grid', '--nb-ink', '--nb-muted', '--nb-accent', '--nb-warn', '--nb-bad', '--nb-channel-h', '--nb-channel-v', '--nb-ok'] as const;
type Palette = Record<(typeof COLORS)[number], string>;

/** Axis steps people can read: 1, 2 or 5 times a power of ten, at most three on each side of zero. */
function readableStep(range: number): number {
  const power = 10 ** Math.floor(Math.log10(range / 2));
  return [1, 2, 5, 10].map((m) => m * power).find((step) => range / step <= 3) ?? range;
}

/** A frozen picture reaches this far back, as far as the engine remembers. */
export const FROZEN_MS = 15000;
const FROZEN_S = FROZEN_MS / 1000;

/** The nearest part that exists: from half a second to everything, never past an end. */
export function keepPart({ seconds, back }: { seconds: number; back: number }): { seconds: number; back: number } {
  const s = Math.min(FROZEN_S, Math.max(0.5, seconds));
  return { seconds: s, back: Math.min(FROZEN_S - s, Math.max(0, back)) };
}

/** Draws what is in the engine's buffer. It never generates or alters samples. */
export function EogWaveformCanvas(props: EogWaveformCanvasProps) {
  const { theme, height = 260, label, testId = 'eog-waveform' } = props;
  const engine = useEngine();
  const { source, running } = useEngineSnapshot();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverX = useRef<number | null>(null);
  const [readout, setReadout] = useState<string | null>(null);
  // Another arrangement of the lines or another source: the old picture fades away over the new one.
  useFadingPicture(canvasRef, [theme, props.splitChannels, props.showRaw, props.showHorizontal, props.showVertical, props.showThresholds, props.showBaseline, source.kind, source.label].join('|'));
  const endReading = () => {
    hoverX.current = null;
    setReadout(null);
  };
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    // Read in the first frame: by then the app has applied the theme to the page.
    let palette: Palette | null = null;
    const calm =
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let frame = 0;
    let lastDraw = -Infinity;
    /** What the last picture showed. The same again is not drawn again. */
    let shown: unknown[] = [];
    /** The scale or the part on show is still gliding to its place. */
    let gliding = false;
    /** What one picture costs, in milliseconds, smoothed. On a slow computer there are fewer pictures, never fewer samples. */
    let cost = 0;
    // Scrolled out of sight, twice a second is enough, so that it is never old when it comes back.
    let inSight = true;
    const sight = new IntersectionObserver((seen) => (inSight = seen[seen.length - 1].isIntersecting), { rootMargin: '120px' });
    sight.observe(canvas);
    // Told by the browser when it changes. Asking in every picture would make it lay out the page each time.
    let w = canvas.clientWidth;
    let h = canvas.clientHeight;
    const size = new ResizeObserver(() => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
    });
    size.observe(canvas);
    let held: PipelineSample[] | null = null;
    const feed = new StripFeed(() => new Path2D());
    let scale = 200;
    // The part on show. It glides to a newly chosen one.
    let windowMs = (latest.current.timeWindowSec ?? 5) * 1000;
    let backMs = 0;
    const glow = document.documentElement.classList.contains('dark') && document.documentElement.dataset.contrast !== 'high' && document.documentElement.dataset.effects !== 'off';
    // Text follows the text size chosen by the person. 12 px is the smallest.
    let k = 1;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Reduced motion: update twice a second instead of scrolling smoothly.
      const since = now - lastDraw;
      if (since < (calm || !inSight ? 500 : cost * 5)) return;
      const from = performance.now();
      const snap = engine.getSnapshot();
      const scene = [held ? 0 : engine.history.end, engine.history, engine.markers, snap.source, snap.running, snap.calibration, snap.log, ...Object.values(latest.current).filter((v) => typeof v !== 'object' && typeof v !== 'function'), latest.current.part?.seconds, latest.current.part?.back, hoverX.current, w, h, window.devicePixelRatio];
      // Twice a second it is drawn in any case, for example with a font that has only now arrived.
      if (!gliding && since < 500 && scene.every((v, i) => v === shown[i])) return;
      shown = scene;
      lastDraw = now;
      /** The share of a way that is covered since the last picture, when `perFrame` of it is covered in 1/60 s. */
      const covered = (perFrame: number) => 1 - (1 - perFrame) ** (Math.min(since, 500) / (1000 / 60));
      if (!palette) {
        const style = getComputedStyle(canvas);
        k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
        palette = Object.fromEntries(COLORS.map((n) => [n, style.getPropertyValue(n).trim()])) as Palette;
      }
      const c = palette;
      const p = latest.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w === 0 || h === 0) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      if (!p.frozen) held = null;
      else if (!held) held = engine.recent(FROZEN_MS);
      const part = p.frozen ? p.part : undefined;
      const wantWindow = (part?.seconds ?? p.timeWindowSec ?? 5) * 1000;
      const wantBack = (part?.back ?? 0) * 1000;
      const near = (a: number, b: number) => (calm || Math.abs(b - a) < 8 ? b : a + (b - a) * covered(0.24));
      windowMs = near(windowMs, wantWindow);
      backMs = near(backMs, wantBack);
      gliding = windowMs !== wantWindow || backMs !== wantBack;
      const unit = unitText(snap.source.unit);
      const mono = `${12 * k}px "IBM Plex Mono", monospace`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = mono;
      const left = Math.ceil(Math.max(w < 480 ? 42 * k : 56 * k, ctx.measureText(unit).width + 10));
      const right = w - (w < 480 ? 8 : 14);
      const top = 12 + 18 * k;
      const bottom = h - 26 * k;
      const plotW = right - left;
      if (plotW < 40) return;

      // The lines drawn so far stay, and new samples are added to them.
      const { history } = engine;
      const strip = feed.follow(history, windowMs, windowMs / plotW, (ms) => engine.recent(ms), held);
      const all = strip.samples;
      const newestMs = all[all.length - 1]?.timeMs ?? 0;
      const end = newestMs - backMs;
      const start = end - windowMs;
      // What of it is on show: from `i0` to before `i1`.
      let i0 = 0;
      while (i0 < all.length && all[i0].timeMs < start) i0 += 1;
      let i1 = all.length;
      while (i1 > i0 && all[i1 - 1].timeMs > end) i1 -= 1;
      const samples = all.slice(i0, i1);
      const breakBefore = (i: number) => i > 0 && strip.breaks[i0 + i];
      // How far each line reaches, in both directions.
      const reach = { h: [0, 0], v: [0, 0], rawH: [0, 0], rawV: [0, 0] };
      for (const key of ['h', 'v', 'rawH', 'rawV'] as const) {
        const from = key === 'rawH' || key === 'rawV' ? snap.source.offset : 0;
        let lo = 0;
        let hi = 0;
        for (let i = 0; i < samples.length; i++) {
          const v = samples[i][key] - from;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        reach[key] = [lo, hi];
      }

      if (p.amplitude === 'auto' || p.amplitude === undefined) {
        let peak = 60;
        // Limits that are switched on stay in view, which also keeps the scale calm at rest.
        if (p.showThresholds) {
          const t = snap.calibration.thresholds;
          if (p.showHorizontal !== false) peak = Math.max(peak, Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv), Math.abs(t.horizontalLeftThresholdUv - t.baselineHorizontalUv));
          if (p.showVertical !== false) peak = Math.max(peak, Math.abs(t.blinkThresholdUv - t.baselineVerticalUv));
        }
        for (const [lo, hi] of p.showRaw ? Object.values(reach) : [reach.h, reach.v]) peak = Math.max(peak, -lo, hi);
        const target = peak * 1.15;
        // Grow at once so nothing is cut off, shrink slowly so the scale stays readable.
        scale = target > scale ? target : scale + (target - scale) * covered(0.03);
        gliding ||= Math.abs(target - scale) > target * 0.002;
      } else scale = p.amplitude;

      ctx.fillStyle = c['--nb-surface'];
      ctx.fillRect(0, 0, w, h);
      const x = (t: number) => left + ((t - start) / windowMs) * plotW;

      const tracks = p.splitChannels
        ? [
            { name: 'Horizontal', keys: ['h'] as const, top, bottom: (top + bottom) / 2 - 7 },
            { name: 'Vertical', keys: ['v'] as const, top: (top + bottom) / 2 + 7, bottom },
          ]
        : [{ name: '', keys: ['h', 'v'] as const, top, bottom }];

      const secs = windowMs / 1000;
      // As many time labels as fit next to each other.
      const fits = (s: number) => (plotW / secs) * s >= 52 * k;
      const secondsPerLabel = (secs < 1.9 ? [0.1, 0.2, 0.5, 1] : secs <= 6 ? [1, 2, 5] : [2, 5]).find(fits) ?? 5;
      const major = Math.min(1, secondsPerLabel);
      const minor = secs > 6 ? 0.5 : secs > 1.9 ? 0.2 : 0.05;
      // Lines at round times before the newest sample.
      const timeLines = (step: number) => {
        const list: number[] = [];
        for (let n = Math.ceil(backMs / 1000 / step - 0.001); n * step < backMs / 1000 + secs - 0.01; n++) if (n * step > backMs / 1000 + 0.01) list.push(Math.round(x(newestMs - n * step * 1000)) + 0.5);
        return list;
      };
      // The fine lines belong to the clock of the signal and travel with it, like paper in a recorder.
      const paper: number[] = [];
      for (let t = Math.ceil(start / (minor * 1000)) * minor * 1000; t < end; t += minor * 1000) paper.push(calm ? Math.round(x(t)) + 0.5 : x(t));
      const tracksY: Array<(v: number) => number> = [];
      const word = groundWord(snap.source);
      const markers = p.showMarkers === false ? [] : engine.markers.filter((m) => (m.kind === 'command' || m.kind === 'held') && m.timeMs >= start - windowMs && m.timeMs <= end);
      for (const track of tracks) {
        const mid = (track.top + track.bottom) / 2;
        const half = (track.bottom - track.top) / 2;
        // Not held back at the edge: a peak cut flat there would look like a real plateau.
        const y = (v: number) => mid - (v / scale) * half;
        tracksY.push(y);
        ctx.fillStyle = c['--nb-plot'];
        ctx.fillRect(left, track.top, plotW, half * 2);
        if (glow) {
          // Depth: a little light behind the resting line.
          const light = ctx.createLinearGradient(0, track.top, 0, track.bottom);
          light.addColorStop(0, 'transparent');
          light.addColorStop(0.5, c[track.keys[0] === 'h' ? '--nb-channel-h' : '--nb-channel-v']);
          light.addColorStop(1, 'transparent');
          ctx.globalAlpha = 0.09;
          ctx.fillStyle = light;
          ctx.fillRect(left, track.top, plotW, half * 2);
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, track.top, plotW, half * 2);
        ctx.clip();
        drawGroundWord(ctx, word, (name) => c[name as keyof Palette], { left, top, w: plotW, h: bottom - top });
        ctx.restore();
        ctx.lineWidth = 1;
        ctx.strokeStyle = c['--nb-grid'];
        ctx.beginPath();
        for (const at of paper) {
          ctx.moveTo(at, track.top);
          ctx.lineTo(at, track.bottom);
        }
        ctx.stroke();
        ctx.strokeStyle = c['--nb-line'];
        ctx.beginPath();
        for (const at of timeLines(major)) {
          ctx.moveTo(at, track.top);
          ctx.lineTo(at, track.bottom);
        }
        ctx.stroke();
        ctx.fillStyle = c['--nb-muted'];
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const step = readableStep(scale);
        ctx.beginPath();
        for (let k = -Math.floor(scale / step); k * step <= scale; k++) {
          const at = Math.round(y(k * step)) + 0.5;
          if (k !== 0) {
            ctx.moveTo(left, at);
            ctx.lineTo(right, at);
          }
          if (at > track.top + 5 && at < track.bottom - 5) ctx.fillText(`${k > 0 ? '+' : k < 0 ? '−' : ''}${Math.abs(k * step)}`, left - 8, at);
        }
        ctx.stroke();
        ctx.strokeStyle = c['--nb-line-strong'];
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(left, Math.round(mid) + 0.5);
        ctx.lineTo(right, Math.round(mid) + 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, track.top, plotW, half * 2);
        ctx.clip();

        // The stretch of signal each recognised movement was judged on.
        for (const m of markers) {
          const until = snap.log.find((e) => e.id === m.id)?.timeMs;
          if (until === undefined || until < start) continue;
          ctx.fillStyle = c[m.kind === 'command' ? '--nb-ok' : '--nb-warn'];
          ctx.globalAlpha = 0.13;
          ctx.fillRect(x(m.timeMs), track.top, x(until) - x(m.timeMs), half * 2);
          ctx.globalAlpha = 1;
        }

        if (p.showThresholds) {
          const t = snap.calibration.thresholds;
          const lines: Array<[number, string]> = [];
          if ((track.keys as readonly string[]).includes('h')) {
            lines.push([t.horizontalRightThresholdUv - t.baselineHorizontalUv, 'right'], [t.horizontalLeftThresholdUv - t.baselineHorizontalUv, 'left']);
          }
          if ((track.keys as readonly string[]).includes('v')) lines.push([t.blinkThresholdUv - t.baselineVerticalUv, 'blink']);
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = c['--nb-warn'];
          ctx.fillStyle = c['--nb-warn'];
          ctx.textAlign = 'right';
          for (const [value, name] of lines) {
            if (Math.abs(value) > scale) continue;
            ctx.beginPath();
            ctx.moveTo(left, y(value));
            ctx.lineTo(right, y(value));
            ctx.stroke();
            // On the inner side of the line, so the name never leaves the plot.
            ctx.textBaseline = value > 0 ? 'top' : 'bottom';
            ctx.fillText(name, right - 6, y(value) + (value > 0 ? 4 : -3));
          }
          ctx.setLineDash([]);
        }

        const line = (key: StripLine, offset: number, color: string, width: number, dash: number[], neon = false) => {
          if (samples.length < 2) return;
          // A visible hole is honest; a line across missing data is not.
          const path = strip.line(key, x(strip.startMs), half / scale, y(-offset));
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineJoin = 'round';
          ctx.setLineDash(dash);
          if (neon) {
            // Two wide, faint strokes under the line. Much cheaper than a blurred shadow.
            ctx.setLineDash([]);
            ctx.lineJoin = 'bevel';
            for (const [extra, alpha] of [[10, 0.12], [4, 0.26]]) {
              ctx.lineWidth = width + extra;
              ctx.globalAlpha = alpha;
              ctx.stroke(path);
            }
            ctx.globalAlpha = 1;
            ctx.lineWidth = width;
            ctx.lineJoin = 'round';
            ctx.setLineDash(dash);
          }
          ctx.stroke(path);
          ctx.setLineDash([]);
        };

        // Names and notes lie under the line, so that they never cover a sample.
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `600 ${12 * k}px "Plus Jakarta Sans", sans-serif`;
        if (track.name) {
          ctx.fillStyle = c[track.keys[0] === 'h' ? '--nb-channel-h' : '--nb-channel-v'];
          ctx.fillRect(left, track.top, 3, 20 * k);
          // A limit at this height must not run through the name.
          ctx.fillStyle = c['--nb-plot'];
          ctx.fillRect(left + 8, track.top + 2 * k, ctx.measureText(track.name).width + 8, 17 * k);
          ctx.fillStyle = c['--nb-ink'];
          ctx.fillText(track.name, left + 12, track.top + 4 * k);
        }
        let above = false;
        let below = false;
        for (const key of track.keys) {
          if (key === 'h' ? p.showHorizontal === false : p.showVertical === false) continue;
          for (const [lo, hi] of p.showRaw ? [reach[key], reach[key === 'h' ? 'rawH' : 'rawV']] : [reach[key]]) {
            above ||= hi > scale;
            below ||= lo < -scale;
          }
        }
        ctx.fillStyle = c['--nb-warn'];
        for (let i = 1; i < samples.length; i++) if (breakBefore(i)) ctx.fillRect((x(samples[i - 1].timeMs) + x(samples[i].timeMs)) / 2 - 1.5, track.top, 3, 7);
        if (above || below) {
          ctx.fillRect(left, track.bottom - 20 * k, 3, 20 * k);
          ctx.fillStyle = c['--nb-ink'];
          ctx.fillText(`Outside the scale${above ? ' ▲' : ''}${below ? ' ▼' : ''}`, left + 12, track.bottom - 16 * k);
        }
        ctx.font = mono;

        for (const key of track.keys) {
          if (key === 'h' ? p.showHorizontal === false : p.showVertical === false) continue;
          const color = c[key === 'h' ? '--nb-channel-h' : '--nb-channel-v'];
          if (p.showRaw) line(key === 'h' ? 'rawH' : 'rawV', snap.source.offset, c['--nb-line-strong'], 1, []);
          // Vertical is dashed when both share one plot, so colour is not the only difference.
          line(key, 0, color, 2, key === 'v' && !p.splitChannels ? [7, 3] : [], glow);
          if (p.showBaseline) line(key === 'h' ? 'baseH' : 'baseV', 0, c['--nb-ink'], 1.25, [2, 4]);
          // The newest sample, like the pen of a chart recorder. Its ring grows with the size of the signal.
          const newest = samples[samples.length - 1];
          if (newest && !held && snap.running) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x(newest.timeMs) - 1, y(newest[key]), 3.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 0.25;
            ctx.beginPath();
            ctx.arc(x(newest.timeMs) - 1, y(newest[key]), 7 + 11 * Math.min(1, Math.abs(newest[key]) / scale), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
        ctx.restore();

      }

      {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let lastRight = -Infinity;
        for (const m of markers) {
          if (m.timeMs < start || m.timeMs > end) continue;
          const at = x(m.timeMs);
          const color = c[m.kind === 'command' ? '--nb-ok' : '--nb-warn'];
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.setLineDash(m.kind === 'command' ? [] : [3, 4]);
          ctx.beginPath();
          ctx.moveTo(at, top);
          ctx.lineTo(at, bottom);
          ctx.stroke();
          ctx.setLineDash([]);
          const text = m.kind === 'command' ? `✓ ${m.label}` : `– ${m.label}`;
          const half = ctx.measureText(text).width / 2 + 7;
          const tx = Math.max(left + half, Math.min(right - half, at));
          if (tx - half > lastRight + 4) {
            // Filled = used, outlined = not used.
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(tx - half, 6, half * 2, 18 * k, 4);
            if (m.kind === 'command') ctx.fill();
            else ctx.stroke();
            ctx.fillStyle = m.kind === 'command' ? c['--nb-surface'] : color;
            ctx.fillText(text, tx, 6.5 + 9 * k);
            lastRight = tx + half;
          }
        }
      }

      ctx.fillStyle = c['--nb-muted'];
      ctx.textBaseline = 'middle';
      for (let n = Math.ceil(backMs / 1000 / secondsPerLabel - 0.001); n * secondsPerLabel <= backMs / 1000 + secs + 0.001; n++) {
        const s = n * secondsPerLabel;
        const at = x(newestMs - s * 1000);
        const text = n === 0 ? (held ? 'frozen' : 'now') : `−${Number(s.toFixed(1))} s`;
        // Names at the edges stay inside.
        const half = ctx.measureText(text).width / 2;
        ctx.textAlign = at + half > right ? 'right' : at - half < left ? 'left' : 'center';
        ctx.fillText(text, at, h - 12 * k);
      }
      ctx.textAlign = 'right';
      ctx.fillText(unit, left - 8, 6.5 + 9 * k);

      if (hoverX.current !== null && samples.length > 0 && hoverX.current >= left && hoverX.current <= right) {
        const t = start + ((hoverX.current - left) / plotW) * windowMs;
        let near = samples[0];
        for (const s of samples) if (Math.abs(s.timeMs - t) < Math.abs(near.timeMs - t)) near = s;
        ctx.strokeStyle = c['--nb-line-strong'];
        ctx.beginPath();
        const nx = x(near.timeMs);
        ctx.moveTo(nx, top);
        ctx.lineTo(nx, bottom);
        ctx.stroke();
        // A ring on the very samples whose values are written below.
        tracks.forEach((track, i) => {
          for (const key of track.keys) {
            if (key === 'h' ? p.showHorizontal === false : p.showVertical === false) continue;
            ctx.fillStyle = c['--nb-surface'];
            ctx.strokeStyle = c[key === 'h' ? '--nb-channel-h' : '--nb-channel-v'];
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(nx, tracksY[i](near[key]), 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        });
        const next = `${((newestMs - near.timeMs) / 1000).toFixed(2)} s ago · H ${near.h.toFixed(0)} · V ${near.v.toFixed(0)} ${unit}`;
        setReadout((prev) => (prev === next ? prev : next));
      }
      cost += (Math.min(40, performance.now() - from) - cost) * 0.1;
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      sight.disconnect();
      size.disconnect();
    };
  }, [engine, theme]);

  // A frozen picture can be dragged along its time, and pinched on a touchpad (or Ctrl and wheel).
  const drag = useRef<{ x: number; back: number } | null>(null);
  const zoomable = props.frozen === true && props.onPart !== undefined;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      const { part, onPart } = latest.current;
      // Without Ctrl the wheel scrolls the page, as everywhere.
      if (!e.ctrlKey || !part || !onPart) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const fromEnd = 1 - Math.min(1, Math.max(0, (e.clientX - r.left - 56) / (r.width - 70)));
      const seconds = part.seconds * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.006);
      onPart(keepPart({ seconds, back: part.back + fromEnd * (part.seconds - keepPart({ seconds, back: 0 }).seconds) }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [zoomable]);

  return (
    <figure className={`nb-scope ${props.fill ? 'flex min-h-0 flex-1 flex-col' : ''}`} data-source={source.kind}>
      {source.kind === 'DISCONNECTED' && (
        <p className="nb-fade absolute inset-x-0 top-[38%] z-10 px-6 text-center text-sm font-semibold">
          No signal. Choose a source under Device.
        </p>
      )}
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        data-testid={testId}
        className={`nb-scope-picture block w-full ${props.fill ? 'flex-auto' : ''}`}
        // Never taller than the window, so the whole time axis fits on a phone held sideways.
        style={{ height: `min(${height}px, max(200px, calc(100dvh - 7rem)))`, touchAction: 'pan-y', cursor: zoomable ? 'grab' : undefined }}
        onPointerDown={(e) => {
          if (zoomable && props.part) {
            drag.current = { x: e.clientX, back: props.part.back };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          // A tap reads the value there and leaves it on. A second tap at the same place ends it.
          const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
          if (e.pointerType === 'mouse') return;
          if (hoverX.current !== null && Math.abs(hoverX.current - at) < 22) endReading();
          else hoverX.current = at;
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerMove={(e) => {
          const { part, onPart } = latest.current;
          if (drag.current && part && onPart && Math.abs(e.clientX - drag.current.x) > 3) {
            const perPixel = part.seconds / Math.max(1, e.currentTarget.clientWidth - 70);
            onPart(keepPart({ seconds: part.seconds, back: drag.current.back + (e.clientX - drag.current.x) * perPixel }));
          }
          if (e.pointerType === 'mouse' || hoverX.current !== null) hoverX.current = e.clientX - e.currentTarget.getBoundingClientRect().left;
        }}
        onPointerCancel={() => {
          drag.current = null;
          endReading();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') endReading();
        }}
      />
      <figcaption
        className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3.5 py-2 text-xs"
        style={{ borderColor: 'var(--nb-line)', color: 'var(--nb-muted)' }}
      >
        <LegendLine color="var(--nb-channel-h)" text="Horizontal (left / right)" />
        <LegendLine color="var(--nb-channel-v)" text="Vertical (blinks)" dashed={!props.splitChannels} />
        {props.showBaseline && <LegendLine color="var(--nb-ink)" text="Resting level" dashed />}
        {props.showRaw && <LegendLine color="var(--nb-line-strong)" text="Unfiltered input" />}
        <span className="ml-auto font-mono tabular-nums max-sm:ml-0 max-sm:w-full">
          {readout ?? `${SOURCE_TEXT[source.kind]}${source.kind === 'DISCONNECTED' ? '' : ` · ${source.sampleRateHz} Hz${running ? '' : ' · paused'}`}`}
        </span>
      </figcaption>
    </figure>
  );
}

function LegendLine({ color, text, dashed }: { color: string; text: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="20" height="6" aria-hidden="true">
        <line x1="0" x2="20" y1="3" y2="3" stroke={color} strokeWidth="2.5" strokeDasharray={dashed ? '6 3' : undefined} />
      </svg>
      {text}
    </span>
  );
}
