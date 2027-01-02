import { MIN_CONFIDENCE, RecognizedGestureKind } from '../../utils/gestureCalibration';
import { QualityTier } from '../../engine/types';
import type { SeenMovement } from '../../engine/insight';

/** The class as the recognition names it. Always shown beside its name in words. */
export const CLASS: Record<RecognizedGestureKind, string> = { left: 'LEFT', right: 'RIGHT', blink: 'BLINK', double_blink: 'DOUBLE_BLINK', uncertain: 'UNKNOWN', no_event: 'NO_EVENT' };
export const TIER: Record<QualityTier, string> = { good: 'Good', fair: 'Fair', poor: 'Poor', none: 'Not measured' };
export const TIER_COLOR: Record<QualityTier, string> = { good: '--nb-ok', fair: '--nb-warn', poor: '--nb-bad', none: '--nb-line-strong' };

export const PARTS: Array<[keyof SeenMovement['parts'], string, string]> = [
  ['thresholdMargin', 'Size', 'How far it went beyond its limit'],
  ['noiseSeparation', 'Above the noise', 'Its size against the noise during calibration'],
  ['channelPurity', 'One direction', 'How little the other channel moved with it'],
  ['timingMatch', 'Rhythm', 'How well the gap suits a double blink'],
];

export const percent = (v: number) => `${Math.round(v * 100)} %`;
/** The same share as a length for a bar. The form in words has a space in it, which no browser takes as a length. */
export const barLength = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10}%`;
export const ofHundred = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(part > 0 && part / whole < 0.01 ? 2 : 0)} %` : '–');

/** What is known about whether a blink was meant. The limit comes from the calibration of the person. */
export function blinkWords(m: SeenMovement): string | null {
  if (m.blinkWidthMs === null || Math.abs(m.metrics.peakV) < m.limits.blink * 0.5) return null;
  const width = `${Math.round(m.blinkWidthMs)} ms wide at half its height`;
  return m.deliberateFromMs === null
    ? `${width}. This calibration holds no length of deliberate blinks, so natural and deliberate ones cannot be told apart.`
    : `${width}. Deliberate blinks of this calibration are at least ${Math.round(m.deliberateFromMs)} ms wide.`;
}

export { MIN_CONFIDENCE };
