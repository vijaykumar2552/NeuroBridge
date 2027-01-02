import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { Reveal } from './Motion';
import { clearNotices, useNotices } from './Toaster';

/** The short messages that have already gone from the screen. Kept only in the memory of this page. */
export function Notifications() {
  const notices = useNotices();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const newest = notices[0]?.id ?? 0;
  const fresh = open ? 0 : notices.filter((n) => n.id > seen).length;

  useEffect(() => {
    if (open) setSeen(newest);
  }, [newest, open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="nb-btn nb-btn-quiet nb-btn-icon"
        aria-label={fresh > 0 ? `Messages, ${fresh} new` : 'Messages'}
        aria-expanded={open}
        aria-controls="nb-messages"
        data-tip={open ? undefined : 'Messages'}
        data-tip-side="below"
        onClick={() => setOpen((v) => !v)}
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {fresh > 0 && (
          <span aria-hidden="true" className="nb-fade absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[0.75rem] leading-none font-semibold" style={{ background: 'var(--nb-accent)', color: 'var(--nb-on-accent)' }}>
            {fresh > 9 ? '9+' : fresh}
          </span>
        )}
      </button>
      <div id="nb-messages" className="absolute top-[calc(100%+0.5rem)] right-0 z-30 w-[min(22rem,calc(100vw-1.5rem))] max-sm:fixed max-sm:top-16 max-sm:right-3">
        <Reveal id={open ? 'open' : null}>
          <section aria-label="Messages" className="nb-popover p-4">
            <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
              <h2 className="text-[0.9375rem] font-semibold">Messages</h2>
              {notices.length > 0 && (
                <button type="button" className="nb-btn nb-btn-quiet nb-btn-small" onClick={clearNotices}>
                  Clear list
                </button>
              )}
            </div>
            {notices.length === 0 ? (
              <p className="nb-muted flex items-center gap-3 pb-1 text-sm">
                <span className="nb-icon nb-tone-idle">
                  <BellOff className="h-4 w-4" aria-hidden="true" />
                </span>
                No messages since this page was opened.
              </p>
            ) : (
              <ul tabIndex={0} aria-label="Earlier messages" className="nb-settings max-h-80 overflow-y-auto pr-1">
                {notices.map((n) => (
                  <li key={n.id} className="grid grid-cols-[1fr_auto] gap-3 py-2.5 text-sm leading-snug">
                    <span className="break-words">{n.text}</span>
                    <time dateTime={new Date(n.at).toISOString()} className="nb-muted font-mono text-xs leading-5 tabular-nums">
                      {new Date(n.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </Reveal>
      </div>
    </div>
  );
}
