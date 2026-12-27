import { useState } from 'react';
import { RecordingsController, notExported } from '../hooks/useRecordings';
import { Notice } from './ui';

const WHY = { full: 'the storage of this browser is full', unavailable: 'this browser does not store it' } as const;

/** Shown on every screen as long as a recording exists only here. It never stands in the way of READ, WRITE or HELP. */
export function RecordingGuard({ recordings, running, onOpen }: { recordings: RecordingsController; running: boolean; onOpen: () => void }) {
  const [failed, setFailed] = useState<string | null>(null);
  const open = recordings.entries.filter(notExported);
  const lost = open.filter((e) => e.kept === 'full' || e.kept === 'unavailable').length;
  const [only] = open;
  if (open.length === 0 && !(running && recordings.runningProblem)) return null;
  return (
    <div className="mb-6 space-y-3" data-testid="recording-guard">
      {running && recordings.runningProblem && (
        <Notice tone="bad" live="assertive">
          <strong>The running recording exists only on this page,</strong> because {WHY[recordings.runningProblem]}. If you leave or refresh the page, it is lost. Stop it and
          download it.
        </Notice>
      )}
      {open.length > 0 && (
        <Notice
          tone="warn"
          live="polite"
          action={
            open.length === 1 ? (
              <button
                type="button"
                className="nb-btn nb-btn-small"
                onClick={() => {
                  const result = recordings.download(only.recording.id, 'csv');
                  setFailed(result.ok ? null : result.message);
                }}
              >
                Download as CSV
              </button>
            ) : (
              <button type="button" className="nb-btn nb-btn-small" onClick={onOpen}>
                Open recordings
              </button>
            )
          }
        >
          <strong>{open.length === 1 ? 'One recording has not been downloaded.' : `${open.length} recordings have not been downloaded.`}</strong>{' '}
          {lost > 0
            ? `${lost === open.length ? (lost === 1 ? 'It is' : 'They are') : lost === 1 ? 'One of them is' : `${lost} of them are`} lost if you leave or refresh the page.`
            : `This browser keeps ${open.length === 1 ? 'a copy' : 'copies'}, but may delete ${open.length === 1 ? 'it' : 'them'} when space runs out.`}
          {failed && <span className="block font-semibold">{failed}</span>}
        </Notice>
      )}
    </div>
  );
}
