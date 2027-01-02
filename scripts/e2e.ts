/**
 * Browser tests of complete user journeys against a production build.
 *
 *   npm run e2e                    all tests
 *   npm run e2e -- write           tests whose name contains "write"
 *   npm run e2e -- --part=1/2      only every second test, to run two halves at the same time
 *   npm run e2e -- --shots=DIR     also saves screenshots of every screen
 *
 * Speech is replaced by a stand-in, because a test run has no loudspeaker. It
 * proves what the app asks to be spoken, not that a voice is heard.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { Browser, Page, sleep } from './browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const only = args.find((a) => !a.startsWith('--'));
const shots = args.find((a) => a.startsWith('--shots='))?.slice(8);
const work = mkdtempSync(path.join(tmpdir(), 'neurobridge-build-'));
const AUDIT = readFileSync(path.join(root, 'scripts/audit.js'), 'utf8');

const SPEECH_STUB = `
  window.__spoken = [];
  window.__speechFails = false;
  let current = null;
  Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => [], addEventListener() {}, removeEventListener() {},
    speak(u) {
      window.__spoken.push(u.text);
      current = u;
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => {
        if (current !== u) return;
        current = null;
        window.__speechFails ? u.onerror?.({ error: 'synthesis-failed' }) : u.onend?.();
      }, window.__speechMs ?? 250);
    },
    cancel() { const u = current; current = null; setTimeout(() => u?.onerror?.({ error: 'interrupted' }), 5); },
  } });`;

const BLUETOOTH_STUB = `
  (() => {
    const make = () => Object.assign(new EventTarget(), { startNotifications: async () => {}, value: undefined });
    const data = make(), battery = make(), control = make();
    const device = Object.assign(new EventTarget(), { name: 'NPG-Lite-3CH:AA:BB' });
    let timer, counter = 0, n = 0;
    window.__eye = { h: 0, v: 0 };
    Object.defineProperty(window, '__samples', { get: () => n });
    window.__commands = [];
    control.writeValueWithResponse = async (bytes) => {
      const text = new TextDecoder().decode(bytes);
      window.__commands.push(text);
      clearInterval(timer);
      if (text !== 'START') return;
      const packet = () => {
        const bytes = [];
        for (let i = 0; i < 10; i++) {
          bytes.push(counter); counter = (counter + 1) % 256; n++;
          const noise = () => Math.round((Math.random() - 0.5) * 8);
          for (const v of [2048 + window.__eye.h + noise(), 2048 + window.__eye.v + noise(), 2048]) bytes.push(v >> 8, v & 255);
        }
        data.value = new DataView(Uint8Array.from(bytes).buffer);
        data.dispatchEvent(new Event('characteristicvaluechanged'));
      };
      // A board has a clock of its own: when this busy page is late, it still sends 500 samples per second.
      const began = performance.now();
      let sent = 0;
      timer = setInterval(() => { for (; sent < (performance.now() - began) / 20; sent++) packet(); }, 20);
      battery.value = new DataView(Uint8Array.from([76]).buffer);
      battery.dispatchEvent(new Event('characteristicvaluechanged'));
    };
    const byId = (id) => id.startsWith('beb5483e') ? data : id.startsWith('f633d0ec') ? battery : control;
    device.gatt = { connected: true, disconnect() { clearInterval(timer); },
      connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async (id) => byId(id) }) }) };
    window.__unplug = () => { clearInterval(timer); device.dispatchEvent(new Event('gattserverdisconnected')); };
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device } });
  })();`;

/** Chrome draws a canvas in another way once its pixels were read a few times. This keeps it to one way, so pictures can be compared. */
const STEADY_CANVAS = `
  (() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, options, ...more) {
      return get.call(this, kind, kind === '2d' ? { ...options, willReadFrequently: true } : options, ...more);
    };
  })();`;

/** Counts what is really drawn in 3D, and can take WebGL away from the page. */
const STAGE_WATCH = `
  window.__drawn = 0;
  window.__stages = [];
  (() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      if (kind.startsWith('webgl') && sessionStorage.getItem('no3d')) return null;
      const c = get.call(this, kind, ...more);
      if (c && kind === 'webgl2' && !window.__stages.includes(c)) window.__stages.push(c);
      return c;
    };
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...a) { window.__drawn++; return draw.apply(this, a); };
  })();`;
const settingsBefore = (settings: object) => `localStorage.getItem('neurobridge.settings.v1') ?? localStorage.setItem('neurobridge.settings.v1', '${JSON.stringify(settings)}');`;
const drawn = async (p: Page, ms: number) => {
  const from = await p.eval<number>('window.__drawn');
  await sleep(ms);
  return (await p.eval<number>('window.__drawn')) - from;
};

/** What goes wrong next: 'none' chosen, no 'adapter', or a 'fail'ing connection. */
const BLUETOOTH_FAILS = `${BLUETOOTH_STUB}
  (() => {
    const real = navigator.bluetooth.requestDevice;
    window.__wrong = null;
    navigator.bluetooth.requestDevice = async () => {
      if (__wrong === 'none') throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
      if (__wrong === 'adapter') throw new DOMException('Bluetooth adapter not available.', 'NotFoundError');
      const device = await real();
      if (!device.__wrapped) {
        const connect = device.gatt.connect;
        device.gatt.connect = async () => {
          await new Promise((r) => setTimeout(r, 300));
          if (__wrong === 'fail') throw new DOMException('Connection attempt failed.', 'NetworkError');
          return connect();
        };
        device.__wrapped = true;
      }
      return device;
    };
  })();`;
/**
 * Artificial USB board. It behaves as the published USB firmware does: STOP keeps it busy, WHORU is
 * answered in text, frames follow START. `__usb` says what goes wrong, and `signal` what is added to input c.
 * `burst`: so many bundles of ten samples more, at once. Time is counted in samples, so minutes pass in a moment.
 */
const USB_STUB = `
  window.__usb = { reply: 'NPG-LITE-6CH', wrong: null, commands: [], opened: 0, closed: 0, hold: false, drop: false, skip: 0, dropped: 0, burst: 0 };
  (() => {
    let feed, timer, busy = Promise.resolve(), counter = 0, made = 0;
    Object.defineProperty(__usb, 'made', { get: () => made });
    /** hold: samples are made on time but reach the page late. drop: they never reach it. skip: so many bundles of ten do not. */
    const held = [];
    const stream = () => new ReadableStream({ start: (c) => { feed = c; } });
    const text = (s) => feed.enqueue(new TextEncoder().encode(s));
    const tenFrames = () => {
      const out = [];
      for (let i = 0; i < 10; i++) {
        counter = (counter + 1) % 256;
        out.push(0xc7, 0x7c, counter);
        for (let c = 0; c < 6; c++) { const v = __usb.wrong === 'values' ? 0xffff : 2040 + c + Math.round(Math.random() * 8) + (__usb.signal?.(c) ?? 0), w = __usb.exact ? __usb.exact(c, made) : v; out.push(w >> 8, w & 255); }
        out.push(1);
        made++;
      }
      if (__usb.drop || __usb.skip) { __usb.skip = Math.max(0, __usb.skip - 1); __usb.dropped += 10; return; }
      held.push(...out);
      if (__usb.hold) return;
      feed.enqueue(Uint8Array.from(held.splice(0)));
    };
    // A board has a clock of its own: when this busy page is late, it still sends 500 samples per second.
    let began = 0, sent = 0;
    const frames = () => { for (; sent < (performance.now() - began) / 20; sent++) tenFrames(); for (; __usb.burst > 0; __usb.burst--) tenFrames(); };
    const port = {
      readable: null, writable: null,
      getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
      open: async (o) => {
        if (__usb.wrong === 'taken') throw new DOMException('Failed to open serial port.', 'NetworkError');
        if (o.baudRate !== 230400) throw new Error('wrong speed');
        __usb.opened++;
        port.readable = stream();
        text('ESP-ROM: artificial start message\\r\\n');
        port.writable = new WritableStream({ write: (bytes) => {
          const command = new TextDecoder().decode(bytes).trim();
          __usb.commands.push(command);
          busy = busy.then(async () => {
            clearInterval(timer);
            if (command === 'STOP') await new Promise((r) => setTimeout(r, 200));
            if (command === 'WHORU' && __usb.reply) text(__usb.reply + '\\r\\n');
            if (command === 'START' && __usb.wrong !== 'silent') { began = performance.now(); sent = 0; timer = setInterval(frames, 20); }
          }).catch(() => {});
        } });
      },
      close: async () => { clearInterval(timer); __usb.closed++; port.readable = port.writable = null; },
    };
    /** The browser's own reaction to a full buffer: this stream fails, a new one takes over. */
    window.__overflow = () => { const old = feed; port.readable = stream(); old.error(new DOMException('Buffer overrun', 'BufferOverrunError')); };
    window.__pull = () => { clearInterval(timer); port.readable = null; feed.error(new DOMException('The device has been lost.', 'NetworkError')); };
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => {
      if (__usb.wrong === 'denied') throw new DOMException('Access denied by policy.', 'SecurityError');
      return port;
    } } });
  })();`;
/**
 * An artificial Windows: answers the page in place of the local server, with sockets and ports as the test wants them.
 * `plug` and `unplug` do what a real computer reports one after another.
 */
const WINDOWS_STUB = `{
  const real = window.fetch.bind(window);
  let out = null;
  const socket = (port, code, state, usb = null) => ({ hub: 'Hub test', port, code, state, usb, revision: null, outside: true, typeC: false });
  const text = (m) => out.enqueue(new TextEncoder().encode(JSON.stringify(m) + '\\n'));
  const look = (sockets, ports, devices) => text({ kind: 'snapshot', at: new Date().toISOString(), windows: 'Windows test', started: new Date().toISOString(), ports, sockets, devices, history: [], power: [], installationBlocked: false });
  const change = (sockets, ports) => text({ kind: 'change', at: new Date().toISOString(), sockets, ports });
  const device = (name, kind, driver) => ({ id: 'USB\\\\VID_303A&PID_1001' + (kind === 'Ports' ? '&MI_00' : ''), name, class: kind, present: true, problem: 0, service: null, driver, arrived: null, removed: null });
  const free = [socket(1, 0, 'nothing connected'), socket(2, 0, 'nothing connected')];
  window.__windows = {
    asked: 0,
    empty: () => look(free, [], []),
    naming: () => change([socket(2, 9, 'being asked')], []),
    plug: () => { change([socket(2, 1, 'connected', '303A:1001')], ['COM7']); look([free[0], socket(2, 1, 'connected', '303A:1001')], ['COM7'], [device('USB Serial Device (COM7)', 'Ports', 'usbser.inf')]); },
    fault: () => change([socket(2, 2, 'device failed to say what it is')], []),
    unplug: () => { change([free[1]], []); look(free, [], []); },
    end: () => out.close(),
  };
  window.fetch = async (url, o) => {
    if (!String(url).endsWith('/__neurobridge/usb')) return real(url, o);
    __windows.asked++;
    const body = new ReadableStream({ start(c) { out = c; } });
    o.signal.addEventListener('abort', () => { try { out.error(new DOMException('', 'AbortError')); } catch {} });
    look(free, [], []);
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
  };
}`;
const NO_DEVICE_APIS = `delete Navigator.prototype.bluetooth; delete Navigator.prototype.serial;`;
/** Keeps what the app offers for download, as text. */
const DOWNLOADS = `window.__files = []; { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => __files.push(t)); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () {}; }`;

/** The words written into a canvas during the last second. */
const CANVAS_WORDS = `{ const write = CanvasRenderingContext2D.prototype.fillText, last = [];
  CanvasRenderingContext2D.prototype.fillText = function (t, ...at) { last.push([performance.now(), this.canvas.dataset.testid, t]); if (last.length > 4000) last.splice(0, 2000); return write.call(this, t, ...at); };
  window.__said = (id, words) => last.some(([at, canvas, t]) => canvas === id && performance.now() - at < 1000 && t.includes(words)); }`;

let base = '';
let browser: Browser;
type Test = [name: string, run: (p: Page) => Promise<void>, options?: { before?: string; width?: number; height?: number; url?: string }];

const nav = (p: Page, name: string) => p.click(name, 'nav');
/** One eye movement at human pace: half a second after the last reaction, clear of the 300 ms guard. */
/**
 * Waits for `when`, then `ms`, then presses a simulator button, all inside the page. Sent as separate commands,
 * the click can come late on a busy computer, when the highlight or the page has already moved on.
 */
const eyesAfter = async (p: Page, name: string, ms: number, when = 'true') => {
  const result = await p.eval<string>(`(async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    for (const end = performance.now() + 8000; !(${when}); await wait(10)) if (performance.now() > end) return 'timed out waiting for the right moment';
    await wait(${ms});
    // An open question has its own simulator buttons; those behind it cannot be reached.
    const find = () => [...document.querySelectorAll('[aria-label="Simulate an eye movement"] button')].find((e) => e.getClientRects().length && !e.disabled && (document.querySelector('dialog[open]')?.contains(e) ?? true) && (e.getAttribute('aria-label') || e.innerText).replace(/\\s+/g, ' ').trim() === ${JSON.stringify(name)});
    for (const end = performance.now() + 8000; !find(); await wait(10)) if (performance.now() > end) return 'button not found';
    const e = find();
    e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = e.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!top || !(e.contains(top) || top.contains(e))) return 'covered by another element';
    e.click();
    return '';
  })()`);
  assert.equal(result, '', `simulator button “${name}”`);
};
const eyes = (p: Page, name: 'Look left' | 'Look right' | 'Blink' | 'Double blink') => eyesAfter(p, name, 500);
/** Moves the artificial eyes during one calibration step, 0.3 s after its measurement has begun. */
const during = async (p: Page, step: string, h: number, v: number, times = 1) => {
  const seen = await p.eval<boolean>(`(async () => {
    const wait = (t) => new Promise((r) => setTimeout(r, t));
    for (const end = performance.now() + 8000; !/${step}[\\s\\S]*Measuring now/.test(document.querySelector('main .nb-card .relative').innerText); await wait(10)) if (performance.now() > end) return false;
    if (${times}) await wait(300);
    for (let n = 0; n < ${times}; n++) for (let i = 0; i <= 30; i++) { const s = Math.sin(i / 30 * Math.PI); __eye.h = Math.round(${h} * s); __eye.v = Math.round(${v} * s); await wait(15); }
    return true;
  })()`);
  assert.ok(seen, `the step “${step}” was not measured in time`);
};
/**
 * Half a second of movement by the clock of the artificial board, 500 samples a second. By the clock of a busy page the
 * same movement would reach the app in another shape each time, and sometimes too flat to be one.
 */
const boardMove = (p: Page, h: number, v: number) =>
  p.eval(`(async () => {
    const from = __samples;
    const at = (peak) => Math.round(peak * Math.sin(Math.min(1, (__samples - from) / 240) * Math.PI));
    window.__eye = { get h() { return at(${h}); }, get v() { return at(${v}); } };
    while (__samples - from < 240) await new Promise((r) => setTimeout(r, 10));
    window.__eye = { h: 0, v: 0 };
  })()`);
/**
 * The app first needs a resting level, measured in samples. On a busy computer the artificial board sends fewer of them
 * in a second than a real one, so the pause before a movement is counted in samples too.
 */
const boardRest = (p: Page) => p.eval(`(async () => { for (const from = __samples; __samples - from < 1000; ) await new Promise((r) => setTimeout(r, 10)); })()`);
const title = (p: Page) => p.eval<string>(`document.querySelector('h1').innerText`);
const message = (p: Page) => p.eval<string>(`document.querySelector('#message').value`);
const spoken = (p: Page) => p.eval<string[]>('window.__spoken');
const stored = <T>(p: Page, key: string) => p.eval<T>(`JSON.parse(localStorage.getItem('neurobridge.${key}.v1'))`);
const titleIs = (p: Page, t: string) => p.until(`document.querySelector('h1').innerText === ${JSON.stringify(t)}`);

const advanced = async (p: Page, section: string) => {
  await nav(p, 'Advanced Settings');
  await p.click(section, 'nav[aria-label="Advanced sections"]');
  await p.until(`document.querySelector('[data-section] h3')?.innerText === ${JSON.stringify(section)}`);
};
/** Moves a slider or list the way React notices. */
const set = (p: Page, label: string, value: string | number) =>
  p.eval(`(() => {
    const e = document.querySelector('main [aria-label=${JSON.stringify(label)}]');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(String(value))});
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  })()`);
const connectionIs = (p: Page, state: string) => p.until(`document.querySelector('[data-testid=connection-overview]').dataset.state === ${JSON.stringify(state)}`);
const sourceIs = (p: Page, kind: string) => p.until(`document.querySelector('[data-testid=source-badge]').dataset.source === '${kind}'`);
/** Confirms the safety line that unlocks USB. */
const usbSafe = async (p: Page) => {
  await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('No electrodes are attached')).click()`);
  // The focus moves to the checkbox, and the page scrolls there smoothly. A click measured meanwhile lands beside its button.
  await still(p);
};
/** A new screen slides in. A click measured before that ends lands beside the button. */
const still = (p: Page) =>
  p.eval(`(async () => {
    for (let last = '', same = 0; same < 8; ) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = [...document.querySelectorAll('main button')].map((b) => b.getBoundingClientRect().top).join();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  })()`);
const says = (p: Page, text: string) => p.until(`document.querySelector('main').innerText.includes(${JSON.stringify(text)})`);

/** Another choice in the list with this label. */
const choose = async (p: Page, label: string, value: string) => {
  const find = `[...document.querySelectorAll('main label')].find((l) => l.innerText.startsWith(${JSON.stringify(label)}))?.querySelector('select')`;
  await p.until(find);
  await p.eval(`(() => {
    const e = ${find};
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(value)});
    e.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
};
const usbLive = async (p: Page) => {
  await advanced(p, 'Device Connection');
  await usbSafe(p);
  await p.click('Connect by USB', 'main');
  await sourceIs(p, 'LIVE');
};
const bluetoothLive = async (p: Page) => {
  await nav(p, 'Device');
  await still(p);
  await p.click('Connect by Bluetooth', 'main');
  await sourceIs(p, 'LIVE');
};
const hwTab = async (p: Page, name: 'Overview' | 'USB diagnostics' | 'Connection check' | 'Signal quality') => {
  await p.click(name, '[aria-label="Area of the Hardware Centre"]');
  await p.until(`[...document.querySelectorAll('[aria-label="Area of the Hardware Centre"] button')].find((b) => b.innerText === ${JSON.stringify(name)}).getAttribute('aria-pressed') === 'true'`);
};
const hwState = (p: Page, state: string, ms = 8000) => p.until(`document.querySelector('[data-testid=hw-state]')?.dataset.state === ${JSON.stringify(state)}`, ms);
/** States of the eight steps, in their order. */
const hwSteps = (p: Page) => p.eval<string[]>(`[...document.querySelectorAll('.nb-way > [data-step]')].map((e) => e.dataset.state)`);
const hwStep = (p: Page, step: string, state: string, ms = 8000) => p.until(`document.querySelector('.nb-way > [data-step=${step}]')?.dataset.state === '${state}'`, ms);
/** Connects on the page of the connection check itself. */
const hwConnect = async (p: Page) => {
  await still(p);
  if (!(await p.eval(`document.querySelector('main .nb-check input').checked`))) await usbSafe(p);
  await p.click('Choose port and connect', 'main');
};
/** A pure tone on the horizontal input of the artificial board, by the count of its own samples. */
const toneOnEyes = (hz: number, peak: number) => `window.__eye = { get h() { return Math.round(${peak} * Math.sin((2 * Math.PI * ${hz} * __samples) / 500)); }, v: 0 }`;

const VIEWS = ['Dashboard', 'Read', 'Write', 'Help', 'Phrase Library', 'EOG Control Centre', 'Recordings', 'Session Analytics', 'Recognition', 'Device', 'Hardware Centre', 'Calibration', 'Signal Monitor', 'Signal Visualizer', 'FFT Visualizer', 'Processing Lab', 'Session History', 'Settings', 'Advanced Settings'];
const SECTIONS = ['Device Connection', 'Connection Diagnostics', 'Timing & Scanning', 'Signal Configuration', 'Gesture Configuration', 'Calibration Management', 'Communication Settings', 'Accessibility & Display', 'Recording & Data', 'System Information'];
/** Every page of the advanced settings: the overview, then the sections. */
const PAGES = ['Overview', ...SECTIONS];

const tests: Test[] = [
  ['dashboard and read by eye only', async (p) => {
    await eyes(p, 'Look right');
    await p.until(`document.querySelector('[data-testid=mode-read]').getAttribute('aria-current')`);
    await eyes(p, 'Blink');
    await titleIs(p, 'Read');
    await eyes(p, 'Look right');
    await p.until(`document.querySelector('[data-testid=read-position]').innerText.startsWith('Sentence 2')`);
    await p.eval('window.__speechMs = 60000');
    await eyes(p, 'Blink');
    await p.until('window.__spoken.length === 1');
    assert.match((await spoken(p))[0], /electrodes/);
    await eyes(p, 'Blink');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText === 'Read aloud')`);
    await eyes(p, 'Double blink');
    await titleIs(p, 'Dashboard');
    const [entry] = await stored<Array<{ dataSource: string; type: string }>>(p, 'sessions');
    assert.deepEqual([entry.type, entry.dataSource], ['read', 'simulated']);
  }],

  ['read aloud continues by itself and stops when speech fails', async (p) => {
    await nav(p, 'Read');
    // Five sentences. Shorter ones would all be over before "Stop" is pressed on a busy computer.
    await p.eval('window.__speechMs = 1500');
    await p.click('Read aloud', 'main');
    await p.until('window.__spoken.length >= 3');
    await p.click('Stop', 'main');
    const n = (await spoken(p)).length;
    assert.ok(n < 5, 'stopped before the end');
    await sleep(2000); // longer than one sentence
    assert.equal((await spoken(p)).length, n, 'nothing may be spoken after Stop');
    await p.eval('window.__speechMs = 250; window.__speechFails = true');
    await p.click('Read aloud', 'main');
    await p.until(`document.querySelector('[role=alert]')`);
    await sleep(500);
    assert.equal((await spoken(p)).length, n + 1, 'a failure must not run through the text');
  }],

  ['read aloud: after Stop, late reports of the voice change nothing', async (p) => {
    await nav(p, 'Read');
    // A voice that the test moves by hand, so that the speed of the computer has no part in it. It reports everything, also about texts that were given up.
    await p.eval(`(() => { window.__all = []; window.__cancelled = 0; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; speechSynthesis.cancel = () => { __cancelled++; }; })()`);
    const button = (name: string) => p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === '${name}')`);
    const idle = async (n: number, when: string) => {
      await sleep(250);
      assert.equal((await spoken(p)).length, n, `spoken again ${when}`);
      assert.deepEqual(await p.eval(`[[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop'), !!document.querySelector('.nb-voice'), document.querySelector('main').innerText.includes('Reading aloud.')]`), [false, false, false], `shown as speaking ${when}`);
    };
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 1');
    await p.eval('__all[0].onstart(); __all[0].onend()');
    await p.until('__all.length === 2');
    await p.eval('__all[1].onstart()');
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    const before = await p.eval<number>('__cancelled');
    await p.click('Stop', 'main');
    await button('Read aloud');
    assert.ok((await p.eval<number>('__cancelled')) > before, 'the voice itself is told to be silent');
    for (const late of ['onstart()', 'onend()', `onerror({ error: 'interrupted' })`, `onerror({ error: 'synthesis-failed' })`]) {
      await p.eval(`__all[1].${late}; __all[0].onend()`);
      await idle(2, `after a late ${late}`);
    }
    assert.equal(await p.eval(`!!document.querySelector('[role=alert]')`), false, 'the failure of a text that was given up is no failure');
    // Late reports also must not end or continue the next reading.
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 3');
    await p.eval(`__all[2].onstart(); __all[1].onend(); __all[1].onerror({ error: 'synthesis-failed' })`);
    await sleep(250);
    assert.equal((await spoken(p)).length, 3);
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    // A voice that fails while it speaks: an error in words, nothing shown as running, nothing read on.
    await p.eval(`__all[2].onerror({ error: 'synthesis-failed' })`);
    await p.until(`document.querySelector('[role=alert]')?.innerText.includes('could not be spoken')`);
    await idle(3, 'after a failure');
  }],

  ['read aloud: a press or blink meant for Stop does not start the last sentence again', async (p) => {
    await nav(p, 'Read');
    await p.eval(`(() => { window.__all = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; })()`);
    const last = `document.querySelectorAll('article .nb-sentence')[document.querySelectorAll('article .nb-sentence').length - 1]`;
    const press = `[...document.querySelectorAll('main button')].find((b) => ['Stop', 'Read aloud'].includes(b.innerText.trim())).click()`;
    const finished = `document.querySelector('main').innerText.includes('Finished reading.')`;
    await p.eval(`${last}.click()`);
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 1');
    await p.eval('__all[0].onstart()');
    // The text ends, and the press that was meant for “Stop” comes as soon as the button has changed.
    const late = await p.eval<number>(`new Promise((done) => { __all[0].onend(); const end = performance.now(); const look = () => { if (!${finished}) return setTimeout(look); const after = performance.now() - end; ${press}; done(after); }; look(); })`);
    await sleep(300);
    assert.equal(await p.eval('__all.length'), 1, `a press ${Math.round(late)} ms after the end started the sentence again`);
    assert.ok(await p.eval(finished));
    // Once the end could be seen, the same button reads again, as always.
    await sleep(600);
    await p.eval(press);
    await p.until('__all.length === 2');
    // The same with the eyes: the blink began while the voice was speaking, and the text ended before it was recognised.
    await p.eval(`__all[1].onstart(); undefined`);
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    await eyes(p, 'Blink');
    await p.eval('__all[1].onend()');
    await sleep(1500);
    assert.equal(await p.eval('__all.length'), 2, 'the blink started the sentence again');
  }],

  ['read aloud: Stop before the voice has begun, between two sentences, and pressed several times', async (p) => {
    await nav(p, 'Read');
    await p.eval(`(() => { window.__all = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; window.__press = (name) => { const b = [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === name); b?.click(); return !!b; }; })()`);
    const quiet = async (n: number, when: string) => {
      await sleep(400);
      assert.equal(await p.eval('__all.length'), n, `spoken again ${when}`);
      assert.equal(await p.eval(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop') || document.querySelector('main').innerText.includes('Reading aloud.')`), false, `shown as speaking ${when}`);
    };
    // Asked for, but the voice has not begun.
    await p.click('Read aloud', 'main');
    await p.until(`document.querySelector('main').innerText.includes('Waiting for the voice to start.')`);
    await p.click('Stop', 'main');
    await p.eval('__all[0].onstart(); __all[0].onend()');
    await quiet(1, 'after Stop before the voice had begun');
    // A sentence has ended, the next one is asked for and has not begun.
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 2');
    await p.eval('__all[1].onstart(); __all[1].onend()');
    await p.until('__all.length === 3');
    await p.click('Stop', 'main');
    await p.eval('__all[2].onstart(); __all[2].onend()');
    await quiet(3, 'after Stop between two sentences');
    // In the very same moment: just before the end of a sentence, and just after it, before the page has changed.
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 4');
    await p.eval('__all[3].onstart()');
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    assert.ok(await p.eval(`(() => { const hit = __press('Stop'); __all[3].onend(); return hit; })()`));
    await quiet(4, 'after Stop just before the end of a sentence');
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 5');
    await p.eval('__all[4].onstart()');
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    assert.ok(await p.eval(`(() => { __all[4].onend(); return __press('Stop'); })()`));
    const n = await p.eval<number>('__all.length');
    await p.eval('__all.at(-1).onstart(); __all.at(-1).onend()');
    await quiet(n, 'after Stop just after the end of a sentence');
    // A trembling hand presses more than once. The button then already says “Read aloud”.
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until(`__all.length === ${n + 1}`);
    await p.eval('__all.at(-1).onstart()');
    await p.until(`document.querySelector('main').innerText.includes('Reading aloud.')`);
    await p.eval(`new Promise((done) => { __press('Stop'); const again = () => (__press('Read aloud') ? (__press('Read aloud'), done()) : setTimeout(again)); again(); })`);
    await quiet(n + 1, 'by pressing Stop several times');
    await sleep(600);
    await p.click('Read aloud', 'main');
    await p.until(`__all.length === ${n + 2}`);
  }],

  ['a voice that falls silent without a report ends in an error, and one that speaks for long does not', async (p) => {
    await nav(p, 'Read');
    await p.eval(`(() => { window.__all = []; speechSynthesis.speaking = true; speechSynthesis.pending = false; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; })()`);
    await p.click('Read aloud', 'main');
    await p.until('__all.length === 1');
    await p.eval('__all[0].onstart()');
    await sleep(6000);
    assert.ok(await p.eval(`document.querySelector('main').innerText.includes('Reading aloud.') && !document.querySelector('[role=alert]')`), 'a long sentence is not cut off');
    await p.eval('speechSynthesis.speaking = false');
    await p.until(`document.querySelector('[role=alert]')?.innerText.includes('The voice stopped before the end')`, 15000);
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop') || document.querySelector('main').innerText.includes('Reading aloud.')`), false);
    await p.eval('__all[0].onend()');
    await sleep(300);
    assert.equal((await spoken(p)).length, 1, 'the text must not go on by itself after the error');
  }],

  ['write: pressing “Stop speaking” twice does not speak the message again', async (p) => {
    await nav(p, 'Write');
    await p.eval(`(() => { window.__all = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; window.__press = (name) => { const b = [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === name); b?.click(); return !!b; }; })()`);
    await p.click('A', '[data-testid=keyboard]');
    const ask = async () => {
      await p.click('Speak message', 'main');
      await p.until(`window.__asked = [...document.querySelectorAll('main button')].some((b) => ['Confirm', 'Stop speaking'].includes(b.innerText.trim()))`);
      await p.eval(`__press('Confirm')`);
    };
    await ask();
    await p.until('__all.length === 1');
    await p.eval('__all[0].onstart()');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop speaking')`);
    await p.eval(`new Promise((done) => { __press('Stop speaking'); const again = () => (__press('Speak message') ? done() : setTimeout(again)); again(); })`);
    await sleep(400);
    assert.equal(await p.eval(`__all.length + [...document.querySelectorAll('main button')].filter((b) => b.innerText.trim() === 'Confirm').length`), 1, 'the second press asked for the message again');
    await sleep(600);
    await ask();
    await p.until('__all.length === 2');
  }],

  ['a voice that never starts ends in an error, and nothing is shown as speaking', async (p) => {
    await nav(p, 'Read');
    await p.eval(`(() => { window.__all = []; speechSynthesis.speak = (u) => { __spoken.push(u.text); __all.push(u); }; })()`);
    await p.click('Read aloud', 'main');
    await p.until(`document.querySelector('main').innerText.includes('Waiting for the voice to start.')`);
    await sleep(3000);
    assert.equal(await p.eval(`!!document.querySelector('[role=alert]')`), false, 'a slow voice gets its time');
    await p.until(`document.querySelector('[role=alert]')?.innerText.includes('The voice did not start')`, 15000);
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Stop') || document.querySelector('main').innerText.includes('Waiting for the voice')`), false);
    await p.eval('__all[0].onstart(); __all[0].onend()');
    await sleep(300);
    assert.equal((await spoken(p)).length, 1, 'the text must not go on by itself after the error');
  }],

  ['read aloud: a slow press on Stop counts, although the next sentence begins and moves the page', async (p) => {
    await p.size(1440, 760);
    await nav(p, 'Read');
    await p.eval('window.__speechMs = 1500');
    await p.click('Read aloud', 'main');
    const stop = `[...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Stop')`;
    await p.until(`window.__spoken.length >= 3 && ${stop}`);
    const at = await p.eval<{ x: number; y: number; n: number; scroll: number }>(`(() => { ${stop}.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = ${stop}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, n: __spoken.length, scroll: Math.round(scrollY) }; })()`);
    const mouse = (type: string) => p.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await mouse('mousePressed');
    await p.until(`window.__spoken.length > ${at.n}`);
    await sleep(400);
    assert.equal(await p.eval('Math.round(scrollY)'), at.scroll, 'the page waits while something is pressed');
    await mouse('mouseReleased');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Read aloud')`);
    const n = (await spoken(p)).length;
    assert.ok(n < 5, 'stopped before the end');
    await p.until(`Math.round(scrollY) !== ${at.scroll}`); // afterwards it follows the text
    await sleep(2000);
    assert.equal((await spoken(p)).length, n, 'nothing may be spoken after Stop');
  }],

  ...([[[1440, 1000, 'standard', 32], [1366, 768, 'xlarge', 44], [768, 700, 'standard', 32]], [[390, 844, 'standard', 24], [360, 640, 'xlarge', 32], [844, 390, 'standard', 24]]] as const).map((sizes): Test => [`read aloud: Stop stays on the screen at every sentence, ${sizes[0][0] > 1000 ? 'large' : 'small'} windows`, async (p) => {
    const looks = (from: number) => p.eval<string[]>(`(async () => {
      const wait = (t) => new Promise((r) => setTimeout(r, t));
      const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === t);
      const place = () => document.querySelector('[data-testid=read-position]').innerText;
      const hit = (e, x, y) => { const t = document.elementFromPoint(x, y); return !!t && e.contains(t); };
      const found = [], seen = new Set();
      for (const end = performance.now() + 9000; seen.size < 5 - ${from}; await wait(10)) {
        if (performance.now() > end) { found.push('only ' + [...seen]); break; }
        const now = place(), stop = button('Stop');
        if (!stop || seen.has(now)) continue;
        await wait(80); // the page follows the text at once
        if (place() !== now || !button('Stop')) continue;
        seen.add(now);
        const s = button('Stop').getBoundingClientRect();
        for (const y of [s.top + 3, s.top + s.height / 2, s.bottom - 3]) if (!hit(button('Stop'), s.left + s.width / 2, y)) { found.push(now + ': Stop is out of reach'); break; }
        const line = document.querySelector('article [aria-current=true]'), l = line.getBoundingClientRect();
        if (!hit(line, l.left + 30, l.top + 6)) found.push(now + ': the beginning of the sentence is covered');
      }
      return found;
    })()`);
    for (const [w, h, textScale, readFontSize] of sizes) {
      await p.size(w, h);
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify(${JSON.stringify({ textScale, readFontSize })}))`);
      await p.reload();
      // The number key works at every size; the navigation is behind a menu on small ones.
      await p.press('1');
      await titleIs(p, 'Read');
      await still(p); // nobody presses within the first milliseconds of a page
      await p.eval('window.__speechMs = 700'); // with less, a busy computer misses a sentence
      // Watching begins before the press. Asked for afterwards, it comes too late for the first sentences on a busy computer.
      const watching = looks(0);
      await p.click('Read aloud', 'main');
      assert.deepEqual(await watching, [], `${w}×${h}, ${textScale} text`);
      await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Read aloud')`);
      // Back to the beginning: now the page moves up, and the text must stop below the bar.
      await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Start again').click()`);
      await p.until(`document.querySelector('[data-testid=read-position]').innerText.startsWith('Sentence 1')`);
      await sleep(150);
      assert.ok(await p.eval(`(() => { const l = document.querySelector('article [aria-current=true]').getBoundingClientRect(); return document.querySelector('article [aria-current=true]').contains(document.elementFromPoint(l.left + 30, l.top + 6)); })()`), `${w}×${h}: the first sentence is covered`);
    }
  }]),

  ['read aloud: a blink stops in the middle of the text, with the page moved down', async (p) => {
    await p.size(1440, 760);
    await nav(p, 'Read');
    await p.eval('window.__speechMs = 60000');
    await p.eval(`document.querySelectorAll('article .nb-sentence')[3].click()`);
    await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === 'Read aloud').click()`);
    await says(p, 'Reading aloud.');
    const n = (await spoken(p)).length;
    await eyes(p, 'Blink');
    await says(p, 'Stopped at sentence 4.');
    await sleep(600);
    assert.equal((await spoken(p)).length, n, 'nothing may be spoken after a blink');
  }],

  ['reading aloud enters the history only when speech was possible', async (p) => {
    await nav(p, 'Settings');
    const speak = `document.querySelector('main [role=switch][aria-label="Speak aloud"]')`;
    await p.until(speak);
    await p.eval(`${speak}.click()`);
    await p.until(`${speak}.getAttribute('aria-checked') === 'false'`);
    await nav(p, 'Read');
    await p.click('Read aloud', 'main');
    await says(p, 'Speech is turned off');
    assert.deepEqual((await stored<unknown[] | null>(p, 'sessions')) ?? [], []);
  }],

  ['write and speak a message with blinks only', async (p) => {
    // Slow steps: this test is about the order of the movements. Fast steps have the next test.
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ scanIntervalMs: 3000 }))`);
    await p.reload();
    await nav(p, 'Write');
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Row 1')`);
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Key 1')`);
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('#message').value === 'I '`);
    // Look left from row 1 wraps to the last row, which holds Speak.
    await eyes(p, 'Look left');
    await p.until(`document.querySelector('[data-row="6"], [data-row="5"]:last-of-type')?.className.includes('nb-scan-row')`);
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Key 1')`);
    for (let i = 0; i < 4; i++) {
      await eyes(p, 'Look right');
      await sleep(900);
    }
    assert.equal(await p.eval(`document.querySelector('.nb-scan-key')?.innerText`), 'Speak');
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('[role=alertdialog]')`);
    assert.equal((await spoken(p)).length, 0, 'nothing is spoken before the confirmation');
    await eyes(p, 'Double blink');
    await p.until('window.__spoken.length === 1');
    assert.deepEqual(await spoken(p), ['I']);
    const [entry] = await stored<Array<{ dataSource: string }>>(p, 'sessions');
    assert.equal(entry.dataSource, 'simulated');
  }],

  ['write scanning selects what was highlighted during the blink', async (p) => {
    // Fast steps: by the time a blink is certain, the highlight has moved on.
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ scanIntervalMs: 600 }))`);
    await p.reload();
    await nav(p, 'Write');
    await p.click('Start scanning', 'main');
    // In the middle of the 600 ms step.
    await eyesAfter(p, 'Blink', 300, `document.querySelector('[data-testid=scan-status]').innerText.startsWith('Row 3')`);
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Key')`);
    assert.equal(await p.eval(`document.querySelector('.nb-scan-key').closest('[data-row]').dataset.row`), '2');
  }],

  ['write by mouse: undo, save, reopen, clear, and nothing lost on reload', async (p) => {
    await nav(p, 'Write');
    for (const k of ['H', 'I']) await p.click(k, '[data-testid=keyboard]');
    assert.equal(await message(p), 'HI');
    await p.click('Save', 'main');
    await p.click('Clear', 'section[aria-label=Message]');
    await p.click('Cancel', '[role=alertdialog]');
    assert.equal(await message(p), 'HI');
    await p.click('Clear', 'section[aria-label=Message]');
    await p.click('Confirm', '[role=alertdialog]');
    assert.equal(await message(p), '');
    await p.click('Undo', 'section[aria-label=Message]');
    assert.equal(await message(p), 'HI');
    await nav(p, 'Help');
    await nav(p, 'Write');
    assert.equal(await message(p), 'HI', 'the draft survives leaving the screen');
    await p.reload();
    await nav(p, 'Write');
    assert.equal(await message(p), 'HI', 'the draft survives a reload');
    await p.click('Saved (3)', 'main');
    await p.click('Add to Help', '[aria-label="Saved messages"]');
    await nav(p, 'Help');
    assert.match(await p.text(), /HI/);
    const sessions = await stored<Array<{ dataSource: string }>>(p, 'sessions');
    assert.ok(sessions.every((s) => s.dataSource === 'manual'), 'mouse input is not recorded as eye input');
  }],

  ['write by keyboard switch: space selects, arrows move, escape stops', async (p) => {
    // Slow steps: this test is about the keys. On a busy computer the highlight would move on before the next key arrives.
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ scanIntervalMs: 3500 }))`);
    await p.reload();
    await p.press('2');
    await titleIs(p, 'Write');
    await p.click('Start scanning', 'main');
    await p.press(' ');
    await p.until(`document.querySelector('.nb-scan-key')`);
    await p.press('ArrowRight');
    await sleep(350);
    assert.equal(await p.eval(`document.querySelector('.nb-scan-key').innerText`), 'PLEASE');
    await p.press(' ');
    await p.until(`document.querySelector('#message').value === 'PLEASE '`);
    await p.press('Escape');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Paused')`);
    await p.press('Escape');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText === 'Scanning is off'`);
  }],

  ['help by eye only, with confirmation and cancel', async (p) => {
    await nav(p, 'Help');
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('main .nb-scan-row')`);
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('dialog[open]')`);
    await eyes(p, 'Look left');
    await p.until(`!document.querySelector('dialog[open]')`);
    assert.equal((await spoken(p)).length, 0);
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('dialog[open]')`);
    assert.equal(await p.eval(`document.activeElement.innerText`), 'Cancel');
    await eyes(p, 'Double blink');
    await p.until('window.__spoken.length === 1');
    assert.equal(await title(p), 'Help', 'the confirming double blink must not also leave the screen');
  }],

  ['a question: every button works by keyboard, and only a click beside it closes it', async (p) => {
    const open = `document.querySelector('dialog[open]')`;
    const ask = async () => {
      await p.click('Discomfort or Pain', 'main');
      await p.until(open);
      await sleep(300);
    };
    const press = async (name: string, key: string) => {
      await p.eval(`[...document.querySelectorAll('dialog[open] button')].find((b) => b.innerText.trim() === ${JSON.stringify(name)}).focus()`);
      await p.press(key);
    };
    await nav(p, 'Help');
    await ask();
    await press('Blink', 'Enter');
    await sleep(1500);
    assert.equal(await p.eval(`!!${open}`), true, 'one blink neither confirms nor cancels');
    assert.equal((await spoken(p)).length, 0);
    await press('Double blink', ' ');
    await p.until('window.__spoken.length === 1');
    await p.until(`!${open}`);
    await ask();
    await press('Speak now', 'Enter');
    await p.until('window.__spoken.length === 2');
    await p.until(`!${open}`);
    await ask();
    await press('Cancel', 'Enter');
    await p.until(`!${open}`);
    await ask();
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: 5, y: 5, button: 'left', clickCount: 1 });
    await p.until(`!${open}`);
    assert.equal((await spoken(p)).length, 2, 'cancelled questions are not spoken');
  }],

  ['calibration on the simulator', async (p) => {
    await nav(p, 'Calibration');
    await p.click('Start all six steps', 'main');
    await p.until(`document.body.innerText.includes('Save and use')`, 30000);
    await p.click('Save and use', 'main');
    await p.until(`document.querySelector('main').innerText.includes('(1)')`);
    const [saved] = await stored<Array<{ source: string; conditions: { sampleRateHz: number }; thresholds: Record<string, number> }>>(p, 'calibrationProfiles');
    assert.equal(saved.source, 'SIMULATED');
    assert.equal(saved.conditions.sampleRateHz, 250);
    assert.ok(saved.thresholds.horizontalRightThresholdUv > 30);
    await nav(p, 'Dashboard');
    await eyes(p, 'Look right');
    await p.until(`document.querySelector('[data-testid=mode-read]').getAttribute('aria-current')`);
  }],

  ['calibration: a too noisy result cannot be saved, and what the message advises helps', async (p) => {
    const save = `[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Save and use')`;
    /** Sets a field of the simulator the way React notices. */
    const adjust = (label: string, value: string) =>
      p.eval(`(() => {
        const e = [...document.querySelectorAll('main label')].find((l) => l.innerText.startsWith('${label}')).control;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, '${value}');
        e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      })()`);
    const measure = async (condition: string) => {
      await nav(p, 'Signal Monitor');
      await p.click(condition, 'main [aria-label="Signal condition"]');
      await adjust('Speed', '4');
      await adjust('Size of eye movements', '0.5');
      await nav(p, 'Calibration');
      await titleIs(p, 'Calibration');
      await still(p);
      await p.click('Start all six steps', 'main');
      await p.until(save, 30000);
    };
    await measure('Noisy');
    await says(p, 'Measurement finished, but it cannot be used.');
    await says(p, 'Cannot be used');
    await says(p, 'Set “Signal condition” to Stable in the Signal Monitor, then measure again.');
    assert.equal(await p.eval(`${save}.disabled`), true);
    await measure('Stable');
    assert.doesNotMatch(await p.text(), /[Cc]annot be used/);
    await p.click('Save and use', 'main');
    await says(p, 'is saved and in use');
  }],

  ['recording, replay and import', async (p) => {
    await p.click('Record signal', 'header');
    await eyes(p, 'Look right');
    await sleep(2500);
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    await p.click('Replay', 'main');
    await p.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'RECORDED'`);
    await nav(p, 'Dashboard');
    await p.until(`document.querySelector('[data-testid=last-gesture]').innerText.includes('review only')`);
    assert.equal(await p.eval(`document.querySelector('main [aria-current]')`), null, 'a recording must not control the app');
    await nav(p, 'Device');
    const bad = path.join(work, 'bad.csv');
    writeFileSync(bad, 'hello,world\n1,2\n');
    await p.setFile('main input[type=file]', bad);
    await p.until(`document.querySelector('main').innerText.includes('No time column')`);
    const good = path.join(work, 'good.csv');
    writeFileSync(good, 'time_ms,raw_h,raw_v\n' + Array.from({ length: 500 }, (_, i) => `${i * 4},${Math.sin(i / 9) * 20},0`).join('\n'));
    await p.setFile('main input[type=file]', good);
    await p.until(`document.querySelector('main').innerText.includes('500 samples')`);
    await p.click('Use simulator', 'main');
    await p.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'SIMULATED'`);
  }],

  ['device by Bluetooth (artificial device): live label, own calibration, lost link', async (p) => {
    await nav(p, 'Device');
    await p.click('Connect by Bluetooth', 'main');
    await p.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'LIVE'`);
    await p.until(`document.querySelector('main').innerText.includes('76 %')`);
    assert.equal(await p.eval(`document.querySelector('[role=switch]').getAttribute('aria-checked')`), 'false', 'eye control starts off');
    assert.equal(await p.eval(`!!document.querySelector('[aria-label="Simulate an eye movement"]')`), false);
    await p.click('Eye control', 'section[aria-label="Eye control"]');
    await nav(p, 'Dashboard');
    await boardRest(p);
    await boardMove(p, 400, 0);
    await p.until(`/Calibrate with the connected device|noise|certain|quality/i.test(document.querySelector('[data-testid=last-gesture]').innerText)`);
    assert.equal(await p.eval(`document.querySelector('main [aria-current]')`), null);
    await p.eval('__unplug()');
    await p.until(`document.querySelector('[data-testid=source-badge]').dataset.source === 'DISCONNECTED'`);
    await nav(p, 'Device');
    assert.match(await p.text(), /connection was lost/);
    assert.deepEqual(await p.eval('__commands'), ['START']);
  }, { before: BLUETOOTH_STUB }],

  ['calibration: a missed movement and exchanged directions are named, and nothing is saved (artificial device)', async (p) => {
    const save = `[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Save and use')`;
    await nav(p, 'Device');
    await p.click('Connect by Bluetooth', 'main');
    await sourceIs(p, 'LIVE');
    await nav(p, 'Calibration');
    await titleIs(p, 'Calibration');
    await still(p);
    await p.click('Start all six steps', 'main');
    // The electrodes sit the wrong way round, and the person misses the last step.
    await during(p, 'Stay still', 0, 0, 0);
    await during(p, 'Look left', 400, 0);
    await during(p, 'Look right', -400, 0);
    await during(p, 'Blink', 0, 600);
    await says(p, 'Measurement finished, but it cannot be used.');
    await says(p, 'Cannot be used');
    await says(p, 'No clear movement was measured in “Double blink”.');
    await says(p, 'Left and right are exchanged. Under Device, switch “Reverse direction” for the horizontal signal.');
    assert.equal(await p.eval(`${save}.disabled`), true);
    if (shots) await p.screenshot(path.join(shots, 'calibration-cannot-be-used.png'));
    // Only the missed step is repeated.
    await p.click('Repeat Double blink', 'main');
    await during(p, 'Double blink', 0, 600, 2);
    await p.until(`!document.querySelector('main').innerText.includes('No clear movement') && !document.querySelector('main').innerText.includes('Measuring now')`);
    await says(p, 'Left and right are exchanged.');
    assert.equal(await p.eval(`${save}.disabled`), true);
    assert.deepEqual(await stored(p, 'calibrationProfiles'), [], 'nothing was saved');
  }, { before: BLUETOOTH_STUB }],

  ['calibration: a changed direction blocks the device until it is calibrated again (artificial device)', async (p) => {
    // An artificial person whose electrodes sit the wrong way round: looking right gives a falling signal.
    const move = (h: number, v: number) => boardMove(p, h, v);
    const right = () => move(-400, 0);
    const rest = () => boardRest(p);
    const reverse = async () => {
      await says(p, 'Reverse direction');
      await still(p);
      await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('Reverse direction')).click()`);
      // As in usbSafe: the page scrolls smoothly to the box that got the focus.
      await still(p);
    };
    const gesture = () => p.eval<string>(`document.querySelector('[data-testid=last-gesture]').innerText`);
    const marked = `document.querySelector('main [aria-current]')`;

    await nav(p, 'Device');
    await reverse();
    await p.click('Connect by Bluetooth', 'main');
    await sourceIs(p, 'LIVE');
    await still(p);
    await p.click('Calibrate with this device', 'main');
    await titleIs(p, 'Calibration');
    await p.until(`document.querySelector('main').innerText.includes('Start all six steps')`);
    await still(p);
    await p.click('Start all six steps', 'main');
    for (const [step, h, v, times] of [['Rest', 0, 0, 0], ['Stay still', 0, 0, 0], ['Look left', 400, 0, 1], ['Look right', -400, 0, 1], ['Blink', 0, 600, 1], ['Double blink', 0, 600, 2]] as const) {
      await during(p, step, h, v, times);
    }
    await p.click('Save and use', 'main');
    await says(p, 'is saved and in use');
    const [saved] = await stored<Array<{ source: string; conditions: { channels: unknown } }>>(p, 'calibrationProfiles');
    assert.deepEqual([saved.source, saved.conditions.channels], ['NPG_LITE', { horizontal: 0, vertical: 1, invertHorizontal: true, invertVertical: false }]);

    // Calibrated with the reversed direction: looking right is “right”.
    await p.click('Eye control', 'section[aria-label="Eye control"]');
    await nav(p, 'Dashboard');
    await rest();
    await right();
    await p.until(marked);
    assert.match(await gesture(), /Look right · used/);

    // The direction is changed afterwards: a clear reason at once, and no movement gets through.
    await nav(p, 'Device');
    assert.doesNotMatch(await p.text(), /do not control the app now/);
    await reverse();
    await says(p, 'Eye movements do not control the app now.');
    await says(p, 'The channels or their direction have changed since calibration. Please calibrate again.');
    await nav(p, 'Dashboard');
    await rest();
    await right();
    await p.until(`/changed since calibration/.test(document.querySelector('[data-testid=last-gesture]').innerText)`);
    assert.match(await gesture(), /Look left/, 'it is seen the wrong way round, which is why it must not act');
    assert.equal(await p.eval(marked), null);
    await nav(p, 'Calibration');
    await says(p, 'Please calibrate again.');

    // The block survives a restart of the app.
    await p.reload();
    await nav(p, 'Device');
    await says(p, 'Reverse direction');
    await still(p);
    await p.click('Connect by Bluetooth', 'main');
    await sourceIs(p, 'LIVE');
    await says(p, 'Eye movements do not control the app now.');
  }, { before: BLUETOOTH_STUB }],

  ['the storage warning stays until the record that failed is saved', async (p) => {
    await p.eval(`(() => { const real = Storage.prototype.setItem; window.__full = true; Storage.prototype.setItem = function (k, v) { if (__full && k.includes('savedMessages')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; })()`);
    const warned = () => p.eval<boolean>(`document.querySelector('main').innerText.includes('cannot be saved')`);
    await nav(p, 'Write');
    await p.click('A', '[data-testid=keyboard]');
    assert.equal(await warned(), false);
    await p.click('Save', 'section[aria-label=Message]');
    await p.until(`document.querySelector('main').innerText.includes('cannot be saved')`);
    await says(p, 'Not saved: saved messages.');
    await p.click('B', '[data-testid=keyboard]');
    await p.until(`localStorage.getItem('neurobridge.draft.v1') === '"AB"'`);
    await sleep(200);
    assert.equal(await warned(), true, 'the draft was stored, the saved message was not');
    await nav(p, 'Dashboard');
    assert.equal(await warned(), true);
    await p.eval('__full = false');
    await nav(p, 'Write');
    await p.click('Save', 'section[aria-label=Message]');
    await p.until(`!document.querySelector('main').innerText.includes('cannot be saved')`);
    assert.equal((await stored<unknown[]>(p, 'savedMessages')).length, 4, 'both messages are stored now');
    // Storage fails once more. Another record that is saved afterwards brings the failed one along.
    await p.eval('__full = true');
    await p.click('Save', 'section[aria-label=Message]');
    await says(p, 'Not saved: saved messages.');
    await p.eval('__full = false');
    await p.click('C', '[data-testid=keyboard]');
    await p.until(`!document.querySelector('main').innerText.includes('cannot be saved')`);
    await p.reload();
    assert.equal((await stored<unknown[]>(p, 'savedMessages')).length, 5, 'and it is still there after a reload');
  }],

  ['damaged and unavailable storage', async (p) => {
    await p.eval(`(() => { for (const k of ['settings','calibration','calibrationProfiles','sessions','helpPhrases','savedMessages','phraseUsage','learnedWords','draft','channelMap','lastConnection']) localStorage.setItem('neurobridge.' + k + '.v1', k.length % 2 ? '{broken' : '[1,null,{"a":2}]'); })()`);
    await p.reload();
    for (const v of VIEWS) {
      await nav(p, v);
      await titleIs(p, v);
      assert.doesNotMatch(await p.text(), /stopped working/);
    }
    await p.eval(`Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }`);
    await nav(p, 'Write');
    await p.click('A', '[data-testid=keyboard]');
    await p.until(`document.querySelector('main').innerText.includes('cannot be saved')`);
    assert.equal(await message(p), 'A');
  }],

  ['settings persist, and deleting all data works', async (p) => {
    await nav(p, 'Settings');
    await p.click('Dark', 'main');
    await p.click('High', 'main');
    await p.click('Reduced', 'main');
    await p.reload();
    assert.deepEqual(await p.eval(`[document.documentElement.classList.contains('dark'), document.documentElement.dataset.contrast, document.documentElement.dataset.motion]`), [true, 'high', 'reduced']);
    const corner = await p.eval<number[]>(`(() => { const c = document.querySelector('[data-testid=dashboard-waveform]'); return [...c.getContext('2d').getImageData(2, c.height - 2, 1, 1).data]; })()`);
    assert.ok(corner[0] < 60, `the chart must follow the dark theme from the first load, got ${corner}`);
    await nav(p, 'Settings');
    await p.click('Delete all my data', 'main');
    await p.press('Escape');
    await p.until(`!document.querySelector('dialog')`);
    await p.click('Delete all my data', 'main');
    await p.click('Delete everything', 'dialog');
    await p.until(`document.documentElement.dataset.contrast === 'standard'`);
  }],

  ['keyboard only: skip link, focus after navigation, dialog keeps focus', async (p) => {
    await p.press('Tab');
    assert.equal(await p.eval(`document.activeElement.innerText`), 'Skip to main content');
    await p.press('3');
    await titleIs(p, 'Help');
    assert.equal(await p.eval(`document.activeElement.id`), 'main-content');
    await p.eval(`document.querySelector('[data-help-id]').focus()`);
    await p.press('Enter');
    await p.until(`document.querySelector('dialog[open]')`);
    for (let i = 0; i < 12; i++) {
      await p.press('Tab');
      assert.ok(await p.eval(`document.activeElement === document.body || !!document.activeElement.closest('dialog')`), 'focus left the dialog');
    }
    await p.press('1');
    assert.equal(await title(p), 'Help', 'shortcuts are off while a dialog is open');
    await p.press('Escape');
    await p.until(`!document.querySelector('dialog')`);
    assert.ok(await p.eval(`!!document.activeElement.dataset.helpId`), 'focus returns to the request');
  }],

  ['dark theme is right from the first frame', async (p) => {
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ theme: 'dark' }))`);
    await p.reload();
    await sleep(1000);
    const seen = await p.eval<string[]>('window.__inks');
    assert.equal(seen.length, 1, `text colours at start: ${seen.join(' ')}`);
  }, { before: `window.__inks = []; (function look() { const e = [...document.querySelectorAll('main span')].find((x) => x.textContent === 'Read'); const c = e && getComputedStyle(e).color; if (c && !window.__inks.includes(c)) window.__inks.push(c); if (performance.now() < 1500) requestAnimationFrame(look); })();` }],

  ['performance on the busiest screen', async (p) => {
    await nav(p, 'Signal Monitor');
    await p.until(`[...document.querySelectorAll('main label')].some((l) => l.textContent.includes('Unfiltered input'))`);
    await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
    await sleep(1500);
    const timing = await p.eval<{ fcp: number; load: number }>(`({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0, load: performance.getEntriesByType('navigation')[0].loadEventEnd })`);
    await p.send('Performance.enable');
    const read = async () => {
      await p.send('HeapProfiler.collectGarbage');
      const { metrics } = await p.send('Performance.getMetrics');
      return Object.fromEntries((metrics as Array<{ name: string; value: number }>).map((m) => [m.name, m.value]));
    };
    await p.eval(`window.__long = 0; new PerformanceObserver((l) => (window.__long += l.getEntries().length)).observe({ type: 'longtask' }); undefined`);
    const a = await read();
    await sleep(10000);
    const b = await read();
    const busy = (b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp);
    const heap = (b.JSHeapUsedSize - a.JSHeapUsedSize) / 1e6;
    const long = await p.eval<number>('window.__long');
    console.log(`      first paint ${timing.fcp.toFixed(0)} ms, load ${timing.load.toFixed(0)} ms, main thread ${(busy * 100).toFixed(1)} % busy, ${long} long tasks, heap ${(b.JSHeapUsedSize / 1e6).toFixed(1)} MB (${heap >= 0 ? '+' : ''}${heap.toFixed(2)} MB in 10 s)`);
    assert.ok(busy < 0.6, `main thread ${busy}`);
    assert.ok(heap < 5, `heap grew by ${heap} MB`);
  }],

  ['the chart draws new samples only, and nothing at all when nothing changes', async (p) => {
    await nav(p, 'Signal Monitor');
    await p.until(`[...document.querySelectorAll('main label')].some((l) => l.textContent.includes('Unfiltered input'))`);
    await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.textContent.includes('Unfiltered input')).click()`);
    await p.eval(`(() => {
      const count = (window.__count = { lineTo: 0, setTransform: 0 });
      const own = (c) => c.canvas.dataset?.testid === 'monitor-waveform';
      for (const f of ['lineTo', 'setTransform']) { const real = CanvasRenderingContext2D.prototype[f]; CanvasRenderingContext2D.prototype[f] = function (...a) { if (own(this)) count[f]++; return real.apply(this, a); }; }
      const path = Path2D.prototype.lineTo; Path2D.prototype.lineTo = function (...a) { count.lineTo++; return path.apply(this, a); };
    })()`);
    const during = (ms: number) => p.eval<{ pictures: number; corners: number; seconds: number }>(`new Promise((done) => { const from = { ...__count }, t = performance.now(); setTimeout(() => done({ pictures: __count.setTransform - from.setTransform, corners: __count.lineTo - from.lineTo, seconds: (performance.now() - t) / 1000 }), ${ms}); })`);
    await sleep(1200);
    const live = await during(3000);
    assert.ok(live.pictures >= 5, `the chart moves (${live.pictures} pictures)`);
    // Four lines with 1,250 samples each: drawn anew every time, a picture would have 5,000 corners.
    assert.ok(live.corners / live.pictures < 1000, `${Math.round(live.corners / live.pictures)} corners in each of ${live.pictures} pictures`);
    await p.click('Freeze picture', 'main');
    await sleep(500);
    const still = await during(2000);
    assert.ok(still.pictures <= 2 * still.seconds + 2, `${still.pictures} pictures of a signal that stands still`);
  }],

  ['reduced motion slows the chart and stops animations', async (p) => {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.reload();
    await p.eval(`(() => { window.__draws = 0; const f = CanvasRenderingContext2D.prototype.setTransform; CanvasRenderingContext2D.prototype.setTransform = function (...a) { window.__draws++; return f.apply(this, a); }; })()`);
    await sleep(2000);
    const draws = await p.eval<number>('window.__draws');
    assert.ok(draws >= 2 && draws <= 6, `${draws} redraws in 2 s`);
    await p.click('Look right', '[aria-label="Simulate an eye movement"]');
    await p.until(`document.querySelector('.nb-arrive')`);
    assert.ok((await p.eval<number>(`parseFloat(getComputedStyle(document.querySelector('.nb-arrive')).animationDuration)`)) < 0.01);
  }],

  ['closed dialogs fade out without holding anything up', async (p) => {
    const open = async () => {
      await p.click('Need Water', 'main');
      await p.until(`document.querySelector('dialog[open]')`);
    };
    await nav(p, 'Help');
    await open();
    // In one step, because the copy lives for a fraction of a second.
    const during = await p.eval(`(async () => {
      [...document.querySelectorAll('dialog[open] button')].find((b) => b.innerText === 'Cancel').click();
      await new Promise((r) => setTimeout(r, 30));
      const g = document.querySelector('.nb-ghost');
      return { open: !!document.querySelector('dialog[open]'), inert: !!g?.inert, hidden: g?.getAttribute('aria-hidden'), focus: document.activeElement.innerText.split('\\n')[0] };
    })()`);
    assert.deepEqual(during, { open: false, inert: true, hidden: 'true', focus: 'Need Water' });
    await p.until(`!document.querySelector('.nb-ghost')`);
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await open();
    const calm = await p.eval(`(async () => {
      window.__ghosts = 0;
      new MutationObserver(() => { window.__ghosts += document.querySelectorAll('.nb-ghost').length; }).observe(document.body, { childList: true, subtree: true });
      [...document.querySelectorAll('dialog[open] button')].find((b) => b.innerText === 'Cancel').click();
      await new Promise((r) => setTimeout(r, 60));
      return { open: !!document.querySelector('dialog[open]'), ghosts: window.__ghosts };
    })()`);
    assert.deepEqual(calm, { open: false, ghosts: 0 });
  }],

  ['help says “spoken” only after the browser reports the end', async (p) => {
    const says = (t: string) => p.until(`document.querySelector('main').innerText.includes(${JSON.stringify(t)})`);
    await p.eval('window.__speechMs = 1500');
    await nav(p, 'Help');
    await p.click('Need Water', 'main');
    await p.click('Speak now', 'dialog');
    await says('Speaking now');
    assert.doesNotMatch(await p.text(), /Spoken at/);
    await says('Spoken at');
    await p.eval('window.__speechFails = true; window.__speechMs = 100');
    await p.click('Need Water', 'main');
    await p.click('Speak now', 'dialog');
    await says('Not spoken at');
    assert.doesNotMatch(await p.text(), /Spoken at/);
  }],

  ['phone menu', async (p) => {
    await p.click('Open menu', 'header');
    await p.click('Write', '[role=dialog]');
    await titleIs(p, 'Write');
    assert.equal(await p.eval(`!!document.querySelector('[role=dialog]')`), false);
    // The menu stays open, with the focus where it is, while the signal keeps updating the app.
    await p.click('Open menu', 'header');
    await p.eval(`(() => {
      window.__closed = 0;
      document.querySelector('[role=dialog]').addEventListener('close', () => window.__closed++);
      [...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Settings').focus();
    })()`);
    await sleep(1500);
    assert.deepEqual(await p.eval(`({ closed: window.__closed, focus: document.activeElement.innerText.trim() })`), { closed: 0, focus: 'Settings' });
    await p.press('Escape');
    await p.until(`!document.querySelector('[role=dialog]')`);
  }, { width: 390, height: 844 }],

  ['advanced: nothing chosen, no adapter, failed connection', async (p) => {
    await advanced(p, 'Device Connection');
    await connectionIs(p, 'Disconnected');
    await says(p, 'Simulator mode.');
    await p.eval(`__wrong = 'none'`);
    await p.click('Connect by Bluetooth', 'main');
    await says(p, 'No device was chosen');
    await connectionIs(p, 'Disconnected');
    await p.eval(`__wrong = 'adapter'`);
    await p.click('Connect by Bluetooth', 'main');
    await says(p, 'adapter not available');
    await connectionIs(p, 'Connection failed');
    await p.eval(`__wrong = 'fail'`);
    // "Device found, connecting" lasts 0.3 s here. On a busy computer a look from outside can miss it, so the page itself
    // notes every state, together with the source that is shown with it.
    await p.eval(`(() => { window.__states = []; const e = document.querySelector('[data-testid=connection-overview]'); new MutationObserver(() => __states.push([e.dataset.state, document.querySelector('[data-testid=source-badge]').dataset.source])).observe(e, { attributes: true, attributeFilter: ['data-state'] }); })()`);
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Connection failed');
    const states = await p.eval<[string, string][]>('__states');
    assert.deepEqual(states.at(-2), ['Device found, connecting', 'SIMULATED']); // not “live” before there is a connection
    assert.equal(states.at(-1)![0], 'Connection failed');
    await sourceIs(p, 'SIMULATED');
    await says(p, 'None in this browser');
    assert.equal(await stored(p, 'lastConnection'), null);
    await p.eval('__wrong = null');
    // In one go: on a busy computer the connection would be ready before a separate click.
    await p.eval(`(async () => {
      const button = (t) => [...document.querySelectorAll('main button')].find((b) => b.innerText.trim() === t && !b.disabled);
      button('Connect by Bluetooth').click();
      for (const end = performance.now() + 8000; !button('Cancel') && performance.now() < end; ) await new Promise((r) => setTimeout(r, 10));
      button('Cancel').click();
    })()`);
    await says(p, 'The attempt was cancelled');
    await sleep(600);
    await connectionIs(p, 'Disconnected');
    await sourceIs(p, 'SIMULATED');
  }, { before: BLUETOOTH_FAILS }],

  ['advanced: interruption and reconnection (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Receiving data');
    await says(p, 'Not reported by the board');
    await p.eval('__unplug()');
    await connectionIs(p, 'Connection interrupted');
    await sourceIs(p, 'DISCONNECTED');
    await p.eval(`__wrong = 'fail'`);
    // "Reconnecting" lasts 0.3 s here. On a busy computer a look from outside can miss it, so the page itself notes every state.
    await p.eval(`(() => { window.__states = []; const e = document.querySelector('[data-testid=connection-overview]'); new MutationObserver(() => __states.push(e.dataset.state)).observe(e, { attributes: true, attributeFilter: ['data-state'] }); })()`);
    await p.click('Reconnect', 'main');
    await connectionIs(p, 'Connection failed');
    assert.deepEqual(await p.eval('__states'), ['Reconnecting', 'Connection failed']);
    await sourceIs(p, 'DISCONNECTED'); // the simulator must not take over quietly
    await p.eval('__wrong = null');
    await p.click('Reconnect', 'main');
    await connectionIs(p, 'Receiving data');
    await sourceIs(p, 'LIVE');
    assert.equal(await p.eval(`document.querySelector('header [role=switch], [role=switch]').getAttribute('aria-checked')`), 'false', 'eye control stays off after reconnecting');
    const last = await p.eval<{ name: string; transport: string }>(`JSON.parse(localStorage.getItem('neurobridge.lastConnection.v1'))`);
    assert.deepEqual([last.name, last.transport], ['NPG-Lite-3CH:AA:BB', 'bluetooth']);
    await p.click('Connection Diagnostics', 'nav[aria-label="Advanced sections"]');
    await says(p, 'The Bluetooth connection was lost.');
    await p.click('Device Connection', 'nav[aria-label="Advanced sections"]');
    await p.click('Disconnect', 'main');
    await connectionIs(p, 'Disconnected');
    await sourceIs(p, 'SIMULATED');
  }, { before: BLUETOOTH_FAILS }],

  ['advanced: diagnostics of a device that stops sending', async (p) => {
    await advanced(p, 'Device Connection');
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Receiving data');
    await p.click('Connection Diagnostics', 'nav[aria-label="Advanced sections"]');
    await p.click('Start diagnostics', 'main');
    assert.equal(await p.eval(`document.querySelector('[data-testid=diagnostics]').dataset.origin`), 'LIVE');
    await sleep(1200);
    // Connected, but silent.
    await p.eval(`(() => { const f = EventTarget.prototype.dispatchEvent; EventTarget.prototype.dispatchEvent = function (e) { return e.type === 'characteristicvaluechanged' ? true : f.call(this, e); }; })()`);
    await says(p, 'Running, stream interrupted');
    await says(p, 'The device stopped sending data.');
    await p.click('Export report', 'main');
    await p.until('window.__files.length === 1');
    const report = JSON.parse(await p.eval<string>('window.__files[0]'));
    assert.equal(report.interruptions, 1);
    assert.equal(report.device.firmware, 'not reported by the board');
    assert.ok(report.samples > 200 && report.samples < 2500, `${report.samples} samples`);
    await p.click('Device Connection', 'nav[aria-label="Advanced sections"]');
    await connectionIs(p, 'Connected, no data yet');
  }, { before: BLUETOOTH_STUB + DOWNLOADS }],

  ['advanced: diagnostics of the simulator say so', async (p) => {
    await advanced(p, 'Connection Diagnostics');
    await says(p, 'They say nothing about a device');
    await p.click('Start diagnostics', 'main');
    await sleep(1500);
    await p.click('Stop diagnostics', 'main');
    await p.click('Export report', 'main');
    await p.until('window.__files.length === 1');
    const report = JSON.parse(await p.eval<string>('window.__files[0]'));
    assert.match(report.origin, /generated/);
    assert.equal(report.device, null);
    assert.ok(report.samples > 100, `${report.samples} samples`);
    await p.click('Clear display', 'main');
    await says(p, 'No values yet');
  }, { before: DOWNLOADS }],

  ['hardware: USB identifies, streams, survives an overflow and reports unplugging (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Receiving data');
    await sourceIs(p, 'LIVE');
    await says(p, '303A:1001');
    await says(p, '6, from the name the board gives');
    await says(p, 'Not reported by the board');
    // The second reply and the start message are not damage.
    await p.until(`/Unreadable bytes\\s*0/i.test(document.querySelector('main').innerText)`);
    await p.eval('__overflow()');
    await p.click('Connection Diagnostics', 'nav[aria-label="Advanced sections"]');
    await says(p, 'The USB stream had a fault');
    await says(p, 'Yes, valid data');
    await sourceIs(p, 'LIVE');
    await p.eval('__pull()');
    await says(p, 'Interrupted, connection lost');
    await says(p, 'The USB connection was lost. It had lasted');
    await sourceIs(p, 'DISCONNECTED');
    assert.equal(await p.eval('__usb.closed'), 1, 'the port is free again');
    await p.click('Device Connection', 'nav[aria-label="Advanced sections"]');
    await usbSafe(p); // asked again after leaving the screen
    await p.click('Reconnect', 'main');
    await connectionIs(p, 'Receiving data');
    await p.click('Disconnect', 'main');
    await sourceIs(p, 'SIMULATED');
    await p.until('__usb.closed === 2');
    assert.equal(await p.eval('__usb.commands.at(-1)'), 'STOP');
    await p.click('Connection Diagnostics', 'nav[aria-label="Advanced sections"]');
    await p.until(`/Reconnection attempts\\s*1\\s*Interruptions\\s*1/.test(document.querySelector('main').innerText)`);
  }, { before: USB_STUB }],

  ['hardware: by USB neither calibration nor eye control is offered (artificial device)', async (p) => {
    const eyeSwitch = `document.querySelector('section[aria-label="Eye control"] [role=switch]')`;
    const measureButtons = `[...document.querySelectorAll('main button')].filter((b) => /^(Start all six|Measure\\s+\\S)/.test(b.innerText))`;
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await still(p);
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await says(p, 'Calibration and eye control need electrodes on a person, so they are switched off by USB.');
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Calibrate with this device').disabled`), true);
    assert.deepEqual(await p.eval(`[${eyeSwitch}.disabled, ${eyeSwitch}.getAttribute('aria-checked')]`), [true, 'false']);
    await p.until(`document.querySelector('[data-testid=last-gesture]').innerText.includes('By USB, eye control stays off')`);
    await nav(p, 'Calibration');
    await says(p, 'The device is connected by USB. Calibration needs electrodes on a person');
    assert.equal(await p.eval<number>(`${measureButtons}.length`), 7);
    assert.equal(await p.eval(`${measureButtons}.every((b) => b.disabled)`), true);
    assert.doesNotMatch(await p.text(), /Please calibrate again/);
    await advanced(p, 'Gesture Configuration');
    assert.equal(await p.eval(`document.querySelector('main [role=switch][aria-label="Eye control for all movements"]').disabled`), true);
    await advanced(p, 'Device Connection');
    await says(p, 'Off. Not possible by USB');
    // Back on the simulator, both are possible again.
    await p.click('Disconnect', 'main');
    await sourceIs(p, 'SIMULATED');
    assert.equal(await p.eval(`${eyeSwitch}.disabled`), false);
    await nav(p, 'Calibration');
    await p.until(`${measureButtons}.some((b) => !b.disabled)`);
  }, { before: USB_STUB }],

  ['hardware: a board that falls silent shows “No data” until it sends again (artificial device)', async (p) => {
    const bar = `document.querySelector('section[aria-label="Eye control"]').innerText`;
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await still(p);
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.until(`${bar}.includes('Bench signal')`);
    assert.doesNotMatch(await p.eval<string>(bar), /Good signal/, 'open inputs are no good signal');
    await nav(p, 'Dashboard');
    await says(p, 'is sending data.');
    await p.eval('__usb.hold = true');
    await p.until(`${bar}.includes('No data arrives from the device. Eye movements have no effect.')`);
    assert.doesNotMatch(await p.eval<string>(bar), /Good signal|Bench signal/);
    await says(p, 'is connected but sends nothing.');
    if (shots) await p.screenshot(path.join(shots, 'silent-board.png'));
    await nav(p, 'Signal Monitor');
    await says(p, 'No data arrives from the device.');
    await p.eval('__usb.hold = false');
    await p.until(`${bar}.includes('Bench signal')`);
    assert.doesNotMatch(await p.eval<string>(bar), /No data/);
  }, { before: USB_STUB }],

  ['hardware: late samples are not reported as lost, missing ones are (artificial device)', async (p) => {
    const lost = () => p.eval<number>(`Number(/Lost\\s+[\\d.]+ %\\s+(\\d+) samples/i.exec(document.querySelector('main').innerText)?.[1] ?? NaN)`);
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await still(p);
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await sleep(700);
    await p.eval('__usb.hold = true');
    await sleep(1100);
    await p.eval('__usb.hold = false');
    await sleep(1200);
    assert.equal(await lost(), 0, 'everything arrived, only later');
    // The page itself stands still, as during heavy work, while samples wait.
    await p.eval('__usb.hold = true');
    await sleep(600);
    await p.eval('(() => { __usb.hold = false; for (const end = performance.now() + 1200; performance.now() < end; ); })()');
    await sleep(1200);
    assert.equal(await lost(), 0, 'a frozen page loses nothing');
    // Ended inside the page: a command from here can come late on a busy computer.
    await p.eval(`(async () => { __usb.drop = true; while (__usb.dropped < 100) await new Promise((r) => setTimeout(r, 5)); __usb.drop = false; })()`);
    await sleep(1200);
    const dropped = await p.eval<number>('__usb.dropped');
    assert.ok(dropped < 255, `less than one turn of the counter, got ${dropped}`);
    assert.equal(await lost(), dropped);
    // The exported report says the same.
    await advanced(p, 'Connection Diagnostics');
    await p.click('Start diagnostics', 'main');
    await p.click('Export report', 'main');
    await p.until('window.__files.length === 1');
    const report = JSON.parse(await p.eval<string>('window.__files[0]')) as { device: { lost: number } };
    assert.equal(report.device.lost, dropped);
    await nav(p, 'Device');
    await p.click('Disconnect', 'main');
  }, { before: USB_STUB + DOWNLOADS }],

  ['hardware: a connected board without readable data is never called live (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await usbSafe(p);
    await p.eval(`__usb.wrong = 'silent'`);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Connected, no data yet');
    await says(p, 'Waiting for the first data');
    await sleep(1200);
    await sourceIs(p, 'SIMULATED');
    assert.equal(await stored(p, 'lastConnection'), null, 'not a successful connection');
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Calibrate with this device').disabled`), true);
    await p.click('Disconnect', 'main');
    await connectionIs(p, 'Disconnected');
    await p.eval(`__usb.wrong = 'values'`);
    await p.click('Reconnect', 'main');
    await connectionIs(p, 'Data cannot be read');
    await sourceIs(p, 'SIMULATED');
    assert.equal(await stored(p, 'lastConnection'), null);
    await p.click('Disconnect', 'main');
  }, { before: USB_STUB }],

  ['hardware: refused, taken, and unknown USB ports are told apart (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await usbSafe(p);
    await p.eval(`__usb.wrong = 'denied'`);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Permission denied');
    await p.eval(`__usb.wrong = 'taken'`);
    await p.click('Connect by USB', 'main');
    await says(p, 'Close other programs and browser tabs');
    await connectionIs(p, 'Port unavailable');
    await p.eval(`__usb.wrong = null; __usb.reply = 'NPG-LITE-8CH'`);
    await p.click('Connect by USB', 'main');
    await says(p, 'The board answered “NPG-LITE-8CH”');
    await connectionIs(p, 'Unsupported firmware');
    await p.eval(`__usb.reply = null`);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Device found, connecting');
    await p.click('Cancel', 'main');
    await p.until('__usb.closed === __usb.opened');
    await p.eval(`__usb.reply = 'NPG-LITE-3CH'`);
    await sourceIs(p, 'SIMULATED');
    assert.equal(await stored(p, 'lastConnection'), null);
  }, { before: USB_STUB }],

  ['hardware: the connection report keeps the evidence after a failure and an unplugged cable (artificial device)', async (p) => {
    const save = async () => {
      const n = await p.eval<number>('__files.length');
      await p.click('Save connection report', 'main');
      await p.until(`__files.length === ${n + 1}`);
      return JSON.parse(await p.eval<string>('__files.at(-1)'));
    };
    await advanced(p, 'Device Connection');
    await usbSafe(p);
    await p.eval(`__usb.reply = 'hello from another sketch'`);
    await p.click('Connect by USB', 'main');
    await p.until(`document.querySelector('[data-testid=connection-overview]').dataset.state === 'Device not identified'`, 12000);
    await says(p, 'Do not flash the board');
    let report = await save();
    assert.equal(report.state, 'Device not identified');
    assert.deepEqual([report.attempts[0].outcome, report.attempts[0].problem, report.attempts[0].usbChip, report.attempts[0].deviceName], ['failed', 'no-answer', '303A:1001', null]);
    assert.match(report.attempts[0].receivedText, /ESP-ROM.*hello from another sketch/);
    await p.eval(`__usb.reply = 'NPG-LITE-6CH'`);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Receiving data');
    await says(p, 'not proof of an eye signal');
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Calibrate with this device').disabled`), true, 'no calibration by USB');
    await sleep(2600);
    await p.eval('__pull()');
    await connectionIs(p, 'Connection interrupted');
    report = await save();
    const last = report.attempts[1];
    assert.deepEqual([last.outcome, last.endedBy, last.reply, last.channelCount, last.error], ['readable data received', 'interruption', 'NPG-LITE-6CH', 6, 'The USB connection was lost.']);
    assert.ok(last.stats.received > 500 && last.stats.lost === 0, JSON.stringify(last.stats));
    assert.ok(last.samplesPerSecond > 300 && last.samplesPerSecond < 600, `${last.samplesPerSecond} per second`);
    assert.match(last.firstBytes, /C7 7C/);
    assert.match(report.limits[0], /artificial/);
  }, { before: USB_STUB + DOWNLOADS }],

  ['hardware: a running recording is kept when the cable is pulled (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await connectionIs(p, 'Receiving data');
    await p.click('Record signal', 'header');
    await sleep(1500);
    await p.eval('__pull()');
    await connectionIs(p, 'Connection interrupted');
    await p.until(`document.body.innerText.includes('The recording ended with it and was kept')`);
    await nav(p, 'Device');
    await p.until(`document.querySelector('main').innerText.includes('Device recording')`);
    const [entry] = await stored<Array<{ dataSource: string; type: string }>>(p, 'sessions');
    assert.deepEqual([entry.type, entry.dataSource], ['recording', 'live']);
  }, { before: USB_STUB }],

  ['hardware: channels and direction are locked while recording, on every screen (artificial device)', async (p) => {
    const NORMAL = { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false };
    /** The four controls: [disabled, value] of each. */
    const controls = () =>
      p.eval<Array<[boolean, string | boolean]>>(`[...document.querySelectorAll('main select, main input[type=checkbox]')].filter((e) => /^Horizontal|^Vertical|Reverse direction/.test(e.closest('label').innerText)).map((e) => [e.disabled, e.type === 'checkbox' ? e.checked : e.value])`);
    const locked = async (yes: boolean) => {
      await says(p, 'Reverse direction');
      await p.until(`document.querySelector('main').innerText.includes('Locked while recording.') === ${yes}`);
      const now = await controls();
      assert.deepEqual(now.map((c) => c[0]), [yes, yes, yes, yes]);
      return now.map((c) => c[1]);
    };
    const reverse = () => p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('Reverse direction')).click()`);
    const wait = () => sleep(300);

    await nav(p, 'Device');
    await locked(false);
    await reverse();
    await wait();
    assert.deepEqual(await locked(false), ['0', true, '1', false], 'before a recording it can be changed');
    await reverse();
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    assert.deepEqual(await locked(true), ['0', false, '1', false]);
    await reverse();
    // Past the disabled state: the controls are switched on by hand and used.
    await p.eval(`(() => {
      const all = [...document.querySelectorAll('main select, main input[type=checkbox]')].filter((e) => /^Horizontal|^Vertical|Reverse direction/.test(e.closest('label').innerText));
      for (const e of all) {
        e.disabled = false;
        if (e.type === 'checkbox') e.click();
        else { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, '2'); e.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    })()`);
    await wait();
    assert.deepEqual(await stored(p, 'channelMap'), NORMAL);

    await advanced(p, 'Device Connection');
    assert.deepEqual(await locked(true), ['0', false, '1', false], 'the other screen');
    assert.deepEqual(await p.eval(AUDIT).then((r) => (r as { problems: string[] }).problems), []);

    // “Delete everything” would reset the direction as well.
    await nav(p, 'Settings');
    await says(p, 'Delete all my data');
    await p.eval(`[...document.querySelectorAll('main button')].find((b) => /^Delete all/.test(b.innerText)).click()`);
    await p.until(`document.querySelector('dialog[open]')?.innerText.includes('A recording is running. Stop it first')`);
    await p.eval(`(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.innerText.includes('Delete everything')); if (!b.disabled) throw new Error('not disabled'); b.click(); })()`);
    await wait();
    assert.deepEqual(await stored(p, 'channelMap'), NORMAL, 'nothing was deleted');
    await p.eval(`[...document.querySelectorAll('dialog[open] button')].find((x) => x.innerText.includes('Cancel')).click()`);

    // Stopped: free again, and the file names the direction all its samples have.
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    await locked(false);
    await still(p);
    await p.eval(`document.querySelector('main button[aria-label^="Download"][aria-label$="CSV"]').click()`);
    await p.until('window.__files.length === 1');
    const straight = await p.eval<string>('window.__files[0]');
    assert.match(straight, /# horizontal_input=channel 1, normal/);
    const column = (csv: string) => csv.split('\n').filter((l) => /^\d/.test(l)).map((l) => Number(l.split(',')[1]));
    assert.ok(column(straight).length > 300 && column(straight).every((h) => h >= 2040 && h <= 2048), 'the artificial board sends 2040 to 2048');

    // Reversed now: the next recording says so, and pulling the cable does not leave the lock behind.
    await reverse();
    await wait();
    assert.deepEqual(await stored(p, 'channelMap'), { ...NORMAL, invertHorizontal: true });
    await sleep(300);
    await p.click('Record signal', 'header');
    await locked(true);
    await sleep(900);
    await p.eval('__pull()');
    await sourceIs(p, 'DISCONNECTED');
    await locked(false);
    await p.eval(`document.querySelector('main button[aria-label^="Download"][aria-label$="CSV"]').click()`);
    await p.until('window.__files.length === 2');
    const reversed = await p.eval<string>('window.__files[1]');
    assert.match(reversed, /# horizontal_input=channel 1, reversed/);
    assert.ok(column(reversed).length > 200 && column(reversed).every((h) => h >= 2048 && h <= 2056), 'every sample is reversed');
    await reverse();
    await wait();
    assert.deepEqual(await stored(p, 'channelMap'), NORMAL, 'free after the interruption');

    // A reload in the middle of a recording does not leave it locked either.
    await p.reload();
    await p.click('Record signal', 'header');
    await nav(p, 'Device');
    await locked(true);
    await p.reload();
    await nav(p, 'Device');
    await locked(false);
  }, { before: USB_STUB + DOWNLOADS }],

  ['recording: the mains filter is locked meanwhile, on every screen (simulator and artificial device)', async (p) => {
    const MAINS = `[...document.querySelectorAll('main [role=switch][aria-label="Remove mains hum"], main [aria-label="Mains frequency"] button, main button[aria-label*="Remove mains hum"], main input[type=checkbox]')].filter((e) => e.type !== 'checkbox' || /Remove mains hum/.test(e.closest('label').innerText))`;
    const NOTE = 'The mains filter cannot be changed until the recording is stopped';
    /** Waits for the state, checks each control and its explanation, and returns whether the filter is on. */
    const check = async (yes: boolean, controls: number) => {
      await p.until(`${MAINS}.length === ${controls} && document.querySelector('main').innerText.includes(${JSON.stringify(NOTE)}) === ${yes}`);
      const now = await p.eval<Array<[boolean, boolean]>>(`${MAINS}.filter((e) => !/standard/i.test(e.getAttribute('aria-label') ?? '')).map((e) => [e.disabled, (document.getElementById((e.getAttribute('aria-describedby') ?? e.parentElement.getAttribute('aria-describedby')) || '-')?.innerText ?? '').includes(${JSON.stringify(NOTE)})])`);
      assert.ok(now.length > 0);
      for (const c of now) assert.deepEqual(c, [yes, yes]);
      return p.eval<boolean>(`(() => { const e = ${MAINS}.find((x) => x.type === 'checkbox' || x.getAttribute('role') === 'switch'); return e.type === 'checkbox' ? e.checked : e.getAttribute('aria-checked') === 'true'; })()`);
    };
    /** Uses every control, also past its disabled state. */
    const force = async () => {
      await p.eval(`${MAINS}.forEach((e) => { e.click(); e.disabled = false; e.click(); })`);
      await sleep(300);
      assert.equal((await stored<{ notchFilterEnabled: boolean } | null>(p, 'settings'))?.notchFilterEnabled ?? true, true, 'the stored setting is as before');
    };
    const active = (text: string) => p.until(`document.querySelector('[data-testid=active-filter]').innerText.includes('mains filter ${text}.')`);
    const toggle = () => p.eval(`${MAINS}.find((x) => x.type === 'checkbox' || x.getAttribute('role') === 'switch').click()`);
    const newest = async (n: number) => {
      await still(p);
      await p.eval(`document.querySelector('main button[aria-label^="Download"][aria-label$="CSV"]').click()`);
      await p.until(`window.__files.length === ${n}`);
      return p.eval<string>(`window.__files[${n - 1}]`);
    };
    const signal = () => advanced(p, 'Signal Configuration');

    // Simulator: the three screens, first free, then locked.
    await nav(p, 'Settings');
    assert.equal(await check(false, 1), true);
    await nav(p, 'Signal Monitor');
    assert.equal(await check(false, 3), true);
    await signal();
    assert.equal(await check(false, 4), true);
    await p.click('Record signal', 'header');
    assert.equal(await check(true, 4), true);
    await force();
    await active('50 Hz');
    await sleep(400); // the Stop button fades to its own colour
    assert.deepEqual(await p.eval(AUDIT).then((r) => (r as { problems: string[] }).problems), []);
    await nav(p, 'Settings');
    assert.equal(await check(true, 1), true);
    await force();
    await nav(p, 'Signal Monitor');
    assert.equal(await check(true, 3), true);
    await force();
    // “Reset simulator” ends the recording first, and so frees the filter.
    await p.click('Reset simulator', 'main');
    assert.equal(await check(false, 3), true);
    await signal();
    await active('50 Hz');
    await toggle();
    await active('off');
    assert.equal((await stored<{ notchFilterEnabled: boolean }>(p, 'settings')).notchFilterEnabled, false);

    // A reload in the middle of a recording leaves the setting free and as it was.
    await p.click('Record signal', 'header');
    assert.equal(await check(true, 4), false);
    await p.reload();
    await signal();
    assert.equal(await check(false, 4), false);
    await toggle();
    await active('50 Hz');

    // Device: stopped by hand.
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    await nav(p, 'Signal Monitor');
    assert.equal(await check(true, 3), true);
    await force();
    await signal();
    await force();
    await active('50 Hz');
    await sleep(500);
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    assert.match(await newest(1), /\n# mains_filter=on, 50 Hz\n# low_pass_hz=20\n/);
    await signal();
    assert.equal(await check(false, 4), true);
    await toggle();
    await active('off');

    // Cable pulled: the part that was kept names its own filter, and the setting is free.
    await p.click('Record signal', 'header');
    assert.equal(await check(true, 4), false);
    await sleep(900);
    await p.eval('__pull()');
    await sourceIs(p, 'DISCONNECTED');
    assert.equal(await check(false, 4), false);
    await toggle();
    await p.until(`JSON.parse(localStorage.getItem('neurobridge.settings.v1')).notchFilterEnabled === true`);
    await nav(p, 'Device');
    assert.match(await newest(2), /\n# mains_filter=off, 50 Hz\n/);
  }, { before: USB_STUB + DOWNLOADS }],

  ['recording: disconnecting on request frees the mains filter (artificial device)', async (p) => {
    const box = `document.querySelector('main [role=switch][aria-label="Remove mains hum"]')`;
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    await sleep(600);
    await nav(p, 'Settings');
    await p.until(`${box}?.disabled === true`);
    await nav(p, 'Device');
    await still(p);
    await p.click('Disconnect', 'main');
    await sourceIs(p, 'SIMULATED');
    await nav(p, 'Settings');
    await p.until(`${box}?.disabled === false`);
    await p.eval(`${box}.click()`);
    await p.until(`${box}.getAttribute('aria-checked') === 'false'`);
  }, { before: USB_STUB }],

  ['hardware: Bluetooth permission, other firmware and unreadable packets (artificial device)', async (p) => {
    await advanced(p, 'Device Connection');
    await p.eval(`window.__real = navigator.bluetooth.requestDevice; navigator.bluetooth.requestDevice = async () => { throw new DOMException('User denied the browser permission to scan for Bluetooth devices.', 'NotFoundError'); }`);
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Permission denied');
    await p.eval(`navigator.bluetooth.requestDevice = async () => { const d = await __real(); window.__connect ??= d.gatt.connect; d.gatt.connect = async () => ({ getPrimaryService: async () => { throw new DOMException('No Services matching UUID found in Device.', 'NotFoundError'); } }); return d; }`);
    await p.click('Connect by Bluetooth', 'main');
    await says(p, 'It probably runs other firmware');
    await sourceIs(p, 'SIMULATED');
    // Six channels announced, three sent: no length fits.
    await p.eval(`navigator.bluetooth.requestDevice = async () => { const d = await __real(); d.gatt.connect = __connect; d.name = 'NPG-Lite-6CH:AA:BB'; return d; }`);
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Data cannot be read');
    await sourceIs(p, 'SIMULATED');
    await p.click('Disconnect', 'main');
    await connectionIs(p, 'Disconnected');
  }, { before: BLUETOOTH_STUB }],

  ['advanced: a browser without device support', async (p) => {
    await advanced(p, 'Device Connection');
    await connectionIs(p, 'Disconnected');
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Connect by Bluetooth').disabled`), true);
    await p.click('System Information', 'nav[aria-label="Advanced sections"]');
    await says(p, 'This browser can connect to no device.');
    await eyes(p, 'Double blink');
    await titleIs(p, 'Dashboard');
  }, { before: NO_DEVICE_APIS }],

  ['advanced: timing is saved, used, limited and reset', async (p) => {
    await advanced(p, 'Timing & Scanning');
    await set(p, 'Time per row', 600);
    await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('Same as for rows')).click()`);
    await p.until(`document.querySelector('main [aria-label="Time per key"]')`);
    await set(p, 'Time per key', 3500);
    await p.until(`document.querySelector('[data-testid=save-state]').innerText.startsWith('Saved at')`);
    const s = await stored<{ scanIntervalMs: number; keyIntervalMs: number }>(p, 'settings');
    assert.deepEqual([s.scanIntervalMs, s.keyIntervalMs], [600, 3500]);
    await p.reload();
    await nav(p, 'Write');
    await p.click('Start scanning', 'main');
    // The row stands for only 0.6 seconds. A look from outside can miss it on a busy computer, and the key would come late.
    assert.equal(await p.eval(`new Promise((done) => {
      const look = () => {
        if (!document.querySelector('[data-testid=scan-status]').innerText.startsWith('Row 2')) return;
        clearInterval(timer);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
        done('pressed');
      };
      const timer = setInterval(look, 20);
      setTimeout(() => done('never came to row 2'), 15000);
    })`), 'pressed');
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Key 1')`);
    await sleep(1500);
    assert.match(await p.text('[data-testid=scan-status]'), /^Key 1/, 'keys use their own, slower time');
    await advanced(p, 'Timing & Scanning');
    await p.click('Reset Time per row to standard', 'main');
    await p.until(`JSON.parse(localStorage.getItem('neurobridge.settings.v1')).scanIntervalMs === 1400`);
    await p.click('Reset section', 'main');
    await p.click('Reset', 'dialog[open]');
    await p.until(`JSON.parse(localStorage.getItem('neurobridge.settings.v1')).keyIntervalMs === null`);
  }],

  ['advanced: an unanswered help question closes as “no”', async (p) => {
    await advanced(p, 'Timing & Scanning');
    await set(p, 'Time to answer in Help', await p.eval<string>(`document.querySelector('main [aria-label="Time to answer in Help"]').options[1].value`));
    await p.click('Start scanning automatically', 'main');
    await nav(p, 'Help');
    await p.until(`document.querySelector('main .nb-scan-row')`); // without a first blink
    await p.click('Need Water', 'main');
    await p.until(`document.querySelector('dialog[open]')`);
    await p.until(`!document.querySelector('dialog[open]')`, 40000);
    assert.deepEqual(await spoken(p), [], 'silence must never be taken as a yes');
  }],

  ['advanced: gestures are shown, and a test controls nothing', async (p) => {
    await advanced(p, 'Gesture Configuration');
    const text = await p.text();
    for (const t of ['Look left', 'Look right', 'Blink', 'Double blink', 'Open the marked item', 'Back to the dashboard', 'Above 185 µV, vertical', '300 ms']) assert.ok(text.includes(t), t);
    await p.click('Start test', 'main');
    assert.equal(await p.eval(`document.querySelector('[data-testid=gesture-test]').dataset.origin`), 'SIMULATED');
    await eyes(p, 'Double blink');
    await p.until(`document.querySelector('[aria-label="Recognised in this test"]').innerText.includes('Double blink')`);
    assert.equal(await title(p), 'Advanced Settings', 'the test must not leave the screen');
    await p.click('End test', 'main');
    await eyes(p, 'Double blink');
    await titleIs(p, 'Dashboard');
  }],

  ['advanced: calibration profiles are checked, kept and reset only after asking', async (p) => {
    const created = '2026-12-24T08:00:00.000Z';
    const file = {
      format: 'neurobridge-calibration', version: 1,
      profile: {
        id: 'x', name: 'From another computer', source: 'SIMULATED', createdAt: created,
        profile: { isCalibrated: true, savedAt: created, horizontalLeftThresholdUv: -90, horizontalRightThresholdUv: 90, verticalUpThresholdUv: 100, verticalDownThresholdUv: -100, blinkThresholdUv: 180, baselineNoiseUv: 5, note: '' },
        thresholds: { horizontalLeftThresholdUv: -90, horizontalRightThresholdUv: 90, blinkThresholdUv: 180, baselineHorizontalUv: 0, baselineVerticalUv: 0, noiseStdDevUv: 14, rmsDiffNoiseUv: 7.7, uncertaintyBandRatio: 0.18, maxNoiseRatioFactor: 3.4, doubleBlinkMinGapMs: 150, doubleBlinkMaxGapMs: 600 },
        qualityReport: { overallTier: 'Adequate', separationLeft: 9, separationRight: 9, separationBlink: 9, noiseStdDevUv: 5, rmsDiffNoiseUv: 3, repeatedPeakCount: 2, symmetryDiffPct: 1, warnings: [], formulaNote: '' },
        captures: {}, conditions: { sampleRateHz: 250, unit: 'uV', filters: { notchEnabled: true, notchHz: 50, lowPassHz: 20 } },
      },
    };
    const send = async (name: string, content: unknown) => {
      writeFileSync(path.join(work, name), JSON.stringify(content));
      await p.setFile('main input[aria-label="Choose a calibration file"]', path.join(work, name));
    };
    await advanced(p, 'Calibration Management');
    await send('no.json', { hello: 1 });
    await says(p, 'not a NeuroBridge');
    await send('zero.json', { ...file, profile: { ...file.profile, thresholds: { ...file.profile.thresholds, blinkThresholdUv: 0 } } });
    await p.until(`/limits/.test(document.querySelector('main').innerText)`);
    assert.equal(await p.eval(`(JSON.parse(localStorage.getItem('neurobridge.calibrationProfiles.v1')) ?? []).length`), 0);
    await send('good.json', file);
    await says(p, 'It is not in use yet');
    await says(p, 'No calibration of your own is in use');
    await p.click('Use From another computer', 'main');
    await says(p, '(in use)');
    await p.click('Export From another computer', 'main');
    await p.until('window.__files.length === 1');
    const out = JSON.parse(await p.eval<string>('window.__files[0]'));
    assert.deepEqual(out.profile.thresholds, file.profile.thresholds);
    await p.click('Reset to standard values', 'main');
    await p.click('Cancel', 'dialog[open]');
    await says(p, '(in use)');
    await p.click('Reset to standard values', 'main');
    await p.click('Use standard values', 'dialog[open]');
    await says(p, 'No calibration of your own is in use');
    assert.equal((await stored<unknown[]>(p, 'calibrationProfiles')).length, 1, 'a reset keeps the saved profile');
    // A result that was too noisy may be kept and exported, but not used.
    const later = '2026-12-24T09:00:00.000Z';
    await send('noisy.json', { ...file, profile: { ...file.profile, name: 'Noisy one', createdAt: later, profile: { ...file.profile.profile, savedAt: later }, qualityReport: { ...file.profile.qualityReport, overallTier: 'Noisy' } } });
    await says(p, 'Cannot be used. The signal was too noisy while measuring.');
    assert.equal(await p.eval(`document.querySelector('main [aria-label="Use Noisy one"]').disabled`), true);
    assert.equal(await p.eval(`document.querySelector('main [aria-label="Export Noisy one"]').disabled`), false);
  }, { before: DOWNLOADS }],

  ['advanced: display choices work and stay', async (p) => {
    // The standard theme is light, whatever the computer uses. Only “System” follows it.
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await advanced(p, 'Accessibility & Display');
    const dark = () => p.eval(`document.documentElement.classList.contains('dark')`);
    assert.equal(await dark(), false);
    await p.click('System', '[data-section] [aria-label=Theme]');
    await p.until(`document.documentElement.classList.contains('dark')`);
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await p.until(`!document.documentElement.classList.contains('dark')`);
    const height = () => p.eval<number>(`[...document.querySelectorAll('header button')].find((b) => b.innerText.includes('Record signal')).getBoundingClientRect().height`);
    const before = await height();
    await p.click('Large', '[data-section] [aria-label="Size of buttons"]');
    await p.click('Strong', '[data-section] [aria-label="Scanning highlight"]');
    await p.click('Compact', '[data-section] [aria-label=Spacing]');
    await p.click('Reduced', '[data-section] [aria-label=Motion]');
    await p.until(`document.documentElement.dataset.motion === 'reduced'`);
    assert.ok((await height()) > before, 'buttons really grow');
    await p.reload();
    assert.deepEqual(await p.eval(`(({ controlSize, density, scanHighlight, motion }) => [controlSize, density, scanHighlight, motion])(document.documentElement.dataset)`), ['large', 'compact', 'strong', 'reduced']);
    await advanced(p, 'Timing & Scanning');
    assert.ok((await p.eval<number>(`Math.max(...document.getAnimations().map((a) => Number(a.effect.getComputedTiming().duration) || 0), 0)`)) < 10, 'no section animation with reduced motion');
  }],

  ['advanced: communication settings reach the screens', async (p) => {
    await advanced(p, 'Communication Settings');
    await p.click('Word suggestions', 'main');
    await p.click('Speak each chosen sentence', 'main');
    await p.click('Test voice', 'main');
    await p.until('window.__spoken.length === 1');
    await p.until(`document.querySelector('[data-testid=voice-test]').innerText.includes('spoken to the end')`);
    await p.eval('window.__speechFails = true');
    await p.click('Test voice', 'main');
    await p.until(`document.querySelector('main [role=alert]')`);
    assert.doesNotMatch(await p.text(), /spoken to the end/);
    await p.eval('window.__speechFails = false');
    await nav(p, 'Write');
    await p.until(`document.querySelector('[data-testid=keyboard]')`);
    assert.doesNotMatch(await p.text('[data-testid=keyboard]'), /PLEASE/);
    await nav(p, 'Read');
    const n = (await spoken(p)).length;
    await eyes(p, 'Look right');
    await p.until(`window.__spoken.length === ${n + 1}`);
  }],

  ['advanced: recordings are exported, and removed only visibly', async (p) => {
    for (let i = 0; i < 5; i++) {
      await p.click('Record signal', 'header');
      await sleep(350);
      await p.click('Stop', 'header');
    }
    // A sixth does not push out the first: it does not start.
    await nav(p, 'Dashboard');
    await p.click('Record signal', 'header');
    await titleIs(p, 'Recordings');
    await p.until(`document.body.innerText.includes('5 recordings are kept already')`);
    assert.doesNotMatch(await p.text('header'), /Stop/);
    await advanced(p, 'Recording & Data');
    await says(p, 'No more than 5 recordings are kept.');
    const count = () => p.eval<number>(`document.querySelectorAll('main [aria-label$="as JSON"]').length`);
    assert.equal(await count(), 5);
    for (const [i, type] of ['CSV', 'JSON'].entries()) {
      await p.eval(`document.querySelector('main [aria-label$="as ${type}"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
      await p.until(`window.__files.length === ${i + 1}`);
    }
    const [csv, json] = await p.eval<string[]>('window.__files');
    const parsed = JSON.parse(json);
    assert.equal(parsed.origin, 'SIMULATED');
    assert.match(csv, /time_ms/);
    assert.ok(parsed.frames.length > 40);
    const del = () => p.eval(`document.querySelector('main [aria-label^="Delete"]').click()`);
    await del();
    await p.click('Cancel', 'dialog[open]');
    assert.equal(await count(), 5);
    await del();
    await p.until(`document.querySelector('dialog[open]')`);
    await p.eval(`[...document.querySelectorAll('dialog[open] button')].find((b) => b.innerText.startsWith('Delete')).click()`);
    await p.until(`document.querySelectorAll('main [aria-label$="as JSON"]').length === 4`);
    await p.click('Record signal', 'header');
    await p.until(`/Stop/.test(document.querySelector('header').innerText)`);
  }, { before: DOWNLOADS }],
];

// ---------- Recordings are not lost ----------

/** Records for a moment and stops. */
const record = async (p: Page, ms = 700) => {
  await p.click('Record signal', 'header');
  await sleep(ms);
  await p.click('Stop', 'header');
  await titleIs(p, 'Recordings');
};
/** What the list says about each recording. */
const states = (p: Page) => p.eval<string[]>(`[...document.querySelectorAll('[data-testid=recording-state]')].map((e) => e.innerText)`);
const statesAre = async (p: Page, ...wanted: RegExp[]) => {
  await p.until(`(() => { const s = [...document.querySelectorAll('[data-testid=recording-state]')].map((e) => e.innerText); return s.length === ${wanted.length} && [${wanted.join()}].every((w, i) => w.test(s[i])); })()`).catch(async () => assert.fail(`${JSON.stringify(await states(p))} is not ${wanted.join()}`));
};
const guard = `document.querySelector('[data-testid=recording-guard]')`;
const guardSays = (p: Page, text: string) => p.until(`${guard}?.innerText.includes(${JSON.stringify(text)})`);
/** Everything in the database for recordings. */
const kept = (p: Page) =>
  p.eval<{ rows: Array<{ id: string; complete: boolean; frameCount: number }>; samples: number }>(`(async () => {
    const wait = (r) => new Promise((y, n) => { r.onsuccess = () => y(r.result); r.onerror = () => n(r.error); });
    const db = await wait(indexedDB.open('neurobridge-recordings'));
    const tx = db.transaction(['recordings', 'chunks']);
    const [rows, chunks] = await Promise.all([wait(tx.objectStore('recordings').getAll()), wait(tx.objectStore('chunks').getAll())]);
    db.close();
    return { rows, samples: chunks.reduce((n, c) => n + c.data.length / 5, 0) };
  })()`);
/** Damages the database from outside. `run` gets both stores. */
const damage = (p: Page, run: string) =>
  p.eval(`(async () => {
    const db = await new Promise((y) => { const r = indexedDB.open('neurobridge-recordings'); r.onsuccess = () => y(r.result); });
    const tx = db.transaction(['recordings', 'chunks'], 'readwrite');
    await (${run})(tx.objectStore('recordings'), tx.objectStore('chunks'));
    await new Promise((y) => { tx.oncomplete = y; });
    db.close();
  })()`);
/** The file as text, through the button in the list. */
const exported = async (p: Page, type: 'CSV' | 'JSON', row = 0) => {
  await p.until(`document.querySelectorAll('main li button[aria-label$="as ${type}"]').length > ${row}`);
  const n = await p.eval<number>('window.__files.length');
  await p.eval(`document.querySelectorAll('main li button[aria-label$="as ${type}"]')[${row}].click()`);
  await p.until(`window.__files.length === ${n + 1}`);
  return p.eval<string>(`window.__files[${n}]`);
};
const timesOf = (csv: string) => csv.split('\n').filter((l) => /^\d/.test(l)).map((l) => Number(l.split(',')[0]));
/** Tries to leave in three ways and stays each time. Returns how often the browser asked. */
const tryToLeave = async (p: Page) => {
  p.leave = false;
  const ways = [() => p.send('Page.reload'), () => p.send('Page.close'), () => p.eval(`void setTimeout(() => { location.href = '/?elsewhere'; }, 0)`)];
  const asked: number[] = [];
  for (const way of ways) {
    const before = p.dialogs.length;
    void way().catch(() => undefined);
    for (let i = 0; i < 200 && p.dialogs.length === before; i++) await sleep(50);
    asked.push(p.dialogs.length - before);
    // Chrome drops a new attempt while it still puts the last one away.
    await sleep(500);
  }
  assert.ok(p.dialogs.every((d) => d === 'beforeunload'));
  p.leave = true;
  return asked;
};

tests.push(
  ['keep: refresh, closing the tab and leaving ask first while recording, and staying loses nothing', async (p) => {
    await p.click('Record signal', 'header');
    await sleep(600);
    assert.deepEqual(await tryToLeave(p), [1, 1, 1]);
    assert.match(await p.text('header'), /Stop · /, 'it is still running');
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    const times = timesOf(await exported(p, 'CSV'));
    assert.ok(times.length > 200);
    assert.ok(times.every((t, i) => i === 0 || Math.abs(t - times[i - 1] - 4) < 1e-6), 'no gap');
  }, { before: DOWNLOADS }],

  ['keep: a finished recording asks until it is downloaded, and nothing asks without a reason', async (p) => {
    await nav(p, 'Read');
    const free = async (why: string) => {
      const n = p.dialogs.length;
      await p.reload();
      assert.equal(p.dialogs.length, n, why);
    };
    await free('no recording');
    await nav(p, 'Read');
    await record(p);
    await statesAre(p, /Kept in this browser · Not downloaded yet/);
    assert.deepEqual(await tryToLeave(p), [1, 1, 1]);
    // The warning is there on every screen, and changing the screen neither asks nor loses anything.
    for (const view of VIEWS) {
      await nav(p, view);
      await titleIs(p, view);
      await guardSays(p, 'One recording has not been downloaded.');
    }
    assert.equal(p.dialogs.length, 3);
    await nav(p, 'Device');
    await exported(p, 'CSV');
    await statesAre(p, /Kept in this browser · CSV download started/);
    await p.until(`!${guard}`);
    await says(p, 'the browser does not tell NeuroBridge');
    await free('downloaded');
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser · CSV download started/);
  }, { before: DOWNLOADS }],

  ['screens: Back returns to the same place at once, and nothing moves the page after a reload', async (p) => {
    // The title of a screen can come before its content. Until then the page is too short to scroll.
    const down = (y: number) => p.until(`(window.scrollTo({ top: ${y}, behavior: 'instant' }), Math.round(scrollY) === ${y})`);
    /** Goes through the history and notes the place on the page in the first picture of the new screen and in the 20 after it. */
    const go = (by: number, title: string) =>
      p.eval<number[]>(`(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        history.go(${by});
        for (const end = performance.now() + 8000; document.querySelector('h1').innerText !== ${JSON.stringify(title)}; await frame()) if (performance.now() > end) return ['never came'];
        const seen = [Math.round(scrollY)];
        for (let i = 0; i < 20; i++) { await frame(); seen.push(Math.round(scrollY)); }
        return [...new Set(seen)];
      })()`);
    await down(300);
    await nav(p, 'Settings');
    await titleIs(p, 'Settings');
    assert.equal(await p.eval('scrollY'), 0, 'a new screen starts at its top');
    await down(200);
    assert.deepEqual(await go(-1, 'Dashboard'), [300], 'Back: where one was, without gliding there');
    assert.deepEqual(await go(1, 'Settings'), [200], 'Forward as well');
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__moved = []; addEventListener('scroll', () => window.__moved.push(Math.round(scrollY)));` });
    // The browser would put the old place back at a moment of its own choosing, so one reload proves little.
    for (let i = 0; i < 6; i++) {
      await down(250);
      await p.reload();
      await sleep(500);
      assert.deepEqual(await p.eval('window.__moved'), [], 'after a reload the Dashboard is shown from its top and stays there');
    }
    assert.deepEqual(await go(-1, 'Dashboard'), [0], 'a step from before the reload still opens its screen');
  }],

  ['screens: “Skip to main content” stays on the screen one is on', async (p) => {
    await nav(p, 'Settings');
    await titleIs(p, 'Settings');
    const steps = await p.eval('history.length');
    await p.eval(`document.querySelector('a[href="#main-content"]').focus()`);
    await p.press('Enter');
    await p.until(`document.activeElement.id === 'main-content'`);
    // A link would have changed the screen by now: the browser tells the page in its next task, before the next picture.
    await p.eval('new Promise((r) => requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(r))))');
    assert.equal(await title(p), 'Settings');
    assert.equal(await p.eval('history.length'), steps, 'no step in the history');
    await p.press('Tab');
    assert.equal(await p.eval(`!!document.activeElement.closest('main')`), true, 'Tab goes on inside the screen');
  }],

  ['screens: a question opens and closes without moving the page behind it', async (p) => {
    const place = () => p.eval<string>(`(() => { const b = [...document.querySelectorAll('main button')].find((e) => e.innerText === 'Delete all my data'); return 'button at ' + Math.round(b.getBoundingClientRect().y) + ', page ' + document.documentElement.scrollHeight; })()`);
    await nav(p, 'Settings');
    await p.until(`document.querySelector('main h2')?.innerText === 'Settings'`);
    await still(p);
    for (let i = 0; i < 2; i++) {
      // At the very end of the page there is no room to give way.
      await p.eval(`window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })`);
      // A card arrives with the scrolling, over 8 pixels. That is not the question's doing.
      await still(p);
      const before = await place();
      await p.click('Delete all my data', 'main');
      await p.until(`document.querySelector('dialog[open]')`);
      assert.equal(await place(), before, 'opened');
      await p.press('Escape');
      await p.until(`!document.querySelector('dialog')`);
      assert.equal(await place(), before, 'closed');
      assert.equal(await p.eval('document.activeElement.innerText'), 'Delete all my data', 'the focus is back');
    }
  }],

  ['keep: Back on the first screen asks before it leaves NeuroBridge', async (p) => {
    await p.click('Record signal', 'header');
    await sleep(300);
    p.leave = false;
    await p.eval('void setTimeout(() => history.back(), 0)');
    for (let i = 0; i < 60 && p.dialogs.length === 0; i++) await sleep(50);
    assert.deepEqual(p.dialogs, ['beforeunload']);
    p.leave = true;
    assert.match(await p.text('header'), /Stop · /);
  }],

  ['keep: a refresh while recording recovers it once, with its id, times and settings (artificial device)', async (p) => {
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    await sleep(3300);
    const [running] = (await kept(p)).rows;
    assert.equal(running.complete, false);
    await p.reload();
    assert.deepEqual(p.dialogs, ['beforeunload']);
    await p.until(`document.body.innerText.includes('A recording was interrupted.')`);
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser · Not downloaded yet · Interrupted: it ends with the last samples that were saved$/);
    const data = JSON.parse(await exported(p, 'JSON'));
    assert.equal(data.id, running.id);
    assert.equal(data.origin, 'LIVE');
    assert.deepEqual(data.channels, { horizontal: 0, vertical: 1, invertHorizontal: false, invertVertical: false });
    assert.equal(data.filters.notchHz, 50);
    assert.equal(data.sampleRateHz, 500);
    assert.ok(data.frames.length >= running.frameCount && data.frames.length > 1000, `${data.frames.length} samples`);
    assert.ok(data.frames.every((f: { timeMs: number }, i: number) => Math.abs(f.timeMs - i * 2) < 1e-6), 'in order, without a gap');
    const entries = () => stored<Array<{ type: string; dataSource: string }>>(p, 'sessions').then((s) => s.filter((e) => e.type === 'recording').map((e) => e.dataSource));
    assert.deepEqual(await entries(), ['live']);
    // Later visits find the same one, not a second.
    for (let i = 0; i < 3; i++) {
      await p.reload();
      await nav(p, 'Device');
      await statesAre(p, /JSON download started .* · Interrupted/);
    }
    assert.deepEqual(await entries(), ['live']);
    assert.equal((await kept(p)).rows.length, 1);
  }, { before: USB_STUB + DOWNLOADS }],

  ['keep: over several visits every recording comes back unchanged', async (p) => {
    const files: string[] = [];
    for (let visit = 0; visit < 4; visit++) {
      if (visit > 0) await p.reload();
      await record(p, 500);
      await statesAre(p, ...Array.from({ length: visit + 1 }, () => /Kept in this browser/));
      files.unshift(await exported(p, 'JSON'));
    }
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, ...files.map(() => /Kept in this browser/));
    for (const [i, before] of files.entries()) assert.equal(await exported(p, 'JSON', i), before);
  }, { before: DOWNLOADS }],

  ['keep: closing the tab while recording, then opening NeuroBridge again', async (p) => {
    await p.click('Record signal', 'header');
    await sleep(2300);
    // A second tab shows neither a recording that still runs, nor calls it interrupted.
    const other = await browser.page({ context: p.context, before: SPEECH_STUB });
    await other.goto(base);
    await nav(other, 'Device');
    await sleep(500);
    assert.deepEqual(await states(other), []);
    void p.send('Page.close').catch(() => undefined);
    for (let i = 0; i < 100; i++) {
      const { targetInfos } = await browser.send('Target.getTargets');
      if (!targetInfos.some((t: { targetId: string }) => t.targetId === p.target)) break;
      await sleep(50);
    }
    assert.deepEqual(p.dialogs, ['beforeunload']);
    // Without a refresh: it appears as soon as the other tab is gone.
    await statesAre(other, /Kept in this browser · Not downloaded yet · Interrupted/);
    await other.reload();
    await nav(other, 'Device');
    await statesAre(other, /Kept in this browser · Not downloaded yet · Interrupted/);
    assert.deepEqual(other.errors, []);
  }],

  ['keep: each recording has its own export state, also next to a running one', async (p) => {
    await record(p, 400);
    await record(p, 400);
    await p.click('Record signal', 'header');
    await guardSays(p, '2 recordings have not been downloaded.');
    await exported(p, 'JSON', 1);
    await statesAre(p, /Not downloaded yet/, /JSON download started/);
    await guardSays(p, 'One recording has not been downloaded.');
    await p.click('Stop', 'header');
    await statesAre(p, /Not downloaded yet/, /Not downloaded yet/, /JSON download started/);
    await exported(p, 'CSV', 0);
    await statesAre(p, /CSV download started/, /Not downloaded yet/, /JSON download started/);
    assert.deepEqual((await tryToLeave(p)).slice(0, 1), [1], 'the middle one still needs it');
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /CSV download started/, /Not downloaded yet/, /JSON download started/);
    // Its own button on every screen.
    await nav(p, 'Help');
    await p.click('Download as CSV', 'main');
    await p.until(`!${guard}`);
    const n = p.dialogs.length;
    await p.reload();
    assert.equal(p.dialogs.length, n, 'nothing is left to ask about');
  }, { before: DOWNLOADS }],

  ['keep: real files arrive on the disk, and nothing is deleted after a download', async (p) => {
    const dir = mkdtempSync(path.join(work, 'downloads-'));
    await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId: p.context, downloadPath: dir });
    await record(p);
    await statesAre(p, /Kept in this browser · Not downloaded yet/);
    const [row] = (await kept(p)).rows;
    for (const type of ['CSV', 'JSON']) {
      await still(p);
      await p.eval(`document.querySelector('main li button[aria-label$="as ${type}"]').click()`);
      const file = `.${type.toLowerCase()}`;
      for (let i = 0; i < 200 && !readdirSync(dir).some((f) => f.endsWith(file)); i++) await sleep(50);
    }
    const files = readdirSync(dir).sort();
    assert.equal(files.length, 2, files.join());
    const [csv, json] = files.map((f) => readFileSync(path.join(dir, f), 'utf8'));
    const count = JSON.parse(json).frames.length;
    assert.ok(count > 100);
    assert.equal(timesOf(csv).length, count);
    assert.deepEqual((await kept(p)).rows.map((r) => r.id), [row.id]);
  }],

  ['keep: a file that fails is not called downloaded', async (p) => {
    await record(p);
    await statesAre(p, /Kept in this browser · Not downloaded yet/);
    const press = (type: string) => p.eval(`document.querySelector('main li button[aria-label$="as ${type}"]').click()`);
    await p.eval(`(() => {
      const join = Array.prototype.join, text = JSON.stringify, url = URL.createObjectURL;
      Array.prototype.join = function (s) { if (String(this[0]).startsWith('# neurobridge')) throw new RangeError('Invalid string length'); return join.call(this, s); };
      JSON.stringify = (v, ...r) => { if (v?.format === 'neurobridge-recording') throw new RangeError('Invalid string length'); return text(v, ...r); };
      window.__heal = () => { Array.prototype.join = join; JSON.stringify = text; URL.createObjectURL = () => { throw new TypeError('blocked'); }; };
      window.__healAll = () => { URL.createObjectURL = url; };
    })()`);
    for (const type of ['CSV', 'JSON']) {
      await press(type);
      await says(p, `The ${type} file could not be made.`);
      await statesAre(p, /Not downloaded yet/);
    }
    await p.eval('__heal()');
    for (const type of ['CSV', 'JSON']) {
      await press(type);
      await says(p, 'The browser did not start the download.');
      await statesAre(p, /Not downloaded yet/);
    }
    await p.click('Download as CSV', '[data-testid=recording-guard]');
    await guardSays(p, 'The browser did not start the download.');
    assert.equal((await tryToLeave(p))[0], 1);
    await p.eval('__healAll()');
    await press('CSV');
    await statesAre(p, /CSV download started/);
  }],

  ['keep: full storage is said at once, and saved as soon as there is room', async (p) => {
    const quota = (quotaSize?: number) => p.send('Storage.overrideQuotaForOrigin', { origin: new URL(base).origin, ...(quotaSize === undefined ? {} : { quotaSize }) });
    await quota(1);
    await p.click('Record signal', 'header');
    await guardSays(p, 'The running recording exists only on this page, because the storage of this browser is full.');
    assert.equal(await p.eval(`!!${guard}.querySelector('[role=alert]')`), true);
    await quota();
    await p.until(`!${guard}`);
    const { samples } = await kept(p);
    assert.ok(samples > 200, 'the part from before is stored too');
    await p.click('Stop', 'header');
    await statesAre(p, /Kept in this browser · Not downloaded yet/);
    const file = await exported(p, 'JSON');
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser/);
    assert.equal(await exported(p, 'JSON'), file, 'all of it, although writes had failed');
  }, { before: DOWNLOADS }],

  ['keep: a finished recording that found no room is lost only knowingly, and saved after deleting another', async (p) => {
    const quota = (quotaSize?: number) => p.send('Storage.overrideQuotaForOrigin', { origin: new URL(base).origin, ...(quotaSize === undefined ? {} : { quotaSize }) });
    await quota(1);
    await record(p);
    await statesAre(p, /Not kept: the storage of this browser is full · Not downloaded yet/);
    await guardSays(p, 'It is lost if you leave or refresh the page.');
    assert.equal((await tryToLeave(p))[0], 1);
    // Deleting another one makes room.
    await quota();
    await record(p, 400);
    await statesAre(p, /Kept in this browser/, /Not kept/);
    await p.eval(`document.querySelector('main li button[aria-label^="Delete"]').click()`);
    await p.click('Delete recording', 'dialog[open]');
    await statesAre(p, /Kept in this browser · Not downloaded yet/);
    const before = await exported(p, 'JSON');
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser/);
    assert.equal(await exported(p, 'JSON'), before, 'all of it, although the first write had failed');
  }, { before: DOWNLOADS }],

  ['keep: a cancelled download of one that found no room is still noted after it was stored later', async (p) => {
    const quota = (quotaSize?: number) => p.send('Storage.overrideQuotaForOrigin', { origin: new URL(base).origin, ...(quotaSize === undefined ? {} : { quotaSize }) });
    // The browser cancels the download, as after Cancel in its save window. The page is not told.
    await p.send('Page.setDownloadBehavior', { behavior: 'deny' });
    await quota(1);
    await record(p);
    await statesAre(p, /Not kept: the storage of this browser is full · Not downloaded yet/);
    await p.eval(`document.querySelector('main li button[aria-label$="as CSV"]').click()`);
    await statesAre(p, /Not kept: .* · CSV download started/);
    await says(p, 'Check that the file is in your downloads');
    // Deleting another one makes room, and the first is stored now.
    await quota();
    await record(p, 400);
    await statesAre(p, /Kept in this browser · Not downloaded yet/, /Not kept: .* · CSV download started/);
    await p.eval(`document.querySelector('main li button[aria-label^="Delete"]').click()`);
    await p.click('Delete recording', 'dialog[open]');
    await statesAre(p, /Kept in this browser · CSV download started/);
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser · CSV download started/);
  }],

  ['keep: when the note about a download cannot be stored, it says so, and the recording stays as it is', async (p) => {
    const csv = () => p.eval(`document.querySelector('main li button[aria-label$="as CSV"]').click()`);
    const stored = () => p.eval<string>(`(async () => {
      const db = await new Promise((y) => { const r = indexedDB.open('neurobridge-recordings'); r.onsuccess = () => y(r.result); });
      const all = await new Promise((y) => { const r = db.transaction('chunks').objectStore('chunks').getAll(); r.onsuccess = () => y(r.result); });
      db.close();
      return JSON.stringify(all.map((c) => [c.id, c.from, [...c.data].map(String)]));
    })()`);
    // The browser cancels every download, as after Cancel in its save window. The page is not told.
    await p.send('Page.setDownloadBehavior', { behavior: 'deny' });
    await record(p);
    await record(p, 400);
    await statesAre(p, /Kept in this browser · Not downloaded yet/, /Kept in this browser · Not downloaded yet/);
    const samples = await stored();
    // From now on the browser refuses every write, as with full storage.
    await p.eval(`IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }`);
    await csv();
    await statesAre(p, /Kept in this browser · CSV download started .* · This note could not be stored: after a reload/, /Kept in this browser · Not downloaded yet$/);
    await p.until(`document.querySelector('[role=status][aria-label=Notifications]').innerText.includes('could not store that a download was started')`);
    await says(p, 'Check that the file is in your downloads');
    assert.equal(await stored(), samples, 'samples unchanged by the refused write');
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser · Not downloaded yet$/, /Kept in this browser · Not downloaded yet$/);
    assert.equal(await stored(), samples, 'samples unchanged after the reload');
    // With room again, the note is stored and stays.
    await csv();
    await statesAre(p, /CSV download started [^·]*$/, /Not downloaded yet$/);
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /CSV download started [^·]*$/, /Not downloaded yet$/);
    assert.equal(await stored(), samples);
  }],

  ['keep: without a database it says so, and the download still works', async (p) => {
    await nav(p, 'Device');
    await says(p, 'this browser does not open its storage');
    await p.click('Record signal', 'header');
    await guardSays(p, 'because this browser does not store it');
    await p.click('Stop', 'header');
    await statesAre(p, /Not kept: this browser does not store it · Not downloaded yet/);
    assert.equal((await tryToLeave(p))[0], 1);
    assert.ok(timesOf(await exported(p, 'CSV')).length > 50);
    await statesAre(p, /CSV download started/);
  }, { before: `${DOWNLOADS} IDBFactory.prototype.open = () => { throw new DOMException('denied', 'SecurityError'); };` }],

  ['keep: damaged stored recordings are shortened or refused, never guessed or deleted', async (p) => {
    await p.click('Record signal', 'header');
    await sleep(3400);
    await p.click('Stop', 'header');
    await statesAre(p, /Kept in this browser/);
    const whole = JSON.parse(await exported(p, 'JSON')).frames;
    // A piece in the middle is gone.
    await damage(p, `async (rows, chunks) => { const keys = await new Promise((y) => { const r = chunks.getAllKeys(); r.onsuccess = () => y(r.result); }); chunks.delete(keys[1]); }`);
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /later samples cannot be read/);
    const rest = JSON.parse(await exported(p, 'JSON')).frames;
    assert.ok(rest.length > 0 && rest.length < whole.length);
    assert.deepEqual(rest, whole.slice(0, rest.length));
    // The description is unreadable.
    await damage(p, `async (rows) => { const [row] = await new Promise((y) => { const r = rows.getAll(); r.onsuccess = () => y(r.result); }); rows.put({ ...row, description: 'damaged' }); }`);
    await p.reload();
    await nav(p, 'Device');
    await says(p, 'One recording from an earlier visit cannot be read. Nothing was deleted.');
    assert.deepEqual(await states(p), []);
    assert.equal((await kept(p)).rows.length, 1);
    await record(p, 400);
    await statesAre(p, /Kept in this browser/);
  }, { before: DOWNLOADS }],

  ['keep: a pulled cable, then a refresh (artificial device)', async (p) => {
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    await sleep(1500);
    await p.eval('__pull()');
    await statesAre(p, /Kept in this browser · Not downloaded yet$/);
    const before = await exported(p, 'JSON');
    await p.reload();
    await nav(p, 'Device');
    await statesAre(p, /Kept in this browser · JSON download started [^·]*$/);
    assert.equal(await exported(p, 'JSON'), before);
  }, { before: USB_STUB + DOWNLOADS }],

  ['keep: a device recording is saved every second even when the timers of the page stand still (artificial device)', async (p) => {
    await nav(p, 'Device');
    await says(p, 'No electrodes are attached');
    await usbSafe(p);
    await p.click('Connect by USB', 'main');
    await sourceIs(p, 'LIVE');
    await p.click('Record signal', 'header');
    await sleep(500);
    // As in a background tab, which gets one turn a minute. The board does not wait for the page.
    await p.eval('window.__still = true');
    await sleep(300);
    const before = (await kept(p)).samples;
    for (let i = 1; i <= 3; i++) {
      await sleep(1500);
      const { samples } = await kept(p);
      assert.ok(samples >= before + i * 400, `${samples} samples stored after ${i * 1.5} s, ${before} before`);
    }
  }, { before: `${USB_STUB} { const real = window.setInterval; window.setInterval = (f, ms) => real(() => { if (!window.__still || f.name === 'frames') f(); }, ms); }` }],

  ['keep: one question at a time, however often screens and recordings change', async (p) => {
    const listening = () => p.eval<number>('window.__asking.size');
    assert.equal(await listening(), 0);
    for (let i = 0; i < 3; i++) {
      await p.click('Record signal', 'header');
      for (const view of ['Read', 'Device', 'Settings', 'Help']) await nav(p, view);
      // On a fast computer all this takes 70 ms, less than the first sample. An empty recording is rightly not kept.
      await sleep(300);
      assert.equal(await listening(), 1);
      await p.click('Stop', 'header');
      await titleIs(p, 'Recordings');
      assert.equal(await listening(), 1);
    }
    for (let i = 0; i < 3; i++) await exported(p, 'CSV', i);
    await p.until('window.__asking.size === 0');
  }, { before: `${DOWNLOADS} window.__asking = new Set(); { const add = window.addEventListener, off = window.removeEventListener; window.addEventListener = function (t, f, o) { if (t === 'beforeunload') __asking.add(f); return add.call(window, t, f, o); }; window.removeEventListener = function (t, f, o) { if (t === 'beforeunload') __asking.delete(f); return off.call(window, t, f, o); }; }` }],

  ['keep: deleting everything also empties the stored recordings, after a warning', async (p) => {
    await record(p, 400);
    await statesAre(p, /Kept in this browser/);
    await nav(p, 'Settings');
    await p.click('Delete all my data', 'main');
    await p.until(`document.querySelector('dialog[open]').innerText.includes('Not all recordings have been downloaded.')`);
    await p.click('Delete everything', 'dialog[open]');
    await p.until(`!${guard}`);
    await p.reload();
    await nav(p, 'Device');
    await says(p, 'No recordings');
    assert.deepEqual(await kept(p), { rows: [], samples: 0 });
  }],

  ['keep: the warning is announced, reached by keyboard, and passes the audit', async (p) => {
    await record(p, 400);
    await guardSays(p, 'One recording has not been downloaded.');
    await p.send('Accessibility.enable');
    const { nodes } = await p.send('Accessibility.getFullAXTree');
    const status = (nodes as Array<{ nodeId: string; parentId?: string; role?: { value: string }; name?: { value: string } }>);
    const text = status.find((n) => n.role?.value === 'StaticText' && n.name?.value.startsWith('One recording has not'))!;
    let at: (typeof status)[number] | undefined = text;
    while (at && at.role?.value !== 'status') at = status.find((n) => n.nodeId === at!.parentId);
    assert.ok(at, 'it is inside a live region');
    for (const theme of ['light', 'dark']) {
      await p.eval(`document.documentElement.dataset.theme`);
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ theme: '${theme}', textScale: 'xlarge', contrast: 'high' }))`);
      await p.reload();
      for (const view of ['Write', 'Device']) {
        await p.size(1440, 1000);
        await nav(p, view);
        await titleIs(p, view);
        await guardSays(p, 'One recording');
        for (const [w, h] of [[1440, 1000], [390, 844], [320, 640]]) {
          await p.size(w, h);
          await sleep(320);
          assert.deepEqual((await p.eval<{ problems: string[] }>(AUDIT)).problems, [], `${theme} ${view} ${w}`);
          if (shots) await p.screenshot(path.join(shots, `guard-${theme}-${view}-${w}.png`));
        }
      }
    }
    await p.size(1440, 1000);
    await p.eval(`document.querySelector('main').focus()`);
    await p.press('Tab');
    assert.equal(await p.eval('document.activeElement.innerText'), 'Download as CSV');
    await p.press('Enter');
    await p.until(`window.__files.length === 1 && !${guard}`);
  }, { before: DOWNLOADS }]
);

// ---------- Phones, tablets and touch ----------

const TOUCH_AUDIT = readFileSync(path.join(import.meta.dirname, 'touch-audit.js'), 'utf8');

/** A window that reports a finger instead of a mouse. */
const touch = async (p: Page) => {
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.reload();
  assert.equal(await p.eval(`matchMedia('(pointer: coarse)').matches`), true, 'the test window must report touch');
};
const go = async (p: Page, view: string) => {
  // Read scrolls smoothly to its sentence. The menu button measured meanwhile would be somewhere else when clicked.
  await still(p);
  await p.eval(`window.scrollTo({ top: 0, behavior: 'instant' })`);
  await still(p);
  await p.click('Open menu', 'header');
  await p.click(view, '[role=dialog]');
  await titleIs(p, view);
  await p.until(`document.querySelector('main h2')`);
};
const pick = (p: Page, section: string) => p.eval(`(() => {
  const select = [...document.querySelectorAll('main select')].find((s) => s.options.length === ${PAGES.length});
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, [...select.options].find((o) => o.text === ${JSON.stringify(section)}).value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
})()`);
const tapAt = async (p: Page, x: number, y: number) => {
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const box = (p: Page, element: string) => p.eval<Box>(`(({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height }))((${element}).getBoundingClientRect())`);
/** Taps the middle of an element with a finger. */
const tap = async (p: Page, element: string) => {
  await p.eval(`(${element}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await sleep(120);
  const b = await box(p, element);
  await tapAt(p, (b.left + b.right) / 2, (b.top + b.bottom) / 2);
};
/** Only the second click of a double click, as it arrives when the first one opened something here. */
const secondClick = async (p: Page, element: string) => {
  const b = await box(p, element);
  const at = { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, button: 'left', clickCount: 2 };
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
  await sleep(200);
};
const button = (name: string, scope = 'main') => `[...document.querySelectorAll('${scope} button')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(name)}))`;
const key = (name: string) => `[...document.querySelectorAll('.nb-keys button')].find((b) => b.innerText === ${JSON.stringify(name)})`;

for (const [w, h, finger] of [
  [320, 640, true], [360, 800, true], [375, 812, true], [390, 844, true], [412, 915, true], [844, 390, true], [768, 1024, true], [1024, 768, true],
  [1280, 800, false], [1440, 900, false], [1920, 1080, false],
  // A laptop window of 1280 px at 200 % and at 400 % zoom.
  [640, 400, false], [320, 256, false],
] as const) {
  tests.push([`every screen and section at ${w} × ${h}${finger ? ' by touch' : ''}`, async (p) => {
    if (finger) await touch(p);
    const found: string[] = [];
    const look = async (name: string) => {
      await sleep(260);
      // A button is a little smaller while it is pressed. On a busy computer that lasts longer.
      await p.until(`!document.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === 'transform' && a.effect.target.tagName === 'BUTTON' && a.playState === 'running')`);
      const { problems } = await p.eval<{ problems: string[] }>(TOUCH_AUDIT);
      // With a mouse, compact controls of 36 px are intended.
      found.push(...problems.filter((x) => finger || !x.startsWith('small')).map((x) => `${name}: ${x}`));
    };
    for (const view of VIEWS) {
      if (w < 1024) await go(p, view);
      else {
        await nav(p, view);
        await titleIs(p, view);
        await p.until(`document.querySelector('main h2')`);
      }
      if (view !== 'Advanced Settings') await look(view);
      else for (const section of PAGES) {
        if (w < 1280) await pick(p, section);
        else await p.click(section, 'nav[aria-label="Advanced sections"]');
        await p.until(`document.querySelector('[data-section]').getAttribute('aria-label') === ${JSON.stringify(section)}`);
        await look(section);
      }
    }
    assert.deepEqual(found, []);
  }, { width: w, height: h }]);
}

tests.push(
  ['touch: smallest phone with the largest text and controls', async (p) => {
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ textScale: 'xlarge', controlSize: 'large', contrast: 'high' }))`);
    await touch(p);
    const found: string[] = [];
    for (const view of VIEWS) {
      await go(p, view);
      await sleep(260);
      found.push(...(await p.eval<{ problems: string[] }>(TOUCH_AUDIT)).problems.map((x) => `${view}: ${x}`));
    }
    assert.deepEqual(found, []);
  }, { width: 320, height: 640 }],

  ['touch: bottom navigation, and Back returns to the previous screen', async (p) => {
    await touch(p);
    const url = await p.eval('location.href');
    const item = (name: string) => button(name, '.nb-tabbar');
    const current = () => p.eval(`document.querySelector('.nb-tabbar [aria-current=page]')?.innerText.trim() ?? null`);
    await tap(p, item('Read'));
    await titleIs(p, 'Read');
    assert.equal(await current(), 'Read');
    await tap(p, item('Write'));
    await titleIs(p, 'Write');
    await tap(p, item('Write'));
    await tap(p, item('Menu'));
    await p.until(`document.querySelector('[role=dialog]')?.getBoundingClientRect().left === 0`);
    assert.deepEqual((await p.eval<{ problems: string[] }>(TOUCH_AUDIT)).problems, []);
    await p.click('Settings', '[role=dialog]');
    await titleIs(p, 'Settings');
    assert.equal(await current(), null);
    for (const view of ['Write', 'Read', 'Dashboard']) {
      await p.eval('history.back()');
      await titleIs(p, view);
    }
    assert.equal(await p.eval('location.href'), url);
    // Back also leaves an open menu behind instead of keeping it over the screen.
    await tap(p, item('Help'));
    await titleIs(p, 'Help');
    await tap(p, item('Menu'));
    await p.until(`document.querySelector('[role=dialog]')`);
    await p.eval('history.back()');
    await titleIs(p, 'Dashboard');
    await p.until(`!document.querySelector('[role=dialog]')`);
  }, { width: 390, height: 844 }],

  ['touch: while scanning, the highlight stays in sight and the bottom navigation is away', async (p) => {
    await touch(p);
    for (const view of ['Write', 'Help']) {
      await go(p, view);
      if (view === 'Write') await tap(p, button('Start scanning'));
      else await eyes(p, 'Blink');
      await p.until(`document.querySelector('main .nb-scan-row')`);
      const seen = await p.eval<{ hidden: number; bar: number; rows: number }>(`new Promise((done) => {
        const rows = new Set(); let hidden = 0, bar = 0; const end = performance.now() + 9500;
        const look = () => {
          const row = document.querySelector('main .nb-scan-row');
          if (row) {
            rows.add(row.innerText);
            const r = row.getBoundingClientRect();
            const top = document.querySelector('.nb-stay')?.getBoundingClientRect().bottom ?? 0;
            if (r.top < Math.max(0, top) - 4 || r.bottom > innerHeight + 1) hidden++;
            if (getComputedStyle(document.querySelector('.nb-tabbar')).display !== 'none') bar++;
          }
          if (performance.now() < end) requestAnimationFrame(look); else done({ hidden, bar, rows: rows.size });
        };
        requestAnimationFrame(look);
      })`);
      assert.ok(seen.rows >= 5, `${view}: only ${seen.rows} rows seen`);
      // One frame may pass between the new highlight and the scroll that follows it.
      assert.ok(seen.hidden <= seen.rows * 2, `${view}: highlight out of sight for ${seen.hidden} frames`);
      assert.equal(seen.bar, 0);
      await eyes(p, 'Double blink');
      if (view === 'Write') {
        await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Paused')`);
        await tap(p, button('Stop scanning'));
      }
      await p.until(`getComputedStyle(document.querySelector('.nb-tabbar')).display !== 'none'`);
    }
  }, { width: 320, height: 640 }],

  ['touch: keys are large and apart, and scanning takes the same steps', async (p) => {
    await touch(p);
    await go(p, 'Write');
    for (const [w, h] of [[320, 640], [390, 844], [768, 1024]]) {
      await p.size(w, h);
      await sleep(200);
      const tight = await p.eval<string[]>(`(() => {
        const keys = [...document.querySelectorAll('.nb-keys button')].map((b) => [b.innerText, b.getBoundingClientRect()]);
        const found = keys.filter(([, r]) => r.width < 43.5 || r.height < 47.5).map(([n, r]) => n + ' ' + r.width + 'x' + r.height);
        for (const [n, a] of keys) for (const [m, b] of keys) {
          const dx = Math.max(a.left, b.left) - Math.min(a.right, b.right), dy = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
          if (n !== m && Math.max(dx, dy) < 7.5) found.push(n + ' touches ' + m);
        }
        return found;
      })()`);
      assert.deepEqual(tight, [], `${w} px`);
      assert.deepEqual(await p.eval(`[...document.querySelectorAll('.nb-keys')].map((r) => r.children.length)`), [6, 10, 10, 10, 10, 7]);
    }
    await p.size(390, 844);
    for (const k of ['H', 'I']) await tap(p, key(k));
    await p.until(`document.querySelector('#message').value === 'HI'`);
    // Close to the edge it is still this key and not its neighbour.
    await p.eval(`(${key('H')}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await sleep(150);
    const edge = await box(p, key('H'));
    await tapAt(p, edge.right - 3, edge.bottom - 3);
    await p.until(`document.querySelector('#message').value === 'HIH'`);
  }, { width: 390, height: 844 }],

  ['touch: the question in Write comes into sight, and a double tap does not answer it', async (p) => {
    await touch(p);
    await go(p, 'Write');
    await tap(p, key('A'));
    await tap(p, key('Speak'));
    await p.until(`document.querySelector('[role=alertdialog]')`);
    await sleep(300);
    const q = await box(p, `document.querySelector('[role=alertdialog]')`);
    const bar = await box(p, `document.querySelector('.nb-tabbar')`);
    assert.ok(q.top >= 0 && q.bottom <= bar.top, `question at ${q.top} to ${q.bottom}, navigation at ${bar.top}`);
    await secondClick(p, button('Confirm'));
    assert.equal((await spoken(p)).length, 0);
    await tap(p, button('Confirm'));
    await p.until('window.__spoken.length === 1');
    await tap(p, button('Saved'));
    await tap(p, `document.querySelector('main [aria-label^="Delete:"]')`);
    await p.until(`document.querySelector('dialog[open]')`);
    const count = () => p.eval(`document.querySelectorAll('main [aria-label^="Delete:"]').length`);
    const n = await count();
    await tap(p, button('Cancel', 'dialog[open]'));
    assert.equal(await count(), n);
  }, { width: 390, height: 844 }],

  ['touch: Help shows the message and both answers without scrolling', async (p) => {
    await touch(p);
    await go(p, 'Help');
    for (const [w, h] of [[320, 640], [844, 390]]) {
      await p.size(w, h);
      await tap(p, button('Discomfort or Pain'));
      await p.until(`document.querySelector('dialog[open]')`);
      await sleep(400);
      assert.ok(await p.eval(`document.querySelector('dialog[open]').innerText.includes('I am experiencing pain or physical discomfort. Please check on me soon.')`));
      for (const name of ['Cancel', 'Speak now']) {
        const b = await box(p, button(name, 'dialog[open]'));
        assert.ok(b.height >= 52 && b.top >= 0 && b.bottom <= h, `${name} at ${w} px: ${b.top} to ${b.bottom}`);
      }
      await secondClick(p, button('Speak now', 'dialog[open]'));
      assert.equal((await spoken(p)).length, 0);
      await tap(p, button('Cancel', 'dialog[open]'));
      await p.until(`!document.querySelector('dialog[open]')`);
    }
    await tap(p, button('Need Water'));
    await p.until(`document.querySelector('dialog[open]')`);
    await tap(p, button('Speak now', 'dialog[open]'));
    await p.until('window.__spoken.length === 1');
  }, { width: 320, height: 640 }],

  ['every screen in use, with a recording, history and a draft, fits every width', async (p) => {
    await p.click('Record signal', 'header');
    await sleep(1500);
    await p.eval(`[...document.querySelectorAll('header button')].find((b) => b.innerText.startsWith('Stop')).click()`);
    await p.until(`document.querySelector('main').innerText.includes('has not been downloaded')`);
    await nav(p, 'Write');
    await p.eval(`(${key('H')}).click()`);
    await p.click('Phrases', 'main');
    const found: string[] = [];
    for (const view of VIEWS) {
      await p.size(1440, 1000);
      await nav(p, view);
      await titleIs(p, view);
      await p.until(`document.querySelector('main h2')`);
      await sleep(200);
      await p.eval(`document.querySelectorAll('main details').forEach((d) => (d.open = true))`);
      for (const [w, h] of [[1440, 1000], [768, 1024], [390, 844], [320, 640]]) {
        await p.size(w, h);
        await sleep(250);
        const r = await p.eval<{ problems: string[] }>(AUDIT);
        found.push(...r.problems.map((x) => `${view} ${w}: ${x}`));
        if (shots) await p.screenshot(path.join(shots, `used-${view.replace(/\s/g, '')}-${w}.png`));
      }
    }
    assert.deepEqual(found, []);
  }],

  ['shell: the narrow navigation stays narrow, and messages can be read again', async (p) => {
    const width = () => p.eval<number>(`document.querySelector('aside').getBoundingClientRect().width`);
    await p.until(`document.querySelector('aside').getBoundingClientRect().width > 200`);
    await p.click('Narrow navigation', 'aside');
    await p.until(`document.querySelector('aside').getBoundingClientRect().width < 100`);
    await p.reload();
    assert.ok((await width()) < 100, 'still narrow after a reload');
    // Every entry keeps its name for screen readers.
    const names = await p.eval<string[]>(`[...document.querySelectorAll('nav[aria-label="Main navigation"] button')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim())`);
    for (const view of VIEWS) assert.ok(names.some((n) => n.includes(view)), view);
    if (shots) await p.screenshot(path.join(shots, 'state-narrow.png'));
    await p.click('Widen navigation', 'aside');
    await p.until(`document.querySelector('aside').getBoundingClientRect().width > 200`);

    await p.click('Messages', 'header');
    await p.until(`document.querySelector('header section[aria-label=Messages]')`);
    await p.press('Escape');
    await p.until(`!document.querySelector('header section[aria-label=Messages]')`);
    assert.equal(await p.eval(`document.activeElement.getAttribute('aria-label').startsWith('Messages')`), true, 'the focus is back on the button');
    const phrase = await p.eval<string>(`(() => { const b = [...document.querySelectorAll('main section')].find((s) => /phrase/i.test(s.querySelector('h2, h3')?.innerText ?? '')).querySelector('ul button, div button.nb-btn-small, button.nb-btn-small'); b.click(); return b.innerText; })()`);
    await titleIs(p, 'Write');
    assert.ok((await message(p)).includes(phrase.trim()), phrase);
    assert.equal((await spoken(p)).length, 0, 'a phrase from the dashboard speaks nothing');
    await p.click('Messages', 'header');
    await p.until(`document.querySelector('header section[aria-label=Messages] li')`);
    if (shots) await p.screenshot(path.join(shots, 'state-messages.png'));
  }],

  ['signal monitor: channel values are those of the samples, and stand still with the picture', async (p) => {
    await nav(p, 'Signal Monitor');
    const values = () => p.eval<string>(`[...document.querySelectorAll('main table')].find((t) => t.innerText.includes('RMS')).innerText`);
    await p.until(`[...document.querySelectorAll('main table')].some((t) => /RMS/.test(t.innerText) && /\\d/.test(t.innerText))`);
    const first = await values();
    await p.eval(`(() => { window.__was = ${JSON.stringify(first)}; })()`);
    await p.until(`[...document.querySelectorAll('main table')].find((t) => t.innerText.includes('RMS')).innerText !== window.__was`);
    await p.click('Freeze picture', 'main');
    await sleep(700);
    const frozen = await values();
    await sleep(1300);
    assert.equal(await values(), frozen);
  }],

  ['drawers: what closes is out of reach at once, and less motion removes it at once', async (p) => {
    await nav(p, 'Write');
    await still(p);
    await p.click('Phrases', 'main');
    await p.until(`document.querySelector('main button[aria-expanded=true]')`);
    const open = `[...document.querySelectorAll('main button[aria-expanded]')].find((b) => b.innerText.includes('Phrases'))`;
    const closing = await p.eval<{ reachable: number; seen: string[] }>(`(async () => {
      const all = () => [...document.querySelectorAll('main .nb-rise')];
      const before = all().length;
      (${open}).click();
      await new Promise((r) => setTimeout(r, 20));
      return { reachable: all().filter((e) => !e.closest('[inert]')).length - (before - 1), seen: all().map((e) => (e.closest('[inert]') ? 'inert ' : '') + e.innerText.slice(0, 40)) };
    })()`);
    assert.equal(closing.reachable, 0, `after closing: ${JSON.stringify(closing.seen)}`);
    await sleep(400);
    assert.equal(await p.eval(`document.querySelectorAll('main [inert]').length`), 0, 'nothing stays behind');
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.reload();
    await nav(p, 'Write');
    // The first picture of a fresh page takes this browser a third of a second. That is not what is measured here.
    await still(p);
    await p.click('Phrases', 'main');
    await sleep(100);
    await still(p);
    await p.eval(`(${open}).click()`);
    await sleep(80);
    assert.equal(await p.eval(`document.querySelectorAll('main [inert]').length`), 0);
  }],

  ['touch: groups of advanced settings fold on a phone and keep their values', async (p) => {
    await touch(p);
    await go(p, 'Advanced Settings');
    await pick(p, 'Timing & Scanning');
    const group = (name: string) => button(name, 'main h3');
    await p.until(group('Scanning'));
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('main h3 button')].map((b) => b.getAttribute('aria-expanded'))`), ['true', 'false', 'false']);
    await tap(p, group('Selecting'));
    await p.until(`(${group('Selecting')}).getAttribute('aria-expanded') === 'true'`);
    await set(p, 'Pause between eye commands', '700');
    await tap(p, group('Selecting'));
    await p.until(`(${group('Selecting')}).getAttribute('aria-expanded') === 'false'`);
    await p.until(`JSON.parse(localStorage.getItem('neurobridge.settings.v1')).dwellGuardMs === 700`);
    await tap(p, button('Signal Configuration', 'main nav[aria-label="Next and previous section"]'));
    await p.until(`document.querySelector('[data-section]').getAttribute('aria-label') === 'Signal Configuration'`);
    // A tablet has room for everything.
    await p.size(768, 1024);
    await p.until(`!document.querySelector('main h3 button')`);
  }, { width: 390, height: 844 }],

  ['touch: a tap on a chart reads the value there', async (p) => {
    await touch(p);
    await go(p, 'Signal Monitor');
    await sleep(1500);
    const chart = `document.querySelector('[data-testid=monitor-waveform]')`;
    await tap(p, chart);
    await p.until(`document.querySelector('figcaption').innerText.includes('s ago')`);
    await sleep(500);
    assert.ok(await p.eval(`document.querySelector('figcaption').innerText.includes('s ago')`), 'the value stays after the finger left');
    await tap(p, chart);
    await p.until(`!document.querySelector('figcaption').innerText.includes('s ago')`);
    await go(p, 'Processing Lab');
    // Every part of a picture can be tapped from the first moment, also while it is still being uncovered.
    assert.deepEqual(await p.eval(`(() => {
      const c = document.querySelector('[data-testid=lab-waveform-canvas]');
      c.scrollIntoView({ block: 'center', behavior: 'instant' });
      c.style.animation = 'none'; c.offsetWidth; c.style.animation = '';
      const running = c.getAnimations();
      running.forEach((a) => { a.pause(); a.currentTime = 0; });
      const r = c.getBoundingClientRect();
      const hit = [0.1, 0.5, 0.9].map((x) => document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2) === c);
      running.forEach((a) => a.play());
      return [running.length, ...hit];
    })()`), [1, true, true, true]);
    await tap(p, `document.querySelector('[data-testid=lab-waveform-canvas]')`);
    await p.until(`/t=.*Filt/s.test(document.querySelector('[data-testid=lab-readout]').innerText)`);
    // The chart comes before the long list of filters, which opens on request.
    assert.equal(await p.eval(`document.querySelector('#lab-parameters').hidden`), true);
    await tap(p, button('Filter settings'));
    await p.until(`!document.querySelector('#lab-parameters').hidden`);
  }, { width: 390, height: 844 }],

  ['3d: the dashboard picture moves, says what it is, stops on request and is given back', async (p) => {
    await p.until(`document.querySelector('[data-testid=stage]').dataset['3d'] === 'on'`, 15000);
    const note = await p.eval<string>(`document.querySelector('.nb-stage-note').innerText`);
    assert.match(note, /Illustration, not brain activity.*simulated eye signal/s);
    assert.ok((await drawn(p, 600)) > 5, 'it moves');
    await p.click('Stop the illustration', 'main');
    await sleep(100);
    assert.equal(await drawn(p, 600), 0, 'a stopped picture costs nothing');
    await nav(p, 'Read');
    await nav(p, 'Dashboard');
    await p.until(`document.querySelector('[data-testid=stage]').dataset['3d'] === 'on'`, 15000);
    assert.equal(await drawn(p, 600), 0, 'it stays stopped on the next visit');
    await p.click('Move the illustration', 'main');
    assert.ok((await drawn(p, 600)) > 5);
    // The signal has priority while it is recorded.
    await p.click('Record signal', 'header');
    await sleep(200);
    assert.equal(await drawn(p, 600), 0);
    await p.eval(`[...document.querySelectorAll('header button')].find((b) => b.innerText.startsWith('Stop')).click()`);
    await titleIs(p, 'Recordings');
    // Coming and going must not collect pictures: a browser allows only about 16.
    for (let i = 0; i < 4; i++) {
      await nav(p, 'Dashboard');
      await p.until(`document.querySelector('[data-testid=stage]').dataset['3d'] === 'on'`, 15000);
      await nav(p, 'Settings');
      await titleIs(p, 'Settings');
    }
    assert.equal(await p.eval(`window.__stages.filter((gl) => !gl.isContextLost()).length`), 0);
    assert.equal(await drawn(p, 400), 0);
  }, { before: STAGE_WATCH + settingsBefore({ effects: 'full' }) }],

  ['3d: without graphics, after losing them, or when not wanted, a still drawing takes its place', async (p) => {
    const still3d = async (why: string) => {
      await p.until(`document.querySelector('[data-testid=mode-read]')`);
      await sleep(700);
      assert.deepEqual(await p.eval(`(() => { const s = document.querySelector('[data-testid=stage]'); return [s.dataset['3d'], s.querySelectorAll('canvas').length, getComputedStyle(s.querySelector('svg')).opacity]; })()`), ['off', 0, '1'], why);
    };
    const stored = async (settings: object) => {
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify(${JSON.stringify(settings)}))`);
      p.requests.length = 0;
      await p.reload();
    };
    await p.until(`document.querySelector('[data-testid=stage]').dataset['3d'] === 'on'`, 15000);
    await p.eval(`window.__stages.find((gl) => !gl.isContextLost() && gl.canvas.isConnected).getExtension('WEBGL_lose_context').loseContext()`);
    await p.until(`document.querySelector('[data-testid=stage]').dataset['3d'] === 'off'`);
    await still3d('graphics memory taken away');
    const notLoaded = () => assert.ok(!p.requests.some((u) => /three|BrainScene/.test(u)), 'the 3D code is not even loaded');
    for (const settings of [{ effects: 'off' }, { effects: 'full', motion: 'reduced' }]) {
      await stored(settings);
      await still3d(JSON.stringify(settings));
      notLoaded();
    }
    // High contrast has no picture at all behind the text, not even a still one.
    await stored({ effects: 'full', contrast: 'high' });
    await p.until(`document.querySelector('[data-testid=mode-read]')`);
    await sleep(700);
    assert.deepEqual(await p.eval(`(() => { const s = document.querySelector('[data-testid=stage]'); return [s.dataset['3d'], s.querySelectorAll('canvas').length, getComputedStyle(s).display]; })()`), ['off', 0, 'none']);
    notLoaded();
    await stored({ effects: 'full' });
    await p.eval(`sessionStorage.setItem('no3d', '1')`);
    await p.reload();
    await still3d('browser without WebGL');
    await nav(p, 'Signal Monitor');
    await p.until(`document.querySelector('[data-testid=monitor-waveform]')`);
    assert.equal(await p.eval(`[...document.querySelectorAll('main button')].some((b) => b.textContent === '3D')`), false, 'nothing is offered that cannot work');
  }, { before: STAGE_WATCH + settingsBefore({ effects: 'full' }) }],

  ['3d: the signal monitor shows the same samples in depth and returns to the flat chart', async (p) => {
    await nav(p, 'Signal Monitor');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.textContent === '3D')`);
    await p.click('3D', 'main');
    await p.until(`document.querySelector('[data-testid=monitor-3d]')?.dataset.ready === 'true'`, 15000);
    assert.match(await p.eval<string>(`document.querySelector('figcaption').innerText`), /Simulated/);
    assert.ok((await drawn(p, 600)) > 5);
    await p.click('Together', 'main');
    await p.until(`document.querySelector('[data-testid=monitor-waveform]') && !document.querySelector('[data-testid=monitor-3d]')`);
    assert.equal(await p.eval(`window.__stages.filter((gl) => !gl.isContextLost()).length`), 0);
    assert.ok(await p.eval(`document.querySelector('[data-testid=channel-scope]').getAttribute('aria-label').includes('simulator')`));
  }, { before: STAGE_WATCH + settingsBefore({ effects: 'full' }) }],

  ['signal monitor: a frozen picture can be zoomed and moved, a running one cannot', async (p) => {
    await nav(p, 'Signal Monitor');
    const part = () => p.eval<string | undefined>(`document.querySelector('[data-testid=zoom-part]')?.innerText`);
    await sleep(600);
    assert.equal(await part(), undefined);
    await p.click('Freeze picture', 'main');
    await p.until(`document.querySelector('[data-testid=zoom-part]')`);
    await still(p);
    assert.match((await part())!, /^5\.0 s shown, up to 0\.0 s/);
    assert.equal(await p.eval(`(${button('Later', 'main')}).disabled`), true, 'nothing is newer than the end');
    await p.click('Zoom in', 'main');
    await p.until(`/^2\\.5 s shown, up to 1\\.3 s/.test(document.querySelector('[data-testid=zoom-part]').innerText)`);
    await p.click('Earlier', 'main');
    await p.until(`/up to 2\\.5 s/.test(document.querySelector('[data-testid=zoom-part]').innerText)`);
    // Dragging to the right shows what was before.
    await p.eval(`(() => { const c = document.querySelector('[data-testid=monitor-waveform]'); c.setPointerCapture = () => {}; const r = c.getBoundingClientRect(); const go = (t, x) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: r.left + x, clientY: r.top + 90 })); go('pointerdown', 300); go('pointermove', 500); go('pointerup', 500); })()`);
    await p.until(`Number(/up to ([\\d.]+) s/.exec(document.querySelector('[data-testid=zoom-part]').innerText)[1]) > 2.7`);
    await p.click('Show all', 'main');
    await p.until(`/^15\\.0 s shown, up to 0\\.0 s/.test(document.querySelector('[data-testid=zoom-part]').innerText)`);
    assert.equal(await p.eval(`(${button('Zoom out', 'main')}).disabled`), true);
    await p.click('Show live picture', 'main');
    await p.until(`!document.querySelector('[data-testid=zoom-part]')`);
  }],

  ['visualizer: every input of the board has its own lane, name and numbers (artificial device)', async (p) => {
    // Input c rests 100·c counts above the first, so a mixed-up input would show at once.
    await p.eval(`__usb.signal = (c) => 100 * c`);
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelectorAll('.nb-input-switch').length === 6`);
    const names = await p.eval<string[]>(`[...document.querySelectorAll('.nb-input-switch')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`);
    assert.deepEqual(names.map((n) => n.slice(0, 3)), ['CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6']);
    assert.equal(names.filter((n) => /Horizontal/.test(n)).length, 1);
    assert.equal(names.filter((n) => /Vertical/.test(n)).length, 1);
    await p.until(`[...document.querySelectorAll('[data-testid=signal-health] tbody tr')].filter((r) => r.children[3].innerText !== '–').length === 6`);
    const means = await p.eval<number[]>(`[...document.querySelectorAll('[data-testid=signal-health] tbody tr')].map((r) => Number(r.querySelector('[data-label=Mean]').innerText))`);
    means.forEach((m, c) => assert.ok(Math.abs(m - (2040 + 4 + 101 * c)) < 1.5, `input ${c + 1}: ${m}`));
    // Arriving data is no judgement: the steps are listed one by one, and the board has no tested signal.
    const steps = await p.eval<string>(`document.querySelector('.nb-checks').innerText`);
    assert.match(steps, /Device connected[\s\S]*Arriving from hardware[\s\S]*Complete here[\s\S]*6 of 6 inputs/);
    await says(p, 'No finding does not mean a good signal');
    assert.match(await p.text(), /Unit\s*counts/);
    assert.doesNotMatch(await p.text(), /µV/);
    const scope = (kind: string) => p.eval<string>(`document.querySelector('[data-testid=scope-${kind}]').getAttribute('aria-label')`);
    assert.match(await scope('raw'), /^Raw waveform of 6 inputs/);
    await p.eval(`document.querySelectorAll('.nb-input-switch input').forEach((e, i) => { if (i === 1 || i === 5) e.click(); })`);
    await p.until(`/of 4 inputs/.test(document.querySelector('[data-testid=scope-raw]').getAttribute('aria-label'))`);
    assert.match(await scope('filtered'), /of 4 inputs/);
    await p.click('Deselect all', 'main');
    await says(p, 'No input is selected');
    await p.click('Select all', 'main');
    await p.until(`/of 6 inputs/.test(document.querySelector('[data-testid=scope-raw]').getAttribute('aria-label'))`);
    // Another source has other inputs.
    await nav(p, 'Device');
    await p.click('Disconnect', 'main');
    await sourceIs(p, 'SIMULATED');
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelectorAll('.nb-input-switch').length === 2`);
    await says(p, 'SIMULATED');
    await says(p, 'Generated values');
  }, { before: USB_STUB }],

  ['visualizer: the value under the pointer is the sample of that moment (artificial device)', async (p) => {
    // A slow triangle, known for every sample. The board's own noise is at most 4 counts.
    await p.eval(`window.__eye = { get h() { const n = (__samples - 1) % 400; return n < 200 ? n * 4 - 400 : 1200 - n * 4; }, v: 0 }`);
    await bluetoothLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('2 s', 'main');
    await p.until(`/last 2 s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    await boardRest(p);
    await p.click('Pause picture', 'main');
    await p.eval(`document.querySelector('[role=slider][aria-label^="Read values: raw"]').focus()`);
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const read = `document.querySelector('[role=slider][aria-label^="Read values: raw"]').getAttribute('aria-valuetext')`;
      const before = await p.eval<string>(read);
      for (let j = 0; j <= i % 3; j++) await p.press('ArrowLeft');
      await p.until(`${read} !== ${JSON.stringify(before)}`);
      await sleep(60);
      const text = await p.eval<string>(read);
      const [, minutes, seconds, h] = /^(?:(\d+):)?([\d.]+)(?: s)?: CH1 (-?[\d.]+)/.exec(text) ?? assert.fail(text);
      const n = Math.round(((Number(minutes ?? 0) * 60 + Number(seconds)) * 1000) / 2) % 400;
      const wanted = 2048 + (n < 200 ? n * 4 - 400 : 1200 - n * 4);
      assert.ok(Math.abs(Number(h) - wanted) <= 4.1, `${text}: ${wanted} was sent`);
      seen.push(text);
    }
    assert.ok(new Set(seen).size > 8, 'the readings lie at different moments');
  }, { before: BLUETOOTH_STUB }],

  ['visualizer: time window, zoom and height of a lane change the picture, and reset does', async (p) => {
    await nav(p, 'Signal Visualizer');
    const ink = () => p.eval<number>(`(async () => {
      // Height of the line of the first input: rows of its lane with its colour.
      const c = document.querySelector('[data-testid=scope-raw]');
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // Every change must first be drawn, which takes a moment on a busy computer. The picture is ready when it no longer changes.
      for (const end = performance.now() + 8000; c.toDataURL() === window.__before; await wait(50)) if (performance.now() > end) throw new Error('the picture did not change');
      for (let last = '', same = 0, now; same < 2; await wait(250)) { now = c.toDataURL(); same = now === last ? same + 1 : 0; last = now; }
      window.__before = c.toDataURL();
      const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height / 2) - 6);
      const own = getComputedStyle(document.documentElement).getPropertyValue('--nb-in-1').trim().slice(1).match(/../g).map((x) => parseInt(x, 16));
      let top = Infinity, bottom = -1;
      for (let y = 0; y < height; y++) for (let x = Math.floor(width * 0.4); x < width; x++) { const i = (y * width + x) * 4; if (own.every((v, k) => Math.abs(data[i + k] - v) < 6)) { top = Math.min(top, y); bottom = y; } }
      return bottom - top + 1;
    })()`);
    const seconds = () => p.eval<string>(`document.querySelector('[role=slider][aria-label^="Read values: raw"]').getAttribute('aria-valuemax')`);
    for (const s of [1, 2, 3, 10, 5]) {
      await p.click(`${s} s`, 'main');
      await p.until(`/last ${s} s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
      assert.equal(await seconds(), String(s * 1000));
    }
    await sleep(1500);
    await p.click('Pause picture', 'main');
    await choose(p, 'Height of a lane', '500');
    const one = await ink();
    await p.eval('void (window.__unzoomed = window.__before)');
    await set(p, 'Zoom', 4);
    const four = await ink();
    // The line itself is about two pixels thick.
    assert.ok(four > one * 2.4 && four < one * 4.6, `${one} pixels high, then ${four} at 4 times`);
    await p.click('Reset zoom', 'main');
    assert.equal(await ink(), one, 'as high as before');
    assert.ok(await p.eval('window.__before === window.__unzoomed'), 'the same picture as before, to the pixel');
    await set(p, 'Zoom', 10);
    await p.until(`document.querySelector('main output').innerText === '10×'`);
  }, { before: STEADY_CANVAS }],

  ['visualizer: a stopped picture stays, goes back by windows, and nothing is lost meanwhile (artificial device)', async (p) => {
    await bluetoothLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('1 s', 'main');
    await p.click('Record signal', 'header');
    await boardRest(p);
    await boardRest(p);
    const part = () => p.eval<string>(`document.querySelector('[data-testid=view-part]').innerText`);
    const edges = async () => [...(await part()).matchAll(/([\d.]+) s/g)].slice(0, 2).map((m) => Number(m[1]));
    // Every text that the page shows from here on, however short.
    await p.eval(`(() => { const e = document.querySelector('[data-testid=view-part]'); window.__told = []; new MutationObserver(() => __told.push(e.innerText)).observe(e, { childList: true, characterData: true, subtree: true }); })()`);
    await p.click('Pause picture', 'main');
    await p.until(`/^Stopped/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    const [from, to] = await edges();
    assert.ok(Math.abs(to - from - 1) < 0.11, `${from} to ${to}`);
    await sleep(700);
    const told = (await p.eval<string[]>('__told')).filter((t) => t.startsWith('Stopped'));
    assert.deepEqual([...new Set(told)], [await part()], 'the part of the stopped picture is right from the first moment');
    assert.ok(to > 3.9, `${to}`);
    const picture = () => p.eval<string>(`document.querySelector('[data-testid=scope-raw]').toDataURL()`);
    await sleep(300);
    const still1 = await picture();
    const samples = await p.eval<number>('__samples');
    await boardRest(p);
    assert.equal(await picture(), still1, 'the picture stands still');
    assert.ok((await p.eval<number>('__samples')) > samples + 900, 'the board goes on');
    await p.click('Previous window', 'main');
    await p.until(`!document.querySelector('[data-testid=view-part]').innerText.includes('${to.toFixed(1)} s')`);
    const [from2, to2] = await edges();
    assert.ok(Math.abs(to2 - from) < 0.11 && Math.abs(from2 - (from - 1)) < 0.11, `${from2} to ${to2}`);
    // The words change at once, the picture with the next frame.
    await p.eval(`void (window.__still = ${JSON.stringify(still1)})`);
    await p.until(`document.querySelector('[data-testid=scope-raw]').toDataURL() !== window.__still`);
    await p.click('Next window', 'main');
    await p.until(`document.querySelector('[data-testid=view-part]').innerText.includes('to ${to.toFixed(1)} s')`);
    assert.equal(await p.eval(`(${button('Next window')}).disabled`), true);
    // Muscle filter, stopped picture, cleared picture: the recording holds what was received, all of it.
    await p.click('EMG > 70 Hz', 'main');
    await p.click('Back to live', 'main');
    await p.click('Clear picture', 'main');
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    const csv = await exported(p, 'CSV');
    assert.match(csv, /^time_ms,raw_h,raw_v,filtered_h,filtered_v,marker$/m);
    const times = timesOf(csv);
    assert.ok(times.length > 2900, `${times.length} samples`);
    for (let i = 1; i < times.length; i++) assert.equal(times[i] - times[i - 1], 2, `sample ${i}`);
    const rows = csv.split('\n').filter((l) => /^\d/.test(l)).map((l) => l.split(',').map(Number));
    assert.ok(rows.every((r) => Math.abs(r[1] - 2048) <= 4), 'received values, not those of the picture');
    const json = JSON.parse(await exported(p, 'JSON'));
    assert.equal(json.frames?.length ?? json.samples?.length, times.length);
  }, { before: BLUETOOTH_STUB + DOWNLOADS }],

  ['visualizer: filters are named in their order, act on one input or on all, and can be reset', async (p) => {
    await nav(p, 'Signal Visualizer');
    const stages = () => p.eval<string[]>(`[...document.querySelectorAll('[data-testid=filter-stages] li')].map((e) => e.innerText)`);
    const are = async (...wanted: string[]) => {
      await p.until(`document.querySelectorAll('[data-testid=filter-stages] li').length === ${wanted.length}`);
      assert.deepEqual(await stages(), wanted);
    };
    await are('Received samples', 'High-pass 0.1 Hz', 'Notch 50 Hz', 'Low-pass 10 Hz (EOG)');
    await p.click('1 Hz', 'main');
    await says(p, 'A gaze that is held looks like a short pulse');
    await p.click('60 Hz', 'main');
    await p.click('EEG < 45 Hz', 'main');
    await are('Received samples', 'High-pass 1 Hz', 'Notch 60 Hz', 'Low-pass 45 Hz (EEG)');
    await says(p, 'it still shows eye movements, not brain activity');
    const only = (value: string) => choose(p, 'Applies to', value);
    await only('1');
    await p.click('Filters on', 'main');
    await are('Received samples', 'No filter');
    await only('0');
    await are('Received samples', 'High-pass 1 Hz', 'Notch 60 Hz', 'Low-pass 45 Hz (EEG)');
    await only('all');
    await says(p, 'The inputs have different filters');
    await p.click('Standard filters', 'main');
    await are('Received samples', 'High-pass 0.1 Hz', 'Notch 50 Hz', 'Low-pass 10 Hz (EOG)');
    // Only the picture: the filters of eye control are as they were.
    assert.equal(await p.eval(`localStorage.getItem('neurobridge.settings.v1')?.includes('emg') ?? false`), false);
    for (const [choice, kinds] of [['Raw', ['raw']], ['Filtered', ['filtered']], ['Both', ['raw', 'filtered']]] as const) {
      await p.click(choice, 'main');
      await p.until(`document.querySelectorAll('main canvas[data-testid^=scope-]').length === ${kinds.length}`);
      assert.deepEqual(await p.eval(`[...document.querySelectorAll('main canvas[data-testid^=scope-]')].map((e) => e.dataset.testid)`), kinds.map((k) => `scope-${k}`));
      assert.deepEqual(await p.eval(`[...document.querySelectorAll('main .nb-kind')].map((e) => e.innerText)`), kinds.map((k) => k.toUpperCase()));
    }
  }],

  ['pictures say where the signal comes from: simulated, replayed simulation, connected device (artificial)', async (p) => {
    const words = () => p.eval<string[]>(`[...document.querySelectorAll('main [data-testid=picture-source]')].map((e) => e.innerText)`);
    const edges = () => p.eval<string[]>(`[...document.querySelectorAll('main .nb-scope')].map((e) => e.dataset.source)`);
    // The word behind the lines: its colour is found in the lower left corner of the plot, and nowhere without a word.
    const ground = (id: string) => `(() => {
      const c = document.querySelector('[data-testid=${id}]');
      const { data } = c.getContext('2d').getImageData(Math.round(c.width * 0.09), Math.round(c.height * 0.7), Math.round(c.width * 0.2), Math.round(c.height * 0.2));
      let warm = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 2]) warm++;
      return warm;
    })()`;
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelectorAll('main .nb-scope').length === 2`);
    assert.deepEqual(await words(), ['Simulated', 'Simulated']);
    assert.deepEqual(await edges(), ['SIMULATED', 'SIMULATED']);
    await p.click('Record signal', 'header');
    await sleep(1500);
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    await nav(p, 'Device');
    await p.until(`document.querySelector('[data-testid=device-waveform]')`);
    // The word SIMULATED stands in the picture.
    await p.until(`${ground('device-waveform')} > 100`);
    await p.click('Replay', 'main');
    await sourceIs(p, 'RECORDED');
    await p.until(`document.querySelector('main .nb-scope').dataset.source === 'RECORDED'`);
    await nav(p, 'FFT Visualizer');
    await p.until(`document.querySelectorAll('main [data-testid=picture-source]').length === 2`);
    assert.deepEqual(await words(), ['Replay, simulated', 'Replay, simulated']);
    assert.deepEqual([...new Set(await edges())], ['RECORDED']);
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelectorAll('main .nb-scope').length === 2`);
    assert.deepEqual([...new Set(await words())], ['Live device']);
    assert.deepEqual([...new Set(await edges())], ['LIVE']);
    await sleep(800);
    assert.equal(await p.eval(ground('scope-raw')), 0, 'no word behind a signal that is being measured');
  }, { before: `${USB_STUB}${settingsBefore({ theme: 'dark', effects: 'off' })}` }],

  ['visualizer: “Combined” shows both lines at once, and reads the same values as each picture alone', async (p) => {
    await nav(p, 'Signal Visualizer');
    await sleep(2500);
    await p.click('Pause picture', 'main');
    const read = async (choice: string) => {
      await p.click(choice, 'main');
      await p.until(`document.querySelectorAll('main canvas[data-testid^=scope-]').length === 1`);
      await p.eval(`document.querySelector('main [role=slider][aria-label^="Read values"]').focus()`);
      for (let i = 0; i < 6; i++) await p.press('ArrowLeft');
      await p.until(`!/Nothing/.test(document.querySelector('main [role=slider][aria-label^="Read values"]').getAttribute('aria-valuetext'))`);
      await sleep(150);
      return p.eval<string>(`document.querySelector('main [role=slider][aria-label^="Read values"]').getAttribute('aria-valuetext')`);
    };
    const numbers = (s: string) => (s.split(': ')[1].match(/-?\d+\.\d/g) ?? []).map(Number);
    const raw = await read('Raw');
    const filtered = await read('Filtered');
    const both = await read('Combined');
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('main .nb-kind')].map((e) => e.innerText)`), ['RAW', 'FILTERED']);
    assert.equal(both.split(': ')[0], raw.split(': ')[0], 'the same sample');
    const [r, f, b] = [raw, filtered, both].map(numbers);
    assert.deepEqual(b, [r[0], f[0], r[1], f[1]], `${raw} | ${filtered} | ${both}`);
    // Both lines are in the picture: the colour of the input and the grey of the received signal.
    const ink = await p.eval<number[]>(`(() => {
      const c = document.querySelector('[data-testid=scope-combined]');
      const { data } = c.getContext('2d').getImageData(Math.round(c.width * 0.2), 40, Math.round(c.width * 0.6), Math.round(c.height * 0.38));
      const style = getComputedStyle(document.documentElement);
      return ['--nb-in-1'].map((n) => { const own = style.getPropertyValue(n).trim().slice(1).match(/../g).map((x) => parseInt(x, 16)); let k = 0; for (let i = 0; i < data.length; i += 4) if (own.every((v, j) => Math.abs(data[i + j] - v) < 8)) k++; return k; });
    })()`);
    assert.ok(ink[0] > 200, `the filtered line is drawn in the colour of its input: ${ink}`);
  }],

  ['visualizer: a change of the picture fades over, and is there at once with reduced motion', async (p) => {
    const fades = `(() => { window.__fades = 0; const go = Element.prototype.animate; Element.prototype.animate = function (...a) { if (this.classList.contains('nb-scope-last')) window.__fades++; return go.apply(this, a); }; })()`;
    await p.eval(fades);
    assert.ok(await p.eval(`document.querySelector('[data-testid=signal-edge]').getContext('2d').getImageData(0, 0, 9999, 40).data.some((v) => v > 0)`), 'a line under the bar follows the signal');
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await p.until(`document.querySelectorAll('main .nb-scope').length === 1`);
    await p.click('Filtered', 'main');
    await p.until(`document.querySelector('[data-testid=scope-filtered]') && document.querySelectorAll('main .nb-scope').length === 1`);
    assert.equal(await p.eval('window.__fades'), 1, 'from raw to filtered');
    await p.click('2 s', 'main');
    await p.until('window.__fades === 2');
    await p.until(`!document.querySelector('.nb-scope-last')`);
    await nav(p, 'Settings');
    await p.click('Reduced', 'main');
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await p.until(`document.querySelector('[data-testid=scope-raw]')`);
    await sleep(200);
    assert.equal(await p.eval('window.__fades'), 2, 'nothing fades any more');
    assert.equal(await p.eval(`document.querySelector('[data-testid=signal-edge]')`), null, 'the moving line under the bar is not there either');
  }],

  ['monitor: channel tiles show the newest samples, and the gauges agree with the verdict', async (p) => {
    await nav(p, 'Signal Monitor');
    const value = (c: string, part = 'value') => p.eval<string>(`document.querySelector('[data-testid=channel-meters] [data-channel=${c}] [data-part=${part}]').textContent`);
    await p.until(`/^[+−]\\d+\\.\\d$/.test(document.querySelector('[data-testid=channel-meters] [data-part=value]')?.textContent)`);
    const states = () => p.eval<Record<string, string>>(`Object.fromEntries([...document.querySelectorAll('[data-testid=quality-gauges] > li')].map((e) => [e.dataset.gauge, e.dataset.state]))`);
    const tier = () => p.eval<string>(`document.querySelector('[data-testid=quality-gauges]').closest('.nb-card').innerText`);
    await p.until(`[...document.querySelectorAll('[data-testid=quality-gauges] > li')].every((e) => e.dataset.state === 'fine')`);
    assert.match(await tier(), /Good signal/);
    // A look to the right crosses its limit within the last second, and the tile says so.
    await eyesAfter(p, 'Look right', 0);
    await p.until(`(() => { const part = (n) => document.querySelector('[data-channel=h] [data-part=' + n + ']').textContent; if (parseInt(part('share')) < 100) return false; window.__reached = part('highest'); return true; })()`, 3000);
    const reached = await p.eval<string>('window.__reached');
    assert.ok(Number(reached.slice(1)) > 60, reached);
    await p.click('Noisy', 'main');
    await p.until(`[...document.querySelectorAll('[data-testid=quality-gauges] > li')].some((e) => e.dataset.state !== 'fine')`, 12000);
    await p.until(`!/Good signal/.test(document.querySelector('[data-testid=quality-gauges]').closest('.nb-card').innerText)`);
    const now = await states();
    const worst = Object.values(now).includes('high') ? /Poor signal/ : /Fair signal/;
    assert.match(await tier(), worst, JSON.stringify(now));
    await p.click('Freeze picture', 'main');
    await says(p, 'as frozen');
    await sleep(300);
    const held = await value('v');
    await sleep(700);
    assert.equal(await value('v'), held, 'frozen values stay');
  }],

  ['fft: the highest value of every line can be held, and starts again with another input', async (p) => {
    await nav(p, 'FFT Visualizer');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`, 15000);
    // Into the window first. Otherwise the browser glides there by itself, and the page still moves at the next press.
    const hold = () => p.eval(`(() => { const l = [...document.querySelectorAll('main label')].find((e) => e.innerText.includes('Hold highest')); l.scrollIntoView({ block: 'center', behavior: 'instant' }); l.click(); })()`);
    const slider = `document.querySelector('[aria-label="Read the spectrum at one frequency"]')`;
    /** Reads one low frequency, where eye movements are, for a while: [value now, highest value] each time it changes. */
    const readings = (ms: number) => p.eval<[number, number][]>(`(async () => {
      const key = (e, name) => e.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      const all = [];
      for (const end = performance.now() + ${ms}; performance.now() < end; await new Promise((r) => setTimeout(r, 30))) {
        // The picture makes room for a note while a new input fills, and comes back as a new one.
        const e = ${slider};
        const text = e?.getAttribute('aria-valuetext') ?? '';
        if (text === 'Nothing read yet' && document.activeElement !== e) {
          // Outside the window it is not drawn, and has nothing to read.
          e.scrollIntoView({ block: 'center', behavior: 'instant' });
          e.focus({ preventScroll: true });
          key(e, 'ArrowRight');
        }
        const m = /amplitude ([\\d.]+) .*highest amplitude ([\\d.]+)/.exec(text);
        if (m && String(all.at(-1)) !== String([+m[1], +m[2]])) all.push([+m[1], +m[2]]);
      }
      ${slider}.blur();
      return all;
    })()`);
    await hold();
    await p.until(`document.querySelector('.nb-scope[data-held=true]')`);
    await says(p, 'the highest value of every frequency');
    await p.eval(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Look left').click()`);
    const seen = await readings(7500);
    assert.ok(seen.length > 10, `${seen.length} readings`);
    seen.forEach(([now, top], i) => assert.ok(top >= now && top >= (seen[i - 1]?.[1] ?? 0), `reading ${i}: ${now} now, ${top} highest`));
    // The movement has left the analysed seconds again. Its value stays as the highest one.
    const [last, highest] = seen.at(-1)!;
    assert.equal(highest, Math.max(...seen.map(([now]) => now), seen[0][1]));
    assert.ok(highest > last * 1.5, `${last} now, ${highest} highest`);
    await p.click('CH2', 'main');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`);
    const other = await readings(2500);
    assert.ok(other.length, 'the other input can be read');
    assert.ok(other[0][1] < highest, `${other[0][1]} at the other input, ${highest} at the first one`);
    await hold();
    await p.until(`document.querySelector('.nb-scope[data-held=false]')`);
  }, { before: STEADY_CANVAS + settingsBefore({ effects: 'off' }) }],

  ['colours: another theme is there at once, fades over the page, and never holds up a press', async (p) => {
    await p.eval(`(() => { window.__fades = 0; new MutationObserver((all) => all.forEach((m) => document.documentElement.dataset.recolour === '' && m.oldValue === null && window.__fades++)).observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['data-recolour'] }); })()`);
    const dark = `document.documentElement.classList.contains('dark')`;
    const before = await p.eval<boolean>(dark);
    await p.eval(`document.querySelector('header button[aria-label^="Use "]').click()`);
    await p.until(`${dark} === ${!before}`, 600);
    await p.until('window.__fades === 1');
    await p.until(`document.documentElement.dataset.recolour === undefined`);
    // In the middle of the fade everything can be pressed, at the place where it is.
    assert.equal(await p.eval(`(() => {
      const theme = document.querySelector('header button[aria-label^="Use "]');
      // The list of screens is longer than the window, so each entry is brought into its sight first.
      const hit = (e) => { e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
      theme.click();
      return new Promise((done) => setTimeout(() => done(document.documentElement.dataset.recolour === '' && hit(theme) && [...document.querySelectorAll('aside nav button')].every(hit)), 90));
    })()`), true);
    await p.until(`${dark} === ${before}`, 600);
    await p.click('Help', 'nav');
    await titleIs(p, 'Help');
    await nav(p, 'Settings');
    for (const [name, wanted] of [['Dark', true], ['Light', false]] as const) {
      await p.click(name, 'main');
      await p.until(`${dark} === ${wanted}`, 600);
      assert.equal(await p.eval(`document.querySelector('main .nb-tile[aria-pressed=true]').innerText.trim()`), name);
    }
    // The charts have the colours of the new theme, not of the one before.
    await nav(p, 'Signal Monitor');
    await p.until(`document.querySelector('[data-testid=monitor-waveform]')`);
    await p.eval(`document.querySelector('header button[aria-label^="Use "]').click()`);
    await p.until(dark);
    await p.until(`(() => { const c = document.querySelector('[data-testid=monitor-waveform]'); return c.getContext('2d').getImageData(3, c.height - 3, 1, 1).data[0] < 60; })()`, 2500);
    const fades = await p.eval<number>('window.__fades');
    await nav(p, 'Settings');
    await p.click('Reduced', 'main');
    await p.click('Light', 'main');
    await p.until(`!(${dark})`);
    assert.equal(await p.eval('window.__fades'), fades, 'no fade with reduced motion');
  }, { before: settingsBefore({ theme: 'light' }) }],

  ['loading: a screen that comes slowly shows its name and outline first, and no signal', async (p) => {
    await p.send('Network.setCacheDisabled', { cacheDisabled: true });
    await p.send('Network.emulateNetworkConditions', { offline: false, latency: 900, downloadThroughput: -1, uploadThroughput: -1 });
    // It is there for less than a second, so the page itself writes down what it saw first.
    await p.eval(`(() => {
      new MutationObserver((_, me) => {
        const s = document.querySelector('[data-testid=screen-skeleton]');
        if (!s) return;
        me.disconnect();
        window.__outline = [s.dataset.shape, s.getAttribute('role'), s.innerText.includes('Signal Monitor'), s.querySelectorAll('canvas').length, document.querySelectorAll('main h2').length, !!document.querySelector('[data-testid=monitor-waveform]')];
      }).observe(document.body, { childList: true, subtree: true });
      [...document.querySelectorAll('aside nav button')].find((b) => b.innerText.includes('Signal Monitor')).click();
    })()`);
    await p.until('window.__outline', 3000);
    assert.deepEqual(await p.eval('window.__outline'), ['chart', 'status', true, 0, 0, false]);
    await p.until(`document.querySelector('[data-testid=monitor-waveform]') && !document.querySelector('[data-testid=screen-skeleton]')`, 12000);
    // Somebody who saves data gets nothing in advance. Here that also keeps the screen from being there already.
  }, { before: `Object.defineProperty(navigator, 'connection', { value: { saveData: true } });` }],

  ['loading: the other screens are fetched while nothing else happens, so they open at once', async (p) => {
    await p.until(`performance.getEntriesByType('resource').some((r) => /AdvancedView/.test(r.name))`, 15000);
    await p.eval(`(() => { window.__seen = 0; new MutationObserver(() => { if (document.querySelector('[data-testid=screen-skeleton]')) window.__seen++; }).observe(document.body, { childList: true, subtree: true }); })()`);
    for (const view of VIEWS.slice(4)) await nav(p, view);
    assert.equal(await p.eval('window.__seen'), 0);
  }],

  ['help: every request has a symbol beside its words, own ones too, and the question repeats it', async (p) => {
    await nav(p, 'Help');
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-help-id]')].filter((b) => b.querySelectorAll('.nb-help-symbol svg').length !== 1 || !b.innerText.trim()).length`), 0);
    const drawings = await p.eval<number>(`new Set([...document.querySelectorAll('[data-help-id] .nb-help-symbol svg')].map((s) => s.innerHTML)).size`);
    assert.equal(drawings, 10, 'no two requests look alike');
    await p.click('Need Water', 'main');
    await p.until(`document.querySelector('dialog .nb-help-symbol')`);
    assert.deepEqual(await spoken(p), []);
    await p.click('Cancel', 'dialog');
  }],

  ['write: the button that saved or copied shows a tick for a moment', async (p) => {
    await nav(p, 'Write');
    await p.eval(`document.querySelector('#message').focus()`);
    await p.type('Hello');
    const ticks = `[...document.querySelectorAll('main .nb-btn')].filter((b) => b.querySelector('path.nb-draw')).map((b) => b.innerText.trim())`;
    // The page itself writes down every change. Asked from outside, a busy computer would look when the tick is gone.
    await p.eval(`(() => { window.__ticks = []; new MutationObserver(() => { const now = ${ticks}.join('+'); if (now !== (window.__ticks.at(-1) ?? '')) window.__ticks.push(now); }).observe(document.querySelector('main'), { childList: true, subtree: true }); })()`);
    await p.click('Save', 'main');
    await p.until(`window.__ticks[0] === 'Save'`, 1200);
    await p.until(`${ticks}.length === 0`, 4000);
  }],

  ['visualizer: missing samples are counted, and the spectrum starts again behind them (artificial device)', async (p) => {
    await usbLive(p);
    // "Here" is the window on show. In the longest one the gap is still there when a busy computer gets to it.
    await nav(p, 'Signal Visualizer');
    await p.click('10 s', 'main');
    await nav(p, 'FFT Visualizer');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`, 15000);
    await p.eval(`(async () => { __usb.drop = true; while (__usb.dropped < 60) await new Promise((r) => setTimeout(r, 5)); __usb.drop = false; })()`);
    const lost = await p.eval<number>('__usb.dropped');
    // Never across the gap: the newest segment is complete again only after a whole FFT length. Until then the older ones are used.
    await nav(p, 'Signal Visualizer');
    const missing = `Number(document.querySelector('[data-testid=signal-health]')?.innerText.match(/Samples missing\\s*([\\d,]+)/)[1])`;
    assert.ok(await p.eval(`[...document.querySelectorAll('main [aria-pressed=true], main [aria-checked=true]')].some((b) => b.innerText === '10 s')`), 'the window is kept');
    await p.until(`${missing} === ${lost}`);
    await says(p, `${lost} missing here`);
  }, { before: USB_STUB }],

  ['recordings: a file without times asks for its rate, keeps its holes, and goes out again as a table without an empty cell', async (p) => {
    const row = (i: number) => `${i % 256},${1000 + i},${3000 - i},7`;
    const file = path.join(work, 'from-chords.csv');
    // As Chords writes it: no times, no rate, and no row for a missing sample.
    writeFileSync(file, 'Counter,Channel1,Channel2,Channel3\n' + Array.from({ length: 700 }, (_, i) => i).filter((i) => i < 300 || i >= 305).map(row).join('\n'));
    await nav(p, 'Device');
    await still(p);
    await p.setFile('main input[aria-label="Choose a recording"]', file);
    const form = `document.querySelector('form[aria-label="Missing information of the file"]')`;
    await p.until(form);
    assert.equal(await p.eval(`${form}.querySelector('input').value`), '', 'no rate is suggested as if it were known');
    assert.equal(await p.eval(`[...${form}.querySelectorAll('button')].find((b) => b.innerText === 'Open with this').disabled`), true);
    await p.type('7');
    await p.until(`${form}.innerText.includes('A number from 60 to 5000')`);
    await p.eval(`${form}.querySelector('input').select()`);
    await p.type('500');
    await p.click('Open with this', 'main');
    await says(p, '500 samples per second you entered');
    await says(p, '5 samples are missing in one place');
    await says(p, 'does not say which unit');
    await p.click('Download from-chords.csv as a table for other programs', 'main');
    await p.until('__files.length === 1');
    const lines = (await p.eval<string>('__files[0]')).trim().split('\n').map((l) => l.split(','));
    assert.equal(lines.length, 701);
    assert.deepEqual([lines[300], lines[301], lines[305], lines[306]].map((l) => l.slice(0, 4).join()), ['299,0.598000,1299,2701', '300,0.600000,NaN,NaN', '304,0.608000,NaN,NaN', '305,0.610000,1305,2695']);
    assert.ok(lines.flat().every((c) => c !== ''));
    // The same question in the Processing Lab.
    await nav(p, 'Processing Lab');
    await p.until(`document.querySelector('main input[type=file]')`);
    await p.setFile('main input[type=file]', file);
    await p.until(form);
    await p.type('500');
    await p.click('Open with this', 'main');
    await says(p, '695 samples');
    await says(p, '500 Hz');
  }, { before: DOWNLOADS }],

  ['visualizer: the part on show goes out with every input, and a hole in it has no numbers (artificial device)', async (p) => {
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await p.click('10 s', 'main');
    await p.until(`document.querySelector('[data-testid=picture-facts]')?.innerText.includes('of 5,000 samples of each input')`);
    await p.eval(`(async () => { __usb.drop = true; while (__usb.dropped < 30) await new Promise((r) => setTimeout(r, 5)); __usb.drop = false; })()`);
    const lost = await p.eval<number>('__usb.dropped');
    await p.until(`document.querySelector('[data-testid=signal-health]').innerText.includes('${lost} missing here')`);
    await p.click('Pause picture', 'main');
    await p.click('Save this window', 'main');
    await p.until('__files.length === 1');
    const [head, ...rows] = (await p.eval<string>('__files[0]')).trim().split('\n').map((l) => l.split(','));
    assert.deepEqual(head, ['Counter', 'time_s', ...[1, 2, 3, 4, 5, 6].map((c) => `CH${c}_raw`), ...[1, 2, 3, 4, 5, 6].map((c) => `CH${c}_filtered`)]);
    const empty = rows.filter((r) => r[2] === 'NaN');
    assert.equal(empty.length, lost);
    assert.ok(empty.every((r) => r.slice(2).every((c) => c === 'NaN')));
    const steps = rows.slice(1).map((r, i) => Number(r[1]) - Number(rows[i][1]));
    assert.ok(steps.every((s) => Math.abs(s - 0.002) < 1e-9), 'one row for every 2 ms');
    // Every input carries its own numbers: the artificial board gives input c a level of 2040 + c.
    for (let c = 0; c < 6; c++) assert.ok(rows.filter((r) => r[2] !== 'NaN').every((r) => Number(r[2 + c]) >= 2040 + c && Number(r[2 + c]) <= 2048 + c), `input ${c + 1}`);
  }, { before: USB_STUB + DOWNLOADS }],

  ['visualizer: what the scale leaves out and what the converter cuts off is said beside the picture (artificial device)', async (p) => {
    await p.eval(`__usb.exact = (c, n) => c === 0 ? (n % 500 < 250 ? 4095 : 2048) : 2048 + (n % 9)`);
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await p.until(`__said('scope-raw', 'at the end of the converter')`);
    assert.equal(await p.eval(`__said('scope-raw', 'outside the scale')`), false, 'a scale that fits the signal leaves nothing out');
    await choose(p, 'Height of a lane', '500');
    await p.until(`__said('scope-raw', 'outside the scale ▲')`);
    // The Signal Monitor has its own range. A peak outside it must not look like a plateau.
    await nav(p, 'Signal Monitor');
    await p.until(`document.querySelector('canvas[data-testid=monitor-waveform]')`);
    await choose(p, 'Range', '300');
    await p.until(`__said('monitor-waveform', 'Outside the scale ▲')`);
  }, { before: USB_STUB + CANVAS_WORDS }],

  ['hardware centre: jumps of the counter, silences and faults are counted apart (artificial device)', async (p) => {
    await usbLive(p);
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'USB diagnostics');
    const count = (label: string) => `Number(new RegExp(${JSON.stringify(label)} + '\\\\s*([\\\\d,]+)').exec(document.querySelector('[data-testid=hw-traffic]')?.innerText)?.[1].replace(',', ''))`;
    await p.until(`${count('Valid packets')} > 100`);
    // Exactly 20, however busy the computer is: more than 255 at once could not be seen in the counter.
    await p.eval('__usb.skip = 2');
    await p.until(`__usb.dropped === 20 && ${count('Jumps of the counter')} === 1 && ${count('Samples lost')} === __usb.dropped`);
    const before = await p.eval<number>(count('Pauses, loss not known'));
    // A second of silence; everything made meanwhile comes late, and nothing is lost by it.
    await p.eval(`(async () => { __usb.hold = true; await new Promise((r) => setTimeout(r, 1000)); __usb.hold = false; })()`);
    await p.until(`${count('Pauses, loss not known')} > ${before}`);
    assert.ok(await p.eval(`${count('Samples lost')} === __usb.dropped`), 'a silence is no proof of a loss');
    await p.eval('__overflow()');
    await p.until(`${count('Faults of the stream')} >= 1`);
    await says(p, 'no proof');
  }, { before: USB_STUB }],

  ['fft: a known tone appears at its frequency, with its amplitude and its power (artificial device)', async (p) => {
    await p.eval(toneOnEyes(20, 300));
    await bluetoothLive(p);
    await nav(p, 'FFT Visualizer');
    await p.click('Raw', 'main');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`, 15000);
    await p.until(`Number(document.querySelector('[data-testid=spectrum-peak]').dataset.hz) > 0 && /4 of 4/.test(document.querySelector('[data-testid=fft-facts]').innerText)`, 15000);
    const r = await p.eval<{ facts: string; peak: string; hz: number; shares: number[]; powers: number[] }>(`(() => {
      const bands = [...document.querySelectorAll('[data-band]')];
      return { facts: document.querySelector('[data-testid=fft-facts]').innerText, peak: document.querySelector('[data-testid=spectrum-peak]').innerText, hz: Number(document.querySelector('[data-testid=spectrum-peak]').dataset.hz),
        shares: bands.map((b) => Number(b.querySelector('[data-share]').dataset.share)), powers: bands.map((b) => Number(b.querySelector('[data-power]').dataset.power)) };
    })()`);
    // The rate is the nominal one unless the busy page made the artificial board clearly slower.
    const rate = Number(/([\d.]+) Hz/.exec(r.facts)![1]);
    assert.match(r.facts, /FFT size\s*1024/);
    assert.ok(Math.abs(Number(/Frequency resolution\s*([\d.]+)/.exec(r.facts)![1]) - rate / 1024) < 0.001, r.facts);
    assert.ok(Math.abs(Number(/Highest frequency\s*([\d.]+)/.exec(r.facts)![1]) - rate / 2) < 0.1, r.facts);
    assert.ok(Math.abs(r.hz - (20 * rate) / 500) <= rate / 1024, `${r.hz} Hz`);
    // 20 Hz lies almost on line 41, so the amplitude is read with less than 1 % of loss.
    const amplitude = Number(/amplitude ([\d.]+)/.exec(r.peak)![1]);
    assert.ok(Math.abs(amplitude - 300) < 6, r.peak);
    assert.ok(Math.abs(r.powers[3] - 300 ** 2 / 2) < 900, `beta power ${r.powers[3]} instead of 45000`);
    assert.ok(r.shares[3] > 0.99, `shares ${r.shares}`);
    assert.ok(Math.abs(r.shares.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    // The other eye channel holds only noise.
    await p.click('CH2', 'main');
    await p.until(`document.querySelector('[data-testid=fft-status]').innerText.includes('CH2')`);
    await p.until(`Number(document.querySelector('[data-band=beta] [data-power]').dataset.power) < 20`);
    // The filter for eye movements takes the tone away, and says so.
    await p.click('CH1', 'main');
    await p.click('Filtered', 'main');
    // A low-pass of second order at 10 Hz leaves 1 / (1 + (f / 10)⁴) of the power. On a busy computer the artificial
    // board sends more slowly; the tone then lies lower and more of it remains, so the shown rate decides what is right.
    await p.until(`(() => {
      const rate = Number(/([\\d.]+) Hz/.exec(document.querySelector('[data-testid=fft-facts]').innerText)[1]);
      const expected = 45000 / (1 + ((20 * rate) / 500 / 10) ** 4);
      const power = Number(document.querySelector('[data-band=beta] [data-power]').dataset.power);
      return power > expected * 0.6 && power < expected * 1.36;
    })()`);
    await says(p, 'The filters of this input weaken the range from 13 to 30 Hz');
    // Pressing a range marks it, and pressing again ends that.
    await p.eval(`document.querySelector('[data-band=beta]').click()`);
    await p.until(`document.querySelector('[data-band=beta]').getAttribute('aria-pressed') === 'true'`);
    await p.eval(`document.querySelector('[data-band=beta]').click()`);
    await p.until(`document.querySelector('[data-band=beta]').getAttribute('aria-pressed') === 'false'`);
  }, { before: BLUETOOTH_STUB }],

  ['fft: nothing is shown before there are enough samples, nor without a source (artificial device)', async (p) => {
    await bluetoothLive(p);
    const status = () => p.eval<string | undefined>(`document.querySelector('[data-testid=fft-status]')?.dataset.status`);
    await nav(p, 'FFT Visualizer');
    // The longest FFT needs more than eight seconds.
    await choose(p, 'FFT size', '4096');
    // Read in one moment: on a busy computer the eight seconds are over before the next question.
    const early = await p.eval<{ status: string; hz: string; shares: string[]; facts: string }>(`(async () => {
      const at = (id) => document.querySelector('[data-testid=' + id + ']');
      while (at('fft-status')?.dataset.status !== 'collecting') await new Promise((r) => setTimeout(r, 20));
      return { status: at('fft-status').innerText, hz: at('spectrum-peak').dataset.hz, shares: [...document.querySelectorAll('[data-band] [data-share]')].map((e) => e.innerText), facts: at('fft-facts').innerText };
    })()`);
    assert.match(early.status, /\d+ of 4096/);
    assert.equal(early.hz, '');
    assert.deepEqual(early.shares, ['–', '–', '–', '–', '–']);
    assert.match(early.facts, /Signal used\s*–/);
    await choose(p, 'FFT size', '256');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`);
    await p.click('Pause picture', 'main');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'paused'`);
    const shares = () => p.eval<string>(`[...document.querySelectorAll('[data-band] [data-share]')].map((e) => e.dataset.share).join()`);
    await sleep(500);
    const before = await shares();
    await boardRest(p);
    assert.equal(await shares(), before, 'the result belongs to the stopped picture');
    await p.click('Back to live', 'main');
    await p.until(`[...document.querySelectorAll('[data-band] [data-share]')].map((e) => e.dataset.share).join() !== ${JSON.stringify(before)}`);
    // Lost and connected again: no value of the old connection is left.
    // A stopped picture outlives its source, but never pretends that the source is still there.
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelector('.nb-checks')?.innerText.includes('Arriving from hardware')`);
    await p.click('Pause picture', 'main');
    await p.eval('__unplug()');
    await sourceIs(p, 'DISCONNECTED');
    await says(p, 'The stopped picture belongs to an earlier source');
    await p.until(`/Not connected[\\s\\S]*Nothing arrives[\\s\\S]*3 of 3 inputs/.test(document.querySelector('.nb-checks').innerText)`);
    await p.click('Back to live', 'main');
    await says(p, 'No source');
    await nav(p, 'FFT Visualizer');
    await says(p, 'There is no source, so there is nothing to calculate');
    assert.equal(await p.eval(`document.querySelectorAll('[data-band]').length`), 0);
    assert.equal(await status(), undefined);
    await bluetoothLive(p);
    await nav(p, 'FFT Visualizer');
    await p.until(`document.querySelector('[data-testid=fft-status]')?.dataset.status === 'ready'`, 12000);
  }, { before: BLUETOOTH_STUB }],

  ['beta candle: follows the calculated share and claims nothing about the brain (artificial device)', async (p) => {
    await p.eval(toneOnEyes(20, 300));
    await bluetoothLive(p);
    await nav(p, 'FFT Visualizer');
    await p.click('Raw', 'main');
    await p.click('Beta Candle', 'main');
    const share = `Number(document.querySelector('[data-testid=beta-candle]').dataset.share)`;
    await p.until(`${share} > 0.98`, 15000);
    const height = () => p.eval<number>(`document.querySelector('.nb-candle-flame').getBoundingClientRect().height`);
    const high = await height();
    const text = await p.eval<string>(`document.querySelector('[data-testid=beta-candle]').innerText`);
    assert.match(text, /Experimental frequency indicator/);
    assert.match(text, /of the power lies between 13 and 30 Hz/);
    assert.match(text, /CH1/);
    assert.match(text, /measures eye movements, not brain activity\. The flame does not show attention, concentration or relaxation/);
    // Nowhere else on the screen may it sound like a statement about the mind.
    assert.doesNotMatch((await p.text()).replaceAll('The flame does not show attention, concentration or relaxation', ''), /focus|concentrat|attention|relax|stress|\bmental/i);
    await p.eval(toneOnEyes(2, 300));
    await p.until(`${share} < 0.02`, 15000);
    await sleep(300);
    assert.ok((await height()) < high * 0.3, `flame ${high} pixels, then ${await height()}`);
    await p.until(`document.querySelector('[data-testid=beta-candle] figure path')`);
  }, { before: BLUETOOTH_STUB }],

  ['visualizer: one panel fills the screen and gives it back', async (p) => {
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelector('[data-testid=scope-raw]')?.width > 300`);
    const height = () => p.eval<number>(`document.querySelector('[data-testid=scope-raw]').getBoundingClientRect().height`);
    const before = await height();
    await still(p);
    await p.click('Full screen: Raw waveform', 'main');
    await p.until(`document.fullscreenElement`);
    await p.until(`document.querySelector('[data-testid=scope-raw]').getBoundingClientRect().height > ${before + 80}`);
    assert.ok(await p.eval(`document.fullscreenElement.contains(document.querySelector('[data-testid=view-part]'))`), 'the controls are there too');
    await p.click('Leave full screen: Raw waveform', 'main');
    await p.until(`!document.fullscreenElement`);
    await p.until(`Math.abs(document.querySelector('[data-testid=scope-raw]').getBoundingClientRect().height - ${before}) < 2`);
  }],

  ['visualizer: with reduced motion it draws twice a second and nothing flickers', async (p) => {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.reload();
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await sleep(500);
    // Times taken inside the page: on a busy computer two seconds of this program can be longer.
    const gaps = await p.eval<number[]>(`new Promise((done) => {
      const at = [], f = CanvasRenderingContext2D.prototype.setTransform;
      CanvasRenderingContext2D.prototype.setTransform = function (...a) {
        if (this.canvas.dataset.testid === 'scope-raw' && at.push(performance.now()) === 5) done(at.slice(1).map((t, i) => t - at[i]));
        return f.apply(this, a);
      };
    })`);
    assert.ok(gaps.every((ms) => ms > 440), `redrawn after ${gaps.map(Math.round)} ms`);
    await nav(p, 'FFT Visualizer');
    await p.click('Beta Candle', 'main');
    await p.until(`document.querySelector('.nb-candle-flicker')`, 15000);
    assert.ok((await p.eval<number>(`parseFloat(getComputedStyle(document.querySelector('.nb-candle-flicker')).animationDuration)`)) < 0.01);
  }],

  ['visualizer: with a fixed height, every narrow lane still shows numbers above and below its middle (artificial device)', async (p) => {
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('Raw', 'main');
    await choose(p, 'Height of a lane', '2048');
    await p.until(`document.querySelectorAll('main .nb-lane, main [data-testid=scope-raw]').length`);
    const texts = await p.eval<string[]>(`new Promise((done) => {
      const f = CanvasRenderingContext2D.prototype.fillText, out = [];
      let id = null;
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y) {
        if (this.canvas.dataset.testid === 'scope-raw') { out.push(String(t)); id ??= setTimeout(() => { CanvasRenderingContext2D.prototype.fillText = f; done(out); }, 12); }
        return f.call(this, t, x, y);
      };
    })`);
    // One picture at least: six lanes, each with 1000, 2000 and 3000 counts.
    for (const n of ['1000', '2000', '3000']) assert.ok(texts.filter((t) => t === n).length >= 6, `${n} is missing: ${texts.join(' ')}`);
  }, { before: USB_STUB }],

  ['visualizer: the strip of the last minute and dragging move a stopped picture (artificial device)', async (p) => {
    await usbLive(p);
    await nav(p, 'Signal Visualizer');
    await p.click('1 s', 'main');
    await p.until(`/last 1 s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    const strip = `document.querySelector('[data-testid=history-strip]')`;
    await p.until(`Number(${strip}.getAttribute('aria-valuemax')) > 4`, 15000);
    const edges = async () => [...(await p.eval<string>(`document.querySelector('[data-testid=view-part]').innerText`)).matchAll(/([\d.]+) s/g)].slice(0, 2).map((m) => Number(m[1]));
    await p.eval(`${strip}.focus()`);
    await p.press('Home');
    await p.until(`/^Stopped: 0\\.0 s to 1\\.0 s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    await p.press('ArrowRight');
    await p.until(`/^Stopped: 1\\.0 s to 2\\.0 s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    // Dragging the picture by half its width to the left shows half a window later.
    await p.eval(`(() => {
      const e = document.querySelector('[role=slider][aria-label^="Read values: raw"]');
      e.setPointerCapture = () => {};
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      const go = (t, x) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: r.left + x, clientY: r.top + 60 }));
      const wide = r.width - 80;
      go('pointerdown', 80 + wide * 0.75); go('pointermove', 80 + wide * 0.5); go('pointermove', 80 + wide * 0.25); go('pointerup', 80 + wide * 0.25);
    })()`);
    await p.until(`/^Stopped: 1\\.5 s to 2\\.5 s/.test(document.querySelector('[data-testid=view-part]').innerText)`);
    // A press on the strip puts that moment into the middle.
    await p.eval(`(() => {
      const e = ${strip};
      e.setPointerCapture = () => {};
      const r = e.getBoundingClientRect();
      const go = (t, x) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: r.left + r.width * x, clientY: r.top + 9 }));
      go('pointerdown', 1 - 2.5 / 60); go('pointerup', 1 - 2.5 / 60);
    })()`);
    const { newest } = await p.eval<{ newest: number }>(`({ newest: Number(${strip}.getAttribute('aria-valuemax')) + 1 })`);
    await p.until(`!document.querySelector('[data-testid=view-part]').innerText.includes('to 2.5 s')`);
    const [, to] = await edges();
    assert.ok(Math.abs(to - (newest - 2)) < 0.16, `${to}, newest ${newest}`);
    assert.equal(await p.eval(`document.querySelector('[data-testid=source-badge]').dataset.source`), 'LIVE', 'the source goes on');
    await p.click('Back to live', 'main');
    await p.until(`/^Live/.test(document.querySelector('[data-testid=view-part]').innerText)`);
  }, { before: USB_STUB }],

  ['visualizer: two markers measure time and values between samples (artificial device)', async (p) => {
    // A slow triangle, known for every sample. The board's own noise is at most 4 counts.
    await p.eval(`window.__eye = { get h() { const n = (__samples - 1) % 400; return n < 200 ? n * 4 - 400 : 1200 - n * 4; }, v: 0 }`);
    await bluetoothLive(p);
    await nav(p, 'Signal Visualizer');
    await boardRest(p);
    await boardRest(p);
    await p.click('Measure', 'main');
    await p.until(`document.querySelector('[data-testid=measure]')`);
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=view-part]').innerText`), /^Stopped/);
    await p.click('Raw', '[data-testid=measure]');
    const wanted = (ms: number) => { const n = Math.round(ms / 2) % 400; return 2048 + (n < 200 ? n * 4 - 400 : 1200 - n * 4); };
    const seconds = (t: string) => { const [m, s] = t.includes(':') ? t.split(':') : ['0', t]; return Number(m) * 60 + parseFloat(s); };
    const read = () => p.eval<{ facts: string[]; row: string[] }>(`({ facts: [...document.querySelectorAll('[data-testid=measure] dd')].map((e) => e.innerText), row: [...document.querySelector('[data-testid=measure] tbody tr').children].map((e) => e.innerText) })`);
    for (const [a, b] of [[0.2, 0.3], [0.7, 0.45]]) {
      const before = JSON.stringify((await read()).facts);
      await p.eval(`for (const [m, part] of [['A', ${a}], ['B', ${b}]]) {
        const e = document.querySelector('[data-testid=measure] [aria-label="Marker ' + m + '"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, String(Number(e.min) + (Number(e.max) - Number(e.min)) * part));
        e.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      await p.until(`JSON.stringify([...document.querySelectorAll('[data-testid=measure] dd')].map((e) => e.innerText)) !== ${JSON.stringify(before)}`);
      const { facts, row } = await read();
      const [at, bt] = [seconds(facts[0]) * 1000, seconds(facts[1]) * 1000];
      const apart = facts[2].endsWith('ms') ? parseFloat(facts[2]) : parseFloat(facts[2]) * 1000;
      assert.ok(Math.abs(Math.abs(bt - at) - apart) < 1.01, facts.join());
      assert.ok(Math.abs(parseFloat(facts[3]) - 1000 / apart) < 0.006, facts.join());
      assert.ok(Math.abs(Number(row[1]) - wanted(at)) <= 4.1, `${row.join()} at ${at}: ${wanted(at)}`);
      assert.ok(Math.abs(Number(row[2]) - wanted(bt)) <= 4.1, `${row.join()} at ${bt}: ${wanted(bt)}`);
      const difference = Number(row[3].replace('−', '-').replace('+', ''));
      assert.ok(Math.abs(difference - (Number(row[2]) - Number(row[1]))) < 0.02, row.join());
    }
    await p.click('Back to live', 'main');
    await p.until(`!document.querySelector('[data-testid=measure]')`);
  }, { before: BLUETOOTH_STUB }],

  ['fft: window, noise threshold and range decide what is named, and the formulas follow (artificial device)', async (p) => {
    // 20.02 Hz lies on line 41 of 1024. 35.4 Hz lies half-way between two lines.
    await p.eval(`window.__eye = { get h() { const t = __samples / 500; return Math.round(300 * Math.sin(2 * Math.PI * 41 * 500 / 1024 * t) + 60 * Math.sin(2 * Math.PI * 72.5 * 500 / 1024 * t)); }, v: 0 }`);
    await bluetoothLive(p);
    await nav(p, 'FFT Visualizer');
    await p.click('Raw', 'main');
    const peaks = () => p.eval<string[][]>(`[...document.querySelectorAll('[data-testid=fft-peaks] tbody tr')].map((r) => [...r.children].map((c) => c.innerText))`);
    const formulas = () => p.eval<string>(`document.querySelector('[data-testid=fft-formulas]').innerText`);
    const full = `/4 of 4/.test(document.querySelector('[data-testid=fft-facts]').innerText)`;
    await p.until(`document.querySelectorAll('[data-testid=fft-peaks] tbody tr').length === 2 && ${full}`, 20000);
    const rate = Number(/([\d.]+) Hz/.exec(await p.eval<string>(`document.querySelector('[data-testid=fft-facts]').innerText`))![1]);
    const near = (text: string, value: number, by: number) => assert.ok(Math.abs(parseFloat(text) - value) <= by, `${text}, not ${value}`);
    const hann = await peaks();
    near(hann[0][1], (41 * rate) / 1024, 0.02);
    near(hann[0][2], 300, 4);
    near(hann[1][1], (72.5 * rate) / 1024, 0.27);
    // Half-way between two lines a Hann window reads 15 % too low. A flat top does not.
    near(hann[1][2], 60 * 0.849, 2);
    assert.match(await formulas(), /0\.5 − 0\.5·cos\(2πn\/N\)/);
    await choose(p, 'Window', 'flattop');
    await p.until(`/Window\\s*Flat top/.test(document.querySelector('[data-testid=fft-facts]').innerText) && document.querySelectorAll('[data-testid=fft-peaks] tbody tr').length === 2`);
    await p.until(`Math.abs(parseFloat(document.querySelectorAll('[data-testid=fft-peaks] tbody tr')[1].children[2].innerText) - 60) < 2`);
    near((await peaks())[0][2], 300, 4);
    assert.match(await formulas(), /0\.21557895/);
    assert.match(await formulas(), new RegExp(`${rate} / 1024 = ${(rate / 1024).toFixed(4)} Hz`));
    // Above 30 Hz the smaller one is the strongest, and the page says that something stronger lies below.
    await choose(p, 'Window', 'hann');
    await choose(p, 'Frequencies from', '20');
    await choose(p, 'Frequencies from', '40');
    await p.until(`document.querySelector('[data-testid=spectrum-peak]').innerText.includes('No single frequency')`);
    await says(p, 'The strongest part of the signal is slower than 40.0 Hz');
    await choose(p, 'Frequencies from', '0');
    await p.until(`document.querySelectorAll('[data-testid=fft-peaks] tbody tr').length === 2`);
    const above = (await peaks()).map((r) => parseFloat(r[3]));
    assert.ok(above[0] > above[1] && above[1] > 10, above.join());
    // The dominant frequency is read from the same result.
    const readings = await p.eval<string>(`document.querySelector('[data-testid=fft-readings]').innerText`);
    assert.match(readings, new RegExp(`Dominant frequency\\s*${((41 * rate) / 1024).toFixed(2)} Hz`));
    assert.doesNotMatch((await p.text()).replace('say nothing about the brain, concentration, relaxation or mood', ''), /concentrat|relax|attention|mood|\bmental/i);
  }, { before: BLUETOOTH_STUB }],

  ['fft: frequencies over time show a change when it happened, and a hole where samples are missing (artificial device)', async (p) => {
    // Ten seconds of 12 Hz, then 36 Hz.
    await p.eval(`__usb.exact = (c, n) => 2048 + Math.round(400 * Math.sin(2 * Math.PI * (n < 3000 ? 12 : 36) * n / 500))`);
    await usbLive(p);
    await nav(p, 'FFT Visualizer');
    await p.click('Raw', 'main');
    await choose(p, 'FFT size', '256');
    const area = `document.querySelector('[role=slider][aria-label^="Read the frequencies over time"]')`;
    await p.until(area);
    await p.until(`Number(/36\\.\\d+|35\\.\\d+/.test(document.querySelector('[data-testid=spectrum-peak]').innerText))`, 20000);
    // Between these two moments of the board nothing arrives, in seconds.
    const [gone, back] = await p.eval<number[]>(`(async () => { const from = __usb.made; __usb.drop = true; while (__usb.dropped < 60) await new Promise((r) => setTimeout(r, 5)); __usb.drop = false; return [from / 500, __usb.made / 500]; })()`);
    await sleep(2500);
    await p.click('Pause picture', 'main');
    await sleep(700);
    /** Value at a moment, in seconds before the end, and a frequency. */
    const at = (ago: number, hz: number) => p.eval<{ text: string }>(`(async () => {
      const e = ${area};
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      const left = 62, right = r.width - 14, top = 30, bottom = r.height - 26;
      e.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: r.left + right - (${ago} / 60) * (right - left), clientY: r.top + bottom - (${hz} / 60) * (bottom - top) }));
      for (let i = 0; i < 6; i++) await new Promise((f) => requestAnimationFrame(f));
      await new Promise((f) => setTimeout(f, 60));
      return { text: e.getAttribute('aria-valuetext') };
    })()`);
    const db = async (ago: number, hz: number) => {
      const { text } = await at(ago, hz);
      const m = /: (?:(−?)([\d.]+) decibels|no result)$/.exec(text) ?? assert.fail(text);
      return m[2] === undefined ? null : Number(m[2]) * (m[1] ? -1 : 1);
    };
    const length = await p.eval<number>(`(() => { const m = /to (?:(\\d+):)?([\\d.]+)/.exec(document.querySelector('[data-testid=view-part]').innerText); return Number(m[1] ?? 0) * 60 + Number(m[2]); })()`);
    const early = length - 4;
    assert.ok((await db(early, 12))! > (await db(early, 36))! + 40, 'first the slow tone');
    assert.ok((await db(0.6, 36))! > (await db(0.6, 12))! + 40, 'then the fast one');
    // A column belongs to the 256 samples before it. One whose samples include the hole has no result; its neighbours have.
    const segment = 256 / 500;
    assert.equal(await db(length - (gone + back + segment) / 2, 36), null, 'no column across missing samples');
    assert.notEqual(await db(length - (gone - 0.4), 36), null, 'a column before the hole');
    assert.notEqual(await db(length - (back + segment + 0.4), 36), null, 'a column after the hole');
  }, { before: USB_STUB }],

  ['hardware centre: without a look at the sockets it claims nothing, and the simulator is no hardware', async (p) => {
    await nav(p, 'Device');
    await still(p);
    await p.click('Hardware Centre', 'main');
    await titleIs(p, 'Hardware Centre');
    await hwState(p, 'unknown');
    assert.equal(await p.eval(`document.querySelector('[data-testid=board]').dataset.solid`), 'false');
    const facts = () => p.eval<string>(`document.querySelector('[data-testid=hw-facts]').innerText`);
    assert.match(await facts(), /Identification\s*Not identified/);
    assert.doesNotMatch(await facts(), /303A|NPG-LITE|499|COM5/, 'nothing from earlier days is told as a fact of now');
    assert.doesNotMatch(await facts(), /from the board|\nmeasured/);
    await says(p, 'The source of the app is now the simulator');
    await hwTab(p, 'Connection check');
    assert.deepEqual((await hwSteps(p)).slice(0, 4), ['blocked', 'blocked', 'blocked', 'blocked']);
    assert.ok(!(await hwSteps(p)).includes('passed'));
    await says(p, 'A web page cannot see this by itself.');
    await p.eval(`document.querySelector('.nb-way > [data-step=socket] button').click()`);
    await says(p, 'npm.cmd run usb');
    await hwTab(p, 'USB diagnostics');
    await says(p, 'The sockets cannot be seen from here');
    await says(p, 'The look at the USB sockets is switched off for this server.');
    await hwTab(p, 'Signal quality');
    await says(p, 'No hardware is being checked.');
    await p.until(`/warning|clear/.test(document.querySelector('[data-testid=hw-verdict]').dataset.verdict)`);
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-verdict]').innerText`), /Simulated/);
    assert.equal(await p.eval(`document.querySelector('[data-testid=hw-chain] li:last-child').dataset.state`), 'blocked', 'simulated values pass no check of the hardware');
    await sleep(1500);
    await hwTab(p, 'USB diagnostics');
    assert.doesNotMatch(await p.eval<string>(`document.querySelector('[data-testid=hw-log]').innerText`), /Signal/, 'the simulator writes nothing into the log');
  }],

  ['hardware centre: what Windows sees is told at once, and a detected chip is not yet a board (artificial Windows)', async (p) => {
    await nav(p, 'Hardware Centre');
    await hwState(p, 'not-detected');
    await hwTab(p, 'Connection check');
    assert.deepEqual(await hwSteps(p), ['failed', ...Array(7).fill('blocked')]);
    await says(p, '2 of 2 sockets on the outside report “nothing connected”, from Windows.');
    await p.eval('__windows.naming()');
    await hwStep(p, 'number', 'running');
    await p.eval('__windows.plug()');
    await hwState(p, 'detected');
    assert.deepEqual(await hwSteps(p), ['passed', 'passed', 'passed', 'passed', 'pending', 'blocked', 'blocked', 'blocked']);
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-state]').innerText`), /Only its answer can show whether it is an NPG Lite/);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=hw-chain] li')].map((e) => e.dataset.state)`), ['passed', 'pending', 'blocked', 'blocked', 'blocked']);
    assert.deepEqual(await p.eval(`(({ solid, flowing }) => [solid, flowing])(document.querySelector('[data-testid=board]').dataset)`), ['true', 'false']);
    assert.equal(await p.eval(`document.querySelector('.nb-board-labels [data-part=chip] b').innerText`), 'not asked yet');
    await hwTab(p, 'Overview');
    const facts = await p.eval<string>(`document.querySelector('[data-testid=hw-facts]').innerText`);
    assert.match(facts, /Identification\s*Not identified/);
    assert.match(facts, /303A:1001/);
    await hwTab(p, 'USB diagnostics');
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-sockets]').innerText`), /Socket 2[\s\S]*303A:1001[\s\S]*COM7/);
    const log = () => p.eval<string>(`document.querySelector('[data-testid=hw-log]').innerText`);
    assert.match(await log(), /Socket 2: connected, 303A:1001, the number of the board’s chip/);
    assert.match(await log(), /COM7/);
    await p.eval('__windows.fault()');
    await hwTab(p, 'Connection check');
    await p.eval('__windows.unplug()');
    await hwState(p, 'not-detected');
    // A device that starts but cannot say what it is points to the cable.
    await p.eval('__windows.fault()');
    await hwStep(p, 'number', 'failed');
    await says(p, 'Use another USB cable that carries data');
    // The local server ends: what it said is no longer true, and is taken back.
    await p.eval('__windows.end()');
    await hwState(p, 'unknown');
    await p.click('Check USB again', 'main');
    await hwState(p, 'not-detected');
    assert.equal(await p.eval('__windows.asked'), 2);
    await hwTab(p, 'USB diagnostics');
    assert.match(await log(), /The local server no longer answers/);
  }, { before: WINDOWS_STUB }],

  ['hardware centre: the check leads step by step to a steady stream (artificial device)', async (p) => {
    // A slow, different movement on every input, with the last digits a converter always has.
    await p.eval(`__usb.exact = (c, n) => 2048 + Math.round((180 + 20 * c) * Math.sin(2 * Math.PI * (0.7 + 0.45 * c) * n / 500)) + ((n * 7 + c * 3) % 3)`);
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'Connection check');
    assert.equal(await p.eval(`(${button('Choose port and connect')}).disabled`), true, 'first the question about electrodes');
    await hwConnect(p);
    await hwStep(p, 'packets', 'passed');
    assert.deepEqual((await hwSteps(p)).slice(0, 7), Array(7).fill('passed'));
    assert.notEqual((await hwSteps(p))[7], 'passed', 'ten seconds are not over yet');
    await hwState(p, 'receiving');
    await hwStep(p, 'steady', 'passed', 25000);
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-passed]').innerText`), /8 of 8 passed/);
    assert.equal(await p.eval(`document.querySelector('.nb-board-labels [data-part=chip] b').innerText`), 'NPG-LITE-6CH');
    assert.deepEqual(await p.eval('__usb.commands'), ['STOP', 'WHORU', 'START'], 'nothing else is ever sent');
    await hwTab(p, 'Overview');
    const facts = await p.eval<string>(`document.querySelector('[data-testid=hw-facts]').innerText`);
    assert.match(facts, /Firmware\s*NPG-LITE-6CH\s*from the board\s*it does not report its version/);
    assert.match(facts, /Inputs\s*6\s*from the board/);
    assert.match(facts, /Sample rate, expected\s*500 Hz\s*by definition/);
    assert.match(facts, /Sample rate, measured\s*[\d.]+ ± [\d.]+ Hz/);
    assert.match(facts, /no microvolts/);
    await p.until(`document.querySelector('[data-testid=board]').dataset.flowing === 'true'`);
    await hwTab(p, 'Signal quality');
    // The clock of the artificial board follows a busy page, so its rate may be named. Its signal has no fault.
    await p.until(`[...document.querySelectorAll('[data-testid=hw-matrix] [data-grade]')].length > 30`);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=hw-matrix] [data-grade=warn], [data-testid=hw-matrix] [data-grade=bad]')].map((e) => e.innerText)`), []);
    assert.equal(await p.eval(`document.querySelector('[data-check=continuity]').dataset.grade`), 'ok');
    await says(p, 'No finding is not the same as a good signal');
    assert.doesNotMatch(await p.eval<string>(`document.body.innerText`), /Good signal/, 'open inputs on a bench are never called good');
    await hwTab(p, 'USB diagnostics');
    const traffic = await p.eval<string>(`document.querySelector('[data-testid=hw-traffic]').innerText`);
    assert.match(traffic, /Unreadable bytes\s*0/);
    assert.match(traffic, /Samples lost\s*0/);
    assert.ok(Number(/Valid packets\s*([\d,]+)/.exec(traffic)![1].replace(',', '')) > 5000, traffic);
    // Disconnected on request: no fault, and nothing of the signal is left standing as if it were now.
    await hwTab(p, 'Connection check');
    await still(p);
    await p.click('Disconnect', 'main');
    await hwState(p, 'unknown');
    assert.ok(!(await hwSteps(p)).includes('failed'));
    await hwTab(p, 'USB diagnostics');
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-attempts]').innerText`), /Attempt 1[\s\S]*Ended on request/);
  }, { before: USB_STUB }],

  ['hardware centre: every kind of failure stops at its own step, in plain words (artificial device)', async (p) => {
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'Connection check');
    const failsAt = async (step: string, words: RegExp) => {
      await hwStep(p, step, 'failed', 20000);
      const all = await hwSteps(p);
      const at = all.indexOf('failed');
      assert.ok(all.slice(at + 1).every((s) => s === 'blocked'), `${step}: ${all.join()}`);
      await p.until(`document.querySelector('[data-testid=hw-step]').dataset.step === '${step}'`);
      assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-step]').innerText`), words, step);
      assert.equal(await p.eval(`document.querySelector('[data-testid=board]').dataset.flowing`), 'false');
    };
    await p.eval(`void (__usb.wrong = 'taken')`);
    await hwConnect(p);
    await failsAt('access', /Close Chords, Arduino and other tabs/);
    await hwState(p, 'error');
    await p.eval(`void Object.assign(__usb, { wrong: null, reply: null })`);
    await hwConnect(p);
    await failsAt('protocol', /Press RESET on the board once[\s\S]*Do not flash the board/);
    await hwState(p, 'error');
    await p.eval(`void Object.assign(__usb, { wrong: 'silent', reply: 'NPG-LITE-6CH' })`);
    await hwConnect(p);
    await failsAt('packets', /Nothing arrives after START/);
    await hwState(p, 'connected');
    await still(p);
    await p.click('Disconnect', 'main');
    await hwState(p, 'unknown');
    await p.eval(`void (__usb.wrong = 'values')`);
    await hwConnect(p);
    await failsAt('packets', /Data arrives, but it cannot be read/);
    await hwState(p, 'error');
    await still(p);
    await p.click('Disconnect', 'main');
    await hwTab(p, 'USB diagnostics');
    assert.equal(await p.eval(`document.querySelectorAll('[data-testid=hw-attempts] > li').length`), 4);
    // Only the first two are failures of the attempt itself. No port was opened in the first one.
    const reached = await p.eval<number[]>(`[...document.querySelectorAll('[data-testid=hw-attempts] > li')].map((e) => e.querySelectorAll('[data-done=true]').length).reverse()`);
    assert.deepEqual(reached.slice(0, 3), [0, 1, 3]);
  }, { before: USB_STUB }],

  ['hardware centre: an interruption is counted, told and healed (artificial device)', async (p) => {
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'Connection check');
    await hwConnect(p);
    await hwStep(p, 'packets', 'passed');
    await p.eval('__pull()');
    await hwStep(p, 'packets', 'failed');
    await hwState(p, 'error');
    await says(p, 'The connection broke off.');
    await hwTab(p, 'USB diagnostics');
    const traffic = () => p.eval<string>(`document.querySelector('[data-testid=hw-traffic]').innerText`);
    assert.match(await traffic(), /Attempts\s*1[\s\S]*Interruptions\s*1/);
    assert.match(await traffic(), /Valid packets\s*–/, 'no number of the lost connection stands there as if it were now');
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-log]').innerText`), /ERROR/);
    await hwTab(p, 'Connection check');
    await hwConnect(p);
    await hwStep(p, 'packets', 'passed');
    await hwTab(p, 'USB diagnostics');
    assert.match(await traffic(), /Attempts\s*2/);
    await hwTab(p, 'Signal quality');
    await p.until(`document.querySelector('[data-check=interruption]')?.dataset.grade === 'warn'`);
    await says(p, 'The samples on show come from the present one.');
  }, { before: USB_STUB }],

  ['hardware centre: the log can be filtered, searched, copied, saved and cleared (artificial device)', async (p) => {
    await p.eval(`Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => void (window.__copied = t) } })`);
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'Connection check');
    await hwConnect(p);
    await hwStep(p, 'packets', 'passed');
    await hwTab(p, 'USB diagnostics');
    const lines = () => p.eval<Array<{ severity: string; part: string; text: string; time: string }>>(`[...document.querySelectorAll('[data-testid=hw-log] p[data-severity]')].map((e) => ({ severity: e.dataset.severity, part: e.querySelector('i').innerText, text: e.querySelector('span').innerText, time: e.querySelector('time').innerText }))`);
    const usual = await lines();
    assert.ok(usual.length > 2 && usual.every((l) => l.severity !== 'DEBUG' && /^\d\d:\d\d:\d\d\.\d{3}$/.test(l.time)), JSON.stringify(usual));
    const toggle = (s: string) => p.eval(`document.querySelector('.nb-severity[data-severity=${s}] input').click()`);
    await toggle('DEBUG');
    await p.until(`document.querySelector('[data-testid=hw-log] [data-severity=DEBUG]')`);
    // What was really sent and answered.
    const debug = (await lines()).filter((l) => l.severity === 'DEBUG').map((l) => l.text).join('\n');
    for (const word of ['STOP', 'WHORU', 'START', 'NPG-LITE-6CH']) assert.ok(debug.includes(word), `${word} is missing: ${debug}`);
    await toggle('INFO');
    await p.until(`!document.querySelector('[data-testid=hw-log] [data-severity=INFO]')`);
    await toggle('INFO');
    await choose(p, 'Component', 'Protocol');
    await p.until(`[...document.querySelectorAll('[data-testid=hw-log] p[data-severity] i')].every((e) => e.innerText === 'Protocol')`);
    await choose(p, 'Component', 'all');
    await p.eval(`document.querySelector('main input[type=search]').focus()`);
    await p.type('whoru');
    await p.until(`[...document.querySelectorAll('[data-testid=hw-log] p[data-severity] span')].every((e) => /whoru/i.test(e.innerText))`);
    const found = await lines();
    assert.ok(found.length > 0);
    assert.match(await p.eval<string>(`document.querySelector('[data-testid=hw-log-count]').innerText`), new RegExp(`^${found.length} of \\d+ entries$`));
    await p.click('Copy log', 'main');
    await p.until('window.__copied');
    assert.equal((await p.eval<string>('__copied')).split('\n').length, found.length);
    await p.click('Save log', 'main');
    await p.until('__files.length === 1');
    const file = await p.eval<string>('__files[0]');
    assert.match(file, /^NeuroBridge hardware log\nSaved /);
    assert.match(file, /containing “whoru”/);
    assert.match(file, /\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} {2}DEBUG/);
    await p.click('Clear', 'main');
    await p.until(`/^0 of [0-3] entries$/.test(document.querySelector('[data-testid=hw-log-count]').innerText)`);
  }, { before: USB_STUB + DOWNLOADS }],

  ['hardware centre: faults of the signal are found on the right input, explained, and gone when they are over (artificial device)', async (p) => {
    const good = `(c, n) => 2048 + Math.round((180 + 20 * c) * Math.sin(2 * Math.PI * (0.7 + 0.45 * c) * n / 500)) + ((n * 7 + c * 3) % 3)`;
    await p.eval(`{ const good = ${good}; __usb.exact = (c, n) => c === 1 ? Math.min(4095, 3600 + Math.round(900 * Math.sin(n / 60))) : c === 2 ? 1500 : c === 4 ? good(3, n) + 5 : good(c, n); }`);
    await nav(p, 'Hardware Centre');
    await hwTab(p, 'Connection check');
    await hwConnect(p);
    await hwStep(p, 'packets', 'passed');
    await hwState(p, 'quality');
    await hwTab(p, 'Signal quality');
    await p.until(`document.querySelector('[data-testid=hw-verdict]').dataset.verdict === 'fault'`);
    const grade = (input: number, check: string) => p.eval<string>(`document.querySelectorAll('[data-testid=hw-matrix] tbody tr')[${input}].querySelector('[data-label="${check}"]').dataset.grade`);
    assert.equal(await grade(1, 'Clipping'), 'bad');
    assert.equal(await grade(2, 'Flatline'), 'bad');
    assert.equal(await grade(0, 'Clipping'), 'ok');
    assert.equal(await grade(0, 'Flatline'), 'ok');
    const findings = await p.eval<string>(`document.querySelector('[data-testid=hw-findings]').innerText`);
    assert.match(findings, /Clipping\s*CH2/);
    assert.match(findings, /Flatline\s*CH3[\s\S]*not connected/);
    assert.match(findings, /Channel variation[\s\S]*CH4 and CH5/);
    assert.equal(await p.eval(`document.querySelector('[data-testid=hw-chain] li:last-child').dataset.state`), 'failed');
    assert.doesNotMatch(await p.eval<string>(`document.body.innerText`), /Good signal/);
    // The same warnings stand in the Signal Visualizer, beside the names of the inputs.
    await nav(p, 'Signal Visualizer');
    await p.until(`document.querySelectorAll('[data-testid=signal-health] .nb-alarm').length === 2`);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=signal-health] tbody tr')].map((r) => r.querySelector('.nb-alarm')?.innerText ?? '')`), ['', 'Clipped', 'Flat', '', '', '']);
    await p.eval(`void (__usb.exact = ${good})`);
    await nav(p, 'Hardware Centre');
    await p.until(`![...document.querySelectorAll('[data-testid=hw-matrix] [data-grade=bad]')].length`, 15000);
    await hwTab(p, 'USB diagnostics');
    const log = await p.eval<string>(`document.querySelector('[data-testid=hw-log]').innerText`);
    assert.match(log, /Signal\s+CH3: Flatline/);
  }, { before: USB_STUB }],

  ['hardware centre: the picture of the board moves only when wanted, and gives its memory back', async (p) => {
    await nav(p, 'Hardware Centre');
    await p.until(`document.querySelector('[data-testid=board]')?.dataset['3d'] === 'true'`, 15000);
    assert.ok((await drawn(p, 600)) > 5);
    for (let i = 0; i < 3; i++) {
      await nav(p, 'Settings');
      await titleIs(p, 'Settings');
      await nav(p, 'Hardware Centre');
      await p.until(`document.querySelector('[data-testid=board]')?.dataset['3d'] === 'true'`, 15000);
    }
    await nav(p, 'Settings');
    await titleIs(p, 'Settings');
    await p.until(`window.__stages.filter((gl) => !gl.isContextLost()).length === 0`);
    // With less movement a still drawing says the same, and the 3D code is not even loaded.
    await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ effects: 'full', motion: 'reduced' }))`);
    p.requests.length = 0;
    await p.reload();
    await nav(p, 'Hardware Centre');
    await p.until(`document.querySelector('[data-testid=board] .nb-board-still')`);
    await sleep(600);
    assert.equal(await p.eval(`document.querySelector('[data-testid=board]').dataset['3d']`), 'false');
    assert.ok(!p.requests.some((u) => /three|BoardScene/.test(u)));
    assert.equal(await p.eval(`document.querySelectorAll('[data-testid=board] canvas').length`), 0);
  }, { before: STAGE_WATCH + settingsBefore({ effects: 'full' }) }],

  ['processing lab: the picture of the steps follows the real order and the real settings', async (p) => {
    await nav(p, 'Processing Lab');
    await p.until(`document.querySelectorAll('[data-stage]').length === 7`);
    const stages = () => p.eval<Array<[string, boolean, string]>>(`[...document.querySelectorAll('[data-stage]')].map((e) => [e.dataset.stage, e.dataset.off === undefined, [...e.querySelectorAll('path')].map((x) => x.getAttribute('d')).join()])`);
    const before = await stages();
    assert.deepEqual(before.map((s) => s[0]), ['Input', 'Baseline', 'High-pass', 'Notch', 'Low-pass', 'Slope', 'Events']);
    await p.click('Raw', '#lab-parameters');
    await p.until(`document.querySelectorAll('[data-stage][data-off]').length === 4`);
    const raw = await stages();
    assert.equal(raw[0][2], raw[4][2], 'without filters the output is the input');
    assert.notEqual(before[0][2], before[4][2], 'with filters it is not');
  }],

  ['settings: the choice of 3D and light effects is kept, and reset with the display settings', async (p) => {
    await nav(p, 'Settings');
    await p.until(`document.querySelector('[role=group][aria-label="3D and light effects"]')`);
    await p.eval(`[...document.querySelectorAll('[role=group][aria-label="3D and light effects"] button')].find((b) => b.innerText === 'Off').click()`);
    await p.until(`document.documentElement.dataset.effects === 'off'`);
    await p.until(`JSON.parse(localStorage.getItem('neurobridge.settings.v1')).effects === 'off'`);
    await p.reload();
    assert.equal(await p.eval(`document.documentElement.dataset.effects`), 'off');
    await advanced(p, 'Accessibility & Display');
    assert.equal(await p.eval(`document.querySelector('[role=group][aria-label="3D and light effects"] [aria-pressed=true]').innerText`), 'Off');
  }],

  ['write: a chosen key flies to the message only as a picture', async (p) => {
    await nav(p, 'Write');
    await still(p);
    const r = await p.eval<{ text: string; chip: [string, boolean] | null }>(`(async () => {
      [...document.querySelectorAll('.nb-key')].find((k) => k.textContent === 'H').click();
      await new Promise((r) => setTimeout(r, 40));
      const c = document.querySelector('.nb-chip-fly');
      return { text: document.querySelector('#message').value, chip: c && [c.getAttribute('aria-hidden'), getComputedStyle(c).pointerEvents === 'none'] };
    })()`);
    assert.deepEqual(r, { text: 'H', chip: ['true', true] }, 'the letter is there before its picture');
    await sleep(600);
    assert.equal(await p.eval(`document.querySelectorAll('.nb-chip-fly').length`), 0);
  }],

  ['control centre: signal, decision and reason agree, and the decision is that of the recognition', async (p) => {
    await nav(p, 'EOG Control Centre');
    await p.until(`document.querySelector('[data-testid=movement-timeline]')`);
    await says(p, 'No person and no electrode is involved');
    assert.deepEqual(await p.eval(`[...new Set([...document.querySelectorAll('main .nb-scope')].map((e) => e.dataset.source))]`), ['SIMULATED']);
    await eyes(p, 'Look left');
    await p.until(`document.querySelector('[data-testid=recognition-state]').innerText === 'Watching a movement'`);
    await p.until(`document.querySelector('[data-testid=recognition-panel]').innerText.includes('Look left')`);
    const panel = await p.eval<string>(`document.querySelector('[data-testid=recognition-panel]').innerText`);
    assert.match(panel, /LEFT/);
    assert.match(panel, /Used\./);
    const shown = /(\d+) %/.exec(panel)![1];
    assert.match(await p.eval(`document.querySelector('[data-testid=movement-detail]').innerText`), new RegExp(`Confidence\\s*${shown} %`), 'the same number in both places');
    // Switched off, the movement is still listed, with the reason.
    await p.eval(`document.querySelector('header [role=switch], .nb-header input[type=checkbox]').click()`);
    await eyes(p, 'Look right');
    await p.until(`document.querySelectorAll('[data-testid=movement-list] button').length === 2`);
    const detail = await p.eval<string>(`document.querySelector('[data-testid=movement-detail]').innerText`);
    assert.match(detail, /Look right\s+RIGHT\s+· not used/);
    assert.match(detail, /Eye control is switched off\./);
    // The older one can be looked at again, and is not replaced by what comes next.
    await p.click('Look left', '[data-testid=movement-list]').catch(() => p.eval(`[...document.querySelectorAll('[data-testid=movement-list] button')].at(-1).click()`));
    await p.until(`/Look left[\\s\\S]*· used/.test(document.querySelector('[data-testid=movement-detail]').innerText)`);
    await eyes(p, 'Look right');
    await p.until(`document.querySelectorAll('[data-testid=movement-list] button').length === 3`);
    assert.match(await p.eval(`document.querySelector('[data-testid=movement-detail]').innerText`), /Look left/);
    await p.click('Follow the newest', 'main');
    await p.until(`document.querySelector('[data-testid=movement-detail]').innerText.includes('Look right')`);
    await p.until(`document.querySelector('[data-testid=simulator-score]')?.innerText.includes('3 movements were asked for, 1 were used as meant')`);
  }],

  ['control centre: a marked moment is in the signal and in the recording, and the table holds every movement', async (p) => {
    await nav(p, 'EOG Control Centre');
    await p.until(`document.querySelector('[data-testid=movement-timeline]')`);
    await still(p);
    await p.click('Record signal', 'header');
    await p.until(`/Recording\\s*00:0[1-9]/.test(document.querySelector('[data-testid=control-state]').innerText)`);
    await p.eval(`document.querySelector('main form input').focus()`);
    await p.type('light on');
    // The page glides to the field that has the focus. On a busy computer that still goes on, and a click measured meanwhile lands beside its button.
    await still(p);
    await p.click('Mark this moment', 'main');
    await p.until(`document.querySelector('[aria-label="Marked moments"]')?.innerText.includes('light on')`);
    await eyes(p, 'Blink');
    await p.until(`document.querySelectorAll('[data-testid=movement-list] button').length === 1`);
    await p.eval(`document.querySelector('main [aria-label="Download the movements as a table"]').click()`);
    await p.until('__files.length === 1');
    assert.match((await p.eval<string[]>('__files'))[0], /^start_ms,.*\n[\d.]+,[\d.]+,blink,1,/);
    await sleep(1200); // a movement in the last second of a recording is not counted, its decision could still be open
    await p.click('Stop', 'header');
    await titleIs(p, 'Recordings');
    await nav(p, 'Session Analytics');
    await p.eval(`(() => { const e = document.querySelectorAll('main select')[0]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, [...e.options].at(-1).value); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await says(p, '“light on” at');
    await p.until(`/Blink BLINK\\s+1\\s+0\\s+1/.test(document.querySelector('[data-testid=session-movements]').innerText)`);
    await p.until(`/Blink\\s+1\\s+1\\s+0\\s+0\\s+100 %\\s+100 %/.test(document.querySelector('[data-testid=score-then]').innerText)`);
    assert.match(await p.eval(`document.querySelector('[data-testid=score-then]').innerText`), /too short[\s\S]*very uncertain/);
    assert.ok(await p.eval(`document.querySelector('[data-testid=session]').dataset.origin === 'SIMULATED'`));
    await p.click('Report', 'main');
    await p.until('__files.length === 2');
    const report = JSON.parse((await p.eval<string[]>('__files'))[1]);
    assert.equal(report.origin, 'SIMULATED');
    assert.equal(report.movements_at_the_time.blink.used, 1);
  }, { before: DOWNLOADS }],

  ['control centre: both channels in one field, one alone, and a stopped picture that stays while the source goes on', async (p) => {
    await nav(p, 'EOG Control Centre');
    await p.until(`document.querySelectorAll('main .nb-scope').length === 2`);
    await p.click('Filtered', 'main');
    await p.until(`document.querySelectorAll('main .nb-scope').length === 1`);
    await p.until(`__said('scope-filtered', 'CH1') && __said('scope-filtered', 'CH2')`);
    await p.click('Together', 'main');
    await p.until(`[...document.querySelectorAll('main button')].find((b) => b.innerText === 'Together').getAttribute('aria-pressed') === 'true'`);
    await p.eval(`[...document.querySelectorAll('[aria-label="Channels on show"] input')][1].click()`);
    await sleep(1300);
    assert.ok(await p.eval(`__said('scope-filtered', 'CH1') && !__said('scope-filtered', 'CH2')`), 'only the first channel is drawn');
    await p.click('Pause picture', 'main');
    const samples = `Number(document.querySelector('[data-testid=control-samples]').innerText.replace(/,/g, ''))`;
    const before = await p.eval<number>(samples);
    const look = `document.querySelector('[data-testid=scope-filtered]').toDataURL()`;
    await sleep(400);
    const picture = await p.eval<string>(look);
    await p.until(`${samples} > ${before + 250}`);
    assert.ok((await p.eval<string>(look)) === picture, 'the stopped picture does not move');
  }, { before: CANVAS_WORDS }],

  ['control centre: missing samples and a pulled cable are said, and electrodes are never claimed (artificial device)', async (p) => {
    await usbLive(p);
    await nav(p, 'EOG Control Centre');
    const state = `document.querySelector('[data-testid=control-state]').innerText`;
    await p.until(`/Connection\\s+Open, data arrives/.test(${state})`);
    assert.match(await p.eval(`document.querySelector('[data-testid=electrode-words]').innerText`), /Whether electrodes touch the skin is not measured/);
    assert.ok(!/µV/.test(await p.eval<string>(`document.querySelector('main').innerText`)), 'counts without a calibration stay counts');
    await p.until(`${state}.includes('Rate, measured')`);
    await p.eval('__usb.skip = 2');
    await p.until(`/Missing\\s+20(\\D|$)/.test(${state})`);
    assert.equal(await p.eval(`document.querySelector('[data-testid=simulator-score]')`), null, 'no score for a device');
    await nav(p, 'Session Analytics');
    await p.until(`document.querySelector('[data-testid=score-none]')?.innerText.includes('Not measured')`);
    await p.until(`/Missing\\s+20(\\D|$)/.test(document.querySelector('[data-testid=session-facts]').innerText)`);
    await nav(p, 'EOG Control Centre');
    await p.eval('__pull()');
    await p.until(`!/Open, data arrives/.test(${state})`);
  }, { before: USB_STUB }],

  ['session analytics: two recordings side by side, and eye control goes on while it calculates', async (p) => {
    await nav(p, 'Session Analytics');
    await p.until(`document.querySelector('[data-testid=session]')`);
    for (const move of ['Look left', 'Look right'] as const) {
      await p.click('Record signal', 'header');
      await sleep(600);
      await eyes(p, move);
      await sleep(1800);
      await p.click('Stop', 'header');
      await titleIs(p, 'Recordings');
    }
    await nav(p, 'Session Analytics');
    const options = await p.eval<string[]>(`[...document.querySelectorAll('main select')[0].options].map((o) => o.value)`);
    assert.equal(options.length, 3);
    await choose(p, 'Session', options[1]);
    await p.until(`document.querySelector('[data-testid=score-again]')`);
    await choose(p, 'Compare with', options[2]);
    await p.until(`document.querySelector('[data-testid=comparison]')`);
    const table = await p.eval<string>(`document.querySelector('[data-testid=comparison]').innerText`);
    assert.match(table, /Used as meant\s+1 of 1\s+1 of 1/);
    assert.match(table, /Missing samples\s+0\s+0/);
    await p.until(`document.querySelector('[data-testid=second-trend]')`);
  }],

  ['calibration: its state is never better than what was measured', async (p) => {
    const state = (id: string, ms?: number) => p.until(`document.querySelector('[data-testid=calibration-state]')?.dataset.state === '${id}'`, ms);
    await nav(p, 'Calibration');
    await state('none');
    await p.click('Start all six steps', 'main');
    await state('running');
    await p.click('Stop', 'main');
    await state('none');
    await p.click('Start all six steps', 'main');
    await p.until(`[...document.querySelectorAll('main button')].some((b) => b.innerText.trim() === 'Save and use')`, 30000);
    await state('none'); // measured, but not in use yet
    await p.click('Save and use', 'main');
    await state('complete');
    // Made on the simulator, it does not belong to a device.
    await usbLive(p);
    await nav(p, 'Calibration');
    await state('invalid');
    await p.until(`/Horizontal\\s+Changing/.test(document.querySelector('[data-testid=before-calibration]').innerText)`);
  }, { before: USB_STUB }],

  ['phrases: a sentence is found, asked for and spoken by eye only', async (p) => {
    const board = (group: string) => p.until(`document.querySelector('[data-testid=phrase-board]')?.dataset.group === '${group}'`);
    const marked = (tile: string) => p.until(`document.querySelector('main [aria-current=true][data-tile]')?.dataset.tile === '${tile}'`);
    await nav(p, 'Read');
    await eyes(p, 'Look left');
    await board('');
    await eyes(p, 'Look right');
    await marked('groups:answers');
    await eyes(p, 'Blink');
    await board('answers');
    await marked('answers:YES');
    await eyes(p, 'Look right');
    await marked('answers:NO');
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('dialog[open]')?.innerText.includes('“No.”')`);
    assert.deepEqual(await spoken(p), [], 'nothing before the answer');
    await eyes(p, 'Look left');
    await p.until(`!document.querySelector('dialog[open]')`);
    assert.deepEqual(await spoken(p), [], 'looking left cancels');
    await marked('answers:NO');
    await eyes(p, 'Blink');
    await p.until(`document.querySelector('dialog[open]')`);
    await eyes(p, 'Double blink');
    await p.until(`__spoken.length === 1`);
    assert.deepEqual(await spoken(p), ['No.']);
    await says(p, 'Spoken at');
    assert.deepEqual(await stored(p, 'phraseUsage'), { NO: 1 });
    await eyes(p, 'Double blink');
    await board('');
    await says(p, 'Often used');
    await eyes(p, 'Double blink');
    await titleIs(p, 'Dashboard');
  }],

  ['phrases: with one movement only, the highlight goes on by itself, and the board opens again next time', async (p) => {
    await nav(p, 'Read');
    await p.click('Phrases', 'main');
    await p.reload();
    await nav(p, 'Read');
    await p.until(`document.querySelector('[data-testid=phrase-board]')`);
    await eyes(p, 'Blink');
    const on = (tile: string) => `document.querySelector('main [aria-current=true][data-tile]')?.dataset.tile === '${tile}'`;
    await p.until(on('groups:answers'));
    await p.until(on('groups:essentials'));
    await p.until(on('groups:social'), 20000);
    await eyesAfter(p, 'Blink', 100, on('groups:texts'));
    await p.until(`document.querySelector('[data-testid=read-position]')`, 12000);
    assert.deepEqual(await spoken(p), []);
  }, { before: settingsBefore({ scanIntervalMs: 2000 }) }],

  ['phrases: a click speaks at once, and a voice that fails is not called spoken', async (p) => {
    await nav(p, 'Read');
    await p.click('Phrases', 'main');
    await p.eval(`document.querySelector('[data-tile="groups:feelings"]').click()`);
    await p.until(`document.querySelector('[data-tile="feelings:I AM TIRED"]')`);
    await p.eval(`window.__speechFails = true; document.querySelector('[data-tile="feelings:I AM TIRED"]').click()`);
    await p.until(`document.querySelector('main [role=alert]')`);
    assert.deepEqual(await spoken(p), ['I am tired.']);
    await says(p, 'Not spoken at');
    assert.ok(!(await p.eval<string>(`document.querySelector('main').innerText`)).includes('Spoken at'));
    await p.eval('window.__speechFails = false');
    await p.click('Say again', 'main');
    await says(p, 'Spoken at');
  }],
);

/** The entry marked as the open one, and what is really open: heading, section, tab or board. */
const placeShown = (p: Page) => p.eval<{ marked: string[]; at: string }>(`({
  marked: [...document.querySelectorAll('aside nav [aria-current=page]')].map((e) => e.querySelector('span').innerText),
  at: [document.querySelector('h1').innerText, document.querySelector('main h2')?.innerText, document.querySelector('main [data-section]')?.getAttribute('aria-label'), document.querySelector('[data-testid=recognition]')?.dataset.tab, !!document.querySelector('[data-testid=phrase-board]')].join(' | '),
})`);
const controlK = async (p: Page) => {
  for (const type of ['rawKeyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75, modifiers: 2 });
  await p.until(`document.activeElement?.id === 'finder'`);
};
/** Answers of the search, in their order. */
const answers = (p: Page) => p.eval<string[]>(`[...document.querySelectorAll('[data-testid=finder-list] [data-answer] .font-semibold')].map((e) => e.innerText)`);
const noDialog = (p: Page) => p.until(`!document.querySelector('dialog[open]')`);
const statusIs = (p: Page, text: string) => p.until(`[...document.querySelectorAll('main [role=status]')].some((e) => e.innerText === ${JSON.stringify(text)})`);
/** Puts words into the field that has this selector, in place of what is there. */
const fill = async (p: Page, selector: string, text: string) => {
  await p.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.select(); })()`);
  await p.type(text);
  await p.until(`document.querySelector(${JSON.stringify(selector)}).value === ${JSON.stringify(text)}`);
};

tests.push(
  ['navigation: every entry opens a place of its own and marks itself', async (p) => {
    await p.eval(`document.querySelectorAll('aside .nb-nav-more[aria-expanded=false]').forEach((b) => b.click())`);
    await p.until(`!document.querySelector('aside .nb-nav-more[aria-expanded=false]')`);
    const names = await p.eval<string[]>(`[...document.querySelectorAll('aside nav li button')].map((b) => b.querySelector('span').innerText)`);
    assert.ok(names.length > 30, `${names.length} entries`);
    assert.equal(new Set(names).size, names.length, 'every name is there once');
    const seen = new Map<string, string>();
    for (const name of names) {
      await p.click(name, 'aside nav');
      await p.until(`document.querySelector('aside nav [aria-current=page] span')?.innerText === ${JSON.stringify(name)} && document.querySelector('main h2')`);
      const { marked, at } = await placeShown(p);
      assert.deepEqual(marked, [name]);
      assert.ok(!seen.has(at), `“${name}” opens the same as “${seen.get(at)}”: ${at}`);
      seen.set(at, name);
    }
  }],

  ['navigation: Ctrl K finds a setting by a word for it, with the keyboard alone', async (p) => {
    await controlK(p);
    await p.type('contrast');
    await p.until(`document.querySelectorAll('[data-testid=finder-list] [data-answer]').length === 1`);
    assert.deepEqual(await answers(p), ['Accessibility & Display']);
    await p.press('Enter');
    await p.until(`document.querySelector('main [data-section]')?.getAttribute('aria-label') === 'Accessibility & Display'`);
    await noDialog(p);

    // Without a word: where somebody was last. The arrow keys go through the answers and back to the field.
    await controlK(p);
    assert.deepEqual(await answers(p), ['Dashboard']);
    await p.press('ArrowDown');
    await p.until(`document.activeElement.innerText.includes('Dashboard')`);
    await p.press('ArrowUp');
    await p.until(`document.activeElement.id === 'finder'`);
    await p.type('nonsense');
    await p.until(`document.querySelector('[data-testid=finder-list]').innerText.includes('Nothing has this name')`);
    await p.press('Enter');
    await sleep(200);
    assert.ok(await p.eval(`!!document.querySelector('dialog[open]')`), 'nothing opens without an answer');
    // As in every search field: the first Escape empties it, the second one closes.
    await p.press('Escape');
    await p.until(`document.querySelector('#finder')?.value === ''`);
    await p.press('Escape');
    await noDialog(p);
    assert.equal(await title(p), 'Advanced Settings');

    // While writing it works too, and the message stays as it is.
    await nav(p, 'Write');
    await fill(p, '#message', 'Good mor');
    await controlK(p);
    await p.type('signal');
    await p.until(`document.querySelectorAll('[data-testid=finder-list] [data-answer]').length > 1`);
    await p.press('ArrowDown');
    const first = (await answers(p))[0];
    await p.press('Enter');
    await titleIs(p, first);
    await nav(p, 'Write');
    assert.equal(await message(p), 'Good mor');
  }],

  ['navigation: favourites, folded groups and what was used last are kept, and a damaged note of them does no harm', async (p) => {
    const favourites = () => p.eval<string[]>(`[...document.querySelectorAll('[data-testid=nav-favourites] li')].map((e) => e.querySelector('span').innerText)`);
    const unfolded = (group: string) => p.eval<boolean>(`document.querySelector('aside [data-group=${group}] .nb-nav-fold').getAttribute('aria-expanded') === 'true'`);
    await nav(p, 'Signal Monitor');
    await p.click('Favourite: Signal Monitor', 'header');
    await p.until(`document.querySelector('[data-testid=nav-favourites]')`);
    assert.deepEqual((await placeShown(p)).marked, ['Signal Monitor'], 'marked once, although it is there twice');
    await p.click('Show more of Recording & Data', 'aside');
    await p.until(`document.querySelector('aside [data-group=data]').innerText.includes('Data & Storage')`);
    await p.click('Signal Lab', 'aside');
    await p.until(`document.querySelectorAll('aside [data-group=signal] li').length === 0`);
    assert.equal(await p.eval(`document.querySelector('aside [data-group=signal] .nb-nav-fold').getAttribute('aria-current')`), 'true', 'a folded group says that it holds the open screen');

    await p.reload();
    await titleIs(p, 'Dashboard');
    assert.deepEqual(await favourites(), ['Signal Monitor']);
    assert.deepEqual([await unfolded('signal'), await unfolded('data')], [false, true]);
    await p.until(`document.querySelector('aside [data-group=data]').innerText.includes('Data & Storage')`);
    assert.deepEqual(await stored(p, 'navigation'), { folded: ['signal'], more: ['data'], favourites: ['monitor'], recent: ['dashboard', 'monitor'] });
    await p.click('Signal Monitor', '[data-testid=nav-favourites]');
    await titleIs(p, 'Signal Monitor');

    await controlK(p);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=finder-list] h4')].map((e) => e.innerText)`), ['Favourites', 'Used last']);
    await p.click('Favourite: Signal Monitor', 'dialog');
    await p.press('Escape');
    await noDialog(p);
    assert.deepEqual(await favourites(), []);

    for (const note of ['{"folded":"x","more":[7],"favourites":["nowhere",5,"write","write"],"recent":null}', 'no json', '[]', 'null']) {
      await p.eval(`localStorage.setItem('neurobridge.navigation.v1', ${JSON.stringify(note)})`);
      await p.reload();
      assert.deepEqual(await favourites(), note.startsWith('{') ? ['Write'] : [], note);
      assert.equal(await unfolded('signal'), true);
    }
  }],
);

tests.push(
  ['phrase library: everything ready is counted and found, asked for first, and spoken by a double blink', async (p) => {
    await nav(p, 'Phrase Library');
    const rows = `[...document.querySelectorAll('[data-testid^=library-] li')]`;
    const kinds = await p.eval<Array<[string, number]>>(`[...document.querySelectorAll('[aria-label="Kind"] button')].map((b) => [b.innerText.replace(/\\s*\\d+$/, ''), Number(/\\d+$/.exec(b.innerText)[0])])`);
    assert.deepEqual(kinds.map(([name]) => name), ['All', 'Phrases', 'Messages', 'Requests']);
    assert.equal(kinds[0][1], kinds[1][1] + kinds[2][1] + kinds[3][1]);
    const all = kinds[0][1];
    for (const [name, n] of [...kinds.slice(1), kinds[0]]) {
      await p.click(`${name} ${n}`, '[aria-label="Kind"]');
      await statusIs(p, `${n} of ${all}`);
      assert.equal(await p.eval(`${rows}.length`), n, name);
    }
    await fill(p, 'main input[type=search]', 'water');
    await p.until(`${rows}.length > 0 && ${rows}.length < ${all}`);
    const found = await p.eval<string[]>(`${rows}.map((e) => (e.innerText + ' ' + e.closest('.nb-card').querySelector('h4')?.innerText).toLowerCase())`);
    assert.ok(found.every((t) => t.includes('water')), found.join('\n'));
    await statusIs(p, `${found.length} of ${all}`);
    await fill(p, 'main input[type=search]', 'zzz');
    await says(p, 'No sentence matches');
    await fill(p, 'main input[type=search]', 'yes');

    await p.click('Say: Yes.', 'main');
    await p.until(`document.querySelector('dialog[open]')?.innerText.includes('“Yes.”')`);
    await eyes(p, 'Look left');
    await noDialog(p);
    assert.deepEqual(await spoken(p), [], 'looking left cancels');
    await p.click('Say: Yes.', 'main');
    await eyes(p, 'Double blink');
    await noDialog(p);
    await p.until('__spoken.length === 1');
    assert.deepEqual(await spoken(p), ['Yes.']);
    await says(p, 'Spoken at');
    await says(p, 'Used 1 time');
    assert.equal(await title(p), 'Phrase Library', 'the double blink answered the question and did nothing else');
    const [entry] = await stored<Array<{ type: string; summary: string; dataSource: string }>>(p, 'sessions');
    assert.deepEqual([entry.type, entry.summary, entry.dataSource], ['read', '“Yes.”', 'simulated']);
    assert.deepEqual(await stored(p, 'phraseUsage'), { YES: 1 });

    // Without a question the same movement means what it means everywhere.
    await eyes(p, 'Double blink');
    await titleIs(p, 'Dashboard');
  }],

  ['phrase library: a sentence goes into the message unspoken, and an own request is kept and deleted in both places', async (p) => {
    await nav(p, 'Phrase Library');
    await p.click('Put into the message: I am tired.', 'main');
    await titleIs(p, 'Write');
    assert.equal((await message(p)).trim(), 'I AM TIRED');
    assert.deepEqual(await spoken(p), []);

    await nav(p, 'Phrase Library');
    await p.click('Add a request', 'main');
    await p.until(`document.querySelector('main form select')`);
    await still(p);
    await p.click('Save request', 'main');
    await says(p, 'Fill in both the button text and the message.');
    await p.eval(`document.querySelectorAll('main form input')[0].focus()`);
    await p.type('Open window');
    await p.eval(`document.querySelectorAll('main form input')[1].focus()`);
    await p.type('Please open the window.');
    await still(p);
    await p.click('Save request', 'main');
    await p.until(`document.querySelector('[data-testid=library-request]').innerText.includes('Open window')`);
    await nav(p, 'Help');
    await says(p, 'Open window');

    await nav(p, 'Phrase Library');
    await still(p);
    // Only what somebody added can be deleted, and only after a question.
    const removable = `[...document.querySelectorAll('[data-testid=library-request] [aria-label^="Delete: "]')].map((b) => b.getAttribute('aria-label'))`;
    assert.deepEqual(await p.eval(removable), ['Delete: Open window']);
    await p.click('Delete: Open window', 'main');
    await p.click('Cancel', 'dialog');
    await noDialog(p);
    assert.deepEqual(await p.eval(removable), ['Delete: Open window']);
    await p.click('Delete: Open window', 'main');
    await p.click('Delete', 'dialog');
    await noDialog(p);
    assert.deepEqual(await p.eval(removable), []);
    await nav(p, 'Help');
    await p.until(`document.querySelector('main h2')`);
    assert.ok(!(await p.eval<string>(`document.querySelector('main').innerText`)).includes('Open window'));
  }],

  ['phrase library: with questions switched off a phrase is spoken at once, a request for help still asks', async (p) => {
    await nav(p, 'Phrase Library');
    await still(p);
    await p.click('Say: No.', 'main');
    await p.until('__spoken.length === 1');
    assert.equal(await p.eval(`document.querySelector('dialog[open]')`), null);
    await p.click('Say: I would like a glass of water please.', 'main');
    await p.until(`document.querySelector('dialog[open]')?.innerText.includes('glass of water')`);
    assert.deepEqual(await spoken(p), ['No.']);
    await p.click('Speak now', 'dialog');
    await p.until('__spoken.length === 2');
    const [entry] = await stored<Array<{ type: string; title: string; dataSource: string }>>(p, 'sessions');
    assert.deepEqual([entry.type, entry.title, entry.dataSource], ['help', 'Help: Need Water', 'manual']);
  }, { before: settingsBefore({ confirmMode: 'off' }) }],

  ['recordings: made, marked and looked into in one place, with the numbers of the file itself', async (p) => {
    await nav(p, 'Recordings');
    await says(p, 'Nothing to look into yet');
    await says(p, 'holds no human eye signal');
    await still(p);
    await p.click('Start recording', 'main');
    await p.until(`document.querySelector('[data-testid=studio-state]').dataset.recording === ''`);
    await p.eval(`document.querySelector('main form input').focus()`);
    await p.type('light on');
    await still(p);
    await p.click('Mark this moment', 'main');
    await eyes(p, 'Look left');
    await sleep(1500);
    await p.click('Stop and keep', 'main');
    await p.until(`document.querySelector('[data-testid=inspector]')?.dataset.origin === 'SIMULATED'`);
    assert.equal(await title(p), 'Recordings', 'whoever records here stays here');
    await says(p, 'The samples are complete and in order.');

    await p.eval(`document.querySelector('main [aria-label$=" as JSON"]').click()`);
    await p.until('__files.length === 1');
    const file = JSON.parse((await p.eval<string[]>('__files'))[0]) as { origin: string; sampleRateHz: number; frames: Array<{ timeMs: number; rawH: number; rawV: number; h: number; v: number }>; markers: Array<{ timeMs: number; label: string }> };
    const facts = await p.eval<string>(`document.querySelector('[data-testid=inspector] dl').innerText.replace(/\\s+/g, ' ')`);
    assert.equal(file.origin, 'SIMULATED');
    assert.match(facts, new RegExp(`Samples ${file.frames.length.toLocaleString('en-US')} Rate ${file.sampleRateHz} Hz Unit µV`));
    assert.match(facts, new RegExp(`Marks ${file.markers.length}$`));
    assert.match(facts, /^Origin from the simulator /);

    const table = () => p.eval<string[][]>(`[...document.querySelectorAll('[data-testid=sample-table] tbody tr')].map((r) => [...r.cells].map((c) => c.innerText))`);
    const first = file.frames[0].timeMs;
    const row = (f: (typeof file.frames)[number]) => [((f.timeMs - first) / 1000).toFixed(3), ...[f.rawH, f.rawV, f.h, f.v].map((v) => v.toFixed(2))];
    assert.deepEqual(await table(), file.frames.slice(0, 12).map(row));
    const marks = await p.eval<string>(`document.querySelector('[data-testid=marks]').innerText`);
    assert.match(marks, /light on\s+Note of a person/);
    assert.match(marks, /Look left\s+Simulator was asked for it/);
    assert.match(marks, /Look left\s+Used/);

    // A mark leads to its samples.
    await p.click('light on', '[data-testid=marks]');
    const at = file.markers.find((m) => m.label === 'note: light on')!.timeMs;
    const from = Math.min(file.frames.findIndex((f) => f.timeMs >= at), file.frames.length - 12);
    await p.until(`document.querySelector('[data-testid=sample-table] td').innerText === '${row(file.frames[from])[0]}'`);
    assert.deepEqual(await table(), file.frames.slice(from, from + 12).map(row));

    // The line runs over the extremes of the file, without a gap.
    for (const [i, c] of (['h', 'v'] as const).entries()) {
      const values = file.frames.map((f) => f[c]);
      const said = await p.eval<string>(`document.querySelectorAll('[data-testid=whole-recording] svg')[${i}].getAttribute('aria-label')`);
      assert.ok(said.includes(`from ${Math.min(...values).toFixed(1)} to ${Math.max(...values).toFixed(1)} µV`), said);
      assert.equal(await p.eval(`document.querySelectorAll('[data-testid=whole-recording] path')[${i}].getAttribute('d').split('M').length - 1`), 1);
    }
    await p.click('Measure its quality', 'main');
    await titleIs(p, 'Session Analytics');
  }, { before: DOWNLOADS }],

  ['recordings: after ten minutes the recording ends and is kept, and whoever is writing is not taken away (artificial device)', async (p) => {
    await usbLive(p);
    await p.click('Record signal', 'header');
    await nav(p, 'Write');
    await fill(p, '#message', 'Good mor');
    await p.eval('__usb.burst = 30000'); // ten minutes at 500 samples a second
    await p.until(`document.body.innerText.includes('reached its limit of 10 minutes')`, 40000);
    assert.deepEqual([await title(p), await message(p)], ['Write', 'Good mor']);
    assert.match(await p.text('header'), /Record signal/, 'it does not run on');
    await nav(p, 'Recordings');
    await p.until(`document.querySelector('[data-testid=inspector]')`, 20000);
    assert.match(await p.eval(`document.querySelector('[data-testid=inspector] dl').innerText.replace(/\\s+/g, ' ')`), /Length 10:00 Samples 300,0\d\d Rate 500 Hz/);
    await says(p, 'The samples are complete and in order.');
  }, { before: USB_STUB }],

  ['recordings: while the stored ones are being read, nothing says that there are none', async (p) => {
    await record(p, 400);
    await statesAre(p, /Kept in this browser/);
    const none = () => p.eval<boolean>(`/No recordings|Nothing to look into yet/.test(document.querySelector('main').innerText)`);
    await p.eval(`sessionStorage.setItem('slow', 'yes')`);
    await p.reload();
    assert.deepEqual([await title(p), await none()], ['Dashboard', false]);
    await p.until(`document.querySelectorAll('main [data-testid=recordings-loading]').length === 1`);
    await nav(p, 'Recordings');
    await p.until(`document.querySelectorAll('main [data-testid=recordings-loading]').length === 2`);
    assert.equal(await none(), false);
    await p.until(`document.querySelector('[data-testid=inspector]')`);
    assert.equal(await p.eval(`document.querySelectorAll('main [data-testid=recordings-loading]').length`), 0);
  }, { before: `{ const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { const r = open.apply(this, a); if (sessionStorage.getItem('slow')) Object.defineProperty(r, 'onsuccess', { set(f) { r.addEventListener('success', () => setTimeout(() => f.call(r), 4000)); } }); return r; }; }` }],

  ['recordings: where samples are missing the line stops, and it is said how many', async (p) => {
    const file = path.join(work, 'with-a-hole.csv');
    writeFileSync(file, 'Counter,Channel1,Channel2\n' + Array.from({ length: 700 }, (_, i) => i).filter((i) => i < 300 || i >= 305).map((i) => `${i % 256},${1000 + i},${3000 - i}`).join('\n'));
    await nav(p, 'Recordings');
    await still(p);
    await p.setFile('main input[aria-label="Choose a recording"]', file);
    await p.until(`document.querySelector('form[aria-label="Missing information of the file"]')`);
    await p.type('500');
    await p.click('Open with this', 'main');
    await p.until(`document.querySelector('[data-testid=inspector]')?.dataset.origin === 'UNKNOWN'`);
    await says(p, 'Samples are missing.');
    await says(p, '5 missing by their times, in 1 place.');
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=whole-recording] path')].map((e) => e.getAttribute('d').split('M').length - 1)`), [2, 2], 'one line before the hole and one after it');
    // 300 samples at 500 Hz end at 0.598 s, the next one is at 0.610 s.
    await p.eval(`(() => { const e = document.querySelector('[data-testid=inspector] input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '590'); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await p.until(`document.querySelector('[data-testid=sample-table] td').innerText === '0.590'`);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('[data-testid=sample-table] tbody tr')].slice(3, 6).map((r) => [...r.cells].slice(0, 3).map((c) => c.innerText))`), [['0.596', '1298.00', '2702.00'], ['0.598', '1299.00', '2701.00'], ['0.610', '1305.00', '2695.00']]);
  }],
);

/** Every kind of movement with what is counted for it. */
const countsShown = (p: Page) => p.eval<Record<string, string>>(`Object.fromEntries([...document.querySelectorAll('[data-testid=recognition-counts] li')].map((e) => [e.firstElementChild.innerText, e.lastElementChild.innerText]))`);
const countIs = (p: Page, kind: string, words: string) => p.until(`[...document.querySelectorAll('[data-testid=recognition-counts] li')].some((e) => e.firstElementChild.innerText === '${kind}' && e.lastElementChild.innerText === '${words}')`);
const openPart = async (p: Page, name: 'Overview' | 'Confidence' | 'Errors & evaluation' | 'Method & model', tab: string) => {
  await p.click(name, '[aria-label="Part"]');
  await p.until(`document.querySelector('[data-testid=recognition]')?.dataset.tab === '${tab}'`);
};

tests.push(
  ['recognition: counts, confidence and errors are those of the same four movements', async (p) => {
    await nav(p, 'Recognition');
    await says(p, 'There is no trained AI model in NeuroBridge.');
    await says(p, 'every number here describes the simulator and no person');
    assert.ok(Object.values(await countsShown(p)).every((v) => v === '0 used, 0 not'));
    await openPart(p, 'Errors & evaluation', 'evaluation');
    await says(p, 'Nothing to count yet');
    await openPart(p, 'Overview', 'overview');
    await eyes(p, 'Look left');
    await countIs(p, 'Look left', '1 used, 0 not');
    await eyes(p, 'Look right');
    await countIs(p, 'Look right', '1 used, 0 not');
    await eyes(p, 'Blink');
    await countIs(p, 'Blink', '1 used, 0 not');

    // The bar is as long as the number beside it says.
    await sleep(700);
    const bar = await p.eval<{ says: number; is: number }>(`(() => {
      const panel = document.querySelector('[data-testid=recognition-panel]'), fill = panel.querySelector('.nb-fill');
      return { says: Number(/(\\d+) %/.exec(panel.innerText)[1]) / 100, is: fill.getBoundingClientRect().width / fill.parentElement.getBoundingClientRect().width };
    })()`);
    assert.ok(Math.abs(bar.is - bar.says) < 0.02, `a bar of ${bar.is.toFixed(2)} beside ${bar.says}`);

    await p.eval(`document.querySelector('header [role=switch], .nb-header input[type=checkbox]').click()`);
    await eyes(p, 'Look left');
    await countIs(p, 'Look left', '1 used, 1 not');

    await openPart(p, 'Confidence', 'confidence');
    const spread = await p.eval<{ calculated: number; bars: string[] }>(`({ calculated: Number(document.querySelector('[data-testid=confidence-spread]').dataset.calculated), bars: [...document.querySelectorAll('[data-testid=confidence-spread] [role=img]')].map((e) => e.getAttribute('aria-label')) })`);
    const sum = (word: string) => spread.bars.reduce((n, b) => n + Number(new RegExp(`(\\d+) ${word}`).exec(b)![1]), 0);
    assert.deepEqual([spread.bars.length, spread.calculated, sum('used'), sum('not used')], [10, 4, 3, 1]);

    await openPart(p, 'Errors & evaluation', 'evaluation');
    await says(p, 'These numbers say nothing about a person.');
    await p.until(`document.querySelector('[data-testid=reasons]')?.innerText.includes('Eye control is switched off.')`);
    await p.until(`document.querySelector('[data-testid=confusion] tbody tr').innerText.replace(/\\s+/g, ' ') === 'Left 1 0 0 0 1'`);
    const rows = await p.eval<string[]>(`[...document.querySelectorAll('[data-testid=confusion] tbody tr')].map((r) => r.innerText.replace(/\\s+/g, ' '))`);
    assert.deepEqual(rows, ['Left 1 0 0 0 1', 'Right 0 1 0 0 0', 'Blink 0 0 1 0 0', 'Double blink 0 0 0 0 0', 'Nothing 0 0 0 0 –']);
    // Two were meant and one was given: precision 1, recall 0.5, so F1 is 2/3.
    assert.equal(await p.eval(`document.querySelector('[data-testid=f1]').innerText.replace(/\\s+/g, ' ')`), 'F1, left 67 % F1, right 100 % F1, blink 100 % F1, double blink no case');

    await openPart(p, 'Method & model', 'method');
    await says(p, 'None. So there is no version, no training data and no training accuracy to show.');
    await p.click('Calibrate', 'main');
    await titleIs(p, 'Calibration');
  }],

  ['recognition: for a device no error is counted, because nobody knows what was meant (artificial device)', async (p) => {
    await bluetoothLive(p);
    await nav(p, 'Recognition');
    await says(p, 'It is no measured accuracy.');
    await boardRest(p);
    await boardMove(p, 500, 0);
    await p.until(`document.querySelectorAll('[data-testid=movement-list] button').length > 0`);
    await openPart(p, 'Errors & evaluation', 'evaluation');
    await p.until(`document.querySelector('[data-testid=evaluation-none]')?.innerText.includes('Not measured')`);
    assert.deepEqual(await p.eval(`['confusion', 'f1', 'recognition-score'].filter((id) => document.querySelector('[data-testid=' + id + ']'))`), []);
    await p.click('Open Session Analytics', 'main');
    await titleIs(p, 'Session Analytics');
  }, { before: BLUETOOTH_STUB }],

  ['advanced: the overview lists what differs from the standard, and leads there and back', async (p) => {
    const count = (n: number) => p.until(`document.querySelector('[data-testid=changed-count]')?.innerText.startsWith('${n} of ')`);
    await nav(p, 'Advanced Settings');
    await count(0);
    await says(p, 'Every setting has its standard value.');
    const standard = await stored<{ scanIntervalMs: number }>(p, 'settings');
    await advanced(p, 'Timing & Scanning');
    await set(p, 'Time per row', 2500);
    await advanced(p, 'Accessibility & Display');
    await p.click('Large', 'main [aria-label="Text size"]');
    await p.click('Overview', 'nav[aria-label="Advanced sections"]');
    await count(2);
    const list = (await p.eval<string>(`document.querySelector('[data-testid=changed-settings]').innerText`)).replace(/\s+/g, ' ');
    assert.match(list, new RegExp(`Time per row Timing & Scanning 2\\.5 s Standard: ${(standard.scanIntervalMs / 1000).toFixed(1)} s`.replace('. s', '\\. s')));
    assert.match(list, /Text size Accessibility & Display Large Standard: Normal/);
    assert.ok(await p.eval(`[...document.querySelectorAll('main .nb-card-action')].find((b) => b.innerText.startsWith('Timing & Scanning')).innerText.includes('1 changed')`));
    await p.click('Open the section of Time per row', 'main');
    await p.until(`document.querySelector('main [data-section]').getAttribute('aria-label') === 'Timing & Scanning'`);
    await p.click('Overview', 'nav[aria-label="Advanced sections"]');
    await count(2);
    await still(p);
    await p.click('Reset Time per row to standard', 'main');
    await count(1);
    assert.equal((await stored<{ scanIntervalMs: number }>(p, 'settings')).scanIntervalMs, standard.scanIntervalMs);
    await p.click('Reset Text size to standard', 'main');
    await count(0);
    assert.deepEqual(await stored(p, 'settings'), standard, 'everything is as it was');
  }],

  ['dashboard: the newest movement, the setup and the way to every sentence', async (p) => {
    const movement = () => p.eval<string>(`document.querySelector('[data-testid=dashboard-movement]').innerText`);
    assert.match(await movement(), /No movement yet/);
    await eyes(p, 'Look right');
    await p.until(`document.querySelector('[data-testid=dashboard-movement]').innerText.includes('Look right')`);
    assert.match(await movement(), /Used\./);
    assert.match(await p.eval(`document.querySelector('[data-testid=setup]').innerText.replace(/\\s+/g, ' ')`), /Calibration Standard values Scanning step [\d.]+ s Asks before Speaking and clearing Text Normal Voice On, speed 0\.95×/);
    await p.click('Change', 'main');
    await p.until(`document.querySelector('main [data-section]')?.getAttribute('aria-label') === 'Accessibility & Display'`);
    await p.click('Large', 'main [aria-label="Text size"]');
    await nav(p, 'Dashboard');
    await p.until(`/Text\\s+Large/.test(document.querySelector('[data-testid=setup]').innerText)`);
    await p.click('All phrases and messages', 'main');
    await titleIs(p, 'Phrase Library');
  }],

  ['themes: the page opens in the chosen colours from the first moment, and light without a choice', async (p) => {
    const first = () => p.eval<string>('window.__first');
    assert.equal(await first(), 'light');
    const opens = async (theme: string, computer: string) => {
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: computer }] });
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', '${theme}')`);
      await p.reload();
      const now = await p.eval<string>(`document.documentElement.classList.contains('dark') ? 'dark' : 'light'`);
      assert.equal(await first(), now, 'it does not change its colours while it opens');
      return now;
    };
    assert.equal(await opens('{"theme":"dark"}', 'light'), 'dark');
    assert.equal(await opens('{"theme":"light"}', 'dark'), 'light');
    assert.equal(await opens('{"theme":"system"}', 'dark'), 'dark');
    assert.equal(await opens('{"theme":"system"}', 'light'), 'light');
    assert.equal(await opens('no json', 'dark'), 'light');
  }, { before: `document.addEventListener('readystatechange', () => { window.__first = document.documentElement.classList.contains('dark') ? 'dark' : 'light'; }, { once: true });` }],
);

for (const theme of ['light', 'dark'] as const) {
  tests.push([`accessibility and layout of the new screens with content: ${theme}`, async (p) => {
    const found: string[] = [];
    const look = async (name: string, sizes = [[1440, 1000], [1024, 768], [768, 1024], [390, 844], [320, 640]]) => {
      for (const [w, h] of sizes) {
        await p.size(w, h);
        await sleep(300);
        const { problems } = await p.eval<{ problems: string[] }>(AUDIT);
        found.push(...problems.map((x) => `${name} ${w}: ${x}`));
        if (shots) await p.screenshot(path.join(shots, `${theme}-content-${name.replace(/\W/g, '')}-${w}.png`));
      }
      await p.size(1440, 1000);
    };
    await nav(p, 'Recordings');
    await still(p);
    await p.click('Start recording', 'main');
    for (const move of ['Look left', 'Blink', 'Look right'] as const) await eyes(p, move);
    await p.eval(`document.querySelector('main form input').focus()`);
    await p.type('light on');
    await still(p);
    await p.click('Mark this moment', 'main');
    await look('Recordings while recording');
    await p.click('Stop and keep', 'main');
    await p.until(`document.querySelector('[data-testid=inspector]')`);
    await look('Recordings');
    await nav(p, 'Recognition');
    for (const [name, tab] of [['Overview', 'overview'], ['Confidence', 'confidence'], ['Errors & evaluation', 'evaluation'], ['Method & model', 'method']] as const) {
      await openPart(p, name, tab);
      await look(`Recognition ${name}`);
    }
    await nav(p, 'Phrase Library');
    await p.click('Add a request', 'main');
    await look('Phrase Library with the form');
    await p.click('Say: Yes.', 'main');
    await p.until(`document.querySelector('dialog[open]')`);
    await look('Question');
    await p.click('Cancel', 'dialog');
    await noDialog(p);
    await advanced(p, 'Accessibility & Display');
    await p.click('Compact', 'main [aria-label="Spacing"]');
    await p.click('Overview', 'nav[aria-label="Advanced sections"]');
    await look('Settings with a change');
    await p.click('Favourite: Advanced Settings', 'header');
    await p.eval(`document.querySelectorAll('aside .nb-nav-more[aria-expanded=false]').forEach((b) => b.click())`);
    await look('Navigation unfolded', [[1440, 1000], [1024, 768]]);
    await controlK(p);
    await look('Search');
    await p.type('signal');
    await look('Search with answers');
    assert.deepEqual(found, []);
  }, { before: settingsBefore({ theme }) }]);
}

for (const theme of ['light', 'dark'] as const) {
  for (const contrast of ['standard', 'high'] as const) {
    tests.push([`accessibility and layout of the advanced settings: ${theme}, ${contrast} contrast`, async (p) => {
      // The two larger-target options are checked together with high contrast and the largest text.
      const high = contrast === 'high';
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify(${JSON.stringify({ theme, contrast, textScale: high ? 'xlarge' : 'standard', controlSize: high ? 'large' : 'standard', density: high ? 'comfortable' : 'compact' })}))`);
      await p.reload();
      const found: string[] = [];
      for (const section of PAGES) {
        await p.size(1440, 1000);
        await advanced(p, section);
        for (const [w, h] of [[1440, 1000], [1024, 768], [768, 1024], [390, 844]]) {
          await p.size(w, h);
          await sleep(320);
          const r = await p.eval<{ problems: string[] }>(AUDIT);
          found.push(...r.problems.map((x) => `${section} ${w}: ${x}`));
          if (shots && !high) await p.screenshot(path.join(shots, `${theme}-advanced-${section.replace(/\W/g, '')}-${w}.png`));
        }
      }
      assert.deepEqual(found, []);
    }]);
    tests.push([`accessibility and layout: ${theme}, ${contrast} contrast`, async (p) => {
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify({ theme: '${theme}', contrast: '${contrast}', textScale: '${contrast === 'high' ? 'xlarge' : 'standard'}' }))`);
      await p.reload();
      const found: string[] = [];
      for (const view of VIEWS) {
        await p.size(1440, 1000);
        await nav(p, view);
        await titleIs(p, view);
        await p.until(`document.querySelector('main h2')`);
        for (const [w, h] of [[1440, 1000], [1024, 768], [768, 1024], [390, 844]]) {
          await p.size(w, h);
          await sleep(220);
          const r = await p.eval<{ problems: string[] }>(AUDIT);
          found.push(...r.problems.map((x) => `${view} ${w}: ${x}`));
          if (shots && (contrast === 'standard' || w === 1440)) await p.screenshot(path.join(shots, `${theme}-${contrast}-${view.replace(/\s/g, '')}-${w}.png`));
        }
      }
      assert.deepEqual(found, []);
    }]);
  }
}

async function runTest([name, run, options]: Test): Promise<string | null> {
  const page = await browser.page({ ...options, before: SPEECH_STUB + (options?.before ?? '') });
  const started = Date.now();
  try {
    await page.goto(base);
    await run(page);
    assert.deepEqual(page.errors, [], 'console errors');
    const outside = page.requests.filter((u) => !u.startsWith(base) && !/^(data|blob|about):/.test(u));
    assert.deepEqual(outside, [], 'requests to other servers');
    console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    return null;
  } catch (e) {
    if (shots) await page.screenshot(path.join(shots, `FAILED-${name.replace(/\W+/g, '-').slice(0, 40)}.png`)).catch(() => undefined);
    const text = e instanceof Error ? e.message : String(e);
    console.log(`FAIL  ${name}\n      ${text.slice(0, 1800).replace(/\n/g, '\n      ')}`);
    return name;
  } finally {
    await page.close().catch(() => undefined);
  }
}

// The tests bring their own artificial Windows. The real one of this computer would answer differently every day.
process.env.NEUROBRIDGE_USB_HELPER = 'off';
if (shots) mkdirSync(shots, { recursive: true });
await build({ root, logLevel: 'error', build: { outDir: path.join(work, 'dist'), emptyOutDir: true } });
const server = await preview({ root, logLevel: 'error', build: { outDir: path.join(work, 'dist') }, preview: { port: 4173, strictPort: false } });
base = server.resolvedUrls!.local[0];
browser = await Browser.launch();
const failed: string[] = [];
const [part, parts] = (args.find((a) => a.startsWith('--part='))?.slice(7) ?? '1/1').split('/').map(Number);
const queue = tests.filter(([name], i) => (!only || name.includes(only)) && i % parts === part - 1);
const total = queue.length;
// The long tests start first so that nothing long is left at the end. Those that write recordings to the
// disk all the time come last, because they hold up the timing of the others in the same browser.
const long = (t: Test) => (t[0].startsWith('keep:') ? -1 : Number(/^(accessibility|touch: while|every screen|calibration|write and speak|advanced: an unanswered)/.test(t[0])));
queue.sort((a, b) => long(b) - long(a));
try {
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const f = await runTest(t);
        if (f) failed.push(f);
      }
    })
  );
} finally {
  await browser.close();
  await server.close();
  rmSync(work, { recursive: true, force: true });
}
console.log(`\n${total - failed.length} of ${total} browser tests passed.`);
process.exit(failed.length ? 1 : 0);
