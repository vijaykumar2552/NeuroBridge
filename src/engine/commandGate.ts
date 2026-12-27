import { ActiveCalibration } from './calibration';
import { RecognitionEvent } from './streamingRecognizer';
import { GestureCommand, QualityReport, SourceDescriptor } from './types';

/**
 * Whether movements from this source may control the app, and whether it may be calibrated for that.
 * This is the only place that decides it; the engine and every screen ask here.
 */
export const canControl = (source: SourceDescriptor): boolean =>
  source.kind === 'SIMULATED' || (source.kind === 'LIVE' && !source.benchOnly);

export const BENCH_ONLY_TEXT = 'By USB, eye control stays off: it needs electrodes on a person.';

export interface GateState {
  source: SourceDescriptor;
  /** The person (or helper) has switched eye control on. */
  armed: boolean;
  quality: QualityReport;
  calibration: ActiveCalibration;
  /** Why the calibration does not fit the signal as it is now. Empty when it fits. */
  calibrationProblems: string[];
  cooldownMs: number;
  /** How much later than usual the end of the movement arrived. */
  lateMs: number;
}

export type GateDecision =
  | { allowed: true; command: GestureCommand }
  | { allowed: false; reason: string };

/** With reduced quality a gesture must be clearer than usual before it may act. */
export const FAIR_QUALITY_MIN_CONFIDENCE = 0.7;

/** Later than this, the person has been without an answer for too long: the screen may have changed, or they tried again. */
export const MAX_LATE_MS = 1000;

/**
 * Last safety check between a recognised gesture and an application command.
 * Every refusal has a plain-language reason that the interface can show.
 */
export class CommandGate {
  private lastCommandEndMs = -Infinity;

  decide(event: RecognitionEvent, state: GateState): GateDecision {
    const { gesture, activatedCommand, reason } = event.result;
    const refuse = (why: string): GateDecision => ({ allowed: false, reason: why });

    if (!activatedCommand || gesture === 'uncertain' || gesture === 'no_event') return refuse(reason);
    if (state.source.kind === 'RECORDED') return refuse('Recordings are for review only and never control the app.');
    if (state.source.kind === 'DISCONNECTED') return refuse('No signal source is connected.');
    if (!canControl(state.source)) return refuse(BENCH_ONLY_TEXT);
    if (!state.armed) return refuse('Eye control is switched off.');
    if (state.source.kind === 'LIVE' && state.calibration.origin !== 'LIVE') {
      return refuse('Calibrate with the connected device first. Other calibrations do not apply to it.');
    }
    if (state.calibrationProblems.length > 0) {
      return refuse(`${state.calibrationProblems[0]} Please calibrate again.`);
    }
    if (state.lateMs > MAX_LATE_MS) {
      return refuse(`This movement arrived ${(state.lateMs / 1000).toFixed(1)} s late, so it was not used.`);
    }
    if (state.quality.tier === 'poor' || state.quality.tier === 'none') {
      return refuse(state.quality.issues[0] ?? 'Signal quality is too low.');
    }
    if (state.quality.tier === 'fair' && event.result.confidence < FAIR_QUALITY_MIN_CONFIDENCE) {
      return refuse(`Not certain enough while signal quality is reduced. ${state.quality.issues[0] ?? ''}`.trim());
    }
    if (event.startMs - this.lastCommandEndMs < state.cooldownMs) {
      return refuse('Too soon after the previous command.');
    }
    // Counted from when it takes effect. A movement that began before that cannot be an answer to it.
    this.lastCommandEndMs = event.endMs + state.lateMs;
    return { allowed: true, command: gesture };
  }

  reset(): void {
    this.lastCommandEndMs = -Infinity;
  }
}
