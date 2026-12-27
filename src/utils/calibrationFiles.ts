import { SavedCalibrationProfile } from './gestureCalibration';
import { isUsableProfile } from './storage';

const FORMAT = 'neurobridge-calibration';
export const MAX_PROFILE_BYTES = 5 * 1024 * 1024;

export function profileToFile(profile: SavedCalibrationProfile): string {
  return JSON.stringify({ format: FORMAT, version: 1, profile }, null, 1);
}

export type ProfileImport = { ok: true; profile: SavedCalibrationProfile } | { ok: false; error: string };

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/**
 * Checks a file before it may become a profile. Limits from a damaged file could
 * turn noise into commands, so anything unclear is refused instead of repaired.
 */
export function profileFromFile(text: string, existing: SavedCalibrationProfile[], newId: string): ProfileImport {
  const refuse = (error: string): ProfileImport => ({ ok: false, error });
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return refuse('This is not a NeuroBridge calibration file.');
  }
  const f = file as { format?: unknown; version?: unknown; profile?: unknown } | null;
  if (typeof f !== 'object' || f === null || f.format !== FORMAT) return refuse('This is not a NeuroBridge calibration file.');
  if (f.version !== 1) return refuse('This file was made by a different version of NeuroBridge.');
  const p = f.profile;
  if (!isUsableProfile(p)) return refuse('The detection limits in this file are missing or damaged.');
  const c = p.conditions;
  if (!c || !isNumber(c.sampleRateHz) || c.sampleRateHz <= 0 || (c.unit !== 'uV' && c.unit !== 'counts') || !c.filters || typeof c.filters.notchEnabled !== 'boolean' || (c.filters.notchHz !== 50 && c.filters.notchHz !== 60) || !isNumber(c.filters.lowPassHz))
    return refuse('The file does not say how the calibration was measured, so it cannot be checked against your signal.');
  const m = c.channels;
  if (m !== undefined && !(m !== null && Number.isInteger(m.horizontal) && Number.isInteger(m.vertical) && typeof m.invertHorizontal === 'boolean' && typeof m.invertVertical === 'boolean'))
    return refuse('The channels in this file are damaged.');
  const q = p.qualityReport;
  if (!['Adequate', 'Marginal', 'Noisy'].includes(q.overallTier)) return refuse('The quality result in this file is damaged.');
  const t = p.thresholds;
  if (t.doubleBlinkMinGapMs <= 0 || t.doubleBlinkMaxGapMs <= t.doubleBlinkMinGapMs) return refuse('The blink timing in this file is damaged.');
  for (const width of [t.minBlinkWidthMs, t.maxBlinkWidthMs, t.minDoubleBlinkWidthMs]) if (width !== undefined && !isNumber(width)) return refuse('The blink timing in this file is damaged.');
  if (!isDate(p.createdAt) || !isDate(p.profile.savedAt)) return refuse('The date in this file is damaged.');
  if (existing.some((e) => e.profile.savedAt === p.profile.savedAt)) return refuse(`This profile is already saved here as “${existing.find((e) => e.profile.savedAt === p.profile.savedAt)!.name}”.`);
  return { ok: true, profile: { ...p, id: newId, name: p.name.trim().slice(0, 80) || 'Imported profile', profile: { ...p.profile, isCalibrated: true } } };
}
