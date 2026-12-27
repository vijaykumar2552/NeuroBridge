import { SignalRecording, recordingToCsv, recordingToJson } from '../engine/recording';

export type ExportFormat = 'csv' | 'json';

export type ExportResult = { ok: true; fileName: string } | { ok: false; stage: 'data' | 'file' | 'download'; message: string };

/** Why this recording cannot be written to a file, or null. */
export function recordingProblem(r: SignalRecording): string | null {
  if (!Array.isArray(r.frames) || r.frames.length === 0) return 'It contains no samples.';
  if (!(Number.isFinite(r.sampleRateHz) && r.sampleRateHz > 0)) return 'Its sample rate is not valid.';
  for (let i = 0; i < r.frames.length; i++) {
    const f = r.frames[i];
    const sound = Number.isFinite(f?.timeMs) && Number.isFinite(f.rawH) && Number.isFinite(f.rawV) && (f.h === null || Number.isFinite(f.h)) && (f.v === null || Number.isFinite(f.v));
    if (!sound) return `Sample ${i + 1} is damaged.`;
    if (i > 0 && f.timeMs <= r.frames[i - 1].timeMs) return `Sample ${i + 1} is out of order.`;
  }
  return null;
}

export const recordingFileName = (r: SignalRecording) => r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recording';

/**
 * Checks the recording, writes the file and hands it to the browser. `ok` means that the browser
 * took the download without an error. It does not mean that the person kept the file: they may
 * cancel it, and a page is never told.
 */
export function exportRecording(r: SignalRecording, format: ExportFormat, startDownload: (fileName: string, content: string, type?: string) => void): ExportResult {
  const problem = recordingProblem(r);
  if (problem) return { ok: false, stage: 'data', message: `This recording cannot be downloaded. ${problem}` };
  const fileName = `${recordingFileName(r)}.${format}`;
  let content: string;
  try {
    content = format === 'csv' ? recordingToCsv(r) : recordingToJson(r);
  } catch {
    return { ok: false, stage: 'file', message: `The ${format.toUpperCase()} file could not be made. The recording is still here. Try the other format.` };
  }
  try {
    startDownload(fileName, content, format === 'json' ? 'application/json' : undefined);
  } catch {
    return { ok: false, stage: 'download', message: 'The browser did not start the download. The recording is still here. Try again.' };
  }
  return { ok: true, fileName };
}
