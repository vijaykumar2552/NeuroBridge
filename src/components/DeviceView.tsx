import { Activity, Cable, CircuitBoard, Cpu, Pause, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { DeviceController } from '../device/useNpgLite';
import { useEngine, useEngineSnapshot } from '../engine/react';
import { RecordingsController } from '../hooks/useRecordings';
import { ViewId } from '../types';
import { ChannelMap } from '../utils/storage';
import { EogWaveformCanvas } from './EogWaveformCanvas';
import { ChannelMapFields, NpgLitePanel } from './NpgLitePanel';
import { RecordingsCard } from './RecordingsCard';
import { ReplayProgress } from './ReplayProgress';
import { Card, Notice, ORIGIN_TEXT, PageHeader, SourceBadge } from './ui';

export function DeviceView({
  theme,
  device,
  channelMap,
  onChannelMap,
  recordings,
  onNavigate,
}: {
  theme: string;
  device: DeviceController;
  channelMap: ChannelMap;
  onChannelMap: (map: ChannelMap) => void;
  recordings: RecordingsController;
  onNavigate: (view: ViewId) => void;
}) {
  const engine = useEngine();
  const s = useEngineSnapshot();

  const { kind } = s.source;
  const streaming = device.phase === 'streaming';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Device"
        description="Connect an Upside Down Labs NPG Lite, or use the simulator and recordings."
        actions={
          <button type="button" className="nb-btn" onClick={() => onNavigate('hardware')}>
            <CircuitBoard className="h-4 w-4" aria-hidden="true" />
            Hardware Centre
          </button>
        }
      />

      <Notice tone="warn">
        <strong>Tested with a real board by USB only, without electrodes.</strong> On 27 December 2026 an NPG Lite sent raw data on six channels for 83 seconds,
        with no lost sample. That is no eye signal. Bluetooth, electrodes and eye control have not been tested with a real board.
      </Notice>

      <Card title="Active source" icon={Activity} aside={<SourceBadge kind={kind} />}>
        <p className="mb-4 text-sm">
          {s.source.label}
          {s.source.originKind ? ` (${ORIGIN_TEXT[s.source.originKind]})` : ''}
        </p>
        <EogWaveformCanvas theme={theme} height={200} amplitude="auto" label={`Signal from ${s.source.label}`} testId="device-waveform" />
        <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
          {kind !== 'SIMULATED' && !streaming && (
            <button type="button" className="nb-btn" onClick={() => engine.useSimulator()}>
              Use simulator
            </button>
          )}
          {s.replay && (
            <>
              <button type="button" className="nb-btn" onClick={() => engine.restartReplay()}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Play from start
              </button>
              {!s.replay.finished && (
                <button type="button" className="nb-btn" onClick={() => engine.setRunning(!s.running)}>
                  {s.running ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                  {s.running ? 'Pause' : 'Continue'}
                </button>
              )}
              <ReplayProgress replay={s.replay} />
            </>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card title="NPG Lite" icon={Cpu}>
          <NpgLitePanel device={device} onNavigate={onNavigate} />
        </Card>

        <div className="space-y-6">
        <Card title="Channels" icon={Cable}>
          <p className="nb-muted mb-4 text-sm leading-relaxed">
            Which input carries which signal depends on how the electrodes are connected. Looking right must move the horizontal line up. Blinking must
            move the vertical line up. Calibrate again after any change here.
          </p>
          <ChannelMapFields device={device} channelMap={channelMap} onChannelMap={onChannelMap} />
        </Card>

      <Card title="Safety" icon={ShieldAlert}>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">
          <li>Never connect electrodes directly to a microcontroller pin. Use the amplifier inputs of the NPG Lite as its maker describes.</li>
          <li>
            Connect no electrodes to a person yet. We found no confirmation from the maker that the device is electrically safe for this, neither by USB nor by
            Bluetooth on battery. It also needs a competent person to check the setup.
          </li>
          <li>Electrodes on a person are never allowed together with a USB cable, a charger, or a computer on mains power connected to the device.</li>
          <li>The battery connector has no protection against reversed polarity. Check the wires before plugging in.</li>
          <li>Stop at once if there is pain, heat, irritated skin, or damage to the battery.</li>
        </ul>
      </Card>
        </div>
      </div>

      <RecordingsCard recordings={recordings} replayBlocked={streaming || device.phase === 'connecting' || device.phase === 'reconnecting'} />
    </div>
  );
}
