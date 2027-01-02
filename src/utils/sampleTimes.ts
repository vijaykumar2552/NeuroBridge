/** What the time stamps of a file say about its rate, its holes and how even its steps are. Nothing is repaired. */
export interface Timing {
  hz: number;
  periodMs: number;
  /** Samples that are missing by the time stamps, and in how many places. */
  missing: number;
  places: number;
  /** Part of the steps that are not a whole number of periods, 0 to 1. */
  uneven: number;
  /** Shortest and longest step that is no hole. */
  steps: [number, number];
}

/** Steps further than this from a whole number of periods are uneven. */
const UNEVEN = 0.2;

export function timingOf(times: ArrayLike<number>): Timing | null {
  const steps: number[] = [];
  for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1]) steps.push(times[i] - times[i - 1]);
  if (steps.length === 0) return null;
  const middle = steps.slice().sort((a, b) => a - b)[steps.length >> 1];
  // The mean of the ordinary steps: holes do not count, and rounded or uneven times cancel out.
  const ordinary = steps.filter((s) => s < 1.5 * middle);
  const periodMs = ordinary.reduce((sum, s) => sum + s, 0) / ordinary.length;
  let missing = 0;
  let places = 0;
  let uneven = 0;
  let [short, long] = [Infinity, 0];
  for (const s of steps) {
    const whole = Math.max(1, Math.round(s / periodMs));
    if (whole > 1) {
      missing += whole - 1;
      places += 1;
    } else [short, long] = [Math.min(short, s), Math.max(long, s)];
    if (Math.abs(s - whole * periodMs) > UNEVEN * periodMs) uneven += 1;
  }
  return { hz: 1000 / periodMs, periodMs, missing, places, uneven: uneven / steps.length, steps: [short, long] };
}

/** Sentences about what is wrong with the times, for the person who opens the file. */
export function timingWarnings(t: Timing): string[] {
  const out: string[] = [];
  if (t.missing > 0) out.push(`${t.missing.toLocaleString('en-US')} ${t.missing === 1 ? 'sample is' : 'samples are'} missing in ${t.places === 1 ? 'one place' : `${t.places.toLocaleString('en-US')} places`}. ${t.places === 1 ? 'It is' : 'They are'} left open.`);
  if (t.uneven > 0.01) out.push(`The times are uneven, with steps from ${t.steps[0].toFixed(2)} to ${t.steps[1].toFixed(2)} ms. Filters and frequencies expect even steps and are only approximate here.`);
  return out;
}

/** What a file without times or without clear columns does not say. */
export interface FileQuestion {
  columns: string[];
  /** Suggested columns, counted from 0. */
  horizontal: number;
  vertical: number;
  rows: number;
}
/** The answers of the person. They are written into the notes of the file, never taken for facts from it. */
export interface FileAnswers {
  sampleRateHz: number;
  horizontal: number;
  vertical: number;
}
export const RATE_LIMITS = { min: 60, max: 5000 } as const;

/** A file that can be read only with answers to its question. */
export class FileNeedsAnswers extends Error {
  constructor(readonly question: FileQuestion) {
    super('This file does not say how many samples per second it holds.');
  }
}

/**
 * Turns a counter column into sample numbers. A counter of one byte (0 to 255) starts again after 255; a longer one just
 * goes on. −1 stands for a row that repeats the one before or lies behind it.
 */
export function indexFromCounter(counters: ArrayLike<number>): { index: number[]; repeated: number } {
  let oneByte = true;
  for (let i = 0; i < counters.length; i++) oneByte &&= counters[i] >= 0 && counters[i] <= 255;
  const index: number[] = [];
  let at = 0;
  let last = NaN;
  let repeated = 0;
  for (let i = 0; i < counters.length; i++) {
    const step = Number.isNaN(last) ? 0 : oneByte ? (counters[i] - last + 256) % 256 : counters[i] - last;
    if (!Number.isNaN(last) && step <= 0) {
      repeated += 1;
      index.push(-1);
      continue;
    }
    at += step;
    last = counters[i];
    index.push(at);
  }
  return { index, repeated };
}
