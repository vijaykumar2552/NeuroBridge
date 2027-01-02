import { DEFAULT_CALIBRATION_PROFILE, CalibrationProfile, SignalCondition } from './eogSimulator';
import {
  EMPTY_LEARNED,
  KeyboardLayoutId,
  LearnedWords,
  SavedMessage,
  SessionRecord,
} from './communications';
import { SavedCalibrationProfile } from './gestureCalibration';

export type TextScale = 'standard' | 'large' | 'xlarge';

export type ConfirmMode = 'safe' | 'all' | 'off';

export interface HelpPhrase {
  id: string;
  label: string;
  message: string;
  category: 'Comfort' | 'Care' | 'Urgent';
}

export interface AppSettings {
  /** `system` follows the operating system setting. */
  theme: 'light' | 'dark' | 'system';
  textScale: TextScale;
  highContrastFocus: boolean;
  contrast: 'standard' | 'high';
  /** `system` follows the operating system setting. */
  motion: 'system' | 'reduced';
  /** 3D pictures and light effects. `auto` leaves them out on computers that would struggle. */
  effects: 'auto' | 'full' | 'off';
  writeLayout: KeyboardLayoutId;
  confirmMode: ConfirmMode;
  learnWords: boolean;
  scanIntervalMs: number;
  dwellGuardMs: number;
  ttsEnabled: boolean;
  ttsRate: number;
  ttsPitch: number;
  ttsVolume: number;
  ttsVoiceURI: string;
  defaultSignalCondition: SignalCondition;
  notchFilterEnabled: boolean;
  /** Time per key inside a chosen row. Null: the same as for rows. */
  keyIntervalMs: number | null;
  /** Pause after a selection by switch, Space or button. Null: the same as `dwellGuardMs`. */
  keyGuardMs: number | null;
  /** Rounds without a choice before scanning stops by itself. */
  scanRounds: number;
  /** Start scanning when Write or Help is opened. */
  autoScan: boolean;
  /** Closes an unanswered Help confirmation without speaking. 0: never. */
  helpTimeoutS: number;
  /** How long short confirmations stay on screen. */
  feedbackMs: number;
  showSuggestions: boolean;
  /** Speak a sentence in Read as soon as it is chosen. */
  autoReadSentence: boolean;
  readFontSize: number;
  controlSize: 'standard' | 'large';
  density: 'comfortable' | 'compact';
  scanHighlight: 'standard' | 'strong';
  /** Announce the highlighted row or key to screen readers. */
  announceScan: boolean;
  chartEvents: boolean;
  chartLimits: boolean;
  chartBaseline: boolean;
  chartRaw: boolean;
  chartSeconds: number;
}

/** The one place for adjustable ranges: used when loading, and by every control. */
export const SETTING_RANGE = {
  scanIntervalMs: { min: 600, max: 3500, step: 100 },
  dwellGuardMs: { min: 150, max: 1000, step: 50 },
  ttsRate: { min: 0.5, max: 1.5, step: 0.05 },
  ttsPitch: { min: 0.7, max: 1.4, step: 0.05 },
  ttsVolume: { min: 0, max: 1, step: 0.05 },
  readFontSize: { min: 16, max: 44, step: 2 },
} as const;

/** Values offered where no range has been established by testing with people. */
export const SETTING_CHOICES = {
  scanRounds: [2, 3, 5, 10],
  helpTimeoutS: [0, 15, 30, 60, 120],
  feedbackMs: [6000, 10000, 20000, 30000],
  chartSeconds: [2, 5, 10, 15],
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  textScale: 'standard',
  highContrastFocus: true,
  contrast: 'standard',
  motion: 'system',
  effects: 'auto',
  writeLayout: 'qwerty',
  confirmMode: 'safe',
  learnWords: true,
  scanIntervalMs: 1400,
  dwellGuardMs: 300,
  ttsEnabled: true,
  ttsRate: 0.95,
  ttsPitch: 1.0,
  ttsVolume: 1.0,
  ttsVoiceURI: '',
  defaultSignalCondition: 'stable',
  notchFilterEnabled: true,
  keyIntervalMs: null,
  keyGuardMs: null,
  scanRounds: 3,
  autoScan: false,
  helpTimeoutS: 0,
  feedbackMs: 6000,
  showSuggestions: true,
  autoReadSentence: false,
  readFontSize: 24,
  controlSize: 'standard',
  density: 'comfortable',
  scanHighlight: 'standard',
  announceScan: false,
  chartEvents: true,
  chartLimits: true,
  chartBaseline: false,
  chartRaw: false,
  chartSeconds: 5,
};

export const DEFAULT_HELP_PHRASES: HelpPhrase[] = [
  {
    id: 'help-water',
    label: 'Need Water',
    message: 'I would like a glass of water please.',
    category: 'Comfort',
  },
  {
    id: 'help-position',
    label: 'Adjust Position',
    message: 'Please help me adjust my seating or pillow position.',
    category: 'Comfort',
  },
  {
    id: 'help-temp',
    label: 'Room Temperature',
    message: 'I feel too warm or too cold. Please check the room temperature.',
    category: 'Comfort',
  },
  {
    id: 'help-lights',
    label: 'Adjust Lights',
    message: 'Please adjust the lighting in the room.',
    category: 'Comfort',
  },
  {
    id: 'help-caregiver',
    label: 'Call Caregiver',
    message: 'Please ask a caregiver or family member to come speak with me.',
    category: 'Care',
  },
  {
    id: 'help-bathroom',
    label: 'Bathroom Assistance',
    message: 'I need assistance going to the bathroom.',
    category: 'Care',
  },
  {
    id: 'help-electrodes',
    label: 'Check Sensors',
    message: 'Please check the placement of the EOG headset or electrodes.',
    category: 'Care',
  },
  {
    id: 'help-medication',
    label: 'Medication Check',
    message: 'Please check my scheduled medication time.',
    category: 'Care',
  },
  {
    id: 'help-pain',
    label: 'Discomfort or Pain',
    message: 'I am experiencing pain or physical discomfort. Please check on me soon.',
    category: 'Urgent',
  },
  {
    id: 'help-urgent',
    label: 'Urgent Assistance',
    message: 'I need immediate assistance right now.',
    category: 'Urgent',
  },
];

/** Invented entries that earlier versions added on first start. Removed when found. */
const LEGACY_DEMO_SESSION_IDS = new Set(['demo-1', 'demo-2', 'demo-3']);

export const INITIAL_SAVED_MESSAGES: SavedMessage[] = [
  {
    id: 'msg-starter-1',
    text: 'HELLO, I AM USING NEUROBRIDGE TO COMMUNICATE.',
    savedAt: '2026-12-23T09:00:00.000Z',
  },
  {
    id: 'msg-starter-2',
    text: 'PLEASE WAIT A MOMENT, I AM COMPOSING A MESSAGE.',
    savedAt: '2026-12-23T09:05:00.000Z',
  },
];

const STORAGE_KEYS = {
  settings: 'neurobridge.settings.v1',
  calibration: 'neurobridge.calibration.v1',
  calibrationProfiles: 'neurobridge.calibrationProfiles.v1',
  sessions: 'neurobridge.sessions.v1',
  helpPhrases: 'neurobridge.helpPhrases.v1',
  savedMessages: 'neurobridge.savedMessages.v1',
  phraseUsage: 'neurobridge.phraseUsage.v1',
  learnedWords: 'neurobridge.learnedWords.v1',
  draft: 'neurobridge.draft.v1',
  channelMap: 'neurobridge.channelMap.v1',
  lastConnection: 'neurobridge.lastConnection.v1',
  sidebar: 'neurobridge.sidebar.v1',
  readTab: 'neurobridge.readTab.v1',
  navigation: 'neurobridge.navigation.v1',
} as const;

function safeGetRawItem(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = safeGetRawItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

/** Names shown to the user for what could not be stored. */
const RECORD_NAMES: Record<keyof typeof STORAGE_KEYS, string> = {
  settings: 'settings',
  calibration: 'calibration in use',
  calibrationProfiles: 'calibration profiles',
  sessions: 'session history',
  helpPhrases: 'help phrases',
  savedMessages: 'saved messages',
  phraseUsage: 'often used phrases',
  learnedWords: 'learned words',
  draft: 'message being written',
  channelMap: 'device channels',
  lastConnection: 'last connection',
  sidebar: 'width of the navigation',
  readTab: 'part of Read that opens',
  navigation: 'favourites and folded groups',
};

type StorageProblemListener = (failed: boolean, records: string[]) => void;
let storageProblemListener: StorageProblemListener | null = null;
/** Newest state of each record that is not stored, by key. Each leaves only when it is stored itself. */
const unsaved = new Map<string, string>();

/** What is not stored at the moment, in words. */
export function unsavedRecords(): string[] {
  return (Object.keys(STORAGE_KEYS) as Array<keyof typeof STORAGE_KEYS>).filter((k) => unsaved.has(STORAGE_KEYS[k])).map((k) => RECORD_NAMES[k]);
}

/**
 * Lets the app tell the user when their changes cannot be kept: true as long as any record is
 * not stored. A failure from before the listener was set is reported at once.
 */
export function onStorageProblem(listener: StorageProblemListener | null): void {
  storageProblemListener = listener;
  if (unsaved.size > 0) listener?.(true, unsavedRecords());
}

/** True only when the browser accepted the value. */
function store(key: string, text: string): boolean {
  try {
    if (!window.localStorage) return false;
    window.localStorage.setItem(key, text);
    return true;
  } catch {
    // Full storage or private browsing. The app keeps working from memory.
    return false;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  const text = JSON.stringify(value);
  if (store(key, text)) {
    unsaved.delete(key);
    // There may be room again for what failed before.
    for (const [other, waiting] of [...unsaved]) if (store(other, waiting)) unsaved.delete(other);
  } else {
    unsaved.set(key, text);
  }
  storageProblemListener?.(unsaved.size > 0, unsavedRecords());
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

type NumericSetting = keyof typeof SETTING_RANGE;

export function sanitizeSettings(raw: unknown): AppSettings {
  if (!isPlainObject(raw)) return { ...DEFAULT_SETTINGS };
  const ranged = (key: NumericSetting) => clampFinite(raw[key], SETTING_RANGE[key].min, SETTING_RANGE[key].max, DEFAULT_SETTINGS[key]);
  const optional = (value: unknown, like: NumericSetting) =>
    typeof value === 'number' && Number.isFinite(value) ? clampFinite(value, SETTING_RANGE[like].min, SETTING_RANGE[like].max, value) : null;
  const choice = (key: keyof typeof SETTING_CHOICES) =>
    (SETTING_CHOICES[key] as readonly number[]).includes(raw[key] as number) ? (raw[key] as number) : DEFAULT_SETTINGS[key];
  const flag = (key: 'autoScan' | 'showSuggestions' | 'autoReadSentence' | 'announceScan' | 'chartEvents' | 'chartLimits' | 'chartBaseline' | 'chartRaw') =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : DEFAULT_SETTINGS[key];
  const theme = oneOf(raw.theme, ['light', 'dark', 'system'], DEFAULT_SETTINGS.theme);
  const textScale: TextScale =
    raw.textScale === 'standard' || raw.textScale === 'large' || raw.textScale === 'xlarge'
      ? raw.textScale
      : DEFAULT_SETTINGS.textScale;
  const defaultSignalCondition: SignalCondition =
    raw.defaultSignalCondition === 'stable' ||
    raw.defaultSignalCondition === 'drift' ||
    raw.defaultSignalCondition === 'artifact'
      ? raw.defaultSignalCondition
      : DEFAULT_SETTINGS.defaultSignalCondition;

  return {
    theme,
    textScale,
    highContrastFocus:
      typeof raw.highContrastFocus === 'boolean'
        ? raw.highContrastFocus
        : DEFAULT_SETTINGS.highContrastFocus,
    contrast: raw.contrast === 'high' ? 'high' : 'standard',
    motion: raw.motion === 'reduced' ? 'reduced' : 'system',
    effects: raw.effects === 'full' || raw.effects === 'off' ? raw.effects : 'auto',
    writeLayout: oneOf(raw.writeLayout, ['qwerty', 'alpha', 'scan', 'symbols'], DEFAULT_SETTINGS.writeLayout),
    confirmMode: oneOf(raw.confirmMode, ['safe', 'all', 'off'], DEFAULT_SETTINGS.confirmMode),
    learnWords: typeof raw.learnWords === 'boolean' ? raw.learnWords : DEFAULT_SETTINGS.learnWords,
    scanIntervalMs: ranged('scanIntervalMs'),
    dwellGuardMs: ranged('dwellGuardMs'),
    ttsEnabled:
      typeof raw.ttsEnabled === 'boolean' ? raw.ttsEnabled : DEFAULT_SETTINGS.ttsEnabled,
    ttsRate: ranged('ttsRate'),
    ttsPitch: ranged('ttsPitch'),
    ttsVolume: ranged('ttsVolume'),
    ttsVoiceURI:
      typeof raw.ttsVoiceURI === 'string' ? raw.ttsVoiceURI : DEFAULT_SETTINGS.ttsVoiceURI,
    defaultSignalCondition,
    notchFilterEnabled:
      typeof raw.notchFilterEnabled === 'boolean'
        ? raw.notchFilterEnabled
        : DEFAULT_SETTINGS.notchFilterEnabled,
    keyIntervalMs: optional(raw.keyIntervalMs, 'scanIntervalMs'),
    keyGuardMs: optional(raw.keyGuardMs, 'dwellGuardMs'),
    scanRounds: choice('scanRounds'),
    autoScan: flag('autoScan'),
    helpTimeoutS: choice('helpTimeoutS'),
    feedbackMs: choice('feedbackMs'),
    showSuggestions: flag('showSuggestions'),
    autoReadSentence: flag('autoReadSentence'),
    readFontSize: ranged('readFontSize'),
    controlSize: raw.controlSize === 'large' ? 'large' : 'standard',
    density: raw.density === 'compact' ? 'compact' : 'comfortable',
    scanHighlight: raw.scanHighlight === 'strong' ? 'strong' : 'standard',
    announceScan: flag('announceScan'),
    chartEvents: flag('chartEvents'),
    chartLimits: flag('chartLimits'),
    chartBaseline: flag('chartBaseline'),
    chartRaw: flag('chartRaw'),
    chartSeconds: choice('chartSeconds'),
  };
}

export function loadSettings(): AppSettings {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.settings, {});
  return sanitizeSettings(loaded);
}

export function saveSettings(settings: AppSettings): void {
  safeWriteJson(STORAGE_KEYS.settings, sanitizeSettings(settings));
}

export function loadCalibration(): CalibrationProfile {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.calibration, {});
  if (!isPlainObject(loaded)) return { ...DEFAULT_CALIBRATION_PROFILE };
  return {
    isCalibrated:
      typeof loaded.isCalibrated === 'boolean'
        ? loaded.isCalibrated
        : DEFAULT_CALIBRATION_PROFILE.isCalibrated,
    savedAt: typeof loaded.savedAt === 'string' ? loaded.savedAt : DEFAULT_CALIBRATION_PROFILE.savedAt,
    horizontalLeftThresholdUv: clampFinite(
      loaded.horizontalLeftThresholdUv,
      -400,
      -10,
      DEFAULT_CALIBRATION_PROFILE.horizontalLeftThresholdUv
    ),
    horizontalRightThresholdUv: clampFinite(
      loaded.horizontalRightThresholdUv,
      10,
      400,
      DEFAULT_CALIBRATION_PROFILE.horizontalRightThresholdUv
    ),
    verticalUpThresholdUv: clampFinite(
      loaded.verticalUpThresholdUv,
      10,
      400,
      DEFAULT_CALIBRATION_PROFILE.verticalUpThresholdUv
    ),
    verticalDownThresholdUv: clampFinite(
      loaded.verticalDownThresholdUv,
      -400,
      -10,
      DEFAULT_CALIBRATION_PROFILE.verticalDownThresholdUv
    ),
    blinkThresholdUv: clampFinite(
      loaded.blinkThresholdUv,
      20,
      500,
      DEFAULT_CALIBRATION_PROFILE.blinkThresholdUv
    ),
    baselineNoiseUv: clampFinite(
      loaded.baselineNoiseUv,
      0,
      200,
      DEFAULT_CALIBRATION_PROFILE.baselineNoiseUv
    ),
    note: typeof loaded.note === 'string' ? loaded.note : DEFAULT_CALIBRATION_PROFILE.note,
  };
}

export function saveCalibration(profile: CalibrationProfile): void {
  safeWriteJson(STORAGE_KEYS.calibration, profile);
}

export function loadSessions(): SessionRecord[] {
  const raw = safeGetRawItem(STORAGE_KEYS.sessions);
  if (raw === null) return [];
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.sessions, []);
  if (!Array.isArray(loaded)) return [];
  return loaded.filter(
    (s): s is SessionRecord =>
      isPlainObject(s) &&
      typeof s.id === 'string' &&
      !LEGACY_DEMO_SESSION_IDS.has(s.id) &&
      typeof s.timestamp === 'string' &&
      (s.type === 'recording' ||
        s.type === 'write' ||
        s.type === 'read' ||
        s.type === 'help' ||
        s.type === 'calibration') &&
      typeof s.title === 'string' &&
      typeof s.summary === 'string' &&
      (s.dataSource === 'simulated' || s.dataSource === 'recorded' || s.dataSource === 'live' || s.dataSource === 'manual')
  );
}

export function saveSessions(sessions: SessionRecord[]): void {
  safeWriteJson(STORAGE_KEYS.sessions, sessions);
}

export function loadHelpPhrases(): HelpPhrase[] {
  const raw = safeGetRawItem(STORAGE_KEYS.helpPhrases);
  if (raw === null) return DEFAULT_HELP_PHRASES;
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.helpPhrases, DEFAULT_HELP_PHRASES);
  if (!Array.isArray(loaded)) return DEFAULT_HELP_PHRASES;
  const valid = loaded.filter(
    (p): p is HelpPhrase =>
      isPlainObject(p) &&
      typeof p.id === 'string' &&
      typeof p.label === 'string' &&
      typeof p.message === 'string' &&
      (p.category === 'Comfort' || p.category === 'Care' || p.category === 'Urgent')
  );
  return valid.length > 0 ? valid : DEFAULT_HELP_PHRASES;
}

export function saveHelpPhrases(phrases: HelpPhrase[]): void {
  safeWriteJson(STORAGE_KEYS.helpPhrases, phrases);
}

export function loadSavedMessages(): SavedMessage[] {
  const raw = safeGetRawItem(STORAGE_KEYS.savedMessages);
  if (raw === null) return INITIAL_SAVED_MESSAGES;
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.savedMessages, []);
  if (!Array.isArray(loaded)) return INITIAL_SAVED_MESSAGES;
  return loaded.filter(
    (m): m is SavedMessage =>
      isPlainObject(m) &&
      typeof m.id === 'string' &&
      typeof m.text === 'string' &&
      typeof m.savedAt === 'string'
  );
}

export function saveSavedMessages(messages: SavedMessage[]): void {
  safeWriteJson(STORAGE_KEYS.savedMessages, messages);
}

export function loadPhraseUsage(): Record<string, number> {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.phraseUsage, {});
  if (!isPlainObject(loaded)) return {};
  const cleaned: Record<string, number> = {};
  for (const [k, v] of Object.entries(loaded)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) cleaned[k] = v;
  }
  return cleaned;
}

export function savePhraseUsage(usage: Record<string, number>): void {
  safeWriteJson(STORAGE_KEYS.phraseUsage, usage);
}

/** A damaged profile must never reach the recogniser, where NaN would disable every limit. */
function hasUsableThresholds(t: unknown): boolean {
  if (!isPlainObject(t)) return false;
  const required = [
    'baselineHorizontalUv',
    'baselineVerticalUv',
    'noiseStdDevUv',
    'rmsDiffNoiseUv',
    'horizontalLeftThresholdUv',
    'horizontalRightThresholdUv',
    'blinkThresholdUv',
    'doubleBlinkMinGapMs',
    'doubleBlinkMaxGapMs',
    'uncertaintyBandRatio',
    'maxNoiseRatioFactor',
  ];
  if (!required.every((k) => typeof t[k] === 'number' && Number.isFinite(t[k]))) return false;
  const n = t as Record<string, number>;
  return (
    n.horizontalLeftThresholdUv < n.baselineHorizontalUv &&
    n.horizontalRightThresholdUv > n.baselineHorizontalUv &&
    n.blinkThresholdUv > n.baselineVerticalUv
  );
}

export function isUsableProfile(p: unknown): p is SavedCalibrationProfile {
  return (
    isPlainObject(p) &&
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    isPlainObject(p.profile) &&
    (p.source === 'SIMULATED' || p.source === 'NPG_LITE') &&
    hasUsableThresholds(p.thresholds) &&
    isPlainObject(p.qualityReport)
  );
}

export function loadSavedCalibrationProfiles(): SavedCalibrationProfile[] {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.calibrationProfiles, []);
  return Array.isArray(loaded) ? loaded.filter(isUsableProfile) : [];
}

export function saveSavedCalibrationProfiles(profiles: SavedCalibrationProfile[]): void {
  safeWriteJson(STORAGE_KEYS.calibrationProfiles, profiles);
}

export function loadLearnedWords(): LearnedWords {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.learnedWords, null);
  if (!isPlainObject(loaded)) return EMPTY_LEARNED;
  const counts = (v: unknown) =>
    isPlainObject(v)
      ? Object.fromEntries(
          Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)
        )
      : {};
  return { words: counts(loaded.words), pairs: counts(loaded.pairs) };
}

export function saveLearnedWords(learned: LearnedWords): void {
  safeWriteJson(STORAGE_KEYS.learnedWords, learned);
}

/** The unfinished message, so that leaving WRITE or closing the browser loses nothing. */
export function loadDraft(): string {
  const loaded = safeReadJson<unknown>(STORAGE_KEYS.draft, '');
  return typeof loaded === 'string' ? loaded.slice(0, 5000) : '';
}

export function saveDraft(text: string): void {
  safeWriteJson(STORAGE_KEYS.draft, text);
}

/** Which device channel carries which eye signal. Channel numbers start at 0. */
export interface ChannelMap {
  horizontal: number;
  vertical: number;
  invertHorizontal: boolean;
  invertVertical: boolean;
}

export const DEFAULT_CHANNEL_MAP: ChannelMap = {
  horizontal: 0,
  vertical: 1,
  invertHorizontal: false,
  invertVertical: false,
};

export function loadChannelMap(): ChannelMap {
  const m = safeReadJson<unknown>(STORAGE_KEYS.channelMap, null);
  if (!isPlainObject(m)) return DEFAULT_CHANNEL_MAP;
  const channel = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 6 ? v : fallback;
  return {
    horizontal: channel(m.horizontal, 0),
    vertical: channel(m.vertical, 1),
    invertHorizontal: m.invertHorizontal === true,
    invertVertical: m.invertVertical === true,
  };
}

export function saveChannelMap(map: ChannelMap): void {
  safeWriteJson(STORAGE_KEYS.channelMap, map);
}

/** The last time a device really connected. Kept so it can be shown after a restart. */
export interface LastConnection {
  at: string;
  name: string;
  transport: 'bluetooth' | 'usb';
}

export function loadLastConnection(): LastConnection | null {
  const c = safeReadJson<unknown>(STORAGE_KEYS.lastConnection, null);
  return isPlainObject(c) &&
    typeof c.at === 'string' &&
    !Number.isNaN(Date.parse(c.at)) &&
    typeof c.name === 'string' &&
    (c.transport === 'bluetooth' || c.transport === 'usb')
    ? { at: c.at, name: c.name, transport: c.transport }
    : null;
}

export function saveLastConnection(c: LastConnection | null): void {
  safeWriteJson(STORAGE_KEYS.lastConnection, c);
}

/** What fills the storage of the browser, in characters, largest first. Null when it cannot be read. */
export function storedParts(): Array<[string, number]> | null {
  const groups: Array<[string, Array<keyof typeof STORAGE_KEYS>]> = [
    ['History', ['sessions']],
    ['Calibrations', ['calibration', 'calibrationProfiles']],
    ['Messages and Help requests', ['draft', 'savedMessages', 'helpPhrases']],
    ['Word suggestions', ['phraseUsage', 'learnedWords']],
    ['Settings', ['settings', 'channelMap', 'lastConnection', 'sidebar', 'readTab', 'navigation']],
  ];
  try {
    return groups
      .map(([name, keys]): [string, number] => [
        name,
        keys.reduce((n, k) => {
          const value = window.localStorage.getItem(STORAGE_KEYS[k]);
          return value === null ? n : n + STORAGE_KEYS[k].length + value.length;
        }, 0),
      ])
      .sort((a, b) => b[1] - a[1]);
  } catch {
    return null;
  }
}

/** Whether the navigation beside the page shows only symbols. */
export function loadSidebarCollapsed(): boolean {
  return safeReadJson<unknown>(STORAGE_KEYS.sidebar, false) === true;
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  safeWriteJson(STORAGE_KEYS.sidebar, collapsed);
}

/** The part of Read that opens first. It stays as chosen, for people who cannot switch by themselves. */
export type ReadTab = 'texts' | 'phrases';

export const loadReadTab = (): ReadTab => (safeReadJson<unknown>(STORAGE_KEYS.readTab, 'texts') === 'phrases' ? 'phrases' : 'texts');
export const saveReadTab = (tab: ReadTab): void => safeWriteJson(STORAGE_KEYS.readTab, tab);

/** Folded groups, favourites and the screens used last. What it means is checked where it is used. */
export const loadNavigation = (): unknown => safeReadJson<unknown>(STORAGE_KEYS.navigation, null);
export const saveNavigation = (nav: object): void => safeWriteJson(STORAGE_KEYS.navigation, nav);

export function resetAllLocalData(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    Object.values(STORAGE_KEYS).forEach((k) => window.localStorage.removeItem(k));
    // Everything is gone on purpose, so nothing is waiting to be stored any more.
    unsaved.clear();
    storageProblemListener?.(false, []);
  } catch {
    // Ignore
  }
}
