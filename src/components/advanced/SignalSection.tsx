import { useId } from 'react';
import { AudioWaveform, ChartSpline, Filter, FlaskConical, History, Radio, Waves } from 'lucide-react';
import { DeviceController } from '../../device/useNpgLite';
import { useConfigurationLocked, useEngine, useEngineSnapshot } from '../../engine/react';
import { ViewId } from '../../types';
import { SimulationConfig } from '../../utils/eogSimulator';
import { SETTING_CHOICES } from '../../utils/storage';
import { EogWaveformCanvas } from '../EogWaveformCanvas';
import { Card, MainsFilterLocked, Notice, Segmented, SourceBadge } from '../ui';
import { unitText } from '../visualizer/canvasKit';
import { ChoiceControl, Facts, Setting, SettingList, SettingsProps, SwitchControl, ValueText, resetOf } from './parts';
import { AdvancedSection } from './sections';

export function SignalSection(
  p: SettingsProps & {
    theme: string;
    device: DeviceController;
    simConfig: SimulationConfig;
    onUpdateSimConfig: (patch: Partial<SimulationConfig>) => void;
    recordings: number;
    onSection: (s: AdvancedSection) => void;
    onNavigate: (view: ViewId) => void;
  }
) {
  const { settings: v, update, device } = p;
  const engine = useEngine();
  const s = useEngineSnapshot();
  const { kind } = s.source;
  const live = kind === 'LIVE';
  const { filters } = engine;
  const locked = useConfigurationLocked();
  const why = useId();
  const lock = { disabled: locked, describedBy: locked ? why : undefined };

  const SOURCES = [
    {
      id: 'SIMULATED',
      icon: FlaskConical,
      title: 'Simulator',
      text: 'Generated signal for trying things out.',
      action: device.phase === 'streaming' ? 'Disconnect and use' : 'Use simulator',
      run: () => void (device.phase === 'streaming' ? device.disconnect() : engine.useSimulator()),
      disabled: device.phase !== 'idle' && device.phase !== 'streaming',
    },
    {
      id: 'RECORDED',
      icon: History,
      title: 'Recording',
      text: p.recordings > 0 ? `${p.recordings} ready to replay. Never controls the app.` : 'None yet. Record or open one first.',
      action: 'Choose recording',
      run: () => p.onSection('data'),
      disabled: false,
    },
    {
      id: 'LIVE',
      icon: Radio,
      title: 'Device',
      text: device.phase === 'streaming' ? `${device.name} is connected.` : 'NPG Lite, not connected.',
      action: 'Open connection',
      run: () => p.onSection('connection'),
      disabled: false,
    },
  ] as const;

  return (
    <>
      <Card title="Source" icon={AudioWaveform} aside={<SourceBadge kind={kind} />}>
        <ul className="grid gap-3 md:grid-cols-3">
          {SOURCES.map(({ id, icon: Icon, title, text, action, run, disabled }) => {
            const active = kind === id;
            return (
              <li key={id} className="flex flex-col gap-2 rounded-xl border p-4 transition-colors" style={{ borderColor: active ? 'var(--nb-accent)' : 'var(--nb-control-line)', background: active ? 'var(--nb-accent-soft)' : undefined }}>
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {title}
                </p>
                <p className="nb-muted flex-1 text-[0.8125rem] leading-relaxed">{text}</p>
                {active && id === 'SIMULATED' ? (
                  <p className="flex min-h-9 items-center text-sm font-semibold" style={{ color: 'var(--nb-accent-ink)' }}>
                    In use
                  </p>
                ) : (
                  <button type="button" className="nb-btn nb-btn-small w-fit" disabled={disabled} onClick={run}>
                    {action}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-4">
          <Facts
            rows={[
              ['Now', s.source.label],
              ['Sample rate', kind === 'DISCONNECTED' ? '–' : `${s.source.sampleRateHz} Hz${live ? ' nominal, not reported by the board' : ''}`],
              ...(live ? [['Measured rate', s.measuredRateHz === null ? 'measuring' : `${s.measuredRateHz.toFixed(0)} Hz`] as const] : []),
              ['Unit', kind === 'DISCONNECTED' ? '–' : s.source.unit === 'counts' ? 'Converter counts. The board does not report its amplification' : unitText(s.source.unit)],
              ['Processing', kind === 'DISCONNECTED' ? 'No signal' : s.running ? 'Running' : 'Paused'],
            ]}
          />
        </div>
      </Card>

      <Card title="Filters" icon={Filter}>
        {locked && <MainsFilterLocked id={why} />}
        <SettingList>
          <Setting name="Remove mains hum" help="A narrow filter at the mains frequency, for every source. A calibration made with another filter setting no longer fits." reset={{ ...resetOf(p, 'notchFilterEnabled'), locked }}>
            <SwitchControl {...lock} name="Remove mains hum" checked={v.notchFilterEnabled} onChange={(notchFilterEnabled) => update({ notchFilterEnabled })} />
          </Setting>
          <Setting name="Mains frequency" help="50 Hz in most countries, 60 Hz for example in North America. Kept until you close the page.">
            <Segmented
              {...lock}
              label="Mains frequency"
              value={String(p.simConfig.powerlineHz) as '50' | '60'}
              options={[
                ['50', '50 Hz'],
                ['60', '60 Hz'],
              ]}
              onChange={(hz) => p.onUpdateSimConfig({ powerlineHz: hz === '50' ? 50 : 60 })}
            />
          </Setting>
          <Setting name="Low-pass filter" tag="fixed" help="Removes fast muscle noise. The recogniser was built for this value.">
            <ValueText>{filters.lowPassHz} Hz</ValueText>
          </Setting>
          <Setting name="Resting level" tag="fixed" help="Slow drift is followed all the time, and movements are measured from it. Switch it on in the chart below to see it.">
            <ValueText>Automatic</ValueText>
          </Setting>
        </SettingList>
        <p className="nb-muted mt-2 text-[0.8125rem]" data-testid="active-filter">
          Active now: low-pass {filters.lowPassHz} Hz, mains filter {filters.notchEnabled ? `${filters.notchHz} Hz` : 'off'}.
        </p>
      </Card>

      <Card title="Chart" icon={ChartSpline}>
        <EogWaveformCanvas
          theme={p.theme}
          height={220}
          timeWindowSec={v.chartSeconds}
          showRaw={v.chartRaw}
          showMarkers={v.chartEvents}
          showThresholds={v.chartLimits}
          showBaseline={v.chartBaseline}
          label={`Preview of the signal chart. Source: ${s.source.label}.`}
          testId="advanced-waveform"
        />
        <div className="mt-2">
          <SettingList>
            <Setting name="Events" help="Marks recognised movements, and says whether they were used." reset={resetOf(p, 'chartEvents')}>
              <SwitchControl name="Events" checked={v.chartEvents} onChange={(chartEvents) => update({ chartEvents })} />
            </Setting>
            <Setting name="Resting level line" help="Shows the slow level from which movements are measured." reset={resetOf(p, 'chartBaseline')}>
              <SwitchControl name="Resting level line" checked={v.chartBaseline} onChange={(chartBaseline) => update({ chartBaseline })} />
            </Setting>
            <Setting name="Detection limits" help="The size a movement must reach, from the calibration in use." reset={resetOf(p, 'chartLimits')}>
              <SwitchControl name="Detection limits" checked={v.chartLimits} onChange={(chartLimits) => update({ chartLimits })} />
            </Setting>
            <Setting name="Unfiltered input" help="Draws the signal as it arrived, behind the filtered one." reset={resetOf(p, 'chartRaw')}>
              <SwitchControl name="Unfiltered input" checked={v.chartRaw} onChange={(chartRaw) => update({ chartRaw })} />
            </Setting>
            <Setting name="Time shown" help="Also used in the Signal Monitor." reset={resetOf(p, 'chartSeconds')}>
              <ChoiceControl name="Time shown" value={v.chartSeconds} options={SETTING_CHOICES.chartSeconds.map((n) => [n, `${n} seconds`] as const)} onChange={(n) => update({ chartSeconds: Number(n) })} />
            </Setting>
          </SettingList>
        </div>
        <button type="button" className="nb-btn nb-btn-small mt-2" onClick={() => p.onNavigate('monitor')}>
          <Waves className="h-4 w-4" aria-hidden="true" />
          Open Signal Monitor
        </button>
      </Card>

      {s.calibrationProblems.length > 0 && !s.source.benchOnly && <Notice tone="warn">{s.calibrationProblems.join(' ')} Please calibrate again.</Notice>}
    </>
  );
}
