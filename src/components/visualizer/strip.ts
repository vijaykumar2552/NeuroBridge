import type { SignalHistory } from '../../dsp/signalHistory';
import type { PipelineSample } from '../../engine/types';
import { Pen, Tracer } from './trace';

export type StripLine = 'h' | 'v' | 'rawH' | 'rawV' | 'baseH' | 'baseV';
/** A path of the browser, or a stand-in for it in a test. */
export interface StripPath extends Pen {
  addPath(path: StripPath, at: { a: number; d: number; e: number; f: number }): void;
}

/**
 * A stretch of signal whose lines are kept while it travels over the screen, like paper in a recorder. A new sample is
 * added to the end of each line; the thousands before it are only moved. Every line holds the samples as they are:
 * across in pixels since the beginning of the strip, upwards in units of the signal.
 */
export class Strip<P extends StripPath> {
  readonly samples: PipelineSample[] = [];
  /** Whether something is missing before the sample of the same number. */
  readonly breaks: boolean[] = [];
  private readonly lines = new Map<StripLine, { path: P; tracer: Tracer }>();
  private seen = 0;

  constructor(
    readonly msPerPx: number,
    private readonly history: SignalHistory,
    private readonly newPath: () => P
  ) {}

  get startMs(): number {
    return this.samples[0]?.timeMs ?? 0;
  }

  add(samples: PipelineSample[]): void {
    const { history } = this;
    for (const s of samples) {
      const before = this.samples[this.samples.length - 1];
      // Missing samples by the time stamps, and silences that only the history knows.
      let isBreak = false;
      if (before) {
        this.seen = Math.max(this.seen, history.first);
        while (this.seen < history.end && history.timeAt(this.seen) < s.timeMs) this.seen += 1;
        const silent = this.seen < history.end && history.timeAt(this.seen) === s.timeMs && history.isUnknownPauseBefore(this.seen);
        isBreak = silent || s.timeMs - before.timeMs > 1.5 * history.periodMs;
      } else this.seen = history.at(s.timeMs);
      this.samples.push(s);
      this.breaks.push(isBreak);
      for (const [key, line] of this.lines) line.tracer.add((s.timeMs - this.startMs) / this.msPerPx, s[key], isBreak);
    }
  }

  /**
   * Adds what arrived since the last time. False when the strip cannot go on, because its last sample is not among
   * `recent`: the signal was replaced by another one, or too much time has passed.
   */
  follow(recent: PipelineSample[]): boolean {
    const last = this.samples[this.samples.length - 1];
    const at = last ? recent.lastIndexOf(last) : -1;
    if (at < 0) return false;
    this.add(recent.slice(at + 1));
    return true;
  }

  /** One line on the screen: `left` is the place of the first sample, `up` the pixels per unit, `zero` the height of 0. */
  line(key: StripLine, left: number, up: number, zero: number): P {
    let line = this.lines.get(key);
    if (!line) {
      const path = this.newPath();
      const tracer = new Tracer(path, this.history.periodMs / this.msPerPx);
      this.samples.forEach((s, i) => tracer.add((s.timeMs - this.startMs) / this.msPerPx, s[key], this.breaks[i]));
      this.lines.set(key, (line = { path, tracer }));
    }
    const out = this.newPath();
    out.addPath(line.path, { a: 1, d: -up, e: left, f: zero });
    line.tracer.rest({ moveTo: (x, v) => out.moveTo(left + x, zero - v * up), lineTo: (x, v) => out.lineTo(left + x, zero - v * up) });
    return out;
  }
}

/** Keeps the strip that fits to what is to be seen, and begins a new one only when it must. */
export class StripFeed<P extends StripPath> {
  private strip: Strip<P> | null = null;
  private of: unknown = null;
  private end = 0;

  constructor(private readonly newPath: () => P) {}

  /** `recent` gives the newest samples of the running signal. `held` is the signal of a stopped picture. */
  follow(history: SignalHistory, windowMs: number, msPerPx: number, recent: (ms: number) => PipelineSample[], held: PipelineSample[] | null = null): Strip<P> {
    const of = held ?? history;
    const arrivedMs = Math.max(0, history.end - this.end) * history.periodMs;
    this.end = history.end;
    const old = this.strip;
    if (old && old.msPerPx === msPerPx && this.of === of) {
      if (held) return old;
      // What has left the picture is thrown away from time to time, with all the rest of the strip.
      if (arrivedMs < windowMs && old.follow(recent(arrivedMs)) && old.samples[old.samples.length - 1].timeMs - old.startMs <= windowMs * 1.1 + 100) return old;
    }
    const strip = new Strip(msPerPx, history, this.newPath);
    strip.add(held ?? recent(windowMs + 100));
    this.strip = strip;
    this.of = of;
    return strip;
  }
}
