import { FormEvent, useMemo, useRef, useState } from 'react';
import { Activity, BookmarkPlus, ChartSpline, Columns2, Download, Gauge, ImageDown, ListChecks, ScanEye, Sigma, Waves } from 'lucide-react';
import { calibrationState } from '../engine/calibrationState';
import { SHAPES_KEPT, SeenMovement, scoreSoFar } from '../engine/insight';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { GestureCommand, SourceDescriptor } from '../engine/types';
import type { ViewId } from '../types';
import { formatDurationMs } from '../utils/eogSimulator';
import { movementTable } from '../utils/movementTable';
import { CalibrationWords } from './control/CalibrationCard';
import { MovementDetail, MovementList } from './control/MovementDetail';
import { MovementTimeline } from './control/MovementTimeline';
import { RecognitionPanel } from './control/RecognitionPanel';
import { savePicture } from './control/savePicture';
import { ShapePlot } from './control/ShapePlot';
import { SignalNumbers } from './control/SignalNumbers';
import { TrendChart } from './control/TrendChart';
import { ofHundred } from './control/words';
import { QualityGauges } from './QualityGauges';
import { ReplayProgress } from './ReplayProgress';
import { GESTURE_TEXT } from './SignalBar';
import { toast } from './Toaster';
import { Card, EmptyState, Fact, PageHeader, QualityBadge, Segmented, downloadText } from './ui';
import { clockText, unitText } from './visualizer/canvasKit';
import { FullScreenButton, PictureFacts, ScaleControls, SnapshotButton, Transport, useFullScreen, useInputCount, useSampled } from './visualizer/Controls';
import { HistoryStrip } from './visualizer/HistoryStrip';
import { SourceWord } from './visualizer/SourceWord';
import { useSignalView } from './visualizer/useSignalView';
import { WaveScope } from './visualizer/WaveScope';

/** The inputs that carry the two eye signals, from the source itself. */
const eyeInputs = ({ channels }: SourceDescriptor) => [
  { input: channels?.horizontal ?? 0, name: 'Horizontal', color: '--nb-channel-h', reversed: channels?.invertHorizontal ?? false },
  { input: channels?.vertical ?? 1, name: 'Vertical', color: '--nb-channel-v', reversed: channels?.invertVertical ?? false },
];
const GESTURES: GestureCommand[] = ['left', 'right', 'blink', 'double_blink'];

/**
 * Signal, recognition and quality on one time axis. It reads what the engine keeps for it and changes nothing about
 * how movements are recognised or used.
 */
export function ControlCentreView({ theme, onNavigate }: { theme: string; onNavigate: (view: ViewId) => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [view, state] = useSignalView();
  const count = useInputCount();
  const { source, insight, notes } = view.look();
  const [show, setShow] = useState({ 0: true, 1: true });
  const [layout, setLayout] = useState<'stacked' | 'together'>('stacked');
  /** A movement chosen by hand. Otherwise the newest one. */
  const [chosen, setChosen] = useState<number | null>(null);
  const [kindOn, setKindOn] = useState<GestureCommand>('left');
  const [span, setSpan] = useState<'60' | '300' | '600'>('60');
  const [words, setWords] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const screen = useFullScreen(box);

  const channels = eyeInputs(source);
  const visible = channels.filter((c, i) => show[i as 0 | 1] && c.input < count);
  const inputs = visible.map((c) => c.input);
  const colorOf = (input: number) => channels.find((c) => c.input === input)?.color ?? '--nb-in-1';
  const { movements } = insight;
  const newest = movements[movements.length - 1] ?? null;
  const selected = movements.find((m) => m.id === chosen) ?? newest;
  const unit = { uV: 'µV', counts: 'counts', unknown: '' }[source.unit];
  const { kind } = s.source;
  const live = kind === 'LIVE';
  const none = kind === 'DISCONNECTED';
  const totals = useSampled(() => ({ samples: engine.insight.samples, missing: engine.insight.missing, pauses: engine.insight.pauses }), 250, s.source);
  const score = kind === 'SIMULATED' ? scoreSoFar(engine.insight) : null;
  const calibration = calibrationState({ calibration: s.calibration, problems: s.calibrationProblems, source: s.source, quality: s.quality, movements: engine.insight.movements, measuring: s.capturing });

  const open = (m: SeenMovement) => {
    setChosen(m.id);
    detail.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  const showAt = (timeMs: number) => {
    view.showUntil(timeMs + (state.seconds * 1000) / 2);
    box.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const mark = (e: FormEvent) => {
    e.preventDefault();
    const note = engine.note(words || `Mark ${engine.notes.length + 1}`);
    if (!note) return toast('There is no signal to mark.');
    setWords('');
    toast(s.recording ? `Marked “${note.label}” in the signal and in the recording.` : `Marked “${note.label}”. It is not in a recording, because none is running.`);
  };
  const picture = async () => {
    const all = box.current?.querySelectorAll<HTMLCanvasElement>('canvas[data-testid^="scope-"], canvas[data-testid="movement-timeline"]');
    const ok = all && (await savePicture(all, `neurobridge-signal-${Math.round(view.look().endMs)}ms.png`, `NeuroBridge · ${kind === 'SIMULATED' ? 'simulated values, not measured' : source.label} · research picture, not for diagnosis`));
    toast(ok ? 'The download of the picture was started.' : 'The picture could not be saved.');
  };

  const aligned = useMemo(() => movements.filter((m) => m.gesture === kindOn && m.shape && m.shape.t.length > 1).slice(-12), [kindOn, movements]);
  const peaks = aligned.map((m) => Math.abs(kindOn === 'left' || kindOn === 'right' ? m.metrics.peakH : m.metrics.peakV));
  const seconds = insight.qualitySeconds();
  const measured = seconds.good + seconds.fair + seconds.poor;

  return (
    <div className="space-y-6">
      <PageHeader
        title="EOG Control Centre"
        description="The eye signal, what was recognised in it, and how good the signal was, on one time axis."
        actions={
          <>
            <button type="button" className="nb-btn" onClick={() => onNavigate('fft')}>
              <Waves className="h-4 w-4" aria-hidden="true" />
              Frequencies
            </button>
            <button type="button" className="nb-btn" onClick={() => onNavigate('analytics')}>
              <ChartSpline className="h-4 w-4" aria-hidden="true" />
              Session Analytics
            </button>
          </>
        }
      />

      <section aria-label="State of the signal" className="nb-card p-4">
        <dl className="nb-readout" data-testid="control-state">
          <Fact label="Source" tone={kind === 'SIMULATED' || none ? 'var(--nb-warn)' : undefined}>{kind === 'SIMULATED' ? 'SIMULATED' : live ? 'Device' : kind === 'RECORDED' ? 'Recording' : 'None'}</Fact>
          <Fact label="Connection" tone={live && !s.silent ? 'var(--nb-ok)' : undefined}>{live ? (s.silent ? 'Open, no data' : 'Open, data arrives') : none ? 'None' : 'Not a device'}</Fact>
          <Fact label={live ? 'Rate, nominal' : 'Rate'}>{none ? '–' : `${s.source.sampleRateHz} Hz`}</Fact>
          {live && <Fact label="Rate, measured">{s.measuredRateHz === null ? 'measuring' : `${s.measuredRateHz.toFixed(0)} Hz`}</Fact>}
          <Fact label="Samples"><span data-testid="control-samples">{none ? '–' : totals.samples.toLocaleString('en-US')}</span></Fact>
          <Fact label="Missing" tone={totals.missing + totals.pauses > 0 ? 'var(--nb-warn)' : undefined}>{none ? '–' : `${totals.missing.toLocaleString('en-US')}${totals.pauses ? ` and ${totals.pauses} ${totals.pauses === 1 ? 'pause' : 'pauses'}` : ''}`}</Fact>
          <Fact label="Recording" tone={s.recording ? 'var(--nb-bad)' : undefined}>
            {s.recording && <span className="nb-live-dot" aria-hidden="true" />}
            {s.recording ? formatDurationMs(s.recording.elapsedMs) : 'Off'}
          </Fact>
        </dl>
        <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed" data-testid="electrode-words">
          {live
            ? 'An open connection says only that samples arrive. Whether electrodes touch the skin is not measured by this board.'
            : kind === 'SIMULATED'
              ? 'These values are generated. No person and no electrode is involved.'
              : kind === 'RECORDED'
                ? 'A recording is playing. It never controls the app.'
                : 'Connect a device, play a recording or choose the simulator under Device.'}
        </p>
      </section>

      <div className="grid items-stretch gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div ref={box} className={`scroll-mt-28 min-w-0 ${screen.on ? 'nb-full' : ''}`}>
          <Card
            title="Eye signal"
            icon={Activity}
            className={`nb-lit ${screen.on ? 'nb-full-card' : 'h-full'}`}
            aside={
              <span className="flex flex-wrap items-center gap-2">
                <SourceWord />
                <QualityBadge tier={s.quality.tier} silent={s.silent} bench={s.source.benchOnly} />
                <FullScreenButton screen={screen} name="Eye signal" />
              </span>
            }
          >
            <div className={screen.on ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-4'}>
              <Transport>
                <SnapshotButton />
                <button type="button" className="nb-btn nb-btn-small" onClick={picture}>
                  <ImageDown className="h-4 w-4" aria-hidden="true" />
                  Save picture
                </button>
              </Transport>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div role="group" aria-label="Channels on show" className="flex flex-wrap gap-2">
                  {channels.map((c, i) => (
                    <label key={c.name} className="nb-toggle nb-input-switch" style={{ '--own': `var(${c.color})` } as React.CSSProperties}>
                      <input type="checkbox" checked={show[i as 0 | 1]} onChange={(e) => setShow({ ...show, [i]: e.target.checked })} />
                      {c.name}
                      {c.reversed && <span className="nb-muted font-normal">reversed for recognition</span>}
                    </label>
                  ))}
                </div>
                <Segmented label="Arrangement" value={layout} onChange={setLayout} disabled={state.shown === 'combined'} options={[['stacked', 'Separate'], ['together', 'Together']]} />
              </div>
              {count === 0 || visible.length === 0 ? (
                <EmptyState icon={Activity} title={count === 0 ? 'No samples yet' : 'No channel is selected'}>
                  {count === 0 ? 'The signal appears here as soon as the source sends something that can be read.' : 'Choose at least one channel above. The source goes on meanwhile.'}
                </EmptyState>
              ) : (
                <>
                  {(state.shown === 'both' ? (['raw', 'filtered'] as const) : ([state.shown] as const)).map((which) => (
                    <div key={which === 'filtered' || state.shown !== 'both' ? 'main' : which} className={screen.on ? 'flex min-h-0 flex-1 flex-col' : ''}>
                      {state.shown === 'both' && <p className="nb-muted mb-1 text-xs font-semibold">{which === 'raw' ? 'As received' : 'Filtered'}</p>}
                      <WaveScope
                        kind={which}
                        inputs={inputs}
                        theme={theme}
                        fill={screen.on}
                        together={layout === 'together'}
                        movements
                        colorOf={colorOf}
                        height={state.shown === 'both' ? 290 : 400}
                        testId={`scope-${which}`}
                        label={`${which === 'raw' ? 'Received' : which === 'filtered' ? 'Filtered' : 'Received and filtered'} eye signal, ${visible.map((c) => c.name.toLowerCase()).join(' and ')}. ${kind === 'SIMULATED' ? 'Simulated values, not measured.' : `Source: ${source.label}.`}`}
                      />
                    </div>
                  ))}
                  <MovementTimeline theme={theme} selected={selected?.id ?? null} onSelect={open} />
                  <HistoryStrip inputs={inputs} theme={theme} />
                </>
              )}
              {s.replay && <ReplayProgress replay={s.replay} />}
              <div className="border-t pt-4" style={{ borderColor: 'var(--nb-line)' }}>
                <ScaleControls />
              </div>
              <form onSubmit={mark} className="flex flex-wrap items-center gap-2">
                <label className="min-w-0 flex-1 basis-48">
                  <span className="sr-only">Words for the mark (optional)</span>
                  <input className="nb-field" value={words} maxLength={60} placeholder="What happened? (optional)" onChange={(e) => setWords(e.target.value)} />
                </label>
                <button type="submit" className="nb-btn" disabled={none}>
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                  Mark this moment
                </button>
              </form>
              {notes.length > 0 && (
                <ul aria-label="Marked moments" className="flex flex-wrap gap-2">
                  {notes.slice(-8).map((n) => (
                    <li key={n.id}>
                      <button type="button" className="nb-btn nb-btn-small" onClick={() => showAt(n.timeMs)}>
                        <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: 'var(--nb-violet)' }} />
                        {n.label} <span className="nb-muted font-mono text-xs">{clockText(n.timeMs, 1)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!screen.on && <PictureFacts />}
            </div>
          </Card>
        </div>

        <div className="grid content-start gap-6 md:max-xl:grid-cols-2">
          <Card title="Recognition" icon={ScanEye}>
            <RecognitionPanel
              last={s.silent ? null : engine.insight.movements[engine.insight.movements.length - 1] ?? null}
              onOpen={() => {
                setChosen(null);
                detail.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
              }}
            />
          </Card>
          <Card title="Calibration" icon={Gauge}>
            <CalibrationWords state={calibration} />
            <button type="button" className="nb-btn nb-btn-small mt-4 w-full" onClick={() => onNavigate('calibration')}>
              {calibration.id === 'complete' ? 'Open calibration' : 'Calibrate'}
            </button>
          </Card>
          <Card title="Quality now" className="md:max-xl:col-span-2" icon={Gauge} aside={<QualityBadge tier={s.quality.tier} silent={s.silent} bench={s.source.benchOnly} />}>
            <QualityGauges quality={s.quality} thresholds={s.calibration.thresholds} unit={unit} narrow />
            <p className="nb-muted mt-4 text-[0.8125rem] leading-relaxed">
              {s.quality.issues.length > 0 ? s.quality.issues.join(' ') : 'No problems measured.'} The contact of electrodes is not measured, so none is shown.
            </p>
          </Card>
        </div>
      </div>

      <div ref={detail} className="grid scroll-mt-28 items-start gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <Card
          title="Movements"
          icon={ListChecks}
          aside={
            movements.length > 0 && (
              <button type="button" className="nb-btn nb-btn-small" aria-label="Download the movements as a table" onClick={() => downloadText('neurobridge-movements.csv', movementTable(movements, unit))}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Table
              </button>
            )
          }
        >
          {chosen !== null && newest && selected !== newest && (
            <button type="button" className="nb-btn nb-btn-small mb-3 w-full" onClick={() => setChosen(null)}>
              Follow the newest
            </button>
          )}
          <MovementList movements={movements} selected={selected?.id ?? null} onSelect={(m) => setChosen(m.id)} />
        </Card>
        <MovementDetail movement={selected} unit={unit} theme={theme} onShow={(m) => showAt((m.startMs + m.endMs) / 2)} />
      </div>

      <Card
        title="Over time"
        icon={ChartSpline}
        aside={<Segmented label="Time on show" value={span} onChange={setSpan} options={[['60', '1 min'], ['300', '5 min'], ['600', '10 min']]} />}
      >
        {insight.trend.length < 3 ? (
          <EmptyState icon={ChartSpline} title="Not enough time yet">One point appears for every second of the signal.</EmptyState>
        ) : (
          <>
            <TrendChart insight={insight} unit={unit} theme={theme} spanS={Number(span)} marks={notes} testId="trend" label={`Quality, size and noise of the signal and confidence of the movements, second by second, over the last ${Number(span) / 60} minutes.`} />
            <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed" data-testid="quality-share">
              Since the source began: good {ofHundred(seconds.good, measured)}, fair {ofHundred(seconds.fair, measured)}, poor {ofHundred(seconds.poor, measured)} of {measured.toLocaleString('en-US')} measured seconds. Each second counts with its worst value.
            </p>
          </>
        )}
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-[25rem_minmax(0,1fr)]">
        <Card title="Measurements" icon={Sigma}>
          {visible.length > 0 ? <SignalNumbers channels={visible} kind={state.shown === 'raw' ? 'raw' : 'filtered'} /> : <p className="nb-muted text-sm">No channel is selected.</p>}
        </Card>
        <Card
          title="Movements laid over each other"
          icon={Columns2}
          aside={<Segmented label="Movement" value={kindOn} onChange={setKindOn} options={GESTURES.map((g) => [g, GESTURE_TEXT[g]] as const)} />}
        >
          {aligned.length === 0 ? (
            <EmptyState icon={Columns2} title={`No “${GESTURE_TEXT[kindOn]}” yet`}>
              Movements of one kind are laid on the moment at which they began, so that you can see how alike they are.
            </EmptyState>
          ) : (
            <>
              <ShapePlot movements={aligned.map((m) => ({ ...m, shape: m.shape! }))} unit={unit} theme={theme} height={340} testId="aligned" label={`${aligned.length} movements of the kind ${GESTURE_TEXT[kindOn]}, laid on their beginning.`} />
              <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed" data-testid="aligned-words">
                {aligned.length} {aligned.length === 1 ? 'movement' : 'movements'}, the newest drawn strongest. Largest value from {Math.min(...peaks).toFixed(0)} to {Math.max(...peaks).toFixed(0)} {unit}. Nothing is averaged. The newest {SHAPES_KEPT} movements keep their signal.
              </p>
            </>
          )}
        </Card>
      </div>

      {score && score.intended > 0 && (
        <p className="nb-muted text-[0.8125rem] leading-relaxed" data-testid="simulator-score">
          Simulator only: {score.intended} movements were asked for, {score.correct} were used as meant, {score.missed} were not, and {score.falseAnswers} commands had no asked-for movement behind them. This describes the generator, not a person.
        </p>
      )}
      <p className="nb-muted text-[0.8125rem] leading-relaxed">
        Values are in {none ? 'the unit of the source' : unitText(source.unit)}. Everything on this screen is for looking: it changes neither the recognition nor a recording. People differ in which eye movements they can make, so limits come from each person’s own calibration.
      </p>
    </div>
  );
}
