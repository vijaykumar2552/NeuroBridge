import { KeyboardEvent, PointerEvent, useRef, useState } from 'react';

/**
 * Reading values from a picture with the mouse, a finger or the arrow keys. `at` is a place between 0 and 1 across
 * the plot, or null. The caller says where the plot lies and what stands there.
 */
export function useReading(edges: () => [number, number], steps: number) {
  const [at, setAt] = useState<number | null>(null);
  const finger = useRef(false);
  const place = (e: PointerEvent<HTMLElement>) => {
    const [left, right] = edges();
    return Math.min(1, Math.max(0, (e.clientX - e.currentTarget.getBoundingClientRect().left - left) / Math.max(1, right - left)));
  };
  return {
    at,
    end: () => setAt(null),
    handlers: {
      style: { touchAction: 'pan-y' as const },
      onPointerMove: (e: PointerEvent<HTMLElement>) => (e.pointerType === 'mouse' || finger.current) && setAt(place(e)),
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerType === 'mouse') return;
        finger.current = true;
        setAt(place(e));
      },
      onPointerUp: () => (finger.current = false),
      onPointerCancel: () => (finger.current = false),
      onPointerLeave: (e: PointerEvent<HTMLElement>) => e.pointerType === 'mouse' && setAt(null),
      onBlur: () => setAt(null),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (by) setAt((v) => Math.min(1, Math.max(0, (v ?? 1) + (by * (e.shiftKey ? 10 : 1)) / steps)));
        else if (e.key === 'Escape' && at !== null) setAt(null);
        else return;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
