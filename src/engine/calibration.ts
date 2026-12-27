import type { ChannelRouting } from '../device/npgLiteProtocol';
import { CalibrationProfile } from '../utils/eogSimulator';
import { ExperimentalThresholds, SavedCalibrationProfile, measurementProblems } from '../utils/gestureCalibration';
import { FilterSettings, SourceDescriptor } from './types';

/** What the thresholds were measured with. Thresholds are only valid under the same conditions. */
export interface CalibrationConditions {
  sampleRateHz: number;
  unit: SourceDescriptor['unit'];
  filters: FilterSettings;
  /** Device only: which input carried which eye signal. Absent in profiles saved before this was recorded. */
  channels?: ChannelRouting;
}

export interface ActiveCalibration {
  name: string;
  /** `DEFAULT` thresholds are placeholders for the simulator only. */
  origin: 'DEFAULT' | 'SIMULATED' | 'LIVE';
  thresholds: ExperimentalThresholds;
  conditions: CalibrationConditions | null;
  /** Why the measurement itself must not be used, whatever the source. Absent or empty means it may. */
  problems?: string[];
}

export const DEFAULT_THRESHOLDS: ExperimentalThresholds = {
  baselineHorizontalUv: 0,
  baselineVerticalUv: 0,
  noiseStdDevUv: 14,
  rmsDiffNoiseUv: 7.7,
  horizontalLeftThresholdUv: -95,
  horizontalRightThresholdUv: 95,
  blinkThresholdUv: 185,
  doubleBlinkMinGapMs: 150,
  doubleBlinkMaxGapMs: 600,
  uncertaintyBandRatio: 0.18,
  maxNoiseRatioFactor: 3.4,
};

export const DEFAULT_CALIBRATION: ActiveCalibration = {
  name: 'Simulator defaults',
  origin: 'DEFAULT',
  thresholds: DEFAULT_THRESHOLDS,
  conditions: null,
};

/** Resolves the profile the user made active, falling back to simulator defaults. */
export function resolveActiveCalibration(
  active: CalibrationProfile,
  saved: SavedCalibrationProfile[]
): ActiveCalibration {
  const match = active.isCalibrated ? saved.find((p) => p.profile.savedAt === active.savedAt) : undefined;
  if (!match) return DEFAULT_CALIBRATION;
  return {
    name: match.name,
    origin: match.source === 'NPG_LITE' ? 'LIVE' : 'SIMULATED',
    thresholds: match.thresholds,
    conditions: match.conditions ?? null,
    problems: measurementProblems(match).map((p) => p.text),
  };
}

/** Whether two set-ups deliver the same eye signals with the same direction. */
export const sameChannels = (a: ChannelRouting, b: ChannelRouting): boolean =>
  a.horizontal === b.horizontal &&
  a.vertical === b.vertical &&
  a.invertHorizontal === b.invertHorizontal &&
  a.invertVertical === b.invertVertical;

/**
 * Reasons why a calibration must not be used with a source. Empty means compatible.
 * The command gate refuses every command while there is one, so anything unknown counts as a reason.
 */
export function calibrationProblems(
  calibration: ActiveCalibration,
  source: SourceDescriptor,
  filters: FilterSettings
): string[] {
  const kind = source.kind === 'RECORDED' ? source.originKind ?? 'UNKNOWN' : source.kind;
  const problems = [...(calibration.problems ?? [])];
  if (kind === 'LIVE' && calibration.origin !== 'LIVE') {
    problems.push('This calibration was not made with a connected device.');
  }
  if (kind === 'SIMULATED' && calibration.origin === 'LIVE') {
    problems.push('This calibration was made with a device, not the simulator.');
  }
  const c = calibration.conditions;
  if (source.kind === 'LIVE' && calibration.origin === 'LIVE') {
    if (!c?.channels || !source.channels) {
      problems.push('This calibration does not say which channels it was made with.');
    } else if (!sameChannels(c.channels, source.channels)) {
      problems.push('The channels or their direction have changed since calibration.');
    }
  }
  if (!c && kind === 'SIMULATED' && calibration.origin === 'SIMULATED') {
    problems.push('This calibration does not say which settings it was made with.');
  }
  if (c) {
    if (c.unit !== source.unit) problems.push(`Units differ (${c.unit} and ${source.unit}).`);
    if (!(Math.abs(c.sampleRateHz - source.sampleRateHz) <= source.sampleRateHz * 0.02)) {
      problems.push(`Sample rates differ (${c.sampleRateHz} Hz and ${source.sampleRateHz} Hz).`);
    }
    // A profile damaged in storage may lack them.
    const f = c.filters as FilterSettings | undefined;
    if (f?.lowPassHz !== filters.lowPassHz || f.notchEnabled !== filters.notchEnabled || f.notchHz !== filters.notchHz) {
      problems.push('Filter settings have changed since calibration.');
    }
  }
  return problems;
}
