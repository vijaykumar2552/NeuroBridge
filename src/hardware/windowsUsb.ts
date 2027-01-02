/**
 * What Windows says about its USB sockets and serial ports, and what follows from it. No access to Windows in here.
 * A board counts as an NPG Lite only after it has said so itself: its USB number belongs to the chip, and many boards share it.
 */
/** Where the local server of this project answers what Windows says. */
export const USB_HELPER_PATH = '/__neurobridge/usb';

export interface Socket {
  hub: string;
  port: number;
  /** 0 nothing, 1 connected, 9 and 10 for a moment; everything else is a fault. -1: the hub could not be asked. */
  code: number;
  state: string;
  usb: string | null;
  revision: string | null;
  /** Can be reached from outside, as the computer describes itself. Null when it does not say. */
  outside: boolean | null;
  typeC: boolean | null;
}
export interface UsbDevice {
  id: string;
  name: string | null;
  class: string | null;
  present: boolean;
  problem: number;
  service: string | null;
  driver: string | null;
  driverVersion?: string | null;
  driverMaker?: string | null;
  reported?: string | null;
  parent?: string | null;
  first?: string | null;
  arrived: string | null;
  removed: string | null;
}
export interface Snapshot {
  at: string;
  windows: string;
  started: string;
  ports: string[];
  sockets: Socket[];
  devices: UsbDevice[];
  history: Array<{ at: string; id: number; level: number; text: string }>;
  power: Array<{ at: string; asleep: boolean }>;
  installationBlocked: boolean;
}
/** Something was plugged in or out. Only the sockets that changed, but all ports. */
export interface Change {
  at: string;
  sockets: Socket[];
  ports: string[];
}
export const applyChange = (s: Snapshot, c: Change): Snapshot => ({
  ...s,
  ports: c.ports,
  sockets: [...s.sockets.map((x) => c.sockets.find((y) => y.hub === x.hub && y.port === x.port) ?? x), ...c.sockets.filter((y) => !s.sockets.some((x) => x.hub === y.hub && x.port === y.port))],
});

export type Stage = 'not-detected' | 'usb-fault' | 'no-port' | 'port-ready' | 'port-refused' | 'no-answer' | 'no-packets' | 'data';
export const TITLE: Record<Stage, string> = {
  'not-detected': 'Board not detected',
  'usb-fault': 'Something is connected, but Windows cannot identify it',
  'no-port': 'USB device detected, but no COM port',
  'port-ready': 'COM port detected, not opened yet',
  'port-refused': 'COM port detected, but the connection failed',
  'no-answer': 'Port opened, but no NPG Lite answered',
  'no-packets': 'Connection established, but no valid packets',
  data: 'Valid packets received',
};
export interface Finding {
  stage: Stage;
  confirmed: string[];
  suspected: string[];
  unknown: string[];
  next: string[];
}

/** Vendor and product as in “303A:1001”, from a Windows device id or from the short form itself. */
export function usbNumber(id: string): string | null {
  const m = /VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(id) ?? /^([0-9A-F]{4}):([0-9A-F]{4})$/i.exec(id);
  return m && `${m[1]}:${m[2]}`.toUpperCase();
}

/** What a USB number says. Only `possible` is worth asking whether it is an NPG Lite. */
export function chipKind(id: string): 'possible' | 'espressif' | 'bridge' | 'other' {
  const [vendor, product] = usbNumber(id)?.split(':') ?? [];
  if (vendor === '303A') return product === '1001' ? 'possible' : 'espressif';
  return vendor && ['1A86', '10C4', '0403', '067B'].includes(vendor) ? 'bridge' : 'other';
}
export const comName = (d: UsbDevice): string | null => /\((COM\d+)\)/.exec(d.name ?? '')?.[1] ?? null;

/** The serial number of a chip is unique. It has no business in a log that may be passed on. */
export const withoutSerial = (text: string): string => text.replace(/\b((?:[0-9A-F]{2}:){3})(?:[0-9A-F]{2}:){2}[0-9A-F]{2}\b/gi, '$1…');

export const PROBLEMS: Record<number, string> = {
  10: 'the device cannot start (code 10)',
  22: 'the device is switched off in Device Manager (code 22)',
  28: 'no driver is installed (code 28)',
  31: 'the driver could not be loaded (code 31)',
  43: 'the device reported a fault (code 43)',
  52: 'the signature of the driver was refused (code 52)',
};

/** Times when the board left, as Windows wrote them down. */
export function endings(s: Snapshot): Array<{ at: string; how: 'gone from the bus' | 'fault' }> {
  return s.history
    .filter((h) => (h.id === 1010 || h.id === 1011) && chipKind(h.text) === 'possible')
    .map((h) => ({ at: h.at, how: h.id === 1010 ? ('gone from the bus' as const) : ('fault' as const) }));
}
/** Whether the computer slept at a moment, or null when the log does not reach back so far. */
export function asleepAt(s: Snapshot, at: string): boolean | null {
  return s.power.filter((p) => p.at <= at).at(-1)?.asleep ?? null;
}

export function judgeWindows(s: Snapshot): Finding {
  const f: Finding = { stage: 'not-detected', confirmed: [], suspected: [], unknown: [], next: [] };
  const chips = s.devices.filter((d) => chipKind(d.id) === 'possible');
  const present = chips.filter((d) => d.present);
  const ports = present.filter((d) => d.class === 'Ports' && comName(d) && s.ports.includes(comName(d)!));
  const asked = s.sockets.filter((x) => x.code >= 0);
  const faults = asked.filter((x) => x.code >= 2 && x.code <= 8);

  if (ports.length) {
    f.stage = 'port-ready';
    for (const d of ports) f.confirmed.push(`${comName(d)} belongs to a chip with the USB number 303A:1001, driver ${d.driver}.`);
    f.unknown.push('Whether it is an NPG Lite. Many ESP32 boards have this USB number; only the board’s own answer decides.');
    f.next.push(`Ask it: npm.cmd run usb -- --connect --port=${comName(ports[0])}`);
    return f;
  }
  if (present.length) {
    f.stage = 'no-port';
    f.confirmed.push('A chip with the USB number 303A:1001 is connected, so cable and socket carry data.');
    const broken = present.filter((d) => d.problem);
    for (const d of broken) f.confirmed.push(`“${d.name ?? d.id}”: ${PROBLEMS[d.problem] ?? `Windows reports problem ${d.problem}`}.`);
    if (!broken.length) f.suspected.push('Windows is still setting the device up, or its serial part is missing.');
    if (s.installationBlocked) f.suspected.push('This computer has a rule that restricts the installation of devices.');
    f.next.push('Wait ten seconds and run the check again.', 'In Device Manager, right-click the device, choose “Uninstall device” without deleting the driver, then unplug it and plug it in again. The driver is part of Windows. Do not install one from another website.');
    return f;
  }
  if (faults.length) {
    f.stage = 'usb-fault';
    for (const x of faults) f.confirmed.push(`Socket ${x.port} of ${x.hub}: ${x.state}.`);
    f.suspected.push('A damaged cable or plug, a loose contact, or too little power.');
    f.unknown.push('Which device it is. It could not tell its number.');
    f.next.push('Unplug it, try another data cable, then another socket directly on the computer.');
    return f;
  }

  const outside = asked.filter((x) => x.outside !== false);
  const free = outside.filter((x) => x.code === 0);
  if (free.length) f.confirmed.push(`${free.length === outside.length ? 'Every' : `${free.length} of ${outside.length}`} USB socket${free.length === outside.length ? '' : 's'} on the outside of the computer report${free.length === outside.length ? 's' : ''} “nothing connected”. The sockets say this themselves, before any driver is involved.`);
  const silent = s.sockets.filter((x) => x.code < 0).length;
  if (silent) f.unknown.push(`${silent} USB hub${silent > 1 ? 's' : ''} could not be asked.`);
  for (const x of outside) if (x.usb) f.confirmed.push(`Connected: ${x.usb}, ${chipKind(x.usb) === 'other' ? 'not an ESP32 board' : 'a chip used on microcontroller boards, but not the one of the NPG Lite'}.`);

  const seen = chips.find((d) => /&PID_1001\\/i.test(d.id)) ?? chips[0];
  if (seen) {
    const port = chips.map(comName).find(Boolean);
    f.confirmed.push(`Windows knows the chip 303A:1001${port ? ` as ${port}` : ''}. It was last connected from ${seen.arrived ?? 'an unknown time'} to ${seen.removed ?? 'an unknown time'}, with working drivers.`);
    const last = endings(s).at(-1);
    if (last) {
      const asleep = asleepAt(s, last.at);
      f.confirmed.push(`Windows wrote at ${last.at}: ${last.how === 'fault' ? 'the device reported a fault' : 'the device is missing on the bus'}.${asleep === false ? ' The computer was awake.' : asleep ? ' The computer was asleep.' : ''}`);
    }
    f.confirmed.push('So driver, port number, browser and other programs are not the cause: none of them can make a connected board disappear from its socket.');
  } else f.confirmed.push('Windows has no record of a chip 303A:1001. It has never been connected to this computer, or not with a cable that carries data.');
  f.suspected.push('The board is not plugged in, or its plug is not fully seated.', 'The cable has no data wires or is broken. Such a cable leaves exactly this picture.', 'The board has no power: a switch on the add-on board, or a fault.');
  f.unknown.push('Which of these it is. From the computer’s side they look the same.');
  f.next.push('Leave this running and plug the board in: npm.cmd run usb -- --watch');
  return f;
}

/** The last part of such a name belongs to one single device. For some it is the serial number, for a phone as well. */
const shortId = (id: string) => (id.includes('\\') ? `${id.slice(0, id.lastIndexOf('\\') + 1)}…` : id);

/** Tells hubs apart without saying which ones they are. The same hub always gets the same name. */
function hubAlias(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return `Hub ${(h % 0x10000).toString(16).padStart(4, '0')}`;
}
export const publicChange = (c: Change): Change => ({ ...c, sockets: c.sockets.map((x) => ({ ...x, hub: hubAlias(x.hub) })) });

/** For passing on: only what concerns the board, serial ports and connected devices. No serial numbers, and no names that people gave to their devices. */
export function publicSnapshot(s: Snapshot): Snapshot {
  const concerns = (text: string) => chipKind(text) === 'possible' || chipKind(text) === 'espressif';
  return {
    ...s,
    sockets: s.sockets.map((x) => ({ ...x, hub: hubAlias(x.hub) })),
    devices: s.devices
      .filter((d) => d.present || d.class === 'Ports' || concerns(d.id))
      .map((d) => ({ ...d, id: shortId(d.id), parent: d.parent && shortId(d.parent), ...(d.class === 'Ports' || concerns(d.id) ? {} : { name: null, reported: null }) })),
    history: s.history.filter((h) => concerns(h.text)).map((h) => ({ ...h, text: withoutSerial(h.text) })),
  };
}
