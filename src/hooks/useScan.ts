import { useEffect, useState } from 'react';
import type { AppSettings } from '../utils/storage';
import { useScanHistory } from './useScanHistory';

export interface Cursor {
  index: number | null;
  /** It goes on by itself, for people who have one movement only. */
  moving: boolean;
  loops: number;
}
export const NO_CURSOR: Cursor = { index: null, moving: false, loops: 0 };
export const SCAN_START: Cursor = { index: 0, moving: true, loops: 0 };

/** One highlight that goes through a list, by itself or by looking left and right. */
export function useScan(count: number, { autoScan, scanIntervalMs, scanRounds }: Pick<AppSettings, 'autoScan' | 'scanIntervalMs' | 'scanRounds'>, paused: boolean) {
  const [cursor, setCursor] = useState<Cursor>(() => (autoScan ? SCAN_START : NO_CURSOR));
  const cursorAt = useScanHistory(cursor);

  useEffect(() => {
    if (!cursor.moving || paused || count === 0) return;
    const first = cursor.index === 0;
    const id = window.setTimeout(
      () =>
        setCursor((c) => {
          if (c.index === null) return c;
          const index = (c.index + 1) % count;
          const loops = c.loops + (index === 0 ? 1 : 0);
          return loops >= scanRounds ? NO_CURSOR : { index, moving: true, loops };
        }),
      scanIntervalMs * (first ? 1.5 : 1)
    );
    return () => window.clearTimeout(id);
  }, [count, cursor, paused, scanIntervalMs, scanRounds]);

  /** One place on, by hand. From then on it waits. */
  const step = (by: 1 | -1) =>
    setCursor((c) => ({
      index: c.index === null ? (by > 0 ? 0 : count - 1) : (c.index + by + count) % count,
      moving: false,
      loops: 0,
    }));

  return { cursor, setCursor, cursorAt, step };
}
