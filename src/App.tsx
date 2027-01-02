/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { applyAppearance, resolveTheme } from './utils/appearance';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Circle, Menu, Moon, Settings, Square, Star, Sun } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DeviceChip } from './components/DeviceChip';
import { EffectsContext, useAllowedEffects } from './components/effects';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HelpModeView } from './components/HelpModeView';
import { MotionRoot } from './components/Motion';
import { Notifications } from './components/Notifications';
import { PhraseBoard } from './components/PhraseBoard';
import { ReadModeView } from './components/ReadModeView';
import { RecordingGuard } from './components/RecordingGuard';
import { Finder } from './components/Finder';
import { Sidebar, TabBar } from './components/Sidebar';
import { SignalBar } from './components/SignalBar';
import { WriteModeView } from './components/WriteModeView';
import { Toaster, toast } from './components/Toaster';
import { ScreenSkeleton } from './components/ScreenSkeleton';
import { screen } from './components/screen';
import { Notice, useMedia, ViewContext } from './components/ui';
import { fadeColours, rememberIcon, useLitCards } from './motion';
import { EMPTY_NAV, NAV_GROUPS, NavState, Place, RecognitionTab, iconOf, placeNow, placeOf, readNavState, toggled, visited } from './navigation';
import { ReadingDocument, SAMPLE_DOCUMENTS } from './data/documents';
import { useNpgLite } from './device/useNpgLite';
import { resolveActiveCalibration } from './engine/calibration';
import { EogEngine, MAX_RECORDING_MS } from './engine/engine';
import { EngineProvider, useConfigurationLocked, useEngine, useEngineSnapshot, useGestureCommands } from './engine/react';
import { SignalRecording } from './engine/recording';
import { useSpeech } from './hooks/useSpeech';
import { AdvancedPage } from './components/advanced/sections';
import { useDiagnostics } from './hooks/useDiagnostics';
import { useRecordings } from './hooks/useRecordings';
import { MAX_RECORDINGS, DraftController, LogSession, VIEW_TITLE, ViewId } from './types';
import { EMPTY_LEARNED, LearnedWords, SavedMessage, SessionRecord, learnFromMessage } from './utils/communications';
import {
  CONDITION_PRESETS,
  CalibrationProfile,
  DEFAULT_CALIBRATION_PROFILE,
  DEFAULT_SIMULATION_CONFIG,
  SimulationConfig,
  formatDurationMs,
} from './utils/eogSimulator';
import { SavedCalibrationProfile } from './utils/gestureCalibration';
import {
  AppSettings,
  ChannelMap,
  DEFAULT_CHANNEL_MAP,
  DEFAULT_HELP_PHRASES,
  DEFAULT_SETTINGS,
  HelpPhrase,
  INITIAL_SAVED_MESSAGES,
  LastConnection,
  loadCalibration,
  loadChannelMap,
  loadDraft,
  loadHelpPhrases,
  loadLastConnection,
  loadLearnedWords,
  loadPhraseUsage,
  loadSavedCalibrationProfiles,
  loadSavedMessages,
  loadSessions,
  loadSettings,
  ReadTab,
  loadReadTab,
  loadNavigation,
  saveNavigation,
  loadSidebarCollapsed,
  saveReadTab,
  onStorageProblem,
  resetAllLocalData,
  saveCalibration,
  saveChannelMap,
  saveDraft,
  saveHelpPhrases,
  saveLastConnection,
  saveLearnedWords,
  savePhraseUsage,
  saveSavedCalibrationProfiles,
  saveSavedMessages,
  saveSessions,
  saveSettings,
  saveSidebarCollapsed,
} from './utils/storage';

// Setup and research screens load when first opened. The communication screens are always ready.
const SignalMonitorView = screen(() => import('./components/SignalMonitorView').then((m) => m.SignalMonitorView));
const ControlCentreView = screen(() => import('./components/ControlCentreView').then((m) => m.ControlCentreView));
const PhraseLibraryView = screen(() => import('./components/PhraseLibraryView').then((m) => m.PhraseLibraryView));
const RecordingsView = screen(() => import('./components/RecordingsView').then((m) => m.RecordingsView));
const RecognitionView = screen(() => import('./components/RecognitionView').then((m) => m.RecognitionView));
const SessionAnalyticsView = screen(() => import('./components/SessionAnalyticsView').then((m) => m.SessionAnalyticsView));
const SignalLabView = screen(() => import('./components/SignalLabView').then((m) => m.SignalLabView));
const SignalVisualizerView = screen(() => import('./components/SignalVisualizerView').then((m) => m.SignalVisualizerView));
const FftView = screen(() => import('./components/FftView').then((m) => m.FftView));
const CalibrationView = screen(() => import('./components/CalibrationView').then((m) => m.CalibrationView));
const HardwareView = screen(() => import('./components/hardware/HardwareView').then((m) => m.HardwareView));
const DeviceView = screen(() => import('./components/DeviceView').then((m) => m.DeviceView));
const SessionHistoryView = screen(() => import('./components/SessionHistoryView').then((m) => m.SessionHistoryView));
const SettingsView = screen(() => import('./components/SettingsView').then((m) => m.SettingsView));
const AdvancedView = screen(() => import('./components/advanced/AdvancedView').then((m) => m.AdvancedView));
/** Fetched one after another while the browser has nothing to do, so that screens open at once. */
const LATER = [PhraseLibraryView, SettingsView, DeviceView, RecordingsView, ControlCentreView, SignalMonitorView, SignalVisualizerView, FftView, CalibrationView, SessionHistoryView, SessionAnalyticsView, RecognitionView, HardwareView, SignalLabView, AdvancedView];
function useScreensInAdvance() {
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let stopped = false;
    // Safari does not know this function.
    const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined;
    const whenIdle = (run: () => void) => (idle ? idle(run) : window.setTimeout(run, 200));
    // One that cannot be fetched is asked for again when its screen is opened, and only then is it an error.
    const next = (i: number) => !stopped && i < LATER.length && whenIdle(() => void LATER[i].fetch().then(() => next(i + 1), () => undefined));
    const id = window.setTimeout(() => next(0), 2000);
    return () => {
      stopped = true;
      window.clearTimeout(id);
    };
  }, []);
}
const loadNav = () => readNavState(loadNavigation());

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

/** A change without its part that belongs to a running recording. */
function withoutMainsFilter<T extends object>(patch: T): T {
  const rest: T & { notchFilterEnabled?: unknown; powerlineHz?: unknown } = { ...patch };
  delete rest.notchFilterEnabled;
  delete rest.powerlineHz;
  return rest;
}

/** A finished recording in the Session History. */
const recordingEntry = (r: SignalRecording) => ({
  type: 'recording' as const,
  title: r.name,
  summary: `${r.frames.length.toLocaleString()} samples at ${r.sampleRateHz} Hz, ${r.markers.length} markers.`,
  durationMs: r.frames[r.frames.length - 1].timeMs,
  detail: 'This entry does not contain the samples. Download them under Recordings to have a copy of your own.',
});

/** State that is written to local storage whenever it changes. */
function useStored<T>(load: () => T, save: (value: T) => void) {
  const [value, setValue] = useState<T>(load);
  useEffect(() => save(value), [save, value]);
  return [value, setValue] as const;
}

/** The message being written. Lives above the screens so leaving WRITE loses nothing. */
function useDraft(): DraftController & { reset: () => void } {
  const [draft, setDraft] = useState(() => ({ text: loadDraft(), history: [] as string[] }));
  useEffect(() => saveDraft(draft.text), [draft.text]);
  const update = useCallback((change: (previous: string) => string) => {
    setDraft((d) => {
      const text = change(d.text);
      return text === d.text ? d : { text, history: [...d.history.slice(-29), d.text] };
    });
  }, []);
  const undo = useCallback(() => {
    setDraft((d) => (d.history.length ? { text: d.history[d.history.length - 1], history: d.history.slice(0, -1) } : d));
  }, []);
  const reset = useCallback(() => setDraft({ text: '', history: [] }), []);
  return { text: draft.text, canUndo: draft.history.length > 0, update, undo, reset };
}

/** The theme in effect. With `system` it changes together with the computer. */
function useResolvedTheme(choice: AppSettings['theme']): 'light' | 'dark' {
  const light = useMedia('(prefers-color-scheme: light)');
  return choice === 'system' ? (light ? 'light' : 'dark') : choice;
}

export default function App() {
  const [engine] = useState(() => new EogEngine());
  return (
    <EngineProvider engine={engine}>
      <Shell />
    </EngineProvider>
  );
}

function Shell() {
  const engine = useEngine();
  const signal = useEngineSnapshot();

  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  /** Names of what is not stored, separated by commas. Empty when everything is. */
  const [unsaved, setUnsaved] = useState('');
  const storageFailed = unsaved !== '';

  const [settings, setSettings] = useStored(loadSettings, saveSettings);
  const [calibration, setCalibration] = useStored<CalibrationProfile>(loadCalibration, saveCalibration);
  const [profiles, setProfiles] = useStored<SavedCalibrationProfile[]>(loadSavedCalibrationProfiles, saveSavedCalibrationProfiles);
  const [sessions, setSessions] = useStored<SessionRecord[]>(loadSessions, saveSessions);
  const [helpPhrases, setHelpPhrases] = useStored<HelpPhrase[]>(loadHelpPhrases, saveHelpPhrases);
  const [savedMessages, setSavedMessages] = useStored<SavedMessage[]>(loadSavedMessages, saveSavedMessages);
  const [phraseUsage, setPhraseUsage] = useStored<Record<string, number>>(loadPhraseUsage, savePhraseUsage);
  const [learned, setLearned] = useStored<LearnedWords>(loadLearnedWords, saveLearnedWords);
  const [channelMap, setChannelMap] = useStored<ChannelMap>(loadChannelMap, saveChannelMap);
  const [lastConnection, setLastConnection] = useStored<LastConnection | null>(loadLastConnection, saveLastConnection);
  const [sidebarCollapsed, setSidebarCollapsed] = useStored<boolean>(loadSidebarCollapsed, saveSidebarCollapsed);
  const [readTab, setReadTab] = useStored<ReadTab>(loadReadTab, saveReadTab);
  const [advancedSection, setAdvancedSection] = useState<AdvancedPage>('overview');
  const [recognitionTab, setRecognitionTab] = useState<RecognitionTab>('overview');
  const [nav, setNav] = useStored<NavState>(loadNav, saveNavigation);
  const draft = useDraft();

  const [documents, setDocuments] = useState<ReadingDocument[]>(SAMPLE_DOCUMENTS);
  const [place, setPlace] = useState({ docId: SAMPLE_DOCUMENTS[0].id, index: 0 });

  const [simConfig, setSimConfig] = useState<SimulationConfig>(() => ({
    ...DEFAULT_SIMULATION_CONFIG,
    ...CONDITION_PRESETS[settings.defaultSignalCondition],
    notchFilterEnabled: settings.notchFilterEnabled,
  }));

  const speech = useSpeech(settings);
  const device = useNpgLite(engine, channelMap, setLastConnection);
  const diagnostics = useDiagnostics(engine);
  const theme = useResolvedTheme(settings.theme);
  useScreensInAdvance();

  useEffect(() => {
    onStorageProblem((_, records) => setUnsaved(records.join(', ')));
    return () => onStorageProblem(null);
  }, []);

  useEffect(() => applyAppearance(settings, theme), [settings, theme]);

  // `locked`: what the engine refused during a recording, it is asked again afterwards.
  const locked = useConfigurationLocked();
  useEffect(() => {
    engine.setSimulation(simConfig);
  }, [engine, simConfig, locked]);
  useEffect(() => engine.setCooldown(settings.dwellGuardMs), [engine, settings.dwellGuardMs]);
  const activeCalibration = useMemo(() => resolveActiveCalibration(calibration, profiles), [calibration, profiles]);
  useEffect(() => engine.setCalibration(activeCalibration), [engine, activeCalibration]);

  // Each screen is a step in the browser history, so the Back button of a phone returns
  // to the previous screen instead of closing NeuroBridge. The address does not change.
  // The place on a screen is kept here too. Left to the browser, it is put back late and
  // gliding, also after a reload, so the page would move under a finger that is about to press.
  const shown = useRef<ViewId>('dashboard');
  const step = useRef(0);
  const places = useRef(new Map<number, number>());
  const backTo = useRef(0);
  const show = useCallback((view: ViewId, to: number) => {
    places.current.set(step.current, window.scrollY);
    step.current = to;
    backTo.current = places.current.get(to) ?? 0;
    shown.current = view;
    setActiveView(view);
    setMenuOpen(false);
    setFinding(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  // With the new screen in the page, and before it is painted.
  useLayoutEffect(() => {
    if (backTo.current) window.scrollTo({ top: backTo.current, behavior: 'instant' });
  }, [activeView]);
  const navigate = useCallback(
    (view: ViewId) => {
      if (view !== shown.current) {
        rememberIcon(view);
        const next = step.current + 1;
        // A new step replaces everything that Forward could reach.
        for (const n of places.current.keys()) if (n >= next) places.current.delete(n);
        window.history.pushState({ view, step: next }, '');
        show(view, next);
      } else show(view, step.current);
    },
    [show]
  );
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    // After a reload the count goes on from the step it was at, so older steps keep their numbers.
    const at = (state: unknown) => Number((state as { step?: unknown } | null)?.step) || 0;
    step.current = at(window.history.state);
    window.history.replaceState({ view: 'dashboard', step: step.current }, '');
    const onBack = (e: PopStateEvent) => {
      const view = (e.state as { view?: unknown } | null)?.view;
      show(typeof view === 'string' && Object.hasOwn(VIEW_TITLE, view) ? (view as ViewId) : 'dashboard', at(e.state));
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [show]);

  // Move focus to the new screen, so screen readers announce it and Tab starts there.
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else mainRef.current?.focus({ preventScroll: true });
    document.title = `${VIEW_TITLE[activeView]} · NeuroBridge`;
  }, [activeView]);

  const here = placeNow({ view: activeView, section: advancedSection, read: readTab, tab: recognitionTab });
  useEffect(() => setNav((n) => visited(n, here.key)), [here.key, setNav]);
  /** Opens a screen, and the part of it that was asked for. */
  const openPlace = useCallback(
    (to: Place) => {
      if (to.view === 'advanced') setAdvancedSection(to.section ?? 'overview');
      if (to.read) setReadTab(to.read);
      // Read opens the way it was left. Asked for once more, it shows the texts.
      else if (to.view === 'read' && shown.current === 'read') setReadTab('texts');
      if (to.view === 'recognition') setRecognitionTab(to.tab ?? 'overview');
      navigate(to.view);
    },
    [navigate, setReadTab]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        setFinding(true);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) return;
      if (e.key === '1') navigate('read');
      else if (e.key === '2') navigate('write');
      else if (e.key === '3') navigate('help');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  // Lowest layer of eye control: a double blink that no screen used leads home.
  useGestureCommands((command) => {
    if (command === 'double_blink' && activeView !== 'dashboard') navigate('dashboard');
  }, { fallback: true });

  const logSession = useCallback<LogSession>(
    (entry) => {
      const { kind } = engine.getSnapshot().source;
      const byEye = engine.dispatching || entry.type === 'recording' || entry.type === 'calibration';
      const dataSource = !byEye ? 'manual' : kind === 'LIVE' ? 'live' : kind === 'RECORDED' ? 'recorded' : 'simulated';
      setSessions((prev) => [{ ...entry, id: newId('sess'), timestamp: new Date().toISOString(), dataSource }, ...prev]);
    },
    [engine, setSessions]
  );

  // Its source was that of the earlier visit, not the one that is active now.
  const recordings = useRecordings(engine, signal.recording !== null, (r) =>
    setSessions((prev) => [{ ...recordingEntry(r), id: newId('sess'), timestamp: r.recordedAt, dataSource: r.origin === 'LIVE' ? 'live' : 'simulated' }, ...prev])
  );
  const { keep, clear: clearRecordings } = recordings;
  const keepRecording = useCallback((r: SignalRecording) => {
    keep(r);
    logSession(recordingEntry(r));
  }, [keep, logSession]);
  /** The list of recordings is on two screens. Whoever is at one of them stays there. */
  const showRecordings = useCallback(() => {
    if (shown.current !== 'device') navigate('recordings');
  }, [navigate]);
  const startRecording = useCallback(() => {
    if (!recordings.full) return void engine.startRecording();
    showRecordings();
    toast(`${MAX_RECORDINGS} recordings are kept already. Delete one you no longer need to record again.`);
  }, [engine, recordings.full, showRecordings]);
  const finishRecording = useCallback(() => {
    const r = engine.stopRecording();
    if (!r) return toast('The recording was empty, so there is nothing to keep.');
    keepRecording(r);
    showRecordings();
    toast(`Recording stopped. You can replay or download it under ${VIEW_TITLE[shown.current]}.`);
  }, [engine, keepRecording, showRecordings]);
  useEffect(() => {
    // Nobody asked for this end. Whoever is writing or asking for help stays where they are.
    engine.onRecordingLimit = () => {
      const r = engine.stopRecording();
      if (!r) return;
      keepRecording(r);
      toast(`The recording reached its limit of ${MAX_RECORDING_MS / 60000} minutes. It ended and was kept under Recordings.`);
    };
    return () => {
      engine.onRecordingLimit = null;
    };
  }, [engine, keepRecording]);
  useEffect(() => {
    engine.onRecordingCut = (r) => {
      keepRecording(r);
      toast('The signal source changed. The recording ended with it and was kept under Recordings.');
    };
    return () => {
      engine.onRecordingCut = null;
    };
  }, [engine, keepRecording]);

  const updateSettings = useCallback(
    (wanted: Partial<AppSettings>) => {
      const patch = engine.configurationLocked ? withoutMainsFilter(wanted) : wanted;
      const { classList, dataset } = document.documentElement;
      const recolours = (patch.theme !== undefined && (resolveTheme(patch.theme) === 'dark') !== classList.contains('dark')) || (patch.contrast !== undefined && patch.contrast !== dataset.contrast);
      if (recolours) fadeColours();
      setSettings((prev) => ({ ...prev, ...patch }));
      const { defaultSignalCondition: condition, notchFilterEnabled: notch } = patch;
      if (condition) setSimConfig((c) => ({ ...c, ...CONDITION_PRESETS[condition] }));
      if (notch !== undefined) setSimConfig((c) => ({ ...c, notchFilterEnabled: notch }));
    },
    [engine, setSettings]
  );

  const updateSimConfig = useCallback(
    (wanted: Partial<SimulationConfig>) => {
      const patch = engine.configurationLocked ? withoutMainsFilter(wanted) : wanted;
      setSimConfig((prev) => ({ ...prev, ...patch }));
      if (patch.notchFilterEnabled !== undefined) {
        const notchFilterEnabled = patch.notchFilterEnabled;
        setSettings((prev) => ({ ...prev, notchFilterEnabled }));
      }
    },
    [engine, setSettings]
  );

  const learn = useCallback(
    (message: string) => {
      if (settings.learnWords) setLearned((prev) => learnFromMessage(prev, message));
    },
    [setLearned, settings.learnWords]
  );

  const countPhrase = useCallback((text: string) => setPhraseUsage((prev) => ({ ...prev, [text]: (prev[text] ?? 0) + 1 })), [setPhraseUsage]);

  /** The only way to change the channels or their direction. Refused while a recording runs. */
  const changeChannelMap = useCallback(
    (map: ChannelMap) => {
      if (!engine.configurationLocked) setChannelMap(map);
    },
    [engine, setChannelMap]
  );

  const resetEverything = useCallback(() => {
    // It would change the direction and the mains filter too, and must not do half of its work.
    if (engine.configurationLocked) return false;
    resetAllLocalData();
    setSettings(DEFAULT_SETTINGS);
    setCalibration(DEFAULT_CALIBRATION_PROFILE);
    setProfiles([]);
    setSessions([]);
    setHelpPhrases(DEFAULT_HELP_PHRASES);
    setSavedMessages(INITIAL_SAVED_MESSAGES);
    setPhraseUsage({});
    setLearned(EMPTY_LEARNED);
    changeChannelMap(DEFAULT_CHANNEL_MAP);
    setLastConnection(null);
    setSidebarCollapsed(false);
    setNav(EMPTY_NAV);
    draft.reset();
    setDocuments(SAMPLE_DOCUMENTS);
    setPlace({ docId: SAMPLE_DOCUMENTS[0].id, index: 0 });
    clearRecordings();
    setSimConfig(DEFAULT_SIMULATION_CONFIG);
    engine.clearLog();
    return true;
  }, [changeChannelMap, clearRecordings, draft, engine, setCalibration, setHelpPhrases, setLastConnection, setLearned, setPhraseUsage, setProfiles, setSavedMessages, setSessions, setSettings, setSidebarCollapsed, setNav]);

  const compose = (phrase: string, ready = true) => {
    draft.update((t) => (t.trim() ? `${t.trim()} ${phrase} ` : `${phrase} `));
    if (ready) countPhrase(phrase);
    navigate('write');
    toast(`Added “${phrase.length > 60 ? `${phrase.slice(0, 59)}…` : phrase}” to your message.`);
  };
  const toggleTheme = () => updateSettings({ theme: theme === 'light' ? 'dark' : 'light' });
  const canvasTheme = `${theme}-${settings.contrast}-${settings.motion}-${settings.textScale}`;
  const effects = useAllowedEffects(settings);
  useLitCards(effects !== 'off');
  const canRecord = signal.source.kind === 'SIMULATED' || signal.source.kind === 'LIVE';

  return (
    <EffectsContext.Provider value={effects}>
    <ViewContext.Provider value={activeView}>
    <MotionRoot calm={settings.motion === 'reduced'}>
    <div className="min-h-screen">
      <a
        href="#main-content"
        // Followed as a link, it would be a step in the history without a screen, and open the Dashboard.
        onClick={(e) => {
          e.preventDefault();
          mainRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
          mainRef.current?.focus({ preventScroll: true });
        }}
        className="nb-btn nb-btn-primary sr-only focus:not-sr-only focus:!fixed focus:!top-3 focus:!left-3 focus:!z-50"
      >
        Skip to main content
      </a>

      <Sidebar
        place={here}
        onOpen={openPlace}
        nav={nav}
        onNav={setNav}
        onFind={() => setFinding(true)}
        navy={settings.contrast !== 'high'}
        mobileOpen={menuOpen}
        onCloseMobile={() => setMenuOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        collapsed={sidebarCollapsed}
        onCollapse={setSidebarCollapsed}
      />

      <div className="nb-page">
        <header className="nb-header">
          <div
            className="nb-glass flex h-16 items-center justify-between gap-3 border-b px-4 max-sm:h-14 max-sm:gap-1 max-sm:pr-3 max-sm:pl-1 max-[22.4rem]:pr-1.5 sm:px-8"
            style={{ borderColor: 'var(--nb-line)' }}
          >
            {/* The path beside the title is shown as far as there is room for it. The title itself is never cut. */}
            <div className="@container flex min-w-0 flex-1 items-center gap-2 max-sm:gap-1">
              <button type="button" aria-label="Open menu" onClick={() => setMenuOpen(true)} className="nb-btn nb-btn-quiet !px-3 lg:hidden">
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="nb-muted hidden shrink-0 text-sm whitespace-nowrap @[25rem]:inline">
                {NAV_GROUPS.find((g) => g.items.includes(here))?.heading}
                <span className="mx-2 opacity-60">/</span>
              </span>
              <h1 className="line-clamp-2 text-[0.9375rem] leading-tight font-semibold tracking-[-0.01em] sm:shrink-0">{VIEW_TITLE[activeView]}</h1>
              {here.title !== VIEW_TITLE[activeView] && (
                <span key={here.key} aria-hidden="true" className="nb-muted nb-fade hidden shrink-0 text-sm whitespace-nowrap @[33rem]:inline">
                  <span className="mr-2 opacity-60">/</span>
                  {here.title}
                </span>
              )}
              <button
                type="button"
                aria-pressed={nav.favourites.includes(here.key)}
                aria-label={`Favourite: ${here.title}`}
                data-tip="Keep in the navigation"
                data-tip-side="below"
                className="nb-btn nb-btn-quiet nb-btn-icon nb-star max-lg:hidden"
                onClick={() => setNav((n) => ({ ...n, favourites: toggled(n.favourites, here.key) }))}
              >
                <Star className="h-4 w-4" fill={nav.favourites.includes(here.key) ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 max-sm:gap-0.5">
            <DeviceChip device={device} onOpen={() => navigate('device')} />
            <button
              type="button"
              className="nb-btn nb-btn-quiet nb-btn-icon max-sm:hidden"
              aria-label={theme === 'light' ? 'Use dark theme' : 'Use light theme'}
              data-tip={theme === 'light' ? 'Dark theme' : 'Light theme'}
              data-tip-side="below"
              onClick={toggleTheme}
            >
              {theme === 'light' ? <Moon className="nb-fade h-[18px] w-[18px]" aria-hidden="true" /> : <Sun className="nb-fade h-[18px] w-[18px]" aria-hidden="true" />}
            </button>
            <button type="button" className="nb-btn nb-btn-quiet nb-btn-icon max-lg:hidden" aria-label="Open settings" data-tip="Settings" data-tip-side="below" onClick={() => navigate('settings')}>
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
            <span className="max-[359px]:hidden">
              <Notifications />
            </span>
            <button
              type="button"
              disabled={!canRecord}
              onClick={() => (signal.recording ? finishRecording() : startRecording())}
              className={`nb-btn nb-btn-small ml-1.5 shrink-0 whitespace-nowrap tabular-nums max-sm:ml-0 ${signal.recording ? 'nb-btn-danger' : ''}`}
            >
              {signal.recording ? (
                <Square className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 fill-current" style={{ color: 'var(--nb-bad)' }} aria-hidden="true" />
              )}
              {signal.recording ? (
                `Stop · ${formatDurationMs(signal.recording.elapsedMs)}`
              ) : (
                <span>
                  Record<span className="max-[430px]:sr-only"> signal</span>
                </span>
              )}
            </button>
            </div>
          </div>
          <SignalBar theme={canvasTheme} />
        </header>

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          aria-label={VIEW_TITLE[activeView]}
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-[calc(1.5rem+var(--nb-bar))] outline-none sm:px-8 sm:pt-8 sm:pb-[calc(2rem+var(--nb-bar))]"
        >
          {storageFailed && (
            <div className="mb-6">
              <Notice tone="warn" live="assertive">
                Changes cannot be saved in this browser right now. Everything keeps working until you close the page. Not saved: {unsaved}.
              </Notice>
            </div>
          )}
          <RecordingGuard recordings={recordings} running={signal.recording !== null} onOpen={showRecordings} />
          <ErrorBoundary key={activeView}>
            <div className="nb-view">
            <span key={`sweep-${activeView}`} aria-hidden="true" className="nb-sweep" />
            <Suspense fallback={<ScreenSkeleton view={activeView} icon={iconOf(activeView)} />}>
              {activeView === 'dashboard' && (
                <DashboardView
                  theme={canvasTheme}
                  sessions={sessions}
                  draft={draft.text}
                  reading={{ document: documents.find((d) => d.id === place.docId) ?? documents[0], index: place.index }}
                  helpPhrases={helpPhrases}
                  recordings={recordings.entries}
                  recordingsLoading={recordings.loading}
                  device={device}
                  lastConnection={lastConnection}
                  phraseUsage={phraseUsage}
                  onCompose={compose}
                  onNavigate={navigate}
                  settings={settings}
                  onOpen={openPlace}
                />
              )}
              {activeView === 'monitor' && (
                <SignalMonitorView theme={canvasTheme} onNavigate={navigate} simConfig={simConfig} onUpdateSimConfig={updateSimConfig} settings={settings} onUpdateSettings={updateSettings} />
              )}
              {activeView === 'control' && <ControlCentreView theme={canvasTheme} onNavigate={navigate} />}
              {activeView === 'analytics' && <SessionAnalyticsView theme={canvasTheme} recordings={recordings.entries} onNavigate={navigate} />}
              {activeView === 'phrases' && (
                <PhraseLibraryView
                  speech={speech}
                  settings={settings}
                  usage={phraseUsage}
                  savedMessages={savedMessages}
                  helpPhrases={helpPhrases}
                  onCompose={compose}
                  onUsed={countPhrase}
                  onDeleteMessage={(id) => setSavedMessages((prev) => prev.filter((m) => m.id !== id))}
                  onAddRequest={(phrase) => setHelpPhrases((prev) => [...prev, phrase])}
                  onDeleteRequest={(id) => setHelpPhrases((prev) => prev.filter((p) => p.id !== id))}
                  onLogSession={logSession}
                  onQuickNeeds={() => openPlace(placeOf('read:phrases')!)}
                />
              )}
              {activeView === 'recordings' && (
                <RecordingsView
                  theme={canvasTheme}
                  recordings={recordings}
                  replayBlocked={device.phase === 'streaming' || device.phase === 'connecting' || device.phase === 'reconnecting'}
                  canRecord={canRecord}
                  onStart={startRecording}
                  onStop={finishRecording}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'recognition' && (
                <RecognitionView theme={canvasTheme} tab={recognitionTab} onTab={setRecognitionTab} onNavigate={navigate} onGestures={() => openPlace(placeOf('advanced:gestures')!)} />
              )}
              {activeView === 'visualizer' && <SignalVisualizerView theme={canvasTheme} onNavigate={navigate} />}
              {activeView === 'hardware' && <HardwareView theme={canvasTheme} device={device} lastConnection={lastConnection} onNavigate={navigate} />}
              {activeView === 'fft' && <FftView theme={canvasTheme} onNavigate={navigate} />}
              {activeView === 'lab' && <SignalLabView />}
              {activeView === 'read' && readTab === 'phrases' && (
                <PhraseBoard speech={speech} settings={settings} usage={phraseUsage} onUsed={countPhrase} onLogSession={logSession} onTab={setReadTab} />
              )}
              {activeView === 'read' && readTab === 'texts' && (
                <ReadModeView
                  onTab={setReadTab}
                  speech={speech}
                  documents={documents}
                  onAddDocument={(doc) => setDocuments((prev) => [doc, ...prev])}
                  place={place}
                  onPlace={setPlace}
                  onLogSession={logSession}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                />
              )}
              {activeView === 'write' && (
                <WriteModeView
                  speech={speech}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  draft={draft}
                  learned={learned}
                  onLearn={learn}
                  savedMessages={savedMessages}
                  onSaveMessage={(text) =>
                    setSavedMessages((prev) => [{ id: newId('msg'), text, savedAt: new Date().toISOString() }, ...prev])
                  }
                  onDeleteSavedMessage={(id) => setSavedMessages((prev) => prev.filter((m) => m.id !== id))}
                  onAddToHelp={(text) =>
                    setHelpPhrases((prev) => [
                      ...prev,
                      { id: newId('custom-help'), label: text.length > 28 ? `${text.slice(0, 27)}…` : text, message: text, category: 'Comfort' },
                    ])
                  }
                  phraseUsage={phraseUsage}
                  onRecordPhraseUsage={countPhrase}
                  onLogSession={logSession}
                />
              )}
              {activeView === 'help' && (
                <HelpModeView
                  phrases={helpPhrases}
                  settings={settings}
                  onAddPhrase={(phrase) => setHelpPhrases((prev) => [...prev, phrase])}
                  onDeletePhrase={(id) => setHelpPhrases((prev) => prev.filter((p) => p.id !== id))}
                  speech={speech}
                  onLogSession={logSession}
                />
              )}
              {activeView === 'calibration' && (
                <CalibrationView
                  theme={canvasTheme}
                  profile={calibration}
                  savedProfiles={profiles}
                  onActivate={setCalibration}
                  onSaveProfile={(saved) => {
                    setProfiles((prev) => [saved, ...prev]);
                    setCalibration(saved.profile);
                  }}
                  onDeleteProfile={(id) => setProfiles((prev) => prev.filter((p) => p.id !== id))}
                  onLogSession={logSession}
                />
              )}
              {activeView === 'device' && (
                <DeviceView
                  theme={canvasTheme}
                  device={device}
                  channelMap={channelMap}
                  onChannelMap={changeChannelMap}
                  recordings={recordings}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'history' && (
                <SessionHistoryView
                  onOpenRecordings={() => navigate('recordings')}
                  sessions={sessions}
                  onDeleteSession={(id) => setSessions((prev) => prev.filter((s) => s.id !== id))}
                  onClearAll={() => setSessions([])}
                />
              )}
              {activeView === 'settings' && (
                <SettingsView
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  speech={speech}
                  learnedCount={Object.keys(learned.words).length}
                  onForgetWords={() => setLearned(EMPTY_LEARNED)}
                  recordings={recordings.entries}
                  onResetAllData={resetEverything}
                  onOpenAdvanced={() => openPlace(placeOf('advanced')!)}
                />
              )}
              {activeView === 'advanced' && (
                <AdvancedView
                  section={advancedSection}
                  onSection={setAdvancedSection}
                  theme={canvasTheme}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  storageFailed={storageFailed}
                  speech={speech}
                  device={device}
                  diagnostics={diagnostics}
                  lastConnection={lastConnection}
                  channelMap={channelMap}
                  onChannelMap={changeChannelMap}
                  simConfig={simConfig}
                  onUpdateSimConfig={updateSimConfig}
                  calibration={calibration}
                  profiles={profiles}
                  onActivateCalibration={setCalibration}
                  onAddProfile={(added) => setProfiles((prev) => [added, ...prev])}
                  onDeleteProfile={(id) => setProfiles((prev) => prev.filter((p) => p.id !== id))}
                  sessions={sessions}
                  helpPhrases={helpPhrases}
                  onAddPhrase={(phrase) => setHelpPhrases((prev) => [...prev, phrase])}
                  onDeletePhrase={(id) => setHelpPhrases((prev) => prev.filter((p) => p.id !== id))}
                  recordings={recordings}
                  onNavigate={navigate}
                />
              )}
            </Suspense>
            </div>
          </ErrorBoundary>
        </main>
      </div>
      <TabBar place={here} onOpen={openPlace} onOpenMenu={() => setMenuOpen(true)} />
      {finding && (
        <Finder
          nav={nav}
          now={here.key}
          onOpen={openPlace}
          onFavourite={(key) => setNav((n) => ({ ...n, favourites: toggled(n.favourites, key) }))}
          onClose={() => setFinding(false)}
        />
      )}
      <Toaster visibleMs={settings.feedbackMs} />
    </div>
    </MotionRoot>
    </ViewContext.Provider>
    </EffectsContext.Provider>
  );
}
