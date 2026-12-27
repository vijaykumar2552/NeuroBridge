/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { applyAppearance, resolveTheme } from './utils/appearance';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Menu, Square } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HelpModeView } from './components/HelpModeView';
import { ReadModeView } from './components/ReadModeView';
import { RecordingGuard } from './components/RecordingGuard';
import { NAV_GROUPS, Sidebar, TabBar } from './components/Sidebar';
import { SignalBar } from './components/SignalBar';
import { WriteModeView } from './components/WriteModeView';
import { Toaster, toast } from './components/Toaster';
import { Notice, ScreenSkeleton } from './components/ui';
import { ReadingDocument, SAMPLE_DOCUMENTS } from './data/documents';
import { useNpgLite } from './device/useNpgLite';
import { resolveActiveCalibration } from './engine/calibration';
import { EogEngine } from './engine/engine';
import { EngineProvider, useConfigurationLocked, useEngine, useEngineSnapshot, useGestureCommands } from './engine/react';
import { SignalRecording } from './engine/recording';
import { useSpeech } from './hooks/useSpeech';
import { AdvancedSection } from './components/advanced/sections';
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
} from './utils/storage';

// Setup and research screens load when first opened. The communication screens are always ready.
const SignalMonitorView = lazy(() => import('./components/SignalMonitorView').then((m) => ({ default: m.SignalMonitorView })));
const SignalLabView = lazy(() => import('./components/SignalLabView').then((m) => ({ default: m.SignalLabView })));
const CalibrationView = lazy(() => import('./components/CalibrationView').then((m) => ({ default: m.CalibrationView })));
const DeviceView = lazy(() => import('./components/DeviceView').then((m) => ({ default: m.DeviceView })));
const SessionHistoryView = lazy(() => import('./components/SessionHistoryView').then((m) => ({ default: m.SessionHistoryView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const AdvancedView = lazy(() => import('./components/advanced/AdvancedView').then((m) => ({ default: m.AdvancedView })));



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
  detail: 'This entry does not contain the samples. Download them under Device to have a copy of your own.',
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
  const [, refresh] = useState(0);
  useEffect(() => {
    const light = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => refresh((n) => n + 1);
    light.addEventListener('change', onChange);
    return () => light.removeEventListener('change', onChange);
  }, []);
  return resolveTheme(choice);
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
  const [advancedSection, setAdvancedSection] = useState<AdvancedSection>('connection');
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

  useEffect(() => {
    onStorageProblem((_, records) => setUnsaved(records.join(', ')));
    return () => onStorageProblem(null);
  }, []);

  useEffect(() => applyAppearance(settings), [settings, theme]);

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
  const shown = useRef<ViewId>('dashboard');
  const show = useCallback((view: ViewId) => {
    shown.current = view;
    setActiveView(view);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  const navigate = useCallback(
    (view: ViewId) => {
      if (view !== shown.current) window.history.pushState({ view }, '');
      show(view);
    },
    [show]
  );
  useEffect(() => {
    window.history.replaceState({ view: 'dashboard' }, '');
    const onBack = (e: PopStateEvent) => {
      const view = (e.state as { view?: unknown } | null)?.view;
      show(typeof view === 'string' && Object.hasOwn(VIEW_TITLE, view) ? (view as ViewId) : 'dashboard');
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
  const startRecording = useCallback(() => {
    if (!recordings.full) return void engine.startRecording();
    navigate('device');
    toast(`${MAX_RECORDINGS} recordings are kept already. Delete one you no longer need to record again.`);
  }, [engine, navigate, recordings.full]);
  const finishRecording = useCallback(() => {
    const r = engine.stopRecording();
    if (!r) return toast('The recording was empty, so there is nothing to keep.');
    keepRecording(r);
    navigate('device');
    toast('Recording stopped. You can replay or download it under Device.');
  }, [engine, keepRecording, navigate]);
  useEffect(() => {
    engine.onRecordingLimit = finishRecording;
    return () => {
      engine.onRecordingLimit = null;
    };
  }, [engine, finishRecording]);
  useEffect(() => {
    engine.onRecordingCut = (r) => {
      keepRecording(r);
      toast('The signal source changed. The recording ended with it and was kept under Device.');
    };
    return () => {
      engine.onRecordingCut = null;
    };
  }, [engine, keepRecording]);

  const updateSettings = useCallback(
    (wanted: Partial<AppSettings>) => {
      const patch = engine.configurationLocked ? withoutMainsFilter(wanted) : wanted;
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
    draft.reset();
    setDocuments(SAMPLE_DOCUMENTS);
    setPlace({ docId: SAMPLE_DOCUMENTS[0].id, index: 0 });
    clearRecordings();
    setSimConfig(DEFAULT_SIMULATION_CONFIG);
    engine.clearLog();
    return true;
  }, [changeChannelMap, clearRecordings, draft, engine, setCalibration, setHelpPhrases, setLastConnection, setLearned, setPhraseUsage, setProfiles, setSavedMessages, setSessions, setSettings]);

  const canvasTheme = `${theme}-${settings.contrast}-${settings.motion}-${settings.textScale}`;
  const canRecord = signal.source.kind === 'SIMULATED' || signal.source.kind === 'LIVE';

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="nb-btn nb-btn-primary sr-only focus:not-sr-only focus:!fixed focus:!top-3 focus:!left-3 focus:!z-50">
        Skip to main content
      </a>

      <Sidebar
        activeView={activeView}
        onSelectView={navigate}
        mobileOpen={menuOpen}
        onCloseMobile={() => setMenuOpen(false)}
        theme={theme}
        onToggleTheme={() => updateSettings({ theme: theme === 'light' ? 'dark' : 'light' })}
      />

      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="nb-header">
          <div
            className="flex h-14 items-center justify-between gap-3 border-b px-4 max-sm:gap-1 max-sm:pr-3 max-sm:pl-1 sm:px-8"
            style={{ background: 'var(--nb-surface)', borderColor: 'var(--nb-line)' }}
          >
            <div className="flex min-w-0 items-center gap-2 max-sm:gap-1">
              <button type="button" aria-label="Open menu" onClick={() => setMenuOpen(true)} className="nb-btn nb-btn-quiet !px-3 lg:hidden">
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="nb-muted hidden text-sm whitespace-nowrap sm:inline">
                {NAV_GROUPS.find((g) => g.items.some((i) => i.id === activeView))?.heading}
                <span className="mx-2 opacity-60">/</span>
              </span>
              <h1 className="line-clamp-2 text-sm leading-tight font-semibold">{VIEW_TITLE[activeView]}</h1>
            </div>
            <button
              type="button"
              disabled={!canRecord}
              onClick={() => (signal.recording ? finishRecording() : startRecording())}
              className={`nb-btn nb-btn-small shrink-0 whitespace-nowrap tabular-nums ${signal.recording ? 'nb-btn-danger' : ''}`}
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
          <SignalBar />
        </header>

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          aria-label={VIEW_TITLE[activeView]}
          className="mx-auto w-full max-w-[1360px] flex-1 px-4 pt-5 pb-[calc(1.5rem+var(--nb-bar))] outline-none sm:px-8 sm:pt-8 sm:pb-[calc(2rem+var(--nb-bar))]"
        >
          {storageFailed && (
            <div className="mb-6">
              <Notice tone="warn" live="assertive">
                Changes cannot be saved in this browser right now. Everything keeps working until you close the page. Not saved: {unsaved}.
              </Notice>
            </div>
          )}
          <RecordingGuard recordings={recordings} running={signal.recording !== null} onOpen={() => navigate('device')} />
          <ErrorBoundary key={activeView}>
            <div className="nb-view">
            <Suspense fallback={<ScreenSkeleton />}>
              {activeView === 'dashboard' && (
                <DashboardView
                  theme={canvasTheme}
                  sessions={sessions}
                  draft={draft.text}
                  reading={{ document: documents.find((d) => d.id === place.docId) ?? documents[0], index: place.index }}
                  helpPhrases={helpPhrases}
                  recordings={recordings.entries.length}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'monitor' && (
                <SignalMonitorView theme={canvasTheme} simConfig={simConfig} onUpdateSimConfig={updateSimConfig} settings={settings} onUpdateSettings={updateSettings} />
              )}
              {activeView === 'lab' && <SignalLabView theme={theme} />}
              {activeView === 'read' && (
                <ReadModeView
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
                  onRecordPhraseUsage={(text) => setPhraseUsage((prev) => ({ ...prev, [text]: (prev[text] ?? 0) + 1 }))}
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
                  onOpenRecordings={() => navigate('device')}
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
                  onOpenAdvanced={() => navigate('advanced')}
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
      <TabBar activeView={activeView} onSelectView={navigate} onOpenMenu={() => setMenuOpen(true)} />
      <Toaster visibleMs={settings.feedbackMs} />
    </div>
  );
}
