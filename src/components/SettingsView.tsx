import { ReactNode, useId, useState } from 'react';
import { Activity, Database, Keyboard, Monitor, Settings2, Volume2 } from 'lucide-react';
import { useConfigurationLocked } from '../engine/react';
import { RecordingEntry, notExported } from '../hooks/useRecordings';
import { SpeechController } from '../hooks/useSpeech';
import { KeyboardLayoutId } from '../utils/communications';
import { SignalCondition } from '../utils/eogSimulator';
import { AppSettings, ConfirmMode, SETTING_RANGE, TextScale } from '../utils/storage';
import { toast } from './Toaster';
import { ThemeTiles } from './ThemeTiles';
import { Card, Dialog, MainsFilterLocked, Notice, PageHeader, RangeField, Segmented, Switch } from './ui';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  speech: SpeechController;
  learnedCount: number;
  onForgetWords: () => void;
  recordings: RecordingEntry[];
  /** Returns false when it was refused and nothing was deleted. */
  onResetAllData: () => boolean;
  onOpenAdvanced: () => void;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="nb-muted text-xs leading-relaxed">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export function SettingsView({ settings, onUpdateSettings: update, speech, learnedCount, onForgetWords, recordings, onResetAllData, onOpenAdvanced }: SettingsViewProps) {
  const [asking, setAsking] = useState(false);
  const locked = useConfigurationLocked();
  const why = useId();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="The most common choices. Changes apply at once and are saved in this browser."
        actions={
          <button type="button" className="nb-btn" onClick={onOpenAdvanced}>
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Advanced Settings
          </button>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="space-y-6">
        <Card title="Display" icon={Monitor}>
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-sm font-medium">Theme</p>
              <ThemeTiles value={settings.theme} onChange={(theme) => update({ theme })} />
            </div>
            <Row label="Contrast" hint="High contrast uses stronger text and borders.">
              <Segmented label="Contrast" value={settings.contrast} onChange={(contrast) => update({ contrast })} options={[['standard', 'Standard'], ['high', 'High']]} />
            </Row>
            <Row label="Text size">
              <Segmented
                label="Text size"
                value={settings.textScale}
                onChange={(textScale: TextScale) => update({ textScale })}
                options={[['standard', 'Normal'], ['large', 'Large'], ['xlarge', 'Very large']]}
              />
            </Row>
            <Row label="Motion" hint="Reduced stops animations and slows the signal picture to two updates per second.">
              <Segmented label="Motion" value={settings.motion} onChange={(motion) => update({ motion })} options={[['system', 'As on this computer'], ['reduced', 'Reduced']]} />
            </Row>
            <Row label="3D and light effects" hint="Automatic leaves out 3D pictures on computers that would struggle. Reduced motion and high contrast leave them out too.">
              <Segmented label="3D and light effects" value={settings.effects} onChange={(effects) => update({ effects })} options={[['auto', 'Automatic'], ['full', 'Always'], ['off', 'Off']]} />
            </Row>
            <Row label="Stronger keyboard focus" hint="Draws a wider frame around the selected control.">
              <Switch label="" ariaLabel="Stronger keyboard focus" checked={settings.highContrastFocus} onChange={(highContrastFocus) => update({ highContrastFocus })} />
            </Row>
          </div>
        </Card>

        <Card title="Writing and selecting" icon={Keyboard}>
          <div className="space-y-5">
            <label className="block text-sm font-medium">
              Keyboard layout
              <select
                className="nb-field mt-1"
                value={settings.writeLayout === 'symbols' ? 'qwerty' : settings.writeLayout}
                onChange={(e) => update({ writeLayout: e.target.value as KeyboardLayoutId })}
              >
                <option value="qwerty">QWERTY</option>
                <option value="alpha">A to Z</option>
                <option value="scan">Fast scan (frequent letters first)</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Ask before
              <select className="nb-field mt-1" value={settings.confirmMode} onChange={(e) => update({ confirmMode: e.target.value as ConfirmMode })}>
                <option value="safe">Speaking and clearing (recommended)</option>
                <option value="all">Every selection</option>
                <option value="off">Nothing</option>
              </select>
            </label>
            <RangeField
              label="Time per scanning step"
              value={settings.scanIntervalMs}
              display={`${(settings.scanIntervalMs / 1000).toFixed(1)} s`}
              {...SETTING_RANGE.scanIntervalMs}
              onChange={(scanIntervalMs) => update({ scanIntervalMs })}
            />
            <RangeField
              label="Pause after a selection"
              value={settings.dwellGuardMs}
              display={`${settings.dwellGuardMs} ms`}
              {...SETTING_RANGE.dwellGuardMs}
              hint="A second selection or eye movement within this time is ignored."
              onChange={(dwellGuardMs) => update({ dwellGuardMs })}
            />
            <Row label="Learn my words" hint={`Words you speak or save are suggested first. ${learnedCount} learned, stored only in this browser.`}>
              <Switch label="" ariaLabel="Learn my words" checked={settings.learnWords} onChange={(learnWords) => update({ learnWords })} />
            </Row>
            <button
              type="button"
              className="nb-btn"
              disabled={learnedCount === 0}
              onClick={() => {
                onForgetWords();
                toast('Learned words deleted.');
              }}
            >
              Forget learned words
            </button>
          </div>
        </Card>
        </div>

        <div className="space-y-6">
        <Card
          title="Speech"
          icon={Volume2}
          aside={
            <button type="button" className="nb-btn nb-btn-small" onClick={() => speech.speak('Hello, this is how I sound.')}>
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Test voice
            </button>
          }
        >
          <div className="space-y-5">
            {speech.lastError && (
              <Notice tone="bad" live="assertive">
                {speech.lastError}
              </Notice>
            )}
            <Row label="Speak aloud">
              <Switch label="" ariaLabel="Speak aloud" checked={settings.ttsEnabled} onChange={(ttsEnabled) => update({ ttsEnabled })} />
            </Row>
            <label className="block text-sm font-medium">
              Voice
              <select className="nb-field mt-1" value={settings.ttsVoiceURI} onChange={(e) => update({ ttsVoiceURI: e.target.value })}>
                <option value="">Standard voice</option>
                {speech.voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang}){v.localService ? '' : ', online'}
                  </option>
                ))}
              </select>
              <span className="nb-muted mt-1 block text-xs leading-relaxed font-normal">
                Voices marked “online” send the text to the company that provides them. The others work on this computer.
              </span>
            </label>
            <RangeField label="Speed" value={settings.ttsRate} display={`${settings.ttsRate.toFixed(2)}×`} {...SETTING_RANGE.ttsRate} onChange={(ttsRate) => update({ ttsRate })} />
            <RangeField label="Pitch" value={settings.ttsPitch} display={settings.ttsPitch.toFixed(2)} {...SETTING_RANGE.ttsPitch} onChange={(ttsPitch) => update({ ttsPitch })} />
            <RangeField label="Volume" value={settings.ttsVolume} display={`${Math.round(settings.ttsVolume * 100)} %`} {...SETTING_RANGE.ttsVolume} onChange={(ttsVolume) => update({ ttsVolume })} />
          </div>
        </Card>

        <Card title="Signal" icon={Activity}>
          <div className="space-y-5">
            <label className="block text-sm font-medium">
              Simulator starts with
              <select className="nb-field mt-1" value={settings.defaultSignalCondition} onChange={(e) => update({ defaultSignalCondition: e.target.value as SignalCondition })}>
                <option value="stable">A stable signal</option>
                <option value="drift">A drifting signal</option>
                <option value="artifact">A noisy signal</option>
              </select>
            </label>
            <Row label="Remove mains hum" hint="Applies to every source. Calibrate again after changing it.">
              <Switch disabled={locked} describedBy={locked ? why : undefined} label="" ariaLabel="Remove mains hum" checked={settings.notchFilterEnabled} onChange={(notchFilterEnabled) => update({ notchFilterEnabled })} />
            </Row>
            {locked && <MainsFilterLocked id={why} />}
          </div>
        </Card>

      <Card title="Your data" icon={Database}>
        <p className="nb-muted max-w-3xl text-sm leading-relaxed">
          Messages, help requests, history, recordings, calibration and settings are stored in this browser, without encryption. Anyone who can use this browser
          profile can read them. NeuroBridge has no account and no server. Only an online voice, if you choose one, sends text elsewhere.
        </p>
        <button type="button" className="nb-btn mt-4" onClick={() => setAsking(true)}>
          Delete all my data
        </button>
      </Card>
        </div>
      </div>

      {asking && (
        <Dialog title="Delete all data?" onClose={() => setAsking(false)}>
          <p className="my-4 leading-relaxed">
            This deletes your messages, help requests, history, calibration profiles, learned words, recordings and settings. It cannot be undone.
          </p>
          {recordings.some(notExported) && (
            <div className="mb-4">
              <Notice tone="warn">Not all recordings have been downloaded. Nothing of those remains.</Notice>
            </div>
          )}
          {locked && (
            <div className="mb-4">
              <Notice tone="info" live="polite">
                A recording is running. Stop it first: deleting everything also resets the channels, their direction and the mains filter.
              </Notice>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="nb-btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="nb-btn nb-btn-danger"
              disabled={locked}
              onClick={() => {
                if (!onResetAllData()) return;
                setAsking(false);
                toast('All data was deleted.');
              }}
            >
              Delete everything
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
