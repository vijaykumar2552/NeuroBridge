import { FormEvent, PointerEvent, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ChartSpline, Circle, CircleCheck, CircleDot, Flag, ScanSearch, Square, Table2, TriangleAlert } from 'lucide-react';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { SignalRecording } from '../engine/recording';
import { RecordingEntry, RecordingsController } from '../hooks/useRecordings';
import { MAX_RECORDINGS, ViewId } from '../types';
import { formatDurationMs } from '../utils/eogSimulator';
import { recordingProblem } from '../utils/recordingExport';
import { Kind, columnAt, lengthOf, lineThrough, markerWords, missingByTime, overTime, sampleAt, valueOf } from '../utils/recordingLook';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { ReadingRecordings } from './RecordingThumb';
import { RecordingsCard } from './RecordingsCard';
import { toast } from './Toaster';
import { Card, EmptyState, Fact, Notice, ORIGIN_TEXT, PageHeader, Range, Segmented, SourceBadge } from './ui';

const unitOf = (r: SignalRecording) => ({ uV: 'µV', counts: 'counts', unknown: '' })[r.unit];

/** Recording, the recordings that are kept, and a look into one of them. */
export function RecordingsView({ theme, recordings, replayBlocked, canRecord, onStart, onStop, onNavigate }: {
  theme: string;
  recordings: RecordingsController;
  replayBlocked: boolean;
  canRecord: boolean;
  onStart: () => void;
  onStop: () => void;
  onNavigate: (view: ViewId) => void;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Recordings"
        description="Record the eye signal, mark what happened, and look into what was kept. Everything stays in this browser until you download it."
        actions={
          <button type="button" className="nb-btn" onClick={() => onNavigate('analytics')}>
            <ChartSpline className="h-4 w-4" aria-hidden="true" />
            Session Analytics
          </button>
        }
      />
      <Studio theme={theme} full={recordings.full} kept={recordings.entries.length} canRecord={canRecord} onStart={onStart} onStop={onStop} />
      <RecordingsCard recordings={recordings} replayBlocked={replayBlocked} />
      <Inspector entries={recordings.entries} loading={recordings.loading} onNavigate={onNavigate} />
    </div>
  );
}

function Studio({ theme, full, kept, canRecord, onStart, onStop }: { theme: string; full: boolean; kept: number; canRecord: boolean; onStart: () => void; onStop: () => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [words, setWords] = useState('');
  const { recording } = s;
  const { kind } = s.source;
  const mark = (e: FormEvent) => {
    e.preventDefault();
    const note = engine.note(words || `Mark ${engine.notes.length + 1}`);
    if (!note) return toast('There is no signal to mark.');
    setWords('');
    toast(`Marked “${note.label}” in the recording.`);
  };
  return (
    <Card title="Studio" icon={CircleDot} aside={<SourceBadge kind={kind} />}>
      <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="nb-well flex flex-1 flex-col justify-center p-5" data-testid="studio-state" data-recording={recording ? '' : undefined}>
            <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: recording ? 'var(--nb-bad)' : 'var(--nb-muted)' }}>
              {recording && <span className="nb-live-dot" aria-hidden="true" />}
              {recording ? 'Recording' : canRecord ? 'Ready' : 'Nothing to record'}
            </p>
            <p className="mt-1 font-mono text-[2.5rem] leading-none font-medium tracking-[-0.03em] tabular-nums">{formatDurationMs(recording?.elapsedMs ?? 0)}</p>
            <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">
              {kind === 'SIMULATED'
                ? 'The signal is generated. The recording will say so, and holds no human eye signal.'
                : kind === 'LIVE'
                  ? 'The signal comes from the connected board. Whether it is an eye signal, the board does not know.'
                  : 'Connect a device or choose the simulator under Device.'}
            </p>
          </div>
          {recording ? (
            <button type="button" className="nb-btn nb-btn-danger min-h-14 text-base" onClick={onStop}>
              <Square className="h-5 w-5" aria-hidden="true" />
              Stop and keep
            </button>
          ) : (
            <button type="button" className="nb-btn nb-btn-primary min-h-14 text-base" disabled={!canRecord || full} onClick={onStart}>
              <Circle className="h-5 w-5 fill-current" aria-hidden="true" />
              Start recording
            </button>
          )}
          <p className="nb-muted text-xs leading-relaxed">{kept} of {MAX_RECORDINGS} places are taken. A recording ends by itself after 10 minutes.</p>
        </div>
        <div className="min-w-0 space-y-4">
          <EogWaveformCanvas theme={theme} height={240} amplitude="auto" label={`Signal from ${s.source.label}`} testId="studio-waveform" />
          <form onSubmit={mark} className="flex flex-wrap items-center gap-2">
            <label className="min-w-0 flex-1 basis-48">
              <span className="sr-only">Words for the mark (optional)</span>
              <input className="nb-field" value={words} maxLength={60} placeholder="What happened? (optional)" disabled={!recording} onChange={(e) => setWords(e.target.value)} />
            </label>
            <button type="submit" className="nb-btn" disabled={!recording}>
              <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              Mark this moment
            </button>
          </form>
          <p className="nb-muted text-xs leading-relaxed">A mark is a note at one moment. It does not say what the person meant to do, so it is no label for training a model.</p>
        </div>
      </div>
    </Card>
  );
}

const ROWS = 12;

function Inspector({ entries, loading, onNavigate }: { entries: RecordingEntry[]; loading: boolean; onNavigate: (view: ViewId) => void }) {
  const [wanted, setWanted] = useState('');
  const entry = entries.find((e) => e.recording.id === wanted) ?? entries[0] ?? null;
  return (
    <Card
      title="Look into a recording"
      icon={ScanSearch}
      aside={
        entry && (
          <select className="nb-field sm:w-96" aria-label="Recording to look into" value={entry.recording.id} onChange={(e) => setWanted(e.target.value)}>
            {entries.map((e) => (
              <option key={e.recording.id} value={e.recording.id}>{e.recording.name}</option>
            ))}
          </select>
        )
      }
    >
      {entry ? (
        <Inside key={entry.recording.id} entry={entry} onNavigate={onNavigate} />
      ) : loading ? (
        <ReadingRecordings />
      ) : (
        <EmptyState icon={ScanSearch} title="Nothing to look into yet">Make a recording above or open a file. Its facts, marks and samples appear here.</EmptyState>
      )}
    </Card>
  );
}

function Inside({ entry, onNavigate }: { entry: RecordingEntry; onNavigate: (view: ViewId) => void }) {
  const r = entry.recording;
  const filteredThere = useMemo(() => r.frames.some((f) => f.h !== null || f.v !== null), [r]);
  const [kind, setKind] = useState<Kind>(filteredThere ? 'filtered' : 'raw');
  const [atMs, setAtMs] = useState(0);
  const problem = useMemo(() => recordingProblem(r), [r]);
  const missing = useMemo(() => missingByTime(r), [r]);
  const marks = useMemo(() => [...r.markers].sort((a, b) => a.timeMs - b.timeMs), [r]);
  const length = lengthOf(r);
  const first = r.frames[0]?.timeMs ?? 0;
  const from = Math.min(sampleAt(r, atMs), Math.max(0, r.frames.length - ROWS));
  const unit = unitOf(r);
  const pauses = r.markers.filter((m) => m.label.includes('samples may be missing')).length;
  const number = (v: number | null, digits: number) => (v === null ? 'none' : v.toFixed(digits));
  const sound = !problem && missing.samples === 0 && pauses === 0 && entry.missing === 0;

  return (
    <div className="space-y-6" data-testid="inspector" data-origin={r.origin}>
      <dl className="nb-readout sm:grid-cols-4!">
        <Fact label="Origin" tone={r.origin === 'SIMULATED' ? 'var(--nb-warn)' : undefined}>{ORIGIN_TEXT[r.origin]}</Fact>
        <Fact label="Recorded">{new Date(r.recordedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</Fact>
        <Fact label="Length">{formatDurationMs(length)}</Fact>
        <Fact label="Samples">{r.frames.length.toLocaleString('en-US')}</Fact>
        <Fact label="Rate">{r.sampleRateHz} Hz</Fact>
        <Fact label="Unit">{unit || 'not known'}</Fact>
        <Fact label="Inputs">{r.channels ? `${r.channels.horizontal + 1} horizontal, ${r.channels.vertical + 1} vertical` : 'not noted'}</Fact>
        <Fact label="Marks">{r.markers.length}</Fact>
      </dl>

      <Notice tone={sound ? 'ok' : problem ? 'bad' : 'warn'}>
        <p className="font-semibold">{sound ? 'The samples are complete and in order.' : problem ? 'This recording is damaged.' : 'Samples are missing.'}</p>
        <p className="text-sm leading-relaxed">
          {problem ??
            [
              missing.samples > 0 && `${missing.samples.toLocaleString('en-US')} missing by their times, in ${missing.places} ${missing.places === 1 ? 'place' : 'places'}.`,
              pauses > 0 && `${pauses} ${pauses === 1 ? 'break' : 'breaks'} of unknown length.`,
              entry.missing > 0 && `${entry.missing.toLocaleString('en-US')} later samples cannot be read from the storage.`,
              sound && 'This says nothing about the quality of the signal. Session Analytics measures that.',
            ]
              .filter(Boolean)
              .join(' ')}
        </p>
      </Notice>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-sm font-semibold">The whole recording</h4>
          <Segmented label="Values" value={kind} onChange={setKind} options={filteredThere ? [['raw', 'As received'], ['filtered', 'Filtered']] : [['raw', 'As received']]} />
        </div>
        <Whole recording={r} kind={kind} unit={unit} atMs={atMs} onAt={setAtMs} />
        <label className="mt-3 block text-sm font-medium">
          <span className="flex justify-between gap-3">
            Place in the recording <span className="nb-muted font-mono text-xs tabular-nums">{(atMs / 1000).toFixed(2)} s</span>
          </span>
          <Range min={0} max={Math.max(1, Math.floor(length))} step={10} value={Math.min(atMs, length)} aria-valuetext={`${(atMs / 1000).toFixed(2)} seconds`} onChange={(e) => setAtMs(Number(e.target.value))} />
        </label>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-label="Samples" className="min-w-0">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Table2 className="nb-muted h-4 w-4" aria-hidden="true" />Samples {(from + 1).toLocaleString('en-US')} to {Math.min(from + ROWS, r.frames.length).toLocaleString('en-US')}</h4>
          <div className="nb-well overflow-x-auto p-3" tabIndex={0} role="region" aria-label="Table of samples">
            <table className="w-full min-w-[27rem] text-right font-mono text-xs tabular-nums" data-testid="sample-table">
              <thead>
                <tr className="nb-muted">
                  {['Time, s', 'H received', 'V received', 'H filtered', 'V filtered'].map((t) => <th key={t} scope="col" className="pb-1.5 pl-3 font-medium">{t}</th>)}
                </tr>
              </thead>
              <tbody>
                {r.frames.slice(from, from + ROWS).map((f) => (
                  <tr key={f.timeMs}>
                    <td className="py-0.5 pl-3">{((f.timeMs - first) / 1000).toFixed(3)}</td>
                    <td className="pl-3">{number(valueOf(f, 'h', 'raw'), r.unit === 'counts' ? 0 : 2)}</td>
                    <td className="pl-3">{number(valueOf(f, 'v', 'raw'), r.unit === 'counts' ? 0 : 2)}</td>
                    <td className="pl-3">{number(f.h, 2)}</td>
                    <td className="pl-3">{number(f.v, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-label="Marks" className="min-w-0">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Flag className="nb-muted h-4 w-4" aria-hidden="true" />Marks</h4>
          {r.markers.length === 0 ? (
            <p className="nb-muted text-sm">This recording holds none.</p>
          ) : (
            <ul className="nb-well max-h-72 space-y-0.5 overflow-y-auto p-2" data-testid="marks">
              {marks.slice(0, 200).map((m, i) => {
                const { kind: what, text } = markerWords(m.label);
                const Icon = what === 'Break' ? TriangleAlert : what === 'Used' ? CircleCheck : Flag;
                return (
                  <li key={i}>
                    <button type="button" className="nb-row flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 py-1 text-left text-sm" onClick={() => setAtMs(Math.max(0, Math.min(length, m.timeMs - first)))}>
                      <Icon className="nb-muted h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{text}</span><span className="nb-muted block text-xs">{what}</span></span>
                      <span className="nb-muted font-mono text-xs tabular-nums">{((m.timeMs - first) / 1000).toFixed(2)} s</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {r.markers.length > 200 && <p className="nb-muted mt-2 text-xs">The first 200 of {r.markers.length}. The downloaded file has them all.</p>}
          <button type="button" className="nb-btn nb-btn-small mt-3" onClick={() => onNavigate('analytics')}>
            <ChartSpline className="h-4 w-4" aria-hidden="true" />
            Measure its quality
          </button>
        </section>
      </div>
    </div>
  );
}

const COLUMNS = 720;
const LINES = [['note: ', 'var(--nb-warn)', 'Note of a person'], ['break: ', 'var(--nb-bad)', 'Samples missing']] as const;
const HEIGHT = 92;

/** Both channels from beginning to end, on the same scale. Every column spans the lowest and highest value in it. */
function Whole({ recording: r, kind, unit, atMs, onAt }: { recording: SignalRecording; kind: Kind; unit: string; atMs: number; onAt: (ms: number) => void }) {
  const length = lengthOf(r) || 1;
  const first = r.frames[0]?.timeMs ?? 0;
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const channels = useMemo(() => (['h', 'v'] as const).map((c) => overTime(r, c, kind, COLUMNS)), [kind, r]);
  // One scale for both, so that their sizes can be compared. Each is drawn around the middle of its own range.
  const ranges = channels.map((cols) => cols.reduce<[number, number]>((m, c) => (c ? [Math.min(m[0], c.lo), Math.max(m[1], c.hi)] : m), [Infinity, -Infinity]));
  const span = Math.max(...ranges.map(([lo, hi]) => (hi >= lo ? hi - lo : 0)), 1e-6) * 1.08;
  const text = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1));
  const timeOf = (e: PointerEvent) => {
    const b = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * length;
  };
  const column = hover === null ? null : Math.min(COLUMNS - 1, Math.floor((hover / length) * COLUMNS));
  const says = (i: number) => {
    const c = column === null ? null : columnAt(channels[i], column);
    return c ? `${c.hi > c.lo ? `${text(c.lo)} to ` : ''}${text(c.hi)} ${unit}` : 'no sample';
  };
  return (
    <div>
      <div
        ref={box}
        className="nb-well relative cursor-crosshair touch-pan-y overflow-hidden bg-[var(--nb-plot)]!"
        data-testid="whole-recording"
        onPointerMove={(e) => setHover(timeOf(e))}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => onAt(timeOf(e))}
      >
        {channels.map((cols, i) => {
          const [lo, hi] = ranges[i];
          const middle = (lo + hi) / 2;
          const y = (v: number) => HEIGHT / 2 - ((v - middle) / span) * (HEIGHT - 8);
          const name = i === 0 ? 'Horizontal' : 'Vertical';
          return (
            <div key={name} className={i ? 'border-t' : ''} style={{ borderColor: 'var(--nb-line)' }}>
              <p className="flex flex-wrap items-center justify-between gap-x-4 px-3 pt-2 text-xs">
                <span className="flex items-center gap-2 font-semibold"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: i ? 'var(--nb-channel-v)' : 'var(--nb-channel-h)' }} />{name}</span>
                <span className="nb-muted font-mono tabular-nums">{hi >= lo ? `${text(lo)} to ${text(hi)} ${unit}` : 'no values'}</span>
              </p>
              <svg viewBox={`0 0 ${COLUMNS} ${HEIGHT}`} preserveAspectRatio="none" className="block h-24 w-full" role="img" aria-label={`${name} channel over the whole recording, ${hi >= lo ? `from ${text(lo)} to ${text(hi)} ${unit}` : 'without values'}`}>
                <path d={lineThrough(cols, y)} stroke={i ? 'var(--nb-channel-v)' : 'var(--nb-channel-h)'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none" />
              </svg>
            </div>
          );
        })}
        {LINES.flatMap(([start, color]) =>
          r.markers.filter((m) => m.label.startsWith(start)).map((m, i) => (
            <span key={`${start}${i}`} aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px" style={{ left: `${((m.timeMs - first) / length) * 100}%`, background: color }} />
          )),
        )}
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5" style={{ left: `${(Math.min(atMs, length) / length) * 100}%`, background: 'var(--nb-accent)' }} />
        {hover !== null && (
          <>
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px opacity-60" style={{ left: `${(hover / length) * 100}%`, background: 'var(--nb-ink)' }} />
            <span aria-hidden="true" className="nb-popover pointer-events-none absolute top-8 z-10 px-3 py-2 text-xs" style={hover / length > 0.6 ? { right: `${(1 - hover / length) * 100}%`, marginRight: 8 } : { left: `${(hover / length) * 100}%`, marginLeft: 8 }}>
              <span className="block font-mono font-medium tabular-nums">{(hover / 1000).toFixed(2)} s</span>
              <span className="block whitespace-nowrap">Horizontal <span className="font-mono tabular-nums">{says(0)}</span></span>
              <span className="block whitespace-nowrap">Vertical <span className="font-mono tabular-nums">{says(1)}</span></span>
            </span>
          </>
        )}
      </div>
      <p aria-hidden="true" className="nb-muted mt-1 flex justify-between font-mono text-xs tabular-nums">
        <span>0 s</span><span>{(length / 2000).toFixed(1)} s</span><span>{(length / 1000).toFixed(1)} s</span>
      </p>
      <p className="nb-muted mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <span>Same scale for both channels. Every highest and lowest value is in the line, nothing is smoothed. It stops where samples are missing.</span>
        {LINES.filter(([start]) => r.markers.some((m) => m.label.startsWith(start))).map(([start, color, name]) => (
          <span key={start} className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-0.5" style={{ background: color }} />{name}</span>
        ))}
      </p>
    </div>
  );
}
