/**
 * Typed contracts for the NeuroBridge signal pipeline.
 *
 * Acquisition -> Validation -> Filtering -> Baseline -> Quality -> Segmentation
 * -> Recognition -> Command gate -> Application
 *
 * Raw input is stored exactly as received. Every later stage writes to its own
 * field; no stage overwrites raw samples.
 */

import type { ChannelRouting } from '../device/npgLiteProtocol';

/** Where the samples currently flowing through the pipeline come from. */
export type SourceKind = 'SIMULATED' | 'RECORDED' | 'LIVE' | 'DISCONNECTED';

/** `uV` only when the amplitude scale is known. Uncalibrated ADC codes are `counts`. */
export type AmplitudeUnit = 'uV' | 'counts';

export interface SourceDescriptor {
  kind: SourceKind;
  /** Human-readable name, e.g. "Built-in simulator" or a file name. */
  label: string;
  /** `unknown`: a file that does not say what its numbers are. They are shown without a unit, never with a guessed one. */
  unit: AmplitudeUnit | 'unknown';
  sampleRateHz: number;
  /** Constant subtracted before filtering (e.g. mid-scale of an unsigned ADC). Raw values keep it. */
  offset: number;
  /** Known converter limits, used for saturation detection. Null when unknown. */
  rails: { min: number; max: number } | null;
  /** For LIVE: which input carries which eye signal, as applied to these samples. */
  channels?: ChannelRouting;
  /**
   * For LIVE: connected by a cable to the computer. That is allowed only while nobody wears electrodes, so the
   * signal may be watched and recorded, but neither calibrated nor used to control the app.
   */
  benchOnly?: boolean;
  /** For RECORDED: what the recording was originally captured from. */
  originKind?: 'SIMULATED' | 'LIVE' | 'UNKNOWN';
}

/** One two-channel frame as delivered by a source. */
export interface RawFrame {
  timeMs: number;
  h: number;
  v: number;
  /** Every input of the device as received, before channels were chosen. Only for looking at them. */
  inputs?: readonly number[];
  /** The sample came after a long pause. Whether others were lost in it may not be known yet. */
  afterPause?: boolean;
  /** How much later than the steady flow the sample arrived. Absent when it was on time, or nothing is known about it. */
  lateMs?: number;
}

export interface PipelineSample {
  timeMs: number;
  /** Untouched source values. */
  rawH: number;
  rawV: number;
  /** Offset-removed, causally filtered values. */
  h: number;
  v: number;
  /** Slow resting level estimated from earlier filtered samples. */
  baseH: number;
  baseV: number;
}

export interface FilterSettings {
  notchEnabled: boolean;
  notchHz: 50 | 60;
  lowPassHz: number;
}

export const DEFAULT_FILTER_SETTINGS: FilterSettings = {
  notchEnabled: true,
  notchHz: 50,
  lowPassHz: 20,
};

export type QualityTier = 'good' | 'fair' | 'poor' | 'none';

/** All values are measured from samples. None come from simulator settings. */
export interface QualityReport {
  tier: QualityTier;
  /** Estimated broadband noise standard deviation after the notch stage. */
  noise: number;
  /** Standard deviation around the resting level outside gestures. */
  unrest: number;
  /** 50/60 Hz amplitude before filtering. */
  mainsIn: number;
  /** 50/60 Hz amplitude left in the filtered signal. */
  mainsOut: number;
  /** Movement of the resting level over the analysis window. */
  drift: number;
  /** Fraction of samples at the converter limits (0-1), or null when limits are unknown. */
  saturation: number | null;
  /** Fraction of expected samples that never arrived or were rejected (0-1). */
  lossRatio: number;
  flatline: boolean;
  /** Plain-language findings, most important first. */
  issues: string[];
}

export type GestureCommand = 'left' | 'right' | 'blink' | 'double_blink';
