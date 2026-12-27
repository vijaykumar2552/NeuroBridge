export type KeyboardKeyAction =
  | { kind: 'char'; label: string; value: string }
  | { kind: 'space'; label: string }
  | { kind: 'backspace'; label: string }
  | { kind: 'clear'; label: string }
  | { kind: 'speak'; label: string }
  | { kind: 'word_delete'; label: string }
  | { kind: 'suggest'; label: string; value: string }
  | { kind: 'undo'; label: string }
  | { kind: 'layout'; label: string };

export const KEYBOARD_ROWS: KeyboardKeyAction[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '?'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '.', ',', '!'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  [
    { kind: 'space', label: 'Space' },
    { kind: 'backspace', label: 'Backspace' },
    { kind: 'word_delete', label: 'Del Word' },
    { kind: 'clear', label: 'Clear' },
    { kind: 'speak', label: 'Speak' },
  ],
];

export const KEYBOARD_ROWS_ALPHA: KeyboardKeyAction[][] = [
  ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['U', 'V', 'W', 'X', 'Y', 'Z', '.', ',', '?', '!'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  [
    { kind: 'space', label: 'Space' },
    { kind: 'backspace', label: 'Backspace' },
    { kind: 'word_delete', label: 'Del Word' },
    { kind: 'clear', label: 'Clear' },
    { kind: 'speak', label: 'Speak' },
  ],
];

export const KEYBOARD_ROWS_SYMBOLS: KeyboardKeyAction[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['.', ',', '?', '!', ':', ';', "'", '"', '-', '/'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  ['(', ')', '@', '&', '+', '=', '%', '$', '#', '*'].map((ch) => ({
    kind: 'char',
    label: ch,
    value: ch,
  })),
  [
    { kind: 'char', label: '...', value: '...' },
    { kind: 'char', label: '—', value: '—' },
    { kind: 'char', label: '°', value: '°' },
    { kind: 'char', label: 'AM', value: ' AM' },
    { kind: 'char', label: 'PM', value: ' PM' },
    { kind: 'char', label: 'OK', value: 'OK' },
    { kind: 'char', label: 'YES', value: 'YES' },
    { kind: 'char', label: 'NO', value: 'NO' },
    { kind: 'char', label: '_', value: '_' },
    { kind: 'char', label: '\\', value: '\\' },
  ],
  [
    { kind: 'space', label: 'Space' },
    { kind: 'backspace', label: 'Backspace' },
    { kind: 'word_delete', label: 'Del Word' },
    { kind: 'clear', label: 'Clear' },
    { kind: 'speak', label: 'Speak' },
  ],
];

/**
 * English letters, most frequent first. Used to place letters where row-column
 * scanning reaches them soonest.
 */
const LETTERS_BY_FREQUENCY = 'ETAOINSHRDLCUMWFGYPBVKJXQZ';

/**
 * Letter grid for scanning. A key in row r, column c is reached after r + c
 * steps, so frequent letters fill the cells with the smallest r + c first.
 */
export const KEYBOARD_ROWS_SCAN: KeyboardKeyAction[][] = (() => {
  const rowCount = 5;
  const colCount = 6;
  const cells = Array.from({ length: rowCount * colCount }, (_, i) => ({
    r: Math.floor(i / colCount),
    c: i % colCount,
  })).sort((a, b) => a.r + a.c - (b.r + b.c) || a.r - b.r);
  const rows: KeyboardKeyAction[][] = Array.from({ length: rowCount }, () => []);
  [...LETTERS_BY_FREQUENCY, '.', ',', '?', '!'].forEach((ch, i) => {
    rows[cells[i].r][cells[i].c] = { kind: 'char', label: ch, value: ch };
  });
  return [...rows, KEYBOARD_ROWS[KEYBOARD_ROWS.length - 1]];
})();

/** Average scan steps needed to reach a letter in `text`, for comparing layouts. */
export function averageScanSteps(rows: KeyboardKeyAction[][], text: string): number {
  const cost = new Map<string, number>();
  rows.forEach((row, r) =>
    row.forEach((key, c) => {
      if (key.kind === 'char') cost.set(key.value, r + c);
    })
  );
  const costs = [...text.toUpperCase()].flatMap((ch) => cost.get(ch) ?? []);
  return costs.reduce((a, b) => a + b, 0) / Math.max(1, costs.length);
}

export type KeyboardLayoutId = 'qwerty' | 'alpha' | 'scan' | 'symbols';

export const LAYOUT_ROWS: Record<KeyboardLayoutId, KeyboardKeyAction[][]> = {
  qwerty: KEYBOARD_ROWS,
  alpha: KEYBOARD_ROWS_ALPHA,
  scan: KEYBOARD_ROWS_SCAN,
  symbols: KEYBOARD_ROWS_SYMBOLS,
};

/**
 * Everything reachable by scanning: word suggestions first, then the keyboard,
 * then an action row that also offers undo and the other key layer.
 */
export function buildScanRows(layout: KeyboardLayoutId, suggestions: string[]): KeyboardKeyAction[][] {
  const keys = LAYOUT_ROWS[layout];
  const actions = keys[keys.length - 1];
  const extra: KeyboardKeyAction[] = [
    { kind: 'undo', label: 'Undo' },
    { kind: 'layout', label: layout === 'symbols' ? 'ABC' : '123' },
  ];
  return [
    ...(suggestions.length > 0
      ? [suggestions.map<KeyboardKeyAction>((w) => ({ kind: 'suggest', label: w, value: w }))]
      : []),
    ...keys.slice(0, -1),
    [...actions, ...extra],
  ];
}

export type AacPhraseCategory = 'Essentials' | 'Comfort' | 'Care & Health' | 'Questions' | 'Social';

export const PHRASE_CATEGORIES: AacPhraseCategory[] = [
  'Essentials',
  'Comfort',
  'Care & Health',
  'Questions',
  'Social',
];

export interface CategorizedPhrase {
  id: string;
  category: AacPhraseCategory;
  text: string;
}

export const CATEGORIZED_PHRASES: CategorizedPhrase[] = [
  { id: 'ess-yes', category: 'Essentials', text: 'YES' },
  { id: 'ess-no', category: 'Essentials', text: 'NO' },
  { id: 'ess-wait', category: 'Essentials', text: 'PLEASE WAIT' },
  { id: 'ess-break', category: 'Essentials', text: 'I NEED A BREAK' },
  { id: 'ess-repeat', category: 'Essentials', text: 'PLEASE REPEAT THAT' },
  { id: 'ess-understand', category: 'Essentials', text: 'I UNDERSTAND' },

  { id: 'comf-water', category: 'Comfort', text: 'I WOULD LIKE WATER' },
  { id: 'comf-pillow', category: 'Comfort', text: 'PLEASE ADJUST MY PILLOW' },
  { id: 'comf-cold', category: 'Comfort', text: 'I AM FEELING COLD' },
  { id: 'comf-warm', category: 'Comfort', text: 'I AM FEELING WARM' },
  { id: 'comf-lights', category: 'Comfort', text: 'PLEASE DIM THE LIGHTS' },
  { id: 'comf-quiet', category: 'Comfort', text: 'PLEASE KEEP IT QUIET' },

  { id: 'care-help', category: 'Care & Health', text: 'PLEASE CALL MY CAREGIVER' },
  { id: 'care-pain', category: 'Care & Health', text: 'I AM IN DISCOMFORT' },
  { id: 'care-bath', category: 'Care & Health', text: 'I NEED BATHROOM HELP' },
  { id: 'care-meds', category: 'Care & Health', text: 'CHECK MY MEDICATION TIME' },
  { id: 'care-sensor', category: 'Care & Health', text: 'CHECK THE HEADSET SENSORS' },
  { id: 'care-rest', category: 'Care & Health', text: 'I WANT TO REST NOW' },

  { id: 'q-time', category: 'Questions', text: 'WHAT TIME IS IT?' },
  { id: 'q-next', category: 'Questions', text: 'WHAT HAPPENS NEXT?' },
  { id: 'q-family', category: 'Questions', text: 'WHERE IS MY FAMILY?' },
  { id: 'q-explain', category: 'Questions', text: 'CAN YOU EXPLAIN THAT?' },
  { id: 'q-ready', category: 'Questions', text: 'ARE WE READY TO START?' },

  { id: 'soc-hello', category: 'Social', text: 'HELLO, GOOD TO SEE YOU' },
  { id: 'soc-thanks', category: 'Social', text: 'THANK YOU VERY MUCH' },
  { id: 'soc-morning', category: 'Social', text: 'GOOD MORNING' },
  { id: 'soc-night', category: 'Social', text: 'GOOD NIGHT' },
  { id: 'soc-love', category: 'Social', text: 'I APPRECIATE YOUR HELP' },
  { id: 'soc-how', category: 'Social', text: 'HOW ARE YOU TODAY?' },
];

/** Ranks phrases deterministically by recorded local usage count, falling back to curated order. */
export function rankFrequentPhrases(
  phrases: CategorizedPhrase[],
  usageCounts: Record<string, number>,
  limit = 6
): CategorizedPhrase[] {
  return phrases
    .map((phrase, idx) => ({
      phrase,
      count: usageCounts[phrase.text] ?? 0,
      idx,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.idx - b.idx;
    })
    .slice(0, limit)
    .map((entry) => entry.phrase);
}

export interface ScanState {
  active: boolean;
  paused?: boolean;
  phase: 'row' | 'col';
  rowIndex: number;
  colIndex: number;
  /** Complete passes without a selection. */
  loops?: number;
}

/** Passes over the same rows or keys before scanning gives up and waits. */
export const MAX_SCAN_LOOPS = 3;

export const INITIAL_SCAN_STATE: ScanState = {
  active: false,
  paused: false,
  phase: 'row',
  rowIndex: 0,
  colIndex: 0,
};

/** Advance scanning cursor across rows or columns deterministically (no-op when stopped or paused). */
export function advanceScan(state: ScanState, rows: KeyboardKeyAction[][] = KEYBOARD_ROWS, maxLoops = MAX_SCAN_LOOPS): ScanState {
  if (!state.active || state.paused) return state;
  const length = state.phase === 'row' ? rows.length : rows[state.rowIndex]?.length ?? 1;
  const next = ((state.phase === 'row' ? state.rowIndex : state.colIndex) + 1) % length;
  const loops = (state.loops ?? 0) + (next === 0 ? 1 : 0);
  if (loops >= maxLoops) {
    // Nobody chose anything: leave a row that was opened by mistake, or stop
    // moving altogether so the screen does not scan on its own forever.
    return state.phase === 'col'
      ? { ...state, phase: 'row', colIndex: 0, loops: 0 }
      : { ...state, rowIndex: 0, colIndex: 0, paused: true, loops: 0 };
  }
  return state.phase === 'row'
    ? { ...state, rowIndex: next, colIndex: 0, loops }
    : { ...state, colIndex: next, loops };
}

/** Moves the highlight by hand. Scanning pauses so it does not run away again. */
export function stepScan(state: ScanState, direction: 1 | -1, rows: KeyboardKeyAction[][]): ScanState {
  if (!state.active) return state;
  const wrap = (i: number, n: number) => (i + direction + n) % n;
  return state.phase === 'row'
    ? { ...state, paused: true, rowIndex: wrap(state.rowIndex, rows.length), colIndex: 0, loops: 0 }
    : { ...state, paused: true, colIndex: wrap(state.colIndex, rows[state.rowIndex]?.length ?? 1), loops: 0 };
}

/** Leaves the current row and returns to choosing a row. */
export function leaveRow(state: ScanState): ScanState {
  return { ...state, phase: 'row', colIndex: 0, paused: false, loops: 0 };
}

/** Pause active row-column scanning while preserving exact highlighted row/column. */
export function pauseScan(state: ScanState): ScanState {
  if (!state.active) return state;
  return { ...state, paused: true };
}

/** Resume a paused scan from the exact row/column where it stopped. */
export function resumeScan(state: ScanState): ScanState {
  if (!state.active) return state;
  return { ...state, paused: false, loops: 0 };
}

/**
 * Trigger selection on the current scan cursor (simulating intentional blink).
 * Returns the next scan state plus any key action selected.
 */
export function triggerScanSelect(
  state: ScanState,
  rows: KeyboardKeyAction[][] = KEYBOARD_ROWS
): { nextState: ScanState; selectedAction: KeyboardKeyAction | null } {
  if (!state.active) {
    return { nextState: state, selectedAction: null };
  }
  if (state.phase === 'row') {
    return {
      nextState: {
        ...state,
        paused: false,
        phase: 'col',
        colIndex: 0,
        loops: 0,
      },
      selectedAction: null,
    };
  }
  const action = rows[state.rowIndex]?.[state.colIndex] ?? null;
  return {
    nextState: {
      ...state,
      paused: false,
      phase: 'row',
      rowIndex: 0,
      colIndex: 0,
      loops: 0,
    },
    selectedAction: action,
  };
}

const COMMON_WORDS: string[] = [
  'I', 'AM', 'ARE', 'ABOUT', 'ADJUST', 'AFTER', 'AGAIN', 'ALL', 'AND', 'ANSWER',
  'ANY', 'APPRECIATE', 'ASK', 'BACK', 'BATHROOM', 'BE', 'BED', 'BETTER', 'BLANKET',
  'BOOK', 'BREAK', 'BREATHE', 'BRING', 'CALL', 'CAN', 'CAREGIVER', 'CHAIR', 'CHANGE',
  'CHECK', 'CLEAR', 'CLOSE', 'COFFEE', 'COLD', 'COME', 'COMFORTABLE', 'COULD', 'DAY',
  'DIM', 'DISCOMFORT', 'DO', 'DOCTOR', 'DONE', 'DOOR', 'DRINK', 'EAT', 'EVENING',
  'EXPLAIN', 'EYES', 'FAMILY', 'FAN', 'FEEL', 'FEELING', 'FINE', 'FINISH', 'FOOD',
  'FOR', 'FRIEND', 'FROM', 'GET', 'GLASS', 'GO', 'GOING', 'GOOD', 'GREAT', 'HAND',
  'HAPPY', 'HAVE', 'HEAD', 'HEADSET', 'HEAR', 'HELLO', 'HELP', 'HERE', 'HI', 'HOME',
  'HOT', 'HOUR', 'HOW', 'HURT', 'IF', 'IN', 'IS', 'IT', 'JUST', 'KEEP', 'KIND',
  'KNOW', 'LATER', 'LEFT', 'LESS', 'LET', 'LIGHT', 'LIGHTS', 'LIKE', 'LISTEN',
  'LITTLE', 'LOOK', 'LOUD', 'LOVE', 'LUNCH', 'ME', 'MEDICATION', 'MESSAGE', 'MINUTES',
  'MORE', 'MORNING', 'MOVE', 'MUCH', 'MUSIC', 'MY', 'NAME', 'NEED', 'NEXT', 'NICE',
  'NIGHT', 'NO', 'NOT', 'NOW', 'NURSE', 'OF', 'OKAY', 'ON', 'OPEN', 'OR', 'OUT',
  'OUTSIDE', 'PAIN', 'PAUSE', 'PHONE', 'PILLOW', 'PLEASE', 'POSITION', 'QUESTION',
  'QUIET', 'READ', 'READY', 'REPEAT', 'REST', 'RIGHT', 'ROOM', 'SAY', 'SEE',
  'SENSOR', 'SENSORS', 'SEND', 'SIT', 'SLEEP', 'SLOW', 'SOON', 'SORRY', 'SPEAK',
  'STAND', 'START', 'STOP', 'SURE', 'TABLE', 'TALK', 'TEA', 'TELL', 'THANK', 'THANKS',
  'THAT', 'THE', 'THEN', 'THERE', 'THINK', 'THIS', 'THIRSTY', 'TIME', 'TIRED', 'TO',
  'TODAY', 'TOMORROW', 'TOO', 'TURN', 'TV', 'UNDERSTAND', 'UP', 'VERY', 'WAIT',
  'WANT', 'WARM', 'WATER', 'WE', 'WELL', 'WHAT', 'WHEN', 'WHERE', 'WHO', 'WHY',
  'WINDOW', 'WITH', 'WOULD', 'WRITE', 'YES', 'YOU', 'YOUR',
];

/** Deterministic next-word prediction table used when input ends with whitespace. */
const NEXT_WORD_MAP: Record<string, string[]> = {
  I: ['NEED', 'WANT', 'AM', 'FEEL', 'WOULD', 'UNDERSTAND'],
  NEED: ['WATER', 'HELP', 'REST', 'BREAK', 'BATHROOM', 'MORE'],
  WANT: ['WATER', 'REST', 'FOOD', 'MUSIC', 'READ', 'HELP'],
  PLEASE: ['WAIT', 'HELP', 'CHECK', 'ADJUST', 'OPEN', 'CLOSE'],
  THANK: ['YOU', 'SO', 'VERY', 'MUCH'],
  GOOD: ['MORNING', 'EVENING', 'NIGHT', 'DAY', 'THANKS'],
  CALL: ['CAREGIVER', 'FAMILY', 'NURSE', 'DOCTOR', 'ME'],
  FEEL: ['COLD', 'WARM', 'TIRED', 'BETTER', 'PAIN', 'COMFORTABLE'],
  FEELING: ['COLD', 'WARM', 'TIRED', 'BETTER', 'GOOD', 'COMFORTABLE'],
  AM: ['TIRED', 'COLD', 'WARM', 'READY', 'FINE', 'THIRSTY'],
  ADJUST: ['PILLOW', 'CHAIR', 'LIGHTS', 'BED', 'HEADSET'],
  MY: ['PILLOW', 'FAMILY', 'CAREGIVER', 'HEAD', 'BACK', 'HAND'],
  CHECK: ['SENSORS', 'MEDICATION', 'DOOR', 'WINDOW', 'MESSAGE'],
  HOW: ['ARE', 'IS', 'MUCH', 'LONG'],
  WHAT: ['TIME', 'IS', 'NEXT', 'HAPPENED'],
  WHERE: ['IS', 'ARE', 'MY'],
  OPEN: ['WINDOW', 'DOOR', 'LIGHTS', 'BOOK'],
  CLOSE: ['WINDOW', 'DOOR', 'LIGHTS'],
  TURN: ['ON', 'OFF', 'UP', 'DOWN'],
  CAN: ['YOU', 'I', 'WE'],
  WOULD: ['LIKE', 'YOU', 'BE'],
};

const DEFAULT_SUGGESTIONS = ['I', 'PLEASE', 'HELLO', 'YES', 'NO', 'THANK'];

/** Words this person has spoken or saved. Stays in this browser. */
export interface LearnedWords {
  words: Record<string, number>;
  /** "PREVIOUS NEXT" -> count */
  pairs: Record<string, number>;
}

export const EMPTY_LEARNED: LearnedWords = { words: {}, pairs: {} };

const MAX_LEARNED = 400;

function keepMostUsed(counts: Record<string, number>): Record<string, number> {
  const entries = Object.entries(counts);
  if (entries.length <= MAX_LEARNED) return counts;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_LEARNED));
}

/** Learns from a message the person chose to speak or save, never from unfinished text. */
export function learnFromMessage(learned: LearnedWords, message: string): LearnedWords {
  const words = { ...learned.words };
  const pairs = { ...learned.pairs };
  for (const sentence of message.toUpperCase().split(/[.!?]+/)) {
    const tokens = sentence.match(/[A-Z][A-Z']*/g) ?? [];
    tokens.forEach((word, i) => {
      words[word] = (words[word] ?? 0) + 1;
      if (i > 0) {
        const pair = `${tokens[i - 1]} ${word}`;
        pairs[pair] = (pairs[pair] ?? 0) + 1;
      }
    });
  }
  return { words: keepMostUsed(words), pairs: keepMostUsed(pairs) };
}

/**
 * Local word suggestions: the person's own words first (most used first), then
 * the built-in list. No network request and no language model.
 */
export function getWordSuggestions(text: string, limit = 6, learned: LearnedWords = EMPTY_LEARNED): string[] {
  const unique = (...lists: string[][]) => [...new Set(lists.flat())].slice(0, limit);
  const byCount = (entries: Array<[string, number]>) =>
    entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([w]) => w);

  const trailingSpace = /\s$/.test(text);
  const trimmed = text.trim();
  const parts = trimmed.split(/\s+/);
  const lastWord = (parts[parts.length - 1] ?? '').toUpperCase().replace(/[^A-Z']/g, '');
  if (!trimmed || !lastWord) return DEFAULT_SUGGESTIONS.slice(0, limit);

  if (trailingSpace) {
    // After the end of a sentence the previous word says little about the next one.
    if (/[.!?]$/.test(trimmed)) return DEFAULT_SUGGESTIONS.slice(0, limit);
    const followers = byCount(
      Object.entries(learned.pairs)
        .filter(([pair]) => pair.startsWith(`${lastWord} `))
        .map(([pair, n]) => [pair.slice(lastWord.length + 1), n])
    );
    return unique(followers, NEXT_WORD_MAP[lastWord] ?? [], followers.length ? [] : NEXT_WORD_MAP[lastWord] ? [] : DEFAULT_SUGGESTIONS);
  }

  const matches = (word: string) => word.startsWith(lastWord) && word !== lastWord;
  return unique(
    byCount(Object.entries(learned.words).filter(([w]) => matches(w))),
    COMMON_WORDS.filter(matches)
  );
}

/** Replaces the active trailing word with the selected suggestion followed by a space. */
export function applySuggestion(currentText: string, suggestion: string): string {
  if (!currentText || /\s$/.test(currentText)) {
    return `${currentText}${suggestion} `;
  }
  const idx = currentText.lastIndexOf(' ');
  const prefix = idx === -1 ? '' : currentText.slice(0, idx + 1);
  return `${prefix}${suggestion} `;
}

export function deleteLastWord(currentText: string): string {
  const trimmedEnd = currentText.replace(/\s+$/, '');
  if (!trimmedEnd) return '';
  const lastSpace = trimmedEnd.lastIndexOf(' ');
  if (lastSpace === -1) return '';
  return trimmedEnd.slice(0, lastSpace + 1);
}

export interface SavedMessage {
  id: string;
  text: string;
  savedAt: string;
}

/** Splits a document into readable, navigable sentences for READ mode TTS. */
export function splitIntoSentences(text: string): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  const rawParts = cleaned
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return rawParts.length > 0 ? rawParts : [cleaned];
}

export interface SessionRecord {
  id: string;
  timestamp: string;
  type: 'recording' | 'write' | 'read' | 'help' | 'calibration';
  title: string;
  summary: string;
  durationMs?: number;
  /**
   * How the entry came about: an eye command from the simulator or a device, or
   * `manual` for mouse, touch and keyboard.
   */
  dataSource: 'simulated' | 'recorded' | 'live' | 'manual';
  detail?: string;
}

/** Safely escapes a single CSV cell value to prevent formula/comma breakage. */
export function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function serializeSessionsToCsv(records: SessionRecord[]): string {
  const header = ['ID', 'Timestamp', 'Type', 'Title', 'Summary', 'Duration (s)', 'Data Source'].join(',');
  const rows = records.map((r) =>
    [
      escapeCsvCell(r.id),
      escapeCsvCell(r.timestamp),
      escapeCsvCell(r.type),
      escapeCsvCell(r.title),
      escapeCsvCell(r.summary),
      escapeCsvCell(r.durationMs != null ? (r.durationMs / 1000).toFixed(1) : ''),
      escapeCsvCell(r.dataSource),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
