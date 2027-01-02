import { EngineMarker, EogEngine } from '../engine/engine';
import { SessionInsight } from '../engine/insight';
import { SourceDescriptor } from '../engine/types';
import { ChannelNumbers, numbersOf } from './channelCheck';
import { DisplayFilter, EOG_FILTER, FilteredHistory } from './displayFilter';
import { MeasuredRate, SignalHistory, rateForAnalysis } from './signalHistory';

export const TIME_WINDOWS = [1, 2, 3, 5, 10] as const;
/** `both`: one picture below the other. `combined`: both lines in the same picture. */
export type Shown = 'raw' | 'filtered' | 'both' | 'combined';

export interface ViewState {
  seconds: (typeof TIME_WINDOWS)[number];
  /** 1 to 10: enlarges the vertical scale. */
  zoom: number;
  /** Half the height of a lane in signal units. `auto` fits each lane to its own signal. */
  range: number | 'auto';
  shown: Shown;
  /** Inputs that are hidden, counted from 0. */
  hidden: number[];
  /** The picture is stopped. The source is not. */
  paused: boolean;
  /** How far a stopped picture lies before the moment it was stopped. */
  backMs: number;
  /** Two moments to measure between, on the clock of the signal. Only for a stopped picture. */
  marks: readonly [number, number] | null;
  /** Input chosen for the frequency analysis. */
  channel: number;
  /** Filters chosen for all inputs, also for those another source may bring. Null: the standard ones. */
  common: DisplayFilter | null;
  /** What differs from them for single inputs. */
  filters: Array<DisplayFilter | undefined>;
}

export interface Look {
  source: SourceDescriptor;
  history: SignalHistory;
  filtered: FilteredHistory;
  rate: { hz: number; from: 'nominal' | 'measured' };
  /** Time of the right edge, and the oldest time that may be shown. */
  endMs: number;
  fromMs: number;
  /** What was found in this signal, and the moments a person marked in it. */
  insight: SessionInsight;
  notes: readonly EngineMarker[];
}

export interface InputName {
  /** Short, as printed on the board. */
  id: string;
  role: string | null;
}

/** What an input is called, from the source itself and never from an assumed number of channels. */
export function inputName(source: SourceDescriptor, input: number): InputName {
  if (!source.channels) return { id: `CH${input + 1}`, role: input === 0 ? 'Horizontal' : input === 1 ? 'Vertical' : null };
  const { horizontal, vertical } = source.channels;
  return { id: `CH${input + 1}`, role: input === horizontal ? 'Horizontal' : input === vertical ? 'Vertical' : null };
}

/**
 * How the visualizers look at the signal. It lives beside the screens, so that waveforms and spectrum show the
 * same moment, the same filters and the same input. Stopping it stops the picture only: the engine keeps
 * receiving, recognising and recording.
 */
export class SignalView {
  private state: ViewState = { seconds: 5, zoom: 1, range: 'auto', shown: 'both', hidden: [], paused: false, backMs: 0, marks: null, channel: 0, common: null, filters: [] };
  private listeners = new Set<() => void>();
  private live: FilteredHistory | null = null;
  private stopped: (Pick<Look, 'source' | 'filtered' | 'rate' | 'insight' | 'notes'>) | null = null;
  /** Right edge of the waveform as it was drawn last, so that what stands below it moves with it. */
  drawn: { history: SignalHistory; endMs: number } | null = null;
  /** Older samples than this are not shown, for a history that was cleared. */
  private floors = new WeakMap<SignalHistory, number>();

  private usual: DisplayFilter = EOG_FILTER;

  constructor(private readonly engine: EogEngine) {}

  /** For eye movements, with the mains frequency from the settings. The same object as long as that stays. */
  get standard(): DisplayFilter {
    const { notchHz } = this.engine.filters;
    if (this.usual.notchHz !== notchHz) this.usual = { ...EOG_FILTER, notchHz };
    return this.usual;
  }

  subscribe = (run: () => void): (() => void) => {
    this.listeners.add(run);
    return () => this.listeners.delete(run);
  };
  get = (): ViewState => this.state;
  set(patch: Partial<Omit<ViewState, 'paused' | 'backMs' | 'marks'>>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((run) => run());
  }

  filterOf(input: number): DisplayFilter {
    return this.state.filters[input] ?? this.state.common ?? this.standard;
  }

  /** For one input, or for all of them. The memory of the filters is built up again from the oldest sample held. */
  setFilter(input: number | 'all', patch: Partial<DisplayFilter>): void {
    const { common, filters } = this.state;
    if (input === 'all') this.set({ common: { ...(common ?? this.standard), ...patch }, filters: filters.map((f) => f && { ...f, ...patch }) });
    else this.set({ filters: Array.from({ length: Math.max(filters.length, input + 1) }, (_, c) => (c === input ? { ...this.filterOf(c), ...patch } : filters[c])) });
  }
  resetFilters(): void {
    this.set({ common: null, filters: [] });
  }

  pause(): void {
    if (this.stopped) return;
    const look = this.look();
    const copy = look.history.clone();
    this.stopped = { source: look.source, filtered: look.filtered.cloneOn(copy), rate: look.rate, insight: look.insight, notes: look.notes };
    this.floors.set(copy, this.floorOf(look.history));
    this.state = { ...this.state, paused: true, backMs: 0 };
    this.listeners.forEach((run) => run());
  }

  goLive(): void {
    this.stopped = null;
    this.state = { ...this.state, paused: false, backMs: 0, marks: null };
    this.listeners.forEach((run) => run());
  }

  /** One window back (−1) or forward (+1). Going back stops the picture first. */
  step(direction: -1 | 1): void {
    if (direction < 0) this.pause();
    if (!this.stopped) return;
    const { backMs, seconds } = this.state;
    this.state = { ...this.state, backMs: Math.min(this.furthestBackMs(), Math.max(0, backMs - direction * seconds * 1000)) };
    this.listeners.forEach((run) => run());
  }

  /** Puts the right edge of the picture at this moment, or as near to it as there are samples. Stops it first. */
  showUntil(endMs: number): void {
    this.pause();
    const { history } = this.look();
    if (!history.length) return;
    const backMs = Math.min(this.furthestBackMs(), Math.max(0, history.timeAt(history.end - 1) - endMs));
    if (backMs === this.state.backMs) return;
    this.state = { ...this.state, backMs };
    this.listeners.forEach((run) => run());
  }

  /** Two markers, at a third and two thirds of the picture, which stops for it. */
  measure(on: boolean): void {
    if (on) this.pause();
    const { endMs } = this.look();
    const windowMs = this.state.seconds * 1000;
    this.state = { ...this.state, marks: on ? [this.sampleTime(endMs - (windowMs * 2) / 3), this.sampleTime(endMs - windowMs / 3)] : null };
    this.listeners.forEach((run) => run());
  }

  setMark(which: 0 | 1, timeMs: number): void {
    const { marks } = this.state;
    const at = this.sampleTime(timeMs);
    if (!marks || marks[which] === at) return;
    this.state = { ...this.state, marks: which === 0 ? [at, marks[1]] : [marks[0], at] };
    this.listeners.forEach((run) => run());
  }

  /** Time of the nearest sample that may be shown. A marker never stands between two samples. */
  private sampleTime(timeMs: number): number {
    const { history, fromMs } = this.look();
    if (!history.length) return timeMs;
    const first = Math.min(history.end - 1, history.at(fromMs));
    const n = Math.min(history.end - 1, Math.max(first, history.at(timeMs)));
    return n > first && timeMs - history.timeAt(n - 1) < history.timeAt(n) - timeMs ? history.timeAt(n - 1) : history.timeAt(n);
  }

  /** How far back a stopped picture can go without leaving what is held. */
  furthestBackMs(): number {
    const { history } = this.look();
    if (history.length === 0) return 0;
    const newest = history.timeAt(history.end - 1);
    return Math.max(0, newest - Math.max(this.floorOf(history), history.timeAt(history.first)) - this.state.seconds * 1000);
  }

  /** Empties the picture. Samples of a running recording are kept elsewhere and are not touched. */
  clear(): void {
    this.goLive();
    const { history } = this.look();
    if (history.length) this.floors.set(history, history.timeAt(history.end - 1) + history.periodMs / 2);
    this.listeners.forEach((run) => run());
  }

  private floorOf(history: SignalHistory): number {
    return this.floors.get(history) ?? -Infinity;
  }

  measured(): MeasuredRate | null {
    return this.engine.clockRate();
  }

  /** Everything needed to draw or calculate right now. Brings the filtered values up to date. */
  look(): Look {
    const source = this.stopped?.source ?? this.engine.getSnapshot().source;
    const history = this.stopped?.filtered.history ?? this.engine.history;
    const rate = this.stopped?.rate ?? rateForAnalysis(source.sampleRateHz, this.engine.clockRate());
    const wanted = Array.from({ length: history.channelCount }, (_, c) => this.filterOf(c));
    const held = this.stopped?.filtered ?? this.live;
    let filtered = held;
    if (!held || held.history !== history || held.rateHz !== rate.hz || held.filters.length !== wanted.length || held.filters.some((f, c) => f !== wanted[c])) {
      filtered = new FilteredHistory(history, wanted, rate.hz);
      if (this.stopped) this.stopped = { ...this.stopped, filtered };
      else this.live = filtered;
    }
    filtered!.follow();
    const newest = history.length ? history.timeAt(history.end - 1) : 0;
    return { source, history, filtered: filtered!, rate, endMs: newest - (this.stopped ? this.state.backMs : 0), fromMs: this.floorOf(history), insight: this.stopped?.insight ?? this.engine.insight, notes: this.stopped?.notes ?? this.engine.notes };
  }
}

export interface Measured {
  /** Values at the two markers. NaN when the source delivered no number there. */
  a: number;
  b: number;
  /** All samples from the earlier marker to the later one, both included. */
  numbers: ChannelNumbers | null;
}

/** What lies between two moments on one input. */
export function measureBetween({ history, filtered }: Look, marks: readonly [number, number], input: number, kind: 'raw' | 'filtered'): Measured {
  const valueAt = (n: number) => (kind === 'raw' ? history.valueAt(input, n) : filtered.valueAt(input, n));
  const at = marks.map((t) => Math.min(history.end - 1, history.at(t)));
  const [from, to] = [Math.min(...at), Math.max(...at) + 1];
  return { a: valueAt(at[0]), b: valueAt(at[1]), numbers: numbersOf(Float64Array.from({ length: to - from }, (_, i) => valueAt(from + i))) };
}
