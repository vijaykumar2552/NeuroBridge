import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Ellipsis, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, ShieldAlert, Star, Sun, X } from 'lucide-react';
import { fadeOutCopy, useGlide } from '../motion';
import { NAV_GROUPS, NavState, Place, placeOf, toggled } from '../navigation';
import { SourceState } from './SourceState';

interface SidebarProps {
  /** What is open now. */
  place: Place;
  onOpen: (place: Place) => void;
  nav: NavState;
  onNav: (change: (nav: NavState) => NavState) => void;
  onFind: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: 'light' | 'dark';
  /** Navy in both themes. High contrast keeps its own colours. */
  navy: boolean;
  onToggleTheme: () => void;
  /** Only symbols. Applies beside the page, never to the menu of a narrow window. */
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
}

function Brand({ collapsed }: { collapsed: boolean }) {
  // Its own name for each: the one beside the page is not drawn on a phone, and a colour taken from there would be empty.
  const ground = `nb-mark${useId().replace(/\W/g, '')}`;
  return (
    <span className="flex items-center gap-3">
      <svg width="36" height="36" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
        <defs>
          <linearGradient id={ground} x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
            <stop stopColor="#326bdb" />
            <stop offset="1" stopColor="#9275e8" />
          </linearGradient>
        </defs>
        <rect width="28" height="28" rx="8" fill={`url(#${ground})`} />
        <path
          d="M5 14H8.5L10.8 8.5L14 19.5L16.8 11.5L18.8 14H23"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={collapsed ? 'sr-only' : 'text-left leading-tight'}>
        <span className="block text-[1.0625rem] font-bold tracking-[-0.025em]">NeuroBridge</span>
        <span className="nb-muted block text-xs font-medium">Communicate by eye</span>
      </span>
    </span>
  );
}

export function Sidebar(props: SidebarProps) {
  const { collapsed } = props;
  // Before the first paint, so that the page never opens at the wrong width.
  useLayoutEffect(() => {
    document.documentElement.dataset.sidebar = collapsed ? 'collapsed' : 'open';
  }, [collapsed]);
  return (
    <>
      <aside className="nb-side hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">
        <SidebarContent {...props} />
      </aside>
      {props.mobileOpen && <MobileMenu {...props} collapsed={false} />}
    </>
  );
}

/** The four screens used most, in reach of the thumb. Everything else is one step away in the menu. */
const TABS = (['dashboard', 'read', 'write', 'help'] as const).map((key) => placeOf(key)!);
export function TabBar({ place, onOpen, onOpenMenu }: { place: Place; onOpen: (place: Place) => void; onOpenMenu: () => void }) {
  const elsewhere = !TABS.some((i) => i.view === place.view);
  return (
    <nav aria-label="Quick navigation" className="nb-tabbar">
      {TABS.map((tab) => (
        <button key={tab.key} type="button" aria-current={place.view === tab.view ? 'page' : undefined} onClick={() => onOpen(tab)}>
          <tab.icon className="h-[22px] w-[22px]" aria-hidden="true" />
          {tab.title}
        </button>
      ))}
      <button type="button" aria-haspopup="dialog" onClick={onOpenMenu} style={elsewhere ? { color: 'var(--nb-accent-ink)' } : undefined}>
        <Menu className="h-[22px] w-[22px]" aria-hidden="true" />
        Menu
      </button>
    </nav>
  );
}

/** A native modal dialog: focus stays inside and Escape closes it. */
function MobileMenu(props: SidebarProps) {
  const { onCloseMobile } = props;
  const ref = useRef<HTMLDialogElement>(null);
  // The app hands over a new function on every update. The menu must stay open through that.
  const close = useRef(onCloseMobile);
  useEffect(() => {
    close.current = onCloseMobile;
  });
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    const onWide = () => close.current();
    // The menu is only for narrow windows. Without this, widening the window would leave it open.
    const wide = window.matchMedia('(min-width: 1024px)');
    wide.addEventListener('change', onWide);
    return () => {
      wide.removeEventListener('change', onWide);
      if (el) fadeOutCopy(el);
      el?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Menu"
      className="nb-drawer border-0 p-0"
      onCancel={(e) => {
        e.preventDefault();
        onCloseMobile();
      }}
      onClick={(e) => e.target === e.currentTarget && onCloseMobile()}
    >
      <SidebarContent {...props} />
    </dialog>
  );
}

function SidebarContent({ place, onOpen, nav, onNav, onFind, mobileOpen, onCloseMobile, theme, navy, onToggleTheme, collapsed, onCollapse }: SidebarProps) {
  const navRef = useGlide<HTMLElement>(`${place.key}|${nav.folded}|${nav.more}|${nav.favourites}`, '[aria-current="page"]');

  // The list scrolls, which would cut off a tooltip inside it. So there is one beside it.
  const [tip, setTip] = useState<{ text: string; y: number } | null>(null);
  const tipFor = (text: string) =>
    collapsed
      ? {
          onPointerEnter: (e: { currentTarget: HTMLElement }) => showTip(e.currentTarget, text),
          onFocus: (e: { currentTarget: HTMLElement }) => showTip(e.currentTarget, text),
          onPointerLeave: () => setTip(null),
          onBlur: () => setTip(null),
        }
      : {};
  const showTip = (at: HTMLElement, text: string) => {
    const r = at.getBoundingClientRect();
    setTip({ text, y: r.top + r.height / 2 });
  };
  const collapse = () => {
    const root = document.documentElement;
    root.dataset.sidebarMoving = '';
    window.setTimeout(() => delete root.dataset.sidebarMoving, 260);
    setTip(null);
    onCollapse(!collapsed);
  };

  const select = (to: Place) => {
    onOpen(to);
    onCloseMobile();
  };
  const find = () => {
    onCloseMobile();
    onFind();
  };

  // A screen chosen by key or from another screen may lie outside the part of the list in sight.
  useEffect(() => {
    const box = navRef.current;
    const entry = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !entry) return;
    const [b, e] = [box.getBoundingClientRect(), entry.getBoundingClientRect()];
    if (e.top < b.top) box.scrollTop -= b.top - e.top + 40;
    else if (e.bottom > b.bottom) box.scrollTop += e.bottom - b.bottom + 24;
  }, [navRef, place.key, collapsed]);

  const item = (to: Place, current: boolean) => {
    const Icon = to.icon;
    return (
      <li key={to.key}>
        <button
          type="button"
          onClick={() => select(to)}
          aria-current={current ? 'page' : undefined}
          aria-keyshortcuts={to.shortcut}
          {...tipFor(to.title)}
          className={`nb-nav-item group relative flex w-full items-center gap-3 rounded-[10px] text-sm transition-colors ${collapsed ? 'justify-center px-0' : 'px-3'} ${current ? 'font-bold' : 'font-medium hover:bg-[var(--nb-control)]'}`}
          style={{ color: current ? '#ffffff' : 'var(--nb-nav-ink)' }}
        >
          <Icon data-icon={to.key} className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 ${current ? 'nb-icon-draw' : ''}`} strokeWidth={current ? 2.4 : 2} aria-hidden="true" />
          <span className={collapsed ? 'sr-only' : 'flex-1 truncate text-left'}>{to.title}</span>
          {to.shortcut && !collapsed && (
            <kbd aria-hidden="true" className="nb-kbd">
              {to.shortcut}
            </kbd>
          )}
        </button>
      </li>
    );
  };

  const favourites = nav.favourites.flatMap((key) => placeOf(key) ?? []);

  return (
    <div className={`nb-side-ground flex h-full flex-col border-r ${navy ? 'dark' : ''}`} style={{ borderColor: 'var(--nb-line)' }}>
      <div className={`flex h-16 shrink-0 items-center justify-between ${collapsed ? 'px-5' : 'pr-3 pl-5'}`}>
        <Brand collapsed={collapsed} />
        <button type="button" onClick={onCloseMobile} aria-label="Close menu" className="nb-btn nb-btn-quiet !px-3 lg:hidden">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="shrink-0 px-3 pb-2">
        <button type="button" onClick={find} aria-label="Find a screen or setting" aria-keyshortcuts="Control+K" {...tipFor('Find (Ctrl K)')} className={`nb-side-find ${collapsed ? 'justify-center !px-0' : ''}`}>
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-left">Find a screen</span>
              <kbd aria-hidden="true" className="nb-kbd nb-needs-keyboard !w-auto px-1.5">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>
      <nav ref={navRef} aria-label="Main navigation" className="nb-nav-groups relative flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 pt-1 pb-4">
        <span data-glide aria-hidden="true" className="nb-nav-mark" style={{ opacity: 0 }} />
        {favourites.length > 0 && (
          <div data-testid="nav-favourites">
            <p className={collapsed ? 'sr-only' : 'nb-nav-heading flex min-h-8 items-center gap-2 px-3'}>
              <Star className="h-3 w-3" fill="currentColor" aria-hidden="true" />
              Favourites
            </p>
            {/* The place itself is marked in its group, so that only one entry is the current one. */}
            <ul className="space-y-0.5">{favourites.map((p) => item(p, false))}</ul>
          </div>
        )}
        {NAV_GROUPS.map((group) => {
          // With symbols alone there is no heading to unfold it again.
          const open = collapsed || !nav.folded.includes(group.id);
          const all = nav.more.includes(group.id) && !collapsed;
          const inside = group.items.includes(place);
          const rest = group.items.filter((i) => i.more && i !== place);
          const items = open ? group.items.filter((i) => all || !i.more || i === place) : [];
          return (
            <div key={group.id} data-group={group.id}>
              {collapsed ? (
                <>
                  <div className="mx-3 mb-2 border-t" style={{ borderColor: 'var(--nb-line)' }} />
                  <p className="sr-only">{group.heading}</p>
                </>
              ) : (
                <button type="button" aria-expanded={open} aria-current={!open && inside ? 'true' : undefined} onClick={() => onNav((n) => ({ ...n, folded: toggled(n.folded, group.id) }))} className="nb-nav-heading nb-nav-fold">
                  <span className="flex-1 text-left">{group.heading}</span>
                  {!open && inside && <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--nb-channel-h)' }} aria-hidden="true" />}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
                </button>
              )}
              {open && <ul className="nb-unfold space-y-0.5">{items.map((i) => item(i, i === place))}</ul>}
              {open && !collapsed && rest.length > 0 && (
                <button type="button" aria-expanded={all} aria-label={`${all ? 'Show less' : 'Show more'} of ${group.heading}`} onClick={() => onNav((n) => ({ ...n, more: toggled(n.more, group.id) }))} className="nb-nav-more">
                  <Ellipsis className="h-4 w-4" aria-hidden="true" />
                  {all ? 'Less' : `${rest.length} more`}
                </button>
              )}
            </div>
          );
        })}
      </nav>
      <div className={`nb-side-foot shrink-0 space-y-2 border-t py-3 ${collapsed ? 'px-3' : 'px-4'}`} style={{ borderColor: 'var(--nb-line)' }}>
        <SourceState collapsed={collapsed} onOpen={() => select(placeOf('device')!)} />
        {mobileOpen && (
          <button type="button" onClick={onToggleTheme} className="nb-btn nb-btn-small w-full !justify-start lg:hidden">
            {theme === 'light' ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
            {theme === 'light' ? 'Use dark theme' : 'Use light theme'}
          </button>
        )}
        {collapsed ? (
          <p className="flex min-h-9 items-center justify-center" {...tipFor('Research software. Not a medical device and not an emergency call system.')}>
            <ShieldAlert className="nb-muted h-[18px] w-[18px]" aria-hidden="true" />
            <span className="sr-only">Research software. Not a medical device and not an emergency call system.</span>
          </p>
        ) : (
          <p className="nb-muted px-1 text-xs leading-relaxed">Research software. Not a medical device and not an emergency call system.</p>
        )}
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Widen navigation' : 'Narrow navigation'}
          {...tipFor('Widen navigation')}
          onClick={collapse}
          className={`nb-btn-quiet nb-muted hidden min-h-[var(--nb-target)] w-full items-center gap-3 rounded-[10px] text-[0.8125rem] font-medium transition-colors hover:bg-[var(--nb-control)] lg:flex ${collapsed ? 'justify-center' : 'px-1'}`}
        >
          {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" /> : <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />}
          {!collapsed && 'Narrow navigation'}
        </button>
      </div>
      {tip && (
        <span aria-hidden="true" className="nb-side-tip nb-fade" style={{ top: tip.y }}>
          {tip.text}
        </span>
      )}
    </div>
  );
}
