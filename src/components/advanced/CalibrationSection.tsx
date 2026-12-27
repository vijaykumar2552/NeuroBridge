import { ChangeEvent, useRef, useState } from 'react';
import { CircleCheck, Download, FileUp, History, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useEngineSnapshot } from '../../engine/react';
import { ViewId } from '../../types';
import { SessionRecord } from '../../utils/communications';
import { CalibrationProfile, DEFAULT_CALIBRATION_PROFILE } from '../../utils/eogSimulator';
import { MAX_PROFILE_BYTES, profileFromFile, profileToFile } from '../../utils/calibrationFiles';
import { SavedCalibrationProfile, measurementProblems } from '../../utils/gestureCalibration';
import { toast } from '../Toaster';
import { Card, ConfirmDialog, EmptyState, Notice, downloadText } from '../ui';
import { Facts, dateTime } from './parts';

const TIER = { Adequate: 'Clear', Marginal: 'Usable, but close to the noise', Noisy: 'Too noisy' } as const;
const FROM = { SIMULATED: 'Simulator', NPG_LITE: 'Device' } as const;

export function CalibrationSection({
  calibration,
  profiles,
  sessions,
  onActivate,
  onAdd,
  onDelete,
  onNavigate,
}: {
  calibration: CalibrationProfile;
  profiles: SavedCalibrationProfile[];
  sessions: SessionRecord[];
  onActivate: (profile: CalibrationProfile) => void;
  onAdd: (profile: SavedCalibrationProfile) => void;
  onDelete: (id: string) => void;
  onNavigate: (view: ViewId) => void;
}) {
  const s = useEngineSnapshot();
  const [asking, setAsking] = useState<SavedCalibrationProfile | 'reset' | null>(null);
  const [note, setNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const isActive = (p: SavedCalibrationProfile) => calibration.isCalibrated && calibration.savedAt === p.profile.savedAt;
  const active = profiles.find(isActive);
  const problemOf = (p: SavedCalibrationProfile) => measurementProblems(p)[0]?.text;
  const history = sessions.filter((e) => e.type === 'calibration');
  const fits = s.calibrationProblems.length === 0;

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PROFILE_BYTES) return setNote({ tone: 'bad', text: 'This file is too large for a calibration.' });
    let text: string;
    try {
      text = await file.text();
    } catch {
      return setNote({ tone: 'bad', text: 'This file could not be read.' });
    }
    const result = profileFromFile(text, profiles, `cal-${Date.now()}`);
    if (!result.ok) return setNote({ tone: 'bad', text: result.error });
    onAdd(result.profile);
    setNote({ tone: 'ok', text: `“${result.profile.name}” was added. It is not in use yet. It only fits the person and electrode positions it was measured with.` });
  };

  return (
    <>
      <Card title="In use" icon={CircleCheck}>
        {!active && (
          <div className="mb-3">
            <Notice tone="warn">No calibration of your own is in use. The standard values only suit the simulator, and a connected device cannot control the app with them.</Notice>
          </div>
        )}
        <Facts
          rows={[
            ['Profile', s.calibration.name],
            ['Measured', active ? dateTime(active.createdAt) : '–'],
            ['Last updated', active ? 'Never changed after measuring' : '–'],
            ['Measured with', active ? FROM[active.source] : '–'],
            ['Result', !active ? '–' : s.calibration.problems?.length ? 'Cannot be used' : TIER[active.qualityReport.overallTier]],
            ['Fits the current signal', s.source.kind === 'DISCONNECTED' ? 'No signal' : fits ? 'Yes' : `No. ${s.calibrationProblems.join(' ')}`],
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="nb-btn nb-btn-primary" onClick={() => onNavigate('calibration')}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {active ? 'Calibrate again' : 'New calibration'}
          </button>
          <button type="button" className="nb-btn" disabled={!calibration.isCalibrated} onClick={() => setAsking('reset')}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset to standard values
          </button>
        </div>
      </Card>

      <Card
        title="Saved profiles"
        icon={SlidersHorizontal}
        aside={
          <>
            <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="Choose a calibration file" onChange={importFile} />
            <button type="button" className="nb-btn nb-btn-small" onClick={() => fileInput.current?.click()}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              Import profile
            </button>
          </>
        }
      >
        {note && (
          <div className="mb-4">
            <Notice tone={note.tone} live="polite">
              {note.text}
            </Notice>
          </div>
        )}
        {profiles.length === 0 ? (
          <EmptyState icon={SlidersHorizontal} title="No profiles yet">
            Measure once and save the result, or import a profile that was exported here.
          </EmptyState>
        ) : (
          <ul className="nb-settings">
            {profiles.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-semibold break-words">
                    {p.name}
                    {isActive(p) && <span style={{ color: 'var(--nb-accent-ink)' }}> (in use)</span>}
                  </p>
                  <p className="nb-muted text-xs leading-relaxed">
                    {FROM[p.source]} · {problemOf(p) ? `Cannot be used. ${problemOf(p)}` : TIER[p.qualityReport.overallTier] ?? 'Unknown result'} · {dateTime(p.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  className="nb-btn"
                  aria-label={`Use ${p.name}`}
                  disabled={isActive(p) || problemOf(p) !== undefined}
                  onClick={() => {
                    onActivate(p.profile);
                    toast(`“${p.name}” is in use.`);
                  }}
                >
                  Use
                </button>
                <button
                  type="button"
                  className="nb-btn"
                  aria-label={`Export ${p.name}`}
                  onClick={() => downloadText(`neurobridge-calibration-${p.createdAt.slice(0, 10)}.json`, profileToFile(p), 'application/json')}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Export
                </button>
                <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete ${p.name}`} onClick={() => setAsking(p)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="History" icon={History}>
        {history.length === 0 ? (
          <p className="nb-muted text-sm">No calibration was saved yet.</p>
        ) : (
          <ul className="nb-settings text-sm">
            {history.slice(0, 10).map((e) => (
              <li key={e.id} className="py-2.5">
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span className="font-semibold">{e.title}</span>
                  <span className="nb-muted text-xs">{dateTime(e.timestamp)}</span>
                </span>
                <span className="nb-muted">{e.summary}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {asking === 'reset' && (
        <ConfirmDialog
          title="Use the standard values?"
          action="Use standard values"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            onActivate(DEFAULT_CALIBRATION_PROFILE);
            setAsking(null);
            toast('Standard values are in use.');
          }}
        >
          “{s.calibration.name}” stops being used but stays saved. With a connected device, eye control stops working until a device calibration is chosen again.
        </ConfirmDialog>
      )}
      {asking && asking !== 'reset' && (
        <ConfirmDialog
          title="Delete this profile?"
          action="Delete profile"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            onDelete(asking.id);
            setAsking(null);
            toast('Profile deleted.');
          }}
        >
          “{asking.name}” cannot be brought back unless you exported it.{isActive(asking) && ' It is in use now, so the standard values will take its place.'}
        </ConfirmDialog>
      )}
    </>
  );
}
