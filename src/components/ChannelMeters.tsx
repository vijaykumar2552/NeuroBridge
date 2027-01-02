import { unitText } from './visualizer/canvasKit';
import { useEffect, useRef } from 'react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { beat, prefersCalm } from '../motion';

const BAND_MS = 1000;

/**
 * The present value of both channels, large enough to read from a distance, each over a scale with its detection
 * limits. The bar is the newest sample, the band behind it the lowest and highest one of the last second.
 * Values come from the engine's buffer and go straight into the page, so nothing is rendered again by React.
 */
export function ChannelMeters({ frozen, className = '' }: { frozen: boolean; className?: string }) {
  const engine = useEngine();
  const { source, silent, running } = useEngineSnapshot();
  const box = useRef<HTMLDivElement>(null);
  const unit = unitText(source.unit);
  const still = silent || source.kind === 'DISCONNECTED';

  useEffect(() => {
    const root = box.current;
    if (!root || frozen) return;
    const calm = prefersCalm();
    const parts = (['h', 'v'] as const).map((key) => {
      const el = root.querySelector<HTMLElement>(`[data-channel=${key}]`)!;
      const one = (name: string) => el.querySelector<HTMLElement>(`[data-part=${name}]`)!;
      return { key, value: one('value'), highest: one('highest'), lowest: one('lowest'), share: one('share'), band: one('band'), bar: one('bar'), limits: [...el.querySelectorAll<HTMLElement>('[data-limit]')] };
    });
    /** Only what really changed reaches the page. A mark that stands still costs nothing. */
    const moveTo = (el: HTMLElement, transform: string) => {
      if (el.dataset.at === transform) return;
      el.dataset.at = transform;
      el.style.transform = transform;
    };
    const say = (el: HTMLElement, text: string) => {
      if (el.textContent !== text) el.textContent = text;
    };
    let scale = 200;
    let frame = 0;
    let moved = -1000;
    let written = -Infinity;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (calm ? now - moved < 500 : beat(now) === beat(moved)) return;
      moved = now;
      const samples = still ? [] : engine.recent(BAND_MS);
      const t = engine.getSnapshot().calibration.thresholds;
      const limits: Record<string, number> = {
        left: t.horizontalLeftThresholdUv - t.baselineHorizontalUv,
        right: t.horizontalRightThresholdUv - t.baselineHorizontalUv,
        blink: t.blinkThresholdUv - t.baselineVerticalUv,
      };
      let peak = Math.max(60, ...Object.values(limits).map(Math.abs));
      for (const s of samples) peak = Math.max(peak, Math.abs(s.h), Math.abs(s.v));
      const target = peak * 1.15;
      scale = calm || target > scale ? target : scale + (target - scale) * 0.08;
      /** From the left edge, 0 to 1. Zero lies in the middle. */
      const place = (v: number) => 0.5 + Math.max(-1, Math.min(1, v / scale)) / 2;
      const write = now - written >= 200;
      if (write) written = now;
      for (const { key, value, highest, lowest, share, band, bar, limits: ticks } of parts) {
        let lo = Infinity;
        let hi = -Infinity;
        for (const s of samples) {
          if (s[key] < lo) lo = s[key];
          if (s[key] > hi) hi = s[key];
        }
        const present = samples[samples.length - 1]?.[key];
        const span = (a: number, b: number) => `translateX(${(place(Math.min(a, b)) * 100).toFixed(2)}%) scaleX(${(place(Math.max(a, b)) - place(Math.min(a, b))).toFixed(4)})`;
        moveTo(band, samples.length ? span(lo, hi) : 'scaleX(0)');
        moveTo(bar, present === undefined ? 'scaleX(0)' : span(0, present));
        for (const tick of ticks) moveTo(tick, `translateX(${(place(limits[tick.dataset.limit!]) * 100).toFixed(2)}%)`);
        // Digits that change with every sample cannot be read. Five times a second they can.
        if (!write) continue;
        const text = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '–' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`);
        say(value, text(present));
        say(highest, text(hi));
        say(lowest, text(lo));
        // The part of the way to a detection limit that the last second went, towards the side where it went furthest.
        const way = key === 'h' ? Math.max(hi / limits.right, lo / limits.left) : hi / limits.blink;
        say(share, Number.isFinite(way) ? `${Math.round(Math.max(0, way) * 100)} %` : '–');
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [engine, frozen, still]);

  return (
    <div ref={box} data-testid="channel-meters" className={`grid gap-3 ${className}`}>
      {([
        ['h', 'Horizontal', ['left', 'right']],
        ['v', 'Vertical', ['blink']],
      ] as const).map(([key, name, limits]) => (
        <div key={key} data-channel={key} className="nb-meter" style={{ '--own': `var(--nb-channel-${key})` } as React.CSSProperties}>
          <p className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span>{name}</span>
            <span className="nb-muted font-normal">{frozen ? 'as frozen' : still ? 'no data' : !running ? 'paused' : 'now'}</span>
          </p>
          <p className="nb-meter-value" aria-hidden="true">
            <span data-part="value">–</span>
            <small>{unit}</small>
          </p>
          <div className="nb-meter-scale" aria-hidden="true">
            <span data-part="band" />
            <span data-part="bar" />
            <b />
            {limits.map((l) => (
              <i key={l} data-limit={l}>
                <em>{l}</em>
              </i>
            ))}
          </div>
          <dl className="nb-meter-facts" aria-hidden="true">
            <div>
              <dt>Highest, 1 s</dt>
              <dd data-part="highest">–</dd>
            </div>
            <div>
              <dt>Lowest, 1 s</dt>
              <dd data-part="lowest">–</dd>
            </div>
            <div>
              <dt>Of the limit</dt>
              <dd data-part="share">–</dd>
            </div>
          </dl>
        </div>
      ))}
    </div>
  );
}
