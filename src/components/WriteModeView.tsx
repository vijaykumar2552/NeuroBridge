import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, Copy, Delete, LifeBuoy, MessageSquareText, Pause, Play, Save, SlidersHorizontal, Square, Trash2, Undo2, Volume2, X } from 'lucide-react';
import { useGestureCommands } from '../engine/react';
import { useScanHistory } from '../hooks/useScanHistory';
import { SpeechController } from '../hooks/useSpeech';
import { DraftController, LogSession } from '../types';
import {
  AacPhraseCategory,
  CATEGORIZED_PHRASES,
  INITIAL_SCAN_STATE,
  KeyboardKeyAction,
  KeyboardLayoutId,
  LearnedWords,
  PHRASE_CATEGORIES,
  SavedMessage,
  ScanState,
  advanceScan,
  applySuggestion,
  buildScanRows,
  deleteLastWord,
  getWordSuggestions,
  leaveRow,
  pauseScan,
  rankFrequentPhrases,
  resumeScan,
  stepScan,
  triggerScanSelect,
} from '../utils/communications';
import { AppSettings, ConfirmMode, SETTING_RANGE } from '../utils/storage';
import { showKeyTaken, useGlide, useKeepInView, useScanningPage } from '../motion';
import { DoneTick, Reveal } from './Motion';
import { toast } from './Toaster';
import { VoiceFields } from './VoiceFields';
import { ConfirmDialog, Notice, PageHeader, RangeField, Segmented, Stepper, TimeRing, VoiceBars, VoiceWave, deliberate } from './ui';

type Drawer = 'phrases' | 'saved' | 'voice' | 'scan';

interface Pending {
  title: string;
  run: () => void;
}

interface WriteModeViewProps {
  speech: SpeechController;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  draft: DraftController;
  learned: LearnedWords;
  onLearn: (message: string) => void;
  savedMessages: SavedMessage[];
  onSaveMessage: (text: string) => void;
  onDeleteSavedMessage: (id: string) => void;
  onAddToHelp: (text: string) => void;
  phraseUsage: Record<string, number>;
  onRecordPhraseUsage: (text: string) => void;
  onLogSession: LogSession;
}

const SCAN_STEPS = ['Row', 'Key', 'Confirm'];

const LAYOUTS: ReadonlyArray<readonly [KeyboardLayoutId, string]> = [
  ['qwerty', 'QWERTY'],
  ['alpha', 'A to Z'],
  ['scan', 'Fast scan'],
  ['symbols', '123 .?!'],
];

export function WriteModeView(props: WriteModeViewProps) {
  const { speech, settings, onUpdateSettings, draft, savedMessages, phraseUsage, onLogSession } = props;
  const { scanIntervalMs, dwellGuardMs, confirmMode, scanRounds, showSuggestions } = settings;
  const keyGuardMs = settings.keyGuardMs ?? dwellGuardMs;
  const text = draft.text;

  // The symbols layer is a short visit. The preferred letter layout is what gets saved.
  const [symbols, setSymbols] = useState(false);
  const layout: KeyboardLayoutId = symbols ? 'symbols' : settings.writeLayout === 'symbols' ? 'qwerty' : settings.writeLayout;
  const [scan, setScan] = useState<ScanState>(() => (settings.autoScan ? { ...INITIAL_SCAN_STATE, active: true } : INITIAL_SCAN_STATE));
  const [stepped, setStepped] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [category, setCategory] = useState<AacPhraseCategory | 'Frequent'>('Essentials');
  const [deleting, setDeleting] = useState<SavedMessage | null>(null);
  const [status, setStatus] = useState('');
  const lastSelectAt = useRef(-Infinity);

  const suggestions = useMemo(
    () => (showSuggestions ? getWordSuggestions(text, 6, settings.learnWords ? props.learned : undefined) : []),
    [props.learned, settings.learnWords, showSuggestions, text]
  );
  const rows = useMemo(() => buildScanRows(layout, suggestions), [layout, suggestions]);
  // Typing can remove the word row while scanning; keep the highlight inside the rows.
  const rowIndex = Math.min(scan.rowIndex, rows.length - 1);
  const cursor = useMemo(() => ({ ...scan, rowIndex, colIndex: Math.min(scan.colIndex, rows[rowIndex].length - 1) }), [rowIndex, rows, scan]);
  const cursorAt = useScanHistory(cursor);

  const ask = useCallback((needsConfirm: boolean, title: string, run: () => void) => {
    if (needsConfirm) setPending({ title, run });
    else run();
  }, []);

  const runKey = (key: KeyboardKeyAction) => {
    setStatus('');
    const message = text.trim();
    const every = confirmMode === 'all';
    const important = confirmMode !== 'off';
    switch (key.kind) {
      case 'char':
        return ask(every, `Type “${key.label}”?`, () => {
          draft.update((t) => t + key.value);
          showKeyTaken(key.label);
        });
      case 'space':
        return ask(every, 'Add a space?', () => draft.update((t) => (t === '' || t.endsWith(' ') ? t : `${t} `)));
      case 'suggest':
        return ask(every, `Use the word “${key.value}”?`, () => {
          showKeyTaken(key.label);
          draft.update((t) => applySuggestion(t, key.value));
        });
      case 'backspace':
        return ask(every, 'Delete the last character?', () => draft.update((t) => t.slice(0, -1)));
      case 'word_delete':
        return ask(every, 'Delete the last word?', () => draft.update(deleteLastWord));
      case 'undo':
        draft.undo();
        return setStatus(draft.canUndo ? 'Last change undone.' : 'There is nothing to undo.');
      case 'layout':
        return setSymbols((v) => !v);
      case 'clear':
        if (!text) return setStatus('The message is already empty.');
        return ask(important, 'Clear the whole message?', () => {
          draft.update(() => '');
          setStatus('Message cleared. Undo brings it back.');
        });
      case 'speak':
        if (!message) return setStatus('Write something first.');
        return ask(important, `Speak “${message}”?`, () => {
          if (!speech.speak(message, () => setStatus('Finished speaking.'))) return;
          props.onLearn(message);
          onLogSession({ type: 'write', title: 'Message sent to the voice', summary: `“${message}”` });
          setStatus('');
        });
    }
  };

  const insertPhrase = (phrase: string) =>
    ask(confirmMode === 'all', `Insert “${phrase}”?`, () => {
      draft.update((t) => (t.trim() ? `${t.trim()} ${phrase} ` : `${phrase} `));
      props.onRecordPhraseUsage(phrase);
      setStatus(`Inserted “${phrase}”.`);
    });

  const startScan = () => {
    setStepped(false);
    setStatus('');
    setScan({ ...INITIAL_SCAN_STATE, active: true });
    // From here on, Space and Enter select. They must not press the start button again.
    keyboardRef.current?.focus({ preventScroll: true });
    // The first row is at the top, so begin there even if the keyboard is taller than the window.
    keyboardRef.current?.scrollIntoView({ block: keyboardRef.current.offsetHeight > window.innerHeight - 180 ? 'start' : 'nearest', behavior: 'instant' });
  };

  const stopScan = () => setScan(INITIAL_SCAN_STATE);

  const selectAt = (state: ScanState) => {
    const { nextState, selectedAction } = triggerScanSelect(state, rows);
    setStepped(false);
    setScan(nextState);
    if (selectedAction) {
      runKey(selectedAction);
      if (selectedAction.kind !== 'undo' && selectedAction.kind !== 'speak' && selectedAction.kind !== 'clear') setStatus(`Selected: ${selectedAction.label}`);
    }
  };

  const confirm = () => {
    const p = pending;
    setPending(null);
    p?.run();
  };
  const cancel = () => {
    setPending(null);
    setStatus('Cancelled.');
  };

  /** Space, Enter or the button. Guards against a bouncing switch. */
  const selectByHand = () => {
    const now = performance.now();
    if (now - lastSelectAt.current < keyGuardMs) return setStatus('Too fast after the last selection. Ignored.');
    lastSelectAt.current = now;
    selectAt(cursor);
  };

  // The first item of a round stays longer, because attention has to move there.
  const isFirst = cursor.phase === 'row' ? cursor.rowIndex === 0 : cursor.colIndex === 0;
  const stepMs = cursor.phase === 'row' ? scanIntervalMs : settings.keyIntervalMs ?? scanIntervalMs;
  const holdMs = stepMs * (isFirst ? 1.5 : 1);
  const scanning = scan.active && !scan.paused && !pending;
  useEffect(() => {
    if (!scanning) return;
    const id = window.setTimeout(() => setScan((s) => advanceScan(s, rows, scanRounds)), holdMs);
    return () => window.clearTimeout(id);
  }, [holdMs, rows, scan, scanRounds, scanning]);

  useGestureCommands((command, { ageMs }) => {
    if (pending) {
      if (command === 'double_blink') confirm();
      else if (command === 'left') cancel();
      else setStatus('Double blink to confirm, or look left to cancel.');
      return;
    }
    if (!scan.active) {
      if (command !== 'blink') return false;
      return startScan();
    }
    if (command === 'left' || command === 'right') {
      setStepped(true);
      setScan((s) => stepScan(s, command === 'right' ? 1 : -1, rows));
    } else if (command === 'double_blink') {
      if (cursor.phase === 'col') setScan(leaveRow);
      else if (!scan.paused) setScan(pauseScan);
      else stopScan();
    } else if (scan.paused && !stepped) setScan(resumeScan);
    else selectAt(scan.paused ? cursor : cursorAt(ageMs));
  });

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e) => {
      const target = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const onButton = target?.tagName === 'BUTTON' || target?.tagName === 'A';
      if (pending) {
        if (e.key === 'Escape') cancel();
        else if ((e.key === 'Enter' || e.code === 'Space') && !onButton) confirm();
        else return;
        return e.preventDefault();
      }
      if (!scan.active) return;
      // A focused button keeps its own Enter, so keyboard users can still reach Stop.
      if (e.code === 'Space' || (e.key === 'Enter' && !onButton)) {
        if (!e.repeat) selectByHand();
      } else if (e.key === 'Escape') setScan(scan.paused ? INITIAL_SCAN_STATE : pauseScan);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setStepped(true);
        setScan((s) => stepScan(leaveRow(s), e.key === 'ArrowDown' ? 1 : -1, rows));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        setStepped(true);
        setScan((s) => (s.phase === 'row' ? { ...s, phase: 'col', colIndex: 0, paused: true, loops: 0 } : stepScan(s, e.key === 'ArrowRight' ? 1 : -1, rows)));
      } else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // The button that just did its work shows a tick for a moment. The message at the edge says it in words.
  const [done, setDone] = useState<'save' | 'copy' | null>(null);
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone(null), 1600);
    return () => window.clearTimeout(id);
  }, [done]);

  const save = () => {
    const message = text.trim();
    if (!message) return setStatus('Write something first.');
    props.onSaveMessage(message);
    props.onLearn(message);
    onLogSession({ type: 'write', title: 'Saved message', summary: `“${message}”` });
    toast('Message saved.');
    setDone('save');
  };

  const copy = async () => {
    if (!text.trim()) return setStatus('Write something first.');
    try {
      await navigator.clipboard.writeText(text.trim());
      toast('Message copied.');
      setDone('copy');
    } catch {
      setStatus('The browser did not allow copying. Select the text and press Ctrl+C.');
    }
  };

  const phrases =
    category === 'Frequent' ? rankFrequentPhrases(CATEGORIZED_PHRASES, phraseUsage, 6) : CATEGORIZED_PHRASES.filter((p) => p.category === category);

  const scanText = !scan.active
    ? 'Scanning is off'
    : pending
      ? 'Waiting for your answer'
      : scan.paused
        ? stepped
          ? 'Blink or press Space to select'
          : 'Paused. Blink to continue'
        : cursor.phase === 'row'
          ? `Row ${cursor.rowIndex + 1} of ${rows.length}`
          : `Key ${cursor.colIndex + 1} of ${rows[cursor.rowIndex].length}`;

  const keyboardRef = useGlide<HTMLElement>(
    scan.active ? `${cursor.phase}-${cursor.rowIndex}-${cursor.colIndex}-${rows.length}-${layout}` : 'off',
    '.nb-scan-key, .nb-scan-row'
  );
  useScanningPage(scan.active);
  useKeepInView(
    pending ? pending.title : scan.active ? `${cursor.phase}-${cursor.rowIndex}-${cursor.colIndex}-${layout}` : 'off',
    pending ? '[data-testid="write-question"]' : scan.active ? '[data-testid="keyboard"] :is(.nb-scan-row, .nb-scan-held)' : null
  );
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const drawerButton = (id: Drawer, label: string, Icon: typeof Play) => (
    <button type="button" className="nb-btn" aria-expanded={drawer === id} onClick={() => setDrawer((d) => (d === id ? null : id))}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Write"
        hints={[
          ['blink', scan.active ? 'to pick the row, then the key' : 'to start scanning'],
          ['look', 'to move'],
          ['double_blink', 'one step back'],
        ]}
        actions={
          <>
            <button type="button" className={`nb-btn ${scan.active ? 'nb-btn-danger' : 'nb-btn-primary'}`} onClick={scan.active ? stopScan : startScan}>
              {scan.active ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {scan.active ? 'Stop scanning' : 'Start scanning'}
            </button>
            {scan.active && (
              <>
                <button
                  type="button"
                  className="nb-btn"
                  onClick={() => {
                    setStepped(false);
                    setScan(scan.paused ? resumeScan : pauseScan);
                  }}
                >
                  {scan.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
                  {scan.paused ? 'Continue' : 'Pause'}
                </button>
                <button type="button" className="nb-btn" disabled={pending !== null} onClick={selectByHand}>
                  Select
                  <kbd className="nb-needs-keyboard nb-muted font-mono text-xs">Space</kbd>
                </button>
              </>
            )}
          </>
        }
      />

      <section aria-label="Message" className="nb-card nb-voiced p-4 sm:p-5">
        {speech.isSpeaking && speech.hasStarted && <VoiceWave />}
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor="message" className="text-sm font-semibold">
            Your message
          </label>
          {speech.isSpeaking && speech.hasStarted && (
            <span className="order-last self-center" style={{ color: 'var(--nb-ok)' }}>
              <VoiceBars />
            </span>
          )}
          <p role="status" className="nb-muted min-w-0 flex-1 text-right text-sm sm:px-3">
            {speech.isSpeaking ? (speech.hasStarted ? 'Speaking now.' : 'Waiting for the voice to start.') : status}
          </p>
          <span className="nb-muted text-xs tabular-nums">
            {words} {words === 1 ? 'word' : 'words'}
          </span>
        </div>
        <textarea
          id="message"
          rows={2}
          value={text}
          onChange={(e) => draft.update(() => e.target.value)}
          placeholder="Choose letters, words or phrases below, or type here."
          className="nb-field resize-y !px-4 !py-3 !text-[1.75rem] max-sm:!px-3 max-sm:!py-2 max-sm:!text-[1.375rem] leading-snug font-semibold tracking-[-0.01em]"
        />

        {pending && (
          <div
            role="alertdialog"
            data-testid="write-question"
            aria-label="Please confirm"
            aria-describedby="confirm-text"
            className="nb-rise nb-ask mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4"
            style={{ borderColor: 'var(--nb-accent)', background: 'var(--nb-accent-soft)' }}
          >
            <div className="min-w-0 flex-1 basis-60">
              <p id="confirm-text" role="alert" className="text-lg font-bold break-words">
                {pending.title}
              </p>
              <p className="nb-muted text-sm">Double blink to confirm. Look left to cancel.</p>
            </div>
            <div className="nb-answers max-sm:w-full">
              <button type="button" className="nb-btn min-h-12" onClick={cancel}>
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </button>
              <button type="button" className="nb-btn nb-btn-primary min-h-12" onClick={deliberate(confirm)}>
                <Check className="h-4 w-4" aria-hidden="true" />
                Confirm
              </button>
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2 max-sm:[&>.nb-btn]:flex-auto">
          {speech.isSpeaking ? (
            <button type="button" className="nb-btn nb-btn-danger" onClick={speech.pressStop}>
              <Square className="h-4 w-4" aria-hidden="true" />
              Stop speaking
            </button>
          ) : (
            <button type="button" className="nb-btn nb-btn-primary" onClick={(e) => !speech.meantStop(e.timeStamp) && runKey({ kind: 'speak', label: 'Speak' })}>
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Speak message
            </button>
          )}
          <button type="button" className="nb-btn" onClick={save}>
            {done === 'save' ? <DoneTick /> : <Save className="h-4 w-4" aria-hidden="true" />}
            Save
          </button>
          <button type="button" className="nb-btn" onClick={copy}>
            {done === 'copy' ? <DoneTick /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            Copy
          </button>
          <button type="button" className="nb-btn sm:ml-auto" disabled={!draft.canUndo} onClick={() => runKey({ kind: 'undo', label: 'Undo' })}>
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            Undo
          </button>
          <button type="button" className="nb-btn" onClick={() => runKey({ kind: 'backspace', label: 'Backspace' })}>
            <Delete className="h-4 w-4" aria-hidden="true" />
            Backspace
          </button>
          <button type="button" className="nb-btn" onClick={() => runKey({ kind: 'clear', label: 'Clear' })}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Clear
          </button>
        </div>
        {speech.lastError && (
          <div className="mt-3">
          <Notice tone="bad" live="assertive">
            {speech.lastError}
          </Notice>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Keyboard layout"
          value={layout}
          options={LAYOUTS}
          onChange={(id) => {
            setSymbols(id === 'symbols');
            if (id !== 'symbols') onUpdateSettings({ writeLayout: id });
            setScan((s) => (s.active ? leaveRow({ ...s, rowIndex: 0 }) : s));
          }}
        />
        <div className="flex flex-wrap gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
          {drawerButton('phrases', 'Phrases', MessageSquareText)}
          {drawerButton('saved', `Saved (${savedMessages.length})`, Bookmark)}
          {drawerButton('voice', 'Voice', Volume2)}
          {drawerButton('scan', 'Scanning', SlidersHorizontal)}
        </div>
      </div>

      <Reveal id={drawer}>
      {drawer === 'phrases' && (
        <section aria-label="Phrases" className="nb-card space-y-3 p-4">
          <Segmented
            label="Phrase group"
            value={category}
            onChange={setCategory}
            options={(['Frequent', ...PHRASE_CATEGORIES] as const).map((c) => [c, c === 'Frequent' ? 'Most used' : c] as const)}
          />
          <div className="flex flex-wrap gap-2">
            {phrases.map((p) => (
              <button key={p.id} type="button" className="nb-btn min-h-12" onClick={() => insertPhrase(p.text)}>
                {p.text}
                {(phraseUsage[p.text] ?? 0) > 0 && <span className="nb-muted text-xs font-medium">used {phraseUsage[p.text]}×</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {drawer === 'saved' && (
        <section aria-label="Saved messages" className="nb-card p-4">
          {savedMessages.length === 0 ? (
            <p className="nb-muted text-sm">No saved messages. Write one and choose Save.</p>
          ) : (
            <ul className="divide-y">
              {savedMessages.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0" style={{ borderColor: 'var(--nb-line)' }}>
                  <p className="min-w-0 flex-1 basis-64 text-sm font-semibold break-words">{m.text}</p>
                  <button
                    type="button"
                    className="nb-btn"
                    onClick={() => {
                      draft.update(() => m.text);
                      setDrawer(null);
                      toast('Message opened. Undo brings your previous text back.');
                    }}
                  >
                    Open
                  </button>
                  <button type="button" className="nb-btn" onClick={() => speech.speak(m.text)}>
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    Speak
                  </button>
                  <button
                    type="button"
                    className="nb-btn"
                    onClick={() => {
                      props.onAddToHelp(m.text);
                      toast('Added to the Help screen under Comfort.');
                    }}
                  >
                    <LifeBuoy className="h-4 w-4" aria-hidden="true" />
                    Add to Help
                  </button>
                  <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete: ${m.text}`} onClick={() => setDeleting(m)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

        {drawer === 'voice' && <VoiceFields speech={speech} settings={settings} onUpdateSettings={onUpdateSettings} />}

      {drawer === 'scan' && (
        <section aria-label="Scanning" className="nb-card grid gap-5 p-4 md:grid-cols-3">
          <RangeField
            label={settings.keyIntervalMs === null ? 'Time per step' : 'Time per row'}
            value={scanIntervalMs}
            display={`${(scanIntervalMs / 1000).toFixed(1)} s`}
            {...SETTING_RANGE.scanIntervalMs}
            hint="Longer gives more time to react. The first step of each round lasts half as long again."
            onChange={(v) => onUpdateSettings({ scanIntervalMs: v })}
          />
          <RangeField
            label="Pause after a selection"
            value={dwellGuardMs}
            display={`${dwellGuardMs} ms`}
            {...SETTING_RANGE.dwellGuardMs}
            hint="A second selection within this time is ignored."
            onChange={(v) => onUpdateSettings({ dwellGuardMs: v })}
          />
          <label className="block text-sm font-medium">
            Ask before
            <select className="nb-field mt-1" value={confirmMode} onChange={(e) => onUpdateSettings({ confirmMode: e.target.value as ConfirmMode })}>
              <option value="safe">Speaking and clearing (recommended)</option>
              <option value="all">Every selection</option>
              <option value="off">Nothing</option>
            </select>
          </label>
        </section>
      )}
      </Reveal>

      {deleting && (
        <ConfirmDialog
          title="Delete this message?"
          action="Delete message"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            props.onDeleteSavedMessage(deleting.id);
            setDeleting(null);
          }}
        >
          “{deleting.text}” is removed from the saved messages. This cannot be undone.
        </ConfirmDialog>
      )}

      <section
        ref={keyboardRef}
        tabIndex={-1}
        aria-label="On-screen keyboard"
        data-testid="keyboard"
        className="nb-keyboard nb-card relative space-y-3 px-[10px] py-3 outline-none sm:p-6"
      >
        <span data-glide aria-hidden="true" className="nb-scan-frame z-10" style={{ opacity: 0 }}>
          {/* The time left, where the eyes already are. */}
          {scanning && <i key={`${cursor.phase}-${cursor.rowIndex}-${cursor.colIndex}-${cursor.loops ?? 0}`} className="nb-countdown" style={{ animationDuration: `${holdMs}ms` }} />}
        </span>
        {settings.announceScan && (
          <p aria-live="polite" className="sr-only" data-testid="scan-announcement">
            {scan.active && !pending
              ? cursor.phase === 'row'
                ? `Row ${rows[cursor.rowIndex][0].label} to ${rows[cursor.rowIndex][rows[cursor.rowIndex].length - 1].label}`
                : rows[cursor.rowIndex][cursor.colIndex].label
              : ''}
          </p>
        )}
        <div className="nb-stay -mx-1 px-1 py-1">
        <div className="flex min-h-8 items-center gap-4">
          {scan.active && <Stepper steps={SCAN_STEPS} at={pending ? 2 : cursor.phase === 'row' ? 0 : 1} className="max-md:hidden" />}
          {scan.active && (
            <TimeRing key={`ring-${cursor.phase}-${cursor.rowIndex}-${cursor.colIndex}-${cursor.loops ?? 0}-${scanning}`} ms={scanning ? holdMs : null} className="h-9 w-9 max-md:hidden">
              <span className="font-mono text-xs font-semibold">{cursor.phase === 'row' ? cursor.rowIndex + 1 : cursor.colIndex + 1}</span>
            </TimeRing>
          )}
          <p className="min-w-36 text-[0.9375rem] font-bold tabular-nums" data-testid="scan-status" style={{ color: scan.active ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}>
            {scanText}
          </p>
          <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'var(--nb-sunken)' }}>
            {scanning && (
              <div
                key={`${cursor.phase}-${cursor.rowIndex}-${cursor.colIndex}-${cursor.loops ?? 0}`}
                className="nb-countdown h-full"
                style={{ background: 'var(--nb-accent)', animationDuration: `${holdMs}ms` }}
              />
            )}
          </div>
        </div>
          {scan.active && (
            <p aria-hidden="true" data-testid="scan-text" className="nb-stay-only truncate text-base font-semibold" style={{ direction: 'rtl', textAlign: 'left' }}>
              {/* Shortened at the start, so the letters just written stay visible. */}
              <bdi dir="ltr">{text || 'No text yet'}</bdi>
            </p>
          )}
        </div>

        {rows.map((row, r) => {
          const inRow = scan.active && cursor.rowIndex === r;
          const wordRow = row[0].kind === 'suggest';
          return (
            <div
              key={wordRow ? 'words' : `${layout}-${r - (rows[0][0].kind === 'suggest' ? 1 : 0)}`}
              role="group"
              aria-label={wordRow ? 'Suggested words' : `Row ${r + 1}`}
              data-row={r}
              className={`nb-keys rounded-lg ${wordRow || row[0].kind === 'space' ? 'nb-keys-wide' : ''} ${inRow ? (cursor.phase === 'row' ? 'nb-scan-row' : 'nb-scan-held') : ''}`}
              style={{ '--cols': row.length, '--cols-narrow': row.length > 6 ? Math.ceil(row.length / 2) : row.length } as CSSProperties}
            >
              {row.map((key, c) => {
                const on = inRow && cursor.phase === 'col' && cursor.colIndex === c;
                return (
                  <button
                    key={`${key.kind}-${key.label}`}
                    type="button"
                    className={`nb-key ${key.kind === 'char' ? '' : key.kind === 'suggest' ? 'nb-key-word !text-base' : 'nb-key-action !text-sm'} ${on ? 'nb-scan-key' : ''}`}
                    aria-current={on ? 'true' : undefined}
                    onClick={() => runKey(key)}
                  >
                    {key.label}
                  </button>
                );
              })}
            </div>
          );
        })}
        <p className="nb-needs-keyboard nb-muted flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[0.8125rem]">
          <span>While scanning:</span>
          <span><kbd className="nb-kbd">Space</kbd> selects</span>
          <span><kbd className="nb-kbd">Arrows</kbd> move</span>
          <span><kbd className="nb-kbd">Esc</kbd> pauses, then stops</span>
        </p>
      </section>
    </div>
  );
}
