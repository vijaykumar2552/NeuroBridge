import type { ChannelRouting } from '../device/npgLiteProtocol';
import { AmplitudeUnit, FilterSettings, PipelineSample, SourceDescriptor } from './types';

export interface RecordedFrame {
  timeMs: number;
  /** Source values exactly as received. */
  rawH: number;
  rawV: number;
  /** Filtered values as shown during recording. Null in files that only hold raw data. */
  h: number | null;
  v: number | null;
}

export interface RecordingMarker {
  timeMs: number;
  label: string;
}

export interface SignalRecording {
  id: string;
  name: string;
  /** What produced the samples. Imported files without this information are UNKNOWN. */
  origin: 'SIMULATED' | 'LIVE' | 'UNKNOWN';
  unit: AmplitudeUnit | 'unknown';
  sampleRateHz: number;
  offset: number;
  recordedAt: string;
  /** Device only: which input carried which eye signal, already applied to the samples. Absent when not known. */
  channels?: ChannelRouting;
  /** How `h` and `v` of the frames were filtered. Absent when not known. The raw values are never filtered. */
  filters?: FilterSettings;
  frames: RecordedFrame[];
  markers: RecordingMarker[];
}

export function toRecordedFrame(s: PipelineSample): RecordedFrame {
  return { timeMs: s.timeMs, rawH: s.rawH, rawV: s.rawV, h: s.h, v: s.v };
}

export function recordingSource(r: SignalRecording): SourceDescriptor {
  return {
    kind: 'RECORDED',
    label: r.name,
    unit: r.unit === 'counts' ? 'counts' : 'uV',
    sampleRateHz: r.sampleRateHz,
    offset: r.offset,
    rails: null,
    originKind: r.origin,
  };
}

/** Text cells must not be run as formulas when the file is opened in a spreadsheet. */
export function csvText(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Counted from 1, as on the screen. */
const inputText = (channel: number, reversed: boolean) => `channel ${channel + 1}, ${reversed ? 'reversed' : 'normal'}`;

function inputFromText(text: string | undefined): { channel: number; reversed: boolean } | null {
  const m = /^channel ([1-6]), (normal|reversed)$/.exec(text ?? '');
  return m && { channel: Number(m[1]) - 1, reversed: m[2] === 'reversed' };
}

function filtersFromText(mains: string | undefined, lowPass: string | undefined): FilterSettings | null {
  const m = /^(on|off), (50|60) Hz$/.exec(mains ?? '');
  const lowPassHz = Number(lowPass);
  return m && lowPassHz > 0 && Number.isFinite(lowPassHz) ? { notchEnabled: m[1] === 'on', notchHz: m[2] === '50' ? 50 : 60, lowPassHz } : null;
}

export function recordingToCsv(r: SignalRecording): string {
  const markers = r.markers.slice().sort((a, b) => a.timeMs - b.timeMs);
  let m = 0;
  const lines = [
    '# neurobridge_recording=2',
    `# origin=${r.origin}`,
    `# unit=${r.unit}`,
    `# sample_rate_hz=${r.sampleRateHz}`,
    `# offset=${r.offset}`,
    `# recorded_at=${r.recordedAt}`,
    ...(r.channels
      ? [`# horizontal_input=${inputText(r.channels.horizontal, r.channels.invertHorizontal)}`, `# vertical_input=${inputText(r.channels.vertical, r.channels.invertVertical)}`]
      : []),
    ...(r.filters ? [`# mains_filter=${r.filters.notchEnabled ? 'on' : 'off'}, ${r.filters.notchHz} Hz`, `# low_pass_hz=${r.filters.lowPassHz}`] : []),
    `# name=${r.name.replace(/[\r\n]/g, ' ')}`,
    '# note=Research data. Not for diagnosis.',
    'time_ms,raw_h,raw_v,filtered_h,filtered_v,marker',
  ];
  for (const f of r.frames) {
    const labels: string[] = [];
    while (m < markers.length && markers[m].timeMs <= f.timeMs) labels.push(markers[m++].label);
    lines.push(
      [
        f.timeMs.toFixed(3),
        String(f.rawH),
        String(f.rawV),
        f.h === null ? '' : f.h.toFixed(3),
        f.v === null ? '' : f.v.toFixed(3),
        csvText(labels.join('; ')),
      ].join(',')
    );
  }
  return lines.join('\n') + '\n';
}

function splitLine(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** Largest file accepted for import. Bigger files would freeze the page. */
/** The complete recording as data, for other programs. The CSV file is the one that can be opened again. */
export function recordingToJson(r: SignalRecording): string {
  return JSON.stringify({ format: 'neurobridge-recording', version: 1, ...r }, null, 1);
}

export const MAX_IMPORT_BYTES = 60 * 1024 * 1024;

export type ParseResult =
  | { ok: true; recording: SignalRecording; warnings: string[] }
  | { ok: false; error: string };

/**
 * Reads NeuroBridge recordings and simple two-channel CSV files.
 * Channel columns are found by name (raw_h, h_eog, horizontal, ch1, ...).
 */
export function parseRecordingCsv(csv: string, fileName = 'Imported file'): ParseResult {
  const meta = new Map<string, string>();
  const lines = csv.split(/\r?\n/);
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '') continue;
    if (!line.startsWith('#')) break;
    const m = /^#\s*([a-z0-9_]+)\s*=\s*(.*)$/i.exec(line);
    if (m) meta.set(m[1].toLowerCase(), m[2].trim());
  }
  if (i >= lines.length) return { ok: false, error: 'The file contains no data.' };

  const header = splitLine(lines[i]).map((h) => h.toLowerCase());
  const find = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const at = header.findIndex((h) => p.test(h));
      if (at >= 0) return at;
    }
    return -1;
  };
  const time = find(/^time/, /time/);
  const rawH = find(/^raw_?h/, /^h($|_|eog)/, /^horizontal/, /^ch_?1$/);
  const rawV = find(/^raw_?v/, /^v($|_|eog)/, /^vertical/, /^ch_?2$/);
  const filtH = find(/^filtered_h/);
  const filtV = find(/^filtered_v/);
  const mark = find(/^marker/);
  if (time < 0) return { ok: false, error: 'No time column was found in the first row.' };
  if (rawH < 0 || rawV < 0) {
    return { ok: false, error: 'Horizontal and vertical columns were not found (for example raw_h and raw_v).' };
  }
  const inSeconds = /(_s|\(s\)|sec)/.test(header[time]) && !/ms/.test(header[time]);

  const frames: RecordedFrame[] = [];
  const markers: RecordingMarker[] = [];
  let skipped = 0;
  const num = (cells: string[], at: number) => (at >= 0 && cells[at] ? Number(cells[at]) : NaN);
  for (i += 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '' || line.startsWith('#')) continue;
    const cells = splitLine(line);
    const t = num(cells, time) * (inSeconds ? 1000 : 1);
    const h = num(cells, rawH);
    const v = num(cells, rawV);
    const previous = frames[frames.length - 1];
    if (![t, h, v].every(Number.isFinite) || (previous && t <= previous.timeMs)) {
      skipped += 1;
      continue;
    }
    const fh = num(cells, filtH);
    const fv = num(cells, filtV);
    frames.push({
      timeMs: t,
      rawH: h,
      rawV: v,
      h: Number.isFinite(fh) ? fh : null,
      v: Number.isFinite(fv) ? fv : null,
    });
    if (mark >= 0 && cells[mark]) markers.push({ timeMs: t, label: cells[mark].slice(0, 80) });
  }
  if (frames.length < 50) return { ok: false, error: 'The file has too few valid samples to replay.' };

  const warnings: string[] = [];
  if (skipped > 0) warnings.push(`${skipped} unusable ${skipped === 1 ? 'row was' : 'rows were'} skipped.`);

  const steps = frames.slice(1, 2000).map((f, k) => f.timeMs - frames[k].timeMs).sort((a, b) => a - b);
  const measured = 1000 / steps[steps.length >> 1];
  const declared = Number(meta.get('sample_rate_hz'));
  let sampleRateHz = Number.isFinite(declared) && declared > 0 ? declared : measured;
  if (Math.abs(sampleRateHz - measured) > measured * 0.1) {
    warnings.push(`The file says ${declared} samples per second but its timestamps show ${measured.toFixed(0)}. Using the timestamps.`);
    sampleRateHz = measured;
  }
  sampleRateHz = Math.round(sampleRateHz * 100) / 100;
  if (sampleRateHz < 60 || sampleRateHz > 5000) {
    return { ok: false, error: `A sample rate of ${sampleRateHz} Hz is outside the supported range (60 to 5000 Hz).` };
  }

  const origin = meta.get('origin');
  const unit = meta.get('unit');
  const offset = Number(meta.get('offset'));
  const known = origin === 'SIMULATED' || origin === 'LIVE';
  if (!known) warnings.push('The file does not say where the samples came from.');
  const horizontal = inputFromText(meta.get('horizontal_input'));
  const vertical = inputFromText(meta.get('vertical_input'));
  if ((meta.has('horizontal_input') || meta.has('vertical_input')) && !(horizontal && vertical)) {
    warnings.push('The file does not say clearly which channels and directions were used.');
  }
  const filters = filtersFromText(meta.get('mains_filter'), meta.get('low_pass_hz'));
  if ((meta.has('mains_filter') || meta.has('low_pass_hz')) && !filters) {
    warnings.push('The file does not say clearly how the signal was filtered.');
  }
  return {
    ok: true,
    warnings,
    recording: {
      id: `rec-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name: (meta.get('name') || fileName).slice(0, 80),
      origin: known ? origin : 'UNKNOWN',
      unit: unit === 'uV' || unit === 'counts' ? unit : 'unknown',
      sampleRateHz,
      offset: Number.isFinite(offset) ? offset : 0,
      recordedAt: meta.get('recorded_at') ?? '',
      ...(horizontal && vertical
        ? { channels: { horizontal: horizontal.channel, vertical: vertical.channel, invertHorizontal: horizontal.reversed, invertVertical: vertical.reversed } }
        : {}),
      ...(filters ? { filters } : {}),
      frames,
      markers,
    },
  };
}
