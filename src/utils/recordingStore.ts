/**
 * Keeps recordings in the browser's own database (IndexedDB), so that a refresh or a closed tab
 * does not lose them. A running recording is written piece by piece.
 *
 * A piece counts as kept only after the browser reports the whole write as complete. Every write
 * holds the samples and the description together, so one never exists without the other.
 */
import type { RecordedFrame, SignalRecording } from '../engine/recording';

export interface ExportMark {
  format: 'csv' | 'json';
  /** When the download was started. The browser does not say whether the file was kept. */
  at: string;
}

/** Everything about a recording except its samples. */
type Description = Omit<SignalRecording, 'frames'>;

export interface StoredRecording {
  id: string;
  format: 1;
  /** False while the recording runs. Still false later means that it was interrupted. */
  complete: boolean;
  interrupted: boolean;
  exported: ExportMark | null;
  frameCount: number;
  description: Description;
}

export interface StoredChunk {
  id: string;
  /** Place of the first sample of this piece. */
  from: number;
  /** Five numbers for each sample. NaN stands for a filtered value that is not known. */
  data: Float64Array;
}

export interface LoadedRecording {
  recording: SignalRecording;
  exported: ExportMark | null;
  interrupted: boolean;
  /** Samples that were stored but could not be read again. */
  missing: number;
}

/** `justRecovered`: it was interrupted, and this is the first visit that finds it. */
export type LoadedNow = LoadedRecording & { justRecovered: boolean };

const WIDTH = 5;

/** Times are stored from the start of the recording, as in the finished one. */
export function encodeFrames(frames: readonly RecordedFrame[], from: number, to: number): Float64Array {
  const zero = frames[0]?.timeMs ?? 0;
  const data = new Float64Array((to - from) * WIDTH);
  for (let i = from, at = 0; i < to; i++) {
    const f = frames[i];
    data[at++] = f.timeMs - zero;
    data[at++] = f.rawH;
    data[at++] = f.rawV;
    data[at++] = f.h ?? NaN;
    data[at++] = f.v ?? NaN;
  }
  return data;
}

const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const known = (n: number) => (Number.isNaN(n) ? null : n);

function readExport(v: unknown): ExportMark | null {
  return object(v) && (v.format === 'csv' || v.format === 'json') && typeof v.at === 'string' ? { format: v.format, at: v.at } : null;
}

/** Description without which the samples cannot be understood. */
function readDescription(row: unknown): Description | null {
  if (!object(row) || row.format !== 1 || typeof row.id !== 'string' || !object(row.description)) return null;
  const d = row.description;
  const sound =
    d.id === row.id &&
    typeof d.name === 'string' &&
    (d.origin === 'SIMULATED' || d.origin === 'LIVE' || d.origin === 'UNKNOWN') &&
    (d.unit === 'uV' || d.unit === 'counts' || d.unit === 'unknown') &&
    typeof d.sampleRateHz === 'number' &&
    Number.isFinite(d.sampleRateHz) &&
    d.sampleRateHz > 0 &&
    typeof d.offset === 'number' &&
    Number.isFinite(d.offset) &&
    typeof d.recordedAt === 'string' &&
    Array.isArray(d.markers) &&
    d.markers.every((m) => object(m) && Number.isFinite(m.timeMs) && typeof m.label === 'string');
  return sound ? (d as unknown as Description) : null;
}

/**
 * Puts a stored recording together again. Only samples that follow each other without a doubt are
 * used: at the first missing or damaged piece it ends, and `missing` says how much is not there.
 * Nothing is filled in. Null when nothing usable is left.
 */
export function assemble(row: unknown, chunks: readonly unknown[]): LoadedRecording | null {
  const description = readDescription(row);
  if (!description) return null;
  const { frameCount, interrupted, exported } = row as StoredRecording;
  const frames: RecordedFrame[] = [];
  read: for (const chunk of chunks) {
    if (!object(chunk) || chunk.from !== frames.length || !(chunk.data instanceof Float64Array) || chunk.data.length % WIDTH !== 0) break;
    const { data } = chunk;
    for (let i = 0; i < data.length; i += WIDTH) {
      const timeMs = data[i];
      const last = frames[frames.length - 1];
      if (![timeMs, data[i + 1], data[i + 2]].every(Number.isFinite) || (last && timeMs <= last.timeMs)) break read;
      frames.push({ timeMs, rawH: data[i + 1], rawV: data[i + 2], h: known(data[i + 3]), v: known(data[i + 4]) });
    }
  }
  if (frames.length === 0) return null;
  const missing = Number.isInteger(frameCount) ? Math.max(0, frameCount - frames.length) : 0;
  return { recording: { ...description, frames }, exported: readExport(exported), interrupted: interrupted === true, missing };
}

export type SaveProblem = 'full' | 'unavailable';

export const saveProblem = (e: unknown): SaveProblem => (object(e) && e.name === 'QuotaExceededError' ? 'full' : 'unavailable');

const DATABASE = 'neurobridge-recordings';
const ROWS = 'recordings';
const CHUNKS = 'chunks';
const pieces = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);
const lockName = (id: string) => `neurobridge-recording-${id}`;

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export class RecordingStore {
  private database: Promise<IDBDatabase> | null = null;
  /** One operation after the other, so that a late write cannot undo a newer one. */
  private queue: Promise<unknown> = Promise.resolve();
  /** Samples of each recording that are certainly stored. */
  private kept = new Map<string, number>();
  private locks = new Map<string, () => void>();

  /**
   * `exported`: a download that was started before the recording could be stored.
   * Stores what is new since the last time. Rejects when the browser did not take it; the next call tries all of it again.
   */
  save(recording: SignalRecording, state: { complete: boolean; exported?: ExportMark | null }): Promise<void> {
    return this.inTurn(async () => {
      const { id } = recording;
      const { frames, ...description } = recording;
      // The list of a running recording grows while this waits for the database. Exactly this many are written and counted.
      const frameCount = frames.length;
      if (frameCount === 0) return;
      if (!state.complete) await this.hold(id);
      await this.write(async (rows, chunks) => {
        const before = (await answer(rows.get(id))) as StoredRecording | undefined;
        const kept = this.kept.get(id);
        if (before && kept === undefined) throw new DOMException('Another recording has this name.', 'ConstraintError');
        const from = before ? kept! : 0;
        if (frameCount > from) chunks.put({ id, from, data: encodeFrames(frames, from, frameCount) } satisfies StoredChunk);
        rows.put({ id, format: 1, complete: state.complete, interrupted: false, exported: state.exported ?? before?.exported ?? null, frameCount, description: structuredClone(description) } satisfies StoredRecording);
      });
      this.kept.set(id, frameCount);
      if (state.complete) this.release(id);
    });
  }

  markExported(id: string, exported: ExportMark): Promise<void> {
    return this.inTurn(() =>
      this.write(async (rows) => {
        const row = (await answer(rows.get(id))) as StoredRecording | undefined;
        if (row) rows.put({ ...row, exported });
      })
    );
  }

  /** Only on request of the person. */
  remove(id: string): Promise<void> {
    return this.inTurn(async () => {
      await this.write(async (rows, chunks) => {
        rows.delete(id);
        chunks.delete(pieces(id));
      });
      this.kept.delete(id);
      this.release(id);
    });
  }

  clear(): Promise<void> {
    return this.inTurn(async () => {
      await this.write(async (rows, chunks) => {
        rows.clear();
        chunks.clear();
      });
      this.kept.clear();
    });
  }

  /**
   * Everything that can be read, newest first. Unreadable ones are counted, not deleted.
   * A recording that runs in another tab is left alone. `onLater` gets it when that tab has stopped
   * it or is gone, which can also be a moment after a refresh.
   */
  load(onLater: (loaded: LoadedNow) => void): Promise<{ recordings: LoadedNow[]; unreadable: number }> {
    return this.inTurn(async () => {
      const db = await this.open();
      const ids = (await answer(db.transaction(ROWS).objectStore(ROWS).getAllKeys())) as string[];
      const recordings: LoadedNow[] = [];
      let unreadable = 0;
      for (const id of ids) {
        const found = await this.unlessRunning(id, () => this.read(id));
        if (found === 'running') {
          navigator.locks
            .request(lockName(id), () => this.inTurn(() => this.read(id)))
            .then((late) => late && late !== 'unreadable' && onLater(late))
            .catch(() => undefined);
        } else if (found === 'unreadable') unreadable += 1;
        else if (found) recordings.push(found);
      }
      recordings.sort((a, b) => b.recording.recordedAt.localeCompare(a.recording.recordedAt));
      return { recordings, unreadable };
    });
  }

  /** One that never ended is closed here, once. */
  private async read(id: string): Promise<LoadedNow | 'unreadable' | null> {
    const db = await this.open();
    const tx = db.transaction([ROWS, CHUNKS]);
    const [row, chunks] = await Promise.all([
      answer(tx.objectStore(ROWS).get(id)) as Promise<StoredRecording | undefined>,
      answer(tx.objectStore(CHUNKS).getAll(pieces(id))) as Promise<unknown[]>,
    ]);
    if (!row) return null;
    const loaded = assemble(row, chunks);
    if (!loaded) return 'unreadable';
    const justRecovered = row.complete === false;
    if (justRecovered) {
      // Failing here only means that it is found again next time.
      await this.write(async (rows) => void rows.put({ ...row, complete: true, interrupted: true })).catch(() => undefined);
    }
    this.kept.set(id, loaded.recording.frames.length);
    return { ...loaded, interrupted: loaded.interrupted || justRecovered, justRecovered };
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(ROWS, { keyPath: 'id' });
        request.result.createObjectStore(CHUNKS, { keyPath: ['id', 'from'] });
      };
      request.onsuccess = () => {
        const db = request.result;
        const forget = () => {
          this.database = null;
        };
        db.onclose = forget;
        db.onversionchange = () => {
          db.close();
          forget();
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((e) => {
      // The next attempt opens it anew.
      this.database = null;
      throw e;
    });
    return this.database;
  }

  /** All or nothing: resolves only when the browser has completed the whole write. */
  private async write(run: (rows: IDBObjectStore, chunks: IDBObjectStore) => Promise<void>): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([ROWS, CHUNKS], 'readwrite', { durability: 'strict' });
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new DOMException('The write was cancelled.', 'AbortError'));
    });
    // When `run` fails, its reason is reported and not the abort that follows from it.
    done.catch(() => undefined);
    try {
      await run(tx.objectStore(ROWS), tx.objectStore(CHUNKS));
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // It has ended already.
      }
      throw tx.error ?? e;
    }
    await done;
  }

  /** Tells other tabs that this recording is running. The browser lifts it when the page goes. */
  private async hold(id: string): Promise<void> {
    if (!navigator.locks || this.locks.has(id)) return;
    await new Promise<void>((held) => {
      navigator.locks
        .request(lockName(id), () => {
          held();
          return new Promise<void>((release) => this.locks.set(id, release));
        })
        .catch(() => held());
    });
  }

  private release(id: string): void {
    this.locks.get(id)?.();
    this.locks.delete(id);
  }

  private async unlessRunning<T>(id: string, run: () => Promise<T>): Promise<T | 'running'> {
    if (!navigator.locks) return run();
    return navigator.locks.request(lockName(id), { ifAvailable: true }, (lock) => (lock ? run() : ('running' as const)));
  }
}
