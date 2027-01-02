import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { ArrowRight, Search, Star } from 'lucide-react';
import { NAV_GROUPS, NavState, Place, findPlaces, placeOf } from '../navigation';
import { Dialog } from './ui';

const groupOf = (p: Place) => NAV_GROUPS.find((g) => g.items.includes(p))!.heading;
const known = (keys: string[]) => keys.flatMap((k) => placeOf(k) ?? []);

/** Finds a screen or a part of one by its name or by a word for what it does. */
export function Finder({ nav, now, onOpen, onFavourite, onClose }: { nav: NavState; now: string; onOpen: (place: Place) => void; onFavourite: (key: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => field.current?.focus(), []);

  const found = findPlaces(query);
  const searching = query.trim() !== '';
  const favourites = known(nav.favourites);
  const recent = known(nav.recent).filter((p) => p.key !== now && !nav.favourites.includes(p.key));
  const parts: Array<[string, Place[]]> = searching
    ? [[`${found.length} found`, found]]
    : favourites.length + recent.length > 0
      ? [['Favourites', favourites], ['Used last', recent]]
      : [['Communication', NAV_GROUPS[0].items]];

  /** Up and down go through the answers, and from the first one back to the field. */
  const move = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...(list.current?.querySelectorAll<HTMLElement>('[data-answer]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = at + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault();
    if (next < 0) field.current?.focus();
    else all[Math.min(next, all.length - 1)]?.focus();
  };

  return (
    <Dialog title="Find a screen or setting" onClose={onClose} top>
      <div onKeyDown={move}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (found[0]) onOpen(found[0]);
          }}
          className="relative mt-4"
        >
          <label className="sr-only" htmlFor="finder">What are you looking for?</label>
          <Search className="nb-muted absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2" aria-hidden="true" />
          <input ref={field} id="finder" type="search" autoComplete="off" className="nb-field min-h-12 !pl-10 !text-base" placeholder="Voice, contrast, recordings …" value={query} onChange={(e) => setQuery(e.target.value)} />
        </form>
        <p role="status" className="sr-only">{searching ? `${found.length} found` : ''}</p>
        <div ref={list} className="mt-4 space-y-4" data-testid="finder-list">
          {searching && found.length === 0 && <p className="nb-muted py-6 text-center text-sm">Nothing has this name. Try another word for it.</p>}
          {parts.filter(([, places]) => places.length > 0).map(([name, places]) => (
            <section key={name} aria-label={name}>
              <h4 className="nb-muted mb-1 px-1 text-xs font-semibold">{name}</h4>
              <ul>
                {places.map((p) => {
                  const Icon = p.icon;
                  const loved = nav.favourites.includes(p.key);
                  return (
                    <li key={p.key} className="flex items-center gap-1">
                      <button type="button" data-answer="" className="nb-find group" onClick={() => onOpen(p)}>
                        <span className="nb-icon">
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 text-left">
                          <span className="block truncate text-[0.9375rem] font-semibold">{p.title}</span>
                          <span className="nb-muted block truncate text-xs">{groupOf(p)}{p.key === now ? ', open now' : ''}</span>
                        </span>
                        <ArrowRight className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
                      </button>
                      <button type="button" aria-pressed={loved} aria-label={`Favourite: ${p.title}`} className="nb-btn nb-btn-quiet nb-btn-icon nb-star" onClick={() => onFavourite(p.key)}>
                        <Star className="h-[18px] w-[18px]" fill={loved ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <div className="mt-5 flex justify-end">
        <button type="button" className="nb-btn" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}
