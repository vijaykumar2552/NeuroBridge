/**
 * node docs.mjs           fills the generated parts of the documents and builds the PDF (project lead only)
 * node docs.mjs --check   changes nothing; fails if a generated part is out of date
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Marked } from 'marked';
import { SCHEMAS, readJson, schemaNames } from './contracts.mjs';

const DOCS = path.resolve(SCHEMAS, '../docs');
const PARTS = [
  ['', 'NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION.md'],
  ['A', 'architecture/NEUROBRIDGE_ARCHITECTURE.md'],
  ['B', 'contracts/NEUROBRIDGE_DATA_CONTRACT.md'],
  ['C', 'contracts/NEUROBRIDGE_API_CONTRACT.md'],
  ['D', 'contracts/NEUROBRIDGE_JSON_SCHEMA_STANDARD.md'],
  ['E', 'integration/NEUROBRIDGE_INTEGRATION_STANDARD.md'],
  ['F', 'research/NEUROBRIDGE_RESEARCH_EVIDENCE_REGISTER.md'],
  ['G', 'research/NEUROBRIDGE_DATASET_SUITABILITY_MATRIX.md'],
  ['H', 'research/NEUROBRIDGE_OPEN_SOURCE_PROJECT_REVIEW.md'],
  ['I', 'decisions/NEUROBRIDGE_OPEN_DECISIONS_AND_APPROVALS.md'],
  ['J', 'team/NEUROBRIDGE_TEAM_RESPONSIBILITY_AND_HANDOFF.md'],
  ['K', 'quality/NEUROBRIDGE_RELEASE_ACCEPTANCE_CHECKLIST.md'],
  ['L', 'quality/NEUROBRIDGE_TECHNICAL_CORRECTION_REGISTER.md'],
  ['M', 'quality/NEUROBRIDGE_SPECIFICATION_VALIDATION_REPORT.md'],
  ['N', 'team/NEUROBRIDGE_WORK_PLAN.md'],
  ['O', 'integration/NEUROBRIDGE_OWNERSHIP_AND_MERGE_PLAN.md'],
  ['P', 'contracts/NEUROBRIDGE_CONTRACT_1_2_0_PROPOSAL.md'],
  ['Q', 'quality/NEUROBRIDGE_G0_AUDIT.md'],
  ['R', 'team/NEUROBRIDGE_EXECUTION_TRACKER.md'],
];
const read = (f) => readFileSync(path.join(DOCS, f), 'utf8').replace(/\r\n/g, '\n');
const schema = (name) => readJson(path.join(SCHEMAS, 'v1', `${name}.schema.json`));
const common = schema('common').$defs;

// ---- Generated parts of the documents -------------------------------------------------

/** Follows a reference; text beside the reference wins over the text at its target. */
function resolve(node, own) {
  if (!node?.$ref) return [node, null, own];
  const [file, at] = node.$ref.split('#/$defs/');
  const name = file ? file.replace('.schema.json', '') : null;
  const home = name ? (name === 'common' ? { $defs: common } : schema(name)) : own;
  const target = at ? home.$defs[at] : home;
  const { $ref, ...rest } = node;
  return [{ ...target, ...rest }, at ?? name, home];
}
const code = (v) => `\`${JSON.stringify(v)}\``;
function typeOf(node, own) {
  const [n, name, home] = resolve(node, own);
  if (n.const !== undefined) return code(n.const);
  if (n.enum) return n.enum.map(code).join(', ');
  if (n.oneOf || n.anyOf) return (n.oneOf ?? n.anyOf).map((x) => typeOf(x, home)).join(' or ');
  const types = [n.type ?? 'any'].flat();
  const limits = [
    n.minimum !== undefined && `≥ ${n.minimum}`, n.exclusiveMinimum !== undefined && `> ${n.exclusiveMinimum}`,
    n.maximum !== undefined && `≤ ${n.maximum}`, n.exclusiveMaximum !== undefined && `< ${n.exclusiveMaximum}`,
    n.minItems !== undefined && n.minItems === n.maxItems ? `${n.minItems} items` : n.minItems !== undefined && `at least ${n.minItems}`,
  ].filter(Boolean).join(', ');
  const inner = types.includes('array') && n.items ? ` of ${typeOf(n.items, home)}` : '';
  const label = types.includes('object') && name ? `object \`${name}\`` : types.join(' or ') + inner;
  return label + (limits ? `, ${limits}` : '');
}
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
function rows(node, own, prefix, out) {
  for (const [key, child] of Object.entries(node.properties ?? {})) {
    const [n, name, home] = resolve(child, own);
    out.push(`| \`${prefix}${key}\` | ${cell(typeOf(child, own))} | ${node.required?.includes(key) ? 'yes' : 'no'} | ${cell(n.description)} |`);
    // Objects with a name have their own table; the others are listed here.
    if (n.properties && !name) rows(n, home, `${prefix}${key}.`, out);
    const [item, itemName, itemHome] = n.items ? resolve(n.items, home) : [];
    if (item?.properties && !itemName) rows(item, itemHome, `${prefix}${key}[].`, out);
  }
  return out;
}
const HEAD = '| Field | Type and limits | Required | Meaning |\n|---|---|---|---|';
function fieldTables() {
  const out = [];
  for (const name of schemaNames().filter((n) => n !== 'common')) {
    const s = schema(name);
    out.push(`### ${s.title}: \`${name}\``, s.description ?? '');
    const list = rows(s, s, '', []);
    if (list.length) out.push([HEAD, ...list].join('\n'));
    for (const [def, d] of Object.entries(s.$defs ?? {})) {
      if (d.properties) out.push(`Part \`${def}\`${d.description ? `: ${d.description}` : ''}`, [HEAD, ...rows(d, s, '', [])].join('\n'));
    }
  }
  out.push('### Shared definitions: `common`', 'Used by the schemas above.');
  const simple = Object.entries(common).filter(([, d]) => !d.properties);
  out.push(['| Name | Type and limits | Meaning |', '|---|---|---|', ...simple.map(([k, d]) => `| \`${k}\` | ${cell(typeOf(d, { $defs: common }))} | ${cell(d.description)} |`)].join('\n'));
  for (const [k, d] of Object.entries(common).filter(([, x]) => x.properties)) out.push(`Part \`${k}\`${d.description ? `: ${d.description}` : ''}`, [HEAD, ...rows(d, { $defs: common }, '', [])].join('\n'));
  return out.filter(Boolean).join('\n\n');
}
const index = () => ['| Schema | Shape | Owner |', '|---|---|---|', ...schemaNames().map((n) => `| [\`${n}\`](../../schemas/v1/${n}.schema.json) | ${schema(n).title} | ${schema(n)['x-owner']} |`)].join('\n');

const between = (text, name, body) => text.replace(new RegExp(`(<!-- ${name} -->\\n)[\\s\\S]*?(<!-- /${name} -->)`), (_, a, b) => `${a}\n${body}\n\n${b}`);
function fill(text) {
  let t = between(between(text, 'schema-index', index()), 'schema-fields', fieldTables());
  // The marker stays, so that the example can be refreshed from its file at any time.
  t = t.replace(/<!-- example: ([a-z-]+) (\S+) -->\n(?:<!-- schema: [a-z-]+ -->\n```json\n[\s\S]*?```\n)?/g, (_, name, file) => {
    const doc = readJson(path.join(SCHEMAS, 'examples/v1/valid', `${file}.json`));
    return `<!-- example: ${name} ${file} -->\n<!-- schema: ${name} -->\n\`\`\`json\n${compact(doc)}\n\`\`\`\n`;
  });
  return t;
}
/** JSON with short objects and lists on one line. */
function compact(v, indent = '') {
  const flat = JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ');
  if (typeof v !== 'object' || v === null || (indent && flat.length + indent.length <= 92)) return flat;
  const next = `${indent}  `;
  return Array.isArray(v)
    ? `[\n${v.map((x) => next + compact(x, next)).join(',\n')}\n${indent}]`
    : `{\n${Object.entries(v).map(([k, x]) => `${next}${JSON.stringify(k)}: ${compact(x, next)}`).join(',\n')}\n${indent}}`;
}

const check = process.argv.includes('--check');
let stale = 0;
for (const [, file] of PARTS) {
  const before = read(file);
  const after = fill(before);
  if (before === after) continue;
  stale += 1;
  console.log(`${check ? 'out of date' : 'updated'}: ${file}`);
  if (!check) writeFileSync(path.join(DOCS, file), after);
}
if (check) {
  console.log(stale ? 'Run node docs.mjs.' : 'Generated parts are up to date.');
  process.exit(stale ? 1 : 0);
}

// ---- PDF --------------------------------------------------------------------------------

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s) => s.toLowerCase().replace(/<[^>]+>|&[a-z]+;/g, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/ /g, '-');
const partOf = (file) => PARTS.findIndex(([, f]) => path.join(DOCS, f) === file);
const toc = [];
/** Sources such as R01, D01, OS01 or S01: the row that describes them, so that a citation can lead there. */
const sources = new Set();

function html(i) {
  const [letter, file] = PARTS[i];
  const dir = path.dirname(path.join(DOCS, file));
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        const id = depth === 1 ? `p${i}` : `p${i}-${slug(text)}`;
        const inner = this.parser.parseInline(tokens);
        const label = depth === 1 && letter ? `Annex ${letter}. ${inner.replace(/^NeuroBridge (\w)/, (_, c) => c.toUpperCase())}` : inner;
        if (depth <= 2) toc.push({ depth, id, label, letter });
        return `<h${depth} id="${id}">${label}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        if (/^https?:/.test(href)) return `<a href="${escape(href)}">${inner}</a>`;
        const [target, hash] = href.split('#');
        const n = target ? partOf(path.resolve(dir, decodeURI(target))) : i;
        if (n >= 0) return `<a href="#p${n}${hash ? `-${hash}` : ''}">${inner}</a>`;
        // Files that are not in the PDF: name the place in the repository instead.
        const where = path.relative(path.resolve(DOCS, '..'), path.resolve(dir, decodeURI(target))).replace(/\\/g, '/');
        return where.includes(inner.replace(/<[^>]+>|\/$|\/(?=<)/g, '')) ? inner : `${inner} (<code>${escape(where)}</code>)`;
      },
      image({ href, text }) {
        const svg = readFileSync(path.resolve(dir, href));
        return `<figure><img alt="${escape(text)}" src="data:image/svg+xml;base64,${svg.toString('base64')}"><figcaption>${escape(text)}</figcaption></figure>`;
      },
      table(token) {
        const source = (cells) => {
          const name = letter >= 'F' && letter <= 'H' ? cells[0].text.match(/^\**((?:R|D|OS|S)\d\d)[a-d]?\b/)?.[1] : null;
          if (!name || sources.has(name)) return '';
          sources.add(name);
          return ` id="source-${name}"`;
        };
        const row = (cells, tag) => `<tr${tag === 'td' ? source(cells) : ''}>${cells.map((c) => `<${tag}${/^(#|ID|[A-Z]{1,2}-?\d+)$/.test(c.text) ? ' class="id"' : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`;
        const empty = token.header.every((c) => !c.text.trim());
        return `<table class="c${token.header.length}">${empty ? '' : `<thead>${row(token.header, 'th')}</thead>`}<tbody>${token.rows.map((r) => row(r, 'td')).join('')}</tbody></table>\n`;
      },
    },
  });
  return `<section class="part${letter === 'G' ? ' wide' : ''}">${marked.parse(read(file))}</section>`;
}

const body = PARTS.map((_, i) => html(i)).join('\n').replace(/\[((?:R|D|OS|S)\d\d)\]/g, '<a href="#source-$1">[$1]</a>');
const { contractVersion, status } = readJson(path.join(SCHEMAS, 'manifest.json'));
const facts = Object.fromEntries([...read(PARTS[0][1]).matchAll(/^\| (Version|Research date|Approval) \| ([^|\n]+) \|$/gm)].map((m) => [m[1], m[2].replace(/\*/g, '')]));
const contents = (pages) => toc.map((t) => `<a class="t${t.depth}" data-page="${pages.get(t.id) ?? ''}" href="#${t.id}"><span>${t.label}</span></a>`).join('\n');
const render = (pages) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>NeuroBridge Master Technical Specification ${facts.Version}</title><style>
@page { size: A4; margin: 18mm 16mm 18mm; @bottom-left { content: "NeuroBridge specification ${facts.Version}, ${status}"; font: 8pt "Segoe UI", sans-serif; color: #5a6672 } @bottom-right { content: counter(page) " / " counter(pages); font: 8pt "Segoe UI", sans-serif; color: #5a6672 } }
@page wide { size: A4 landscape }
@page cover { margin: 0; @bottom-left { content: none } @bottom-right { content: none } }
* { box-sizing: border-box } html { -webkit-print-color-adjust: exact }
body { margin: 0; font: 9.5pt/1.45 "Segoe UI", sans-serif; color: #17212b }
.cover { page: cover; height: 297mm; padding: 62mm 24mm 24mm; background: #0f2e3d; color: #fff; display: flex; flex-direction: column; break-after: page }
.cover .title { font-size: 34pt; line-height: 1.12; font-weight: 600; margin: 0 0 8mm } .cover p { font-size: 13pt; margin: 0; color: #cfe0e8; max-width: 130mm }
.cover table { margin: auto 0 0; font-size: 10.5pt; color: #fff } .cover td { border: 0; border-top: .3mm solid #4b6b7a; padding: 2.6mm 0; background: none } .cover td:first-child { width: 45mm; color: #a9c4d0 }
.toc { break-after: page } .toc h1 { break-before: auto } .toc a { display: block; color: inherit; text-decoration: none } .toc { columns: 2; column-gap: 9mm } .toc h1 { column-span: all }
.toc .t1 { font-weight: 600; margin: 3mm 0 .6mm; break-after: avoid } .toc .t2 { font-size: 8.5pt; padding-left: 3mm; line-height: 1.5 } .toc a { display: flex; justify-content: space-between; gap: 3mm } .toc a::after { content: attr(data-page) }
.part { break-before: page } .wide { page: wide } .c11 { font-size: 7.2pt } h1 { font-size: 21pt; line-height: 1.2; margin: 0 0 5mm; color: #0f2e3d } h2 { font-size: 14pt; margin: 8mm 0 2.5mm; color: #0f2e3d } h3 { font-size: 11pt; margin: 5.5mm 0 1.8mm } h4 { font-size: 10pt; margin: 4.5mm 0 1.5mm }
h1, h2, h3, h4 { break-after: avoid } p, ul, ol { margin: 0 0 2.6mm } ul, ol { padding-left: 5.5mm } li { margin: .6mm 0 } a { color: #0b5f86 }
table { width: 100%; border-collapse: collapse; margin: 1.5mm 0 4mm; font-size: 8.3pt; line-height: 1.36 } th { text-align: left; background: #e3ecf0; font-weight: 600 } th, td { border: .2mm solid #c5d0d6; padding: 1.1mm 1.6mm; vertical-align: top; overflow-wrap: break-word } tr { break-inside: avoid } thead { display: table-header-group }
.c2 td:first-child { width: 38mm } .c6, .c7 { font-size: 7.4pt } .c8 { font-size: 6.9pt; table-layout: fixed } .c8 th:nth-child(1) { width: 6.5% } .c8 th:nth-child(2) { width: 13% } .c8 th:nth-child(3) { width: 18% } .c8 th:nth-child(6) { width: 6.5% } .c8 th:nth-child(7) { width: 9.5% } .c8 th:nth-child(8) { width: 21% }
.c8 td, .c7 td code, .c6 td code { overflow-wrap: anywhere } .id { white-space: nowrap }
code { font: .92em Consolas, monospace; background: #eef3f5; padding: 0 .6mm; border-radius: .6mm } pre { background: #f3f6f8; border: .2mm solid #d3dce1; border-radius: 1mm; padding: 2.4mm 3mm; margin: 1.5mm 0 4mm; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 7.9pt; line-height: 1.38 } pre code { background: none; padding: 0 }
figure { margin: 3mm 0 5mm; break-inside: avoid; text-align: center } figure img { max-width: 100%; max-height: 215mm } figcaption { font-size: 8pt; color: #5a6672; margin-top: 1mm } input[type=checkbox] { margin: 0 1.5mm 0 0 }
</style></head><body>
<div class="cover"><div class="title">NeuroBridge<br>Master Technical Specification</div><p>Architecture, contracts, technology and integration rules for Team A, Team B and the project lead</p>
<table><tr><td>Version</td><td>${facts.Version}</td></tr><tr><td>Contract version</td><td>${contractVersion}</td></tr><tr><td>Research date</td><td>${facts['Research date']}</td></tr><tr><td>Approval status</td><td>${facts.Approval}</td></tr></table></div>
<nav class="toc"><h1>Contents</h1>${contents(pages)}</nav>
${body}</body></html>`;

const page = render(new Map());
// Every link inside the PDF must lead somewhere.
const ids = new Set([...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
const dead = [...new Set([...page.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]))].filter((id) => !ids.has(id));
if (dead.length) throw new Error(`Links without a target: ${dead.join(', ')}`);

const chrome = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!chrome) throw new Error('Chrome was not found. Set CHROME_PATH.');
const dir = mkdtempSync(path.join(tmpdir(), 'nb-docs-'));
const out = path.join(DOCS, `NEUROBRIDGE_MASTER_TECHNICAL_SPECIFICATION_v${facts.Version}_${status.toUpperCase()}.pdf`);
/** Page of each heading, read from the link targets that Chrome writes into the PDF. */
function pagesIn(file) {
  const raw = readFileSync(file, 'latin1');
  const objects = new Map([...raw.matchAll(/(?:^|\n)(\d+) 0 obj\r?\n?([\s\S]*?)endobj/g)].map((m) => [m[1], m[2]]));
  const order = [];
  const walk = (id) => {
    const o = objects.get(id) ?? '';
    const kids = /\/Type\s*\/Pages\b/.test(o) && o.match(/\/Kids\s*\[([^\]]*)\]/);
    if (kids) for (const k of kids[1].matchAll(/(\d+) 0 R/g)) walk(k[1]);
    else order.push(id);
  };
  walk(raw.match(/\/Type\s*\/Catalog[\s\S]*?\/Pages (\d+) 0 R/)?.[1] ?? raw.match(/\/Pages (\d+) 0 R/)?.[1]);
  const at = new Map();
  for (const t of toc) {
    const i = raw.indexOf(`/${t.id} [`);
    const found = i < 0 ? null : raw.slice(i).match(/\[(\d+) 0 R/);
    if (found) at.set(t.id, order.indexOf(found[1]) + 1);
  }
  return at;
}
function print(file, html) {
  writeFileSync(file, html);
  const started = Date.now();
  execFileSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(dir, 'profile')}`, '--generate-pdf-document-outline', '--no-pdf-header-footer', `--print-to-pdf=${out}`, pathToFileURL(file).href], { stdio: 'pipe', timeout: 110_000 });
  if (!existsSync(out) || statSync(out).mtimeMs < started - 2000) throw new Error('Chrome wrote no PDF.');
}
try {
  const file = path.join(dir, 'spec.html');
  print(file, page);
  const pages = pagesIn(out);
  if (pages.size < toc.length) console.log(`Page numbers found for ${pages.size} of ${toc.length} headings.`);
  print(file, render(pages));
  console.log(`PDF written, ${(statSync(out).size / 1e6).toFixed(1)} MB`);
} finally {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* Chrome may still hold its profile; the folder is temporary */ }
}
