import { useEffect, useRef, useState } from 'react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { PipelineSample } from '../engine/types';
import { SOURCE_TEXT } from './ui';

interface EogWaveformCanvasProps {
  /** Changes when colours change, so they are read again. */
  theme: string;
  /** Stops the picture for a closer look. The signal itself keeps running. */
  frozen?: boolean;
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
  label: string;
  testId?: string;
}

const COLORS = ['--nb-surface', '--nb-sunken', '--nb-line', '--nb-line-strong', '--nb-grid', '--nb-ink', '--nb-muted', '--nb-accent', '--nb-warn', '--nb-bad', '--nb-channel-h', '--nb-channel-v'] as const;
type Palette = Record<(typeof COLORS)[number], string>;

/** Axis steps people can read: 1, 2 or 5 times a power of ten, at most three on each side of zero. */
function readableStep(range: number): number {
  const power = 10 ** Math.floor(Math.log10(range / 2));
  return [1, 2, 5, 10].map((m) => m * power).find((step) => range / step <= 3) ?? range;
}

/** Draws what is in the engine's buffer. It never generates or alters samples. */
export function EogWaveformCanvas(props: EogWaveformCanvasProps) {
  const { theme, height = 260, label, testId = 'eog-waveform' } = props;
  const engine = useEngine();
  const { source, running } = useEngineSnapshot();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverX = useRef<number | null>(null);
  const [readout, setReadout] = useState<string | null>(null);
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
    let lastDraw = 0;
    let held: PipelineSample[] | null = null;
    let scale = 200;
    // Text follows the text size chosen by the person. 12 px is the smallest.
    let k = 1;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Reduced motion: update twice a second instead of scrolling smoothly.
      if (calm && now - lastDraw < 500) return;
      lastDraw = now;
      if (!palette) {
        const style = getComputedStyle(canvas);
        k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
        palette = Object.fromEntries(COLORS.map((n) => [n, style.getPropertyValue(n).trim()])) as Palette;
      }
      const c = palette;
      const p = latest.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const windowMs = (p.timeWindowSec ?? 5) * 1000;
      if (!p.frozen) held = null;
      else if (!held) held = engine.recent(15000);
      const snap = engine.getSnapshot();
      const all = held ?? engine.recent(windowMs + 100);
      const end = all[all.length - 1]?.timeMs ?? 0;
      const start = end - windowMs;
      const samples = all.filter((s) => s.timeMs >= start);
      const unit = snap.source.unit === 'uV' ? 'µV' : 'counts';

      if (p.amplitude === 'auto' || p.amplitude === undefined) {
        let peak = 60;
        // Limits that are switched on stay in view, which also keeps the scale calm at rest.
        if (p.showThresholds) {
          const t = snap.calibration.thresholds;
          if (p.showHorizontal !== false) peak = Math.max(peak, Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv), Math.abs(t.horizontalLeftThresholdUv - t.baselineHorizontalUv));
          if (p.showVertical !== false) peak = Math.max(peak, Math.abs(t.blinkThresholdUv - t.baselineVerticalUv));
        }
        for (const s of samples) peak = Math.max(peak, Math.abs(s.h), Math.abs(s.v));
        const target = peak * 1.15;
        // Grow at once so nothing is cut off, shrink slowly so the scale stays readable.
        scale = target > scale ? target : scale + (target - scale) * 0.03;
      } else scale = p.amplitude;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = c['--nb-surface'];
      ctx.fillRect(0, 0, w, h);
      const mono = `${12 * k}px "IBM Plex Mono", monospace`;
      ctx.font = mono;
      const left = Math.ceil(Math.max(w < 480 ? 42 * k : 56 * k, ctx.measureText(unit).width + 10));
      const right = w - (w < 480 ? 8 : 14);
      const top = 12 + 18 * k;
      const bottom = h - 26 * k;
      const plotW = right - left;
      if (plotW < 40) return;
      const x = (t: number) => left + ((t - start) / windowMs) * plotW;

      const tracks = p.splitChannels
        ? [
            { name: 'Horizontal', keys: ['h'] as const, top, bottom: (top + bottom) / 2 - 7 },
            { name: 'Vertical', keys: ['v'] as const, top: (top + bottom) / 2 + 7, bottom },
          ]
        : [{ name: '', keys: ['h', 'v'] as const, top, bottom }];

      const secs = windowMs / 1000;
      // As many time labels as fit next to each other.
      const secondsPerLabel = [1, 2, 5].find((s) => (secs <= 6 || s > 1) && (plotW / secs) * s >= 52 * k) ?? 5;
      const minor = secs > 6 ? 0.5 : 0.2;
      const markers = p.showMarkers === false ? [] : engine.markers.filter((m) => m.kind !== 'injected' && m.timeMs >= start - windowMs && m.timeMs <= end);
      for (const track of tracks) {
        const mid = (track.top + track.bottom) / 2;
        const half = (track.bottom - track.top) / 2;
        const y = (v: number) => mid - (Math.max(-scale, Math.min(scale, v)) / scale) * half;
        ctx.fillStyle = c['--nb-sunken'];
        ctx.fillRect(left, track.top, plotW, half * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = c['--nb-grid'];
        ctx.beginPath();
        for (let k = 1; k * minor < secs - 0.01; k++) {
          const at = Math.round(right - ((k * minor) / secs) * plotW) + 0.5;
          ctx.moveTo(at, track.top);
          ctx.lineTo(at, track.bottom);
        }
        ctx.stroke();
        ctx.strokeStyle = c['--nb-line'];
        ctx.beginPath();
        for (let sec = 1; sec < secs; sec++) {
          const at = Math.round(right - (sec / secs) * plotW) + 0.5;
          ctx.moveTo(at, track.top);
          ctx.lineTo(at, track.bottom);
        }
        ctx.stroke();
        ctx.fillStyle = c['--nb-muted'];
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const step = readableStep(scale);
        for (let k = -Math.floor(scale / step); k * step <= scale; k++) {
          const at = Math.round(y(k * step)) + 0.5;
          ctx.strokeStyle = c[k === 0 ? '--nb-line-strong' : '--nb-line'];
          ctx.globalAlpha = k === 0 ? 0.7 : 1;
          ctx.beginPath();
          ctx.moveTo(left, at);
          ctx.lineTo(right, at);
          ctx.stroke();
          ctx.globalAlpha = 1;
          if (at > track.top + 5 && at < track.bottom - 5) ctx.fillText(`${k > 0 ? '+' : k < 0 ? '−' : ''}${Math.abs(k * step)}`, left - 8, at);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, track.top, plotW, half * 2);
        ctx.clip();

        // The stretch of signal each recognised movement was judged on.
        for (const m of markers) {
          const until = snap.log.find((e) => e.id === m.id)?.timeMs;
          if (until === undefined || until < start) continue;
          ctx.fillStyle = c[m.kind === 'command' ? '--nb-accent' : '--nb-warn'];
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

        const line = (pick: (s: PipelineSample) => number, color: string, width: number, dash: number[]) => {
          if (samples.length < 2) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineJoin = 'round';
          ctx.setLineDash(dash);
          ctx.beginPath();
          const perPixel = samples.length / plotW;
          if (perPixel <= 2) {
            samples.forEach((s, i) => {
              const px = x(s.timeMs);
              // A visible hole is honest; a line across missing data is not.
              if (i === 0 || s.timeMs - samples[i - 1].timeMs > 40) ctx.moveTo(px, y(pick(s)));
              else ctx.lineTo(px, y(pick(s)));
            });
          } else {
            // More samples than pixels: draw the range of each column so peaks survive.
            const step = Math.ceil(perPixel);
            for (let i = 0; i < samples.length; i += step) {
              let lo = Infinity;
              let hi = -Infinity;
              for (let k = i; k < Math.min(i + step, samples.length); k++) {
                const v = pick(samples[k]);
                if (v < lo) lo = v;
                if (v > hi) hi = v;
              }
              const px = x(samples[i].timeMs);
              if (i === 0) ctx.moveTo(px, y(lo));
              ctx.lineTo(px, y(lo));
              ctx.lineTo(px, y(hi));
            }
          }
          ctx.stroke();
          ctx.setLineDash([]);
        };

        for (const key of track.keys) {
          if (key === 'h' ? p.showHorizontal === false : p.showVertical === false) continue;
          const color = c[key === 'h' ? '--nb-channel-h' : '--nb-channel-v'];
          if (p.showRaw) line((s) => (key === 'h' ? s.rawH : s.rawV) - snap.source.offset, c['--nb-line-strong'], 1, []);
          // Vertical is dashed when both share one plot, so colour is not the only difference.
          line((s) => s[key], color, 1.75, key === 'v' && !p.splitChannels ? [7, 3] : []);
          if (p.showBaseline) line((s) => (key === 'h' ? s.baseH : s.baseV), c['--nb-ink'], 1.25, [2, 4]);
          // The newest sample, like the pen of a chart recorder.
          const newest = samples[samples.length - 1];
          if (newest && !held && snap.running) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x(newest.timeMs) - 1, y(newest[key]), 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        if (track.name) {
          ctx.fillStyle = c['--nb-ink'];
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = `600 ${12 * k}px "Plus Jakarta Sans", sans-serif`;
          const width = ctx.measureText(track.name).width;
          ctx.fillStyle = c['--nb-surface'];
          ctx.fillRect(left, track.top, width + 22, 20 * k);
          ctx.fillStyle = c[track.keys[0] === 'h' ? '--nb-channel-h' : '--nb-channel-v'];
          ctx.fillRect(left, track.top, 3, 20 * k);
          ctx.fillStyle = c['--nb-ink'];
          ctx.fillText(track.name, left + 12, track.top + 4 * k);
          ctx.font = mono;
        }
      }

      {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let lastRight = -Infinity;
        for (const m of markers) {
          if (m.timeMs < start) continue;
          const at = x(m.timeMs);
          const color = c[m.kind === 'command' ? '--nb-accent' : '--nb-warn'];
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
      for (let s = 0; s <= secs; s += secondsPerLabel) {
        ctx.textAlign = s === 0 ? 'right' : s === secs ? 'left' : 'center';
        ctx.fillText(s === 0 ? (held ? 'frozen' : 'now') : `−${s} s`, right - (s / secs) * plotW, h - 12 * k);
      }
      ctx.textAlign = 'right';
      ctx.fillText(unit, left - 8, 6.5 + 9 * k);

      if (hoverX.current !== null && samples.length > 0 && hoverX.current >= left && hoverX.current <= right) {
        const t = start + ((hoverX.current - left) / plotW) * windowMs;
        let near = samples[0];
        for (const s of samples) if (Math.abs(s.timeMs - t) < Math.abs(near.timeMs - t)) near = s;
        ctx.strokeStyle = c['--nb-line-strong'];
        ctx.beginPath();
        ctx.moveTo(hoverX.current, top);
        ctx.lineTo(hoverX.current, bottom);
        ctx.stroke();
        const next = `${((end - near.timeMs) / 1000).toFixed(2)} s ago · H ${near.h.toFixed(0)} · V ${near.v.toFixed(0)} ${unit}`;
        setReadout((prev) => (prev === next ? prev : next));
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [engine, theme]);

  return (
    <figure className="relative overflow-hidden rounded-[10px] border" style={{ borderColor: 'var(--nb-line)', background: 'var(--nb-surface)' }}>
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
        className="block w-full"
        // Never taller than the window, so the whole time axis fits on a phone held sideways.
        style={{ height: `min(${height}px, max(200px, calc(100dvh - 7rem)))`, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          // A tap reads the value there and leaves it on. A second tap at the same place ends it.
          const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
          if (e.pointerType === 'mouse') return;
          if (hoverX.current !== null && Math.abs(hoverX.current - at) < 22) endReading();
          else hoverX.current = at;
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || hoverX.current !== null) hoverX.current = e.clientX - e.currentTarget.getBoundingClientRect().left;
        }}
        onPointerCancel={endReading}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') endReading();
        }}
      />
      <figcaption
        className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5 text-xs"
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
