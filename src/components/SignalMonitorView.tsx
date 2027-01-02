import { ReactNode, useState, useId } from 'react';
import { AudioWaveform, ChevronLeft, ChevronRight, Crosshair, FlaskConical, Gauge, ListChecks, ListFilter, Maximize, Pause, Play, RotateCcw, Sigma, Snowflake, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { useConfigurationLocked, useEngine, useEngineSnapshot } from '../engine/react';
import { CONDITION_PRESETS, DEFAULT_SIMULATION_CONFIG, EogEventType, SignalCondition, SimulationConfig, formatDurationMs } from '../utils/eogSimulator';
import { AppSettings, SETTING_CHOICES } from '../utils/storage';
import { ChannelStats } from './ChannelStats';
import { ChannelScope } from './ChannelScope';
import { EogWaveformCanvas, FROZEN_MS, keepPart } from './EogWaveformCanvas';
import { use3d } from './effects';
import { Reveal } from './Motion';
import { SignalRibbons } from './SignalRibbons';
import { EyeGlyph } from './EyeGlyph';
import { ReplayProgress } from './ReplayProgress';
import { GESTURE_TEXT, asCommand } from './SignalBar';
import type { ViewId } from '../types';
import { Card, EmptyState, Fact, MainsFilterLocked, Notice, PageHeader, QualityBadge, RangeField, Segmented, Trace } from './ui';
import { ChannelMeters } from './ChannelMeters';
import { QualityGauges } from './QualityGauges';
import { smallestLimit } from '../utils/qualityGauge';
import { EVENT_NAMES } from '../utils/recordingLook';

const EVENTS = Object.entries(EVENT_NAMES) as Array<[EogEventType, string]>;

const PRESETS: ReadonlyArray<readonly [SignalCondition, string]> = [
  ['stable', 'Stable'],
  ['drift', 'Drifting'],
  ['artifact', 'Noisy'],
];

const presetOf = (config: SimulationConfig): SignalCondition | null =>
  PRESETS.map(([id]) => id).find((id) =>
    Object.entries(CONDITION_PRESETS[id]).every(([k, v]) => config[k as keyof SimulationConfig] === v)
  ) ?? null;

function Check({ checked, onChange, disabled, describedBy, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; describedBy?: string; children: ReactNode }) {
  return (
    <label className={`nb-check text-sm ${disabled ? '!cursor-default' : ''}`}>
      <input disabled={disabled} aria-describedby={describedBy} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}


export function SignalMonitorView({
  theme,
  onNavigate,
  simConfig,
  onUpdateSimConfig,
  settings,
  onUpdateSettings,
}: {
  theme: string;
  onNavigate: (view: ViewId) => void;
  simConfig: SimulationConfig;
  onUpdateSimConfig: (patch: Partial<SimulationConfig>) => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { chartSeconds: seconds } = settings;
  const [amplitude, setAmplitude] = useState<number | 'auto'>('auto');
  const [mode, setMode] = useState<'split' | 'overlay' | '3d'>('split');
  const split = mode === 'split';
  const [can3d, setCan3d] = useState(true);
  const offer3d = use3d() && can3d;
  const in3d = mode === '3d' && offer3d;
  /** The part of the frozen picture on show. Null: as chosen under Time. */
  const [chosenPart, setPart] = useState<{ seconds: number; back: number } | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [show, setShow] = useState({ h: true, v: true });

  const part = keepPart(chosenPart ?? { seconds, back: 0 });
  const change = (next: (p: { seconds: number; back: number }) => { seconds: number; back: number }) => setPart((p) => keepPart(next(keepPart(p ?? { seconds, back: 0 }))));
  const zoom = (by: number) => change((p) => ({ seconds: p.seconds / by, back: p.back + (p.seconds - p.seconds / by) / 2 }));
  const move = (by: number) => change((p) => ({ seconds: p.seconds, back: p.back + (p.seconds * by) / 2 }));

  const locked = useConfigurationLocked();
  const why = useId();
  const lock = { disabled: locked, describedBy: locked ? why : undefined };

  const { kind, unit: unitCode } = s.source;
  const simulated = kind === 'SIMULATED';
  const canPause = simulated || kind === 'RECORDED';
  const unit = { uV: 'µV', counts: 'counts', unknown: '' }[unitCode];
  const q = s.quality;
  const live = kind === 'LIVE';
  const state = kind === 'DISCONNECTED' ? 'No signal' : s.silent ? 'No data' : !s.running ? 'Paused' : frozen ? 'Picture frozen' : 'Running';
  const flowing = state === 'Running' || state === 'Picture frozen';
  const num = (v: number) => (q.tier === 'none' ? '–' : `${v.toFixed(1)} ${unit}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signal Monitor"
        description={`${s.source.label}, ${s.source.sampleRateHz} samples per second.${simulated ? ' These are generated values, not measurements of a person.' : kind === 'RECORDED' ? ' A recording never controls the app.' : ''}`}
        actions={
          <>
            <button type="button" className="nb-btn" onClick={() => onNavigate('visualizer')}>
              <AudioWaveform className="h-4 w-4" aria-hidden="true" />
              All inputs
            </button>
            {canPause && (
              <button type="button" className="nb-btn" onClick={() => engine.setRunning(!s.running)}>
                {s.running ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                {s.running ? 'Pause source' : 'Run source'}
              </button>
            )}
            <button type="button" className="nb-btn" aria-pressed={frozen} onClick={() => {
              setPart(null);
              setFrozen((v) => !v);
            }}>
              <Snowflake className="h-4 w-4" aria-hidden="true" />
              {frozen ? 'Show live picture' : 'Freeze picture'}
            </button>
            {simulated && (
              <button
                type="button"
                className="nb-btn"
                onClick={() => {
                  // First the new start: it ends a running recording, which must keep its filter to the end.
                  engine.useSimulator();
                  onUpdateSimConfig(DEFAULT_SIMULATION_CONFIG);
                }}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reset simulator
              </button>
            )}
          </>
        }
      />

      <Card className="space-y-4">
        <dl className="nb-readout">
          <Fact label="Signal" tone={flowing ? 'var(--nb-ok)' : 'var(--nb-warn)'}>
            {flowing && <span className="nb-live-dot" aria-hidden="true" />}
            {state}
          </Fact>
          <Fact label="Source" tone={simulated ? 'var(--nb-warn)' : undefined}>
            {simulated ? 'SIMULATED' : live ? 'Device' : kind === 'RECORDED' ? 'Recording' : 'None'}
          </Fact>
          <Fact label={live ? 'Sample rate, nominal' : 'Sample rate'}>{kind === 'DISCONNECTED' ? '–' : `${s.source.sampleRateHz} Hz`}</Fact>
          {live && <Fact label="Sample rate, measured">{s.measuredRateHz === null ? 'measuring' : `${s.measuredRateHz.toFixed(0)} Hz`}</Fact>}
          <Fact label="Unit">{kind === 'DISCONNECTED' ? '–' : unit || 'not known'}</Fact>
          <Fact label="Mains filter">{simConfig.notchFilterEnabled ? `${simConfig.powerlineHz} Hz` : 'Off'}</Fact>
          <Fact label="Recording" tone={s.recording ? 'var(--nb-bad)' : undefined}>
            {s.recording && <span className="nb-live-dot" aria-hidden="true" />}
            {s.recording ? formatDurationMs(s.recording.elapsedMs) : 'Off'}
          </Fact>
        </dl>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Channels"
            value={mode === '3d' && !in3d ? 'split' : mode}
            onChange={setMode}
            options={[
              ['split', 'Separate'],
              ['overlay', 'Together'],
              ...(offer3d ? ([['3d', '3D']] as const) : []),
            ]}
          />
          <label className="flex items-center gap-2 text-sm">
            Time
            <select className="nb-field !w-auto" value={seconds} onChange={(e) => {
              setPart(null);
              onUpdateSettings({ chartSeconds: Number(e.target.value) });
            }}>
              {SETTING_CHOICES.chartSeconds.map((v) => (
                <option key={v} value={v}>
                  {v} s
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            Range
            <select
              className="nb-field !w-auto"
              value={amplitude}
              onChange={(e) => setAmplitude(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}
            >
              <option value="auto">Automatic</option>
              {[150, 300, 500, 1000, 2000].map((v) => (
                <option key={v} value={v}>
                  ±{v} {unit}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div role="group" aria-label="Shown in the chart" className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2">
            <Trace color="var(--nb-channel-h)" checked={show.h} onChange={(h) => setShow({ ...show, h })}>Horizontal</Trace>
            <Trace color="var(--nb-channel-v)" dashed={!split} checked={show.v} onChange={(v) => setShow({ ...show, v })}>Vertical</Trace>
            <Trace color="var(--nb-line-strong)" checked={settings.chartRaw} onChange={(chartRaw) => onUpdateSettings({ chartRaw })}>Unfiltered input</Trace>
            <Trace checked={settings.chartEvents} onChange={(chartEvents) => onUpdateSettings({ chartEvents })}>Events</Trace>
            <Trace color="var(--nb-warn)" dashed checked={settings.chartLimits} onChange={(chartLimits) => onUpdateSettings({ chartLimits })}>Detection limits</Trace>
            <Trace color="var(--nb-ink)" dashed checked={settings.chartBaseline} onChange={(chartBaseline) => onUpdateSettings({ chartBaseline })}>Resting level</Trace>
        </div>
        <Reveal id={frozen && !in3d ? 'zoom' : null}>
          <div role="group" aria-label="Look closer at the frozen picture" className="nb-well flex flex-wrap items-center gap-1.5 p-2">
            {([
              ['Zoom in', ZoomIn, () => zoom(2), part.seconds <= 0.5],
              ['Zoom out', ZoomOut, () => zoom(0.5), part.seconds * 1000 >= FROZEN_MS],
              ['Earlier', ChevronLeft, () => move(1), part.back + part.seconds >= FROZEN_MS / 1000],
              ['Later', ChevronRight, () => move(-1), part.back <= 0],
              ['Show all', Maximize, () => setPart({ seconds: FROZEN_MS / 1000, back: 0 }), part.seconds * 1000 >= FROZEN_MS],
            ] as const).map(([name, Icon, act, off]) => (
              <button key={name} type="button" className="nb-btn nb-btn-small" disabled={off} onClick={act}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {name}
              </button>
            ))}
            <span role="status" data-testid="zoom-part" className="nb-muted px-2 text-xs tabular-nums">
              {part.seconds.toFixed(1)} s shown, up to {part.back.toFixed(1)} s before freezing. Drag the picture to move it.
            </span>
          </div>
        </Reveal>
        {in3d ? (
          <SignalRibbons seconds={seconds} frozen={frozen} showH={show.h} showV={show.v} showLimits={settings.chartLimits} height={460} onFail={() => setCan3d(false)} />
        ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_14.5rem]">
        <EogWaveformCanvas
          theme={theme}
          frozen={frozen}
          part={part}
          onPart={setPart}
          timeWindowSec={seconds}
          amplitude={amplitude}
          splitChannels={split}
          showHorizontal={show.h}
          showVertical={show.v}
          showRaw={settings.chartRaw}
          showMarkers={settings.chartEvents}
          showThresholds={settings.chartLimits}
          showBaseline={settings.chartBaseline}
          height={split ? 460 : 360}
          label={`Eye signal of the last ${seconds} seconds. Source: ${s.source.label}.`}
          testId="monitor-waveform"
        />
        <ChannelMeters frozen={frozen} className="grid-cols-2 max-xl:order-first xl:grid-cols-1" />
        </div>
        )}
        {s.replay && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="nb-btn nb-btn-small" onClick={() => engine.restartReplay()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Play from start
            </button>
            <ReplayProgress replay={s.replay} />
          </div>
        )}
        {settings.chartLimits && <p className="nb-muted text-xs">Detection limits are measured from the resting level, which moves with the signal.</p>}
        {simulated && (
          <div className="nb-well p-4">
            <p className="mb-3 text-sm font-semibold">Add a simulated movement or disturbance</p>
            <div className="flex flex-wrap gap-2">
              {EVENTS.map(([type, label]) => (
                <button key={type} type="button" className="nb-btn nb-btn-small" disabled={!s.running} onClick={() => engine.inject(type)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Channel values" icon={Sigma}>
            <ChannelStats seconds={seconds} frozen={frozen} />
          </Card>

          <Card title="Signal map" icon={Crosshair}>
            <ChannelScope theme={theme} label={`Horizontal against vertical signal of the last moment. Source: ${s.source.label}.`} />
            <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">
              Horizontal signal to the sides, vertical upwards; dashed lines are detection limits. It shows signal values, not where a person looks.
            </p>
          </Card>

          <Card title="Measured quality" icon={Gauge} aside={<QualityBadge tier={q.tier} silent={s.silent} bench={s.source.benchOnly} />}>
            <QualityGauges quality={q} thresholds={s.calibration.thresholds} unit={unit} />
            <p className="nb-muted mt-4 border-t pt-3 text-[0.8125rem] leading-relaxed" style={{ borderColor: 'var(--nb-line)' }}>
              Limits are parts of the smallest movement that has to be recognised, {smallestLimit(s.calibration.thresholds).toFixed(0)} {unit}. Mains hum at the input: <span className="font-mono tabular-nums">{num(q.mainsIn)}</span>, it has no limit of its own.
            </p>
            <div className="mt-4">
              {q.issues.length > 0 ? (
                <Notice tone={q.tier === 'poor' ? 'bad' : 'warn'}>
                  <ul className="space-y-1">
                    {q.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </Notice>
              ) : (
                <p className="nb-muted text-sm">
                  {q.tier === 'none' ? 'Waiting for enough signal.' : 'No problems found. All values are measured from the signal itself.'}
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
        {simulated ? (
          <Card title="Simulator" icon={FlaskConical}>
            <div className="space-y-5">
              <Segmented
                label="Signal condition"
                value={presetOf(simConfig) ?? ('custom' as SignalCondition)}
                options={PRESETS}
                onChange={(id) => onUpdateSimConfig(CONDITION_PRESETS[id])}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Random seed
                  <input
                    type="number"
                    min={0}
                    max={999999999}
                    className="nb-field mt-1 font-mono"
                    value={simConfig.seed}
                    onChange={(e) => {
                      const v = e.target.valueAsNumber;
                      if (Number.isFinite(v)) onUpdateSimConfig({ seed: Math.max(0, Math.min(999999999, Math.round(v))) });
                    }}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Speed
                  <select className="nb-field mt-1" value={simConfig.speed} onChange={(e) => onUpdateSimConfig({ speed: Number(e.target.value) })}>
                    {[0.25, 0.5, 1, 2, 4].map((v) => (
                      <option key={v} value={v}>
                        {v}×{v === 1 ? ' (real time)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <RangeField label="Size of eye movements" value={simConfig.amplitudeScale} display={`${Math.round(simConfig.amplitudeScale * 100)} %`} min={0.5} max={1.8} step={0.1} onChange={(amplitudeScale) => onUpdateSimConfig({ amplitudeScale })} />
              <RangeField label="Drift" value={simConfig.driftAmplitudeUv} display={`${simConfig.driftAmplitudeUv} µV`} min={0} max={110} step={1} onChange={(driftAmplitudeUv) => onUpdateSimConfig({ driftAmplitudeUv })} />
              <RangeField label="Drift frequency" value={simConfig.driftFrequencyHz} display={`${simConfig.driftFrequencyHz.toFixed(2)} Hz`} min={0.05} max={0.8} step={0.01} onChange={(driftFrequencyHz) => onUpdateSimConfig({ driftFrequencyHz })} />
              <RangeField label="Noise" value={simConfig.noiseUv} display={`${simConfig.noiseUv} µV`} min={0} max={50} step={1} onChange={(noiseUv) => onUpdateSimConfig({ noiseUv })} />
              <RangeField label="Head movement" value={simConfig.motionArtifactLevel} display={`${Math.round(simConfig.motionArtifactLevel * 100)} %`} min={0} max={1} step={0.05} onChange={(motionArtifactLevel) => onUpdateSimConfig({ motionArtifactLevel })} />
              <RangeField label="Mains hum" value={simConfig.powerlineAmplitudeUv} display={`${simConfig.powerlineAmplitudeUv} µV`} min={0} max={40} step={1} onChange={(powerlineAmplitudeUv) => onUpdateSimConfig({ powerlineAmplitudeUv })} />
              {locked && <MainsFilterLocked id={why} />}
              <div className="flex flex-wrap items-center gap-3 text-sm">
                Mains frequency
                <Segmented
                  {...lock}
                  label="Mains frequency"
                  value={String(simConfig.powerlineHz) as '50' | '60'}
                  options={[
                    ['50', '50 Hz'],
                    ['60', '60 Hz'],
                  ]}
                  onChange={(hz) => onUpdateSimConfig({ powerlineHz: hz === '50' ? 50 : 60 })}
                />
              </div>
              <div>
                <Check {...lock} checked={simConfig.notchFilterEnabled} onChange={(notchFilterEnabled) => onUpdateSimConfig({ notchFilterEnabled })}>
                  Remove mains hum ({simConfig.powerlineHz} Hz filter)
                </Check>
                <Check checked={simConfig.autoNaturalBlinks} onChange={(autoNaturalBlinks) => onUpdateSimConfig({ autoNaturalBlinks })}>
                  Add natural blinks at random times
                </Check>
              </div>
            </div>
          </Card>
        ) : (
          <Card title="Filter" icon={ListFilter}>
            {locked && <MainsFilterLocked id={why} />}
            <Segmented
              {...lock}
              label="Mains frequency"
              value={String(simConfig.powerlineHz) as '50' | '60'}
              options={[
                ['50', '50 Hz mains'],
                ['60', '60 Hz mains'],
              ]}
              onChange={(hz) => onUpdateSimConfig({ powerlineHz: hz === '50' ? 50 : 60 })}
            />
            <Check {...lock} checked={simConfig.notchFilterEnabled} onChange={(notchFilterEnabled) => onUpdateSimConfig({ notchFilterEnabled })}>
              Remove mains hum
            </Check>
            <p className="nb-muted mt-2 text-sm">Changing the filter makes an existing calibration invalid, because it was measured with other settings.</p>
          </Card>
        )}

          <Card
            title="Recognised events"
            icon={ListChecks}
            aside={
              s.log.length > 0 && (
                <button type="button" className="nb-btn nb-btn-quiet" onClick={() => engine.clearLog()}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Clear
                </button>
              )
            }
          >
            {s.log.length > 0 && (
              <p className="nb-muted mb-3 text-sm tabular-nums">
                {s.commandCount} used, {s.heldCount} not used
              </p>
            )}
            {s.log.length === 0 ? (
              <EmptyState icon={ListChecks} title="No events yet">
                Every movement found in the signal is listed here, with the reason when it was not used.
              </EmptyState>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-y-auto pr-2" tabIndex={0} aria-label="Event list">
                {s.log.map((e) => (
                  <li key={e.id} className="nb-rise border-b pb-2 text-sm" style={{ borderColor: 'var(--nb-line)' }}>
                    <span className="flex flex-wrap justify-between gap-x-3">
                      <span className="flex items-center gap-2 font-semibold">
                        {asCommand(e.gesture) && (
                          <span style={{ color: e.allowed ? 'var(--nb-ok)' : 'var(--nb-muted)' }}>
                            <EyeGlyph gesture={asCommand(e.gesture)!} />
                          </span>
                        )}
                        {GESTURE_TEXT[e.gesture]}
                        <span className="nb-muted font-normal"> · {e.allowed ? 'used' : 'not used'}</span>
                      </span>
                      <span className="nb-muted font-mono text-xs tabular-nums">
                        {e.confidence.toFixed(2)} · {new Date(e.wallTime).toLocaleTimeString()}
                      </span>
                    </span>
                    {!e.allowed && <span className="nb-muted block">{e.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
