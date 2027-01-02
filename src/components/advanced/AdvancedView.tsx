import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, TriangleAlert } from 'lucide-react';
import { DeviceController } from '../../device/useNpgLite';
import { DiagnosticsController } from '../../hooks/useDiagnostics';
import { RecordingsController } from '../../hooks/useRecordings';
import { SpeechController } from '../../hooks/useSpeech';
import { useGlide } from '../../motion';
import { ViewId } from '../../types';
import { SessionRecord } from '../../utils/communications';
import { CalibrationProfile, SimulationConfig } from '../../utils/eogSimulator';
import { SavedCalibrationProfile } from '../../utils/gestureCalibration';
import { AppSettings, ChannelMap, HelpPhrase, LastConnection } from '../../utils/storage';
import { FoldingCards, PageHeader } from '../ui';
import { AdvancedOverview } from './AdvancedOverview';
import { ACCESSIBILITY_KEYS, AccessibilitySection } from './AccessibilitySection';
import { CalibrationSection } from './CalibrationSection';
import { COMMUNICATION_KEYS, CommunicationSection } from './CommunicationSection';
import { ConnectionSection } from './ConnectionSection';
import { DataSection } from './DataSection';
import { DiagnosticsSection } from './DiagnosticsSection';
import { GestureSection } from './GestureSection';
import { SignalSection } from './SignalSection';
import { SystemSection } from './SystemSection';
import { TIMING_KEYS, TimingSection } from './TimingSection';
import { changedSettings } from './changed';
import { ResetSection } from './parts';
import { AdvancedPage, GROUP_STARTS, OVERVIEW, SECTIONS } from './sections';

export interface AdvancedViewProps {
  section: AdvancedPage;
  onSection: (s: AdvancedPage) => void;
  theme: string;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  storageFailed: boolean;
  speech: SpeechController;
  device: DeviceController;
  diagnostics: DiagnosticsController;
  lastConnection: LastConnection | null;
  channelMap: ChannelMap;
  onChannelMap: (map: ChannelMap) => void;
  simConfig: SimulationConfig;
  onUpdateSimConfig: (patch: Partial<SimulationConfig>) => void;
  calibration: CalibrationProfile;
  profiles: SavedCalibrationProfile[];
  onActivateCalibration: (profile: CalibrationProfile) => void;
  onAddProfile: (profile: SavedCalibrationProfile) => void;
  onDeleteProfile: (id: string) => void;
  sessions: SessionRecord[];
  helpPhrases: HelpPhrase[];
  onAddPhrase: (phrase: HelpPhrase) => void;
  onDeletePhrase: (id: string) => void;
  recordings: RecordingsController;
  onNavigate: (view: ViewId) => void;
}

/** Says “saved” only after a change was written without an error. Its line is always there, so nothing moves under a finger. */
function SaveState({ watch, failed }: { watch: unknown[]; failed: boolean }) {
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // One message for a whole drag of a slider.
    const id = window.setTimeout(() => setSavedAt(new Date().toLocaleTimeString()), 500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, watch);
  return (
    <p role="status" data-testid="save-state" className="flex min-h-5 items-center gap-1.5 text-[0.8125rem] font-semibold max-sm:w-full" style={{ color: failed ? 'var(--nb-bad)' : 'var(--nb-ok)' }}>
      {failed ? (
        <>
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
          Not saved
        </>
      ) : (
        savedAt && (
          <span key={savedAt} className="nb-rise flex items-center gap-1.5">
            <Check className="h-4 w-4" aria-hidden="true" />
            Saved at {savedAt}
          </span>
        )
      )}
    </p>
  );
}

const PAGES = [OVERVIEW, ...SECTIONS];

export function AdvancedView(p: AdvancedViewProps) {
  const { section, onSection, settings, onUpdateSettings: update, onNavigate } = p;
  const panel = useRef<HTMLElement>(null);
  const navRef = useGlide<HTMLElement>(section, '[aria-current="page"]');
  const at = PAGES.findIndex((s) => s.id === section);
  const { title, text, icon: Icon } = PAGES[at];
  const before = PAGES[at - 1];
  const after = PAGES[at + 1];
  const form = { settings, update };
  const changed = changedSettings(settings);

  const open = (id: AdvancedPage) => {
    onSection(id);
    window.scrollTo({ top: 0, behavior: 'instant' });
    panel.current?.focus({ preventScroll: true });
  };

  const resetKeys = section === 'timing' ? TIMING_KEYS : section === 'communication' ? COMMUNICATION_KEYS : section === 'accessibility' ? ACCESSIBILITY_KEYS : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Advanced Settings" description="Everything that can be adjusted, in ten sections. Changes apply at once. The most common choices are also under Settings." />

      <div className="grid items-start gap-6 xl:grid-cols-[14.5rem_minmax(0,1fr)]">
        <label className="block text-sm font-semibold xl:hidden">
          Section
          <select className="nb-field mt-1" value={section} onChange={(e) => onSection(e.target.value as AdvancedPage)}>
            {PAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
        <nav ref={navRef} aria-label="Advanced sections" className="nb-card sticky top-36 hidden p-2 pt-0 xl:block">
          <span data-glide aria-hidden="true" className="rounded-lg" style={{ background: 'var(--nb-accent-soft)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--nb-accent) 55%, transparent)', opacity: 0 }} />
          <ul className="space-y-0.5">
            {PAGES.map(({ id, title: name, icon: ItemIcon }) => {
              const active = id === section;
              const heading = id !== 'overview' && GROUP_STARTS[id];
              const n = changed.filter((c) => c.section === id).length;
              return (
                <li key={id} className="first:pt-2">
                  {heading && <p className="nb-muted px-3 pt-3 pb-1 text-xs font-semibold">{heading}</p>}
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => open(id)}
                    className={`relative flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 py-1.5 text-left text-[0.8125rem] leading-tight transition-colors ${active ? 'font-bold' : 'font-medium hover:bg-[var(--nb-control)]'}`}
                    style={active ? { color: 'var(--nb-accent-ink)' } : undefined}
                  >
                    <ItemIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{name}</span>
                    {n > 0 && (
                      <span aria-hidden="true" title={`${n} changed`} className="nb-changed">
                        {n}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section ref={panel} tabIndex={-1} aria-label={title} data-section={section} className="min-w-0 outline-none">
          <div key={section} className="nb-section space-y-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <span className="nb-icon nb-icon-large nb-icon-solid max-sm:hidden">
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 basis-64">
                <h3 className="text-xl leading-tight font-bold tracking-[-0.015em]">{title}</h3>
                <p className="nb-muted mt-0.5 text-sm">{text}</p>
              </div>
              <SaveState watch={[settings, p.channelMap, p.calibration, p.profiles, p.helpPhrases]} failed={p.storageFailed} />
              {resetKeys && <ResetSection {...form} keys={resetKeys} what={title} />}
            </div>

            <FoldingCards>
            {section === 'overview' && <AdvancedOverview {...form} onSection={open} />}
            {section === 'connection' && <ConnectionSection device={p.device} lastConnection={p.lastConnection} channelMap={p.channelMap} onChannelMap={p.onChannelMap} onNavigate={onNavigate} />}
            {section === 'diagnostics' && <DiagnosticsSection device={p.device} diagnostics={p.diagnostics} />}
            {section === 'timing' && <TimingSection {...form} onNavigate={onNavigate} />}
            {section === 'signal' && (
              <SignalSection
                {...form}
                theme={p.theme}
                device={p.device}
                simConfig={p.simConfig}
                onUpdateSimConfig={p.onUpdateSimConfig}
                recordings={p.recordings.entries.length}
                onSection={open}
                onNavigate={onNavigate}
              />
            )}
            {section === 'gestures' && <GestureSection cooldownMs={settings.dwellGuardMs} onSection={open} />}
            {section === 'calibration' && (
              <CalibrationSection
                calibration={p.calibration}
                profiles={p.profiles}
                sessions={p.sessions}
                onActivate={p.onActivateCalibration}
                onAdd={p.onAddProfile}
                onDelete={p.onDeleteProfile}
                onNavigate={onNavigate}
              />
            )}
            {section === 'communication' && (
              <CommunicationSection {...form} speech={p.speech} helpPhrases={p.helpPhrases} onAddPhrase={p.onAddPhrase} onDeletePhrase={p.onDeletePhrase} onSection={open} />
            )}
            {section === 'accessibility' && <AccessibilitySection {...form} />}
            {section === 'data' && (
              <DataSection
                device={p.device}
                recordings={p.recordings}
                onNavigate={onNavigate}
              />
            )}
            {section === 'system' && <SystemSection device={p.device} diagnostics={p.diagnostics} speechProven={p.speech.proven} />}
            </FoldingCards>
          </div>
          <nav aria-label="Next and previous section" className="mt-6 grid grid-cols-2 gap-3 xl:hidden">
            {before ? (
              <button type="button" className="nb-btn !justify-start text-left max-sm:!gap-1.5 max-sm:!px-2 max-sm:!text-[0.8125rem]" onClick={() => open(before.id)}>
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">{before.title}</span>
              </button>
            ) : (
              <span />
            )}
            {after && (
              <button type="button" className="nb-btn !justify-end text-right max-sm:!gap-1.5 max-sm:!px-2 max-sm:!text-[0.8125rem]" onClick={() => open(after.id)}>
                <span className="min-w-0">{after.title}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}
          </nav>
        </section>
      </div>
    </div>
  );
}
