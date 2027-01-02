import { QUALITY_LIMITS } from '../engine/quality';
import type { QualityReport } from '../engine/types';
import type { ExperimentalThresholds } from './gestureCalibration';

export type GaugeState = 'fine' | 'raised' | 'high';
export interface QualityGauge {
  id: 'noise' | 'unrest' | 'drift' | 'mains' | 'loss' | 'saturation';
  label: string;
  value: number;
  /** From here on the engine calls the signal fair, and from here on poor. Same unit as the value. */
  fair: number;
  poor: number;
  /** `share` is a part of all samples, 0 to 1. `signal` is in the unit of the source. */
  measure: 'signal' | 'share';
  state: GaugeState;
}

/** The smallest deflection that has to be recognised, measured from the resting level. Quality is judged against it. */
export function smallestLimit(t: ExperimentalThresholds): number {
  return Math.max(
    Math.min(
      Math.abs(t.horizontalLeftThresholdUv - t.baselineHorizontalUv),
      Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv),
      Math.abs(t.blinkThresholdUv - t.baselineVerticalUv)
    ),
    1e-6
  );
}

/** The measured values beside the very limits the engine compares them with. Nothing is judged here a second time. */
export function qualityGauges(q: QualityReport, thresholds: ExperimentalThresholds): QualityGauge[] {
  const ref = smallestLimit(thresholds);
  const L = QUALITY_LIMITS;
  const gauge = (id: QualityGauge['id'], label: string, value: number, limit: { fair: number; poor: number }, measure: QualityGauge['measure']): QualityGauge => {
    const unit = measure === 'signal' ? ref : 1;
    const part = value / unit;
    return { id, label, value, fair: limit.fair * unit, poor: limit.poor * unit, measure, state: part >= limit.poor ? 'high' : part >= limit.fair ? 'raised' : 'fine' };
  };
  const all = [
    gauge('noise', 'Noise', q.noise, L.noise, 'signal'),
    gauge('unrest', 'Unrest at rest', q.unrest, L.unrest, 'signal'),
    gauge('drift', 'Resting level drift', q.drift, L.drift, 'signal'),
    gauge('mains', 'Mains hum after filter', q.mainsOut, L.mains, 'signal'),
    gauge('loss', 'Missing samples', q.lossRatio, L.loss, 'share'),
  ];
  if (q.saturation !== null) all.push(gauge('saturation', 'Samples at the converter limit', q.saturation, L.saturation, 'share'));
  return all;
}
