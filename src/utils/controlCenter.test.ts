import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SIMULATOR_SOURCE } from '../engine/scenarios';
import { recordingToJson } from '../engine/recording';
import { PipelineSample, SourceDescriptor } from '../engine/types';
import { DEFAULT_THRESHOLDS } from '../engine/calibration';
import { profileFromFile, profileToFile } from './calibrationFiles';
import { INITIAL_SCAN_STATE, advanceScan } from './communications';
import { diagnosticReport, observe, startRun, stopRun } from './diagnostics';
import { SavedCalibrationProfile } from './gestureCalibration';
import { DEFAULT_SETTINGS, sanitizeSettings } from './storage';

const at = (timeMs: number): PipelineSample => ({ timeMs, rawH: timeMs, rawV: -timeMs, h: 0, v: 0, baseH: 0, baseV: 0 });
/** 250 Hz, from (not including) `from` up to `to`. */
const span = (from: number, to: number) => Array.from({ length: (to - from) / 4 }, (_, i) => at(from + (i + 1) * 4));

describe('settings of the control center', () => {
  it('leaves settings of an earlier version as they were', () => {
    const old = { theme: 'light', scanIntervalMs: 2000, dwellGuardMs: 450, ttsRate: 1.2 };
    const now = sanitizeSettings(old);
    assert.deepEqual({ ...DEFAULT_SETTINGS, ...old }, now);
    assert.equal(now.keyIntervalMs, null, 'keys follow the row time until it is changed');
    assert.equal(now.helpTimeoutS, 0, 'no time limit unless asked for');
  });

  it('keeps new values inside the existing ranges and refuses unknown choices', () => {
    const s = sanitizeSettings({ keyIntervalMs: 50, keyGuardMs: 99999, readFontSize: 400, scanRounds: 7, helpTimeoutS: -1, feedbackMs: 10, theme: 'pink', density: 3, autoScan: 'yes' });
    assert.equal(s.keyIntervalMs, 600);
    assert.equal(s.keyGuardMs, 1000);
    assert.equal(s.readFontSize, 44);
    assert.equal(s.scanRounds, 3);
    assert.equal(s.helpTimeoutS, 0);
    assert.equal(s.feedbackMs, 6000);
    assert.equal(s.theme, DEFAULT_SETTINGS.theme);
    assert.equal(s.density, 'comfortable');
    assert.equal(s.autoScan, false);
    assert.equal(sanitizeSettings({ theme: 'system' }).theme, 'system');
  });

  it('stops scanning after the chosen number of rounds', () => {
    const rows = [[{ kind: 'char', label: 'A', value: 'A' }], [{ kind: 'char', label: 'B', value: 'B' }]] as Parameters<typeof advanceScan>[1];
    const steps = (rounds?: number) => {
      let s = { ...INITIAL_SCAN_STATE, active: true };
      for (let n = 1; n < 100; n++) {
        s = { ...s, ...advanceScan(s, rows, rounds) };
        if (s.paused) return n;
      }
      return null;
    };
    assert.equal(steps(), 6);
    assert.equal(steps(5), 10);
  });
});

describe('diagnostics', () => {
  const see = (now: number, samples: PipelineSample[], source: SourceDescriptor = SIMULATOR_SOURCE, running = true) => ({ now, source, running, samples });

  it('counts only what arrives after the start', () => {
    let run = startRun(see(1000, span(0, 400)));
    assert.equal(run.samples, 0);
    run = observe(run, see(1500, span(0, 800)));
    assert.equal(run.samples, 100);
    assert.equal(run.missing, 0);
    assert.deepEqual([run.firstSampleMs, run.lastSampleMs], [404, 800]);
    assert.deepEqual(run.last, { h: 800, v: -800 }, 'unfiltered values');
    run = observe(run, see(1900, span(0, 800)));
    assert.equal(run.samples, 100, 'the same samples are not counted twice');
  });

  it('finds missing samples, also between two looks', () => {
    let run = startRun(see(0, span(0, 400)));
    run = observe(run, see(500, [...span(0, 600), ...span(640, 800)]));
    assert.equal(run.missing, 10);
    run = observe(run, see(1000, span(900, 1200)));
    assert.equal(run.missing, 35);
  });

  it('reports an interruption once, and its end', () => {
    let run = startRun(see(0, span(0, 400)));
    for (const now of [500, 1000, 1500, 2000, 2500, 3000]) run = observe(run, see(now, span(0, 400)));
    assert.equal(run.interruptions, 1);
    assert.equal(run.silent, true);
    run = observe(run, see(3500, span(0, 500)));
    assert.equal(run.silent, false);
    assert.match(run.events.at(-1)!.text, /arrives again/);
  });

  it('does not call a pause or a missing source an interruption', () => {
    let run = startRun(see(0, span(0, 400)));
    for (const now of [500, 3000, 6000]) run = observe(run, see(now, span(0, 400), SIMULATOR_SOURCE, false));
    assert.equal(run.interruptions, 0);
    const none: SourceDescriptor = { ...SIMULATOR_SOURCE, kind: 'DISCONNECTED', label: 'No source' };
    for (const now of [6500, 9000]) run = observe(run, see(now, [], none));
    assert.equal(run.interruptions, 0);
  });

  it('starts counting again when the source changes', () => {
    let run = observe(startRun(see(0, span(0, 400))), see(500, span(0, 800)));
    const device: SourceDescriptor = { ...SIMULATOR_SOURCE, kind: 'LIVE', label: 'NPG Lite', unit: 'counts' };
    run = observe(run, see(1000, span(0, 40), device));
    assert.equal(run.source.kind, 'LIVE');
    assert.equal(run.samples, 10, 'simulated samples are not added to device samples');
  });

  it('does not blame the device for an inactive page', () => {
    let run = startRun(see(0, span(0, 400)));
    run = observe(run, see(60_000, span(50_000, 60_000)));
    assert.equal(run.missing, 0);
    assert.match(run.events.map((e) => e.text).join(' '), /page was inactive for 60 s/);
  });

  it('says in the report that simulator values are generated', () => {
    const run = stopRun(observe(startRun(see(0, [])), see(500, span(0, 400))), 900);
    const report = JSON.parse(diagnosticReport(run, { device: null }, 1000));
    assert.match(report.origin, /generated values/);
    assert.equal(report.samples, 100);
    assert.equal(report.device, null);
    assert.equal(report.stoppedAt, new Date(900).toISOString());
  });
});

describe('calibration files', () => {
  const created = '2026-12-24T08:00:00.000Z';
  const profile = {
    id: 'cal-1',
    name: 'Morning',
    source: 'NPG_LITE',
    createdAt: created,
    profile: { isCalibrated: true, savedAt: created, horizontalLeftThresholdUv: -95, horizontalRightThresholdUv: 95, verticalUpThresholdUv: 100, verticalDownThresholdUv: -100, blinkThresholdUv: 185, baselineNoiseUv: 5, note: '' },
    thresholds: DEFAULT_THRESHOLDS,
    qualityReport: { overallTier: 'Adequate', separationLeft: 9, separationRight: 9, separationBlink: 9, noiseStdDevUv: 5, rmsDiffNoiseUv: 3, repeatedPeakCount: 2, symmetryDiffPct: 1, warnings: [], formulaNote: '' },
    captures: {},
    conditions: { sampleRateHz: 500, unit: 'counts', filters: { notchEnabled: true, notchHz: 50, lowPassHz: 20 } },
  } as SavedCalibrationProfile;
  const load = (change: (p: any) => void, existing: SavedCalibrationProfile[] = []) => {
    const file = JSON.parse(profileToFile(profile));
    change(file);
    return profileFromFile(JSON.stringify(file), existing, 'cal-new');
  };

  it('brings an exported profile back unchanged, under a new id', () => {
    const r = load(() => {});
    assert.ok(r.ok);
    assert.deepEqual(r.profile, { ...profile, id: 'cal-new' });
  });

  it('refuses anything that could turn noise into commands', () => {
    const bad: Array<[RegExp, (f: any) => void]> = [
      [/not a NeuroBridge/, (f) => (f.format = 'other')],
      [/different version/, (f) => (f.version = 9)],
      [/limits/, (f) => (f.profile.thresholds.blinkThresholdUv = null)],
      [/limits/, (f) => (f.profile.thresholds.horizontalRightThresholdUv = -5)],
      [/limits/, (f) => (f.profile = null)],
      [/how the calibration was measured/, (f) => delete f.profile.conditions],
      [/how the calibration was measured/, (f) => (f.profile.conditions.unit = 'volts')],
      [/channels/, (f) => (f.profile.conditions.channels = null)],
      [/channels/, (f) => (f.profile.conditions.channels = { horizontal: 0, vertical: 1, invertHorizontal: 'yes', invertVertical: false })],
      [/blink timing/, (f) => (f.profile.thresholds.doubleBlinkMaxGapMs = 10)],
      [/blink timing/, (f) => (f.profile.thresholds.minDoubleBlinkWidthMs = 'long')],
      [/quality/, (f) => (f.profile.qualityReport.overallTier = 'Perfect')],
      [/date/, (f) => (f.profile.createdAt = 'yesterday')],
    ];
    for (const [why, change] of bad) {
      const r = load(change);
      assert.ok(!r.ok);
      assert.match(r.error, why);
    }
    for (const text of ['', 'null', '[]', '{broken']) assert.equal(profileFromFile(text, [], 'x').ok, false);
  });

  it('does not add the same profile twice', () => {
    const r = load(() => {}, [profile]);
    assert.ok(!r.ok);
    assert.match(r.error, /already saved here as “Morning”/);
  });
});

it('a recording as JSON keeps every sample and says what it is', () => {
  const r = JSON.parse(
    recordingToJson({ id: 'r', name: 'R', origin: 'SIMULATED', unit: 'uV', sampleRateHz: 250, offset: 0, recordedAt: '2026-12-24T08:00:00.000Z', frames: [{ timeMs: 0, rawH: 1.25, rawV: 2, h: null, v: null }], markers: [] })
  );
  assert.equal(r.format, 'neurobridge-recording');
  assert.equal(r.origin, 'SIMULATED');
  assert.deepEqual(r.frames, [{ timeMs: 0, rawH: 1.25, rawV: 2, h: null, v: null }]);
});
