import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Small live signs beside the charts share one beat of 20 times a second. They then change in the same picture, and
 * two of three pictures have nothing to do for them.
 */
export const beat = (now: number) => Math.floor(now / 50);

/** True when the person asked for less motion, in NeuroBridge or in the operating system. */
export const prefersCalm = (): boolean =>
  document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let recolouring = 0;
/**
 * Before another set of colours is applied: for a moment, every colour of the page moves to its new value instead of
 * jumping there. The new colours are the real ones at once, for the charts too, and every press works meanwhile.
 */
export function fadeColours(): void {
  if (prefersCalm()) return;
  const { dataset } = document.documentElement;
  dataset.recolour = '';
  window.clearTimeout(recolouring);
  recolouring = window.setTimeout(() => delete dataset.recolour, 340);
}

/**
 * Moves the `[data-glide]` child of a container onto the element that matches
 * `selector`. It only follows the selection: the selected element carries the
 * state and its own styling, so nothing depends on the movement.
 *
 * `key` changes whenever the selection does. The container must be positioned.
 */
export function useGlide<T extends HTMLElement>(key: string, selector: string) {
  const ref = useRef<T>(null);
  const placed = useRef('');

  const place = useRef((glide: boolean) => {
    const box = ref.current;
    const mark = box?.querySelector<HTMLElement>(':scope > [data-glide]');
    if (!box || !mark) return;
    const target = box.querySelector<HTMLElement>(selector);
    if (!target) {
      placed.current = '';
      mark.style.opacity = '0';
      return;
    }
    const outer = box.getBoundingClientRect();
    const inner = target.getBoundingClientRect();
    if (inner.width === 0) return;
    const x = inner.left - outer.left - box.clientLeft + box.scrollLeft;
    const y = inner.top - outer.top - box.clientTop + box.scrollTop;
    const next = [x, y, inner.width, inner.height].map((v) => Math.round(v * 2) / 2).join(' ');
    if (next === placed.current) return;
    // Appear in place the first time; after a resize, stay attached without gliding.
    const jump = !glide || placed.current === '';
    placed.current = next;
    if (jump) mark.style.transition = 'none';
    mark.style.transform = `translate(${x}px, ${y}px)`;
    mark.style.width = `${inner.width}px`;
    mark.style.height = `${inner.height}px`;
    mark.style.opacity = '1';
    if (jump) {
      void mark.offsetWidth;
      mark.style.transition = '';
    }
  });

  useLayoutEffect(() => place.current(true), [key]);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new ResizeObserver(() => place.current(false));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  return ref;
}

let pressed = false;
let afterPress: (() => void) | null = null;
if (typeof window !== 'undefined') {
  const released = () => {
    pressed = false;
    const run = afterPress;
    afterPress = null;
    // The click follows the release at once. Only then may the page move.
    if (run) window.setTimeout(run);
  };
  window.addEventListener('pointerdown', () => (pressed = true), true);
  window.addEventListener('pointerup', released, true);
  window.addEventListener('pointercancel', released, true);
  window.addEventListener('blur', released);
}

/**
 * Brings an element onto the screen, if it is not there already. It moves at once, because a second movement
 * would interrupt a slow one and leave the element out of sight. While something is being pressed it waits:
 * otherwise the button would slide away under a slow finger, and the press would be lost or reach another button.
 */
export function keepInView(find: () => Element | null | undefined): void {
  const move = () => {
    const e = find();
    if (!e) return;
    const px = (v: string) => parseFloat(v) || 0;
    const page = getComputedStyle(document.documentElement);
    const room = window.innerHeight - px(page.scrollPaddingTop) - px(page.scrollPaddingBottom) - px(getComputedStyle(e).scrollMarginTop);
    // “nearest” would show the end of something higher than the free space when it is reached from below.
    e.scrollIntoView({ block: e.getBoundingClientRect().height > room ? 'start' : 'nearest', behavior: 'instant' });
  };
  if (pressed) afterPress = move;
  else move();
}

/** Keeps the marked element on the screen. Someone who controls NeuroBridge with the eyes cannot scroll. */
export function useKeepInView(key: string, selector: string | null): void {
  useEffect(() => {
    if (selector) keepInView(() => document.querySelector(selector));
  }, [key, selector]);
}

/** Tells the page that a scan is running. The bottom navigation then steps aside, so a stray touch cannot leave the screen. */
export function useScanningPage(active: boolean): void {
  useLayoutEffect(() => {
    if (!active) return;
    document.documentElement.dataset.scanning = '';
    return () => {
      delete document.documentElement.dataset.scanning;
    };
  }, [active]);
}

/**
 * Lets a closed dialog fade out without keeping it open. The real element is
 * already gone, focus has moved on, and this copy cannot be reached or read.
 */
export function fadeOutCopy(element: HTMLElement): void {
  if (prefersCalm()) return;
  const box = document.createElement('div');
  box.className = element.className;
  box.append(...[...element.cloneNode(true).childNodes]);
  for (const e of box.querySelectorAll('*')) {
    for (const { name } of [...e.attributes]) {
      if (name === 'id' || name === 'role' || name === 'for' || name === 'name' || name.startsWith('aria-') || name.startsWith('data-')) e.removeAttribute(name);
    }
  }
  const ghost = document.createElement('div');
  ghost.className = 'nb-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.append(box);
  document.body.append(ghost);
  window.setTimeout(() => ghost.remove(), 170);
}

/** Where the symbol of the next screen was when it was chosen. Used once. */
let from: { left: number; top: number; width: number } | null = null;

/** Called before a screen changes: its symbol on the Dashboard or in the navigation flies to the new heading. */
export function rememberIcon(view: string): void {
  from = null;
  if (prefersCalm()) return;
  const seen = [document.querySelector(`[data-testid="mode-${view}"] .nb-icon`), document.querySelector(`aside [data-icon="${view}"]`)];
  const r = seen.map((e) => e?.getBoundingClientRect()).find((r) => r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight);
  if (r) from = { left: r.left, top: r.top, width: r.width };
}

/** The symbol beside a heading arrives from where it was chosen. It is decoration and takes no clicks. */
export function useArrivingIcon() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const start = from;
    from = null;
    const el = ref.current;
    const to = el?.getBoundingClientRect();
    if (!start || !el || !to?.width) return;
    // Above the bars at the top while it is under way.
    el.style.zIndex = '26';
    const flight = el.animate(
      [{ transform: `translate(${start.left - to.left}px, ${start.top - to.top}px) scale(${start.width / to.width})` }, { transform: 'none' }],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
    flight.onfinish = flight.oncancel = () => el.style.removeProperty('z-index');
  }, []);
  return ref;
}

/** A soft light under the mouse on cards, and a slight tilt on those marked `data-tilt`. One listener for the whole page. */
export function useLitCards(on: boolean): void {
  useEffect(() => {
    if (!on || !window.matchMedia('(hover: hover)').matches) return;
    let card: HTMLElement | null = null;
    let frame = 0;
    let x = 0;
    let y = 0;
    const clear = () => {
      for (const name of ['--mx', '--my', '--rx', '--ry']) card?.style.removeProperty(name);
      card = null;
    };
    const place = () => {
      frame = 0;
      if (!card?.isConnected) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${Math.round(x - r.left)}px`);
      card.style.setProperty('--my', `${Math.round(y - r.top)}px`);
      if (card.dataset.tilt === undefined) return;
      card.style.setProperty('--ry', `${(((x - r.left) / r.width - 0.5) * 7).toFixed(2)}deg`);
      card.style.setProperty('--rx', `${((0.5 - (y - r.top) / r.height) * 7).toFixed(2)}deg`);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const over = (e.target as Element | null)?.closest?.<HTMLElement>('.nb-card') ?? null;
      if (over !== card) {
        clear();
        card = over;
      }
      x = e.clientX;
      y = e.clientY;
      if (card && !frame) frame = requestAnimationFrame(place);
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', clear);
    return () => {
      document.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', clear);
      cancelAnimationFrame(frame);
      clear();
    };
  }, [on]);
}

/**
 * Shows that a key was taken over: the key lights up and its text travels to the message. The
 * text is already there by then. This is only a picture of it that nobody can press or read out.
 */
export function showKeyTaken(label: string): void {
  if (prefersCalm()) return;
  const key = [...document.querySelectorAll<HTMLElement>('[data-testid="keyboard"] .nb-key')].find((k) => k.textContent === label);
  const field = document.getElementById('message');
  if (!key || !field) return;
  const glow = getComputedStyle(key).getPropertyValue('--nb-scan').trim();
  key.animate([{ boxShadow: `0 0 0 0 ${glow}` }, { boxShadow: `0 0 0 14px transparent` }], { duration: 420, easing: 'ease-out' });
  const a = key.getBoundingClientRect();
  const b = field.getBoundingClientRect();
  if (document.documentElement.dataset.effects === 'off' || b.bottom < 40 || b.top > window.innerHeight) return;
  const chip = document.createElement('span');
  chip.className = 'nb-chip-fly';
  chip.setAttribute('aria-hidden', 'true');
  chip.textContent = label;
  chip.style.left = `${a.left + a.width / 2}px`;
  chip.style.top = `${a.top + a.height / 2}px`;
  document.body.append(chip);
  const dx = b.left + Math.min(b.width * 0.5, 120) - a.left - a.width / 2;
  const dy = b.top + b.height / 2 - a.top - a.height / 2;
  chip.animate(
    [
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.7}px)) scale(1.12)`, opacity: 0.95, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.6)`, opacity: 0 },
    ],
    { duration: 380, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' }
  );
  window.setTimeout(() => chip.remove(), 380);
}
