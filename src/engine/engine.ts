import type { ChannelRouting } from '../device/npgLiteProtocol';
import {
  ActiveEogPulse,
  DEFAULT_SIMULATION_CONFIG,
  EVENT_DURATIONS_MS,
  EVENT_SHORT_LABELS,
  EogEventType,
  EogSample,
  SimulationConfig,
  generateEogSample,
} from '../utils/eogSimulator';
import { SILENCE_MS } from '../utils/diagnostics';
import { ActiveCalibration, DEFAULT_CALIBRATION, calibrationProblems, sameChannels } from './calibration';
import { canControl } from './commandGate';
import { SHAPE_BEFORE_MS, SessionInsight } from './insight';
import { GatedEvent, SignalPipeline } from './pipeline';
import { EMPTY_QUALITY, SILENT_QUALITY } from './quality';
import {
  PAUSE_MARK,
  RecordingMarker,
  SignalRecording,
  isPauseMark,
  missingMark,
  recordingSource,
  toRecordedFrame,
} from './recording';
import { MeasuredRate, RateMeter, SignalHistory } from '../dsp/signalHistory';
import { SIMULATOR_SOURCE, filtersFor } from './scenarios';
import {
  DEFAULT_FILTER_SETTINGS,
  FilterSettings,
  GestureCommand,
  PipelineSample,
  QualityReport,
  RawFrame,
  SourceDescriptor,
} from './types';

export interface EngineLogEntry {
  id: number;
  wallTime: number;
  timeMs: number;
  gesture: GatedEvent['result']['gesture'];
  confidence: number;
  allowed: boolean;
  /** Why the gesture did or did not become a command. */
  note: string;
}

export interface EngineMarker extends RecordingMarker {
  id: number;
  /** `note`: written by a person. */
  kind: 'injected' | 'command' | 'held' | 'note';
}

export interface EngineSnapshot {
  source: SourceDescriptor;
  running: boolean;
  armed: boolean;
  quality: QualityReport;
  /** The device is connected but has sent nothing for `SILENCE_MS`. Eye movements have no effect until it does. */
  silent: boolean;
  calibration: ActiveCalibration;
  calibrationProblems: string[];
  last: EngineLogEntry | null;
  log: EngineLogEntry[];
  commandCount: number;
  heldCount: number;
  recording: { elapsedMs: number; samples: number } | null;
  replay: { positionMs: number; durationMs: number; finished: boolean } | null;
  capturing: boolean;
  /** Samples per second actually arriving, measured over wall-clock time. Live source only. */
  measuredRateHz: number | null;
}

export const DISCONNECTED_SOURCE: SourceDescriptor = {
  kind: 'DISCONNECTED',
  label: 'No source',
  unit: 'uV',
  sampleRateHz: 250,
  offset: 0,
  rails: null,
};

/** 10 minutes, so a forgotten recording cannot fill the memory. */
export const MAX_RECORDING_MS = 10 * 60 * 1000;
const NOTIFY_INTERVAL_MS = 160;
const WARM_UP_MS = 2500;

export interface CommandInfo {
  /**
   * Real time since the eye movement began, including the time its data was late. A blink is
   * only certain once a second one can be ruled out, so a moving highlight may have moved on.
   */
  ageMs: number;
}

export type CommandHandler = (command: GestureCommand, info: CommandInfo) => boolean | void;

/**
 * Owns the active signal source and the pipeline, independent of any screen.
 *
 * The host calls `tick(elapsedMs)` regularly. Simulated and recorded sources
 * advance by that time; a live source pushes its own frames.
 */
export class EogEngine {
  private pipeline: SignalPipeline;
  private simConfig: SimulationConfig = DEFAULT_SIMULATION_CONFIG;
  private calibration: ActiveCalibration = DEFAULT_CALIBRATION;
  private cooldownMs = 300;
  private running = true;
  /** Changes with every new source, so that late data of an earlier one is recognised. */
  private sourceId = 0;
  private armed = true;
  private simTimeMs = 0;
  private nextSampleIndex = 0;
  private pulses: ActiveEogPulse[] = [];
  private nextId = 1;
  private replayOf: SignalRecording | null = null;
  private replayIndex = 0;
  private replayTimeMs = 0;
  /** Times of the recording after a pause of unknown length. Its filters start again there, as they did then. */
  private replayPauses = new Set<number>();
  private recorder: { frames: SignalRecording['frames']; markers: RecordingMarker[]; startedAt: number; filters: FilterSettings; channels?: ChannelRouting } | null = null;
  private capture: { untilMs: number; fromMs: number; samples: EogSample[]; resolve: (s: EogSample[] | null) => void } | null = null;
  private handlers: CommandHandler[] = [];
  private listeners = new Set<() => void>();
  private sinceNotifyMs = 0;
  private log: EngineLogEntry[] = [];
  private commandCount = 0;
  private heldCount = 0;
  private liveArrivals: Array<{ at: number; count: number }> = [];
  /** Time without a sample from the live device, by the clock of `tick`. */
  private silentMs = 0;
  private snapshot: EngineSnapshot;
  /** All inputs of the active source as received, for looking at them. A new source starts a new one. */
  history = new SignalHistory(SIMULATOR_SOURCE.sampleRateHz);
  /** What was found and decided since the source began, for looking at it. A new source starts a new one. */
  insight = new SessionInsight();
  private meter = new RateMeter(SIMULATOR_SOURCE.sampleRateHz);
  /** True while the app reacts to an eye command. Tells eye input from mouse and keyboard. */
  dispatching = false;
  /** Newest last. Read directly by the waveform canvas. */
  markers: EngineMarker[] = [];
  /** Moments marked by a person, newest last. */
  notes: readonly EngineMarker[] = [];
  /** Called when a recording reaches its maximum length. */
  onRecordingLimit: (() => void) | null = null;
  /** Receives a recording that ended because its source did, so that it is not lost. */
  onRecordingCut: ((recording: SignalRecording) => void) | null = null;
  /**
   * Called often while a recording runs, for saving it meanwhile: by the clock, and whenever a device
   * delivers. A browser slows the clock of a background tab, but not the arrival of data.
   */
  onRecordingProgress: (() => void) | null = null;

  constructor() {
    this.pipeline = this.createPipeline(SIMULATOR_SOURCE);
    this.warmUp();
    this.snapshot = this.buildSnapshot();
  }

  // --- State for the interface -------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): EngineSnapshot => this.snapshot;

  /** Samples for drawing, oldest first. */
  recent(durationMs: number): PipelineSample[] {
    return this.pipeline.recent(durationMs);
  }

  /** A movement is being watched right now and not decided yet. */
  get moving(): boolean {
    return this.pipeline.moving;
  }

  /** Markers of the recording that is being replayed, on the clock of its signal. */
  get replayMarks(): readonly RecordingMarker[] {
    return this.replayOf?.markers ?? [];
  }

  /** How fast the time stamps of the live device run against the clock of this computer. */
  clockRate(): MeasuredRate | null {
    return this.pipeline.source.kind === 'LIVE' ? this.meter.read() : null;
  }

  // --- Configuration -----------------------------------------------------------

  /**
   * Settings of the simulator, and of the mains filter for every source. While
   * `configurationLocked`, the mains filter stays as it is and only the rest is taken over.
   * Returns false in that case.
   */
  setSimulation(config: SimulationConfig): boolean {
    const previous = filtersFor(this.simConfig);
    const { notchFilterEnabled, powerlineHz } = this.simConfig;
    this.simConfig = this.configurationLocked ? { ...config, notchFilterEnabled, powerlineHz } : config;
    const next = filtersFor(this.simConfig);
    if (previous.notchEnabled !== next.notchEnabled || previous.notchHz !== next.notchHz) {
      this.rebuild(this.pipeline.source);
    }
    return this.simConfig.notchFilterEnabled === config.notchFilterEnabled && this.simConfig.powerlineHz === config.powerlineHz;
  }

  setCalibration(calibration: ActiveCalibration): void {
    if (calibration === this.calibration) return;
    this.calibration = calibration;
    this.pipeline.setCalibration(calibration);
    this.notify();
  }

  setCooldown(ms: number): void {
    this.cooldownMs = ms;
    this.pipeline.cooldownMs = ms;
  }

  /** Eye control on or off. Off means gestures are recognised but never act. */
  setArmed(armed: boolean): void {
    this.armed = armed && canControl(this.pipeline.source);
    this.pipeline.armed = this.armed;
    this.notify();
  }

  /** Pauses the simulator or a replay. A live device cannot be paused, only disconnected. */
  setRunning(running: boolean): void {
    this.running = running;
    this.notify();
  }

  get filters(): FilterSettings {
    return this.pipeline.filters;
  }

  // --- Sources -----------------------------------------------------------------

  useSimulator(): void {
    this.switchTo(SIMULATOR_SOURCE);
    this.warmUp();
    this.armed = true;
    this.pipeline.armed = true;
    this.notify();
  }

  useRecording(recording: SignalRecording): void {
    this.switchTo(recordingSource(recording));
    this.replayOf = recording;
    this.replayTimeMs = recording.frames[0].timeMs;
    this.replayPauses = new Set(recording.markers.filter((m) => isPauseMark(m.label)).map((m) => m.timeMs));
    this.notify();
  }

  /** Starts a live source. Eye control always starts switched off. */
  useLive(source: Omit<SourceDescriptor, 'kind'>): (frames: RawFrame[]) => void {
    this.switchTo({ ...source, kind: 'LIVE' });
    const id = this.sourceId;
    this.notify();
    return (frames) => {
      // Late packets from a previous connection must not reach a newer source.
      if (this.sourceId !== id) return;
      this.liveArrivals.push({ at: Date.now(), count: frames.length });
      this.silentMs = 0;
      for (const f of frames) this.accept(f);
      if (frames.length > 0) this.meter.add(Date.now(), frames[frames.length - 1].timeMs);
      if (this.recorder) this.onRecordingProgress?.();
    };
  }

  /**
   * Tells the engine that the inputs of the live device are used differently from now on.
   * What was measured before does not continue in the new signals, so processing starts afresh,
   * and a calibration made with other channels no longer fits.
   *
   * Returns false, and changes nothing, while `configurationLocked`. The caller must then keep
   * delivering samples as before.
   */
  setChannels(channels: ChannelRouting): boolean {
    const { source } = this.pipeline;
    if (source.kind === 'LIVE' && source.channels && sameChannels(source.channels, channels)) return true;
    if (this.configurationLocked) return false;
    if (source.kind === 'LIVE') this.rebuild({ ...source, channels });
    return true;
  }

  /**
   * One recording holds one choice of channels, directions and mains filter, so none may change while it runs.
   * This is the only place that decides it; everything that could change them asks here.
   */
  get configurationLocked(): boolean {
    return this.recorder !== null;
  }

  disconnect(): void {
    this.switchTo(DISCONNECTED_SOURCE);
    this.notify();
  }

  // --- Time ---------------------------------------------------------------------

  /** Advances by real elapsed time. Long pauses (a sleeping laptop) are skipped, not replayed. */
  tick(elapsedMs: number): void {
    const dt = Math.min(Math.max(0, elapsedMs), 1000);
    const kind = this.pipeline.source.kind;
    if (this.running && kind === 'SIMULATED') this.advanceSimulator(dt * this.simConfig.speed);
    if (this.running && kind === 'RECORDED') this.advanceReplay(dt);
    if (kind === 'LIVE') this.silentMs += dt;
    this.sinceNotifyMs += dt;
    if (this.sinceNotifyMs >= NOTIFY_INTERVAL_MS) this.notify();
    if (this.recorder) this.onRecordingProgress?.();
  }

  // --- Simulated gestures --------------------------------------------------------

  /** Adds a synthetic eye movement to the simulator. Refused for every other source. */
  inject(type: EogEventType): boolean {
    if (this.pipeline.source.kind !== 'SIMULATED' || !this.running) return false;
    // Gestures wait for each other, otherwise two would merge into an unclear one.
    const last = this.pulses[this.pulses.length - 1];
    const start = Math.max(this.simTimeMs + 20, last ? last.startTimeMs + last.durationMs + 350 : 0);
    if (start - this.simTimeMs > 4000) return false;
    const id = this.nextId++;
    this.pulses.push({ id, type, startTimeMs: start, durationMs: EVENT_DURATIONS_MS[type] });
    this.addMarker({ id, timeMs: start, label: EVENT_SHORT_LABELS[type], kind: 'injected' });
    this.insight.asked(type, start);
    return true;
  }

  /**
   * Marks the newest sample with a few words, for finding the moment again. A running recording gets the same words
   * among its markers, which have always been free text. Null while there is no signal to mark.
   */
  note(text: string): EngineMarker | null {
    const last = this.pipeline.buffer.last();
    // Several markers of one sample share a cell in the file, divided by a semicolon.
    const label = text.replace(/[\s;]+/g, ' ').trim().slice(0, 60);
    if (!last || !label || this.pipeline.source.kind === 'DISCONNECTED') return null;
    const marker: EngineMarker = { id: this.nextId++, timeMs: last.timeMs, label, kind: 'note' };
    this.addMarker(marker);
    this.notes = [...this.notes.slice(-99), marker];
    this.notify();
    return marker;
  }

  // --- Commands ------------------------------------------------------------------

  /**
   * The newest handler is asked first. Returning `false` passes the command on.
   * A `fallback` handler is always asked last, whenever it was registered.
   */
  onCommand(handler: CommandHandler, options: { fallback?: boolean } = {}): () => void {
    if (options.fallback) this.handlers.unshift(handler);
    else this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  // --- Calibration capture ---------------------------------------------------------

  /**
   * Collects filtered samples from the active source for one calibration stage.
   * Resolves with null when the source changes, the capture is cancelled, or the source may not be calibrated.
   */
  captureStage(durationMs: number, event?: EogEventType): Promise<EogSample[] | null> {
    this.cancelCapture();
    const kind = this.pipeline.source.kind;
    if (!canControl(this.pipeline.source)) return Promise.resolve(null);
    if (kind === 'SIMULATED' && !this.running) return Promise.resolve(null);
    const now = this.pipeline.buffer.last()?.timeMs ?? 0;
    if (kind === 'SIMULATED' && event) {
      this.pulses = this.pulses.filter((p) => p.startTimeMs <= this.simTimeMs);
      const id = this.nextId++;
      const start = now + 400;
      this.pulses.push({ id, type: event, startTimeMs: start, durationMs: EVENT_DURATIONS_MS[event] });
      this.addMarker({ id, timeMs: start, label: EVENT_SHORT_LABELS[event], kind: 'injected' });
    }
    return new Promise((resolve) => {
      this.capture = { fromMs: now, untilMs: now + durationMs, samples: [], resolve };
      this.notify();
    });
  }

  cancelCapture(): void {
    const c = this.capture;
    this.capture = null;
    c?.resolve(null);
  }

  // --- Recording -------------------------------------------------------------------

  startRecording(): boolean {
    const kind = this.pipeline.source.kind;
    if (this.recorder || (kind !== 'SIMULATED' && kind !== 'LIVE')) return false;
    const { channels } = this.pipeline.source;
    this.recorder = { frames: [], markers: [], startedAt: Date.now(), filters: { ...this.pipeline.filters }, ...(channels ? { channels: { ...channels } } : {}) };
    this.notify();
    return true;
  }

  stopRecording(): SignalRecording | null {
    const r = this.recorder;
    this.recorder = null;
    this.notify();
    if (!r || r.frames.length === 0) return null;
    const t0 = r.frames[0].timeMs;
    return { ...this.describe(r), frames: r.frames.map((f) => ({ ...f, timeMs: f.timeMs - t0 })) };
  }

  /**
   * The running recording as far as it has come, for saving it meanwhile. `frames` is the list that
   * is still being filled, with the times of the engine. It must not be changed.
   */
  peekRecording(): SignalRecording | null {
    const r = this.recorder;
    return r && r.frames.length > 0 ? { ...this.describe(r), frames: r.frames } : null;
  }

  private describe(r: NonNullable<EogEngine['recorder']>): Omit<SignalRecording, 'frames'> {
    const { source } = this.pipeline;
    const t0 = r.frames[0].timeMs;
    const started = new Date(r.startedAt);
    return {
      id: `rec-${r.startedAt}`,
      name: `${source.kind === 'LIVE' ? 'Device' : 'Simulated'} recording ${started.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`,
      origin: source.kind === 'LIVE' ? 'LIVE' : 'SIMULATED',
      unit: source.unit,
      sampleRateHz: source.sampleRateHz,
      offset: source.offset,
      recordedAt: started.toISOString(),
      filters: r.filters,
      ...(r.channels ? { channels: r.channels } : {}),
      markers: r.markers.map((m) => ({ ...m, timeMs: m.timeMs - t0 })).filter((m) => m.timeMs >= 0),
    };
  }

  clearLog(): void {
    this.log = [];
    this.commandCount = 0;
    this.heldCount = 0;
    this.insight.clearMovements();
    this.notify();
  }

  // --- Internals -------------------------------------------------------------------

  private createPipeline(source: SourceDescriptor): SignalPipeline {
    return new SignalPipeline({
      source,
      filters: source.kind === 'SIMULATED' || source.kind === 'DISCONNECTED'
        ? filtersFor(this.simConfig)
        : { ...DEFAULT_FILTER_SETTINGS, notchEnabled: this.simConfig.notchFilterEnabled, notchHz: this.simConfig.powerlineHz },
      calibration: this.calibration,
      armed: this.armed,
      cooldownMs: this.cooldownMs,
    });
  }

  private switchTo(source: SourceDescriptor): void {
    this.sourceId += 1;
    this.cancelCapture();
    const cut = this.recorder ? this.stopRecording() : null;
    if (cut) this.onRecordingCut?.(cut);
    this.replayOf = null;
    this.replayIndex = 0;
    this.pulses = [];
    this.markers = [];
    this.notes = [];
    this.simTimeMs = 0;
    this.nextSampleIndex = 0;
    this.liveArrivals = [];
    this.silentMs = 0;
    // Events from one source must never be shown next to another source's signal.
    this.log = [];
    this.commandCount = 0;
    this.heldCount = 0;
    this.running = true;
    this.armed = false;
    this.pipeline = this.createPipeline(source);
    this.history = new SignalHistory(source.sampleRateHz);
    this.insight = new SessionInsight();
    this.meter = new RateMeter(source.sampleRateHz);
  }

  /** New filters or channels need a new pipeline. Time continues so recordings and charts stay ordered. */
  private rebuild(source: SourceDescriptor): void {
    this.cancelCapture();
    this.pipeline = this.createPipeline(source);
    this.notify();
  }

  private warmUp(): void {
    this.advanceSimulator(WARM_UP_MS);
  }

  private advanceSimulator(dt: number): void {
    this.simTimeMs += dt;
    const period = 1000 / SIMULATOR_SOURCE.sampleRateHz;
    while (this.nextSampleIndex * period <= this.simTimeMs) {
      const timeMs = this.nextSampleIndex * period;
      while (this.pulses.length > 0 && this.pulses[0].startTimeMs + this.pulses[0].durationMs < timeMs) this.pulses.shift();
      const s = generateEogSample({ timeMs, config: this.simConfig, activePulses: this.pulses });
      this.nextSampleIndex += 1;
      this.accept({ timeMs, h: s.rawHorizontalUv, v: s.rawVerticalUv });
      // A command handler may have switched the source.
      if (this.pipeline.source.kind !== 'SIMULATED') return;
    }
  }

  private advanceReplay(dt: number): void {
    const r = this.replayOf;
    if (!r) return;
    this.replayTimeMs += dt;
    while (this.replayIndex < r.frames.length && r.frames[this.replayIndex].timeMs <= this.replayTimeMs) {
      const f = r.frames[this.replayIndex++];
      this.accept({ timeMs: f.timeMs, h: f.rawH, v: f.rawV, ...(this.replayPauses.has(f.timeMs) ? { afterPause: true } : {}) });
    }
    if (this.replayIndex >= r.frames.length) this.running = false;
  }

  restartReplay(): void {
    if (this.replayOf) this.useRecording(this.replayOf);
  }

  private accept(frame: RawFrame): void {
    this.history.push(frame.timeMs, frame.inputs ?? [frame.h, frame.v], frame.afterPause);
    const before = this.pipeline.buffer.last();
    const { missing } = this.pipeline.validator.counters;
    const from = performance.now();
    const event = this.pipeline.push(frame);
    const workMs = event ? performance.now() - from : null;
    const sample = this.pipeline.buffer.last();
    if (!sample || sample === before) return;
    const lost = before ? this.pipeline.validator.counters.missing - missing : 0;
    this.insight.sample(sample, this.pipeline.quality, lost, frame.afterPause === true && before !== undefined);

    if (this.recorder) {
      if (this.recorder.frames.length > 0) {
        if (lost > 0) this.recorder.markers.push({ timeMs: sample.timeMs, label: missingMark(lost) });
        if (frame.afterPause) this.recorder.markers.push({ timeMs: sample.timeMs, label: PAUSE_MARK });
      }
      this.recorder.frames.push(toRecordedFrame(sample));
      if (sample.timeMs - this.recorder.frames[0].timeMs >= MAX_RECORDING_MS) this.onRecordingLimit?.();
    }
    if (this.capture) this.collect(sample);
    if (event) this.handleEvent(event, frame.lateMs ?? 0, workMs);
  }

  private collect(sample: PipelineSample): void {
    const c = this.capture!;
    c.samples.push({
      timeMs: sample.timeMs,
      horizontalUv: sample.h,
      verticalUv: sample.v,
      rawHorizontalUv: sample.rawH,
      rawVerticalUv: sample.rawV,
      source: 'SIMULATED',
    });
    if (sample.timeMs >= c.untilMs) {
      this.capture = null;
      c.resolve(c.samples);
    }
  }

  private handleEvent(event: GatedEvent, lateMs: number, workMs: number | null): void {
    // Gestures made while calibrating are measurements, not commands.
    const allowed = event.decision.allowed && this.capture === null;
    const entry: EngineLogEntry = {
      id: this.nextId++,
      wallTime: Date.now(),
      timeMs: event.endMs,
      gesture: event.result.gesture,
      confidence: event.result.confidence,
      allowed,
      note: !event.decision.allowed
        ? event.decision.reason
        : allowed
          ? 'Sent to the app.'
          : 'Not used while calibrating.',
    };
    this.log = [entry, ...this.log].slice(0, 50);
    this.insight.movement(event, {
      id: entry.id,
      used: allowed,
      reason: entry.note,
      thresholds: this.calibration.thresholds,
      quality: this.pipeline.quality,
      lateMs,
      workMs,
      wallTime: entry.wallTime,
      recent: this.pipeline.recent(event.endMs - event.startMs + SHAPE_BEFORE_MS + 100),
      periodMs: 1000 / this.pipeline.source.sampleRateHz,
    });
    if (allowed) this.commandCount += 1;
    else this.heldCount += 1;
    this.addMarker({
      id: entry.id,
      timeMs: event.startMs,
      label: event.result.gesture === 'uncertain' ? '?' : event.result.gesture.replace('_', ' '),
      kind: allowed ? 'command' : 'held',
    });
    this.notify();
    if (allowed && event.decision.allowed) {
      const { command } = event.decision;
      const speed = this.pipeline.source.kind === 'SIMULATED' ? this.simConfig.speed : 1;
      const now = this.pipeline.buffer.last()?.timeMs ?? event.endMs;
      const info = { ageMs: Math.max(0, now - event.startMs) / speed + lateMs };
      this.dispatching = true;
      try {
        for (let i = this.handlers.length - 1; i >= 0; i--) {
          if (this.handlers[i](command, info) !== false) break;
        }
      } finally {
        this.dispatching = false;
      }
    }
  }

  private addMarker(marker: EngineMarker): void {
    this.markers = [...this.markers.slice(-40), marker];
    this.recorder?.markers.push({ timeMs: marker.timeMs, label: `${marker.kind}: ${marker.label}` });
  }

  private measuredRate(): number | null {
    if (this.pipeline.source.kind !== 'LIVE') return null;
    const now = Date.now();
    this.liveArrivals = this.liveArrivals.filter((a) => now - a.at < 5000);
    const first = this.liveArrivals[0];
    if (!first || now - first.at < 2000) return null;
    const count = this.liveArrivals.reduce((n, a) => n + a.count, 0) - first.count;
    return (count * 1000) / (now - first.at);
  }

  private notify(): void {
    this.sinceNotifyMs = 0;
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((fn) => fn());
  }

  private buildSnapshot(): EngineSnapshot {
    const p = this.pipeline;
    const r = this.replayOf;
    const silent = p.source.kind === 'LIVE' && this.silentMs >= SILENCE_MS;
    return {
      source: p.source,
      running: this.running,
      armed: this.armed,
      quality: p.source.kind === 'DISCONNECTED' ? EMPTY_QUALITY : silent ? SILENT_QUALITY : p.quality,
      silent,
      calibration: this.calibration,
      calibrationProblems: calibrationProblems(this.calibration, p.source, p.filters),
      last: this.log[0] ?? null,
      log: this.log,
      commandCount: this.commandCount,
      heldCount: this.heldCount,
      recording: this.recorder
        ? { elapsedMs: Date.now() - this.recorder.startedAt, samples: this.recorder.frames.length }
        : null,
      replay: r
        ? {
            positionMs: Math.max(0, Math.min(this.replayTimeMs, r.frames[r.frames.length - 1].timeMs) - r.frames[0].timeMs),
            durationMs: r.frames[r.frames.length - 1].timeMs - r.frames[0].timeMs,
            finished: this.replayIndex >= r.frames.length,
          }
        : null,
      capturing: this.capture !== null,
      measuredRateHz: this.measuredRate(),
    };
  }
}
