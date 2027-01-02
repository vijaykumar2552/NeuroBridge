/**
 * A plain table for other programs, for example the Chords CSV Plotter: names in the first row, one row for every
 * sampling interval, nothing else. Missing samples are rows with NaN, so the hole stays open and the time stays right.
 * An empty cell would not do: the CSV Plotter reads it as the number 0 and draws it like a real sample.
 * The table carries no notes, so it does not replace the recording file.
 */
import type { SignalRecording } from '../engine/recording';
import type { Look } from '../dsp/signalView';

interface Source {
  from: number;
  to: number;
  periodMs: number;
  timeAt: (n: number) => number;
  /** After this break nobody knows how many samples are missing. */
  isUnknownPause: (n: number) => boolean;
  columns: Array<{ name: string; at: (n: number) => number | null; digits?: number }>;
}

export function signalTable({ from, to, periodMs, timeAt, isUnknownPause, columns }: Source): string {
  let pauses = false;
  for (let n = from + 1; n < to; n++) pauses ||= isUnknownPause(n);
  const lines = [['Counter', 'time_s', ...columns.map((c) => c.name), ...(pauses ? ['after_pause'] : [])].join(',')];
  const nothing = ',NaN'.repeat(columns.length) + (pauses ? ',0' : '');
  let place = 0;
  for (let n = from; n < to; n++) {
    if (n > from) {
      const skipped = Math.max(0, Math.round((timeAt(n) - timeAt(n - 1)) / periodMs) - 1);
      for (let k = 1; k <= skipped; k++) lines.push(`${place + k},${((timeAt(n - 1) + k * periodMs) / 1000).toFixed(6)}${nothing}`);
      place += skipped + 1;
    }
    const cells = columns.map(({ at, digits }) => {
      const v = at(n);
      return v === null || !Number.isFinite(v) ? 'NaN' : digits === undefined ? String(v) : v.toFixed(digits);
    });
    lines.push([place, (timeAt(n) / 1000).toFixed(6), ...cells, ...(pauses ? [n > from && isUnknownPause(n) ? 1 : 0] : [])].join(','));
  }
  return lines.join('\n') + '\n';
}

export function recordingTable(r: SignalRecording, isPause: (timeMs: number) => boolean): string {
  const f = r.frames;
  return signalTable({
    from: 0,
    to: f.length,
    periodMs: 1000 / r.sampleRateHz,
    timeAt: (n) => f[n].timeMs,
    isUnknownPause: (n) => isPause(f[n].timeMs),
    columns: [
      { name: 'raw_horizontal_CH', at: (n) => f[n].rawH },
      { name: 'raw_vertical_CH', at: (n) => f[n].rawV },
      { name: 'filtered_horizontal_CH', at: (n) => f[n].h, digits: 3 },
      { name: 'filtered_vertical_CH', at: (n) => f[n].v, digits: 3 },
    ],
  });
}

/** What is on show now, every input, received and filtered. Null when there is no sample. */
export function windowTable({ history, filtered, source, endMs, fromMs }: Look, windowMs: number): { name: string; content: string; samples: number } | null {
  const from = Math.max(history.at(endMs - windowMs), history.at(fromMs));
  const to = history.at(endMs + 1e-6);
  if (to <= from) return null;
  const inputs = Array.from({ length: history.channelCount }, (_, i) => i);
  const word = { SIMULATED: 'simulated', LIVE: 'device', RECORDED: `replay${source.originKind === 'SIMULATED' ? '-simulated' : ''}`, DISCONNECTED: 'none' }[source.kind];
  const s = (ms: number) => (ms / 1000).toFixed(2);
  return {
    name: `neurobridge-${word}-${s(history.timeAt(from))}s-to-${s(history.timeAt(to - 1))}s-${source.sampleRateHz}hz.csv`,
    samples: to - from,
    content: signalTable({
      from,
      to,
      periodMs: history.periodMs,
      timeAt: (n) => history.timeAt(n),
      isUnknownPause: (n) => history.isUnknownPauseBefore(n),
      columns: [
        ...inputs.map((i) => ({ name: `CH${i + 1}_raw`, at: (n: number) => history.valueAt(i, n) })),
        ...inputs.map((i) => ({ name: `CH${i + 1}_filtered`, at: (n: number) => filtered.valueAt(i, n), digits: 3 })),
      ],
    }),
  };
}
