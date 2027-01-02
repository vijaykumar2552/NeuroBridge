/**
 * node validate.mjs                          checks schemas, manifest, examples, and JSON in the documents
 * node validate.mjs file.json [...]          checks files written by a team; the schema follows from "format"
 * node validate.mjs --schema=NAME file.json  the same for shapes without "format"
 * node validate.mjs --write-manifest         project lead only: after an approved change of a schema
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SCHEMAS, pairProblems, problemsOf, readJson, schemaNames, schemaOf, sha256 } from './contracts.mjs';

const args = process.argv.slice(2);
const wanted = args.find((a) => a.startsWith('--schema='))?.slice(9);
const given = args.filter((a) => !a.startsWith('--'));
const manifestFile = path.join(SCHEMAS, 'manifest.json');
let failed = 0;
const report = (ok, what, problems = []) => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok   ' : 'FAIL '} ${what}${ok ? '' : problems.map((p) => `\n        ${p}`).join('')}`);
};

/** Files that every repository must hold unchanged. */
const shared = () => [
  ...schemaNames().map((n) => `v1/${n}.schema.json`),
  ...readdirSync(path.join(SCHEMAS, 'fixtures/v1')).filter((f) => f.endsWith('.json')).sort().map((f) => `fixtures/v1/${f}`),
];
const hashes = () => Object.fromEntries(shared().map((f) => [f, sha256(path.join(SCHEMAS, f))]));

function checkFiles(files) {
  for (const file of files) {
    let doc;
    try {
      doc = readJson(file);
    } catch (e) {
      report(false, file, [`json: ${e.message}`]);
      continue;
    }
    const name = wanted ?? schemaOf(doc);
    const problems = name ? problemsOf(name, doc) : ['schema: no known "format"; name one with --schema='];
    report(problems.length === 0, `${file} (${name ?? '?'})`, problems.slice(0, 20));
  }
}

function checkManifest() {
  const manifest = readJson(manifestFile);
  const now = hashes();
  const changed = [...new Set([...Object.keys(manifest.files), ...Object.keys(now)])].filter((f) => manifest.files[f] !== now[f]);
  report(changed.length === 0, `manifest: ${Object.keys(now).length} shared files unchanged since contract ${manifest.contractVersion}`, changed);
}

function checkExamples() {
  const valid = path.join(SCHEMAS, 'examples/v1/valid');
  const covered = new Set();
  for (const f of readdirSync(valid).sort()) {
    const name = f.split('.')[0];
    covered.add(name);
    const problems = problemsOf(name, readJson(path.join(valid, f)));
    report(problems.length === 0, `valid/${f}`, problems);
  }
  // An answer in the examples belongs to the request for the same operation.
  const load = (prefix) => readdirSync(valid).filter((f) => f.startsWith(prefix)).map((f) => [f, readJson(path.join(valid, f))]);
  const requests = new Map(load('api-request').map(([, r]) => [r.operation, r]));
  for (const [f, answer] of [...load('api-response'), ...load('error-response')]) {
    const request = requests.get(answer.operation);
    const problems = request ? pairProblems(request, answer) : [`pair: no example asks for ${answer.operation}`];
    report(problems.length === 0, `valid/${f} answers the request for ${answer.operation}`, problems);
  }
  const missing = schemaNames().filter((n) => n !== 'common' && !covered.has(n));
  report(missing.length === 0, 'every schema has a valid example', missing);

  // Each of these must fail, and for the reason it was made for.
  const invalid = path.join(SCHEMAS, 'examples/v1/invalid');
  for (const f of readdirSync(invalid).sort()) {
    const { expect, data } = readJson(path.join(invalid, f));
    const problems = problemsOf(f.split('.')[0], data);
    report(problems.some((p) => p.startsWith(`${expect}:`)), `invalid/${f} is refused (${expect})`, problems.length ? problems : ['it was accepted']);
  }
}

/** In a document, an answer must follow the request that it belongs to. */
function checkPairs(file, text) {
  let request = null;
  for (const m of text.matchAll(/<!-- schema: (api-request|api-response|error-response) -->\n+```json\n([\s\S]*?)```/g)) {
    const doc = JSON.parse(m[2]);
    if (m[1] === 'api-request') request = doc;
    else report(request !== null && pairProblems(request, doc).length === 0, `${file}: the ${m[1]} example answers the request before it`, request ? pairProblems(request, doc) : ['pair: no request before it']);
  }
}

/** Every ```json block of the specification that follows a line <!-- schema: NAME --> is checked. */
function checkDocuments() {
  const docs = path.resolve(SCHEMAS, '../docs');
  if (!existsSync(docs)) return;
  const files = readdirSync(docs, { recursive: true }).map(String).filter((f) => /NEUROBRIDGE_[A-Z_]+\.md$/.test(f) && !f.startsWith('archive')).sort();
  let count = 0;
  for (const f of files) {
    const text = readFileSync(path.join(docs, f), 'utf8').replace(/\r\n/g, '\n');
    checkPairs(f, text);
    for (const m of text.matchAll(/(?:<!-- schema: ([a-z-]+) -->\n+)?```json\n([\s\S]*?)```/g)) {
      count += 1;
      let problems;
      try {
        const doc = JSON.parse(m[2]);
        problems = m[1] ? problemsOf(m[1], doc) : [];
      } catch (e) {
        problems = [`json: ${e.message}`];
      }
      if (problems.length) report(false, `${f}: example ${count} (${m[1] ?? 'plain JSON'})`, problems);
    }
  }
  report(true, `${count} JSON examples in the documents were read`);
}

if (args.includes('--write-manifest')) {
  const old = existsSync(manifestFile) ? readJson(manifestFile) : { contractVersion: '1.0.0', status: 'proposed' };
  writeFileSync(manifestFile, `${JSON.stringify({ contractVersion: old.contractVersion, status: old.status, files: hashes() }, null, 2)}\n`);
  console.log('manifest.json written. Raise contractVersion by hand as the JSON Schema standard says.');
} else if (given.length) {
  checkFiles(given);
} else {
  checkManifest();
  checkExamples();
  checkDocuments();
}
if (failed) console.log(`\n${failed} ${failed === 1 ? 'check' : 'checks'} failed.`);
process.exitCode = failed ? 1 : 0;
