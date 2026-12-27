import { useEffect, useLayoutEffect, useRef } from 'react';

/** True when the person asked for less motion, in NeuroBridge or in the operating system. */
export const prefersCalm = (): boolean =>
  document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/**
 * Keeps the marked element on the screen. Someone who controls NeuroBridge with the eyes
 * cannot scroll. It moves at once, because a second movement would interrupt a slow one
 * and leave the element out of sight. Nothing moves while the element is already fully visible.
 */
export function useKeepInView(key: string, selector: string | null): void {
  useEffect(() => {
    if (selector) document.querySelector(selector)?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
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
