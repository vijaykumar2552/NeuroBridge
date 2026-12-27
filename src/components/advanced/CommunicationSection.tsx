import { useState } from 'react';
import { BookOpen, Keyboard, LifeBuoy, Plus, Trash2, Volume2 } from 'lucide-react';
import { SpeechController } from '../../hooks/useSpeech';
import { KeyboardLayoutId } from '../../utils/communications';
import { AppSettings, ConfirmMode, HelpPhrase, SETTING_RANGE } from '../../utils/storage';
import { CATEGORIES, HEADINGS, HelpPhraseForm } from '../HelpPhraseForm';
import { toast } from '../Toaster';
import { Card, ConfirmDialog, Notice } from '../ui';
import { ChoiceControl, Setting, SettingList, SettingsProps, SliderControl, SwitchControl, resetOf } from './parts';
import { AdvancedSection } from './sections';

export const COMMUNICATION_KEYS: Array<keyof AppSettings> = [
  'ttsEnabled', 'ttsVoiceURI', 'ttsRate', 'ttsPitch', 'ttsVolume', 'autoReadSentence', 'readFontSize', 'writeLayout', 'showSuggestions', 'learnWords', 'confirmMode',
];

export function CommunicationSection(
  p: SettingsProps & {
    speech: SpeechController;
    helpPhrases: HelpPhrase[];
    onAddPhrase: (phrase: HelpPhrase) => void;
    onDeletePhrase: (id: string) => void;
    onSection: (s: AdvancedSection) => void;
  }
) {
  const { settings: v, update, speech, helpPhrases } = p;
  const [test, setTest] = useState<'none' | 'asked' | 'heard'>('none');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<HelpPhrase | null>(null);

  const tryVoice = () => {
    setTest(speech.speak('Hello, this is how I sound.', () => setTest('heard')) ? 'asked' : 'none');
  };
  const testText =
    test === 'heard'
      ? 'The browser reports that the sentence was spoken to the end.'
      : test === 'asked' && speech.isSpeaking
        ? speech.hasStarted
          ? 'Speaking now.'
          : 'Waiting for the voice to start.'
        : test === 'asked' && !speech.lastError
          ? 'Stopped before the end.'
          : '';

  return (
    <>
      <Card
        title="Speech"
        icon={Volume2}
        aside={
          <button type="button" className="nb-btn nb-btn-small" onClick={tryVoice}>
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            Test voice
          </button>
        }
      >
        {!speech.isSupported && <Notice tone="bad">This browser cannot speak. The settings below have no effect here.</Notice>}
        {speech.lastError && (
          <Notice tone="bad" live="assertive">
            {speech.lastError}
          </Notice>
        )}
        <p role="status" data-testid="voice-test" className="text-sm font-semibold empty:hidden" style={{ color: 'var(--nb-accent-ink)' }}>
          {testText}
        </p>
        <SettingList>
          <Setting name="Speak aloud" help="Without it, messages are only shown on the screen." reset={resetOf(p, 'ttsEnabled')}>
            <SwitchControl name="Speak aloud" checked={v.ttsEnabled} onChange={(ttsEnabled) => update({ ttsEnabled })} />
          </Setting>
          <Setting
            name="Voice"
            help={`${speech.voices.length === 0 ? 'The browser lists no voices, so its standard voice is used.' : `The browser offers ${speech.voices.length} voices.`} Voices marked “online” send the text to the company that provides them.`}
            reset={resetOf(p, 'ttsVoiceURI')}
          >
            <ChoiceControl
              name="Voice"
              value={v.ttsVoiceURI}
              options={[
                ['', 'Standard voice'],
                ...speech.voices.map((x) => [x.voiceURI, `${x.name} (${x.lang})${x.localService ? '' : ', online'}`] as const),
                ...(v.ttsVoiceURI && !speech.voices.some((x) => x.voiceURI === v.ttsVoiceURI) ? [[v.ttsVoiceURI, 'Chosen voice, not available now'] as const] : []),
              ]}
              onChange={(ttsVoiceURI) => update({ ttsVoiceURI })}
            />
          </Setting>
          <Setting name="Speed" help="How fast the voice speaks." reset={resetOf(p, 'ttsRate')}>
            <SliderControl name="Speed" value={v.ttsRate} range={SETTING_RANGE.ttsRate} format={(n) => `${n.toFixed(2)}×`} onChange={(ttsRate) => update({ ttsRate })} />
          </Setting>
          <Setting name="Pitch" help="How high or low the voice sounds. Some voices ignore this." reset={resetOf(p, 'ttsPitch')}>
            <SliderControl name="Pitch" value={v.ttsPitch} range={SETTING_RANGE.ttsPitch} format={(n) => n.toFixed(2)} onChange={(ttsPitch) => update({ ttsPitch })} />
          </Setting>
          <Setting name="Volume" help="Relative to the volume of this computer." reset={resetOf(p, 'ttsVolume')}>
            <SliderControl name="Volume" value={v.ttsVolume} range={SETTING_RANGE.ttsVolume} format={(n) => `${Math.round(n * 100)} %`} onChange={(ttsVolume) => update({ ttsVolume })} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Read" icon={BookOpen}>
        <SettingList>
          <Setting name="Speak each chosen sentence" help="Moving to another sentence speaks it at once, without a blink." reset={resetOf(p, 'autoReadSentence')}>
            <SwitchControl name="Speak each chosen sentence" checked={v.autoReadSentence} onChange={(autoReadSentence) => update({ autoReadSentence })} />
          </Setting>
          <Setting name="Text size in Read" help={<span style={{ fontSize: v.readFontSize, lineHeight: 1.4 }}>This is how large it looks.</span>} reset={resetOf(p, 'readFontSize')}>
            <SliderControl name="Text size in Read" value={v.readFontSize} range={SETTING_RANGE.readFontSize} format={(n) => `${n} px`} onChange={(readFontSize) => update({ readFontSize })} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Write" icon={Keyboard}>
        <SettingList>
          <Setting name="Keyboard layout" help="Fast scan puts frequent letters first and needs the fewest steps." reset={resetOf(p, 'writeLayout')}>
            <ChoiceControl
              name="Keyboard layout"
              value={v.writeLayout === 'symbols' ? 'qwerty' : v.writeLayout}
              options={[['qwerty', 'QWERTY'], ['alpha', 'A to Z'], ['scan', 'Fast scan']]}
              onChange={(id) => update({ writeLayout: id as KeyboardLayoutId })}
            />
          </Setting>
          <Setting name="Word suggestions" help="Shows a row of likely words above the letters. Without it, scanning reaches the letters sooner." reset={resetOf(p, 'showSuggestions')}>
            <SwitchControl name="Word suggestions" checked={v.showSuggestions} onChange={(showSuggestions) => update({ showSuggestions })} />
          </Setting>
          <Setting name="Learn my words" help="Words you speak or save are suggested first. Stored only in this browser." reset={resetOf(p, 'learnWords')}>
            <SwitchControl name="Learn my words" checked={v.learnWords} onChange={(learnWords) => update({ learnWords })} />
          </Setting>
          <Setting name="Ask before" help="Which actions in Write need a second movement. Help always asks." reset={resetOf(p, 'confirmMode')}>
            <ChoiceControl
              name="Ask before"
              value={v.confirmMode}
              options={[['safe', 'Speaking and clearing'], ['all', 'Every selection'], ['off', 'Nothing']]}
              onChange={(id) => update({ confirmMode: id as ConfirmMode })}
            />
          </Setting>
        </SettingList>
        <button type="button" className="nb-btn nb-btn-small mt-2" onClick={() => p.onSection('timing')}>
          Scanning speed and feedback time
        </button>
      </Card>

      <Card
        title="Help requests"
        icon={LifeBuoy}
        aside={
          <button type="button" className="nb-btn nb-btn-small" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add request
          </button>
        }
      >
        {adding && (
          <div className="mb-4">
            <HelpPhraseForm
              onAdd={(phrase) => {
                p.onAddPhrase(phrase);
                toast('Request added to Help.');
              }}
              onClose={() => setAdding(false)}
            />
          </div>
        )}
        <ul className="nb-settings text-sm">
          {CATEGORIES.flatMap((c) => helpPhrases.filter((h) => h.category === c)).map((h) => {
            const own = h.id.startsWith('custom-help-');
            return (
              <li key={h.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block font-semibold break-words">{h.label}</span>
                  <span className="nb-muted break-words">{h.message}</span>
                </span>
                <span className="nb-muted text-xs">
                  {HEADINGS[h.category]}
                  {own ? '' : ' · built in'}
                </span>
                {own && (
                  <button type="button" className="nb-btn nb-btn-quiet !px-3" aria-label={`Delete ${h.label}`} onClick={() => setDeleting(h)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {deleting && (
        <ConfirmDialog
          title="Delete this request?"
          action="Delete request"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            p.onDeletePhrase(deleting.id);
            setDeleting(null);
            toast('Request deleted.');
          }}
        >
          “{deleting.message}” will no longer appear in Help.
        </ConfirmDialog>
      )}
    </>
  );
}
