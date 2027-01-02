import { useEffect, useRef } from 'react';
import { useEngine } from '../engine/react';
import { prefersCalm } from '../motion';

const TRAIL_MS = 1200;

/**
 * Both channels against each other: horizontal to the side, vertical upwards, with the detection
 * limits as a frame and one level bar for each channel. Only samples from the engine are drawn.
 */
export function ChannelScope({ theme, label }: { theme: string; label: string }) {
  const engine = useEngine();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const calm = prefersCalm();
    let color: Record<string, string> | null = null;
    let scale = 200;
    let k = 1;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < (calm ? 500 : 30)) return;
      last = now;
      if (!color) {
        const style = getComputedStyle(canvas);
        color = Object.fromEntries(['ink', 'muted', 'line', 'line-strong', 'sunken', 'warn', 'channel-h', 'channel-v'].map((n) => [n, style.getPropertyValue(`--nb-${n}`).trim()]));
        k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
      }
      const c = color;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w < 60 || h < 60) return;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const samples = engine.recent(TRAIL_MS);
      const t = engine.getSnapshot().calibration.thresholds;
      const right = t.horizontalRightThresholdUv - t.baselineHorizontalUv;
      const left = t.horizontalLeftThresholdUv - t.baselineHorizontalUv;
      const blink = t.blinkThresholdUv - t.baselineVerticalUv;
      let peak = Math.max(60, Math.abs(right), Math.abs(left), Math.abs(blink));
      for (const s of samples) peak = Math.max(peak, Math.abs(s.h), Math.abs(s.v));
      scale = peak * 1.15 > scale ? peak * 1.15 : scale + (peak * 1.15 - scale) * 0.05;

      const r = Math.min(w - 120 * k, h - 60 * k) / 2;
      const cx = w / 2;
      const cy = (h - 16 * k) / 2;
      const X = (v: number) => cx + (v / scale) * r;
      const Y = (v: number) => cy - (v / scale) * r;

      ctx.lineWidth = 1;
      ctx.strokeStyle = c['line'];
      for (const part of [1 / 3, 2 / 3, 1]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * part, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = c['line-strong'];
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = c['warn'];
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (const v of [right, left]) {
        ctx.moveTo(X(v), cy - r * 0.8);
        ctx.lineTo(X(v), cy + r * 0.8);
      }
      ctx.moveTo(cx - r * 0.8, Y(blink));
      ctx.lineTo(cx + r * 0.8, Y(blink));
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = c['muted'];
      ctx.font = `${12 * k}px "Plus Jakarta Sans", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText('left', cx - r - 8, cy);
      ctx.textAlign = 'left';
      ctx.fillText('right', cx + r + 8, cy);

      const newest = samples[samples.length - 1];
      // The path of the last moments, fading with age. Eight pieces are enough for the eye.
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = c['channel-h'];
      const piece = Math.ceil(samples.length / 8);
      for (let p = 0; piece > 0 && p < 8; p++) {
        ctx.globalAlpha = 0.08 + (p / 7) * 0.8;
        ctx.beginPath();
        samples.slice(p * piece, (p + 1) * piece + 1).forEach((s, i) => (i ? ctx.lineTo(X(s.h), Y(s.v)) : ctx.moveTo(X(s.h), Y(s.v))));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (newest) {
        const strength = Math.min(1, Math.hypot(newest.h, newest.v) / scale);
        ctx.fillStyle = c['channel-h'];
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(X(newest.h), Y(newest.v), 9 + strength * 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = c['ink'];
        ctx.beginPath();
        ctx.arc(X(newest.h), Y(newest.v), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // One bar for each channel, from the middle to the present value.
      const bar = (name: string, x: number, y: number, size: number, upright: boolean, value: number) => {
        ctx.fillStyle = c['sunken'];
        if (upright) ctx.fillRect(x, y - size, 6, size * 2);
        else ctx.fillRect(x - size, y, size * 2, 6);
        ctx.fillStyle = c[name];
        const part = Math.max(-1, Math.min(1, value / scale)) * size;
        if (upright) ctx.fillRect(x, part > 0 ? y - part : y, 6, Math.abs(part));
        else ctx.fillRect(part > 0 ? x : x + part, y, Math.abs(part), 6);
      };
      bar('channel-h', cx, h - 10, r, false, newest?.h ?? 0);
      bar('channel-v', w - 8, cy, r, true, newest?.v ?? 0);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [engine, theme]);

  return <canvas ref={ref} role="img" aria-label={label} data-testid="channel-scope" className="block h-64 w-full" />;
}
