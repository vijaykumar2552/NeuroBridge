import { ReactNode, useState, useId } from 'react';
import { FlaskConical, Gauge, ListChecks, Pause, Play, RotateCcw, Snowflake, Trash2 } from 'lucide-react';
import { useConfigurationLocked, useEngine, useEngineSnapshot } from '../engine/react';
import { CONDITION_PRESETS, DEFAULT_SIMULATION_CONFIG, EogEventType, SignalCondition, SimulationConfig } from '../utils/eogSimulator';
import { AppSettings, SETTING_CHOICES } from '../utils/storage';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { EyeGlyph } from './EyeGlyph';
import { ReplayProgress } from './ReplayProgress';
import { GESTURE_TEXT, asCommand } from './SignalBar';
import { MainsFilterLocked, Card, EmptyState, Notice, PageHeader, QualityBadge, RangeField, Segmented, Stat } from './ui';

const EVENTS: Array<[EogEventType, string]> = [
  ['look_left', 'Look left'],
  ['look_right', 'Look right'],
  ['look_up', 'Look up'],
  ['look_down', 'Look down'],
  ['natural_blink', 'Natural blink'],
  ['blink', 'Deliberate blink'],
  ['double_blink', 'Double blink'],
  ['repeated_gesture', 'Left then right'],
  ['motion_artifact', 'Head movement'],
  ['artifact_burst', 'Muscle noise'],
];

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
      <input disabled={disabled} aria-describedby={describedBy} type="checkbox" style={{ accentColor: 'var(--nb-accent)' }} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export function SignalMonitorView({
  theme,
  simConfig,
  onUpdateSimConfig,
  settings,
  onUpdateSettings,
}: {
  theme: string;
  simConfig: SimulationConfig;
  onUpdateSimConfig: (patch: Partial<SimulationConfig>) => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { chartSeconds: seconds } = settings;
  const [amplitude, setAmplitude] = useState<number | 'auto'>('auto');
  const [split, setSplit] = useState(true);
  const [frozen, setFrozen] = useState(false);
  const [show, setShow] = useState({ h: true, v: true });

  const locked = useConfigurationLocked();
  const why = useId();
  const lock = { disabled: locked, describedBy: locked ? why : undefined };

  const { kind, unit: unitCode } = s.source;
  const simulated = kind === 'SIMULATED';
  const canPause = simulated || kind === 'RECORDED';
  const unit = unitCode === 'uV' ? 'µV' : 'counts';
  const q = s.quality;
  const num = (v: number) => (q.tier === 'none' ? '–' : `${v.toFixed(1)} ${unit}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signal Monitor"
        description={`${s.source.label}, ${s.source.sampleRateHz} samples per second.${simulated ? ' These are generated values, not measurements of a person.' : kind === 'RECORDED' ? ' A recording never controls the app.' : ''}`}
        actions={
          <>
            {canPause && (
              <button type="button" className="nb-btn" onClick={() => engine.setRunning(!s.running)}>
                {s.running ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                {s.running ? 'Pause source' : 'Run source'}
              </button>
            )}
            <button type="button" className="nb-btn" aria-pressed={frozen} onClick={() => setFrozen((v) => !v)}>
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

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            label="Channels"
            value={split ? 'split' : 'overlay'}
            onChange={(v) => setSplit(v === 'split')}
            options={[
              ['split', 'Separate'],
              ['overlay', 'Together'],
            ]}
          />
          <label className="flex items-center gap-2 text-sm">
            Time
            <select className="nb-field !w-auto" value={seconds} onChange={(e) => onUpdateSettings({ chartSeconds: Number(e.target.value) })}>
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
          <div className="flex flex-wrap gap-x-5 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
            <Check checked={show.h} onChange={(h) => setShow({ ...show, h })}>Horizontal</Check>
            <Check checked={show.v} onChange={(v) => setShow({ ...show, v })}>Vertical</Check>
            <Check checked={settings.chartRaw} onChange={(chartRaw) => onUpdateSettings({ chartRaw })}>Unfiltered input</Check>
            <Check checked={settings.chartEvents} onChange={(chartEvents) => onUpdateSettings({ chartEvents })}>Events</Check>
            <Check checked={settings.chartLimits} onChange={(chartLimits) => onUpdateSettings({ chartLimits })}>Detection limits</Check>
            <Check checked={settings.chartBaseline} onChange={(chartBaseline) => onUpdateSettings({ chartBaseline })}>Resting level</Check>
          </div>
        </div>
        <EogWaveformCanvas
          theme={theme}
          frozen={frozen}
          timeWindowSec={seconds}
          amplitude={amplitude}
          splitChannels={split}
          showHorizontal={show.h}
          showVertical={show.v}
          showRaw={settings.chartRaw}
          showMarkers={settings.chartEvents}
          showThresholds={settings.chartLimits}
          showBaseline={settings.chartBaseline}
          height={split ? 420 : 340}
          label={`Eye signal of the last ${seconds} seconds. Source: ${s.source.label}.`}
          testId="monitor-waveform"
        />
        {s.replay && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className="nb-btn nb-btn-small" onClick={() => engine.restartReplay()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Play from start
            </button>
            <ReplayProgress replay={s.replay} />
          </div>
        )}
        {settings.chartLimits && <p className="nb-muted mt-2 text-xs">Detection limits are measured from the resting level, which moves with the signal.</p>}
        {simulated && (
          <div className="mt-4">
            <p className="mb-2 text-sm font-semibold">Add a simulated movement or disturbance</p>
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
          <Card title="Measured quality" icon={Gauge} aside={<QualityBadge tier={q.tier} silent={s.silent} />}>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat label="Noise" value={num(q.noise)} />
              <Stat label="Unrest at rest" value={num(q.unrest)} />
              <Stat label="Resting level drift" value={num(q.drift)} />
              <Stat label={`Mains hum at input`} value={num(q.mainsIn)} />
              <Stat label="Mains hum after filter" value={num(q.mainsOut)} />
              <Stat label="Missing samples" value={q.tier === 'none' ? '–' : `${(q.lossRatio * 100).toFixed(1)} %`} />
            </dl>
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
                          <span style={{ color: e.allowed ? 'var(--nb-accent-ink)' : 'var(--nb-muted)' }}>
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
          <Card title="Filter">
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
      </div>
    </div>
  );
}
