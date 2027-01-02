import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EogEngine } from '../engine/engine';
import { DEFAULT_SIMULATION_CONFIG } from '../utils/eogSimulator';
import { RawFrame, SourceDescriptor } from '../engine/types';
import { SignalView, inputName, measureBetween } from './signalView';

const BOARD: SourceDescriptor = {
  kind: 'LIVE',
  label: 'Test board',
  sampleRateHz: 500,
  unit: 'counts',
  offset: 2048,
  rails: { min: 0, max: 4095 },
  channels: { horizontal: 2, vertical: 0, invertHorizontal: false, invertVertical: false },
};

/** An engine that listens to a board with six inputs. Input c always holds 100·c, except for what `more` adds. */
function board(more: (c: number, n: number) => number = () => 0) {
  const engine = new EogEngine();
  const push = engine.useLive(BOARD);
  let n = 0;
  const send = (count: number, skip = 0) => {
    n += skip;
    const frames: RawFrame[] = Array.from({ length: count }, () => {
      const inputs = Array.from({ length: 6 }, (_, c) => 2048 + 100 * c + more(c, n));
      const frame = { timeMs: n * 2, h: inputs[2], v: inputs[0], inputs };
      n++;
      return frame;
    });
    push(frames);
  };
  return { engine, send, view: new SignalView(engine) };
}

describe('signal view', () => {
  it('holds every input of a board as it was received, and starts anew with another source', () => {
    const { engine, send, view } = board();
    send(100);
    const { history, source } = view.look();
    assert.equal(history.channelCount, 6);
    assert.equal(history.length, 100);
    for (let c = 0; c < 6; c++) assert.equal(history.valueAt(c, 57), 2048 + 100 * c);
    assert.equal(history.timeAt(57), 114);
    assert.deepEqual([0, 1, 2].map((i) => inputName(source, i).role), ['Vertical', null, 'Horizontal']);
    engine.useSimulator();
    for (let i = 0; i < 10; i++) engine.tick(20);
    assert.equal(view.look().history.channelCount, 2);
    assert.equal(view.look().source.kind, 'SIMULATED');
  });

  it('stops the picture and not the source', () => {
    const { send, view, engine } = board();
    send(500);
    view.pause();
    const stopped = view.look();
    send(500);
    assert.equal(view.look().history.end, 500);
    assert.equal(view.look().endMs, stopped.endMs);
    assert.equal(engine.history.end, 1000, 'the source went on');
    view.goLive();
    assert.equal(view.look().history.end, 1000, 'and nothing was lost');
    assert.equal(view.look().endMs, 999 * 2);
  });

  it('goes back and forward by whole windows and never leaves what is held', () => {
    const { send, view } = board();
    view.set({ seconds: 2 });
    send(2500); // 5 s
    view.step(-1);
    assert.equal(view.get().paused, true);
    assert.equal(view.get().backMs, 2000);
    view.step(-1);
    assert.equal(view.get().backMs, 4998 - 2000, 'the oldest window begins at the first sample');
    view.step(1);
    view.step(1);
    assert.equal(view.get().backMs, 0);
    assert.equal(view.get().paused, true, 'the end of a stopped picture is not live');
  });

  it('clears the picture without touching the samples', () => {
    const { send, view, engine } = board();
    send(1000);
    view.clear();
    assert.equal(view.furthestBackMs(), 0);
    assert.equal(engine.history.length, 1000);
    const { fromMs } = view.look();
    assert.ok(fromMs > 1998 && fromMs < 2000);
    send(2000);
    view.set({ seconds: 1 });
    assert.ok(Math.abs(view.furthestBackMs() - 3000) < 5, `${view.furthestBackMs()}`);
  });

  it('filters one input or all of them, and leaves the received values alone', () => {
    const { send, view } = board((_, n) => Math.round(200 * Math.sin((2 * Math.PI * 50 * n) / 500)));
    send(3000);
    // Ten samples per wave miss its tip: 2 · 200 · sin 72° = 380.
    const swing = (input: number, raw = false) => {
      const { filtered, history } = view.look();
      const values = Array.from({ length: 500 }, (_, i) => (raw ? history : filtered).valueAt(input, 2500 + i));
      return Math.max(...values) - Math.min(...values);
    };
    assert.ok(swing(1) < 2, 'the hum is gone');
    view.setFilter(1, { enabled: false });
    assert.ok(swing(1) > 375, 'switched off for one input');
    assert.ok(swing(3) < 2, 'and not for another');
    view.setFilter('all', { enabled: false });
    assert.ok(swing(3) > 375);
    assert.ok(swing(3, true) > 375);
    assert.equal(view.filterOf(9).enabled, false, 'also for inputs that another source may bring');
    view.resetFilters();
    assert.ok(swing(1) < 2 && swing(3) < 2);
    assert.deepEqual(view.filterOf(5), view.standard);
  });

  it('takes the mains frequency from the settings, also when it changes later', () => {
    const engine = new EogEngine();
    const view = new SignalView(engine);
    engine.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, powerlineHz: 50 });
    for (let i = 0; i < 20; i++) engine.tick(20);
    assert.equal(view.look().filtered.filters[0].notchHz, 50);
    engine.setSimulation({ ...DEFAULT_SIMULATION_CONFIG, powerlineHz: 60 });
    for (let i = 0; i < 20; i++) engine.tick(20);
    const { filtered } = view.look();
    assert.equal(filtered.filters[0].notchHz, 60);
    assert.equal(view.look().filtered, filtered, 'built once, not for every picture');
  });

  it('changes nothing about what the engine recognises', () => {
    const outcome = (watched: boolean) => {
      const engine = new EogEngine();
      const push = engine.useLive(BOARD);
      const view = new SignalView(engine);
      for (let n = 0; n < 4000; ) {
        const frames: RawFrame[] = Array.from({ length: 10 }, () => {
          const h = 300 * Math.max(0, Math.sin(((n % 1500) / 250) * Math.PI)) * Number(n % 1500 < 250);
          const frame = { timeMs: n * 2, h: 2048 + h, v: 2048 + Math.sin(n / 30), inputs: [2048, 2048, 2048 + h] };
          n++;
          return watched ? frame : { timeMs: frame.timeMs, h: frame.h, v: frame.v };
        });
        push(frames);
        if (watched) {
          view.setFilter('all', { band: n % 200 ? 'emg' : 'eog' });
          view.look();
          if (n === 2000) view.pause();
        }
      }
      const s = engine.getSnapshot();
      return { log: s.log.map((e) => [e.gesture, e.timeMs]), quality: s.quality };
    };
    const plain = outcome(false);
    assert.ok(plain.log.length > 0, 'something was recognised');
    assert.deepEqual(outcome(true), plain);
  });

  it('moves a stopped picture to any moment that is held, and no further', () => {
    const { send, view, engine } = board();
    send(10_000); // 20 s
    view.set({ seconds: 2 });
    view.showUntil(9000);
    assert.equal(view.get().paused, true, 'looking back stops the picture');
    assert.equal(view.look().endMs, 9000);
    send(500);
    assert.equal(view.look().endMs, 9000, 'and it stays while samples arrive');
    assert.equal(engine.history.end, 10_500);
    view.showUntil(-5000);
    assert.equal(view.look().endMs, 2000, 'the oldest window');
    view.showUntil(1e9);
    assert.equal(view.look().endMs, 19_998, 'the moment it was stopped');
  });

  it('measures between two samples of a stopped picture', () => {
    const { send, view } = board((c, n) => (c === 1 ? n % 10 : 0));
    send(5000);
    view.measure(true);
    const state = view.get();
    assert.equal(state.paused, true);
    assert.ok(state.marks![0] < state.marks![1]);
    view.setMark(0, 1000.9);
    view.setMark(1, 1017.2);
    assert.deepEqual(view.get().marks, [1000, 1018], 'markers stand on samples, 2 ms apart from each other');
    const m = measureBetween(view.look(), view.get().marks!, 1, 'raw');
    assert.deepEqual([m.a, m.b], [2148, 2157]);
    assert.equal(m.numbers!.samples, 10);
    assert.equal(m.numbers!.peakToPeak, 9);
    assert.equal(m.numbers!.mean, 2152.5);
    view.setMark(1, 0);
    assert.equal(measureBetween(view.look(), view.get().marks!, 1, 'raw').numbers!.samples, 501, 'the order of the markers does not matter');
    view.setMark(1, 1e9);
    assert.equal(view.get().marks![1], 9998);
    view.goLive();
    assert.equal(view.get().marks, null, 'a moving picture has no markers');
  });
});
