/** Counts about recognised movements, for looking at. Nothing here changes how movements are recognised or used. */
import { Answer, IntendedMovement, SeenMovement } from '../engine/insight';
import { GestureCommand } from '../engine/types';

export interface ConfidenceBin {
  from: number;
  to: number;
  used: number;
  held: number;
}

const BINS = 10;

/**
 * How often each confidence occurred, in steps of 10 %. A movement that was turned down before its confidence was
 * calculated has the value 0. It is counted apart, because 0 would look like a judgement.
 */
export function confidenceSpread(movements: readonly SeenMovement[]): { bins: ConfidenceBin[]; calculated: number; without: number; middle: number | null } {
  const bins = Array.from({ length: BINS }, (_, i) => ({ from: i / BINS, to: (i + 1) / BINS, used: 0, held: 0 }));
  const values: number[] = [];
  for (const m of movements) {
    if (!(m.confidence > 0)) continue;
    values.push(m.confidence);
    bins[Math.min(BINS - 1, Math.floor(m.confidence * BINS + 1e-9))][m.used ? 'used' : 'held'] += 1;
  }
  values.sort((a, b) => a - b);
  const half = values.length >> 1;
  const middle = values.length === 0 ? null : values.length % 2 ? values[half] : (values[half - 1] + values[half]) / 2;
  return { bins, calculated: values.length, without: movements.length - values.length, middle };
}

/** Why movements were not used, most frequent first. Measured numbers differ each time, so they become “…”. */
export function reasonsNotUsed(movements: readonly SeenMovement[]): Array<{ reason: string; times: number }> {
  const times = new Map<string, number>();
  for (const m of movements) {
    if (m.used) continue;
    const reason = m.reason.replace(/-?\d+(?:[.,]\d+)?/g, '…');
    times.set(reason, (times.get(reason) ?? 0) + 1);
  }
  return [...times].map(([reason, n]) => ({ reason, times: n })).sort((a, b) => b.times - a.times);
}

export const COMMANDS: GestureCommand[] = ['left', 'right', 'blink', 'double_blink'];
export type Given = GestureCommand | 'nothing';
/** Rows: what was meant. Columns: what was given. `nothing` and `nothing` has no number, because rest has no count. */
export type Confusion = Record<Given, Record<Given, number>>;

/** The same time an intended movement may stay undecided as in `scoreMeant`. */
const STILL_OPEN_MS = 1000;

/**
 * Every movement that was asked for against its first answer. An answer without one, and every further answer to the
 * same one, stands in the row “nothing”. The diagonal is therefore the number of right commands of `scoreMeant`.
 */
export function confusionOf(answers: readonly Answer[], intended: readonly IntendedMovement[], untilMs = Infinity): Confusion {
  const all: Given[] = [...COMMANDS, 'nothing'];
  const table = Object.fromEntries(all.map((r) => [r, Object.fromEntries(all.map((c) => [c, 0]))])) as Confusion;
  const settled = new Set(intended.filter((m) => m.endMs + STILL_OPEN_MS <= untilMs));
  const answered = new Set<IntendedMovement>();
  for (const a of answers) {
    const meant = intended.find((m) => a.startMs < m.endMs && a.endMs > m.startMs) ?? null;
    if (meant && !settled.has(meant)) continue;
    if (meant?.command && !answered.has(meant)) {
      answered.add(meant);
      table[meant.command][a.command] += 1;
    } else table.nothing[a.command] += 1;
  }
  for (const m of settled) if (m.command && !answered.has(m)) table[m.command].nothing += 1;
  return table;
}

/** Null when one of the two is not known. Zero when both are zero. */
export const f1 = (precision: number | null, recall: number | null): number | null =>
  precision === null || recall === null ? null : precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

/** Parts of the confidence, as `recognizeGestureFromWindow` adds them up. For showing only; a test compares the two. */
export const WEIGHTS = { thresholdMargin: 0.45, noiseSeparation: 0.3, channelPurity: 0.25, timingMatch: 0.15 } as const;
