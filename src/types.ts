import { SessionRecord } from './utils/communications';

export type ViewId =
  | 'dashboard'
  | 'read'
  | 'write'
  | 'help'
  | 'monitor'
  | 'lab'
  | 'calibration'
  | 'device'
  | 'history'
  | 'settings'
  | 'advanced';

export const VIEW_TITLE: Record<ViewId, string> = {
  dashboard: 'Dashboard',
  read: 'Read',
  write: 'Write',
  help: 'Help',
  monitor: 'Signal Monitor',
  lab: 'Processing Lab',
  calibration: 'Calibration',
  device: 'Device',
  history: 'Session History',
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
