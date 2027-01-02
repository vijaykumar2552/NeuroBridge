/**
 * Proposal for contract 1.2.0. NOT in force: `schemas/v1` stays the only authority until the lead approves it.
 * Checks the proposal alone, against every document of 1.1.0, and with movements of the real recogniser and gate.
 *
 *   npx tsx schemas/proposals/1.2.0/check.mjs        from the main folder
 */
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DEFAULT_CALIBRATION } from '../../../src/engine/calibration.ts';
import { CommandGate } from '../../../src/engine/commandGate.ts';
import { EogEngine } from '../../../src/engine/engine.ts';
import { SignalPipeline } from '../../../src/engine/pipeline.ts';
import { SCHEMAS, problemsOf, readJson } from '../../tools/contracts.mjs';

const need = createRequire(path.join(SCHEMAS, 'tools/package.json'));
const Ajv = need('ajv/dist/2020.js').default;
const HERE = path.join(SCHEMAS, 'proposals/1.2.0');
const files = (dir) => readdirSync(path.join(dir)).filter((f) => f.endsWith('.json'));
const nameOf = (f) => f.replace(/\.schema\.json$|\.json$/, '').split('.')[0];

let count = 0;
let failed = 0;
const check = (what, problems) => {
  count += 1;
  if (problems.length) failed += 1;
  console.log(`${problems.length ? 'FAIL ' : 'ok   '} ${what}${problems.slice(0, 5).map((p) => `\n        ${p}`).join('')}`);
};

// --- Both versions side by side ------------------------------------------------------------

const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false });
need('ajv-formats').default(ajv);
ajv.addKeyword('x-owner');
const proposed = files(path.join(HERE, 'v1'));
for (const f of files(path.join(SCHEMAS, 'v1'))) if (!proposed.includes(f)) ajv.addSchema(readJson(path.join(SCHEMAS, 'v1', f)));
for (const f of proposed) ajv.addSchema(readJson(path.join(HERE, 'v1', f)));
const shape = (name, doc) => {
  const validate = ajv.getSchema(`https://neurobridge.invalid/schemas/v1/${name}.schema.json`);
  return validate(doc) ? [] : validate.errors.map((e) => `${e.instancePath || '/'} ${e.message}`);
};
/** What a schema cannot say. */
const proposedProblems = (name, doc) => {
  const wrong = shape(name, doc);
  if (wrong.length || name !== 'movement-record' || !doc.decision.accepted) return wrong;
  const { event, decision } = doc;
  return [
    ...(event.result.activatedCommand && event.result.gesture === decision.command ? [] : ['the command is not the movement that was recognised']),
    ...(['SIMULATED', 'LIVE'].includes(event.context.sourceKind) ? [] : ['this source never controls the app']),
  ];
};

for (const f of files(path.join(HERE, 'valid'))) check(`accepted: ${f}`, proposedProblems(nameOf(f), readJson(path.join(HERE, 'valid', f))));
for (const f of files(path.join(HERE, 'invalid'))) check(`refused: ${f}`, proposedProblems(nameOf(f), readJson(path.join(HERE, 'invalid', f))).length ? [] : ['was accepted']);

// --- Old documents -----------------------------------------------------------------------------

const old = path.join(SCHEMAS, 'examples/v1/valid');
check('every valid document of 1.1.0 stays valid', files(old).flatMap((f) => shape(nameOf(f), readJson(path.join(old, f))).map((p) => `${f}: ${p}`)));
const bad = path.join(SCHEMAS, 'examples/v1/invalid');
check('what 1.1.0 refuses by its shape stays refused', files(bad).filter((f) => {
  const doc = readJson(path.join(bad, f));
  const before = problemsOf(nameOf(f), doc);
  const byShape = before.some((p) => /^(required|enum|const|type|additionalProperties|pattern|minimum|maximum|minItems|maxItems|false schema|format)/.test(p));
  return byShape && shape(nameOf(f), doc).length === 0;
}));
const { context: _, ...withoutContext } = readJson(path.join(HERE, 'v1/recognition-event.schema.json')).properties;
check('recognition-event differs from 1.1.0 only by the optional context', JSON.stringify(withoutContext) === JSON.stringify(readJson(path.join(SCHEMAS, 'v1/recognition-event.schema.json')).properties) ? [] : ['other differences']);
const withContext = readJson(path.join(HERE, 'valid/recognition-event.with-context.json'));
check('a reader of 1.1.0 refuses the context, so readers change first', problemsOf('recognition-event', withContext).length ? [] : ['it was accepted: the rule in the proposal is not needed']);
const { context, ...stripped } = withContext;
check('without its context the new event is a valid event of 1.1.0', problemsOf('recognition-event', stripped));

// --- The real recogniser and the real gate ---------------------------------------------------------

/** Today the gate gives words only. Every one of them must have a code, otherwise the list is incomplete. */
const CODES = [
  [/^Recordings are for review/, 'recorded_source'], [/^No signal source/, 'disconnected'], [/^By USB, eye control/, 'bench_only'], [/^Eye control is switched off/, 'not_armed'],
  [/^Calibrate with the connected device/, 'not_calibrated'], [/Please calibrate again\.$/, 'calibration_mismatch'], [/ late, so it was not used/, 'too_late'],
  [/^Not certain enough/, 'not_certain_enough'], [/^Too soon after/, 'too_soon'],
];
const engine = new EogEngine();
engine.startRecording();
const run = (ms) => { for (let t = 0; t < ms; t += 20) engine.tick(20); };
run(1500);
for (const type of ['look_left', 'look_right', 'blink', 'double_blink', 'look_up', 'artifact_burst']) { engine.inject(type); run(2600); }
const { frames } = engine.stopRecording();
const { kind, label, unit, sampleRateHz, offset, rails } = engine.getSnapshot().source;
const source = { kind, label, unit, sampleRateHz, offset, rails };
const pipeline = new SignalPipeline({ source });
const seen = [];
for (const f of frames) {
  const e = pipeline.push({ timeMs: f.timeMs, h: f.rawH, v: f.rawV });
  if (e) seen.push({ event: e, quality: structuredClone(pipeline.quality) });
}
const asRecord = ({ decision, ...event }, quality, by = decision, src = source, lateMs = 0) => ({
  format: 'neurobridge-movement', version: 1, decidedAt: new Date().toISOString(),
  event: { ...event, context: { streamId: 'sim-check', sessionId: null, appVersion: 'check', sourceKind: src.kind, unit: src.unit, sampleRateHz: src.sampleRateHz, filters: { ...engine.filters }, calibrationProfileId: null, model: null } },
  quality, lateMs,
  decision: by.allowed ? { accepted: true, command: by.command } : { accepted: false, refusal: { code: !event.result.activatedCommand ? 'not_clear' : (CODES.find(([words]) => words.test(by.reason))?.[1] ?? (quality.tier === 'poor' || quality.tier === 'none' ? 'quality_too_low' : 'NO CODE')), text: by.reason } },
});
const json = (v) => JSON.parse(JSON.stringify(v));
check('the run holds used and refused movements', seen.some((s) => s.event.decision.allowed) && seen.some((s) => !s.event.decision.allowed) ? [] : [`${seen.length} movements`]);
for (const { event, quality } of seen) check(`real movement ${event.result.gesture}, ${event.decision.allowed ? 'used' : 'refused'}`, proposedProblems('movement-record', json(asRecord(event, quality))));

const clear = seen.find((s) => s.event.decision.allowed);
const good = { ...clear.quality, tier: 'good', issues: [] };
const state = { source, armed: true, quality: good, calibration: DEFAULT_CALIBRATION, calibrationProblems: [], cooldownMs: 300, lateMs: 0 };
const live = { ...source, kind: 'LIVE', unit: 'counts' };
const weak = { ...clear.event, result: { ...clear.event.result, confidence: 0.6 } };
for (const [code, change, event = clear.event] of [
  ['recorded_source', { source: { ...source, kind: 'RECORDED' } }], ['bench_only', { source: { ...live, benchOnly: true } }],
  ['not_armed', { armed: false }], ['not_calibrated', { source: live }], ['calibration_mismatch', { calibrationProblems: ['The filter was changed.'] }], ['too_late', { lateMs: 1500 }],
  ['quality_too_low', { quality: { ...good, tier: 'poor', issues: ['Too much noise.'] } }], ['not_certain_enough', { quality: { ...good, tier: 'fair', issues: ['Some noise.'] } }, weak],
]) {
  const now = { ...state, ...change };
  const doc = json(asRecord(event, now.quality, new CommandGate().decide(event, now), now.source, now.lateMs));
  const got = doc.decision.refusal?.code ?? 'accepted';
  check(`real gate refuses: ${code}`, [...proposedProblems('movement-record', doc), ...(got === code ? [] : [`got ${got}`])]);
}
const gate = new CommandGate();
gate.decide(clear.event, state);
const second = json(asRecord(clear.event, good, gate.decide(clear.event, state)));
check('real gate refuses: too_soon', [...proposedProblems('movement-record', second), ...(second.decision.refusal?.code === 'too_soon' ? [] : ['other answer'])]);

console.log(failed ? `\n${failed} of ${count} checks failed.` : `\n${count} checks passed. The proposal is not in force.`);
process.exitCode = failed ? 1 : 0;
