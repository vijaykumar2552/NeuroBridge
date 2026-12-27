import { useEffect, useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';

interface ToastItem {
  id: number;
  text: string;
  leaving: boolean;
}

const LEAVE_MS = 160;
let nextId = 1;
let show: ((text: string) => void) | null = null;

/** Confirms something that has already happened. Nothing that needs an answer belongs here. */
export function toast(text: string): void {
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
          className="nb-toast flex max-w-sm items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-semibold"
          style={{ background: 'var(--nb-surface)', borderColor: 'var(--nb-accent)', color: 'var(--nb-ink)', boxShadow: 'var(--nb-shadow-raised)' }}
        >
          <CircleCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--nb-accent-ink)' }} aria-hidden="true" />
          {i.text}
        </p>
      ))}
    </div>
  );
}
