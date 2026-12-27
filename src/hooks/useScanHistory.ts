import { useCallback, useEffect, useRef } from 'react';

/**
 * Remembers which item was highlighted when, so that an eye command selects what
 * the person saw when they blinked, not what is highlighted once it is recognised.
 */
export function useScanHistory<T>(current: T): (ageMs: number) => T {
  const history = useRef<Array<{ at: number; value: T }>>([]);
  useEffect(() => {
    history.current = [...history.current.slice(-7), { at: performance.now(), value: current }];
  }, [current]);
  return useCallback((ageMs: number) => {
    const at = performance.now() - ageMs;
    const h = history.current;
    for (let i = h.length - 1; i >= 0; i--) if (h[i].at <= at) return h[i].value;
    return h[0].value;
  }, []);
}
