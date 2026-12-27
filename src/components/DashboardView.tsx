import { ReactNode, useMemo, useState } from 'react';
import { Activity, ArrowRight, BookOpen, Cpu, Eye, History, Keyboard, LifeBuoy, LucideIcon, SlidersHorizontal } from 'lucide-react';
import { ReadingDocument } from '../data/documents';
import { useEngineSnapshot, useGestureCommands } from '../engine/react';
import { ViewId } from '../types';
import { SessionRecord, splitIntoSentences } from '../utils/communications';
import { HelpPhrase } from '../utils/storage';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { Card, EmptyState, PageHeader, SOURCE_TEXT } from './ui';

const MODES: Array<{ id: ViewId; title: string; icon: LucideIcon; key: string }> = [
  { id: 'read', title: 'Read', icon: BookOpen, key: '1' },
  { id: 'write', title: 'Write', icon: Keyboard, key: '2' },
  { id: 'help', title: 'Help', icon: LifeBuoy, key: '3' },
];
const TYPE_ICON: Record<SessionRecord['type'], LucideIcon> = {
  read: BookOpen,
  write: Keyboard,
  help: LifeBuoy,
  recording: Activity,
  calibration: SlidersHorizontal,
};

interface DashboardProps {
  theme: string;
  sessions: SessionRecord[];
  draft: string;
  reading: { document: ReadingDocument; index: number };
  helpPhrases: HelpPhrase[];
  recordings: number;
  onNavigate: (view: ViewId) => void;
}

export function DashboardView({ theme, sessions, draft, reading, helpPhrases, recordings, onNavigate }: DashboardProps) {
  const s = useEngineSnapshot();
  // Nothing is marked until the person looks left or right, so mouse users are not distracted.
  const [marked, setMarked] = useState<number | null>(null);

  useGestureCommands((command) => {
    if (command === 'left') setMarked((m) => (m === null ? MODES.length - 1 : (m + MODES.length - 1) % MODES.length));
    else if (command === 'right') setMarked((m) => (m === null ? 0 : (m + 1) % MODES.length));
    else if (command === 'blink') {
      if (marked === null) setMarked(0);
      else onNavigate(MODES[marked].id);
    } else if (marked !== null) setMarked(null);
  });

  const { kind } = s.source;
  const simulated = kind === 'SIMULATED';
  const calibrated = s.calibrationProblems.length === 0 && (s.calibration.origin === 'LIVE' || (simulated && s.calibration.origin === 'SIMULATED'));
  const sentences = useMemo(() => splitIntoSentences(reading.document.content), [reading.document]);
  const unfinished = draft.trim();
  const urgent = helpPhrases.filter((p) => p.category === 'Urgent').length;

  // Each entry says what is waiting there, not what the screen could do in general.
  const waiting: Record<string, ReactNode> = {
    read: (
      <>
        <span className="nb-muted block text-[0.8125rem]">
          {reading.document.title}, sentence {Math.min(reading.index + 1, sentences.length)} of {sentences.length}
        </span>
        <span className="mt-1 line-clamp-2 block">“{sentences[reading.index] ?? sentences[0]}”</span>
      </>
    ),
    write: unfinished ? (
      <>
        <span className="nb-muted block text-[0.8125rem]">Unfinished message</span>
        <span className="mt-1 line-clamp-2 block">“{unfinished}”</span>
      </>
    ) : (
      <>
        <span className="nb-muted block text-[0.8125rem]">No unfinished message</span>
        <span className="mt-1 block">Write with the scanning keyboard and have it spoken.</span>
      </>
    ),
    help: (
      <>
        <span className="nb-muted block text-[0.8125rem]">
          {helpPhrases.length} requests{urgent > 0 ? `, ${urgent} urgent` : ''}
        </span>
        <span className="mt-1 line-clamp-2 block">{[...helpPhrases].sort((a, b) => Number(b.category === 'Urgent') - Number(a.category === 'Urgent')).slice(0, 3).map((p) => p.label).join(', ')}</span>
      </>
    ),
  };

  const system: Array<{ icon: LucideIcon; label: string; value: string; text: string; ready: boolean; view: ViewId; action: string }> = [
    {
      icon: Cpu,
      label: 'Signal source',
      value: SOURCE_TEXT[kind],
      ready: kind === 'LIVE' && !s.silent,
      text:
        kind === 'LIVE'
          ? `${s.source.label} ${s.silent ? 'is connected but sends nothing' : 'is sending data'}.`
          : simulated
            ? 'No device is connected. The signal is generated.'
            : kind === 'RECORDED'
              ? 'A recording is playing. It cannot control the app.'
              : 'Nothing is sending data.',
      view: 'device',
      action: kind === 'LIVE' ? 'Device details' : 'Connect a device',
    },
    {
      icon: Activity,
      label: 'Signal quality',
      value: s.silent ? 'No data' : { good: 'Good', fair: 'Fair', poor: 'Poor', none: 'Not known yet' }[s.quality.tier],
      ready: s.quality.tier === 'good',
      text: s.quality.issues[0] ?? (s.quality.tier === 'good' ? 'No problems measured.' : 'Waiting for enough signal to judge.'),
      view: 'monitor',
      action: 'Open monitor',
    },
    {
      icon: SlidersHorizontal,
      label: 'Calibration',
      value: calibrated ? 'Your own values' : 'Standard values',
      ready: calibrated,
      text: calibrated ? `Using “${s.calibration.name}”.` : s.calibrationProblems[0] ?? 'They suit the simulator only. Your own work better.',
      view: 'calibration',
      action: calibrated ? 'Review' : 'Calibrate',
    },
    {
      icon: Eye,
      label: 'Eye control',
      value: s.armed ? 'On' : 'Off',
      ready: s.armed,
      text: s.commandCount + s.heldCount === 0 ? 'No movements recognised yet.' : `Movements used: ${s.commandCount}. Not used: ${s.heldCount}.`,
      view: 'settings',
      action: 'Adjust timing',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="What would you like to do?"
        hints={[
          ['look', 'to choose'],
          ['blink', 'to open'],
        ]}
      />

      <ul className="grid gap-4 md:grid-cols-3">
        {MODES.map((mode, i) => {
          const Icon = mode.icon;
          return (
            <li key={mode.id}>
              <button
                type="button"
                onClick={() => onNavigate(mode.id)}
                aria-current={marked === i ? 'true' : undefined}
                aria-keyshortcuts={mode.key}
                data-testid={`mode-${mode.id}`}
                className={`nb-card nb-card-action group flex h-full w-full flex-col p-5 text-left ${marked === i ? 'nb-scan-row' : ''}`}
              >
                <span className="flex w-full items-center gap-3">
                  <span className="rounded-lg p-2.5" style={{ background: 'var(--nb-accent)', color: 'var(--nb-on-accent)' }}>
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <span className="flex-1 text-[1.375rem] font-bold tracking-[-0.015em]">{mode.title}</span>
                  <kbd aria-hidden="true" className="nb-kbd">
                    {mode.key}
                  </kbd>
                </span>
                <span className="mt-4 block w-full flex-1 text-[0.9375rem] leading-relaxed">{waiting[mode.id]}</span>
                <span className="mt-4 flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--nb-accent-ink)' }}>
                  {mode.id === 'write' && unfinished ? 'Continue writing' : mode.id === 'read' && reading.index > 0 ? 'Continue reading' : `Open ${mode.title}`}
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <section aria-label="System status" className="nb-card overflow-hidden">
        <ul className="-mr-px -mb-px grid sm:grid-cols-2 xl:grid-cols-4">
          {system.map(({ icon: Icon, label, value, text, ready, view, action }) => (
            <li key={label} className="border-r border-b" style={{ borderColor: 'var(--nb-line)' }}>
              <button type="button" onClick={() => onNavigate(view)} className="group flex h-full w-full flex-col p-4 text-left transition-colors hover:bg-[var(--nb-control)]">
                <span className="nb-muted flex items-center gap-2 text-[0.8125rem] font-medium">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </span>
                <span key={value} className="nb-fade mt-1.5 text-[1.0625rem] font-bold" style={{ color: ready ? 'var(--nb-accent-ink)' : simulated && view === 'device' ? 'var(--nb-warn)' : undefined }}>
                  {value}
                </span>
                <span className="nb-muted mt-1 flex-1 text-[0.8125rem] leading-relaxed">{text}</span>
                <span className="mt-3 flex items-center gap-1 text-[0.8125rem] font-semibold">
                  {action}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Card
          title="Eye signal"
          icon={Activity}
          aside={
            <button type="button" className="nb-btn nb-btn-quiet nb-btn-small" onClick={() => onNavigate('monitor')}>
              Open monitor
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          }
        >
          <EogWaveformCanvas
            theme={theme}
            height={250}
            amplitude="auto"
            showThresholds
            label={`Eye signal of the last 5 seconds. Source: ${s.source.label}.`}
            testId="dashboard-waveform"
          />
        </Card>

        <Card
          title="Recent activity"
          icon={History}
          aside={
            sessions.length > 0 && (
              <button type="button" className="nb-btn nb-btn-quiet nb-btn-small" onClick={() => onNavigate('history')}>
                All {sessions.length}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )
          }
        >
          {sessions.length === 0 ? (
            <EmptyState icon={History} title="Nothing yet">
              Spoken messages, help requests and recordings will appear here.
            </EmptyState>
          ) : (
            <ul className="space-y-3.5">
              {sessions.slice(0, 5).map((r) => {
                const Icon = TYPE_ICON[r.type];
                return (
                  <li key={r.id} className="flex items-start gap-3 text-sm">
                    <Icon className="nb-muted mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.title}</span>
                      <span className="nb-muted block truncate">{r.summary}</span>
                    </span>
                    <time dateTime={r.timestamp} className="nb-muted shrink-0 pt-0.5 font-mono text-xs tabular-nums">
                      {new Date(r.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
          {recordings > 0 && (
            <button type="button" className="nb-btn nb-btn-small mt-4 w-full" onClick={() => onNavigate('device')}>
              {recordings} {recordings === 1 ? 'recording' : 'recordings'} ready to replay
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}
