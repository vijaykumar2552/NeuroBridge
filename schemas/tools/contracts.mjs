/**
 * Loads the shared schemas and checks documents against them.
 * JSON Schema describes the shape. `semanticProblems` adds the rules that it cannot express.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

export const SCHEMAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V1 = path.join(SCHEMAS, 'v1');
const SUFFIX = '.schema.json';

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const schemaNames = () => readdirSync(V1).filter((f) => f.endsWith(SUFFIX)).map((f) => f.slice(0, -SUFFIX.length)).sort();

/** Line ends are made equal first: Git may store the same file with other ones on Windows. */
export const sha256 = (file) => createHash('sha256').update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false });
addFormats.default(ajv);
ajv.addKeyword('x-owner');
const ids = new Map();
for (const name of schemaNames()) {
  const schema = readJson(path.join(V1, name + SUFFIX));
  ids.set(name, schema.$id);
  ajv.addSchema(schema);
}

/** `format` of a document, and the schema it belongs to. Answers share one format. */
const BY_FORMAT = {
  'neurobridge-sample-batch': 'sample-batch',
  'neurobridge-recording': 'recording-file',
  'neurobridge-session': 'session-info',
  'neurobridge-dataset-entry': 'dataset-entry',
  'neurobridge-dataset-manifest': 'dataset-manifest',
  'neurobridge-model-input': 'model-input',
  'neurobridge-model-output': 'model-output',
  'neurobridge-model-manifest': 'model-manifest',
  'neurobridge-calibration': 'calibration-file',
  'neurobridge-command': 'communication-command',
  'neurobridge-request': 'api-request',
};
export const schemaOf = (doc) =>
  doc?.format === 'neurobridge-response' ? (doc.ok === false ? 'error-response' : 'api-response') : (BY_FORMAT[doc?.format] ?? null);

const increasing = (samples, at) => {
  const i = samples.findIndex((s, k) => k > 0 && s.timeMs <= samples[k - 1].timeMs);
  return i < 0 ? [] : [`time-order: ${at}/${i}/timeMs is not later than the sample before it`];
};

/** Rate shown by the time stamps. The middle step, so that single gaps do not matter. */
const rateProblem = (samples, declared, at) => {
  if (samples.length < 50) return [];
  const steps = samples.slice(1).map((s, i) => s.timeMs - samples[i].timeMs).sort((a, b) => a - b);
  const measured = 1000 / steps[steps.length >> 1];
  return Math.abs(measured - declared) <= declared * 0.02 ? [] : [`sample-rate: ${at} says ${declared} Hz, its time stamps show ${measured.toFixed(1)} Hz`];
};

const annotationProblems = (a, at, endMs = Infinity) => [
  ...(a.endMs > a.startMs ? [] : [`interval: ${at} ends before it begins`]),
  ...(a.endMs <= endMs ? [] : [`interval: ${at} ends after the recording`]),
];

const manifestProblems = (m) => {
  const out = [];
  const splits = new Map();
  const seen = new Set();
  m.entries.forEach((e, i) => {
    if (seen.has(e.id)) out.push(`duplicate: entry ${e.id} appears twice`);
    seen.add(e.id);
    if (e.evidenceClass !== m.evidenceClass) out.push(`evidence-mix: /entries/${i} is ${e.evidenceClass}, the manifest is ${m.evidenceClass}`);
    if (!e.licence.useCleared) out.push(`licence: /entries/${i} is not cleared for use`);
    if (e.split !== 'unassigned') splits.set(e.participantKey, (splits.get(e.participantKey) ?? new Set()).add(e.split));
  });
  for (const [who, where] of splits) if (where.size > 1) out.push(`split-leak: ${who} is in ${[...where].sort().join(' and ')}`);
  return out;
};

const RULES = {
  'sample-batch': (d) => [...increasing(d.samples, '/samples'), ...rateProblem(d.samples, d.source.sampleRateHz, '/samples')],
  'recording-file': (d) => [...increasing(d.frames, '/frames'), ...rateProblem(d.frames, d.sampleRateHz, '/frames')],
  'session-info': (d) => (d.endedAt !== null && Date.parse(d.endedAt) < Date.parse(d.startedAt) ? ['interval: the session ends before it begins'] : []),
  'gesture-annotation': (d) => annotationProblems(d, 'the annotation'),
  'dataset-entry': (d) => d.annotations.flatMap((a, i) => annotationProblems(a, `/annotations/${i}`, (d.signal.sampleCount * 1000) / d.signal.sampleRateHz)),
  'dataset-manifest': (d) => [...manifestProblems(d), ...d.entries.flatMap((e) => RULES['dataset-entry'](e))],
  'model-input': (d) => (d.endMs > d.startMs ? [] : ['interval: the segment ends before it begins']),
  'recognition-event': (d) => (d.endMs > d.startMs ? [] : ['interval: the event ends before it begins']),
  'model-output': (d) => {
    const out = [];
    const top = Math.max(...d.scores);
    if (Math.abs(d.confidence - top) > 1e-6) out.push('confidence: it is not the largest score');
    if (!d.rejected && d.scores[d.classes.indexOf(d.label)] !== top) out.push('label: it is not the class with the largest score');
    if (d.scoreKind === 'calibrated_probability' && Math.abs(d.scores.reduce((a, b) => a + b, 0) - 1) > 1e-3) out.push('probability: the scores do not add up to 1');
    return out;
  },
  'model-manifest': (d) => d.evaluation.flatMap((e, i) => [
    ...(e.correct + e.wrong + e.missed === e.trials ? [] : [`counts: /evaluation/${i} correct, wrong and missed do not add up to trials`]),
    ...(d.training.evidenceClass !== 'synthetic' || e.evidenceClass === 'synthetic' || e.split === 'participant_independent' ? [] : [`evidence-mix: /evaluation/${i} tests on people who cannot have been in the training`]),
  ]),
  'calibration-profile': (d) => (d.thresholds.doubleBlinkMaxGapMs > d.thresholds.doubleBlinkMinGapMs ? [] : ['interval: the longest gap is not longer than the shortest']),
  'calibration-file': (d) => RULES['calibration-profile'](d.profile),
  'api-request': (d) => (d.operation === 'signal.process' ? RULES['sample-batch'](d.payload.batch) : d.operation === 'recognition.classify' ? RULES['model-input'](d.payload) : d.operation === 'calibration.validate' ? RULES['calibration-profile'](d.payload.profile) : []),
  'api-response': (d) => (d.operation === 'signal.process' ? RULES['sample-batch'](d.result) : d.operation === 'recognition.classify' ? RULES['model-output'](d.result) : d.operation === 'model.describe' ? RULES['model-manifest'](d.result) : []),
};

/** Does this answer belong to this request? For tests and for the caller of an operation. */
export const pairProblems = (request, answer) => [
  ...(answer.requestId === request.requestId ? [] : ['pair: requestId differs']),
  ...(answer.operation === request.operation ? [] : ['pair: operation differs']),
  ...(answer.contractVersion.split('.')[0] === request.contractVersion.split('.')[0] ? [] : ['pair: other major contract version']),
  ...(Date.parse(answer.completedAt) >= Date.parse(request.sentAt) ? [] : ['pair: answered before it was asked']),
];

/** All problems of a document, as text. Empty means that it keeps the contract. */
export function problemsOf(name, doc) {
  const id = ids.get(name);
  if (!id || name === 'common') return [`schema: there is no schema named ${name}`];
  const validate = ajv.getSchema(id);
  if (!validate(doc)) {
    return validate.errors
      .filter((e) => e.keyword !== 'if')
      .map((e) => `${e.keyword}: ${e.instancePath || '/'} ${e.message}${e.params.additionalProperty ? ` (${e.params.additionalProperty})` : ''}`);
  }
  return RULES[name]?.(doc) ?? [];
}
