import { useEffect, useRef } from 'react';
import {
  Activity,
  BookOpen,
  Cpu,
  FlaskConical,
  History,
  Keyboard,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Moon,
  Settings,
  Settings2,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { fadeOutCopy, useGlide } from '../motion';
import { VIEW_TITLE, ViewId } from '../types';

interface SidebarProps {
  activeView: ViewId;
  onSelectView: (view: ViewId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const NAV_GROUPS: Array<{ heading: string; items: Array<{ id: ViewId; icon: typeof BookOpen; shortcut?: string }> }> = [
  {
    heading: 'Communicate',
    items: [
      { id: 'dashboard', icon: LayoutDashboard },
      { id: 'read', icon: BookOpen, shortcut: '1' },
      { id: 'write', icon: Keyboard, shortcut: '2' },
      { id: 'help', icon: LifeBuoy, shortcut: '3' },
    ],
  },
  {
    heading: 'Signal',
    items: [
      { id: 'device', icon: Cpu },
      { id: 'calibration', icon: SlidersHorizontal },
      { id: 'monitor', icon: Activity },
      { id: 'lab', icon: FlaskConical },
    ],
  },
  {
    heading: 'Records',
    items: [{ id: 'history', icon: History }],
  },
  {
    heading: 'System',
    items: [
      { id: 'settings', icon: Settings },
      { id: 'advanced', icon: Settings2 },
    ],
  },
];

function Brand() {
  return (
    <span className="flex items-center gap-3">
      <svg width="32" height="32" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
        <rect width="28" height="28" rx="6" fill="var(--nb-accent)" />
        <path
          d="M5 14H8.5L10.8 8.5L14 19.5L16.8 11.5L18.8 14H23"
          stroke="var(--nb-on-accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-left leading-tight">
        <span className="block text-base font-bold tracking-tight">NeuroBridge</span>
        <span className="nb-muted block text-xs font-medium">Communicate by eye</span>
      </span>
    </span>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-60">
        <SidebarContent {...props} />
      </aside>
      {props.mobileOpen && <MobileMenu {...props} />}
    </>
  );
}

/** The four screens used most, in reach of the thumb. Everything else is one step away in the menu. */
export function TabBar({ activeView, onSelectView, onOpenMenu }: { activeView: ViewId; onSelectView: (view: ViewId) => void; onOpenMenu: () => void }) {
  const items = NAV_GROUPS[0].items;
  const elsewhere = !items.some((i) => i.id === activeView);
  return (
    <nav aria-label="Quick navigation" className="nb-tabbar">
      {items.map(({ id, icon: Icon }) => (
        <button key={id} type="button" aria-current={activeView === id ? 'page' : undefined} onClick={() => onSelectView(id)}>
          <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
          {VIEW_TITLE[id]}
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

function SidebarContent({ activeView, onSelectView, onCloseMobile, theme, onToggleTheme }: SidebarProps) {
  const navRef = useGlide<HTMLElement>(activeView, '[aria-current="page"]');

  const select = (id: ViewId) => {
    onSelectView(id);
    onCloseMobile();
  };

  return (
    <div className="flex h-full flex-col border-r" style={{ background: 'var(--nb-surface)', borderColor: 'var(--nb-line)' }}>
      <div className="flex h-14 shrink-0 items-center justify-between px-5">
        <Brand />
        <button type="button" onClick={onCloseMobile} aria-label="Close menu" className="nb-btn nb-btn-quiet !px-3 lg:hidden">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <nav ref={navRef} aria-label="Main navigation" className="nb-nav-groups relative flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
        <span data-glide aria-hidden="true" className="rounded-lg" style={{ background: 'var(--nb-accent-soft)', boxShadow: 'inset 3px 0 0 var(--nb-accent)', opacity: 0 }} />
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="nb-muted mb-1.5 px-3 text-xs font-semibold">{group.heading}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ id, icon: Icon, shortcut }) => {
                const active = activeView === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => select(id)}
                      aria-current={active ? 'page' : undefined}
                      aria-keyshortcuts={shortcut}
                      className={`nb-nav-item relative flex w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors ${active ? 'font-bold' : 'font-medium hover:bg-[var(--nb-control)]'}`}
                      style={active ? { color: 'var(--nb-accent-ink)' } : undefined}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span className="flex-1 truncate text-left">{VIEW_TITLE[id]}</span>
                      {shortcut && (
                        <kbd aria-hidden="true" className="nb-kbd">
                          {shortcut}
                        </kbd>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 space-y-3 border-t px-4 py-4" style={{ borderColor: 'var(--nb-line)' }}>
        <button type="button" onClick={onToggleTheme} className="nb-btn nb-btn-small w-full !justify-start">
          {theme === 'light' ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
          {theme === 'light' ? 'Use dark theme' : 'Use light theme'}
        </button>
        <p className="nb-muted px-1 text-xs leading-relaxed">Research software. Not a medical device and not an emergency call system.</p>
      </div>
    </div>
  );
}
