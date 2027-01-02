import { Accessibility, Activity, AudioWaveform, Cpu, Database, Eye, Info, LayoutGrid, LucideIcon, MessageSquareText, SlidersHorizontal, Timer } from 'lucide-react';

export type AdvancedSection =
  | 'connection'
  | 'diagnostics'
  | 'timing'
  | 'signal'
  | 'gestures'
  | 'calibration'
  | 'communication'
  | 'accessibility'
  | 'data'
  | 'system';
/** One of the sections, or the page that leads to them. */
export type AdvancedPage = AdvancedSection | 'overview';

/** Headings of the list. Each names the section it stands above. */
export const GROUP_STARTS: Partial<Record<AdvancedSection, string>> = { connection: 'Device', timing: 'Control', communication: 'Person', data: 'App' };

export const SECTIONS: Array<{ id: AdvancedSection; title: string; icon: LucideIcon; text: string }> = [
  { id: 'connection', title: 'Device Connection', icon: Cpu, text: 'Connect an NPG Lite board, see its state, and connect again after an interruption.' },
  { id: 'diagnostics', title: 'Connection Diagnostics', icon: Activity, text: 'Counts what really arrives, and keeps a log you can export.' },
  { id: 'timing', title: 'Timing & Scanning', icon: Timer, text: 'How fast the highlight moves, and how long NeuroBridge waits.' },
  { id: 'signal', title: 'Signal Configuration', icon: AudioWaveform, text: 'Where the signal comes from, how it is filtered, and what the chart shows.' },
  { id: 'gestures', title: 'Gesture Configuration', icon: Eye, text: 'What each eye movement does, how it is detected, and a place to try it.' },
  { id: 'calibration', title: 'Calibration Management', icon: SlidersHorizontal, text: 'The profile in use, saved profiles, and files to keep or move them.' },
  { id: 'communication', title: 'Communication Settings', icon: MessageSquareText, text: 'Voice, reading, writing and the requests in Help.' },
  { id: 'accessibility', title: 'Accessibility & Display', icon: Accessibility, text: 'Make NeuroBridge easier to see, reach and hear.' },
  { id: 'data', title: 'Recording & Data', icon: Database, text: 'Replay, export or delete recordings, and see where data is kept.' },
  { id: 'system', title: 'System Information', icon: Info, text: 'What this browser can do, and what has really worked.' },
];

export const OVERVIEW: { id: AdvancedPage; title: string; icon: LucideIcon; text: string } = {
  id: 'overview',
  title: 'Overview',
  icon: LayoutGrid,
  text: 'What is set differently from the standard, and the way to every section.',
};

/** The sections under their headings. */
export const SECTION_GROUPS = SECTIONS.reduce<Array<{ heading: string; items: typeof SECTIONS }>>((groups, s) => {
  const heading = GROUP_STARTS[s.id];
  if (heading) groups.push({ heading, items: [] });
  groups[groups.length - 1].items.push(s);
  return groups;
}, []);
