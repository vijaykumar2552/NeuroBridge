import { Volume2 } from 'lucide-react';
import type { SpeechController } from '../hooks/useSpeech';
import { Notice, VoiceBars } from './ui';

export interface Spoken {
  text: string;
  at: string;
  requested: boolean;
  /** Set only when the browser reports the end of the sentence. */
  finished: boolean;
}

/** What really became of the last sentence, with the words large enough for somebody beside the screen. */
export function SpokenNotice({ last, speech, onAgain }: { last: Spoken; speech: SpeechController; onAgain: () => void }) {
  return (
    <Notice
      tone={last.finished ? 'ok' : speech.isSpeaking ? 'info' : 'warn'}
      live="polite"
      action={
        <button type="button" className="nb-btn" onClick={onAgain}>
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          Say again
        </button>
      }
    >
      <p className="flex items-center gap-2.5 font-semibold">
        {speech.isSpeaking && speech.hasStarted && <VoiceBars />}
        {last.finished
          ? `Spoken at ${last.at}`
          : speech.isSpeaking
            ? speech.hasStarted
              ? 'Speaking now'
              : 'Waiting for the voice to start'
            : last.requested && !speech.lastError
              ? 'Stopped before the end'
              : `Not spoken at ${last.at}`}
      </p>
      <p className="text-xl leading-snug font-semibold">“{last.text}”</p>
    </Notice>
  );
}
