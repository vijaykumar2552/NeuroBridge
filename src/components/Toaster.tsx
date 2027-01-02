import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CircleCheck } from 'lucide-react';

interface ToastItem {
  id: number;
  text: string;
  leaving: boolean;
}

const LEAVE_MS = 160;
let nextId = 1;
let show: ((text: string) => void) | null = null;

export interface PastNotice {
  id: number;
  text: string;
  at: number;
}
const KEPT = 30;
/** Newest first. Never stored, because a message may quote what someone wrote. */
let past: PastNotice[] = [];
let changed: (() => void) | null = null;
const setPast = (list: PastNotice[]) => {
  past = list;
  changed?.();
};
const watch = (run: () => void) => {
  changed = run;
  return () => {
    changed = null;
  };
};
export const useNotices = () => useSyncExternalStore(watch, () => past);
export const clearNotices = () => setPast([]);

/** Confirms something that has already happened. Nothing that needs an answer belongs here. */
export function toast(text: string): void {
  setPast([{ id: (past[0]?.id ?? 0) + 1, text, at: Date.now() }, ...past].slice(0, KEPT));
  show?.(text);
}

export function Toaster({ visibleMs }: { visibleMs: number }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const duration = useRef(visibleMs);
  useEffect(() => {
    duration.current = visibleMs;
  });

  useEffect(() => {
    const timers = new Set<number>();
    const later = (run: () => void, ms: number) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        run();
      }, ms);
      timers.add(t);
    };
    show = (text) => {
      const id = nextId++;
      setItems((list) => [...list.slice(-2), { id, text, leaving: false }]);
      later(() => setItems((list) => list.map((i) => (i.id === id ? { ...i, leaving: true } : i))), duration.current);
      later(() => setItems((list) => list.filter((i) => i.id !== id)), duration.current + LEAVE_MS);
    };
    return () => {
      show = null;
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  return (
    <div role="status" aria-label="Notifications" className="pointer-events-none fixed inset-x-4 bottom-[calc(1rem+var(--nb-bar))] z-40 flex flex-col items-end gap-2 sm:left-auto">
      {items.map((i) => (
        <p
          key={i.id}
          data-leaving={i.leaving || undefined}
          className="nb-toast nb-popover flex max-w-sm items-center gap-3 py-3 pr-5 pl-3 text-sm font-semibold"
        >
          <span className="nb-icon">
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          {i.text}
        </p>
      ))}
    </div>
  );
}
