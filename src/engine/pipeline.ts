import { ActiveCalibration, DEFAULT_CALIBRATION, calibrationProblems } from './calibration';
import { CommandGate, GateDecision } from './commandGate';
import { ChannelFilter } from './filters';
import { EMPTY_QUALITY, assessQuality } from './quality';
import { RingBuffer } from './ringBuffer';
import { RecognitionEvent, StreamingRecognizer } from './streamingRecognizer';
import {
  DEFAULT_FILTER_SETTINGS,
  FilterSettings,
  PipelineSample,
  QualityReport,
  RawFrame,
  SourceDescriptor,
} from './types';
import { SampleValidator } from './validation';

export interface PipelineOptions {
  source: SourceDescriptor;
  filters?: FilterSettings;
  calibration?: ActiveCalibration;
  armed?: boolean;
  cooldownMs?: number;
}

export interface GatedEvent extends RecognitionEvent {
  decision: GateDecision;
}

export const BUFFER_SECONDS = 15;
const QUALITY_WINDOW_S = 2;
const QUALITY_INTERVAL_MS = 200;

/**
 * One source's complete processing chain. Holds no timers and touches no
 * browser API, so tests and benchmarks run the same code as the application.
 */
export class SignalPipeline {
  readonly source: SourceDescriptor;
  readonly filters: FilterSettings;
  readonly buffer: RingBuffer<PipelineSample>;
  readonly validator: SampleValidator;
  quality: QualityReport = EMPTY_QUALITY;
  armed: boolean;
  cooldownMs: number;

  private readonly filterH: ChannelFilter;
  private readonly filterV: ChannelFilter;
  private readonly notchBuffer: RingBuffer<[number, number]>;
  private readonly gate = new CommandGate();
  private recognizer: StreamingRecognizer;
  private activeCalibration: ActiveCalibration;
  private lastQualityMs = -Infinity;
  private lossMarks: Array<{ timeMs: number; bad: number; total: number }> = [];

  constructor(options: PipelineOptions) {
    this.source = options.source;
    this.filters = options.filters ?? DEFAULT_FILTER_SETTINGS;
    this.activeCalibration = options.calibration ?? DEFAULT_CALIBRATION;
    this.armed = options.armed ?? true;
    this.cooldownMs = options.cooldownMs ?? 300;
    const fs = this.source.sampleRateHz;
    this.buffer = new RingBuffer(Math.ceil(fs * BUFFER_SECONDS));
    this.notchBuffer = new RingBuffer(Math.ceil(fs * QUALITY_WINDOW_S));
    this.validator = new SampleValidator(fs);
    this.filterH = new ChannelFilter(fs, this.filters);
    this.filterV = new ChannelFilter(fs, this.filters);
    this.recognizer = this.createRecognizer();
  }

  get calibration(): ActiveCalibration {
    return this.activeCalibration;
  }

  /** A movement has begun and is not decided yet. */
  get moving(): boolean {
    return this.recognizer.isActive;
  }

  setCalibration(calibration: ActiveCalibration): void {
    this.activeCalibration = calibration;
    this.recognizer = this.createRecognizer();
  }

  /** Processes one frame. Returns an event when a gesture segment has just been classified. */
  push(frame: RawFrame): GatedEvent | null {
    const outcome = this.validator.check(frame);
    if (!outcome.ok) return null;
    if (outcome.gap) {
      // Filter memory and half-seen gestures are meaningless across a gap.
      this.filterH.reset();
      this.filterV.reset();
      this.recognizer.reset();
    }

    const { offset } = this.source;
    const sample: PipelineSample = {
      timeMs: frame.timeMs,
      rawH: frame.h,
      rawV: frame.v,
      h: this.filterH.process(frame.h - offset),
      v: this.filterV.process(frame.v - offset),
      baseH: 0,
      baseV: 0,
    };
    const event = this.recognizer.push(sample);
    sample.baseH = this.recognizer.baseH;
    sample.baseV = this.recognizer.baseV;
    this.buffer.push(sample);
    this.notchBuffer.push([this.filterH.afterNotch, this.filterV.afterNotch]);

    if (event || frame.timeMs - this.lastQualityMs >= QUALITY_INTERVAL_MS) this.updateQuality(frame.timeMs);
    if (!event) return null;

    const decision = this.gate.decide(event, {
      source: this.source,
      armed: this.armed,
      quality: this.quality,
      calibration: this.activeCalibration,
      calibrationProblems: calibrationProblems(this.activeCalibration, this.source, this.filters),
      cooldownMs: this.cooldownMs,
      lateMs: frame.lateMs ?? 0,
    });
    return { ...event, decision };
  }

  /** Newest samples covering `durationMs`, oldest first. */
  recent(durationMs: number): PipelineSample[] {
    return this.buffer.tail(Math.ceil((durationMs / 1000) * this.source.sampleRateHz) + 1);
  }

  private createRecognizer(): StreamingRecognizer {
    return new StreamingRecognizer(
      this.activeCalibration.thresholds,
      this.source.sampleRateHz,
      this.source.kind === 'LIVE' || this.source.originKind === 'LIVE' ? 'NPG_LITE' : 'SIMULATED',
      {},
      { uV: 'µV', counts: 'counts', unknown: '(unit not known)' }[this.source.unit]
    );
  }

  private updateQuality(nowMs: number): void {
    this.lastQualityMs = nowMs;
    const c = this.validator.counters;
    const bad = c.missing + c.rejectedNonFinite + c.rejectedOutOfOrder;
    this.lossMarks.push({ timeMs: nowMs, bad, total: bad + c.accepted });
    while (this.lossMarks.length > 2 && this.lossMarks[0].timeMs < nowMs - QUALITY_WINDOW_S * 1000) {
      this.lossMarks.shift();
    }
    const first = this.lossMarks[0];
    const total = bad + c.accepted - first.total;
    this.quality = assessQuality({
      samples: this.buffer.tail(this.notchBuffer.length),
      afterNotch: this.notchBuffer.tail(this.notchBuffer.length),
      source: this.source,
      unrest: this.recognizer.unrest,
      mainsHz: this.filters.notchHz,
      referenceAmplitude: this.recognizer.referenceAmplitude,
      lossRatio: total > 0 ? (bad - first.bad) / total : 0,
    });
  }
}
