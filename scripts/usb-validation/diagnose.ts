/**
 * Finds out how far an NPG Lite gets on this computer, step by step, and says so in plain words.
 *
 *   npm.cmd run usb                                  look only: sockets, devices, ports, history
 *   npm.cmd run usb -- --watch                       and wait for the board, showing every change (Ctrl+C ends it)
 *   npm.cmd run usb -- --connect [--port=COM5]       ask the board, receive for 30 s and measure
 *   … --seconds=60   … --out=DIR                     how long; save the log and the bytes
 *
 * USB ONLY, NO ELECTRODES. It sends the commands of Chords (STOP, WHORU, START) and writes nothing to the board.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Block, artificialBoard, openPort, writeBlock } from './board';
import { Finding, Session, Snapshot, TITLE, chipKind, choosePort, comName, judgeSession, judgeWindows, publicSnapshot, runSession, withoutSerial } from './diagnosis';
import { askWindows } from './windows';

const has = (name: string) => process.argv.includes(`--${name}`);
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const seconds = Number(arg('seconds') ?? 30);
const out = arg('out');
const lines: string[] = [];
const say = (text = '') => {
  lines.push(text);
  console.log(text);
};
const report: Record<string, unknown> = { format: 'npg-lite-usb-diagnosis', version: 1, startedAt: new Date().toISOString() };

function show(f: Finding): void {
  say(`\n=> ${TITLE[f.stage].toUpperCase()}`);
  for (const [title, list] of [['Confirmed', f.confirmed], ['Suspected', f.suspected], ['Unknown', f.unknown], ['Next', f.next]] as const) {
    if (!list.length) continue;
    say(`\n${title}:`);
    for (const x of list) say(`  - ${x}`);
  }
}

function describeWindows(s: Snapshot): void {
  say(`\nSerial ports now: ${s.ports.join(', ') || 'none'}`);
  for (const d of s.devices.filter((x) => x.present && x.class === 'Ports')) say(`  ${comName(d) ?? d.name}  ${/VID_[0-9A-F]{4}&PID_[0-9A-F]{4}/i.exec(d.id)?.[0] ?? 'not USB'}  ${{ possible: 'could be an NPG Lite', espressif: 'ESP32 with other USB software', bridge: 'USB-to-serial chip, not used by the NPG Lite', other: 'not an NPG Lite' }[chipKind(d.id)]}`);
  say('\nUSB sockets:');
  for (const x of s.sockets) say(`  ${x.hub.split('\\').at(-1)} / ${x.port}  ${x.outside === false ? 'inside ' : x.typeC ? 'USB-C  ' : 'outside'}  ${x.state}${x.usb ? `  ${x.usb}` : ''}`);
}

const save = (capture: Buffer[]) => {
  if (!out) return;
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'usb-diagnosis.txt'), `${lines.join('\n')}\n`);
  writeFileSync(path.join(out, 'usb-diagnosis.json'), withoutSerial(JSON.stringify(report, null, 1)));
  if (capture.length) writeFileSync(path.join(out, 'usb-diagnosis.bin'), Buffer.concat(capture));
  console.log(`\nSaved in ${path.resolve(out)}`);
};

async function connect(port: string): Promise<Session> {
  const capture: Buffer[] = [];
  const first: number[] = [];
  say(`\nConnecting to ${port}. No electrodes, please.`);
  const session = await runSession(() => (port === 'artificial' ? Promise.resolve(artificialBoard()) : openPort(port)), port, {
    seconds,
    say: (t) => say(`  ${t}`),
    keep: (b: Block) => {
      if (out) capture.push(writeBlock(b));
      if (first.length < 256) first.push(...b.bytes.slice(0, 256 - first.length));
    },
  });
  report.session = { ...session, firstBytes: first.map((b) => b.toString(16).padStart(2, '0')).join(' ') };
  if (session.kind === 'ARTIFICIAL') say('\nTHIS WAS THE ARTIFICIAL BOARD. It says nothing about a real one.');
  const finding = judgeSession(session);
  report.finding = finding;
  show(finding);
  save(capture);
  return session;
}

if (arg('port') === 'artificial') {
  await connect('artificial');
  process.exit(0);
}

say('Looking at Windows, about 5 seconds …');
let ports: string[] = [];
let arrived: (port: string) => void = () => {};
const { snapshot, stop } = await askWindows(has('watch'), (c) => {
  for (const s of c.sockets) say(`${c.at.slice(11)}  socket ${s.hub.split('\\').at(-1)} / ${s.port}: ${s.state}${s.usb ? `, ${s.usb}${chipKind(s.usb) === 'possible' ? ' (could be an NPG Lite)' : ''}` : ''}`);
  for (const p of c.ports) if (!ports.includes(p)) say(`${c.at.slice(11)}  ${p} appeared`), arrived(p);
  for (const p of ports) if (!c.ports.includes(p)) say(`${c.at.slice(11)}  ${p} is gone`);
  ports = c.ports;
  ((report.changes ??= []) as unknown[]).push(c);
});
ports = snapshot.ports;
report.windows = publicSnapshot(snapshot);
describeWindows(snapshot);
let finding = judgeWindows(snapshot);
report.finding = finding;
show(finding);

if (has('watch') && finding.stage !== 'port-ready') {
  say('\nWaiting. Plug the board in now. Ctrl+C ends this.');
  await new Promise<void>((resolve) => (arrived = () => resolve()));
  stop();
  // Windows needs a moment to name the new port.
  await new Promise((r) => setTimeout(r, 1500));
  const again = await askWindows(false);
  report.windows = publicSnapshot(again.snapshot);
  finding = judgeWindows(again.snapshot);
  report.finding = finding;
  Object.assign(snapshot, again.snapshot);
  show(finding);
} else stop();

const { port, why } = choosePort(snapshot, arg('port'));
if (has('connect') && port) await connect(port);
else {
  if (has('connect')) say(`\n${why}`);
  save([]);
}
process.exit(0);
