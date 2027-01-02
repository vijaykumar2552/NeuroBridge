import { ChangeEvent, useRef, useState } from 'react';
import { Download, FileUp, History, Play, Table2, Trash2 } from 'lucide-react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { MAX_IMPORT_BYTES, isPauseMark, parseRecordingCsv } from '../engine/recording';
import { RecordingEntry, RecordingsController, notExported } from '../hooks/useRecordings';
import { formatDurationMs } from '../utils/eogSimulator';
import { MAX_RECORDINGS } from '../types';
import { ExportFormat, recordingFileName, recordingProblem } from '../utils/recordingExport';
import { FileAnswers, FileQuestion } from '../utils/sampleTimes';
import { recordingTable } from '../utils/signalTable';
import { FileQuestionForm } from './FileQuestionForm';
import { toast } from './Toaster';
import { ReadingRecordings, RecordingThumb } from './RecordingThumb';
import { Card, ConfirmDialog, EmptyState, Notice, ORIGIN_TEXT, downloadText } from './ui';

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

/** How many of the places for recordings are taken. */
function Places({ used }: { used: number }) {
  return (
    <span className="flex items-center gap-2 text-xs font-medium">
      <span aria-hidden="true" className="flex gap-1">
        {Array.from({ length: MAX_RECORDINGS }, (_, i) => (
          <span key={i} className="h-3.5 w-1.5 rounded-full transition-colors duration-200" style={i < used ? { background: used === MAX_RECORDINGS ? 'var(--nb-warn)' : 'var(--nb-accent)' } : { boxShadow: 'inset 0 0 0 1.5px var(--nb-control-line)' }} />
        ))}
      </span>
      <span className="nb-muted tabular-nums">
        {used} of {MAX_RECORDINGS} places used
      </span>
    </span>
  );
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
  const { recording: running } = useEngineSnapshot();
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  const [asking, setAsking] = useState<{ text: string; name: string; question: FileQuestion } | null>(null);
  const [deleting, setDeleting] = useState<RecordingEntry | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAsking(null);
    if (file.size > MAX_IMPORT_BYTES) return setNote({ tone: 'bad', text: 'This file is larger than 60 MB.' });
    try {
      take(await file.text(), file.name);
    } catch {
      setNote({ tone: 'bad', text: 'This file could not be read.' });
    }
  };

  const take = (text: string, name: string, answers?: FileAnswers) => {
      const parsed = parseRecordingCsv(text, name, answers);
      if (!parsed.ok && parsed.question) {
        setNote(null);
        return setAsking({ text, name, question: parsed.question });
      }
      if (!parsed.ok) return setNote({ tone: 'bad', text: parsed.error });
      setAsking(null);
      if (!recordings.open(parsed.recording)) return setNote({ tone: 'bad', text: `${MAX_RECORDINGS} recordings are kept already. Delete one you no longer need, then open the file again.` });
      setNote({
        tone: parsed.warnings.length ? 'warn' : 'ok',
        text: [`Opened ${name} with ${parsed.recording.frames.length.toLocaleString()} samples.`, ...parsed.warnings].join(' '),
      });
  };

  /** Not counted as a download of the recording: the table lacks everything a recording says about itself. */
  const downloadTable = ({ recording: r }: RecordingEntry) => {
    const problem = recordingProblem(r);
    if (problem) return setNote({ tone: 'bad', text: `This recording cannot be written as a table. ${problem}` });
    const pauses = new Set(r.markers.filter((m) => isPauseMark(m.label)).map((m) => m.timeMs));
    const name = `${recordingFileName(r)}-table-${r.sampleRateHz}hz.csv`;
    downloadText(name, recordingTable(r, (t) => pauses.has(t)));
    setNote({ tone: 'ok', text: `The download of ${name} was started. It is a plain table for other programs, such as the Chords CSV Plotter. Enter ${r.sampleRateHz} samples per second there. Keep the CSV file as well: the table does not say where the samples came from.` });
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
        <div className="flex flex-wrap items-center gap-3">
          {running && (
            <span className="nb-pill" style={{ color: 'var(--nb-bad)' }}>
              <span className="nb-live-dot" aria-hidden="true" />
              Recording now, {formatDurationMs(running.elapsedMs)}
            </span>
          )}
          <Places used={recordings.entries.length} />
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" aria-label="Choose a recording" onChange={importFile} />
          <button type="button" className="nb-btn" onClick={() => fileInput.current?.click()}>
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Open recording
          </button>
        </div>
      }
    >
      {note && (
        <div className="mb-4">
          <Notice tone={note.tone} live="polite">
            {note.text}
          </Notice>
        </div>
      )}
      {asking && (
        <div className="mb-4">
          <FileQuestionForm key={asking.name} name={asking.name} question={asking.question} onAnswer={(a) => take(asking.text, asking.name, a)} onCancel={() => setAsking(null)} />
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
      {recordings.entries.length === 0 && recordings.loading ? (
        <ReadingRecordings />
      ) : recordings.entries.length === 0 ? (
        <EmptyState icon={History} title="No recordings">
          “Record signal” at the top of the page saves the raw and the filtered signal, up to 10 minutes at a time.
        </EmptyState>
      ) : (
        <>
          <p className="nb-muted mb-2 text-sm">Only a downloaded file is safe outside this browser. Download the ones you need.</p>
          <ul className="space-y-3">
            {recordings.entries.map((e) => {
              const r = e.recording;
              return (
              <li key={r.id} className="nb-well flex flex-wrap items-center gap-2 p-3 sm:p-4">
                <RecordingThumb recording={r} className="mr-2 max-sm:hidden" />
                <div className="min-w-0 flex-1 basis-60">
                  <p className="truncate text-[0.9375rem] font-semibold">{r.name}</p>
                  <p className="nb-muted text-xs tabular-nums">
                    {formatDurationMs(r.frames[r.frames.length - 1].timeMs - r.frames[0].timeMs)} · {r.sampleRateHz} Hz · {r.frames.length.toLocaleString()} samples ·{' '}
                    {ORIGIN_TEXT[r.origin]}
                  </p>
                  <p className="text-xs leading-relaxed" data-testid="recording-state">
                    <span style={{ color: e.kept === 'full' || e.kept === 'unavailable' ? 'var(--nb-bad)' : undefined }}>{KEPT_TEXT[e.kept]}</span>
                    {exportText(e) && <span style={{ color: notExported(e) ? 'var(--nb-warn)' : undefined }}> · {exportText(e)}</span>}
                    {e.exportUnsaved && <span style={{ color: 'var(--nb-warn)' }}> · This note could not be stored: after a reload it will say “Not downloaded yet” again</span>}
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
                <button type="button" className="nb-btn" aria-label={`Download ${r.name} as a table for other programs`} onClick={() => downloadTable(e)}>
                  <Table2 className="h-4 w-4" aria-hidden="true" />
                  Table
                </button>
                <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(e)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
              );
            })}
          </ul>
          <p className="nb-muted mt-2 text-xs">Only CSV files can be opened here again. JSON is for other programs. A table holds the numbers alone, for the Chords CSV Plotter or a spreadsheet; a missing sample is a row with NaN, which means “no number”.</p>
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
