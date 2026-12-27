import { Accessibility, Activity, AudioWaveform, Cpu, Database, Eye, Info, LucideIcon, MessageSquareText, SlidersHorizontal, Timer } from 'lucide-react';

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
