import type { DiagnosticEvent } from '../utils/diagnostics';

export const SEVERITIES = ['ERROR', 'WARNING', 'INFO', 'DEBUG'] as const;
export type Severity = (typeof SEVERITIES)[number];
export type LogPart = NonNullable<DiagnosticEvent['part']>;

export interface LogEntry {
  at: number;
  severity: Severity;
  part: LogPart;
  text: string;
}

const FROM_TONE: Record<DiagnosticEvent['tone'], Severity> = { info: 'INFO', ok: 'INFO', warn: 'WARNING', bad: 'ERROR' };

export const asEntries = (events: readonly DiagnosticEvent[], part: LogPart, severity?: Severity): LogEntry[] =>
  events.map((e) => ({ at: e.at, severity: severity ?? FROM_TONE[e.tone], part: e.part ?? part, text: e.text }));

/** One log in the order of time. Entries of the same moment keep the order in which the lists are given. */
export function mergeLogs(...lists: LogEntry[][]): LogEntry[] {
  return lists.flat().sort((a, b) => a.at - b.at);
}

export function filterLog(entries: readonly LogEntry[], severities: ReadonlySet<Severity>, part: LogPart | 'all', words = ''): LogEntry[] {
  const wanted = words.trim().toLowerCase();
  return entries.filter((e) => severities.has(e.severity) && (part === 'all' || e.part === part) && (!wanted || e.text.toLowerCase().includes(wanted)));
}

const two = (n: number) => String(n).padStart(2, '0');
/** Time of day on this computer, with milliseconds. */
export function clock(at: number): string {
  const d = new Date(at);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}
const day = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

/** For copying and saving: one line for each entry, in fixed columns. */
export const logText = (entries: readonly LogEntry[]): string =>
  entries.map((e) => `${day(e.at)} ${clock(e.at)}  ${e.severity.padEnd(7)}  ${e.part.padEnd(8)}  ${e.text}`).join('\n');
