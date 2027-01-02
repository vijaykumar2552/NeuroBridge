import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../components/Toaster';
import { downloadText } from '../components/ui';
import { EogEngine } from '../engine/engine';
import { SignalRecording } from '../engine/recording';
import { MAX_RECORDINGS } from '../types';
import { ExportFormat, ExportResult, exportRecording } from '../utils/recordingExport';
import { ExportMark, LoadedNow, RecordingStore, SaveProblem, saveProblem } from '../utils/recordingStore';

/** How often a running recording is written. About this much can be missing after an interruption. */
const SAVE_INTERVAL_MS = 1000;

export interface RecordingEntry {
  recording: SignalRecording;
  /** Where it is apart from the memory of this page. `file`: opened from a file, which still exists. */
  kept: 'saving' | 'browser' | 'file' | SaveProblem;
  exported: ExportMark | null;
  /** The browser refused to store `exported`, so it is known only until the page is left. */
  exportUnsaved?: boolean;
  interrupted: boolean;
  /** Stored samples that could not be read again. */
  missing: number;
}

/** Nobody has a copy of it outside this browser. */
export const notExported = (e: RecordingEntry) => e.kept !== 'file' && e.exported === null;

export interface RecordingsController {
  entries: RecordingEntry[];
  /** The browser is still reading what it has stored. Until then an empty list does not mean that there are none. */
  loading: boolean;
  full: boolean;
  /** Why the running recording is not being kept, or null. */
  runningProblem: SaveProblem | null;
  /** Something is wrong with what an earlier visit stored. */
  loadProblem: string | null;
  /** Takes over a finished recording. */
  keep: (r: SignalRecording) => void;
  /** Takes over a recording from a file. False when there is no room. */
  open: (r: SignalRecording) => boolean;
  download: (id: string, format: ExportFormat) => ExportResult;
  remove: (id: string) => void;
  clear: () => void;
}

/** Asks before the page is left while `active`. The browser chooses the words, and asks only after the page was used. */
function useLeaveWarning(active: boolean, beforeAsking: () => void): void {
  useEffect(() => {
    if (!active) return;
    const ask = (e: BeforeUnloadEvent) => {
      beforeAsking();
      e.preventDefault();
      e.returnValue = 'unsaved'; // for older browsers
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [active, beforeAsking]);
}

export function useRecordings(engine: EogEngine, running: boolean, onRecovered: (r: SignalRecording) => void): RecordingsController {
  const [store] = useState(() => new RecordingStore());
  const [entries, setEntries] = useState<RecordingEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningProblem, setRunningProblem] = useState<SaveProblem | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const current = useRef(entries);
  const recovered = useRef(onRecovered);
  useEffect(() => {
    recovered.current = onRecovered;
  });

  const change = useCallback((to: (list: RecordingEntry[]) => RecordingEntry[]) => {
    current.current = to(current.current);
    setEntries(current.current);
  }, []);
  const update = useCallback(
    (id: string, patch: Partial<RecordingEntry>) => change((list) => list.map((e) => (e.recording.id === id ? { ...e, ...patch } : e))),
    [change]
  );

  useEffect(() => {
    let gone = false;
    const take = (found: LoadedNow[]) => {
      if (gone) return;
      change((list) => {
        const have = new Set(list.map((e) => e.recording.id));
        return [...list, ...found.filter((f) => !have.has(f.recording.id)).map(({ justRecovered: _, ...f }): RecordingEntry => ({ ...f, kept: 'browser' }))];
      });
      const interrupted = found.filter((f) => f.justRecovered);
      interrupted.forEach((f) => recovered.current(f.recording));
      if (interrupted.length > 0) toast('A recording was interrupted. What had been saved of it is under Recordings.');
    };
    store
      .load((late) => take([late]))
      .then(
        ({ recordings, unreadable }) => {
          take(recordings);
          if (!gone && unreadable > 0) setLoadProblem(`${unreadable === 1 ? 'One recording' : `${unreadable} recordings`} from an earlier visit cannot be read. Nothing was deleted.`);
        },
        () => !gone && setLoadProblem('Recordings from an earlier visit cannot be read, because this browser does not open its storage.')
      )
      .then(() => !gone && setLoading(false));
    return () => {
      gone = true;
    };
  }, [change, store]);

  const saveRunning = useCallback(() => {
    const r = engine.peekRecording();
    if (!r) return;
    store.save(r, { complete: false }).then(
      () => setRunningProblem(null),
      (e) => setRunningProblem(saveProblem(e))
    );
  }, [engine, store]);
  useEffect(() => {
    if (!running) return;
    // Not a timer of its own: a browser slows those of a background tab to one a minute.
    let last = performance.now();
    engine.onRecordingProgress = () => {
      const now = performance.now();
      if (now - last < SAVE_INTERVAL_MS) return;
      last = now;
      saveRunning();
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveRunning();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      engine.onRecordingProgress = null;
      document.removeEventListener('visibilitychange', onHide);
      setRunningProblem(null);
    };
  }, [engine, running, saveRunning]);

  useLeaveWarning(running || entries.some(notExported), saveRunning);

  const saveFinished = useCallback(
    (recording: SignalRecording) => {
      update(recording.id, { kept: 'saving' });
      // It may have been downloaded while the browser had no room for it. That note is stored with it.
      const exported = current.current.find((e) => e.recording.id === recording.id)?.exported;
      store.save(recording, { complete: true, exported }).then(
        () => update(recording.id, { kept: 'browser', ...(exported ? { exportUnsaved: false } : {}) }),
        (e) => update(recording.id, { kept: saveProblem(e) })
      );
    },
    [store, update]
  );
  const keep = useCallback(
    (recording: SignalRecording) => {
      change((list) => [{ recording, kept: 'saving', exported: null, interrupted: false, missing: 0 }, ...list]);
      saveFinished(recording);
    },
    [change, saveFinished]
  );

  const open = useCallback(
    (recording: SignalRecording) => {
      if (current.current.length >= MAX_RECORDINGS) return false;
      change((list) => [{ recording, kept: 'file', exported: null, interrupted: false, missing: 0 }, ...list]);
      return true;
    },
    [change]
  );

  const download = useCallback(
    (id: string, format: ExportFormat): ExportResult => {
      const entry = current.current.find((e) => e.recording.id === id);
      if (!entry) return { ok: false, stage: 'data', message: 'This recording is no longer here.' };
      const result = exportRecording(entry.recording, format, downloadText);
      if (result.ok) {
        const exported: ExportMark = { format, at: new Date().toISOString() };
        update(id, { exported });
        // If this fails, the next visit asks for a download again, which is the safe side. It must not come as a surprise.
        if (entry.kept !== 'file') {
          store.markExported(id, exported).then(
            () => update(id, { exportUnsaved: false }),
            () => {
              update(id, { exportUnsaved: true });
              toast('This browser could not store that a download was started. The recording itself is unchanged.');
            }
          );
        }
      }
      return result;
    },
    [store, update]
  );

  const remove = useCallback(
    (id: string) => {
      const entry = current.current.find((e) => e.recording.id === id);
      const gone = () => change((list) => list.filter((e) => e.recording.id !== id));
      if (entry?.kept === 'file') return gone();
      // It leaves the list only when the browser has deleted it, so what is not shown is really gone.
      store.remove(id).then(
        () => {
          gone();
          // There is room again, perhaps enough for those that could not be stored before.
          current.current.filter((e) => e.kept === 'full' || e.kept === 'unavailable').forEach((e) => saveFinished(e.recording));
        },
        () => {
          gone();
          if (entry?.kept === 'browser') toast('This browser did not delete its copy. It will be here again at the next visit.');
        }
      );
    },
    [change, saveFinished, store]
  );

  const clear = useCallback(() => {
    const had = current.current.some((e) => e.kept === 'browser');
    const gone = () => change(() => []);
    store.clear().then(
      () => {
        gone();
        setLoadProblem(null);
      },
      () => {
        gone();
        if (had) toast('This browser did not delete its stored recordings. They will be here again at the next visit.');
      }
    );
  }, [change, store]);

  const full = entries.length >= MAX_RECORDINGS;
  return useMemo(
    () => ({ entries, loading, full, runningProblem, loadProblem, keep, open, download, remove, clear }),
    [clear, download, entries, full, keep, loadProblem, loading, open, remove, runningProblem]
  );
}
