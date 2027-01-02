/** The one place that says how the hardware is doing. A detected device is not yet a signal, and a signal is not yet a good one. */
import type { DeviceState } from '../device/useNpgLite';
import type { Verdict } from './signalQuality';
import type { Discovery } from './usbDiscovery';
import { chipKind } from './windowsUsb';

export type HardwareState = 'unknown' | 'not-detected' | 'detected' | 'connecting' | 'connected' | 'receiving' | 'quality' | 'error';

export const HARDWARE_TEXT: Record<HardwareState, { title: string; tone: 'idle' | 'busy' | 'ok' | 'warn' | 'bad' }> = {
  unknown: { title: 'Not checked', tone: 'idle' },
  'not-detected': { title: 'Device not detected', tone: 'idle' },
  detected: { title: 'Device detected', tone: 'warn' },
  connecting: { title: 'Connecting', tone: 'busy' },
  connected: { title: 'Connected, no data', tone: 'warn' },
  receiving: { title: 'Receiving data', tone: 'ok' },
  quality: { title: 'Data quality warning', tone: 'warn' },
  error: { title: 'Communication error', tone: 'bad' },
};

export function hardwareStatus(
  device: Pick<DeviceState, 'phase' | 'receiving' | 'unreadable' | 'error' | 'name'>,
  discovery: Pick<Discovery, 'helper' | 'why' | 'snapshot' | 'granted'>,
  verdict: Verdict
): { state: HardwareState; text: string } {
  const name = device.name ?? 'the device';
  if (device.phase === 'streaming') {
    if (device.unreadable) return { state: 'error', text: `${name} sends something, but it cannot be read. None of it is used.` };
    if (!device.receiving) return { state: 'connected', text: `The connection to ${name} is open, but no samples arrive.` };
    if (verdict === 'fault' || verdict === 'warning') return { state: 'quality', text: 'Samples arrive, but the checks of the signal have found something.' };
    return { state: 'receiving', text: 'Samples arrive and can be read. That alone does not show that they measure something.' };
  }
  if (device.phase !== 'idle') return { state: 'connecting', text: device.phase === 'choosing' ? 'The browser shows its list of devices.' : `Setting up the connection to ${name}.` };
  if (device.error) return { state: 'error', text: device.error };

  const s = discovery.helper === 'ready' ? discovery.snapshot : null;
  const seen = s?.sockets.some((x) => x.usb && chipKind(x.usb) === 'possible') || s?.devices.some((d) => d.present && chipKind(d.id) === 'possible') || discovery.granted?.some((c) => c && chipKind(c) === 'possible');
  if (seen) return { state: 'detected', text: 'A chip with the USB number of the board is connected. Only its answer can show whether it is an NPG Lite.' };
  if (s) return { state: 'not-detected', text: 'No USB socket of this computer reports the board.' };
  return { state: 'unknown', text: discovery.helper === 'starting' ? 'Asking Windows about its USB sockets.' : 'No device is connected, and this page cannot look at the USB sockets.' };
}
