import { useEffect, useRef, useState } from 'react';
import { inputName } from '../../dsp/signalView';
import { useEngineSnapshot } from '../../engine/react';
import { Brush, clockText, decimals, drawGroundWord, groundWord, inputColor, mono, niceStep, plotEdges, sans, strokeLine, unitText, useBrush, useFadingPicture } from './canvasKit';
import { trace } from './trace';
import { useSignalView } from './useSignalView';

interface Reading {
  x: number;
  timeMs: number;
  values: Array<{ input: number; of: 'raw' | 'filtered'; value: number }>;
}
export type ScopeKind = 'raw' | 'filtered' | 'combined';
const KIND_WORDS: Record<ScopeKind, string> = { raw: 'raw', filtered: 'filtered', combined: 'raw and filtered' };
/** Pictures drawn in the last second, by any of the waveforms. Not to be confused with samples per second. */
export const drawing = { perSecond: 0 };

/** Limits of one lane on screen. They follow the signal, they never change it. */
interface Lane {
  lo: number;
  hi: number;
}

const LANE_MIN = 128;
const samples = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'sample' : 'samples'}`;

/**
 * One lane for every input, drawn from the samples as they were received or from their filtered copy. Between two
 * samples there is a straight line; across missing samples there is none.
 *
 * `combined` lays both over each other. The received signal then moves up or down as a whole, by one number that is
 * written in the lane, so that both rest on the same line. Its shape and the values read from it stay as received.
 */
export function WaveScope({ kind, inputs, theme, label, testId, height, fill = false, together = false, movements = false, colorOf = inputColor }: {
  kind: ScopeKind;
  inputs: readonly number[];
  theme: string;
  label: string;
  testId: string;
  height: number;
  /** Use all the height there is, in full-screen mode. */
  fill?: boolean;
  /** All inputs in one field with one scale, for comparing them. Not for `combined`, which moves its lines. */
  together?: boolean;
  /** Show on which stretches the recognition judged a movement, and the moments a person marked. */
  movements?: boolean;
  colorOf?: (input: number) => string;
}) {
  const groups: ReadonlyArray<readonly number[]> = together && kind !== 'combined' ? (inputs.length ? [inputs] : []) : inputs.map((i) => [i]);
  const [view, state] = useSignalView();
  const { source } = useEngineSnapshot();
  const [reading, setReading] = useState<Reading | null>(null);
  const pointer = useRef<number | null>(null);
  const plot = useRef({ left: 0, right: 1, start: 0, windowMs: 1 });
  const lanes = useRef(new Map<number, Lane>());
  const edge = useRef<{ at: number; history: unknown; now: number } | null>(null);
  const drawnFor = useRef('');
  const frames = useRef({ since: 0, count: 0 });
  /** What is being dragged: the stopped picture, or one of the two markers. */
  const drag = useRef<{ x: number; endMs: number; moved: boolean } | { mark: 0 | 1 } | null>(null);

  // Another signal or another way to look at it: start with a fresh scale.
  useEffect(() => {
    lanes.current.clear();
    drawnFor.current = '';
  }, [kind, together, state.filters, state.range, state.paused, state.backMs, state.seconds, source, theme]);

  const paint = ({ ctx, w, h, color, k, glow, calm, now }: Brush) => {
    const look = view.look();
    const { history, filtered, source: shown } = look;
    const { seconds, zoom, range, paused, marks } = view.get();
    const windowMs = seconds * 1000;

    // Packets arrive in bundles. The right edge glides after the newest sample, a few hundredths of a second behind.
    let end = look.endMs;
    if (!paused && !calm) {
      const e = edge.current;
      if (e && e.history === history && Math.abs(end - e.at) < 1000) end = e.at + (end - e.at) * (1 - Math.exp(-(now - e.now) / 70));
      edge.current = { at: end, history, now };
    } else edge.current = null;
    const start = end - windowMs;
    view.drawn = { history, endMs: end };

    const key = [w, h, k, start, pointer.current, inputs.join(), zoom, range, history.end, glow, marks?.join(), together, movements && `${look.insight.movements.length}:${look.insight.movements[look.insight.movements.length - 1]?.id}:${look.notes.length}`].join('|');
    if (key === drawnFor.current) return;
    drawnFor.current = key;
    const f = frames.current;
    f.count += 1;
    if (now - f.since >= 1000) {
      drawing.perSecond = (f.count * 1000) / (now - f.since);
      frames.current = { since: now, count: 0 };
    }

    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    ctx.font = mono(k);
    const [left, right] = plotEdges(w, k);
    const top = 8;
    const bottom = h - 26 * k;
    const plotW = right - left;
    plot.current = { left, right, start, windowMs };
    if (plotW < 40 || inputs.length === 0) return;
    const gap = 6;
    // Names and notes stand above the picture of their input. Nothing may cover a sample.
    const head = 20 * k;
    const laneH = (bottom - top - gap * (groups.length - 1)) / groups.length - head;
    const x = (t: number) => left + ((t - start) / windowMs) * plotW;

    const timeStep = [0.1, 0.2, 0.5, 1, 2, 5].find((s) => (plotW / seconds) * s >= 60 * k) ?? 5;
    const fine = timeStep / 5;
    const linesAt = (step: number) => {
      const out: number[] = [];
      for (let n = Math.ceil(start / 1000 / step - 1e-6); n * step * 1000 <= end; n++) if (n >= 0) out.push(n * step * 1000);
      return out;
    };
    const major = linesAt(timeStep);
    const minor = linesAt(fine);

    const from = Math.max(history.at(start), history.at(look.fromMs));
    const to = history.at(end + 1e-6);
    const received = (input: number, n: number) => history.valueAt(input, n);
    const valueAt = (input: number, n: number) => (kind === 'raw' ? received(input, n) : filtered.valueAt(input, n));
    const word = groundWord(shown);
    const values: Reading['values'] = [];

    // The sample next to the pointer.
    let read = -1;
    const px = pointer.current;
    if (px !== null && to > from && px >= left - 8 && px <= right + 8) {
      const t = start + ((px - left) / plotW) * windowMs;
      read = Math.min(to - 1, Math.max(from, history.at(t)));
      if (read > from && t - history.timeAt(read - 1) < history.timeAt(read) - t) read -= 1;
    }

    groups.forEach((group, i) => {
      const inputs = group.filter((c) => c < history.channelCount);
      const y0 = top + i * (laneH + head + gap) + head;
      const y1 = y0 + laneH;
      if (inputs.length === 0) return;
      const [input] = inputs;

      let lo = Infinity;
      let hi = -Infinity;
      for (const c of inputs)
        for (let n = from; n < to; n++) {
          const v = valueAt(c, n);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      // Both lines in one lane: the received one is moved by the mean distance between them.
      let shift = 0;
      if (kind === 'combined') {
        let count = 0;
        for (let n = from; n < to; n++) {
          const d = received(input, n) - valueAt(input, n);
          if (!Number.isFinite(d)) continue;
          shift += d;
          count += 1;
        }
        shift = count ? shift / count : 0;
        for (let n = from; n < to; n++) {
          const v = received(input, n) - shift;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      const has = lo <= hi;
      const least = shown.unit === 'uV' ? 5 : 4;
      let lane = lanes.current.get(input);
      if (range === 'auto') {
        if (has) {
          const spare = Math.max(least, (hi - lo) * 0.09);
          let a = lo - spare;
          let b = hi + spare;
          // A filtered signal rests at zero, so zero is the middle.
          if (kind !== 'raw') [a, b] = [-Math.max(-a, b), Math.max(-a, b)];
          // Grow at once so that nothing is cut off, shrink slowly so that the scale can be read.
          const slow = paused || calm || !lane ? 1 : 0.03;
          lane = lane ? { lo: a < lane.lo ? a : lane.lo + (a - lane.lo) * slow, hi: b > lane.hi ? b : lane.hi + (b - lane.hi) * slow } : { lo: a, hi: b };
        }
        lane ??= { lo: -100, hi: 100 };
      } else {
        const middle = kind === 'raw' ? shown.offset : 0;
        lane = { lo: middle - range, hi: middle + range };
      }
      lanes.current.set(input, lane);
      const mid = (lane.lo + lane.hi) / 2;
      const half = (lane.hi - lane.lo) / 2 / zoom;
      const y = (v: number) => y0 + laneH / 2 - ((v - mid) / half) * (laneH / 2);
      const own = color(colorOf(input));

      ctx.fillStyle = color('--nb-plot');
      ctx.fillRect(left, y0, plotW, laneH);
      if (glow) {
        const light = ctx.createLinearGradient(0, y0, 0, y1);
        light.addColorStop(0, 'transparent');
        light.addColorStop(0.5, own);
        light.addColorStop(1, 'transparent');
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = light;
        ctx.fillRect(left, y0, plotW, laneH);
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, y0, plotW, laneH);
      ctx.clip();
      drawGroundWord(ctx, word, color, { left, top, w: plotW, h: bottom - top });
      ctx.lineWidth = 1;
      const upright = (times: number[], line: string) => {
        ctx.strokeStyle = color(line);
        ctx.beginPath();
        for (const t of times) {
          ctx.moveTo(x(t), y0);
          ctx.lineTo(x(t), y1);
        }
        ctx.stroke();
      };
      upright(minor, '--nb-grid');
      upright(major, '--nb-line');
      // As many lines as fit 24 pixels apart, and at least one above and one below the middle.
      const step = niceStep(Math.min(half * 0.9, (2 * half * 24 * k) / laneH));
      const digits = decimals(step);
      const ticks: number[] = [];
      for (let n = Math.ceil((mid - half) / step); n * step <= mid + half; n++) ticks.push(n * step);
      for (const v of ticks) {
        const at = Math.round(y(v)) + 0.5;
        // The resting line of the source: zero, or the middle of its converter.
        const rest = Math.abs(v - (kind === 'raw' ? shown.offset : 0)) < step / 1000;
        ctx.strokeStyle = color(rest ? '--nb-line-strong' : '--nb-line');
        ctx.beginPath();
        ctx.moveTo(left, at);
        ctx.lineTo(right, at);
        ctx.stroke();
      }

      // The stretch each movement was judged on. Used: a full bar at the bottom. Not used: a broken one.
      if (movements) {
        for (const m of look.insight.movements) {
          if (m.endMs < start || m.startMs > end) continue;
          const a = x(m.startMs);
          const b = x(m.endMs);
          ctx.fillStyle = color(m.used ? '--nb-ok' : '--nb-warn');
          ctx.globalAlpha = 0.1;
          ctx.fillRect(a, y0, b - a, laneH);
          ctx.globalAlpha = 1;
          if (m.used) ctx.fillRect(a, y1 - 3, b - a, 3);
          else for (let at = a; at < b; at += 9) ctx.fillRect(at, y1 - 3, Math.min(5, b - at), 3);
        }
        ctx.strokeStyle = color('--nb-violet');
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 4]);
        for (const note of look.notes) {
          ctx.beginPath();
          ctx.moveTo(x(note.timeMs), y0);
          ctx.lineTo(x(note.timeMs), y1);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
      }

      // Where samples are missing there is a strip instead of a line, and a tooth at the top that is wide enough to be
      // seen however short the hole is. After a pause of unknown length a line goes all the way down.
      ctx.fillStyle = color('--nb-warn');
      for (let n = Math.max(from, history.first + 1); n < Math.min(to + 1, history.end); n++) {
        if (!history.isBreakBefore(n)) continue;
        const a = x(history.timeAt(n - 1));
        const b = x(history.timeAt(n));
        if (b - a >= 2) {
          ctx.globalAlpha = 0.16;
          ctx.fillRect(a, y0, b - a, laneH);
          ctx.globalAlpha = 1;
        }
        ctx.fillRect((a + b) / 2 - 1.5, y0, 3, history.isUnknownPauseBefore(n) ? laneH : 7);
      }

      // Received values at the end of the converter, along the edge that they reached, and values the scale leaves out.
      let atEnd = 0;
      let above = 0;
      let below = 0;
      const { rails } = shown;
      ctx.fillStyle = color('--nb-warn');
      for (const c of inputs)
        for (let n = from; n < to; n++) {
          const v = valueAt(c, n);
          if (v > mid + half) above += 1;
          else if (v < mid - half) below += 1;
          if (!rails) continue;
          const r = received(c, n);
          if (r > rails.min && r < rails.max) continue;
          atEnd += 1;
          ctx.fillRect(x(history.timeAt(n)) - 1, r >= rails.max ? y0 : y1 - 4, 2, 4);
        }

      if (has) {
        if (kind === 'combined') {
          ctx.beginPath();
          trace(ctx, from, to, (n) => x(history.timeAt(n)), (n) => y(received(input, n) - shift), (n) => history.isBreakBefore(n));
          ctx.globalAlpha = 0.75;
          strokeLine(ctx, color('--nb-muted'), 1.1, false);
          ctx.globalAlpha = 1;
        }
        const newest = to - 1;
        for (const c of inputs) {
          const line = color(colorOf(c));
          ctx.beginPath();
          trace(ctx, from, to, (n) => x(history.timeAt(n)), (n) => y(valueAt(c, n)), (n) => history.isBreakBefore(n));
          strokeLine(ctx, line, 1.75, glow);
          if (paused || newest < from) continue;
          ctx.fillStyle = line;
          ctx.beginPath();
          ctx.arc(Math.min(right - 2, x(history.timeAt(newest))), y(valueAt(c, newest)), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (read >= 0) {
        const at = x(history.timeAt(read));
        ctx.strokeStyle = color('--nb-line-strong');
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(at, y0);
        ctx.lineTo(at, y1);
        ctx.stroke();
        for (const c of inputs) {
          const value = valueAt(c, read);
          if (kind === 'combined') values.push({ input: c, of: 'raw', value: received(c, read) });
          values.push({ input: c, of: kind === 'raw' ? 'raw' : 'filtered', value });
          if (!Number.isFinite(value)) continue;
          ctx.fillStyle = color('--nb-surface');
          ctx.strokeStyle = color(colorOf(c));
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(at, y(value), 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.font = mono(k);
      ctx.fillStyle = color('--nb-muted');
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const v of ticks) {
        const at = y(v);
        if (at > y0 + 6 * k && at < y1 - 6 * k) ctx.fillText(`${v < -step / 1000 ? '−' : ''}${Math.abs(v).toFixed(digits)}`, left - 7, at);
      }

      ctx.font = sans(k);
      const line = y0 - head / 2 + 0.5;
      ctx.textAlign = 'left';
      let free = left;
      for (const c of inputs) {
        const { id, role } = inputName(shown, c);
        const text = role && w >= 480 ? `${id} · ${role}` : id;
        ctx.fillStyle = color(colorOf(c));
        ctx.fillRect(free, y0 - head + 2, 3.5, head - 4);
        ctx.fillStyle = color('--nb-ink');
        ctx.fillText(text, free + 12, line);
        free += 12 + ctx.measureText(text).width + 16;
      }
      // From the right, as many as there is room for. The most important one comes first.
      const few = w < 640;
      const arrows = `${above ? ' ▲' : ''}${below ? ' ▼' : ''}`;
      const notes = [
        above + below ? { warn: true, text: few ? `${above + below} off scale${arrows}` : `${samples(above + below)} outside the scale${arrows}` } : null,
        atEnd ? { warn: true, text: few ? `${atEnd} clipped` : `${samples(atEnd)} at the end of the converter` } : null,
        kind === 'combined' && has ? { warn: false, text: `raw moved by ${shift > 0 ? '−' : '+'}${Math.abs(shift).toFixed(1)} ${unitText(shown.unit)}` } : null,
      ];
      let at = right;
      for (const note of notes) {
        if (!note) continue;
        const long = ctx.measureText(note.text).width + (note.warn ? 9 : 0);
        if (at - long < free) break;
        ctx.fillStyle = color(note.warn ? '--nb-ink' : '--nb-muted');
        ctx.fillText(note.text, at - long + (note.warn ? 9 : 0), line);
        if (note.warn) {
          ctx.fillStyle = color('--nb-warn');
          ctx.fillRect(at - long, y0 - head + 3, 3, head - 6);
        }
        at -= long + 16;
      }
      if (!has) {
        ctx.fillStyle = color('--nb-muted');
        ctx.textAlign = 'center';
        ctx.fillText('No samples here', (left + right) / 2, (y0 + y1) / 2);
      }
    });

    if (marks) {
      const [a, b] = marks.map(x);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, 0, plotW, bottom);
      ctx.clip();
      ctx.fillStyle = color('--nb-accent');
      ctx.globalAlpha = 0.1;
      ctx.fillRect(Math.min(a, b), top, Math.abs(b - a), bottom - top);
      ctx.globalAlpha = 1;
      ctx.font = sans(k);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      [a, b].forEach((at, i) => {
        ctx.strokeStyle = color('--nb-ink');
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(at, top);
        ctx.lineTo(at, bottom);
        ctx.stroke();
        ctx.fillStyle = color('--nb-ink');
        ctx.beginPath();
        ctx.roundRect(at - 9 * k, bottom - 20 * k, 18 * k, 18 * k, 4);
        ctx.fill();
        ctx.fillStyle = color('--nb-surface');
        ctx.fillText('AB'[i], at, bottom - 10.5 * k);
      });
      ctx.restore();
    }

    ctx.font = mono(k);
    ctx.fillStyle = color('--nb-muted');
    ctx.textBaseline = 'middle';
    for (const t of major) {
      const text = clockText(t, timeStep < 1 ? 1 : 0);
      const half = ctx.measureText(text).width / 2;
      const at = x(t);
      if (at - half < left || at + half > right) continue;
      ctx.textAlign = 'center';
      ctx.fillText(text, at, h - 12 * k);
    }
    ctx.textAlign = 'right';
    ctx.fillText(unitText(shown.unit), left - 7, h - 12 * k);

    if (read >= 0) {
      const timeMs = history.timeAt(read);
      setReading((r) => (r && r.timeMs === timeMs && r.values.length === values.length && r.values.every((v, i) => Object.is(v.value, values[i].value)) ? r : { x: x(timeMs), timeMs, values }));
    } else setReading((r) => (r === null ? r : null));
  };
  const canvas = useBrush(theme, paint);
  useFadingPicture(canvas, [theme, kind, state.seconds, state.range, state.common && JSON.stringify(state.common), JSON.stringify(state.filters), source.kind, source.label].join('|'));

  const end = () => (pointer.current = null);
  const { source: shown } = view.look();
  const unit = unitText(shown.unit);
  const move = (by: number) => {
    const { left, right } = plot.current;
    pointer.current = Math.min(right, Math.max(left, (pointer.current ?? right) + by));
  };
  const across = (e: React.PointerEvent) => e.clientX - e.currentTarget.getBoundingClientRect().left;
  /** The marker at this place, the nearer one if there are two. Fingers may miss it by more. */
  const markAt = (x: number, reach: number): 0 | 1 | null => {
    if (!state.marks) return null;
    const { left, right, start, windowMs } = plot.current;
    const [a, b] = state.marks.map((t) => Math.abs(left + ((t - start) / windowMs) * (right - left) - x));
    return Math.min(a, b) > reach ? null : a <= b ? 0 : 1;
  };
  /** A tap reads the value there and leaves it on. A second tap at the same place ends it. */
  const tap = (at: number) => (pointer.current = pointer.current !== null && Math.abs(pointer.current - at) < 22 ? null : at);
  const heightPx = Math.max(height, groups.length * LANE_MIN + 34);
  const words = reading ? `${clockText(reading.timeMs, 3)}: ${reading.values.map((v) => `${inputName(shown, v.input).id}${kind === 'combined' ? ` ${v.of}` : ''} ${Number.isFinite(v.value) ? v.value.toFixed(1) : 'no value'}`).join(', ')} ${unit}` : 'Nothing read yet';

  return (
    <div className={`nb-scope ${fill ? 'min-h-0 flex-1' : ''}`} data-source={shown.kind}>
      <canvas ref={canvas} role="img" aria-label={label} data-testid={testId} className="nb-scope-picture block w-full" style={{ height: fill ? '100%' : heightPx }} />
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Read values: ${KIND_WORDS[kind]} signal`}
        aria-valuemin={0}
        aria-valuemax={state.seconds * 1000}
        aria-valuenow={reading ? Math.round(Math.min(state.seconds * 1000, Math.max(0, reading.timeMs - plot.current.start))) : state.seconds * 1000}
        aria-valuetext={words}
        className={`absolute inset-0 rounded-xl ${state.paused ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
        style={{ touchAction: 'pan-y' }}
        onPointerMove={(e) => {
          const at = across(e);
          const d = drag.current;
          const { left, right, start, windowMs } = plot.current;
          if (d && 'mark' in d) view.setMark(d.mark, start + ((at - left) / (right - left)) * windowMs);
          else if (d) {
            if (Math.abs(at - d.x) > 4) d.moved = true;
            if (d.moved) {
              pointer.current = null;
              view.showUntil(d.endMs - ((at - d.x) / (right - left)) * windowMs);
            }
          } else if (e.pointerType === 'mouse' || pointer.current !== null) pointer.current = at;
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const at = across(e);
          const mark = markAt(at, e.pointerType === 'mouse' ? 9 : 24);
          if (mark !== null) drag.current = { mark };
          else if (state.paused) drag.current = { x: at, endMs: view.look().endMs, moved: false };
          else if (e.pointerType !== 'mouse') tap(at);
          if (drag.current) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !('mark' in d) && !d.moved && e.pointerType !== 'mouse') tap(d.x);
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && end()}
        onPointerCancel={() => {
          drag.current = null;
          end();
        }}
        onBlur={end}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 40 : 4;
          if (e.key === 'ArrowLeft') move(-step);
          else if (e.key === 'ArrowRight') move(step);
          else if (e.key === 'Escape' && pointer.current !== null) end();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {reading && (
        <div aria-hidden="true" data-testid={`${testId}-reading`} className="nb-reading" style={reading.x > (plot.current.left + plot.current.right) / 2 ? { left: plot.current.left + 8 } : { right: 20 }}>
          <p className="font-semibold">{clockText(reading.timeMs, 3)}</p>
          {reading.values.map((v) => (
            <p key={`${v.input}${v.of}`} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: kind === 'combined' && v.of === 'raw' ? 'var(--nb-muted)' : `var(${colorOf(v.input)})` }} />
              <span className="flex-1">
                {inputName(shown, v.input).id}
                {kind === 'combined' && ` ${v.of}`}
              </span>
              <span>{Number.isFinite(v.value) ? v.value.toFixed(1) : 'no value'}</span>
            </p>
          ))}
          <p className="nb-muted">{unit}</p>
        </div>
      )}
    </div>
  );
}
