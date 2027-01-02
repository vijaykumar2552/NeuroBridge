import { useEffect, useRef, useState } from 'react';
import { PeakHold } from '../../dsp/peakHold';
import { EEG_RANGES, RangeId, amplitudeOf } from '../../dsp/spectrum';
import { Brush, decimals, drawGroundWord, inputColor, mono, niceStep, numberText, sans, strokeLine, useBrush, useFadingPicture } from './canvasKit';
import { Analysis } from './useAnalysis';

export type SpectrumScale = 'amplitude' | 'density';

/** 10·log₁₀ of the density. The floor keeps a silent signal on the paper. */
const toDb = (density: number) => 10 * Math.log10(Math.max(density, 1e-12));

/**
 * The lines of the spectrum, joined by straight strokes. Each line sits at k·Δf and has exactly the calculated
 * height; only the scale of the axis moves smoothly.
 */
export function SpectrumPlot({ result, scale, lowHz, topHz, thresholdDb, unit, input, highlight, theme, label, height, fill, hold, sameAs, source, word }: {
  result: Analysis | null;
  scale: SpectrumScale;
  lowHz: number;
  topHz: number;
  thresholdDb: number;
  unit: string;
  input: number;
  highlight: RangeId | null;
  theme: string;
  label: string;
  height: number;
  fill?: boolean;
  /** Also draw the highest value that every line has had since this was switched on. */
  hold: boolean;
  /** Changes with anything that makes older results incomparable. The highest values then start again. */
  sameAs: string;
  source: string;
  /** What stands behind the lines when the signal is not measured now. */
  word: string;
}) {
  const pointer = useRef<number | null>(null);
  const plot = useRef({ left: 0, right: 1 });
  const axis = useRef<{ lo: number; hi: number } | null>(null);
  const drawnFor = useRef<unknown[]>([]);
  const [reading, setReading] = useState<{ k: number; x: number } | null>(null);
  const highest = useRef(new PeakHold());
  useEffect(() => {
    if (!hold) highest.current.clear();
    else if (result) highest.current.add(sameAs, { amplitude: result.amplitude, density: result.spectrum.density });
  }, [hold, result, sameAs]);
  useEffect(() => {
    axis.current = null;
    drawnFor.current = [];
  }, [scale, unit, input, lowHz, topHz, thresholdDb, theme]);

  const paint = ({ ctx, w, h, color, k, glow, calm }: Brush) => {
    const values = result ? (scale === 'amplitude' ? result.amplitude : result.spectrum.density) : null;
    const df = result?.spectrum.resolutionHz ?? 1;
    const valueAt = (line: number) => (scale === 'amplitude' ? values![line] : toDb(values![line]));
    const held = hold && values && highest.current.fits(sameAs, values.length) ? highest.current[scale] : null;
    const heldAt = (line: number) => (scale === 'amplitude' ? held![line] : toDb(held![line]));
    // Line 0 is what is left of the resting level after it was removed. It carries no information.
    const firstLine = Math.max(1, Math.ceil(lowHz / df - 1e-9));
    const lastLine = values ? Math.min(values.length - 1, Math.floor(topHz / df + 1e-9)) : 0;

    // The axis goes after the values. Growing is immediate, so that no line is ever cut off.
    let settled = true;
    if (values) {
      let hi = -Infinity;
      for (let i = firstLine; i <= lastLine; i++) hi = Math.max(hi, valueAt(i), held ? heldAt(i) : -Infinity);
      const least = scale === 'amplitude' ? 0.01 : -110;
      const target = scale === 'amplitude' ? { lo: 0, hi: Math.max(least, hi * 1.12) } : { lo: Math.max(least, hi) + 6 - 80, hi: Math.max(least, hi) + 6 };
      const a = axis.current;
      if (!a || calm || target.hi >= a.hi) axis.current = target;
      else {
        const hiNow = a.hi + (target.hi - a.hi) * 0.05;
        settled = Math.abs(hiNow - target.hi) < Math.abs(target.hi) * 0.002;
        axis.current = settled ? target : { lo: scale === 'amplitude' ? 0 : hiNow - 80, hi: hiNow };
      }
    }
    const seen = [w, h, k, result, pointer.current, highlight, glow, axis.current?.hi, held && highest.current.results];
    if (seen.every((v, i) => v === drawnFor.current[i])) return;
    drawnFor.current = seen;

    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    ctx.font = mono(k);
    const left = Math.ceil((w < 480 ? 50 : 62) * k);
    const right = w - 14;
    const top = 30 * k;
    const bottom = h - 26 * k;
    plot.current = { left, right };
    const plotW = right - left;
    if (plotW < 40) return;
    const spanHz = topHz - lowHz;
    const x = (hz: number) => left + ((hz - lowHz) / spanHz) * plotW;
    ctx.fillStyle = color('--nb-plot');
    ctx.fillRect(left, top, plotW, bottom - top);
    drawGroundWord(ctx, word, color, { left, top, w: plotW, h: bottom - top });

    // The five ranges, named above the plot.
    const strong = document.documentElement.dataset.contrast === 'high';
    EEG_RANGES.forEach((r, i) => {
      const inside = (hz: number) => x(Math.min(topHz, Math.max(lowHz, hz)));
      const a = inside(r.low);
      const b = inside(r.high);
      if (b - a < 1) return;
      const chosen = highlight === r.id;
      ctx.fillStyle = color(chosen ? inputColor(input) : '--nb-line');
      ctx.globalAlpha = chosen ? 0.22 : (i % 2 ? 0.12 : 0.34) * (strong ? 0.35 : 1);
      ctx.fillRect(a, top, b - a, bottom - top);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color(chosen ? '--nb-ink' : '--nb-muted');
      ctx.font = chosen ? sans(k) : mono(k);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (ctx.measureText(r.name).width < b - a - 4) ctx.fillText(r.name, (a + b) / 2, top - 12 * k);
      else if (ctx.measureText(r.name[0]).width < b - a - 2) ctx.fillText(r.name[0], (a + b) / 2, top - 12 * k);
    });

    ctx.font = mono(k);
    ctx.lineWidth = 1;
    const hzStep = niceStep((spanHz * 52 * k) / plotW);
    ctx.strokeStyle = color('--nb-line');
    ctx.fillStyle = color('--nb-muted');
    ctx.textBaseline = 'middle';
    for (let n = Math.ceil(lowHz / hzStep - 1e-9); n * hzStep <= topHz + 1e-9; n++) {
      const at = x(n * hzStep);
      ctx.beginPath();
      ctx.moveTo(at, top);
      ctx.lineTo(at, bottom);
      ctx.stroke();
      const text = `${(n * hzStep).toFixed(decimals(hzStep))}${n === 0 ? '' : ' Hz'}`;
      const half = ctx.measureText(text).width / 2;
      ctx.textAlign = at + half > w ? 'right' : 'center';
      ctx.fillText(text, Math.min(at, w - 2), h - 12 * k);
    }

    const a = axis.current;
    if (!values || !a) {
      setReading((r) => (r === null ? r : null));
      return;
    }
    const y = (v: number) => bottom - ((v - a.lo) / (a.hi - a.lo)) * (bottom - top);
    const step = niceStep((a.hi - a.lo) / Math.max(2, Math.floor((bottom - top) / (38 * k))));
    for (let n = Math.ceil(a.lo / step - 1e-9); n * step <= a.hi; n++) {
      const at = Math.round(y(n * step)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(left, at);
      ctx.lineTo(right, at);
      ctx.stroke();
      ctx.textAlign = 'right';
      const v = n * step;
      if (at > top + 4) ctx.fillText(`${v < 0 ? '−' : ''}${Math.abs(v).toFixed(decimals(step))}`, left - 7, at);
    }

    const own = color(inputColor(input));
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top - 2, plotW + 1, bottom - top + 2);
    ctx.clip();
    // What lies below the scale leaves the picture. A line along its edge would look like a value.
    const line = new Path2D();
    for (let i = firstLine; i <= lastLine; i++) line.lineTo(x(i * df), y(valueAt(i)));
    const area = new Path2D(line);
    area.lineTo(x(lastLine * df), bottom);
    area.lineTo(x(firstLine * df), bottom);
    area.closePath();
    const shade = ctx.createLinearGradient(0, top, 0, bottom);
    shade.addColorStop(0, `${own}99`);
    shade.addColorStop(1, `${own}0d`);
    ctx.fillStyle = shade;
    ctx.fill(area);
    if (held) {
      const crest = new Path2D();
      for (let i = firstLine; i <= lastLine; i++) crest.lineTo(x(i * df), y(heldAt(i)));
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.72;
      strokeLine(ctx, color('--nb-ink'), 1.1, false, crest);
      ctx.globalAlpha = 1;
    }
    strokeLine(ctx, own, 1.75, glow, line);
    if (x(df) - x(0) >= 7) {
      ctx.fillStyle = own;
      for (let i = firstLine; i <= lastLine; i++) {
        ctx.beginPath();
        ctx.arc(x(i * df), y(valueAt(i)), 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    const { floor, peaks } = result!.search;
    if (floor !== null && floor > 0) {
      const limit = floor * 10 ** (thresholdDb / 10);
      const at = y(scale === 'amplitude' ? amplitudeOf(result!.spectrum, limit) : toDb(limit));
      if (at > top && at < bottom) {
        ctx.strokeStyle = color('--nb-ink');
        ctx.globalAlpha = 0.7;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(left, at);
        ctx.lineTo(right, at);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        const text = `${thresholdDb} dB above noise`;
        ctx.font = mono(k);
        ctx.textAlign = 'right';
        const wide = ctx.measureText(text).width;
        ctx.fillStyle = color('--nb-plot');
        ctx.globalAlpha = 0.85;
        ctx.fillRect(right - wide - 10, at - 17 * k, wide + 6, 15 * k);
        ctx.globalAlpha = 1;
        ctx.fillStyle = color('--nb-ink');
        ctx.fillText(text, right - 7, at - 9 * k);
      }
    }

    // The others of the list below the plot, by their number there.
    ctx.font = mono(k, 600);
    ctx.textAlign = 'center';
    peaks.slice(1).forEach((p, i) => {
      const at = x(p.frequencyHz);
      const up = Math.max(top + 14 * k, y(valueAt(p.line)) - 14 * k);
      ctx.beginPath();
      ctx.arc(at, up, 9 * k, 0, Math.PI * 2);
      ctx.fillStyle = color('--nb-surface');
      ctx.strokeStyle = own;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color('--nb-ink');
      ctx.fillText(String(i + 2), at, up + 0.5 * k);
    });

    const peak = result!.peak;
    if (peak) {
      const at = x(peak.frequencyHz);
      const up = y(valueAt(peak.line));
      const text = `Peak ${peak.frequencyHz.toFixed(1)} Hz`;
      ctx.font = sans(k);
      const wide = ctx.measureText(text).width + 14;
      const boxX = at + 10 + wide <= right ? at + 10 : Math.max(left, at - 10 - wide);
      const boxY = Math.max(top + 4, up - 12 * k);
      ctx.fillStyle = color('--nb-surface');
      ctx.strokeStyle = own;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, wide, 22 * k, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color('--nb-ink');
      ctx.textAlign = 'left';
      ctx.fillText(text, boxX + 7, boxY + 11.5 * k);
      ctx.fillStyle = own;
      ctx.beginPath();
      ctx.arc(at, up, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = pointer.current;
    if (px !== null) {
      const at = Math.min(lastLine, Math.max(firstLine, Math.round((lowHz + ((px - left) / plotW) * spanHz) / df)));
      ctx.strokeStyle = color('--nb-line-strong');
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x(at * df), top);
      ctx.lineTo(x(at * df), bottom);
      ctx.stroke();
      ctx.fillStyle = color('--nb-surface');
      ctx.strokeStyle = own;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x(at * df), Math.min(bottom, y(valueAt(at))), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const next = { k: at, x: x(at * df) };
      setReading((r) => (r && r.k === next.k && r.x === next.x ? r : next));
    } else setReading((r) => (r === null ? r : null));
  };
  const canvas = useBrush(theme, paint);
  useFadingPicture(canvas, [theme, scale, input, lowHz, topHz, hold].join('|'));

  const lines = result?.amplitude;
  const read = reading && result && lines && reading.k < lines.length ? { hz: reading.k * result.spectrum.resolutionHz, amplitude: lines[reading.k], density: result.spectrum.density[reading.k], x: reading.x } : null;
  // The newest result joins the highest values right after this. Until then it may be above them.
  const heldThere = read && reading && hold ? Math.max(read.amplitude, highest.current.fits(sameAs, lines!.length) ? highest.current.amplitude[reading.k] : 0) : null;
  const end = () => (pointer.current = null);
  const move = (by: number) => {
    const { left, right } = plot.current;
    const perLine = result ? ((right - left) * result.spectrum.resolutionHz) / (topHz - lowHz) : 1;
    pointer.current = Math.min(right, Math.max(left, (pointer.current ?? left) + by * perLine));
  };
  return (
    // It takes the height that is left in the card, so that two cards side by side end at the same line.
    <div className={`nb-scope flex flex-1 flex-col ${fill ? 'min-h-0' : ''}`} data-source={source} data-held={hold}>
      <canvas ref={canvas} role="img" aria-label={label} data-testid="spectrum" className={`nb-scope-picture block w-full flex-auto ${fill ? 'min-h-0' : ''}`} style={{ height: fill ? 0 : height }} />
      <div
        role="slider"
        tabIndex={0}
        aria-label="Read the spectrum at one frequency"
        aria-valuemin={lowHz}
        aria-valuemax={topHz}
        aria-valuenow={read ? Number(read.hz.toFixed(2)) : lowHz}
        aria-valuetext={read ? `${read.hz.toFixed(2)} hertz: amplitude ${numberText(read.amplitude)} ${unit}, power density ${numberText(read.density)} ${unit}² per hertz${heldThere === null ? '' : `, highest amplitude ${numberText(heldThere)} ${unit}`}` : 'Nothing read yet'}
        className="absolute inset-0 cursor-crosshair rounded-xl"
        style={{ touchAction: 'pan-y' }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || pointer.current !== null) pointer.current = e.clientX - e.currentTarget.getBoundingClientRect().left;
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
          pointer.current = pointer.current !== null && Math.abs(pointer.current - at) < 22 ? null : at;
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && end()}
        onPointerCancel={end}
        onBlur={end}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 1;
          if (e.key === 'ArrowLeft') move(-step);
          else if (e.key === 'ArrowRight') move(step);
          else if (e.key === 'Escape' && pointer.current !== null) end();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {read && (
        <div aria-hidden="true" data-testid="spectrum-reading" className="nb-reading" style={read.x > (plot.current.left + plot.current.right) / 2 ? { left: plot.current.left + 8, top: 40 } : { right: 20, top: 40 }}>
          <p className="font-semibold">{read.hz.toFixed(2)} Hz</p>
          <p>
            {numberText(read.amplitude)} {unit}
          </p>
          <p>
            {numberText(read.density)} {unit}²/Hz
          </p>
          {heldThere !== null && (
            <p>
              highest {numberText(heldThere)} {unit}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
