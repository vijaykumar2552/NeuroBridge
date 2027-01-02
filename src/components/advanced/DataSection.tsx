import { useState } from 'react';
import { Database, HardDrive, Settings2 } from 'lucide-react';
import { DeviceController } from '../../device/useNpgLite';
import { MAX_RECORDING_MS } from '../../engine/engine';
import { useEngine, useEngineSnapshot } from '../../engine/react';
import { RecordingsController } from '../../hooks/useRecordings';
import { MAX_RECORDINGS, ViewId } from '../../types';
import { formatDurationMs } from '../../utils/eogSimulator';
import { storedParts } from '../../utils/storage';
import { RecordingsCard } from '../RecordingsCard';
import { ReplayProgress } from '../ReplayProgress';
import { Card, SourceBadge } from '../ui';
import { Facts } from './parts';

export function DataSection({
  device,
  recordings,
  onNavigate,
}: {
  device: DeviceController;
  recordings: RecordingsController;
  onNavigate: (view: ViewId) => void;
}) {
  const engine = useEngine();
  const s = useEngineSnapshot();
  const [parts] = useState(storedParts);
  const characters = parts && parts.reduce((n, [, count]) => n + count, 0);
  const recordedMs = recordings.entries.reduce((n, r) => n + r.recording.frames[r.recording.frames.length - 1].timeMs - r.recording.frames[0].timeMs, 0);

  return (
    <>
      {s.replay && (
        <section aria-label="Replay" className="nb-rise nb-card flex flex-wrap items-center gap-3 p-4">
          <SourceBadge kind={s.source.kind} />
          <p className="min-w-0 basis-52 truncate text-sm font-semibold">{s.source.label}</p>
          <ReplayProgress replay={s.replay} />
          <button type="button" className="nb-btn nb-btn-small" onClick={() => engine.restartReplay()}>
            Play from start
          </button>
          <button type="button" className="nb-btn nb-btn-small" onClick={() => onNavigate('monitor')}>
            Watch in Signal Monitor
          </button>
          <button type="button" className="nb-btn nb-btn-small" onClick={() => engine.useSimulator()}>
            End replay
          </button>
        </section>
      )}

      <RecordingsCard recordings={recordings} replayBlocked={device.phase !== 'idle' && device.phase !== 'choosing'} />

      <Card title="How recording works" icon={Settings2}>
        <Facts
          rows={[
            ['Longest recording', `${MAX_RECORDING_MS / 60000} minutes, then it stops by itself`],
            ['Kept at a time', `${MAX_RECORDINGS}. None is replaced: delete one you no longer need to record again`],
            ['Contains', 'Unfiltered and filtered signal, time stamps, recognised events'],
            ['Can be recorded', 'Simulator and connected device, not a replay'],
          ]}
        />
      </Card>

      <Card title="Where your data is" icon={Database}>
        <Facts
          rows={[
            ['Recordings', 'In this browser, without encryption, until you delete them. Browsers may remove them when space runs out, so download the ones you need'],
            ['Settings, messages, Help requests, calibrations, history', 'In this browser, without encryption, until you delete them'],
            ['Diagnostics and connection log', 'Only in the memory of this page'],
            ['Sent elsewhere', 'Nothing by NeuroBridge. A voice marked “online” sends spoken text to its provider'],
          ]}
        />
      </Card>

      <Card title="Storage" icon={HardDrive}>
        <Facts rows={[['Saved in this browser by NeuroBridge', characters === null ? 'Cannot be read' : `${characters.toLocaleString()} characters`]]} />
        {parts && characters! > 0 && (
          <ul aria-label="What the saved characters are" className="mt-4 space-y-2.5">
            {parts.map(([name, count]) => (
              <li key={name}>
                <p className="flex justify-between gap-3 text-[0.8125rem]">
                  <span>{name}</span>
                  <span className="nb-muted font-mono tabular-nums">{count.toLocaleString()}</span>
                </p>
                <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--nb-sunken)' }}>
                  <div className="h-full rounded-full" style={{ width: `${(count / characters!) * 100}%`, background: 'var(--nb-accent)' }} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[0.8125rem]">
          Recordings are kept separately: {recordings.entries.length} of {MAX_RECORDINGS}, {formatDurationMs(recordedMs)} in total.
        </p>
        <p className="nb-muted mt-2 text-[0.8125rem] leading-relaxed">Counted exactly. Browsers do not say reliably how much space is left.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="nb-btn nb-btn-small" onClick={() => onNavigate('history')}>
            Open Session History
          </button>
          <button type="button" className="nb-btn nb-btn-small" onClick={() => onNavigate('settings')}>
            Delete all data, in Settings
          </button>
        </div>
      </Card>
    </>
  );
}
