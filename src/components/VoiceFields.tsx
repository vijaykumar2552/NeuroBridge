import { SpeechController } from '../hooks/useSpeech';
import { AppSettings, SETTING_RANGE } from '../utils/storage';
import { RangeField } from './ui';

/** The voice settings that Read and Write share. They change the same stored values as Settings. */
export function VoiceFields({ speech, settings, onUpdateSettings: update }: { speech: SpeechController; settings: AppSettings; onUpdateSettings: (patch: Partial<AppSettings>) => void }) {
  return (
    <section aria-label="Voice" className="nb-card grid items-end gap-5 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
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
      </label>
      <RangeField label="Speed" value={settings.ttsRate} display={`${settings.ttsRate.toFixed(2)}×`} {...SETTING_RANGE.ttsRate} onChange={(ttsRate) => update({ ttsRate })} />
      <RangeField label="Pitch" value={settings.ttsPitch} display={settings.ttsPitch.toFixed(2)} {...SETTING_RANGE.ttsPitch} onChange={(ttsPitch) => update({ ttsPitch })} />
      <RangeField label="Volume" value={settings.ttsVolume} display={`${Math.round(settings.ttsVolume * 100)} %`} {...SETTING_RANGE.ttsVolume} onChange={(ttsVolume) => update({ ttsVolume })} />
      <button type="button" className="nb-btn w-fit" onClick={() => speech.speak('Hello, this is how I sound.')}>
        Test voice
      </button>
    </section>
  );
}
