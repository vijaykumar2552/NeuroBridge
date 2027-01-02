import { ReactNode, useMemo, useState } from 'react';
import { Activity, ArrowRight, AudioWaveform, Blocks, BookOpen, Cable, CircleDot, Cpu, Eye, History, Keyboard, LibraryBig, LifeBuoy, LucideIcon, MessageSquareText, SlidersHorizontal, SquareActivity, UserRoundCog } from 'lucide-react';
import { ReadingDocument } from '../data/documents';
import { DeviceController } from '../device/useNpgLite';
import { useEngine, useEngineSnapshot, useGestureCommands } from '../engine/react';
import { RecordingEntry, notExported } from '../hooks/useRecordings';
import { ViewId } from '../types';
import { CATEGORIZED_PHRASES, SessionRecord, rankFrequentPhrases, splitIntoSentences } from '../utils/communications';
import { formatDurationMs } from '../utils/eogSimulator';
import { Place, placeOf } from '../navigation';
import { AppSettings, HelpPhrase, LastConnection } from '../utils/storage';
import { connectionStatus } from './connectionStatus';
import { percent } from './control/words';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { EyeIndicator } from './EyeGlyph';
import NeuralStage from './NeuralStage';
import { ReadingRecordings, RecordingThumb } from './RecordingThumb';
import { GESTURE_TEXT, asCommand } from './SignalBar';
import { Card, EmptyState, ORIGIN_TEXT, PageHeader, SOURCE_TEXT, Stat, StatusLight } from './ui';

const MODES: Array<{ id: ViewId; title: string; icon: LucideIcon; key: string }> = [
  { id: 'read', title: 'Read', icon: BookOpen, key: '1' },
  { id: 'write', title: 'Write', icon: Keyboard, key: '2' },
  { id: 'help', title: 'Help', icon: LifeBuoy, key: '3' },
];
const QUICK: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: 'read:phrases', label: 'Quick Needs', icon: Blocks },
  { key: 'phrases', label: 'Phrase Library', icon: LibraryBig },
  { key: 'calibration', label: 'Calibrate', icon: SlidersHorizontal },
  { key: 'monitor', label: 'Watch signal', icon: Activity },
  { key: 'recordings', label: 'Recordings', icon: CircleDot },
  { key: 'history', label: 'History', icon: History },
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
  recordings: RecordingEntry[];
  /** The stored ones are still being read. */
  recordingsLoading: boolean;
  device: DeviceController;
  lastConnection: LastConnection | null;
  phraseUsage: Record<string, number>;
  /** Adds a phrase to the message and opens Write. */
  onCompose: (phrase: string) => void;
  onNavigate: (view: ViewId) => void;
  settings: AppSettings;
  onOpen: (place: Place) => void;
}

export function DashboardView({ theme, sessions, draft, reading, helpPhrases, recordings, recordingsLoading, device, lastConnection, phraseUsage, onCompose, onNavigate, settings, onOpen }: DashboardProps) {
  const engine = useEngine();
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

  const { movements } = engine.insight;
  const newest = s.silent ? null : movements[movements.length - 1] ?? null;
  const phrases = rankFrequentPhrases(CATEGORIZED_PHRASES, phraseUsage, 6);
  const setup: Array<[string, string]> = [
    ['Calibration', calibrated ? s.calibration.name : 'Standard values'],
    ['Scanning step', `${(settings.scanIntervalMs / 1000).toFixed(1)} s`],
    ['Asks before', { safe: 'Speaking and clearing', all: 'Every selection', off: 'Nothing' }[settings.confirmMode]],
    ['Text', `${{ standard: 'Normal', large: 'Large', xlarge: 'Very large' }[settings.textScale]}${settings.contrast === 'high' ? ', high contrast' : ''}`],
    ['Voice', settings.ttsEnabled ? `On, speed ${settings.ttsRate.toFixed(2)}×` : 'Off'],
  ];
  const connection = connectionStatus(device);
  const streaming = device.phase === 'streaming';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Dark in both themes, like a screen in the room. High contrast keeps its own colours. */}
      <section aria-label="Overview" className={`nb-hero nb-card p-5 sm:p-7 ${theme.includes('-high-') ? '' : 'dark'}`}>
        <NeuralStage />
        <div className="nb-hero-text">
          <PageHeader
            title="What would you like to do?"
            hints={[
              ['look', 'to choose'],
              ['blink', 'to open'],
            ]}
          />
          <div role="group" aria-label="Quick actions" className="mt-6 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-3">
            {QUICK.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" className="nb-btn nb-btn-small max-sm:flex-col max-sm:gap-1.5 max-sm:px-1! max-sm:py-2.5! max-sm:text-xs" onClick={() => onOpen(placeOf(key)!)}>
                <Icon className="h-4 w-4" style={{ color: 'var(--nb-accent-ink)' }} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <ul className="nb-hero-modes relative mt-6 grid gap-4 md:grid-cols-3">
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
                  data-tilt=""
                  className={`nb-card nb-card-action nb-card-glass group flex h-full w-full flex-col p-5 text-left ${marked === i ? 'nb-scan-row' : ''}`}
                >
                  <span className="flex w-full items-center gap-3.5">
                    <span className="nb-icon nb-icon-large nb-icon-solid">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="flex-1 text-[1.5rem] font-bold tracking-[-0.025em]">{mode.title}</span>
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
      </section>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <Card title="Phrases" icon={MessageSquareText} className="flex flex-col">
          <p className="nb-muted mb-4 text-[0.8125rem] leading-relaxed">Adds the phrase to your message and opens Write. Nothing is spoken yet.</p>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {phrases.map((p) => (
              <li key={p.id}>
                <button type="button" className="nb-phrase" onClick={() => onCompose(p.text)}>
                  {p.text}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-auto flex flex-wrap gap-2 pt-4">
            <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -ml-3" onClick={() => onNavigate('phrases')}>
              <LibraryBig className="h-4 w-4" aria-hidden="true" />
              All phrases and messages
            </button>
          </p>
        </Card>
        <Card
          title="Your setup"
          icon={UserRoundCog}
          aside={
            <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -mr-3" onClick={() => onOpen(placeOf('advanced:accessibility')!)}>
              Change
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          }
        >
          <dl className="nb-settings text-sm" data-testid="setup">
            {setup.map(([name, value]) => (
              <div key={name} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
                <dt className="nb-muted">{name}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <section aria-label="System status">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          {system.map(({ icon: Icon, label, value, text, ready, view, action }) => {
            const caution = simulated && view === 'device';
            return (
              <li key={label}>
                <button type="button" onClick={() => onNavigate(view)} className="nb-card nb-card-action group flex h-full w-full flex-col p-4 text-left">
                  <span className="flex w-full items-center gap-3">
                    <span className={`nb-icon ${ready ? 'nb-tone-ok' : caution ? 'nb-tone-warn' : 'nb-tone-idle'}`}>
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="nb-muted block text-xs font-medium">{label}</span>
                      <span key={value} className="nb-fade block text-[1.0625rem] leading-tight font-bold tracking-[-0.01em]" style={{ color: ready ? 'var(--nb-ok)' : caution ? 'var(--nb-warn)' : undefined }}>
                        {value}
                      </span>
                    </span>
                  </span>
                  <span className="nb-muted mt-3 flex-1 text-[0.8125rem] leading-relaxed">{text}</span>
                  <span className="mt-3 flex items-center gap-1 text-[0.8125rem] font-semibold">
                    {action}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <Card
          className="flex flex-col"
          title="Eye signal"
          icon={Activity}
          aside={
            <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -mr-3" onClick={() => onNavigate('monitor')}>
              Open monitor
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          }
        >
          <EogWaveformCanvas
            theme={theme}
            height={360}
            fill
            amplitude="auto"
            showThresholds
            label={`Eye signal of the last 5 seconds. Source: ${s.source.label}.`}
            testId="dashboard-waveform"
          />
        </Card>

        <div className="grid grid-cols-1 content-start gap-5 sm:gap-6">
          <Card title="Device" icon={Cpu}>
            <div className="flex items-start gap-3">
              <span className="pt-1">
                <StatusLight tone={connection.tone} />
              </span>
              <div className="min-w-0">
                <p className="font-bold">{connection.title}</p>
                <p className="nb-muted mt-0.5 text-sm leading-relaxed">{connection.text}</p>
              </div>
            </div>
            {streaming && (
              <dl className="mt-4 grid grid-cols-2 gap-2">
                <Stat label="Battery" value={device.batteryPercent === null ? 'not reported' : `${device.batteryPercent} %`} />
                <Stat label="Samples per second" value={!device.receiving ? 'none' : s.measuredRateHz === null ? 'measuring' : s.measuredRateHz.toFixed(0)} />
              </dl>
            )}
            {!streaming && (
              <p className="nb-muted mt-3 text-[0.8125rem]">
                {lastConnection ? `Last connected: ${lastConnection.name}, ${new Date(lastConnection.at).toLocaleDateString([], { dateStyle: 'medium' })}.` : 'No device was connected in this browser so far.'}
              </p>
            )}
            <button type="button" className="nb-btn mt-4 w-full" onClick={() => onNavigate('device')}>
              <Cable className="h-4 w-4" aria-hidden="true" />
              {streaming ? 'Manage connection' : 'Set up a device'}
            </button>
          </Card>

          <Card
            title="Recognition"
            icon={SquareActivity}
            aside={
              <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -mr-3" onClick={() => onNavigate('recognition')}>
                Open
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            }
          >
            <div className="flex items-center gap-4" data-testid="dashboard-movement">
              <span key={newest?.id} className="nb-pop shrink-0" style={{ color: newest?.used ? 'var(--nb-ok)' : 'var(--nb-muted)' }}>
                <EyeIndicator gesture={newest ? asCommand(newest.gesture) : null} className="h-14 w-14" />
              </span>
              <div className="min-w-0">
                <p className="text-[1.0625rem] leading-tight font-bold tracking-[-0.01em]">{newest ? GESTURE_TEXT[newest.gesture] : 'No movement yet'}</p>
                <p className="nb-muted mt-1 line-clamp-2 text-[0.8125rem] leading-relaxed">{newest ? `${newest.used ? 'Used' : 'Not used'}. ${newest.reason}` : 'The newest one is shown here, with the reason why it was used or not.'}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2">
              <Stat label="Confidence" value={newest && newest.confidence > 0 ? percent(newest.confidence) : '–'} />
              <Stat label="Used" value={s.commandCount} />
              <Stat label="Not used" value={s.heldCount} />
            </dl>
          </Card>

        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-2">
        <Card
          title="Recordings"
          icon={AudioWaveform}
          aside={
            s.recording ? (
              <span className="nb-pill" style={{ color: 'var(--nb-bad)' }}>
                <span className="nb-live-dot" aria-hidden="true" />
                Recording now, {formatDurationMs(s.recording.elapsedMs)}
              </span>
            ) : (
              recordings.length > 0 && (
                <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -mr-3" onClick={() => onNavigate('recordings')}>
                  All {recordings.length}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )
            )
          }
        >
          {recordings.length === 0 && recordingsLoading ? (
            <ReadingRecordings />
          ) : recordings.length === 0 ? (
            <EmptyState icon={AudioWaveform} title="No recordings">
              “Record signal” at the top of the page keeps the signal for replay and download.
            </EmptyState>
          ) : (
            <ul className="nb-settings">
              {recordings.slice(0, 3).map((e) => {
                const { frames } = e.recording;
                return (
                  <li key={e.recording.id} className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    <RecordingThumb recording={e.recording} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{e.recording.name}</span>
                      <span className="nb-muted block text-[0.8125rem]">
                        {formatDurationMs(frames[frames.length - 1].timeMs - frames[0].timeMs)}, {ORIGIN_TEXT[e.recording.origin]}
                      </span>
                    </span>
                    {(e.interrupted || notExported(e)) && (
                      <span className="nb-pill shrink-0 max-sm:hidden" style={{ color: 'var(--nb-warn)' }}>
                        {e.interrupted ? 'Interrupted' : 'Not downloaded'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Recent activity"
          icon={History}
          aside={
            sessions.length > 0 && (
              <button type="button" className="nb-btn nb-btn-quiet nb-btn-small -mr-3" onClick={() => onNavigate('history')}>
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
            <ul className="nb-settings">
              {sessions.slice(0, 5).map((r) => {
                const Icon = TYPE_ICON[r.type];
                return (
                  <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                    <span className="nb-icon nb-tone-idle">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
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
        </Card>
      </div>
    </div>
  );
}
