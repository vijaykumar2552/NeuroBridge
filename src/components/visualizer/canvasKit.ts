import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import type { SourceDescriptor } from '../../engine/types';

export type Colors = (name: string) => string;
export interface Brush {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  color: Colors;
  /** Size of text relative to the standard. Follows the text size chosen by the person. */
  k: number;
  /** Soft light around lines: only in the dark theme, and only when effects are wanted. */
  glow: boolean;
  /** Less movement is wanted. */
  calm: boolean;
  now: number;
}

export const isCalm = () => document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Draws a canvas once per frame of the screen, or twice a second with reduced motion. `paint` may return false
 * when nothing has changed since the last time; then the canvas stays as it is.
 */
export function useBrush(theme: string, paint: (b: Brush) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(paint);
  useEffect(() => {
    latest.current = paint;
  });
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const calm = isCalm();
    const names = new Map<string, string>();
    let look: { k: number; glow: boolean; style: CSSStyleDeclaration } | null = null;
    let frame = 0;
    let last = -Infinity;
    /** What one picture costs, in milliseconds, smoothed. On a slow computer there are fewer pictures, never fewer samples. */
    let cost = 0;
    // A picture that is scrolled out of sight costs nothing.
    let inSight = true;
    const sight = new IntersectionObserver((seen) => (inSight = seen[seen.length - 1].isIntersecting), { rootMargin: '120px' });
    sight.observe(canvas);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!inSight || now - last < (calm ? 500 : cost * 5)) return;
      last = now;
      // Read in the first frame: by then the app has applied the theme to the page.
      look ??= {
        style: getComputedStyle(canvas),
        k: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1,
        glow: document.documentElement.classList.contains('dark') && document.documentElement.dataset.contrast !== 'high' && document.documentElement.dataset.effects !== 'off',
      };
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { style, k, glow } = look;
      const color: Colors = (name) => {
        let value = names.get(name);
        if (value === undefined) names.set(name, (value = style.getPropertyValue(name).trim()));
        return value;
      };
      const from = performance.now();
      latest.current({ ctx, w, h, color, k, glow, calm, now });
      cost += (Math.min(40, performance.now() - from) - cost) * 0.1;
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      sight.disconnect();
    };
  }, [theme]);
  return ref;
}

/**
 * Lays a copy of the last picture over the canvas and lets it fade away when `key` changes, for example from raw to
 * filtered or to another theme. Both pictures are drawn from samples; nothing between them is ever calculated. The new
 * one is complete at once. The copy exists only while it fades, and presses go through it.
 */
export function useFadingPicture(canvas: RefObject<HTMLCanvasElement | null>, key: string): void {
  const seen = useRef(key);
  const copy = useRef<HTMLCanvasElement | null>(null);
  useLayoutEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    copy.current?.remove();
    const from = canvas.current;
    if (!from?.width || !from.height || isCalm()) return;
    const old = document.createElement('canvas');
    old.width = from.width;
    old.height = from.height;
    old.className = 'nb-scope-last';
    old.setAttribute('aria-hidden', 'true');
    old.style.height = `${from.clientHeight}px`;
    old.getContext('2d')?.drawImage(from, 0, 0);
    from.after(old);
    copy.current = old;
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' }).onfinish = () => old.remove();
  }, [canvas, key]);
}

/** What stands behind the lines of a signal that is not being measured now. A live signal has no such word. */
export function groundWord({ kind, originKind }: Pick<SourceDescriptor, 'kind' | 'originKind'>): string {
  if (kind === 'SIMULATED') return 'SIMULATED';
  if (kind !== 'RECORDED') return '';
  return originKind === 'SIMULATED' ? 'REPLAY · SIMULATED' : 'REPLAY';
}

/** Faint, in the lower left corner behind the signal, so that a picture says what it shows even when it is cut out or printed. */
export function drawGroundWord(ctx: CanvasRenderingContext2D, word: string, color: Colors, box: { left: number; top: number; w: number; h: number }): void {
  if (!word) return;
  const size = Math.min(40, box.h * 0.2, box.w / (word.length * 1.3));
  if (size < 9) return;
  ctx.save();
  ctx.font = `700 ${size}px "Plus Jakarta Sans", sans-serif`;
  ctx.letterSpacing = `${size * 0.16}px`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color(word.includes('SIMULATED') ? '--nb-warn' : '--nb-ink');
  ctx.globalAlpha = 0.17;
  ctx.fillText(word, box.left + 14, box.top + box.h - 14);
  ctx.restore();
}

/** Axis steps people can read: 1, 2 or 5 times a power of ten, at least `smallest` wide. */
export function niceStep(smallest: number): number {
  const power = 10 ** Math.floor(Math.log10(smallest));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= smallest * 0.999999) ?? smallest;
}

export const decimals = (step: number) => Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));

export const mono = (k: number, weight = 400) => `${weight} ${12 * k}px "IBM Plex Mono", monospace`;
export const sans = (k: number) => `600 ${12 * k}px "Plus Jakarta Sans", sans-serif`;

/** Two wide, faint strokes and the line itself. Cheaper than a blurred shadow, and the line stays sharp. */
export function strokeLine(ctx: CanvasRenderingContext2D, color: string, width: number, glow: boolean, path?: Path2D): void {
  const draw = () => (path ? ctx.stroke(path) : ctx.stroke());
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  if (glow) {
    for (const [extra, alpha] of [[9, 0.1], [4, 0.22]]) {
      ctx.lineWidth = width + extra;
      ctx.globalAlpha = alpha;
      draw();
    }
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = width;
  draw();
}

/** Left and right edge of the plot. Pictures that stand below each other use the same, so that one moment is one column. */
export const plotEdges = (w: number, k: number): [number, number] => [Math.ceil((w < 480 ? 50 : 66) * k), w - (w < 480 ? 6 : 14)];

export const inputColor = (input: number) => `--nb-in-${(input % 6) + 1}`;
export const unitText = (unit: SourceDescriptor['unit']) => ({ uV: 'µV', counts: 'counts', unknown: 'unit not known' })[unit];

/** Short, without pretending to more digits than are useful. */
export function numberText(v: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1_000_000 || a < 0.0001)) {
    const [digits, power] = v.toExponential(1).split('e');
    return `${digits}·10${[...power.replace('+', '')].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('')}`;
  }
  if (a !== 0 && a < 0.01) return v.toFixed(4);
  return v.toFixed(a >= 1000 ? 0 : a >= 100 ? 1 : 2);
}

/** Time of the signal itself, counted from the start of its source. */
export function clockText(ms: number, digits: number): string {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(digits)} s`;
  const m = Math.floor(s / 60 + 1e-9);
  return `${m}:${Math.max(0, s - m * 60).toFixed(digits).padStart(digits ? digits + 3 : 2, '0')}`;
}
