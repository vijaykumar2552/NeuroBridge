import { useState } from 'react';
import { AudioWaveform, Cpu, Waves } from 'lucide-react';
import type { DeviceController } from '../../device/useNpgLite';
import { useEngineSnapshot } from '../../engine/react';
import { HARDWARE_TEXT } from '../../hardware/hardwareStatus';
import type { StepState } from '../../hardware/connectionSteps';
import { chipKind } from '../../hardware/windowsUsb';
import type { ViewId } from '../../types';
import type { LastConnection } from '../../utils/storage';
import { Reveal } from '../Motion';
import { Notice, PageHeader, Segmented } from '../ui';
import { BoardStage } from './BoardStage';
import { ConnectionCheck } from './ConnectionCheck';
import { Overview } from './Overview';
import { GradeMark, StepIcon, stepWord } from './parts';
import { QualityPanel } from './QualityPanel';
import { UsbDiagnostics } from './UsbDiagnostics';
import { Hardware, useHardware } from './useHardware';

type Tab = 'overview' | 'usb' | 'check' | 'quality';
let kept: Tab = 'overview';

const INK = { idle: 'var(--nb-line-strong)', busy: 'var(--nb-accent-ink)', ok: 'var(--nb-ok)', warn: 'var(--nb-warn)', bad: 'var(--nb-bad)' };
/** The same on the dark ground of the 3D picture, whatever the theme. */
const LAMP = { idle: '#5b93ff', busy: '#9cc0ff', ok: '#4ade9c', warn: '#f7c65c', bad: '#ff6d63' };
const INPUTS = ['#22b8dc', '#a98cff', '#2fc07c', '#f0834a', '#ec6aa8', '#6f98ff'];

export function HardwareView({ theme, device, lastConnection, onNavigate }: { theme: string; device: DeviceController; lastConnection: LastConnection | null; onNavigate: (view: ViewId) => void }) {
  const hw = useHardware(device);
  const { source } = useEngineSnapshot();
  const [tab, setTab] = useState<Tab>(kept);
  const { state, text } = hw.status;
  const { title, tone } = HARDWARE_TEXT[state];
  const streaming = device.phase === 'streaming';
  const flowing = streaming && device.receiving;
  const count = streaming ? device.info?.channelCount ?? 0 : 0;
  const { snapshot } = hw.discovery;
  const chip = snapshot?.sockets.find((s) => s.usb && chipKind(s.usb) === 'possible')?.usb ?? (streaming ? device.attempts().at(-1)?.usbChip : null);
  const protocol = hw.steps.find((s) => s.id === 'protocol')!.state;
  const there = streaming || state === 'detected' || state === 'connecting' || (state === 'error' && Boolean(chip));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hardware Intelligence Centre"
        description="What is known about the board right now, from the USB socket to the signal, and where each statement comes from."
        actions={
          <div className="flex flex-wrap gap-2">
            {([['device', Cpu, 'Device'], ['visualizer', AudioWaveform, 'Signal Visualizer'], ['fft', Waves, 'FFT Visualizer']] as const).map(([id, Icon, name]) => (
              <button key={id} type="button" className="nb-btn" onClick={() => onNavigate(id)}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {name}
              </button>
            ))}
          </div>
        }
      />

      <section className="nb-rack" aria-label="State of the hardware">
        <BoardStage
          look={{ solid: there ? 1 : 0, tone: LAMP[tone], searching: !streaming && hw.discovery.helper === 'ready', flowing, inputs: INPUTS.slice(0, count) }}
          labels={{
            usb: { name: 'USB', text: chip ?? (streaming ? 'connected' : snapshot ? 'nothing found' : 'not visible') },
            chip: { name: 'Board', text: streaming ? device.attempts().at(-1)?.reply ?? device.info?.name ?? 'connected' : there ? { passed: device.attempts().at(-1)?.reply ?? 'answered', running: 'being asked', failed: 'no valid answer', pending: 'not asked yet', blocked: 'not asked yet' }[protocol] : 'no answer' },
            inputs: { name: 'Inputs', text: count ? `${count}${device.info?.channelsReported ? '' : ', assumed'}` : 'unknown' },
          }}
          summary={`Picture of the board: ${title}.`}
        />
        <div className="nb-rack-state" style={{ '--line': INK[tone] } as React.CSSProperties}>
          <p className="nb-muted text-xs font-medium">State of the hardware</p>
          <div role="status" data-testid="hw-state" data-state={state}>
            <Reveal id={state}>
              <p className="nb-rack-title">
                <span className="nb-lamp" data-tone={tone} aria-hidden="true" />
                {title}
              </p>
              <p className="mt-2 text-sm leading-relaxed">{text}</p>
            </Reveal>
          </div>
          <Chain hw={hw} />
        </div>
      </section>

      {!hw.live && source.kind !== 'DISCONNECTED' && (
        <Notice>
          The source of the app is now {source.kind === 'SIMULATED' ? 'the simulator' : 'a recording'}. It is no hardware, so it changes nothing on this page except in “Signal quality”, where it is marked.
        </Notice>
      )}

      <Segmented
        label="Area of the Hardware Centre"
        value={tab}
        onChange={(t) => setTab((kept = t))}
        options={[['overview', 'Overview'], ['usb', 'USB diagnostics'], ['check', 'Connection check'], ['quality', 'Signal quality']]}
      />
      <Reveal id={tab}>
        {tab === 'overview' ? (
          <Overview hw={hw} device={device} lastConnection={lastConnection} theme={theme} />
        ) : tab === 'usb' ? (
          <UsbDiagnostics hw={hw} device={device} theme={theme} />
        ) : tab === 'check' ? (
          <ConnectionCheck hw={hw} device={device} />
        ) : (
          <QualityPanel hw={hw} onNavigate={onNavigate} />
        )}
      </Reveal>
    </div>
  );
}

const worst = (states: StepState[]): StepState => (['failed', 'running', 'pending', 'blocked'] as const).find((s) => states.includes(s)) ?? 'passed';

/** Five links that build on each other. A later one is never ticked because of an earlier one. */
function Chain({ hw }: { hw: Hardware }) {
  const of = (...ids: string[]) => worst(hw.steps.filter((s) => ids.includes(s.id)).map((s) => s.state));
  const { verdict } = hw.quality;
  const quality: StepState = !hw.live || of('packets') !== 'passed' ? 'blocked' : verdict === 'collecting' ? 'running' : verdict === 'clear' ? 'passed' : 'failed';
  const links: Array<[string, StepState, string?]> = [
    ['Detected', of('socket', 'number', 'interface', 'port')],
    ['Port open', of('access')],
    ['Identified', of('protocol')],
    ['Samples arrive', of('packets')],
    ['Quality checked', quality, { passed: 'No fault found', failed: 'Something found' }[quality as 'passed']],
  ];
  return (
    <ol className="nb-chain" aria-label="Evidence, one after another" data-testid="hw-chain">
      {links.map(([name, state, word]) => (
        <li key={name} data-state={state}>
          {word && state === 'failed' ? <GradeMark grade={verdict === 'fault' ? 'bad' : 'warn'} silent /> : <StepIcon state={state} />}
          <span>
            {name}
            <small>{word ?? stepWord(state)}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
