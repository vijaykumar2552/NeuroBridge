/**
 * Minimal browser automation over the Chrome DevTools Protocol, using the
 * installed Chrome or Edge and Node's own WebSocket. No extra dependency.
 */
import { ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

type Json = Record<string, any>;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Browser {
  private nextId = 1;
  private waiting = new Map<number, { resolve: (v: Json) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, (method: string, params: Json) => void>();

  private constructor(private process: ChildProcess, private socket: WebSocket, private profile: string) {
    socket.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id) {
        const w = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        if (m.error) w?.reject(new Error(m.error.message));
        else w?.resolve(m.result);
      } else if (m.sessionId) this.listeners.get(m.sessionId)?.(m.method, m.params);
    });
    // Standby cuts this connection. Without an answer here the tests would wait for ever instead of failing.
    socket.addEventListener('close', () => {
      this.lost = new Error('The connection to the browser was lost. Did the computer go to sleep, or did the browser close?');
      for (const w of this.waiting.values()) w.reject(this.lost);
      this.waiting.clear();
      for (const tell of this.listeners.values()) tell('Browser.lost', { error: this.lost });
    });
  }

  private lost: Error | null = null;

  /** `preferences` are written into the throwaway profile before the browser starts. */
  static async launch(more: string[] = [], preferences?: object): Promise<Browser> {
    const exe = CANDIDATES.find((c) => c && existsSync(c));
    if (!exe) throw new Error('No Chrome or Edge found. Set CHROME_PATH.');
    // A throwaway profile, so nothing touches the person's own browser data.
    const profile = mkdtempSync(path.join(tmpdir(), 'neurobridge-e2e-'));
    if (preferences) {
      mkdirSync(path.join(profile, 'Default'));
      writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify(preferences));
    }
    const child = spawn(exe, [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      ...more,
      'about:blank',
    ]);
    const url = await new Promise<string>((resolve, reject) => {
      let text = '';
      const timer = setTimeout(() => reject(new Error('The browser did not start.')), 20000);
      child.stderr!.on('data', (d) => {
        text += d;
        const m = /DevTools listening on (ws:\S+)/.exec(text);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
    });
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new Browser(child, socket, profile);
  }

  send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    if (this.lost) return Promise.reject(this.lost);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  /** A page in its own context, so tests share no storage. `context` opens another tab next to an existing page instead, or in the profile itself: 'profile'. */
  async page(options: { width?: number; height?: number; before?: string; context?: string } = {}): Promise<Page> {
    const browserContextId: string | undefined = options.context === 'profile' ? undefined : options.context ?? (await this.send('Target.createBrowserContext')).browserContextId;
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page((m, p) => this.send(m, p, sessionId), () => (browserContextId ? this.send('Target.disposeBrowserContext', { browserContextId }) : this.send('Target.closeTarget', { targetId })), browserContextId, targetId);
    this.listeners.set(sessionId, (method, params) => page.onEvent(method, params));
    await Promise.all(['Page', 'Runtime', 'Network', 'DOM', 'Log'].map((d) => page.send(`${d}.enable`)));
    await page.size(options.width ?? 1440, options.height ?? 1000);
    if (options.before) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: options.before });
    return page;
  }

  async close(): Promise<void> {
    const exited = new Promise((r) => this.process.once('exit', r));
    await this.send('Browser.close').catch(() => this.process.kill());
    await Promise.race([exited, sleep(5000)]);
    rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export class Page {
  errors: string[] = [];
  requests: string[] = [];
  /** Questions of the browser itself, such as the one before leaving a page. */
  dialogs: string[] = [];
  /** The answer to them: true leaves the page. */
  leave = true;
  private loading: { done: () => void; failed: (e: Error) => void } | null = null;

  constructor(public send: (method: string, params?: Json) => Promise<Json>, public close: () => Promise<unknown>, public context = '', public target = '') {}

  onEvent(method: string, p: Json): void {
    if (method === 'Page.loadEventFired') this.loading?.done();
    if (method === 'Browser.lost') this.loading?.failed(p.error);
    if (method === 'Page.javascriptDialogOpening') {
      this.dialogs.push(p.type);
      void this.send('Page.handleJavaScriptDialog', { accept: this.leave }).catch(() => undefined);
    }
    if (method === 'Network.requestWillBeSent') this.requests.push(p.request.url);
    if (method === 'Runtime.exceptionThrown') this.errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && p.type === 'error') this.errors.push(p.args.map((a: Json) => a.value ?? a.description).join(' '));
    if (method === 'Log.entryAdded' && p.entry.level === 'error') this.errors.push(p.entry.text);
  }

  async size(width: number, height: number): Promise<void> {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    // The page answers a new size with its next picture. On a busy computer that can take longer than any fixed pause.
    await this.eval('new Promise((r) => { setTimeout(r, 3000); requestAnimationFrame(() => requestAnimationFrame(() => r())); })');
  }

  private nextLoad = () => new Promise<void>((done, failed) => (this.loading = { done, failed }));

  async goto(url: string): Promise<void> {
    await Promise.all([this.nextLoad(), this.send('Page.navigate', { url })]);
    await this.ready();
  }

  /** The app sets the page title after its key and gesture handlers are in place. */
  private ready = () => this.until(`document.querySelector('main h2') && document.title.includes('·')`);

  async reload(): Promise<void> {
    await Promise.all([this.nextLoad(), this.send('Page.reload')]);
    await this.ready();
  }

  async eval<T = unknown>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value as T;
  }

  async until(expression: string, timeoutMs = 8000): Promise<void> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      if (await this.eval<boolean>(`!!(${expression})`)) return;
      if (Date.now() > end) throw new Error(`Timed out waiting for: ${expression}`);
      await sleep(40);
    }
  }

  /** Clicks with a real mouse event at the middle of the element with this text or label. */
  async click(name: string, scope = 'body'): Promise<void> {
    const find = `(() => {
      const scopes = [...document.querySelectorAll(${JSON.stringify(scope)})];
      const all = scopes.flatMap((s) => [...s.querySelectorAll('button, a, input, [role=switch], summary')]);
      const name = (e) => (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g, ' ').trim();
      const modal = document.querySelector('dialog[open]');
      const seen = all.filter((e) => e.getClientRects().length && !e.disabled && (!modal || modal.contains(e)));
      return seen.find((e) => name(e) === ${JSON.stringify(name)}) || seen.find((e) => name(e).startsWith(${JSON.stringify(name)}));
    })()`;
    await this.until(find);
    const at = await this.eval<{ x: number; y: number; hit: boolean }>(`(() => {
      const e = ${find};
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      // Something around the button is not the button. Only a label passes a click on to its input.
      const ours = (n) => e.contains(n) || !!e.closest('label')?.contains(n);
      const say = (n) => n?.tagName ? n.tagName.toLowerCase() + ' “' + (n.getAttribute('aria-label') || n.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 40) + '”' : 'nothing';
      window.__click = { came: false, seen: [], where: () => { const n = e.getBoundingClientRect(); return (e.isConnected ? '' : 'replaced, ') + (e.disabled ? 'disabled, ' : '') + 'moved by ' + Math.round(n.x - r.x) + ', ' + Math.round(n.y - r.y) + ' px'; } };
      const mine = window.__click;
      const look = (ev) => { mine.seen.push(ev.type + ' on ' + say(ev.target)); if (ev.type === 'click' && ours(ev.target)) mine.came = true; };
      for (const t of ['mousedown', 'mouseup', 'click']) addEventListener(t, look, { capture: true, once: true });
      return { x, y, hit: !!top && ours(top) };
    })()`);
    if (!at.hit) throw new Error(`“${name}” is covered by another element.`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    }
    // A click that went elsewhere is reported here, with its reason, and not seconds later as something that never came.
    // The page may be gone after a click that leaves it; then there is nothing to ask.
    const missed = await this.eval<string | null>(`window.__click && !window.__click.came ? (window.__click.seen.join('; ') || 'no mouse event at all') + '; the button has ' + window.__click.where() : null`).catch(() => null);
    if (missed) throw new Error(`The click on “${name}” did not arrive: ${missed}`);
  }

  async press(key: string): Promise<void> {
    const special: Record<string, [string, number, string?]> = {
      ' ': ['Space', 32, ' '], Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27], Tab: ['Tab', 9],
      Home: ['Home', 36], End: ['End', 35], ArrowRight: ['ArrowRight', 39], ArrowLeft: ['ArrowLeft', 37], ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38],
    };
    const [code, keyCode, text] = special[key] ?? [`Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0), key];
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  }

  async type(text: string): Promise<void> {
    await this.send('Input.insertText', { text });
  }

  async setFile(selector: string, file: string): Promise<void> {
    const { root } = await this.send('DOM.getDocument');
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await this.send('DOM.setFileInputFiles', { nodeId, files: [file] });
  }

  async screenshot(file: string, full = false): Promise<void> {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
    writeFileSync(file, Buffer.from(data, 'base64'));
  }

  text = (selector = 'main') => this.eval<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
}
