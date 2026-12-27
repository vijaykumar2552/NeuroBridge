import { useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings } from '../utils/storage';

export interface SpeechController {
  isSupported: boolean;
  /** Requested or running. */
  isSpeaking: boolean;
  /** True only after the browser reported that sound has started. */
  hasStarted: boolean;
  voices: SpeechSynthesisVoice[];
  /** `onEnd` runs after the text was spoken, never after a failure or a stop. */
  speak: (text: string, onEnd?: () => void) => boolean;
  stop: () => void;
  lastError: string | null;
  /** The browser has reported spoken text since the page was opened. */
  proven: boolean;
}

export function useSpeech(settings: AppSettings): SpeechController {
  const isSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [proven, setProven] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  // Cancelling speech still fires the old utterance's end event. Only the newest one may act.
  const current = useRef<SpeechSynthesisUtterance | null>(null);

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
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors in headless environments
    }
    setIsSpeaking(false);
  }, [isSupported]);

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
        window.speechSynthesis.cancel();
        utterance.rate = settings.ttsRate;
        utterance.pitch = settings.ttsPitch;
        utterance.volume = settings.ttsVolume;

        if (settings.ttsVoiceURI) {
          const match = voices.find((v) => v.voiceURI === settings.ttsVoiceURI);
          if (match) utterance.voice = match;
        }

        utterance.onstart = () => {
          if (current.current === utterance) setHasStarted(true);
        };
        utterance.onend = () => {
          if (current.current !== utterance) return;
          current.current = null;
          setIsSpeaking(false);
          setProven(true);
          onEnd?.();
        };
        utterance.onerror = (ev) => {
          if (current.current !== utterance) return;
          current.current = null;
          setIsSpeaking(false);
          if (ev?.error && ev.error !== 'canceled' && ev.error !== 'interrupted') {
            setLastError(`The text could not be spoken (${ev.error}). Check the sound settings of this computer.`);
          }
        };

        setHasStarted(false);
        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        setIsSpeaking(false);
        setLastError('Speech could not be started in this browser.');
        return false;
      }
    },
    [isSupported, settings.ttsEnabled, settings.ttsPitch, settings.ttsRate, settings.ttsVoiceURI, settings.ttsVolume, voices]
  );

  useEffect(() => stop, [stop]);

  return { isSupported, isSpeaking, hasStarted: isSpeaking && hasStarted, voices, speak, stop, lastError, proven };
}
