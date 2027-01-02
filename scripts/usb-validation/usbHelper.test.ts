/** The local USB helper with a made-up Windows. */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import type { Change, Snapshot } from '../../src/hardware/windowsUsb';
import { UsbHelper, refusal } from './usbHelper';
import type { AskWindows } from './windows';

const snapshot: Snapshot = { at: '1', windows: '10', started: '', ports: [], sockets: [{ hub: 'USB\\ROOT\\1', port: 1, code: 0, state: 'nothing connected', usb: null, revision: null, outside: true, typeC: false }], devices: [], history: [], power: [], installationBlocked: false };

describe('local USB helper: who may ask', () => {
  const ask = (headers: Record<string, string>, remoteAddress = '127.0.0.1', method = 'GET') => refusal({ method, headers, socket: { remoteAddress } });
  it('answers pages of this server on this computer', () => {
    for (const host of ['localhost:3000', '127.0.0.1:4173', '[::1]:3000']) assert.equal(ask({ host, 'sec-fetch-site': 'same-origin' }), null);
    assert.equal(ask({ host: 'localhost' }, '::ffff:127.0.0.1'), null);
    assert.equal(ask({ host: 'localhost' }, '::1'), null);
  });
  it('refuses other computers, other names and other websites', () => {
    assert.ok(ask({ host: 'localhost' }, '192.168.1.20'));
    assert.ok(ask({ host: 'evil.example' }));
    assert.ok(ask({ host: 'localhost.evil.example' }));
    assert.ok(ask({}));
    assert.ok(ask({ host: 'localhost', 'sec-fetch-site': 'cross-site' }));
    assert.ok(ask({ host: 'localhost', 'sec-fetch-site': 'same-site' }));
    assert.ok(ask({ host: 'localhost' }, '127.0.0.1', 'POST'));
  });
});

describe('local USB helper: the stream', () => {
  const ends: Array<() => void> = [];
  afterEach(() => ends.splice(0).forEach((end) => end()));

  async function serve(ask: AskWindows, platform = 'win32', lingerMs = 20) {
    const helper = new UsbHelper({ ask, platform, lingerMs, settleMs: 1 });
    const server = createServer(helper.handle);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    ends.push(() => (helper.close(), server.closeAllConnections(), server.close()));
    const { port } = server.address() as AddressInfo;
    return () => {
      const lines: Array<{ kind: string } & Record<string, unknown>> = [];
      const waiting: Array<() => void> = [];
      const wake = () => waiting.splice(0).forEach((w) => w());
      let ended = false;
      const req = request({ port, host: '127.0.0.1', headers: { host: 'localhost' } }, (res) => {
        let rest = '';
        res.on('data', (d) => {
          const parts = (rest + d).split('\n');
          rest = parts.pop()!;
          lines.push(...parts.map((p) => JSON.parse(p)));
          wake();
        });
        res.on('close', () => ((ended = true), wake()));
      });
      req.on('error', () => undefined);
      req.end();
      const until = async (done: () => boolean) => {
        while (!done()) await new Promise<void>((r) => waiting.push(r));
      };
      return { lines, until, leave: () => req.destroy(), ended: () => ended };
    };
  }

  it('sends the state, every change and a fresh look after it, with one probe for all pages', async () => {
    let change: (c: Change) => void = () => {};
    let looks = 0;
    let watches = 0;
    let stop: () => void = () => {};
    const stopped = new Promise<void>((r) => (stop = r));
    const page = await serve(async (watch, onChange) => {
      if (watch) (watches++, (change = onChange!));
      else looks++;
      return { snapshot: { ...snapshot, at: String(watches + looks) }, stop };
    });
    const a = page();
    await a.until(() => a.lines.length === 1);
    assert.equal(a.lines[0].kind, 'snapshot');
    const b = page();
    await b.until(() => b.lines.length === 1);
    assert.equal(watches, 1);
    change({ at: '2', ports: ['COM7'], sockets: [{ ...snapshot.sockets[0], code: 1, state: 'connected', usb: '303A:1001' }] });
    await a.until(() => a.lines.length === 3);
    assert.deepEqual(a.lines.map((l) => l.kind), ['snapshot', 'change', 'snapshot']);
    assert.equal((a.lines[0].sockets as Array<{ hub: string }>)[0].hub, (a.lines[1].sockets as Array<{ hub: string }>)[0].hub);
    assert.equal(looks, 1);
    a.leave();
    b.leave();
    await stopped;
  });
  it('says why it cannot look, and ends', async () => {
    const other = (await serve(async () => assert.fail('not asked'), 'linux'))();
    await other.until(other.ended);
    assert.deepEqual(other.lines, [{ kind: 'unavailable', reason: 'windows-only' }]);
    const broken = (await serve(async () => Promise.reject(new Error('No PowerShell'))))();
    await broken.until(broken.ended);
    assert.deepEqual(broken.lines, [{ kind: 'unavailable', reason: 'failed', detail: 'No PowerShell' }]);
  });
  it('says so when the probe ends by itself', async () => {
    let end: () => void = () => {};
    const p = (await serve(async (_watch, _onChange, onEnd) => ((end = onEnd!), { snapshot, stop: () => {} })))();
    await p.until(() => p.lines.length === 1);
    end();
    await p.until(p.ended);
    assert.equal(p.lines.at(-1)!.kind, 'unavailable');
  });
});
