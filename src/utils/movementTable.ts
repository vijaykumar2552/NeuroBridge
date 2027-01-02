import type { SeenMovement } from '../engine/insight';
import { csvText } from '../engine/recording';

/** Every movement that is still kept, with the numbers behind its decision. For other programs. */
export function movementTable(movements: readonly SeenMovement[], unit: string): string {
  const head = ['start_ms', 'end_ms', 'class', 'used', 'confidence', 'size', 'above_noise', 'one_direction', 'rhythm', `peak_horizontal_${unit || 'unknown'}`, `peak_vertical_${unit || 'unknown'}`, 'blink_width_ms', 'quality', 'late_ms', 'reason'];
  const rows = movements.map((m) =>
    [
      m.startMs.toFixed(1),
      m.endMs.toFixed(1),
      m.gesture,
      m.used ? 1 : 0,
      m.confidence,
      m.parts.thresholdMargin,
      m.parts.noiseSeparation,
      m.parts.channelPurity,
      m.parts.timingMatch ?? '',
      m.metrics.peakH,
      m.metrics.peakV,
      m.blinkWidthMs === null ? '' : m.blinkWidthMs.toFixed(0),
      m.quality.tier,
      m.lateMs.toFixed(0),
      csvText(m.reason),
    ].join(',')
  );
  return [head.join(','), ...rows].join('\n') + '\n';
}
