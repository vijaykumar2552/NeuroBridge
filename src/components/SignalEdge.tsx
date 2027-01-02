import { useEffect, useRef } from 'react';
import { useEngine } from '../engine/react';
import { beat, prefersCalm } from '../motion';

const SPAN_MS = 4000;

/**
 * The newest seconds of both channels as a thin line along the edge of the bar: on every screen one sees whether a
 * signal arrives and that an eye movement reached the app. Drawn from the engine's buffer, 20 times a second at most
 * and only when a new sample arrived. Not shown with reduced motion; the words in the bar say the same.
 */
export function SignalEdge({ theme }: { theme: string }) {
  const engine = useEngine();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let colors: [string, string] | null = null;
    let frame = 0;
    let last = -1000;
    let newest = NaN;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (beat(now) === beat(last)) return;
      last = now;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const samples = engine.recent(SPAN_MS);
      const end = samples[samples.length - 1]?.timeMs ?? -1;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const fits = canvas.width === Math.round(w * dpr) && canvas.height === Math.round(h * dpr);
      if (end === newest && fits) return;
      newest = end;
      if (!fits) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      if (!colors) {
        const style = getComputedStyle(canvas);
        colors = [style.getPropertyValue('--nb-channel-h').trim(), style.getPropertyValue('--nb-channel-v').trim()];
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (samples.length < 2) return;
      // The detection limit reaches the upper edge, so a recognised movement always stands out.
      const t = engine.getSnapshot().calibration.thresholds;
      const reach = {
        h: Math.max(Math.abs(t.horizontalLeftThresholdUv - t.baselineHorizontalUv), Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv), 1),
        v: Math.max(Math.abs(t.blinkThresholdUv - t.baselineVerticalUv), 1),
      };
      const step = Math.max(1, Math.floor(samples.length / w));
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      (['h', 'v'] as const).forEach((key, i) => {
        ctx.strokeStyle = colors![i];
        ctx.beginPath();
        for (let n = 0; n < samples.length; n += step) {
          const x = w - ((end - samples[n].timeMs) / SPAN_MS) * w;
          const y = h / 2 - Math.max(-1, Math.min(1, samples[n][key] / reach[key])) * (h / 2 - 1);
          if (n === 0 || samples[n].timeMs - samples[n - step].timeMs > 60) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
      // It comes out of nothing at the left. Drawn here and not as a mask, which the browser would apply to every picture.
      const fade = ctx.createLinearGradient(0, 0, w * 0.22, 0);
      fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
      fade.addColorStop(1, '#000');
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [engine, theme]);
  if (prefersCalm()) return null;
  return <canvas ref={ref} role="img" aria-label="Eye signal of the last four seconds" data-testid="signal-edge" className="nb-signal-edge" />;
}
