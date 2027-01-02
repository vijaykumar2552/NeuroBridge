import { useMemo, useState } from 'react';
import { Activity, BookOpen, ChevronRight, Copy, Download, History, Keyboard, LifeBuoy, LucideIcon, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { SessionRecord, serializeSessionsToCsv } from '../utils/communications';
import { formatDurationMs } from '../utils/eogSimulator';
import { toast } from './Toaster';
import { Card, Dialog, EmptyState, PageHeader, Segmented, downloadText } from './ui';

type Filter = 'all' | SessionRecord['type'];

const TYPE_TEXT: Record<SessionRecord['type'], string> = {
  write: 'Write',
  read: 'Read',
  help: 'Help',
  recording: 'Recording',
  calibration: 'Calibration',
};
const SOURCE_TEXT: Record<SessionRecord['dataSource'], string> = {
  manual: 'Mouse, touch or keyboard',
  simulated: 'Simulated eyes',
  live: 'Device',
  recorded: 'Recording',
};
const TYPE_ICON: Record<SessionRecord['type'], LucideIcon> = {
  read: BookOpen,
  write: Keyboard,
  help: LifeBuoy,
  recording: Activity,
  calibration: SlidersHorizontal,
};
/** Help is the only type with a colour of its own, because it is looked for most urgently. */
const TYPE_TONE: Record<SessionRecord['type'], string> = { read: '', write: '', help: 'nb-tone-bad', recording: 'nb-tone-violet', calibration: 'nb-tone-violet' };
const PAGE = 50;

const dayOf = (iso: string): string => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

export function SessionHistoryView({
  sessions,
  onDeleteSession,
  onClearAll,
  onOpenRecordings,
}: {
  sessions: SessionRecord[];
  onDeleteSession: (id: string) => void;
  onOpenRecordings: () => void;
  onClearAll: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState('');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter(
      (s) => (filter === 'all' || s.type === filter) && (!q || `${s.title} ${s.summary} ${s.type}`.toLowerCase().includes(q))
    );
  }, [filter, query, sessions]);

  // Entries are stored newest first, so each day is one unbroken run.
  const days = useMemo(() => {
    const groups: Array<[string, SessionRecord[]]> = [];
    for (const s of shown.slice(0, limit)) {
      const day = dayOf(s.timestamp);
      const last = groups[groups.length - 1];
      if (last?.[0] === day) last[1].push(s);
      else groups.push([day, [s]]);
    }
    return groups;
  }, [limit, shown]);

  const counts = useMemo(() => {
    const n: Partial<Record<SessionRecord['type'], number>> = {};
    for (const s of sessions) n[s.type] = (n[s.type] ?? 0) + 1;
    return n;
  }, [sessions]);

  const copy = async () => {
    const lines = shown.map((s) => `${new Date(s.timestamp).toLocaleString()} | ${TYPE_TEXT[s.type]} | ${s.title}: ${s.summary} | ${SOURCE_TEXT[s.dataSource]}`);
    try {
      await navigator.clipboard.writeText(['NeuroBridge history', ...lines].join('\n'));
      toast('History copied.');
    } catch {
      setStatus('The browser did not allow copying. Download the list instead.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Session History"
        description="What was spoken, read, requested, recorded and calibrated. Stored only in this browser."
        actions={
          <>
            <button type="button" className="nb-btn" disabled={shown.length === 0} onClick={copy}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copy
            </button>
            <button type="button" className="nb-btn" disabled={shown.length === 0} onClick={() => downloadText('neurobridge-history.csv', serializeSessionsToCsv(shown))}>
              <Download className="h-4 w-4" aria-hidden="true" />
              CSV
            </button>
            <button type="button" className="nb-btn" disabled={shown.length === 0} onClick={() => downloadText('neurobridge-history.json', JSON.stringify(shown, null, 2), 'application/json')}>
              <Download className="h-4 w-4" aria-hidden="true" />
              JSON
            </button>
            <button type="button" className="nb-btn" disabled={sessions.length === 0} onClick={() => setAsking(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete all
            </button>
          </>
        }
      />
      {sessions.length > 0 && (
        <dl aria-label="Entries of each type" className="nb-readout">
          {(Object.keys(TYPE_TEXT) as Array<SessionRecord['type']>).map((type) => {
            const Icon = TYPE_ICON[type];
            return (
              <div key={type} className="flex items-center gap-3">
                <span className={`nb-icon ${counts[type] ? TYPE_TONE[type] : 'nb-tone-idle'}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <dt className="nb-muted text-xs font-medium">{TYPE_TEXT[type]}</dt>
                  <dd className="font-mono text-lg leading-tight font-medium tabular-nums">{counts[type] ?? 0}</dd>
                </div>
              </div>
            );
          })}
        </dl>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Type"
          value={filter}
          onChange={setFilter}
          options={[['all', 'All'], ['write', 'Write'], ['read', 'Read'], ['help', 'Help'], ['recording', 'Recordings'], ['calibration', 'Calibration']]}
        />
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search history</span>
          <Search className="nb-muted absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" aria-hidden="true" />
          <input type="search" className="nb-field !pl-9" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p role="status" className="nb-muted text-sm tabular-nums">
          {status || `${shown.length} of ${sessions.length}`}
        </p>
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={query || filter !== 'all' ? Search : History} title={sessions.length === 0 ? 'Nothing recorded yet' : 'No entry matches'}>
            {sessions.length === 0 ? 'Messages you speak, help requests, readings, recordings and calibrations are listed here.' : 'Try another word or show all types.'}
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-6">
          {days.map(([day, entries]) => (
            <section key={day} aria-label={day}>
              <h3 className="mb-2 flex items-baseline gap-3 text-[0.9375rem] font-semibold">
                {day}
                <span className="nb-muted text-xs font-medium tabular-nums">{entries.length}</span>
              </h3>
              <ul className="nb-card divide-y divide-[var(--nb-line)] overflow-hidden">
                {entries.map((s) => {
                  const Icon = TYPE_ICON[s.type];
                  return (
                    <li key={s.id} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--nb-control)] sm:gap-4">
                      <time dateTime={s.timestamp} title={new Date(s.timestamp).toLocaleString()} className="nb-muted w-12 shrink-0 pt-2 font-mono text-xs tabular-nums sm:w-16">
                        {new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </time>
                      <span className={`nb-icon ${TYPE_TONE[s.type]}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold break-words">{s.title}</p>
                        <p className="nb-muted text-sm break-words">{s.summary}</p>
                        <p className="nb-muted mt-1 text-xs sm:hidden">{SOURCE_TEXT[s.dataSource]}</p>
                        <details className="group mt-1">
                          <summary className="nb-muted flex min-h-6 w-fit cursor-pointer list-none items-center gap-1 rounded text-xs font-semibold hover:text-[var(--nb-ink)]">
                            <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-90" aria-hidden="true" />
                            Details
                            <span className="sr-only"> of {s.title}</span>
                          </summary>
                          <dl className="nb-rise nb-well mt-2 grid max-w-xl p-3 grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[0.8125rem]">
                            <dt className="nb-muted">Type</dt>
                            <dd>{TYPE_TEXT[s.type]}</dd>
                            <dt className="nb-muted">Input</dt>
                            <dd>{SOURCE_TEXT[s.dataSource]}</dd>
                            <dt className="nb-muted">Time</dt>
                            <dd>{new Date(s.timestamp).toLocaleString()}</dd>
                            {s.durationMs ? (
                              <>
                                <dt className="nb-muted">Length</dt>
                                <dd className="font-mono">{formatDurationMs(s.durationMs)}</dd>
                              </>
                            ) : null}
                            {s.detail && (
                              <>
                                <dt className="nb-muted">Note</dt>
                                <dd className="leading-relaxed">{s.detail}</dd>
                              </>
                            )}
                          </dl>
                          {s.type === 'recording' && (
                            <button type="button" className="nb-btn nb-btn-small mt-3" onClick={onOpenRecordings}>
                              Open recordings
                            </button>
                          )}
                        </details>
                      </div>
                      <span className="nb-muted hidden shrink-0 pt-1 text-xs sm:block">{SOURCE_TEXT[s.dataSource]}</span>
                      <button type="button" className="nb-btn nb-btn-quiet nb-btn-small !px-2" data-tip="Delete" data-tip-side="left" aria-label={`Delete ${s.title}`} onClick={() => onDeleteSession(s.id)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {shown.length > limit && (
            <button type="button" className="nb-btn" onClick={() => setLimit((n) => n + PAGE)}>
              Show more
            </button>
          )}
        </div>
      )}

      {asking && (
        <Dialog title="Delete the whole history?" onClose={() => setAsking(false)}>
          <p className="my-4">All {sessions.length} entries will be deleted. This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="nb-btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="nb-btn nb-btn-danger"
              onClick={() => {
                onClearAll();
                setAsking(false);
              }}
            >
              Delete all
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
