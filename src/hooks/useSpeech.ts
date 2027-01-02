import { useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings } from '../utils/storage';

export interface SpeechController {
  isSupported: boolean;
  /** Requested or running. */
  isSpeaking: boolean;
  /** True only after the browser reported that sound has started. */
  hasStarted: boolean;
  voices: SpeechSynthesisVoice[];
  /** `onEnd` runs after the text was spoken, never after a failure, a stop, or once a newer text was asked for. */
  speak: (text: string, onEnd?: () => void) => boolean;
  stop: () => void;
  /** As `stop`, for a button that starts the speech again when it is pressed once more. */
  pressStop: () => void;
  /**
   * True when a press or blink that began at this moment (on the clock of `performance.now()`) was meant for “Stop”,
   * because the speech ended, or was stopped with the same button, only just before. It must not start the speech again.
   */
  meantStop: (beganAt: number) => boolean;
  lastError: string | null;
  /** The browser has reported spoken text since the page was opened. */
  proven: boolean;
}

/** Nobody reacts to the end of a sentence faster than this. */
const REACTION_MS = 500;
/** A voice that has not started after this time will not start any more. */
export const VOICE_START_MS = 10000;

export function useSpeech(settings: AppSettings): SpeechController {
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [proven, setProven] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  // Cancelling speech still fires the old utterance's end event. Only the newest one may act.
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  /** Ends a text of which nothing is heard any more. */
  const waiting = useRef(0);
  const endedAt = useRef(-Infinity);

  const meantStop = useCallback((beganAt: number) => beganAt < endedAt.current + REACTION_MS, []);

  useEffect(() => {
    if (!isSupported) return;
    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        setVoices(list);
      } catch {
        setVoices([]);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [isSupported]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    current.current = null;
    window.clearTimeout(waiting.current);
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors in headless environments
    }
    setIsSpeaking(false);
  }, [isSupported]);

  const pressStop = useCallback(() => {
    if (current.current) endedAt.current = performance.now();
    stop();
  }, [stop]);

  const speak = useCallback(
    (text: string, onEnd?: () => void): boolean => {
      setLastError(null);
      const trimmed = text.trim();
      if (!trimmed) return false;

      if (!settings.ttsEnabled) {
        setLastError('Speech is turned off in Settings.');
        return false;
      }

      if (!isSupported) {
        setLastError('This browser cannot speak text aloud.');
        return false;
      }

      try {
        const utterance = new SpeechSynthesisUtterance(trimmed);
        current.current = utterance;
        window.clearTimeout(waiting.current);
        endedAt.current = -Infinity;
        window.speechSynthesis.cancel();
        utterance.rate = settings.ttsRate;
        utterance.pitch = settings.ttsPitch;
        utterance.volume = settings.ttsVolume;

        if (settings.ttsVoiceURI) {
          const match = voices.find((v) => v.voiceURI === settings.ttsVoiceURI);
          if (match) utterance.voice = match;
        }

        /** Ends this text. False when it was stopped or replaced before: then its late events mean nothing. */
        const finish = (): boolean => {
          if (current.current !== utterance) return false;
          current.current = null;
          window.clearTimeout(waiting.current);
          endedAt.current = performance.now();
          setIsSpeaking(false);
          return true;
        };
        const giveUp = (message: string) => {
          if (!finish()) return;
          try {
            window.speechSynthesis.cancel();
          } catch {
            // The message is what matters.
          }
          setLastError(message);
        };
        // A voice can also fall silent without reporting an end. The browser then says that nothing is being spoken.
        let silentFor = 0;
        const watch = () => {
          if (current.current !== utterance) return;
          silentFor = window.speechSynthesis.speaking === false && !window.speechSynthesis.pending ? silentFor + 1 : 0;
          if (silentFor >= 3) return giveUp('The voice stopped before the end of the text.');
          waiting.current = window.setTimeout(watch, 1000);
        };
        utterance.onstart = () => {
          if (current.current !== utterance) return;
          window.clearTimeout(waiting.current);
          setHasStarted(true);
          waiting.current = window.setTimeout(watch, 1000);
        };
        utterance.onend = () => {
          if (!finish()) return;
          setProven(true);
          onEnd?.();
        };
        utterance.onerror = (ev) => {
          if (!finish()) return;
          if (ev?.error && ev.error !== 'canceled' && ev.error !== 'interrupted') {
            setLastError(`The text could not be spoken (${ev.error}). Check the sound settings of this computer.`);
          }
        };

        setHasStarted(false);
        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
        // Some computers accept a text and then neither speak nor report an error.
        if (current.current === utterance) waiting.current = window.setTimeout(() => giveUp('The voice did not start. Check the sound settings of this computer, or choose another voice.'), VOICE_START_MS);
        return true;
      } catch {
        current.current = null;
        window.clearTimeout(waiting.current);
        setIsSpeaking(false);
        setLastError('Speech could not be started in this browser.');
        return false;
      }
    },
    [isSupported, settings.ttsEnabled, settings.ttsPitch, settings.ttsRate, settings.ttsVoiceURI, settings.ttsVolume, voices]
  );

  useEffect(() => stop, [stop]);

  return { isSupported, isSpeaking, hasStarted: isSpeaking && hasStarted, voices, speak, stop, pressStop, meantStop, lastError, proven };
}
