import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleCheck, Columns2, FlaskConical, FolderCheck, ListChecks, Play, Radio, RotateCcw, Save, SlidersHorizontal, Square, Trash2, TriangleAlert } from 'lucide-react';
import { canControl } from '../engine/commandGate';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { STAGE_EVENT, STAGE_ORDER } from '../engine/scenarios';
import { LogSession } from '../types';
import { CalibrationProfile, DEFAULT_CALIBRATION_PROFILE, DEFAULT_SIMULATION_CONFIG } from '../utils/eogSimulator';
import {
  CalibrationStageCapture,
  CalibrationStageId,
  GestureRecognitionResult,
  SavedCalibrationProfile,
  analyzeStageCapture,
  buildSavedCalibrationProfile,
  compareCalibrationProfiles,
  estimateExperimentalThresholds,
  generateGestureTestWindow,
  measurementProblems,
  recognizeGestureFromWindow,
} from '../utils/gestureCalibration';
import { calibrationState } from '../engine/calibrationState';
import { CalibrationWords } from './control/CalibrationCard';
import { TIER, TIER_COLOR } from './control/words';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { DrawnCheck } from './Motion';
import { GESTURE_TEXT, SimulatePad, asCommand } from './SignalBar';
import { EyeGlyph } from './EyeGlyph';
import { Card, EmptyState, Fact, Notice, PageHeader, Segmented, Stat } from './ui';

type Captures = Partial<Record<CalibrationStageId, CalibrationStageCapture>>;

const STAGES: Record<CalibrationStageId, { title: string; instruction: string; at: 'left' | 'center' | 'right' }> = {
  baseline: { title: 'Rest', instruction: 'Look at the dot and relax. Try not to blink.', at: 'center' },
  noise: { title: 'Stay still', instruction: 'Keep looking at the dot. This measures the noise.', at: 'center' },
  look_left: { title: 'Look left', instruction: 'Look at the dot on the left once, then back to the middle.', at: 'left' },
  look_right: { title: 'Look right', instruction: 'Look at the dot on the right once, then back to the middle.', at: 'right' },
  blink: { title: 'Blink', instruction: 'Blink once, firmly.', at: 'center' },
  repeated: { title: 'Double blink', instruction: 'Blink twice, one after the other.', at: 'center' },
};

const SCENARIOS = [
  ['left', 'Look left'],
  ['right', 'Look right'],
  ['blink', 'Blink'],
  ['double_blink', 'Double blink'],
  ['no_event', 'Rest'],
  ['weak_marginal', 'Weak movement'],
  ['motion_artifact', 'Head movement'],
  ['high_noise', 'Muscle noise'],
] as const;

const CAPTURE_MS = 2000;
const PREPARE_MS = 1500;
const TIER_TEXT = { Adequate: 'Clear', Marginal: 'Usable, but close to the noise', Noisy: 'Too noisy' } as const;

/** Why these measurements must not be used. Known only once every step is measured. */
const problemsOf = (captures: Captures, source: SavedCalibrationProfile['source']) =>
  STAGE_ORDER.every((id) => captures[id]) ? measurementProblems({ source, captures, qualityReport: estimateExperimentalThresholds(captures).qualityReport }) : [];

interface CalibrationViewProps {
  theme: string;
  profile: CalibrationProfile;
  savedProfiles: SavedCalibrationProfile[];
  onActivate: (profile: CalibrationProfile) => void;
  onSaveProfile: (saved: SavedCalibrationProfile) => void;
  onDeleteProfile: (id: string) => void;
  onLogSession: LogSession;
}

export function CalibrationView({ theme, profile, savedProfiles, onActivate, onSaveProfile, onDeleteProfile, onLogSession }: CalibrationViewProps) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [tab, setTab] = useState<'capture' | 'profiles' | 'test'>('capture');
  const [captures, setCaptures] = useState<Captures>({});
  const [step, setStep] = useState<{ stage: CalibrationStageId; phase: 'prepare' | 'capture' } | null>(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const runId = useRef(0);

  const { kind, unit: unitCode, sampleRateHz, channels, benchOnly } = s.source;
  const unit = { uV: 'µV', counts: 'counts', unknown: '' }[unitCode];
  const usable = canControl(s.source) && (kind !== 'SIMULATED' || s.running);
  const measuredWith = kind === 'LIVE' ? 'NPG_LITE' : 'SIMULATED';
  const conditionsKey = JSON.stringify([engine.filters, sampleRateHz, unitCode, channels]);

  const cancel = () => {
    runId.current += 1;
    engine.cancelCapture();
    setStep(null);
  };

  // Measurements from one source, filter or choice of channels must not be mixed with another.
  useEffect(() => {
    setCaptures({});
    return () => {
      runId.current += 1;
      engine.cancelCapture();
      setStep(null);
    };
  }, [engine, conditionsKey, kind]);

  const run = async (stages: CalibrationStageId[], start: Captures) => {
    const id = ++runId.current;
    const live = kind === 'LIVE';
    let done = start;
    setMessage(null);
    for (const stage of stages) {
      setStep({ stage, phase: 'prepare' });
      await new Promise((r) => window.setTimeout(r, live ? PREPARE_MS : 500));
      if (runId.current !== id) return;
      setStep({ stage, phase: 'capture' });
      const samples = await engine.captureStage(CAPTURE_MS, STAGE_EVENT[stage]);
      if (runId.current !== id) return;
      if (!samples) {
        setStep(null);
        return setMessage('The measurement was interrupted because the signal stopped. Please repeat it.');
      }
      const capture = analyzeStageCapture(
        stage,
        samples,
        measuredWith,
        new Date().toISOString(),
        done.baseline?.meanVerticalUv ?? 0,
        done.baseline?.meanHorizontalUv ?? 0
      );
      done = { ...done, [stage]: capture };
      setCaptures(done);
    }
    setStep(null);
    setMessage(
      problemsOf(done, measuredWith).length > 0
        ? 'Measurement finished, but it cannot be used. The result says why.'
        : 'Measurement finished. Check the result and save it.'
    );
  };

  const complete = STAGE_ORDER.every((id) => captures[id]);
  const estimate = useMemo(() => estimateExperimentalThresholds(captures), [captures]);
  const problems = useMemo(() => problemsOf(captures, measuredWith), [captures, measuredWith]);
  const rejected = problems.length > 0;
  const ResultIcon = rejected ? TriangleAlert : CircleCheck;

  const save = () => {
    const createdAtIso = new Date().toISOString();
    const saved = buildSavedCalibrationProfile({
      id: `cal-${Date.now()}`,
      name: name.trim() || `${kind === 'LIVE' ? 'Device' : 'Simulator'} ${new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`,
      captures,
      source: measuredWith,
      createdAtIso,
      conditions: { sampleRateHz, unit: unitCode, filters: engine.filters, ...(channels ? { channels } : {}) },
    });
    onSaveProfile(saved);
    onLogSession({
      type: 'calibration',
      title: `Calibration: ${saved.name}`,
      summary: `Left ${saved.thresholds.horizontalLeftThresholdUv}, right ${saved.thresholds.horizontalRightThresholdUv}, blink ${saved.thresholds.blinkThresholdUv} ${unit}. ${TIER_TEXT[saved.qualityReport.overallTier]}.`,
    });
    setName('');
    setMessage(`“${saved.name}” is saved and in use.`);
  };

  const state = calibrationState({ calibration: s.calibration, problems: s.calibrationProblems, source: s.source, quality: s.quality, movements: engine.insight.movements, measuring: step !== null });
  // The last finished second says whether a channel delivers anything at all.
  const second = s.silent || kind === 'DISCONNECTED' ? undefined : engine.insight.trend[engine.insight.trend.length - 2];
  const channelWord = (flat: boolean | undefined) => (flat === undefined ? 'No data' : flat ? 'Flat' : 'Changing');
  const measuredNow = s.quality.tier !== 'none';
  const shown = step?.stage ?? STAGE_ORDER.find((id) => !captures[id]) ?? 'repeated';
  const stage = STAGES[shown];
  const measured = STAGE_ORDER.filter((id) => captures[id]).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calibration"
        description="Measures how large your eye movements appear in the signal, so they can be told apart from noise. It takes about 20 seconds."
        actions={
          <button
            type="button"
            className="nb-btn"
            disabled={!profile.isCalibrated}
            onClick={() => {
              onActivate(DEFAULT_CALIBRATION_PROFILE);
              setMessage('Standard values are in use. They only suit the simulator.');
            }}
          >
            Use standard values
          </button>
        }
      />

      <section aria-label="State of the calibration" className="nb-card grid items-center gap-x-8 gap-y-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <CalibrationWords state={state} />
        <dl className="nb-readout xl:grid-cols-5!" data-testid="before-calibration">
          <Fact label="Signal now"><span style={{ color: measuredNow ? `var(${TIER_COLOR[s.quality.tier]})` : undefined }}>{TIER[s.quality.tier]}</span></Fact>
          <Fact label="Noise now">{measuredNow ? `${s.quality.noise.toFixed(1)} ${unit}` : 'Not measured'}</Fact>
          <Fact label="Level drift">{measuredNow ? `${s.quality.drift.toFixed(1)} ${unit}` : 'Not measured'}</Fact>
          <Fact label="Horizontal" tone={second?.flatH ? 'var(--nb-warn)' : undefined}>{channelWord(second?.flatH)}</Fact>
          <Fact label="Vertical" tone={second?.flatV ? 'var(--nb-warn)' : undefined}>{channelWord(second?.flatV)}</Fact>
        </dl>
      </section>

      <div className="nb-card flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
        <span>
          <span className="nb-muted">In use: </span>
          <span className="font-semibold">{s.calibration.name}</span>
        </span>
        <dl className="flex flex-wrap gap-2 font-mono text-xs tabular-nums sm:ml-auto">
          {(
            [
              ['left', s.calibration.thresholds.horizontalLeftThresholdUv],
              ['right', s.calibration.thresholds.horizontalRightThresholdUv],
              ['blink', s.calibration.thresholds.blinkThresholdUv],
            ] as const
          ).map(([name, value]) => (
            <div key={name} className="nb-well flex gap-2 px-3 py-1.5">
              <dt className="nb-muted">{name}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {s.calibrationProblems.length > 0 && !benchOnly && <Notice tone="warn">{s.calibrationProblems.join(' ')} Please calibrate again.</Notice>}

      <Segmented
        label="Calibration section"
        value={tab}
        onChange={setTab}
        options={[
          ['capture', 'Measure'],
          ['profiles', `Profiles (${savedProfiles.length})`],
          ['test', 'Test recognition'],
        ]}
      />
      {message && (
        <Notice live="polite" tone="info">
          {message}
        </Notice>
      )}

      {tab === 'capture' && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Card>
            {!usable && (
              <div className="mb-4">
                <Notice tone="warn">
                  {benchOnly
                    ? 'The device is connected by USB. Calibration needs electrodes on a person, so it is switched off by USB.'
                    : kind === 'SIMULATED'
                      ? 'The simulator is paused. Start it in the Signal Monitor.'
                      : 'Calibration needs the simulator or a connected device. Choose one under Device.'}
                </Notice>
              </div>
            )}
            <div className="mb-4">
              <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
                <p className="font-semibold">{step ? `Step ${STAGE_ORDER.indexOf(shown) + 1} of ${STAGE_ORDER.length}` : complete ? 'All steps measured' : measured > 0 ? 'Not finished yet' : 'Ready to start'}</p>
                <p className="nb-muted tabular-nums">
                  {measured} of {STAGE_ORDER.length} measured
                </p>
              </div>
              <div aria-hidden="true" className="grid grid-cols-6 gap-1.5">
                {STAGE_ORDER.map((id) => (
                  <span key={id} className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
                    <span
                      className="block h-full w-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
                      style={{ background: 'var(--nb-ok)', transform: `scaleX(${captures[id] ? 1 : 0})` }}
                    />
                  </span>
                ))}
              </div>
            </div>
            <div
              className="nb-arena relative h-64 overflow-hidden rounded-2xl border transition-colors duration-200 sm:h-80"
              style={{ borderColor: step?.phase === 'capture' ? 'var(--nb-accent)' : 'var(--nb-line)' }}
            >
              <div className="absolute inset-x-4 top-6 text-center" aria-live="assertive">
                {complete && !step ? (
                  <p className="text-2xl font-bold tracking-[-0.015em]">{rejected ? 'Please measure again' : 'Measurement finished'}</p>
                ) : (
                  <div key={shown} className="nb-fade">
                    <p className="text-2xl font-bold tracking-[-0.015em]">{stage.title}</p>
                    <p className="nb-muted mt-1 text-[0.9375rem]">{stage.instruction}</p>
                  </div>
                )}
              </div>
              {complete && !step && !rejected ? (
                <span className="absolute top-[58%] left-1/2 -translate-1/2" style={{ color: 'var(--nb-ok)' }}>
                  <DrawnCheck />
                </span>
              ) : complete && !step ? (
                <ResultIcon className="nb-rise absolute top-[58%] left-1/2 h-16 w-16 -translate-1/2" strokeWidth={1.5} style={{ color: 'var(--nb-bad)' }} aria-hidden="true" />
              ) : (
                // The dot moves during "Get ready" only. While measuring it stands still.
                <span
                  aria-hidden="true"
                  className="absolute top-[62%] flex h-14 w-14 items-center justify-center rounded-full border-2 transition-[left,border-color] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
                  style={{
                    left: `calc(${stage.at === 'left' ? '9%' : stage.at === 'right' ? '91%' : '50%'} - 1.75rem)`,
                    borderColor: step?.phase === 'capture' ? 'var(--nb-accent)' : 'var(--nb-line-strong)',
                    boxShadow: step?.phase === 'capture' ? '0 0 0 10px color-mix(in srgb, var(--nb-accent) 16%, transparent), 0 0 48px -4px var(--nb-accent)' : undefined,
                  }}
                >
                  <span
                    className="h-5 w-5 rounded-full transition-transform duration-200"
                    style={{ background: 'var(--nb-accent)', transform: step?.phase === 'capture' ? 'scale(1.35)' : 'scale(0.6)' }}
                  />
                </span>
              )}
              <p className="absolute inset-x-0 bottom-4 text-center text-[0.9375rem] font-bold" role="status" style={{ color: step?.phase === 'capture' ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}>
                {step ? (step.phase === 'prepare' ? 'Get ready…' : 'Measuring now') : ''}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {step ? (
                <button type="button" className="nb-btn nb-btn-danger" onClick={cancel}>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  Stop
                </button>
              ) : (
                <button type="button" className="nb-btn nb-btn-primary" disabled={!usable} onClick={() => run(STAGE_ORDER, {})}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {complete ? 'Measure everything again' : 'Start all six steps'}
                </button>
              )}
              {!step && Object.keys(captures).length > 0 && (
                <button type="button" className="nb-btn" onClick={() => setCaptures({})}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Discard
                </button>
              )}
            </div>
            <p className="nb-muted mt-2 text-sm">
              {kind === 'LIVE' ? 'Your movements do not control the app while measuring.' : 'The simulator performs every movement by itself.'}
            </p>

            <div className="mt-5">
              <EogWaveformCanvas theme={theme} height={170} timeWindowSec={4} amplitude="auto" label="Eye signal during calibration" testId="calibration-waveform" />
            </div>
          </Card>

          <div className="space-y-6">
            <Card title="Steps" icon={ListChecks}>
              <ol className="space-y-1">
                {STAGE_ORDER.map((id, i) => {
                  const c = captures[id];
                  const active = step?.stage === id;
                  return (
                    <li key={id} className="flex min-h-12 items-center gap-3 rounded-lg px-2 text-sm transition-colors duration-200" style={active ? { background: 'var(--nb-accent-soft)' } : undefined}>
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs transition-colors duration-200"
                        style={
                          c
                            ? { background: 'var(--nb-ok-soft)', borderColor: 'var(--nb-ok)', color: 'var(--nb-ok)' }
                            : { borderColor: active ? 'var(--nb-accent)' : 'var(--nb-line-strong)', color: active ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }
                        }
                      >
                        {c ? <Check className="nb-fade h-3.5 w-3.5" strokeWidth={3} aria-label="Done" /> : i + 1}
                      </span>
                      <span className="flex-1 font-medium">
                        {STAGES[id].title}
                        {c && (
                          <span className="nb-muted block font-mono text-xs font-normal tabular-nums">
                            {id === 'baseline'
                              ? `level ${c.meanHorizontalUv.toFixed(1)} and ${c.meanVerticalUv.toFixed(1)}, noise ${Math.max(c.stdDevHorizontalUv, c.stdDevVerticalUv).toFixed(1)} ${unit}`
                              : id === 'noise'
                              ? `noise ${Math.max(c.stdDevHorizontalUv, c.stdDevVerticalUv).toFixed(1)} ${unit}`
                              : id === 'look_left' || id === 'look_right'
                                ? `peak ${c.peakHorizontalUv} ${unit}`
                                : `peak ${c.peakVerticalUv} ${unit}${c.peakGapMs ? `, gap ${c.peakGapMs} ms` : ''}`}
                          </span>
                        )}
                      </span>
                      <button type="button" className="nb-btn nb-btn-quiet !px-2 text-xs" disabled={!usable || step !== null || (id !== 'baseline' && !captures.baseline)} onClick={() => run([id], captures)}>
                        {c ? 'Repeat' : 'Measure'}
                        <span className="sr-only"> {STAGES[id].title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </Card>

            {complete && !step && (
              <Card title="Result" icon={ResultIcon} className="nb-rise">
                <p className="text-sm font-semibold">{rejected ? 'Cannot be used' : TIER_TEXT[estimate.qualityReport.overallTier]}</p>
                {rejected && (
                  <div className="mt-3">
                    <Notice tone="bad">
                      <ul className="space-y-1">
                        {problems.map((p) => (
                          <li key={p.text}>
                            <strong>{p.text}</strong> {p.advice}
                          </li>
                        ))}
                      </ul>
                    </Notice>
                  </div>
                )}
                <dl className="my-4 grid grid-cols-3 gap-3">
                  <Stat label="Left" value={estimate.thresholds.horizontalLeftThresholdUv} note={`${estimate.qualityReport.separationLeft}× noise`} />
                  <Stat label="Right" value={estimate.thresholds.horizontalRightThresholdUv} note={`${estimate.qualityReport.separationRight}× noise`} />
                  <Stat label="Blink" value={estimate.thresholds.blinkThresholdUv} note={`${estimate.qualityReport.separationBlink}× noise`} />
                </dl>
                {estimate.qualityReport.warnings.length > 0 && (
                  <Notice tone="warn">
                    <ul className="space-y-1">
                      {estimate.qualityReport.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </Notice>
                )}
                <label className="mt-4 block text-sm font-medium">
                  Name (optional)
                  <input className="nb-field mt-1" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
                </label>
                <button type="button" className="nb-btn nb-btn-primary mt-3 w-full" disabled={rejected} onClick={save}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save and use
                </button>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === 'profiles' && (
        <Profiles profile={profile} saved={savedProfiles} onActivate={onActivate} onDelete={onDeleteProfile} onMessage={setMessage} />
      )}
      {tab === 'test' && <RecognitionTest />}
    </div>
  );
}

function Profiles({
  profile,
  saved,
  onActivate,
  onDelete,
  onMessage,
}: {
  profile: CalibrationProfile;
  saved: SavedCalibrationProfile[];
  onActivate: (p: CalibrationProfile) => void;
  onDelete: (id: string) => void;
  onMessage: (text: string) => void;
}) {
  const [aId, setA] = useState(saved[0]?.id ?? '');
  const [bId, setB] = useState(saved[1]?.id ?? '');
  const a = saved.find((p) => p.id === aId) ?? saved[0];
  const b = saved.find((p) => p.id === bId) ?? saved.find((p) => p !== a);
  const unitOf = (p: SavedCalibrationProfile) => (p.conditions?.unit === 'counts' ? 'counts' : 'µV');

  if (saved.length === 0)
    return (
      <Card>
        <EmptyState icon={SlidersHorizontal} title="No profiles yet">
          Measure once and save the result. Each profile remembers the source and filter it was made with.
        </EmptyState>
      </Card>
    );
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Card title="Saved profiles" icon={FolderCheck}>
        <ul className="divide-y">
          {saved.map((p) => {
            const active = profile.isCalibrated && profile.savedAt === p.profile.savedAt;
            const problem = measurementProblems(p)[0]?.text;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0" style={{ borderColor: 'var(--nb-line)' }}>
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-semibold">
                    {p.name}
                    {active && <span style={{ color: 'var(--nb-ok)' }}> (in use)</span>}
                  </p>
                  <p className="nb-muted text-xs leading-relaxed">
                    {p.source === 'NPG_LITE' ? 'Device' : 'Simulator'} · {problem ? `Cannot be used. ${problem}` : TIER_TEXT[p.qualityReport.overallTier]} · {new Date(p.createdAt).toLocaleString()}
                    <span className="block font-mono">
                      left {p.thresholds.horizontalLeftThresholdUv} · right {p.thresholds.horizontalRightThresholdUv} · blink {p.thresholds.blinkThresholdUv} {unitOf(p)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  className="nb-btn"
                  disabled={active || problem !== undefined}
                  onClick={() => {
                    onActivate(p.profile);
                    onMessage(`“${p.name}” is in use.`);
                  }}
                >
                  Use
                </button>
                <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete ${p.name}`} onClick={() => onDelete(p.id)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card title="Compare" icon={Columns2}>
        {!a || !b || a === b ? (
          <p className="nb-muted text-sm">Choose two different profiles to compare them.</p>
        ) : unitOf(a) !== unitOf(b) ? (
          <p className="nb-muted text-sm">These profiles use different units, so their values cannot be compared.</p>
        ) : null}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {([['First', a, setA], ['Second', b, setB]] as const).map(([label, value, set]) => (
            <label key={label} className="block text-sm font-medium">
              {label}
              <select className="nb-field mt-1" value={value?.id ?? ''} onChange={(e) => set(e.target.value)}>
                {saved.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {a && b && a !== b && unitOf(a) === unitOf(b) && (
          <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Comparison table">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="nb-muted text-xs">
                  <th className="py-2 pr-3">Value</th>
                  <th className="py-2 pr-3 text-right">First</th>
                  <th className="py-2 pr-3 text-right">Second</th>
                  <th className="py-2 text-right">Difference</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {compareCalibrationProfiles(a, b).map((r) => {
                  const unit = r.unit === 'μV' ? unitOf(a) : r.unit;
                  return (
                    <tr key={r.metric} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                      <th scope="row" className="py-2 pr-3 font-medium">
                        {r.metric} ({unit})
                      </th>
                      <td className="py-2 pr-3 text-right font-mono">{r.valueA}</td>
                      <td className="py-2 pr-3 text-right font-mono">{r.valueB}</td>
                      <td className="py-2 text-right font-mono">{r.delta > 0 ? `+${r.delta}` : r.delta}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Two ways to check recognition: the running signal, and fixed synthetic examples. */
function RecognitionTest() {
  const s = useEngineSnapshot();
  const [result, setResult] = useState<{ label: string; r: GestureRecognitionResult } | null>(null);
  const liveCalibration = s.calibration.origin === 'LIVE';
  const last = s.log.slice(0, 8);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Card title="With the running signal" icon={Radio}>
        <p className="nb-muted mb-3 text-sm leading-relaxed">Make an eye movement. A double blink may leave this screen, because it leads back to the dashboard.</p>
        <SimulatePad />
        <ul className="mt-4 space-y-2" aria-live="polite">
          {last.length === 0 && <li className="nb-muted text-sm">Nothing recognised yet.</li>}
          {last.map((e) => (
            <li key={e.id} className="nb-rise text-sm">
              {asCommand(e.gesture) && <EyeGlyph gesture={asCommand(e.gesture)!} className="mr-2 inline h-5 w-5 align-[-5px]" />}
              <span className="font-semibold">{GESTURE_TEXT[e.gesture]}</span>
              <span className="nb-muted">
                {' '}
                · confidence {e.confidence.toFixed(2)} · {e.note}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="With fixed synthetic examples" icon={FlaskConical}>
        {liveCalibration ? (
          <p className="nb-muted text-sm">These examples are synthetic and do not fit a device calibration. Switch to a simulator profile to use them.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {SCENARIOS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="nb-btn"
                  onClick={() =>
                    setResult({
                      label,
                      r: recognizeGestureFromWindow(generateGestureTestWindow(id, DEFAULT_SIMULATION_CONFIG), s.calibration.thresholds, {
                        requireConfirmation: false,
                        cooldownActive: false,
                        source: 'SIMULATED',
                      }),
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {result && (
              <div className="mt-4 space-y-3" aria-live="polite">
                <p className="text-sm">
                  <span className="nb-muted">{result.label} was recognised as </span>
                  <span className="text-lg font-bold">{GESTURE_TEXT[result.r.gesture]}</span>
                </p>
                <p className="nb-muted text-sm">{result.r.reason}</p>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Confidence" value={result.r.confidence.toFixed(2)} />
                  <Stat label="Above limit (45 %)" value={result.r.confidenceBreakdown.thresholdMargin.toFixed(2)} />
                  <Stat label="Above noise (30 %)" value={result.r.confidenceBreakdown.noiseSeparation.toFixed(2)} />
                  <Stat label="One channel only (25 %)" value={result.r.confidenceBreakdown.channelPurity.toFixed(2)} />
                </dl>
                <p className="nb-muted text-xs">Confidence is a score built from these three parts. It is not a probability.</p>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
