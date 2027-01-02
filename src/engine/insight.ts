import { EVENT_DURATIONS_MS, EVENT_SHORT_LABELS, EogEventType } from '../utils/eogSimulator';
import { ConfidenceBreakdown, ExperimentalThresholds, GestureRecognitionResult, RecognizedGestureKind } from '../utils/gestureCalibration';
import type { GatedEvent } from './pipeline';
import { RecordingMarker } from './recording';
import { DEFAULT_TUNING } from './streamingRecognizer';
import { GestureCommand, PipelineSample, QualityReport, QualityTier } from './types';

/**
 * What the pipeline found and decided, kept for looking at it. It only takes notes: nothing in here is read by the
 * recognition or by the command gate. Everything is bounded, so a session of any length needs the same memory.
 */

/** Movements that are kept with everything known about them. */
export const MOVEMENTS_KEPT = 300;
/** Of these, the newest that also keep the signal they were judged on. */
export const SHAPES_KEPT = 40;
/** Seconds of the trend that are kept of a running source. */
export const TREND_SECONDS = 600;
export const SHAPE_BEFORE_MS = 400;
export const SHAPE_AFTER_MS = 1200;

/** The signal around a movement as the recognition saw it: after its filters, measured from the resting level. */
export interface MovementShape {
  /** Milliseconds from the beginning of the movement. NaN marks a place where samples are missing. */
  t: number[];
  h: number[];
  v: number[];
}

export interface SeenMovement {
  id: number;
  /** Time of day at which it was decided. */
  wallTime: number;
  /** Clock of the signal. */
  startMs: number;
  endMs: number;
  gesture: RecognizedGestureKind;
  /** The recognition was sure enough of it. Whether it was used is another question. */
  recognised: boolean;
  /** It became a command. */
  used: boolean;
  /** Why it was used or not, in the words of the part that decided it. */
  reason: string;
  confidence: number;
  parts: ConfidenceBreakdown;
  metrics: GestureRecognitionResult['metrics'];
  /** Distance from rest that had to be reached. */
  limits: { left: number; right: number; blink: number };
  /** Width of the first blink at half its height, and the shortest that counts as deliberate. Null: not known. */
  blinkWidthMs: number | null;
  deliberateFromMs: number | null;
  quality: QualityReport;
  /** Resting level it was measured from. */
  rest: { h: number; v: number };
  /** How late its last sample arrived. */
  lateMs: number;
  /** Computing time of the sample that decided it. Null when it was not measured. */
  workMs: number | null;
  /** Null for older ones. */
  shape: MovementShape | null;
}

export interface TrendPoint {
  /** Whole seconds on the clock of the signal. */
  second: number;
  samples: number;
  missing: number;
  /** Pauses after which nobody knows how many samples are missing. */
  pauses: number;
  /** The worst that was measured in this second. */
  tier: QualityTier;
  noise: number;
  /** Lowest and highest filtered value. */
  hLo: number;
  hHi: number;
  vLo: number;
  vHi: number;
  /** The received value never changed in this second. */
  flatH: boolean;
  flatV: boolean;
}

export interface GestureCount {
  used: number;
  held: number;
}

const RANK: Record<QualityTier, number> = { none: 0, good: 1, fair: 2, poor: 3 };
const noCounts = (): Record<RecognizedGestureKind, GestureCount> => ({
  left: { used: 0, held: 0 },
  right: { used: 0, held: 0 },
  blink: { used: 0, held: 0 },
  double_blink: { used: 0, held: 0 },
  uncertain: { used: 0, held: 0 },
  no_event: { used: 0, held: 0 },
});

export class SessionInsight {
  /** Newest last. A new list with every change, so that a screen can tell whether there is something new. */
  movements: readonly SeenMovement[] = [];
  /** Oldest first. The last point is still being filled. */
  trend: TrendPoint[] = [];
  /** Movements the simulator was asked for, with what was meant by them. */
  intended: IntendedMovement[] = [];
  /** Since the source began, whatever is still kept of it. */
  counts = noCounts();
  samples = 0;
  missing = 0;
  pauses = 0;
  firstMs: number | null = null;
  lastMs = 0;
  /** Seconds of each quality since the source began. */
  secondsOf: Record<QualityTier, number> = { good: 0, fair: 0, poor: 0, none: 0 };

  /** First received values of the running second. */
  private raw = { h: NaN, v: NaN };
  /** Movements whose picture still misses its end. */
  private open: SeenMovement[] = [];

  constructor(private readonly keep = { trend: TREND_SECONDS, movements: MOVEMENTS_KEPT }) {}

  /** For every sample that the pipeline accepted. */
  sample(s: PipelineSample, quality: QualityReport, missing = 0, afterPause = false): void {
    const second = Math.floor(s.timeMs / 1000);
    let p = this.trend[this.trend.length - 1];
    if (!p || p.second !== second) {
      if (p) this.secondsOf[p.tier] += 1;
      p = { second, samples: 0, missing: 0, pauses: 0, tier: 'none', noise: 0, hLo: Infinity, hHi: -Infinity, vLo: Infinity, vHi: -Infinity, flatH: true, flatV: true };
      this.raw = { h: s.rawH, v: s.rawV };
      this.trend.push(p);
      if (this.trend.length > this.keep.trend) this.trend.shift();
    }
    p.samples += 1;
    p.missing += missing;
    if (RANK[quality.tier] > RANK[p.tier]) p.tier = quality.tier;
    if (quality.tier !== 'none' && quality.noise > p.noise) p.noise = quality.noise;
    if (s.h < p.hLo) p.hLo = s.h;
    if (s.h > p.hHi) p.hHi = s.h;
    if (s.v < p.vLo) p.vLo = s.v;
    if (s.v > p.vHi) p.vHi = s.v;
    if (s.rawH !== this.raw.h) p.flatH = false;
    if (s.rawV !== this.raw.v) p.flatV = false;
    if (afterPause) {
      p.pauses += 1;
      this.pauses += 1;
    }
    this.samples += 1;
    this.missing += missing;
    this.firstMs ??= s.timeMs;
    this.lastMs = s.timeMs;

    if (this.open.length === 0) return;
    for (const m of this.open) {
      const t = s.timeMs - m.startMs;
      if (t > SHAPE_AFTER_MS || !m.shape) continue;
      if (missing > 0 || afterPause) addBreak(m.shape);
      m.shape.t.push(t);
      m.shape.h.push(s.h - m.rest.h);
      m.shape.v.push(s.v - m.rest.v);
    }
    this.open = this.open.filter((m) => m.shape && s.timeMs - m.startMs <= SHAPE_AFTER_MS);
  }

  /**
   * `recent`: samples of the pipeline up to now, oldest first, reaching back to `SHAPE_BEFORE_MS` before the movement.
   */
  movement(e: GatedEvent, more: { id: number; used: boolean; reason: string; thresholds: ExperimentalThresholds; quality: QualityReport; lateMs: number; workMs: number | null; wallTime: number; recent: readonly PipelineSample[]; periodMs: number }): void {
    const { thresholds: t, recent } = more;
    // The resting level stands still while a movement is being watched. This sample lies inside that time.
    const held = recent.find((s) => s.timeMs >= e.startMs + DEFAULT_TUNING.preRollMs) ?? recent[recent.length - 1];
    const shape: MovementShape = { t: [], h: [], v: [] };
    const rest = { h: held?.baseH ?? 0, v: held?.baseV ?? 0 };
    let before: number | null = null;
    for (const s of recent) {
      if (s.timeMs < e.startMs - SHAPE_BEFORE_MS || s.timeMs > e.startMs + SHAPE_AFTER_MS) continue;
      if (before !== null && s.timeMs - before > more.periodMs * 1.5) addBreak(shape);
      before = s.timeMs;
      shape.t.push(s.timeMs - e.startMs);
      shape.h.push(s.h - rest.h);
      shape.v.push(s.v - rest.v);
    }
    const seen: SeenMovement = {
      id: more.id,
      wallTime: more.wallTime,
      startMs: e.startMs,
      endMs: e.endMs,
      gesture: e.result.gesture,
      recognised: e.result.activatedCommand,
      used: more.used,
      reason: more.reason,
      confidence: e.result.confidence,
      parts: e.result.confidenceBreakdown,
      metrics: e.result.metrics,
      limits: {
        left: -Math.abs(t.horizontalLeftThresholdUv - t.baselineHorizontalUv),
        right: Math.abs(t.horizontalRightThresholdUv - t.baselineHorizontalUv),
        blink: Math.abs(t.blinkThresholdUv - t.baselineVerticalUv),
      },
      blinkWidthMs: e.blinkWidthMs,
      deliberateFromMs: (e.result.gesture === 'double_blink' ? t.minDoubleBlinkWidthMs : t.minBlinkWidthMs) ?? null,
      quality: more.quality,
      rest,
      lateMs: more.lateMs,
      workMs: more.workMs,
      shape,
    };
    this.counts[seen.gesture][seen.used ? 'used' : 'held'] += 1;
    const list = [...this.movements.slice(-(this.keep.movements - 1)), seen];
    const old = list.length - SHAPES_KEPT - 1;
    if (old >= 0 && list[old].shape) list[old] = { ...list[old], shape: null };
    this.movements = list;
    if (e.endMs - e.startMs < SHAPE_AFTER_MS) this.open.push(seen);
  }

  /** A movement the simulator was asked for, in time order. */
  asked(type: EogEventType, startMs: number): void {
    this.intended = [...this.intended.slice(-(this.keep.movements - 1)), { startMs, endMs: startMs + EVENT_DURATIONS_MS[type], type, command: COMMAND_OF[type] ?? null }];
  }

  /** The list of movements begins anew. The trend belongs to the signal and stays. */
  clearMovements(): void {
    this.movements = [];
    this.intended = [];
    this.counts = noCounts();
    this.open = [];
  }

  /** Seconds of each quality, with the one that is still running. */
  qualitySeconds(): Record<QualityTier, number> {
    const last = this.trend[this.trend.length - 1];
    return last ? { ...this.secondsOf, [last.tier]: this.secondsOf[last.tier] + 1 } : { ...this.secondsOf };
  }
}

function addBreak(shape: MovementShape): void {
  shape.t.push(NaN);
  shape.h.push(NaN);
  shape.v.push(NaN);
}

// --- Comparison with what was meant -------------------------------------------------------------------------------

export interface IntendedMovement {
  startMs: number;
  endMs: number;
  type: EogEventType;
  /** The command a person would expect, or null when nothing should happen. */
  command: GestureCommand | null;
}

const COMMAND_OF: Partial<Record<EogEventType, GestureCommand>> = {
  look_left: 'left',
  look_right: 'right',
  blink: 'blink',
  double_blink: 'double_blink',
};
const TYPE_OF = new Map(Object.entries(EVENT_SHORT_LABELS).map(([type, label]) => [label, type as EogEventType]));

export interface ClassScore {
  intended: number;
  correct: number;
  /** Given although something else, or nothing, was meant. */
  wrong: number;
  missed: number;
  /** Part of what was given that was right, and part of what was meant that was given. Null without a case. */
  precision: number | null;
  recall: number | null;
}

export interface MeantScore {
  of: Record<GestureCommand, ClassScore>;
  intended: number;
  correct: number;
  missed: number;
  /** Answers without an intended movement behind them. */
  falseAnswers: number;
}

export interface Answer {
  startMs: number;
  endMs: number;
  command: GestureCommand;
}

/** An intended movement may still be undecided this long after its end. A single blink has to wait for a second one. */
const STILL_OPEN_MS = 1000;

/** Compares answers with what was meant, by overlap in time, as the tests and `npm run bench` do. */
export function scoreMeant(answers: readonly Answer[], intended: readonly IntendedMovement[], untilMs = Infinity): MeantScore {
  const known = intended.filter((m) => m.endMs + STILL_OPEN_MS <= untilMs);
  const settled = new Set(known);
  const of = Object.fromEntries((['left', 'right', 'blink', 'double_blink'] as const).map((c) => [c, { intended: 0, correct: 0, wrong: 0, missed: 0, precision: null, recall: null } as ClassScore])) as MeantScore['of'];
  for (const m of known) if (m.command) of[m.command].intended += 1;
  const answered = new Set<IntendedMovement>();
  let falseAnswers = 0;
  for (const a of answers) {
    const meant = intended.find((m) => a.startMs < m.endMs && a.endMs > m.startMs) ?? null;
    if (meant && !settled.has(meant)) continue;
    if (meant?.command && !answered.has(meant)) {
      answered.add(meant);
      of[a.command][a.command === meant.command ? 'correct' : 'wrong'] += 1;
    } else {
      of[a.command].wrong += 1;
      falseAnswers += 1;
    }
  }
  const score: MeantScore = { of, intended: 0, correct: 0, missed: 0, falseAnswers };
  for (const c of Object.values(of)) {
    c.missed = c.intended - c.correct;
    c.precision = c.correct + c.wrong > 0 ? c.correct / (c.correct + c.wrong) : null;
    c.recall = c.intended > 0 ? c.correct / c.intended : null;
    score.intended += c.intended;
    score.correct += c.correct;
    score.missed += c.missed;
  }
  return score;
}

/** The movements of a list that became commands. */
export const answersOf = (movements: readonly SeenMovement[], which: 'used' | 'recognised'): Answer[] =>
  movements.flatMap((m) => (m[which] && m.gesture !== 'uncertain' && m.gesture !== 'no_event' ? [{ startMs: m.startMs, endMs: m.endMs, command: m.gesture }] : []));

/** What became a command since the simulator was started, against what it was asked for. Null while nothing was asked. */
export function scoreSoFar({ movements, intended, lastMs }: Pick<SessionInsight, 'movements' | 'intended' | 'lastMs'>): MeantScore | null {
  if (intended.length === 0) return null;
  // Both lists forget their oldest entries. Only the time that both still cover can be compared.
  const from = movements.length >= MOVEMENTS_KEPT || intended.length >= MOVEMENTS_KEPT ? Math.max(intended[0].startMs, movements[0]?.startMs ?? 0) : -Infinity;
  return scoreMeant(answersOf(movements, 'used').filter((a) => a.startMs >= from), intended.filter((m) => m.startMs >= from), lastMs);
}

// --- What the markers of a recording say ---------------------------------------------------------------------------

export interface RecordedNotes {
  intended: IntendedMovement[];
  /** What became a command while it was recorded. */
  answers: Answer[];
  counts: Record<RecognizedGestureKind, GestureCount>;
  /** Written by a person during the recording. */
  notes: RecordingMarker[];
}

const GESTURE_OF: Record<string, RecognizedGestureKind> = { left: 'left', right: 'right', blink: 'blink', 'double blink': 'double_blink', 'no event': 'no_event', '?': 'uncertain' };

/** Recordings keep their markers as text. This reads back what the engine wrote there. */
export function readNotes(markers: readonly RecordingMarker[]): RecordedNotes {
  const out: RecordedNotes = { intended: [], answers: [], counts: noCounts(), notes: [] };
  for (const { timeMs, label } of markers) {
    const m = /^(injected|command|held|note): (.*)$/.exec(label);
    if (!m) continue;
    const [, kind, text] = m;
    if (kind === 'note') out.notes.push({ timeMs, label: text });
    else if (kind === 'injected') {
      const type = TYPE_OF.get(text);
      if (type) out.intended.push({ startMs: timeMs, endMs: timeMs + EVENT_DURATIONS_MS[type], type, command: COMMAND_OF[type] ?? null });
    } else {
      const gesture = GESTURE_OF[text];
      if (!gesture) continue;
      out.counts[gesture][kind === 'command' ? 'used' : 'held'] += 1;
      // The marker stands where the watched stretch begins. The movement itself was noticed this much later.
      if (kind === 'command' && gesture !== 'uncertain' && gesture !== 'no_event') out.answers.push({ startMs: timeMs, endMs: timeMs + DEFAULT_TUNING.preRollMs + 20, command: gesture });
    }
  }
  out.intended.sort((a, b) => a.startMs - b.startMs);
  out.answers.sort((a, b) => a.startMs - b.startMs);
  return out;
}
