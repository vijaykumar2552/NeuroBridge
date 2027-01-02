/**
 * Does the real application keep the contracts? Runs its own code, without a browser, and checks what comes out.
 * Only in the original NeuroBridge repository, from its main folder:
 *
 *   npx tsx schemas/tools/conformance.mjs
 *   npx tsx schemas/tools/conformance.mjs --write-fixtures   project lead only
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EogEngine } from '../../src/engine/engine.ts';
import { ChannelFilter } from '../../src/engine/filters.ts';
import { SignalPipeline } from '../../src/engine/pipeline.ts';
import { parseRecordingCsv, recordingSource, recordingToJson } from '../../src/engine/recording.ts';
import { STAGE_EVENT, STAGE_ORDER } from '../../src/engine/scenarios.ts';
import { routeSample } from '../../src/device/npgLiteProtocol.ts';
import { profileToFile } from '../../src/utils/calibrationFiles.ts';
import { designLowPassBiquad, designNotchBiquad } from '../../src/utils/eogSignalProcessing.ts';
import { analyzeStageCapture, buildSavedCalibrationProfile } from '../../src/utils/gestureCalibration.ts';
import { SCHEMAS, problemsOf, readJson } from './contracts.mjs';

let failed = 0;
const check = (what, problems) => {
  if (problems.length) failed += 1;
  console.log(`${problems.length ? 'FAIL ' : 'ok   '} ${what}${problems.slice(0, 8).map((p) => `\n        ${p}`).join('')}`);
};
const asJson = (v) => JSON.parse(JSON.stringify(v));
const fits = (what, name, value) => check(what, problemsOf(name, asJson(value)));

// --- Filter: the same numbers in every language -------------------------------

function filterFixture(sampleRateHz, offset, notchHz) {
  const FILTERS = { notchEnabled: true, notchHz, lowPassHz: 20 };
  // One second of rest level, mains hum, and a blink-like half wave. Generated, not measured.
  const input = Array.from({ length: sampleRateHz }, (_, i) => {
    const t = i / sampleRateHz;
    const blink = t > 0.4 && t < 0.65 ? 300 * Math.sin((Math.PI * (t - 0.4)) / 0.25) : 0;
    return Number((offset + 12 + 25 * Math.sin(2 * Math.PI * notchHz * t) + blink).toFixed(6));
  });
  const filter = new ChannelFilter(sampleRateHz, FILTERS);
  return {
    note: 'Synthetic. Reference output of ChannelFilter in src/engine/filters.ts. Tolerance 1e-6.',
    sampleRateHz, offset, filters: FILTERS, notchQ: 6, lowPassQ: 0.70710678,
    coefficients: { notch: designNotchBiquad(sampleRateHz, notchHz, 6), lowPass: designLowPassBiquad(sampleRateHz, 20) },
    input,
    output: input.map((x) => Number(filter.process(x - offset).toFixed(9))),
  };
}
for (const [rate, offset, notchHz] of [[250, 0, 50], [500, 2048, 50], [250, 0, 60], [500, 2048, 60]]) {
  const file = path.join(SCHEMAS, `fixtures/v1/filter-${rate}hz${notchHz === 50 ? '' : '-notch60'}.json`);
  const now = filterFixture(rate, offset, notchHz);
  if (process.argv.includes('--write-fixtures')) writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
  const kept = readJson(file);
  const worst = Math.max(...now.output.map((v, i) => Math.abs(v - kept.output[i])));
  check(`filter at ${rate} Hz, mains ${notchHz} Hz, gives the reference values`, worst <= 1e-6 ? [] : [`largest difference ${worst}`]);
}

// --- Simulator: recording, samples, events, quality, commands ---------------------

const engine = new EogEngine();
const commands = [];
engine.onCommand((command, info) => void commands.push({ command, ageMs: info.ageMs }));
engine.startRecording();
const run = (ms) => { for (let t = 0; t < ms; t += 20) engine.tick(20); };
// Rest first. A recogniser that starts in the middle of a movement takes it for the resting level.
run(1500);
for (const type of ['look_left', 'look_right', 'blink', 'double_blink']) {
  engine.inject(type);
  run(2600);
}
const snapshot = engine.getSnapshot();
fits('signal quality report', 'signal-quality-report', snapshot.quality);
fits('processed sample', 'processed-eog-sample', engine.recent(100).at(-1));
check('four movements become four commands', commands.map((c) => c.command).join() === 'left,right,blink,double_blink' ? [] : [commands.map((c) => c.command).join() || 'none']);
for (const c of commands) {
  const entry = snapshot.log.find((e) => e.allowed && e.gesture === c.command);
  fits(`command ${c.command}`, 'communication-command', { format: 'neurobridge-command', version: 1, command: c.command, ageMs: c.ageMs, eventId: entry?.id, confidence: entry?.confidence, sourceKind: snapshot.source.kind, calibrationProfileId: null });
}
const recording = engine.stopRecording();
fits('exported recording', 'recording-file', JSON.parse(recordingToJson(recording)));
const { frames, ...description } = recording;
fits('recording metadata', 'recording-metadata', description);

// The same samples again through a pipeline of its own, for the events as the recogniser gives them.
const { kind, label, unit, sampleRateHz, offset, rails } = snapshot.source;
const pipeline = new SignalPipeline({ source: { kind, label, unit, sampleRateHz, offset, rails } });
const events = frames.map((f) => pipeline.push({ timeMs: f.timeMs, h: f.rawH, v: f.rawV })).filter(Boolean);
const replayed = events.filter((e) => e.decision.allowed).map((e) => e.decision.command).join();
check('the exported samples give the same commands again', replayed === commands.map((c) => c.command).join() ? [] : [replayed || 'none']);
for (const { decision, ...event } of events) fits(`recognition event ${event.result.gesture}, gate ${decision.allowed ? 'open' : 'closed'}`, 'recognition-event', event);

// A file that does not name its unit must stay without one, also while it is replayed.
const foreign = parseRecordingCsv(['time_ms,h,v', ...Array.from({ length: 300 }, (_, i) => `${i * 4},${i % 7},${i % 5}`)].join('\n'), 'foreign.csv');
check('a file without a unit is opened as unknown', foreign.ok && foreign.recording.unit === 'unknown' ? [] : [foreign.error ?? foreign.recording.unit]);
if (foreign.ok) fits('source of a file without a unit', 'sample-batch', { format: 'neurobridge-sample-batch', version: 1, streamId: 'foreign', sequence: 0, stage: 'raw', filters: null, source: recordingSource(foreign.recording), samples: [{ timeMs: 0, h: 0, v: 0 }, { timeMs: 4, h: 1, v: 1 }] });

// --- Board: one sample with known bytes, without hardware ---------------------------

const routing = { horizontal: 0, vertical: 1, invertHorizontal: true, invertVertical: false };
const device = { index: 750, channels: [2000, 2100, 2048, 2048, 2048, 2048] };
fits('routed device sample', 'raw-eog-sample', { ...routeSample(device, routing), inputs: device.channels });
const routed = routeSample(device, routing);
check('time and direction of a device sample', routed.timeMs === 1500 && routed.h === 2096 && routed.v === 2100 ? [] : [JSON.stringify(routed)]);

// --- Calibration -----------------------------------------------------------------------

const captures = {};
for (const stage of STAGE_ORDER) {
  const wait = engine.captureStage(2000, STAGE_EVENT[stage]);
  run(2200);
  captures[stage] = analyzeStageCapture(stage, await wait, 'SIMULATED', new Date().toISOString(), captures.baseline?.meanVerticalUv ?? 0, captures.baseline?.meanHorizontalUv ?? 0);
}
const conditions = { sampleRateHz, unit, filters: { ...engine.filters } };
const profile = buildSavedCalibrationProfile({ id: 'prof-conformance', name: 'Conformance check', captures, source: 'SIMULATED', createdAtIso: new Date().toISOString(), conditions });
fits('calibration profile', 'calibration-profile', profile);
fits('calibration file', 'calibration-file', JSON.parse(profileToFile(profile)));

// --- Names that are written down twice ---------------------------------------------------

const defs = readJson(path.join(SCHEMAS, 'v1/common.schema.json')).$defs;
const source = readFileSync(path.join(SCHEMAS, '../src/engine/types.ts'), 'utf8') + readFileSync(path.join(SCHEMAS, '../src/utils/gestureCalibration.ts'), 'utf8');
const union = (name) => [...(new RegExp(`type ${name} =([^;]*);`).exec(source)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]).sort().join();
for (const [type, def] of [['SourceKind', 'sourceKind'], ['AmplitudeUnit', 'unit'], ['QualityTier', 'qualityTier'], ['GestureCommand', 'commandLabel'], ['RecognizedGestureKind', 'gestureLabel']]) {
  const schema = [...defs[def].enum].sort().join();
  check(`${type} has the same names as the schema`, union(type) === schema ? [] : [`code ${union(type)}`, `schema ${schema}`]);
}

console.log(failed ? `\n${failed} checks failed.` : '\nThe application keeps the contracts.');
process.exitCode = failed ? 1 : 0;
