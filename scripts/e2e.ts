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
    window.__commands = [];
    control.writeValueWithResponse = async (bytes) => {
      const text = new TextDecoder().decode(bytes);
      window.__commands.push(text);
      clearInterval(timer);
      if (text !== 'START') return;
      timer = setInterval(() => {
        const bytes = [];
        for (let i = 0; i < 10; i++) {
          bytes.push(counter); counter = (counter + 1) % 256; n++;
          const noise = () => Math.round((Math.random() - 0.5) * 8);
          for (const v of [2048 + window.__eye.h + noise(), 2048 + window.__eye.v + noise(), 2048]) bytes.push(v >> 8, v & 255);
        }
        data.value = new DataView(Uint8Array.from(bytes).buffer);
        data.dispatchEvent(new Event('characteristicvaluechanged'));
      }, 20);
      battery.value = new DataView(Uint8Array.from([76]).buffer);
      battery.dispatchEvent(new Event('characteristicvaluechanged'));
    };
    const byId = (id) => id.startsWith('beb5483e') ? data : id.startsWith('f633d0ec') ? battery : control;
    device.gatt = { connected: true, disconnect() { clearInterval(timer); },
      connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async (id) => byId(id) }) }) };
    window.__unplug = () => { clearInterval(timer); device.dispatchEvent(new Event('gattserverdisconnected')); };
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device } });
  })();`;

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
 * answered in text, frames follow START. `__usb` says what goes wrong.
 */
const USB_STUB = `
  window.__usb = { reply: 'NPG-LITE-6CH', wrong: null, commands: [], opened: 0, closed: 0, hold: false, drop: false, dropped: 0 };
  (() => {
    let feed, timer, busy = Promise.resolve(), counter = 0;
    /** hold: samples are made on time but reach the page late. drop: they never reach it. */
    const held = [];
    const stream = () => new ReadableStream({ start: (c) => { feed = c; } });
    const text = (s) => feed.enqueue(new TextEncoder().encode(s));
    const frames = () => {
      const out = [];
      for (let i = 0; i < 10; i++) {
        counter = (counter + 1) % 256;
        out.push(0xc7, 0x7c, counter);
        for (let c = 0; c < 6; c++) { const v = __usb.wrong === 'values' ? 0xffff : 2040 + c + Math.round(Math.random() * 8); out.push(v >> 8, v & 255); }
        out.push(1);
      }
      if (__usb.drop) { __usb.dropped += 10; return; }
      held.push(...out);
      if (__usb.hold) return;
      feed.enqueue(Uint8Array.from(held.splice(0)));
    };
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
            if (command === 'START' && __usb.wrong !== 'silent') timer = setInterval(frames, 20);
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
const NO_DEVICE_APIS = `delete Navigator.prototype.bluetooth; delete Navigator.prototype.serial;`;
/** Keeps what the app offers for download, as text. */
const DOWNLOADS = `window.__files = []; { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => __files.push(t)); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = function () {}; }`;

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

const VIEWS = ['Dashboard', 'Read', 'Write', 'Help', 'Device', 'Calibration', 'Signal Monitor', 'Processing Lab', 'Session History', 'Settings', 'Advanced Settings'];
const SECTIONS = ['Device Connection', 'Connection Diagnostics', 'Timing & Scanning', 'Signal Configuration', 'Gesture Configuration', 'Calibration Management', 'Communication Settings', 'Accessibility & Display', 'Recording & Data', 'System Information'];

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
    await p.click('Read aloud', 'main');
    await p.until('window.__spoken.length >= 3');
    await p.click('Stop', 'main');
    const n = (await spoken(p)).length;
    await sleep(600);
    assert.equal((await spoken(p)).length, n, 'nothing may be spoken after Stop');
    await p.eval('window.__speechFails = true');
    await p.click('Read aloud', 'main');
    await p.until(`document.querySelector('[role=alert]')`);
    await sleep(500);
    assert.equal((await spoken(p)).length, n + 1, 'a failure must not run through the text');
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
    await titleIs(p, 'Device');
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
    await p.eval(`(async () => { for (let i = 0; i <= 30; i++) { __eye.h = Math.round(400 * Math.sin(i / 30 * Math.PI)); await new Promise((r) => setTimeout(r, 20)); } })()`);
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
    const move = (h: number, v: number) =>
      p.eval(`(async () => { for (let i = 0; i <= 30; i++) { const s = Math.sin(i / 30 * Math.PI); __eye.h = Math.round(${h} * s); __eye.v = Math.round(${v} * s); await new Promise((r) => setTimeout(r, 15)); } })()`);
    const right = () => move(-400, 0);
    const reverse = async () => {
      await says(p, 'Reverse direction');
      await still(p);
      await p.eval(`[...document.querySelectorAll('main label')].find((l) => l.innerText.includes('Reverse direction')).click()`);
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
    await sleep(800);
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
    await sleep(1000);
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
      [...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.includes('Settings')).focus();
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
    await p.click('Connect by Bluetooth', 'main');
    await connectionIs(p, 'Device found, connecting');
    await sourceIs(p, 'SIMULATED'); // not “live” before there is a connection
    await connectionIs(p, 'Connection failed');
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
    await p.click('Reconnect', 'main');
    await connectionIs(p, 'Reconnecting');
    await connectionIs(p, 'Connection failed');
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
    await p.until(`${bar}.includes('Good signal')`);
    await nav(p, 'Dashboard');
    await says(p, 'is sending data.');
    await p.eval('__usb.hold = true');
    await p.until(`${bar}.includes('No data arrives from the device. Eye movements have no effect.')`);
    assert.doesNotMatch(await p.eval<string>(bar), /Good signal/);
    await says(p, 'is connected but sends nothing.');
    if (shots) await p.screenshot(path.join(shots, 'silent-board.png'));
    await nav(p, 'Signal Monitor');
    await says(p, 'No data arrives from the device.');
    await p.eval('__usb.hold = false');
    await p.until(`${bar}.includes('Good signal')`);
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
    await p.eval('__usb.drop = true');
    await p.until('__usb.dropped >= 100');
    await p.eval('__usb.drop = false');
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
    await titleIs(p, 'Device');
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
    await titleIs(p, 'Device');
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
    await p.until(`document.querySelector('[data-testid=scan-status]').innerText.startsWith('Row 2')`);
    await p.press(' ');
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
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await advanced(p, 'Accessibility & Display');
    const dark = () => p.eval(`document.documentElement.classList.contains('dark')`);
    assert.equal(await dark(), true);
    await p.click('System', '[data-section] [aria-label=Theme]');
    await p.until(`!document.documentElement.classList.contains('dark')`);
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    await p.until(`document.documentElement.classList.contains('dark')`);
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
    await titleIs(p, 'Device');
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
  await titleIs(p, 'Device');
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
    await titleIs(p, 'Device');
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
      await titleIs(p, 'Device');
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
  const select = [...document.querySelectorAll('main select')].find((s) => s.options.length === ${SECTIONS.length});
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
      else for (const section of SECTIONS) {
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
    await tap(p, `document.querySelector('[data-testid=lab-waveform-canvas]')`);
    await p.until(`/t=.*Filt/s.test(document.querySelector('[data-testid=lab-readout]').innerText)`);
    // The chart comes before the long list of filters, which opens on request.
    assert.equal(await p.eval(`document.querySelector('#lab-parameters').hidden`), true);
    await tap(p, button('Filter settings'));
    await p.until(`!document.querySelector('#lab-parameters').hidden`);
  }, { width: 390, height: 844 }],
);

for (const theme of ['light', 'dark'] as const) {
  for (const contrast of ['standard', 'high'] as const) {
    tests.push([`accessibility and layout of the advanced settings: ${theme}, ${contrast} contrast`, async (p) => {
      // The two larger-target options are checked together with high contrast and the largest text.
      const high = contrast === 'high';
      await p.eval(`localStorage.setItem('neurobridge.settings.v1', JSON.stringify(${JSON.stringify({ theme, contrast, textScale: high ? 'xlarge' : 'standard', controlSize: high ? 'large' : 'standard', density: high ? 'comfortable' : 'compact' })}))`);
      await p.reload();
      const found: string[] = [];
      for (const section of SECTIONS) {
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
