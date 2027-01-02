import { AppSettings, DEFAULT_SETTINGS } from '../../utils/storage';
import type { AdvancedSection } from './sections';

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
export const millis = (ms: number) => `${Math.round(ms)} ms`;

type Words = { [K in keyof AppSettings]: { name: string; section: AdvancedSection; say: (value: AppSettings[K]) => string } };

const onOff = (on: boolean) => (on ? 'On' : 'Off');
const of = <K extends string>(words: Record<K, string>) => (value: K) => words[value];

/** Every setting by the name it has on the screens, and its values in words. The compiler asks for an entry when one is added. */
const WORDS: Words = {
  scanIntervalMs: { name: 'Time per row', section: 'timing', say: seconds },
  keyIntervalMs: { name: 'Time per key', section: 'timing', say: (v) => (v === null ? 'Same as for rows' : seconds(v)) },
  autoScan: { name: 'Start scanning automatically', section: 'timing', say: onOff },
  scanRounds: { name: 'Stop scanning automatically', section: 'timing', say: (v) => `After ${v} rounds` },
  dwellGuardMs: { name: 'Pause between eye commands', section: 'timing', say: millis },
  keyGuardMs: { name: 'Pause between key selections', section: 'timing', say: (v) => (v === null ? 'Same as for eye commands' : millis(v)) },
  helpTimeoutS: { name: 'Time to answer in Help', section: 'timing', say: (v) => (v === 0 ? 'No limit' : `${v} seconds`) },
  feedbackMs: { name: 'Short messages stay for', section: 'timing', say: (v) => `${v / 1000} seconds` },
  defaultSignalCondition: { name: 'Simulator starts with', section: 'signal', say: of({ stable: 'A stable signal', drift: 'A drifting signal', artifact: 'A noisy signal' }) },
  notchFilterEnabled: { name: 'Remove mains hum', section: 'signal', say: onOff },
  chartEvents: { name: 'Events', section: 'signal', say: onOff },
  chartBaseline: { name: 'Resting level line', section: 'signal', say: onOff },
  chartLimits: { name: 'Detection limits', section: 'signal', say: onOff },
  chartRaw: { name: 'Unfiltered input', section: 'signal', say: onOff },
  chartSeconds: { name: 'Time shown', section: 'signal', say: (v) => `${v} seconds` },
  ttsEnabled: { name: 'Speak aloud', section: 'communication', say: onOff },
  ttsVoiceURI: { name: 'Voice', section: 'communication', say: (v) => (v ? 'A chosen voice' : 'Standard voice') },
  ttsRate: { name: 'Speed', section: 'communication', say: (v) => `${v.toFixed(2)}×` },
  ttsPitch: { name: 'Pitch', section: 'communication', say: (v) => v.toFixed(2) },
  ttsVolume: { name: 'Volume', section: 'communication', say: (v) => `${Math.round(v * 100)} %` },
  autoReadSentence: { name: 'Speak each chosen sentence', section: 'communication', say: onOff },
  readFontSize: { name: 'Text size in Read', section: 'communication', say: (v) => `${v} px` },
  writeLayout: { name: 'Keyboard layout', section: 'communication', say: of({ qwerty: 'QWERTY', alpha: 'A to Z', scan: 'Fast scan', symbols: '123 .?!' }) },
  showSuggestions: { name: 'Word suggestions', section: 'communication', say: onOff },
  learnWords: { name: 'Learn my words', section: 'communication', say: onOff },
  confirmMode: { name: 'Ask before', section: 'communication', say: of({ safe: 'Speaking and clearing', all: 'Every selection', off: 'Nothing' }) },
  theme: { name: 'Theme', section: 'accessibility', say: of({ light: 'Light', dark: 'Dark', system: 'System' }) },
  contrast: { name: 'Contrast', section: 'accessibility', say: of({ standard: 'Standard', high: 'High' }) },
  textScale: { name: 'Text size', section: 'accessibility', say: of({ standard: 'Normal', large: 'Large', xlarge: 'Very large' }) },
  density: { name: 'Spacing', section: 'accessibility', say: of({ comfortable: 'Comfortable', compact: 'Compact' }) },
  motion: { name: 'Motion', section: 'accessibility', say: of({ system: 'System', reduced: 'Reduced' }) },
  effects: { name: '3D and light effects', section: 'accessibility', say: of({ auto: 'Automatic', full: 'Always', off: 'Off' }) },
  controlSize: { name: 'Size of buttons', section: 'accessibility', say: of({ standard: 'Standard', large: 'Large' }) },
  highContrastFocus: { name: 'Stronger keyboard focus', section: 'accessibility', say: onOff },
  scanHighlight: { name: 'Scanning highlight', section: 'accessibility', say: of({ standard: 'Standard', strong: 'Strong' }) },
  announceScan: { name: 'Announce scanning', section: 'accessibility', say: onOff },
};

export const SETTINGS_COUNT = Object.keys(WORDS).length;

export interface ChangedSetting {
  key: keyof AppSettings;
  name: string;
  section: AdvancedSection;
  now: string;
  standard: string;
}

/** What somebody has set differently from the standard, in the order of the sections. */
export function changedSettings(settings: AppSettings): ChangedSetting[] {
  return (Object.keys(WORDS) as Array<keyof AppSettings>).flatMap((key) => {
    if (settings[key] === DEFAULT_SETTINGS[key]) return [];
    const { name, section, say } = WORDS[key];
    const words = say as (value: unknown) => string;
    return [{ key, name, section, now: words(settings[key]), standard: words(DEFAULT_SETTINGS[key]) }];
  });
}
