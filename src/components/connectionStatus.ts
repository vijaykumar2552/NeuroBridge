import type { DeviceController } from '../device/useNpgLite';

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
