/**
 * The way from the USB socket to a steady stream, as eight checks. Every answer comes from something that was seen:
 * by Windows, by the browser, or from the board itself. What nobody could look at is “blocked”, never “passed”.
 */
import type { ConnectionAttempt, DeviceState } from '../device/useNpgLite';
import type { Discovery } from './usbDiscovery';
import { PROBLEMS, chipKind, comName, usbNumber } from './windowsUsb';

export type StepState = 'pending' | 'running' | 'passed' | 'failed' | 'blocked';
export type StepId = 'socket' | 'number' | 'interface' | 'port' | 'access' | 'protocol' | 'packets' | 'steady';

export interface Step {
  id: StepId;
  name: string;
  state: StepState;
  /** The result in one sentence. */
  text: string;
  /** What was seen, and by whom. */
  evidence: string[];
  /** One thing to do about it. */
  next?: string;
  /** 0 to 1 while something is being counted. */
  progress?: number;
}

export interface StepInput {
  discovery: Pick<Discovery, 'helper' | 'why' | 'snapshot' | 'granted'>;
  device: Pick<DeviceState, 'phase' | 'transport' | 'reached' | 'receiving' | 'unreadable' | 'connectedForMs' | 'error' | 'problem' | 'info' | 'traffic' | 'stats'>;
  /** The newest attempt since the page was opened. */
  attempt: Pick<ConnectionAttempt, 'transport' | 'outcome' | 'reached' | 'error' | 'problem' | 'receivedText' | 'reply' | 'usbChip' | 'endedBy'> | null;
  /** This browser can open serial ports. */
  serial: boolean;
  /** Length of the newest stretch of samples without a hole, in ms of the signal. */
  cleanMs: number;
}

/** So long the data must arrive without a hole before the stream is called steady. */
export const STEADY_MS = 10_000;
/** After this time without `STEADY_MS` in one piece, it is a finding and no longer a matter of waiting. */
const PATIENCE_MS = 25_000;
const START_MS = 2000;

const NAMES: Record<StepId, string> = {
  socket: 'Physical USB connection',
  number: 'Device enumeration',
  interface: 'USB interface and driver',
  port: 'Serial port',
  access: 'Access to the port',
  protocol: 'NPG Lite protocol',
  packets: 'Incoming packets',
  steady: 'Continuous acquisition',
};
export const STEP_IDS = Object.keys(NAMES) as StepId[];

type Draft = Omit<Step, 'id' | 'name'>;
const RANK = { open: 1, identified: 2, started: 3 } as const;

export function connectionSteps({ discovery, device, attempt, serial, cleanMs }: StepInput): Step[] {
  const usb = device.transport === 'usb';
  const live = usb && device.phase === 'streaming';
  const setting = usb && (device.phase === 'connecting' || device.phase === 'reconnecting');
  /** The last attempt ended without being asked to, and nothing was tried since. */
  const failed = !live && !setting && device.phase === 'idle' && attempt?.transport === 'usb' && (attempt.outcome === 'failed' || attempt.endedBy === 'interruption') ? attempt : null;
  const reached = live ? 3 : setting ? (device.reached ? RANK[device.reached] : 0) : failed?.reached ? RANK[failed.reached] : 0;
  /** An open port proves everything before it. */
  const proven = (live || setting) && reached >= 1;
  const steps = {} as Record<StepId, Draft>;
  const waits = (id: StepId): Draft => ({ state: 'blocked', text: `Waits for “${NAMES[id]}”.`, evidence: [] });

  // --- 1 to 4: what Windows sees, before any program is involved -------------------------------------------------
  const s = discovery.helper === 'ready' ? discovery.snapshot : null;
  const grantedChip = discovery.granted?.find((chip) => chip && chipKind(chip) === 'possible') ?? null;
  if (proven) {
    const chip = attempt?.usbChip ?? 'not reported by the browser';
    const port = s?.devices.find((d) => d.present && d.class === 'Ports' && chipKind(d.id) === 'possible');
    steps.socket = { state: 'passed', text: 'A device is connected.', evidence: ['Its serial port is open right now.'] };
    steps.number = { state: 'passed', text: 'The device has told its USB number.', evidence: [`USB number, from the browser: ${chip}.`] };
    steps.interface = { state: 'passed', text: 'The serial interface works.', evidence: [port?.driver ? `Driver, from Windows: ${port.driver}.` : 'The browser could open it.'] };
    steps.port = { state: 'passed', text: port && comName(port) ? `${comName(port)} is present.` : 'A serial port is present.', evidence: ['The browser opened it.'] };
  } else if (discovery.helper === 'off' || discovery.helper === 'starting') {
    const state = discovery.helper === 'off' ? 'pending' : 'running';
    const text = state === 'running' ? 'Asking Windows, about 5 seconds.' : 'Not checked yet.';
    steps.socket = { state, text, evidence: [] };
    steps.number = steps.interface = steps.port = { state: 'pending', text: 'Not checked yet.', evidence: [] };
  } else if (!s) {
    if (grantedChip) {
      const evidence = [`The browser lists a connected port that it may use, with the USB number ${grantedChip}.`];
      steps.socket = { state: 'passed', text: 'A device is connected.', evidence };
      steps.number = { state: 'passed', text: 'The device has told its USB number.', evidence };
      steps.interface = { state: 'passed', text: 'It has a serial interface.', evidence };
      steps.port = { state: 'passed', text: 'A serial port is present.', evidence };
    } else {
      const text = 'A web page cannot see this by itself.';
      const next = 'Run “npm.cmd run usb” in the project folder. It looks at the sockets and says what it finds.';
      steps.socket = { state: 'blocked', text, evidence: discovery.why ? [discovery.why] : [], next };
      steps.number = steps.interface = steps.port = { state: 'blocked', text, evidence: [] };
    }
  } else {
    const asked = s.sockets.filter((x) => x.code >= 0);
    const board = asked.find((x) => x.usb && chipKind(x.usb) === 'possible');
    const entries = s.devices.filter((d) => d.present && chipKind(d.id) === 'possible');
    const fault = asked.find((x) => x.code >= 2 && x.code <= 8);
    const naming = asked.find((x) => x.code === 9 || x.code === 10);
    const outside = asked.filter((x) => x.outside !== false);
    const others = outside.filter((x) => x.usb).map((x) => x.usb);
    const where = (x: { port: number; typeC: boolean | null }) => `${x.typeC ? 'USB-C socket' : 'Socket'} ${x.port}`;

    if (board || entries.length) {
      steps.socket = { state: 'passed', text: 'A socket reports a connected device.', evidence: [board ? `${where(board)}, from Windows: ${board.state}.` : 'Windows lists the device as present.'] };
      steps.number = { state: 'passed', text: 'The device has told its USB number.', evidence: [`USB number, from Windows: ${usbNumber(board?.usb ?? entries[0].id)}. It names the chip. Many boards with this chip share it, so this does not prove an NPG Lite.`] };
      const broken = entries.find((d) => d.problem);
      const port = entries.find((d) => d.class === 'Ports');
      if (broken) {
        steps.interface = { state: 'failed', text: `Windows cannot use the device: ${PROBLEMS[broken.problem] ?? `problem ${broken.problem}`}.`, evidence: [`From Windows: “${broken.name ?? 'unnamed device'}”.`], next: 'Unplug the board, wait ten seconds and plug it in again. The driver is part of Windows. Do not install one from another website.' };
      } else if (port) {
        steps.interface = { state: 'passed', text: 'The serial interface works.', evidence: [`Driver, from Windows: ${port.driver ?? 'not named'}.`] };
      } else steps.interface = { state: 'running', text: 'Windows is still setting the device up.', evidence: [], next: 'If this stays for more than half a minute, unplug the board and plug it in again.' };
      const com = port && comName(port);
      steps.port =
        steps.interface.state !== 'passed'
          ? waits('interface')
          : com && s.ports.includes(com)
            ? { state: 'passed', text: `${com} is present.`, evidence: [`Serial ports, from Windows: ${s.ports.join(', ')}.`] }
            : { state: 'failed', text: 'The device is there, but it has no COM port.', evidence: [`Serial ports, from Windows: ${s.ports.join(', ') || 'none'}.`], next: 'Unplug the board, wait ten seconds and plug it in again.' };
    } else if (fault) {
      steps.socket = { state: 'passed', text: 'Something is connected.', evidence: [`${where(fault)}, from Windows: ${fault.state}.`] };
      steps.number = { state: 'failed', text: 'The device could not tell what it is.', evidence: [`${where(fault)}, from Windows: ${fault.state}.`], next: 'Use another USB cable that carries data, then another socket directly on the computer.' };
      steps.interface = steps.port = waits('number');
    } else if (naming) {
      steps.socket = { state: 'passed', text: 'Something was just connected.', evidence: [`${where(naming)}, from Windows: ${naming.state}.`] };
      steps.number = { state: 'running', text: 'Windows is asking the device what it is.', evidence: [] };
      steps.interface = steps.port = waits('number');
    } else {
      const free = outside.filter((x) => x.code === 0).length;
      steps.socket = {
        state: 'failed',
        text: 'No socket reports the board.',
        evidence: [`${free} of ${outside.length} sockets on the outside report “nothing connected”, from Windows.`, ...(others.length ? [`Connected instead: ${others.join(', ')}.`] : [])],
        next: 'Plug the board in and push both ends in fully. Then try a cable that has copied files before: some cables only charge. This page notices a new device by itself.',
      };
      steps.number = steps.interface = steps.port = waits('socket');
    }
  }

  // --- 5 to 8: what the browser and the board say ------------------------------------------------------------------
  const stopped = (['socket', 'number', 'interface', 'port'] as const).find((id) => steps[id].state === 'failed' || steps[id].state === 'running');
  const problem = failed?.problem ?? device.problem;
  const why = failed?.error ?? device.error ?? '';
  const last = failed ? ['In the last attempt.'] : [];

  if (reached >= 1) steps.access = { state: 'passed', text: 'The port could be opened.', evidence: failed ? last : ['The browser holds it open at 230400 baud.'] };
  else if (usb && device.phase === 'choosing') steps.access = { state: 'running', text: 'Choose the port in the browser’s list.', evidence: [] };
  else if (setting) steps.access = { state: 'running', text: 'Opening the port.', evidence: [] };
  else if (failed || (usb && device.error)) {
    steps.access = {
      state: 'failed',
      text: why || 'The port could not be opened.',
      evidence: last,
      next: problem === 'permission' ? 'Allow serial ports for this page with the symbol left of the address.' : 'Close Chords, Arduino and other tabs that use the board, then connect again.',
    };
  } else if (!serial) steps.access = { state: 'blocked', text: 'This browser cannot open serial ports.', evidence: [], next: 'Use Chrome or Edge on a computer.' };
  else if (stopped) steps.access = waits(stopped);
  else steps.access = { state: 'pending', text: 'Ready to connect. The browser asks which port it may use.', evidence: [] };

  const text = failed?.receivedText;
  if (reached >= 2) {
    const reply = attempt?.reply;
    const count = device.info?.channelCount;
    steps.protocol = {
      state: 'passed',
      text: 'The board says that it is an NPG Lite.',
      evidence: [
        ...(failed ? last : []),
        ...(reply ? [`Its answer: ${reply}.`] : []),
        ...(live && count ? [device.info!.channelsReported ? `It reports ${count} channels.` : `It reports no number of channels. ${count} are assumed, as for older firmware.`] : []),
        'It does not report the version of its firmware.',
      ],
    };
  } else if (reached === 1 && !failed) steps.protocol = { state: 'running', text: 'Asking the board who it is.', evidence: [] };
  else if (reached === 1) {
    steps.protocol = {
      state: 'failed',
      text: why || 'No NPG Lite answered.',
      evidence: [...last, ...(text ? [`Received instead: ${text}`] : [])],
      next: 'Press RESET on the board once and connect again. Do not flash the board because of this message.',
    };
  } else steps.protocol = waits('access');

  const packets = device.traffic?.packets ?? 0;
  const forMs = device.connectedForMs ?? 0;
  if (live) {
    if (device.receiving) steps.packets = { state: 'passed', text: 'Packets arrive and can be read.', evidence: [`${packets.toLocaleString('en-US')} packets, ${(device.traffic?.bytes ?? 0).toLocaleString('en-US')} bytes.`] };
    else if (device.unreadable) steps.packets = { state: 'failed', text: 'Data arrives, but it cannot be read.', evidence: [`${(device.traffic?.unreadable ?? 0).toLocaleString('en-US')} bytes belong to no packet.`], next: 'The board may run other firmware. Save the log. Do not flash the board because of this message.' };
    else if (forMs < START_MS && packets === 0) steps.packets = { state: 'running', text: 'Waiting for the first packets.', evidence: [] };
    else steps.packets = { state: 'failed', text: packets ? 'The board has stopped sending.' : 'Nothing arrives after START.', evidence: [`${packets.toLocaleString('en-US')} packets so far.`], next: 'Disconnect, press RESET on the board once and connect again.' };
  } else if (failed?.endedBy === 'interruption') steps.packets = { state: 'failed', text: 'The connection broke off.', evidence: last, next: 'Check both ends of the cable, then connect again.' };
  else steps.packets = reached >= 2 && !failed ? { state: 'running', text: 'Waiting for the first packets.', evidence: [] } : waits('protocol');

  if (steps.packets.state !== 'passed') steps.steady = waits('packets');
  else if (cleanMs >= STEADY_MS) steps.steady = { state: 'passed', text: 'The samples arrive without a hole.', evidence: [`${STEADY_MS / 1000} seconds or more in one piece. ${device.stats?.lost ?? 0} samples lost since the connection began.`, 'The board’s counter only counts what it sends. Samples that it never took would not show here.'] };
  else if (forMs < PATIENCE_MS) steps.steady = { state: 'running', text: `${(cleanMs / 1000).toFixed(0)} of ${STEADY_MS / 1000} seconds without a hole.`, evidence: [], progress: Math.min(1, cleanMs / STEADY_MS) };
  else steps.steady = { state: 'failed', text: 'Samples keep going missing.', evidence: [`The newest stretch without a hole is ${(cleanMs / 1000).toFixed(1)} seconds long. ${device.stats?.lost ?? 0} samples lost since the connection began.`], next: 'Connect the board directly to the computer, without a hub, and close programs that keep the computer busy.' };

  return STEP_IDS.map((id) => ({ id, name: NAMES[id], ...steps[id] }));
}
