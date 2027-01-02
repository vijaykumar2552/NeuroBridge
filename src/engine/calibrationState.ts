import type { ActiveCalibration } from './calibration';
import type { SeenMovement } from './insight';
import type { QualityReport, SourceDescriptor } from './types';

export type CalibrationStateId = 'none' | 'running' | 'complete' | 'invalid' | 'recommended';

export interface CalibrationState {
  id: CalibrationStateId;
  title: string;
  /** Where this comes from, in plain words. */
  reasons: string[];
}

export const CALIBRATION_TITLE: Record<CalibrationStateId, string> = {
  none: 'Not calibrated',
  running: 'Calibration in progress',
  complete: 'Calibration complete',
  invalid: 'Calibration invalid',
  recommended: 'Recalibration recommended',
};

/**
 * When a new calibration is advised although the present one may still be used. Engineering choices, not clinical ones.
 * They only change the advice: what may control the app is decided by the command gate alone.
 */
export const ADVICE = {
  /** Movements looked at, and how many of them have to be unclear. */
  movements: 10,
  unclear: 6,
  /** Restlessness now against the noise during calibration. */
  unrest: 2,
} as const;

export function calibrationState(at: {
  calibration: ActiveCalibration;
  problems: readonly string[];
  source: SourceDescriptor;
  quality: QualityReport;
  /** Newest last. */
  movements: readonly SeenMovement[];
  measuring: boolean;
}): CalibrationState {
  const { calibration, problems, source, quality, movements, measuring } = at;
  const state = (id: CalibrationStateId, ...reasons: string[]): CalibrationState => ({ id, title: CALIBRATION_TITLE[id], reasons });
  if (measuring) return state('running', 'Movements are measured now and do not control the app.');
  if (calibration.origin === 'DEFAULT') {
    return state('none', 'Standard values are in use. They were chosen for the simulator and belong to no person.');
  }
  if (problems.length > 0) return state('invalid', ...problems);
  const advice: string[] = [];
  const last = movements.slice(-ADVICE.movements);
  const unclear = last.filter((m) => m.gesture === 'uncertain').length;
  if (last.length === ADVICE.movements && unclear >= ADVICE.unclear) advice.push(`${unclear} of the last ${last.length} movements were unclear.`);
  const then = calibration.thresholds.noiseStdDevUv;
  // A recording was made at another time, perhaps by another person. Its noise says nothing about now.
  if (source.kind !== 'RECORDED' && quality.tier !== 'none' && then > 0 && quality.unrest > ADVICE.unrest * then) {
    advice.push(`The signal is ${(quality.unrest / then).toFixed(1)} times as restless as it was during calibration.`);
  }
  return advice.length > 0 ? state('recommended', ...advice) : state('complete', `“${calibration.name}” fits the signal as it is now.`);
}
