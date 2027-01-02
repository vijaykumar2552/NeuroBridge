import { SessionRecord } from './utils/communications';

export type ViewId =
  | 'dashboard'
  | 'read'
  | 'write'
  | 'help'
  | 'phrases'
  | 'control'
  | 'monitor'
  | 'visualizer'
  | 'fft'
  | 'lab'
  | 'calibration'
  | 'device'
  | 'hardware'
  | 'history'
  | 'recordings'
  | 'analytics'
  | 'recognition'
  | 'settings'
  | 'advanced';

export const VIEW_TITLE: Record<ViewId, string> = {
  dashboard: 'Dashboard',
  read: 'Read',
  write: 'Write',
  help: 'Help',
  phrases: 'Phrase Library',
  control: 'EOG Control Centre',
  monitor: 'Signal Monitor',
  visualizer: 'Signal Visualizer',
  fft: 'FFT Visualizer',
  lab: 'Processing Lab',
  calibration: 'Calibration',
  device: 'Device',
  hardware: 'Hardware Centre',
  history: 'Session History',
  analytics: 'Session Analytics',
  recordings: 'Recordings',
  recognition: 'Recognition',
  settings: 'Settings',
  advanced: 'Advanced Settings',
};

export type LogSession = (entry: Omit<SessionRecord, 'id' | 'timestamp' | 'dataSource'>) => void;

export interface DraftController {
  text: string;
  canUndo: boolean;
  update: (change: (previous: string) => string) => void;
  undo: () => void;
}

/** Recordings kept at a time. None is ever replaced: with this many, a new one has to wait. */
export const MAX_RECORDINGS = 5;
