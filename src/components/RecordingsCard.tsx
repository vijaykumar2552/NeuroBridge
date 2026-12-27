import { ChangeEvent, useRef, useState } from 'react';
import { Download, FileUp, History, Play, Trash2 } from 'lucide-react';
import { useEngine } from '../engine/react';
import { MAX_IMPORT_BYTES, parseRecordingCsv } from '../engine/recording';
import { RecordingEntry, RecordingsController, notExported } from '../hooks/useRecordings';
import { formatDurationMs } from '../utils/eogSimulator';
import { MAX_RECORDINGS } from '../types';
import { ExportFormat } from '../utils/recordingExport';
import { toast } from './Toaster';
import { Card, ConfirmDialog, EmptyState, Notice } from './ui';

export const ORIGIN_TEXT = { SIMULATED: 'from the simulator', LIVE: 'from a device', UNKNOWN: 'origin unknown' } as const;

const KEPT_TEXT = {
  saving: 'Being saved in this browser',
  browser: 'Kept in this browser',
  file: 'Opened from a file, not kept in this browser',
  full: 'Not kept: the storage of this browser is full',
  unavailable: 'Not kept: this browser does not store it',
} as const;

/** Only what the browser can know: a download was started, not that the file was kept. */
function exportText({ kept, exported }: RecordingEntry): string | null {
  if (exported) return `${exported.format.toUpperCase()} download started ${new Date(exported.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
  return kept === 'file' ? null : 'Not downloaded yet';
}

/** All recordings. Used on the Device screen and in the Advanced Settings. */
export function RecordingsCard({
  recordings,
  replayBlocked,
}: {
  recordings: RecordingsController;
  /** A connected device must not be cut off by a replay. */
  replayBlocked: boolean;
}) {
  const engine = useEngine();
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  const [deleting, setDeleting] = useState<RecordingEntry | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return setNote({ tone: 'bad', text: 'This file is larger than 60 MB.' });
    try {
      const parsed = parseRecordingCsv(await file.text(), file.name);
      if (!parsed.ok) return setNote({ tone: 'bad', text: parsed.error });
      if (!recordings.open(parsed.recording)) return setNote({ tone: 'bad', text: `${MAX_RECORDINGS} recordings are kept already. Delete one you no longer need, then open the file again.` });
      setNote({
        tone: parsed.warnings.length ? 'warn' : 'ok',
        text: [`Opened ${file.name} with ${parsed.recording.frames.length.toLocaleString()} samples.`, ...parsed.warnings].join(' '),
      });
    } catch {
      setNote({ tone: 'bad', text: 'This file could not be read.' });
    }
  };

  const download = (e: RecordingEntry, format: ExportFormat) => {
    const result = recordings.download(e.recording.id, format);
    setNote(
      result.ok
        ? { tone: 'ok', text: `The download of ${result.fileName} was started. Check that the file is in your downloads: the browser does not tell NeuroBridge.` }
        : { tone: 'bad', text: result.message }
    );
  };

  return (
    <Card
      title="Recordings"
      icon={History}
      aside={
        <>
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" aria-label="Choose a recording" onChange={importFile} />
          <button type="button" className="nb-btn" onClick={() => fileInput.current?.click()}>
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Open recording
          </button>
        </>
      }
    >
      {note && (
        <div className="mb-4">
          <Notice tone={note.tone} live="polite">
            {note.text}
          </Notice>
        </div>
      )}
      {recordings.loadProblem && (
        <div className="mb-4">
          <Notice tone="warn">{recordings.loadProblem}</Notice>
        </div>
      )}
      {recordings.full && (
        <div className="mb-4">
          <Notice tone="warn">No more than {MAX_RECORDINGS} recordings are kept. Delete one you no longer need before you record again. None is replaced by itself.</Notice>
        </div>
      )}
      {recordings.entries.length === 0 ? (
        <EmptyState icon={History} title="No recordings">
          “Record signal” at the top of the page saves the raw and the filtered signal, up to 10 minutes at a time.
        </EmptyState>
      ) : (
        <>
          <p className="nb-muted mb-2 text-sm">Only a downloaded file is safe outside this browser. Download the ones you need.</p>
          <ul className="divide-y">
            {recordings.entries.map((e) => {
              const r = e.recording;
              return (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-3" style={{ borderColor: 'var(--nb-line)' }}>
                <div className="min-w-0 flex-1 basis-60">
                  <p className="truncate text-sm font-semibold">{r.name}</p>
                  <p className="nb-muted text-xs">
                    {formatDurationMs(r.frames[r.frames.length - 1].timeMs - r.frames[0].timeMs)} · {r.sampleRateHz} Hz · {r.frames.length.toLocaleString()} samples ·{' '}
                    {ORIGIN_TEXT[r.origin]}
                  </p>
                  <p className="text-xs leading-relaxed" data-testid="recording-state">
                    <span style={{ color: e.kept === 'full' || e.kept === 'unavailable' ? 'var(--nb-bad)' : undefined }}>{KEPT_TEXT[e.kept]}</span>
                    {exportText(e) && <span style={{ color: notExported(e) ? 'var(--nb-warn)' : undefined }}> · {exportText(e)}</span>}
                    {e.interrupted && ' · Interrupted: it ends with the last samples that were saved'}
                    {e.missing > 0 && ` · ${e.missing.toLocaleString()} later samples cannot be read`}
                  </p>
                </div>
                <button type="button" className="nb-btn" disabled={replayBlocked} onClick={() => engine.useRecording(r)}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Replay
                </button>
                <button type="button" className="nb-btn" aria-label={`Download ${r.name} as CSV`} onClick={() => download(e, 'csv')}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  CSV
                </button>
                <button type="button" className="nb-btn" aria-label={`Download ${r.name} as JSON`} onClick={() => download(e, 'json')}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  JSON
                </button>
                <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(e)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
              );
            })}
          </ul>
          <p className="nb-muted mt-2 text-xs">Only CSV files can be opened here again. JSON is for other programs.</p>
        </>
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this recording?"
          action="Delete recording"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            recordings.remove(deleting.recording.id);
            setDeleting(null);
            toast('Recording deleted.');
          }}
        >
          “{deleting.recording.name}” cannot be brought back here.{' '}
          {deleting.kept === 'file' ? 'The file you opened stays as it is.' : deleting.exported ? 'A download was started. Check that you have the file.' : 'It has not been downloaded, so nothing of it remains.'}
        </ConfirmDialog>
      )}
    </Card>
  );
}
