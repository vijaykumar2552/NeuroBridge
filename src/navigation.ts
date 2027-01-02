import {
  Accessibility,
  Activity,
  AudioLines,
  AudioWaveform,
  Blocks,
  BookOpen,
  Cable,
  ChartNoAxesColumn,
  ChartSpline,
  CircleDot,
  CircuitBoard,
  Cpu,
  Database,
  Eye,
  FlaskConical,
  FolderCheck,
  Gauge,
  History,
  Info,
  Keyboard,
  LayoutDashboard,
  LibraryBig,
  LifeBuoy,
  LucideIcon,
  MessageSquareText,
  ScanEye,
  ScanSearch,
  Settings,
  Settings2,
  SlidersHorizontal,
  SquareActivity,
  Target,
  Timer,
  Waves,
} from 'lucide-react';
import type { AdvancedPage, AdvancedSection } from './components/advanced/sections';
import { VIEW_TITLE, ViewId } from './types';
import type { ReadTab } from './utils/storage';

export type RecognitionTab = 'overview' | 'confidence' | 'evaluation' | 'method';

/** Somewhere to go: a screen, or one part of a screen. */
export interface Place {
  /** The screen alone, or screen:part. Stored with favourites, so it must not change. */
  key: string;
  view: ViewId;
  title: string;
  icon: LucideIcon;
  shortcut?: string;
  section?: AdvancedSection;
  read?: ReadTab;
  tab?: RecognitionTab;
  /** Shown after “More”, and in the search. */
  more?: boolean;
  /** Words people may look for that are not in the title. */
  words: string;
}

export interface PlaceGroup {
  id: string;
  heading: string;
  items: Place[];
}

const screen = (view: ViewId, icon: LucideIcon, words: string, rest: Partial<Place> = {}): Place => ({ key: view, view, title: VIEW_TITLE[view], icon, words, ...rest });
const section = (id: AdvancedSection, title: string, icon: LucideIcon, words: string, more = false): Place => ({ key: `advanced:${id}`, view: 'advanced', section: id, title, icon, words, more });
const recognition = (tab: RecognitionTab, title: string, icon: LucideIcon, words: string): Place => ({ key: `recognition:${tab}`, view: 'recognition', tab, title, icon, words });

/** Every entry leads to something that exists. What is only planned is named on the screen it belongs to. */
export const NAV_GROUPS: PlaceGroup[] = [
  {
    id: 'communication',
    heading: 'Communication',
    items: [
      screen('dashboard', LayoutDashboard, 'home start overview'),
      screen('read', BookOpen, 'text document read aloud voice', { shortcut: '1' }),
      screen('write', Keyboard, 'keyboard type message scanning prediction suggestions', { shortcut: '2' }),
      screen('help', LifeBuoy, 'request urgent pain water care', { shortcut: '3' }),
      { key: 'read:phrases', view: 'read', read: 'phrases', title: 'Quick Needs', icon: Blocks, words: 'yes no phrases sentences essentials feelings comfort' },
      screen('phrases', LibraryBig, 'saved messages sentences requests search library'),
      screen('history', History, 'communication history log spoken export csv json'),
    ],
  },
  {
    id: 'eye',
    heading: 'Eye Control',
    items: [
      screen('calibration', SlidersHorizontal, 'personal threshold sensitivity blink left right measure'),
      section('gestures', 'Gesture Configuration', Eye, 'movement meaning blink left right try'),
      section('timing', 'Timing & Scanning', Timer, 'dwell speed interval pause selection rounds sensitivity blink'),
      section('calibration', 'Calibration Management', FolderCheck, 'personalisation profiles export import person', true),
    ],
  },
  {
    id: 'signal',
    heading: 'Signal Lab',
    items: [
      screen('control', ScanEye, 'eog horizontal vertical timeline movements quality'),
      screen('monitor', Activity, 'live signal simulator noise drift freeze'),
      screen('visualizer', AudioWaveform, 'waveform channels zoom ruler amplitude peak to peak'),
      screen('fft', Waves, 'frequency spectrum noise analysis mains band power'),
      screen('lab', FlaskConical, 'filter before after csv import processing'),
      section('signal', 'Signal Configuration', AudioLines, 'filtering filter mains notch source chart sampling', true),
    ],
  },
  {
    id: 'data',
    heading: 'Recording & Data',
    items: [
      screen('recordings', CircleDot, 'record studio library replay annotation mark csv export dataset inspect'),
      screen('analytics', ChartSpline, 'quality report compare sessions data quality'),
      section('data', 'Data & Storage', Database, 'recording storage browser space privacy', true),
    ],
  },
  {
    id: 'recognition',
    heading: 'AI & Recognition',
    items: [
      screen('recognition', SquareActivity, 'ai gesture predictions history dashboard'),
      recognition('confidence', 'Confidence Analysis', Gauge, 'certainty ai limit'),
      recognition('evaluation', 'Errors & Evaluation', Target, 'precision recall f1 confusion matrix false missed accuracy'),
      recognition('method', 'Method & Model', ScanSearch, 'ai model version rules thresholds'),
    ],
  },
  {
    id: 'accessibility',
    heading: 'Accessibility',
    items: [
      section('accessibility', 'Accessibility & Display', Accessibility, 'text size target size contrast theme reduced motion keyboard focus'),
      section('communication', 'Communication Settings', MessageSquareText, 'speech voice speed pitch volume reading writing'),
    ],
  },
  {
    id: 'device',
    heading: 'Device & Settings',
    items: [
      screen('device', Cpu, 'npg lite usb bluetooth connect'),
      screen('hardware', CircuitBoard, 'diagnostics usb board check log'),
      screen('settings', Settings, 'general theme language voice delete data'),
      screen('advanced', Settings2, 'all settings expert'),
      section('connection', 'Device Connection', Cable, 'channel configuration inputs direction reconnect', true),
      section('diagnostics', 'Connection Diagnostics', ChartNoAxesColumn, 'sample rate packets counters events', true),
      section('system', 'System Information', Info, 'version browser computer abilities', true),
    ],
  },
];

export const PLACES: Place[] = NAV_GROUPS.flatMap((g) => g.items);

export const placeOf = (key: string): Place | undefined => PLACES.find((p) => p.key === key);

/** The symbol of a screen, whichever part of it is open. */
export const iconOf = (view: ViewId): LucideIcon | undefined => placeOf(view)?.icon;

/** What is open now. A part that has an entry of its own is named more exactly than its screen. */
export function placeNow(at: { view: ViewId; section: AdvancedPage; read: ReadTab; tab: RecognitionTab }): Place {
  const fits = (p: Place) => p.view === at.view && (p.section ? p.section === at.section : p.read ? p.read === at.read : p.tab ? p.tab === at.tab : false);
  return PLACES.find(fits) ?? placeOf(at.view)!;
}

/** Best answers first: the title begins with it, a word of the title begins with it, then other words. */
export function findPlaces(query: string): Place[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const rank = (p: Place): number => {
    const title = p.title.toLowerCase();
    const begins = (text: string, w: string) => text.split(/[^a-z0-9]+/).some((t) => t.startsWith(w));
    if (!words.every((w) => begins(title, w) || begins(p.words, w))) return 0;
    if (title.startsWith(words.join(' '))) return 3;
    return words.some((w) => begins(title, w)) ? 2 : 1;
  };
  return PLACES.map((p) => [p, rank(p)] as const)
    .filter(([, r]) => r > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([p]) => p);
}

/** What a person has arranged in the navigation. */
export interface NavState {
  folded: string[];
  /** Groups that show everything they have. */
  more: string[];
  favourites: string[];
  /** Newest first. */
  recent: string[];
}

export const EMPTY_NAV: NavState = { folded: [], more: [], favourites: [], recent: [] };
export const RECENT_KEPT = 6;

export const toggled = (list: string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export const visited = (nav: NavState, key: string): NavState => (nav.recent[0] === key ? nav : { ...nav, recent: [key, ...nav.recent.filter((k) => k !== key)].slice(0, RECENT_KEPT) });

/** Reads what was stored. Entries that no longer exist are left out. */
export function readNavState(raw: unknown): NavState {
  if (typeof raw !== 'object' || raw === null) return EMPTY_NAV;
  const r = raw as Record<string, unknown>;
  const some = (v: unknown, known: (id: string) => boolean) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && known(x)))] : []);
  const group = (id: string) => NAV_GROUPS.some((g) => g.id === id);
  const place = (key: string) => placeOf(key) !== undefined;
  return { folded: some(r.folded, group), more: some(r.more, group), favourites: some(r.favourites, place), recent: some(r.recent, place).slice(0, RECENT_KEPT) };
}
