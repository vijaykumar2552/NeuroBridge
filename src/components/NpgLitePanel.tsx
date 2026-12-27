import { useId, useState } from 'react';
import { Bluetooth, Check, Download, RotateCcw, Unplug, Usb, X } from 'lucide-react';
import { NpgProblem, isBluetoothSupported, isUsbSupported, usbChip } from '../device/npgLiteConnection';
import { NPG_LITE } from '../device/npgLiteProtocol';
import { DeviceController } from '../device/useNpgLite';
import { canControl } from '../engine/commandGate';
import { useConfigurationLocked, useEngine, useEngineSnapshot } from '../engine/react';
import { ViewId } from '../types';
import { connectionReport } from '../utils/diagnostics';
import { ChannelMap } from '../utils/storage';
import { systemInfo } from '../utils/systemInfo';
import { toast } from './Toaster';
import { Notice, Stat, downloadText } from './ui';

export type ConnectionTone = 'idle' | 'busy' | 'ok' | 'warn' | 'bad';

/** The one place that names the state of the connection. */
export function connectionStatus(d: DeviceController): { title: string; text: string; tone: ConnectionTone } {
  const name = d.name ?? 'the device';
  switch (d.phase) {
    case 'choosing':
      return { title: 'Searching', text: 'The browser shows the devices it finds. Choose your NPG Lite there.', tone: 'busy' };
    case 'connecting':
      return { title: 'Device found, connecting', text: `Opening the connection to ${name}.`, tone: 'busy' };
    case 'reconnecting':
      return { title: 'Reconnecting', text: `Trying ${name} again.`, tone: 'busy' };
    case 'streaming':
      return d.receiving
        ? { title: 'Receiving data', text: `${name} is connected and sends data.`, tone: 'ok' }
        : d.unreadable
          ? { title: 'Data cannot be read', text: `${name} sends something, but not in the expected form. None of it is used. The board may run other firmware.`, tone: 'bad' }
          : {
              title: 'Connected, no data yet',
              text: d.lastSampleAt === null ? `${name} is connected, but nothing has arrived so far.` : `${name} is connected, but nothing has arrived since ${new Date(d.lastSampleAt).toLocaleTimeString()}.`,
              tone: 'warn',
            };
    default:
      if (d.interrupted) return { title: 'Connection interrupted', text: 'The device stopped being reachable. Eye control has no signal.', tone: 'bad' };
      if (d.problem === 'permission') return { title: 'Permission denied', text: 'The browser was not allowed to reach the device.', tone: 'bad' };
      if (d.problem === 'unsupported') return { title: 'Browser not supported', text: 'This browser cannot connect to the device.', tone: 'bad' };
      if (d.problem === 'port') return { title: 'Port unavailable', text: 'The USB port could not be opened. Nothing is known about the board yet.', tone: 'bad' };
      if (d.problem === 'no-answer') return { title: 'Device not identified', text: 'The port was opened, but no NPG Lite answered on it.', tone: 'bad' };
      if (d.problem === 'firmware') return { title: 'Unsupported firmware', text: 'The board was reached, but its firmware does not fit NeuroBridge.', tone: 'bad' };
      if (d.error) return { title: 'Connection failed', text: 'The device could not be connected.', tone: 'bad' };
      return { title: 'Disconnected', text: 'No device is connected.', tone: 'idle' };
  }
}

/** Whether readable samples come in. Never inferred from the connection alone. */
export function reception(d: DeviceController): string {
  if (d.phase !== 'streaming') return d.interrupted ? 'Interrupted, connection lost' : '–';
  if (d.receiving) return 'Yes, valid data';
  if (d.unreadable) return 'Data arrives but cannot be read';
  return d.lastSampleAt === null ? 'Waiting for the first data' : 'Interrupted, still connected';
}

export const duration = (ms: number | null) => {
  if (ms === null) return '–';
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};

/** The numbers of the USB chip, as the browser reports them. */
export const usbNumbers = (d: DeviceController) => usbChip(d.info?.usb) ?? 'Not reported by the browser';

/** What to do about a failure, in one step. */
const NEXT: Partial<Record<NpgProblem, string>> = {
  'no-answer': 'Check once that you chose the port that appears when the board is plugged in. If it stays like this, save the connection report. Do not flash the board because of this message.',
  firmware: 'Save the connection report; it contains what the board said. Do not flash the board because of this message.',
};

function saveReport(device: DeviceController) {
  const report = connectionReport({ state: connectionStatus(device).title, attempts: device.attempts(), log: device.events }, systemInfo(), Date.now());
  downloadText(`neurobridge-connection-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`, report, 'application/json');
  toast('Connection report downloaded.');
}

const STEPS = ['Choose', 'Connect', 'Receive data'];

/** How far a connection has come. Each step is ticked only when it has really happened. */
function Steps({ device }: { device: DeviceController }) {
  const done = device.phase === 'streaming' ? (device.receiving ? 3 : 2) : device.phase === 'connecting' || device.phase === 'reconnecting' ? 1 : 0;
  return (
    <ol aria-label="Connection steps" className="grid grid-cols-3 gap-2">
      {STEPS.map((step, i) => {
        const ticked = i < done;
        const now = i === done;
        return (
          <li key={step} aria-current={now ? 'step' : undefined} className="text-xs font-semibold" style={{ color: ticked ? 'var(--nb-accent-ink)' : now ? 'var(--nb-ink)' : 'var(--nb-muted)' }}>
            <span aria-hidden="true" className="mb-1.5 block h-1 overflow-hidden rounded-full" style={{ background: 'var(--nb-control-line)' }}>
              <span className="block h-full origin-left transition-transform duration-300" style={{ background: 'var(--nb-accent)', transform: `scaleX(${ticked ? 1 : now ? 0.35 : 0})` }} />
            </span>
            <span className="flex items-center gap-1.5">
              {ticked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              {step}
              {ticked && <span className="sr-only">, done</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Connects, reconnects and disconnects the NPG Lite. Used on the Device screen and in the Advanced Settings. */
export function NpgLitePanel({ device, onNavigate }: { device: DeviceController; onNavigate: (view: ViewId) => void }) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [usbConfirmed, setUsbConfirmed] = useState(false);
  const { phase, known } = device;
  const busy = phase === 'choosing' || phase === 'connecting' || phase === 'reconnecting';
  const lost = device.stats ? device.stats.lost / Math.max(1, device.stats.lost + device.stats.received) : 0;
  const status = connectionStatus(device);
  const usbKnown = known?.transport === 'usb';

  return (
    <div className="space-y-5">
      <p role="status" className="sr-only">
        {status.title}
      </p>
      {device.error && (
        <Notice tone="bad" live="assertive">
          {device.error}
          {device.problem && NEXT[device.problem] && <span className="mt-1.5 block">{NEXT[device.problem]}</span>}
        </Notice>
      )}
      {device.hint && (
        <Notice tone="info" live="polite">
          {device.hint}
        </Notice>
      )}
      {(busy || phase === 'streaming') && <Steps device={device} />}

      {busy && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-52 text-sm">
            <span className="block font-semibold">{status.title}</span>
            <span className="nb-muted">{status.text}</span>
          </p>
          <button type="button" className="nb-btn" onClick={device.cancel}>
            <X className="h-4 w-4" aria-hidden="true" />
            Cancel
          </button>
        </div>
      )}

      {phase === 'streaming' && (
        <>
          {!device.receiving && <Notice tone="warn">{status.text}</Notice>}
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Device" value={device.info?.name} />
            <Stat label="Battery" value={device.batteryPercent === null ? 'not reported' : `${device.batteryPercent} %`} />
            <Stat label="Samples per second" value={!device.receiving ? 'none' : s.measuredRateHz === null ? 'measuring' : s.measuredRateHz.toFixed(0)} note={`${NPG_LITE.sampleRateHz} expected`} />
            <Stat label="Received" value={(device.stats?.received ?? 0).toLocaleString()} />
            <Stat label="Lost" value={`${(lost * 100).toFixed(2)} %`} note={`${device.stats?.lost ?? 0} samples`} />
            <Stat label={device.info?.transport === 'usb' ? 'Unreadable bytes' : 'Unreadable packets'} value={device.stats?.malformed ?? 0} />
          </dl>
          {device.receiving && (
            <Notice tone="info">
              <strong>Raw readings of the board, not proof of an eye signal.</strong> Inputs without electrodes show noise, and “Good signal” does not change that.
              {device.info?.transport === 'usb' && ' Calibration and eye control need electrodes on a person, so they are switched off by USB.'}
            </Notice>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="nb-btn" onClick={() => void device.disconnect()}>
              <Unplug className="h-4 w-4" aria-hidden="true" />
              Disconnect
            </button>
            <button type="button" className="nb-btn nb-btn-primary" disabled={!device.receiving || !canControl(s.source)} onClick={() => onNavigate('calibration')}>
              Calibrate with this device
            </button>
          </div>
        </>
      )}

      {phase === 'idle' && (
        <>
          {known && (
            <div className="flex flex-wrap items-center gap-3 rounded-[10px] border p-4" style={{ borderColor: 'var(--nb-control-line)', background: 'var(--nb-sunken)' }}>
              <p className="min-w-0 flex-1 basis-52 text-sm">
                <span className="block font-semibold break-words">{known.name}</span>
                <span className="nb-muted">
                  Used before, by {known.transport === 'usb' ? 'USB' : 'Bluetooth'}.{usbKnown && !usbConfirmed ? ' Confirm the USB safety line below first.' : ''}
                </span>
              </p>
              <button type="button" className="nb-btn nb-btn-primary" disabled={usbKnown && !usbConfirmed} onClick={() => void device.reconnect()}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reconnect
              </button>
              {s.source.kind === 'DISCONNECTED' && (
                <button type="button" className="nb-btn" onClick={() => engine.useSimulator()}>
                  Use simulator instead
                </button>
              )}
            </div>
          )}
          {!known && s.source.kind === 'DISCONNECTED' && (
            <button type="button" className="nb-btn" onClick={() => engine.useSimulator()}>
              Use simulator instead
            </button>
          )}
          <div>
            <p className="text-sm font-semibold">Bluetooth, on battery</p>
            <p className="nb-muted mb-3 text-sm leading-relaxed">
              <strong className="font-semibold">Bluetooth does not make the device safe for a person.</strong> We found no confirmation from its maker that it is electrically
              safe with electrodes. Until there is one, test it without electrodes. It needs other firmware than USB, and has not been tested with a real board.
            </p>
            <button type="button" className={`nb-btn ${known ? '' : 'nb-btn-primary'}`} disabled={!isBluetoothSupported()} onClick={() => void device.connect('bluetooth')}>
              <Bluetooth className="h-4 w-4" aria-hidden="true" />
              Connect by Bluetooth
            </button>
            {!isBluetoothSupported() && <p className="nb-muted mt-2 text-sm">This browser has no Bluetooth access. Use Chrome or Edge on a computer.</p>}
          </div>
          <div className="border-t pt-5" style={{ borderColor: 'var(--nb-line)' }}>
            <p className="text-sm font-semibold">USB, for bench tests only</p>
            <ol className="nb-muted mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
              <li>Take all electrode cables out of the board.</li>
              <li>Close other programs that use the board, such as Arduino or Chords.</li>
              <li>Plug it in with a USB cable that carries data.</li>
              <li>Tick the line below, press Connect, and choose the port that appears only when the board is plugged in.</li>
            </ol>
            <label className="nb-check my-2 text-sm leading-relaxed">
              <input type="checkbox" style={{ accentColor: 'var(--nb-accent)' }} checked={usbConfirmed} onChange={(e) => setUsbConfirmed(e.target.checked)} />
              No electrodes are attached to a person, and no electrode cables are in the board.
            </label>
            <button type="button" className="nb-btn" disabled={!usbConfirmed || !isUsbSupported()} onClick={() => void device.connect('usb')}>
              <Usb className="h-4 w-4" aria-hidden="true" />
              Connect by USB
            </button>
            {!isUsbSupported() && <p className="nb-muted mt-2 text-sm">This browser has no access to USB serial devices. Use Chrome or Edge on a computer.</p>}
          </div>
        </>
      )}

      {!busy && device.events.length > 0 && (
        <div className="border-t pt-5" style={{ borderColor: 'var(--nb-line)' }}>
          <button type="button" className="nb-btn" onClick={() => saveReport(device)}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Save connection report
          </button>
          <p className="nb-muted mt-2 text-sm">Works after a failure too. Save it before you reload the page.</p>
        </div>
      )}
    </div>
  );
}

/** Which input of the board carries which eye signal. */
export function ChannelMapFields({ device, channelMap, onChannelMap }: { device: DeviceController; channelMap: ChannelMap; onChannelMap: (map: ChannelMap) => void }) {
  const s = useEngineSnapshot();
  const locked = useConfigurationLocked();
  const why = useId();
  const lock = { disabled: locked, 'aria-describedby': locked ? why : undefined };
  const channels = device.info?.channelCount ?? 3;
  const select = (label: string, key: 'horizontal' | 'vertical', invert: 'invertHorizontal' | 'invertVertical') => (
    <div className="space-y-2">
      <label className="block text-sm font-medium">
        {label}
        <select {...lock} className="nb-field mt-1 disabled:opacity-60" value={channelMap[key]} onChange={(e) => onChannelMap({ ...channelMap, [key]: Number(e.target.value) })}>
          {Array.from({ length: Math.max(channels, channelMap[key] + 1) }, (_, i) => (
            <option key={i} value={i}>
              Channel {i + 1}
              {device.channels[i] !== undefined ? ` (now ${device.channels[i]})` : ''}
            </option>
          ))}
        </select>
      </label>
      <label className={`nb-check text-sm ${locked ? '!cursor-default' : ''}`}>
        <input {...lock} type="checkbox" style={{ accentColor: 'var(--nb-accent)' }} checked={channelMap[invert]} onChange={(e) => onChannelMap({ ...channelMap, [invert]: e.target.checked })} />
        Reverse direction
      </label>
    </div>
  );
  return (
    <>
      {locked && (
        <div id={why} className="mb-4">
          <Notice tone="info" live="polite">
            <strong>Locked while recording.</strong> The channels and their direction cannot be changed until the recording is stopped, so that all of it is measured the same way.
          </Notice>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {select('Horizontal (left and right)', 'horizontal', 'invertHorizontal')}
        {select('Vertical (blinks)', 'vertical', 'invertVertical')}
      </div>
      {channelMap.horizontal === channelMap.vertical && (
        <div className="mt-4">
          <Notice tone="bad">Both signals use the same channel. Choose two different ones.</Notice>
        </div>
      )}
      {s.source.kind === 'LIVE' && !s.source.benchOnly && s.calibration.origin === 'LIVE' && s.calibrationProblems.length > 0 && (
        <div className="mt-4">
          <Notice tone="warn" live="polite">
            <strong>Eye movements do not control the app now.</strong> {s.calibrationProblems.join(' ')} Please calibrate again.
          </Notice>
        </div>
      )}
    </>
  );
}
