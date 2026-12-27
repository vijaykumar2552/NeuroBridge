import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_ROWS,
  KEYBOARD_ROWS_SYMBOLS,
  CATEGORIZED_PHRASES,
  INITIAL_SCAN_STATE,
  advanceScan,
  pauseScan,
  resumeScan,
  triggerScanSelect,
  getWordSuggestions,
  applySuggestion,
  deleteLastWord,
  rankFrequentPhrases,
  splitIntoSentences,
  escapeCsvCell,
  serializeSessionsToCsv,
  KEYBOARD_ROWS_SCAN,
  MAX_SCAN_LOOPS,
  averageScanSteps,
  buildScanRows,
  EMPTY_LEARNED,
  learnFromMessage,
  leaveRow,
  stepScan,
} from './communications';

test('row-column scanner advances, pauses, resumes, and selects keys accurately', () => {
  let state = { ...INITIAL_SCAN_STATE, active: true };
  state = advanceScan(state, KEYBOARD_ROWS); // row 1 ('A' row)
  assert.equal(state.phase, 'row');
  assert.equal(state.rowIndex, 1);

  // Pausing freezes cursor position accurately
  const paused = pauseScan(state);
  assert.equal(paused.paused, true);
  assert.equal(advanceScan(paused, KEYBOARD_ROWS).rowIndex, 1);

  // Resuming continues from preserved row
  const resumed = resumeScan(paused);
  assert.equal(resumed.paused, false);
  assert.equal(advanceScan(resumed, KEYBOARD_ROWS).rowIndex, 2);

  // First blink locks row 1
  const lock = triggerScanSelect(resumed, KEYBOARD_ROWS);
  assert.equal(lock.selectedAction, null);
  assert.equal(lock.nextState.phase, 'col');
  assert.equal(lock.nextState.rowIndex, 1);
  assert.equal(lock.nextState.colIndex, 0);

  // Advance 2 columns -> index 2 ('D')
  let colState = advanceScan(lock.nextState, KEYBOARD_ROWS);
  colState = advanceScan(colState, KEYBOARD_ROWS);
  const pick = triggerScanSelect(colState, KEYBOARD_ROWS);
  assert.deepEqual(pick.selectedAction, { kind: 'char', label: 'D', value: 'D' });
  assert.equal(pick.nextState.phase, 'row');
  assert.equal(pick.nextState.rowIndex, 0);
});

test('symbols layer includes digits and punctuation keys', () => {
  const labels = KEYBOARD_ROWS_SYMBOLS.flat().map((k) => k.label);
  for (const ch of ['1', '2', '3', '0', '.', ',', '?', '!', ':', ';', '-', '(', ')']) {
    assert.ok(labels.includes(ch), `Expected symbols layer to include ${ch}`);
  }
});

test('word suggestions support prefix match and deterministic next-word prediction', () => {
  const suggestions = getWordSuggestions('HEL');
  assert.ok(suggestions.includes('HELLO'));
  assert.ok(suggestions.includes('HELP'));
  assert.equal(applySuggestion('HEL', 'HELLO'), 'HELLO ');
  assert.equal(applySuggestion('NEED WA', 'WATER'), 'NEED WATER ');

  const nextAfterNeed = getWordSuggestions('NEED ');
  assert.ok(nextAfterNeed.includes('WATER'));
  assert.ok(nextAfterNeed.includes('HELP'));

  const nextAfterThank = getWordSuggestions('THANK ');
  assert.equal(nextAfterThank[0], 'YOU');
});

test('rankFrequentPhrases orders phrases by local usage count deterministically', () => {
  const ranked = rankFrequentPhrases(
    CATEGORIZED_PHRASES,
    { 'I WOULD LIKE WATER': 5, 'GOOD NIGHT': 2 },
    3
  );
  assert.equal(ranked[0].text, 'I WOULD LIKE WATER');
  assert.equal(ranked[1].text, 'GOOD NIGHT');
  assert.equal(ranked.length, 3);
});

test('deleteLastWord removes only the last word cleanly', () => {
  assert.equal(deleteLastWord('HELLO WATER'), 'HELLO ');
  assert.equal(deleteLastWord('HELLO '), '');
  assert.equal(deleteLastWord(''), '');
});

test('splitIntoSentences splits paragraphs and punctuation', () => {
  const sentences = splitIntoSentences('First sentence. Second one!\n\nThird line?');
  assert.deepEqual(sentences, ['First sentence.', 'Second one!', 'Third line?']);
  assert.deepEqual(splitIntoSentences('   '), []);
});

test('CSV export neutralizes formula injection and escapes quotes', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  const csv = serializeSessionsToCsv([
    {
      id: 's1',
      timestamp: '2026-12-23T09:00:00.000Z',
      type: 'write',
      title: 'Note "A"',
      summary: 'HELLO',
      durationMs: 12500,
      dataSource: 'simulated',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /"Note ""A"""/);
  assert.match(lines[1], /"12\.5"/);
});

test('scan layout holds every letter once and needs clearly fewer steps than QWERTY', () => {
  const letters = KEYBOARD_ROWS_SCAN.flat().flatMap((k) => (k.kind === 'char' ? [k.value] : []));
  assert.equal(new Set(letters).size, letters.length);
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') assert.ok(letters.includes(ch));
  assert.ok(KEYBOARD_ROWS_SCAN.every((row) => row.every(Boolean)));
  const text = CATEGORIZED_PHRASES.map((p) => p.text).join(' ');
  const scan = averageScanSteps(KEYBOARD_ROWS_SCAN, text);
  const qwerty = averageScanSteps(KEYBOARD_ROWS, text);
  assert.ok(scan < qwerty * 0.7, `scan ${scan.toFixed(2)} steps, QWERTY ${qwerty.toFixed(2)} steps`);
});

test('suggestions, undo and the other key layer can be reached by scanning', () => {
  const rows = buildScanRows('scan', ['WATER', 'WAIT']);
  assert.deepEqual(rows[0].map((k) => k.kind), ['suggest', 'suggest']);
  assert.ok(rows.at(-1)!.some((k) => k.kind === 'undo'));
  assert.ok(rows.at(-1)!.some((k) => k.kind === 'layout'));
  assert.equal(buildScanRows('scan', []).length, rows.length - 1);
});

test('scanning leaves an unused row and finally stops by itself', () => {
  const rows = KEYBOARD_ROWS;
  let s = { ...INITIAL_SCAN_STATE, active: true, phase: 'col' as 'row' | 'col', rowIndex: 1 };
  for (let i = 0; i < rows[1].length * MAX_SCAN_LOOPS; i++) s = advanceScan(s, rows) as typeof s;
  assert.equal(s.phase, 'row');
  assert.equal(s.rowIndex, 1);
  s = { ...s, rowIndex: 0 };
  for (let i = 0; i < rows.length * MAX_SCAN_LOOPS; i++) s = advanceScan(s, rows) as typeof s;
  assert.equal(s.paused, true);
  assert.equal(advanceScan(s, rows), s);
});

test('manual steps wrap around and pause, and a row can be left', () => {
  const start = { ...INITIAL_SCAN_STATE, active: true };
  const back = stepScan(start, -1, KEYBOARD_ROWS);
  assert.equal(back.rowIndex, KEYBOARD_ROWS.length - 1);
  assert.equal(back.paused, true);
  assert.equal(leaveRow({ ...start, phase: 'col', colIndex: 4 }).phase, 'row');
});

test('learned words come first, stay bounded and never cross sentences', () => {
  let learned = learnFromMessage(EMPTY_LEARNED, 'I want my WALKER. Thanks');
  learned = learnFromMessage(learned, 'WALKER please');
  assert.equal(getWordSuggestions('WA', 6, learned)[0], 'WALKER');
  assert.equal(getWordSuggestions('MY ', 6, learned)[0], 'WALKER');
  assert.equal(learned.pairs['WALKER THANKS'], undefined);
  assert.equal(new Set(getWordSuggestions('I ', 6, learned)).size, getWordSuggestions('I ', 6, learned).length);
  const many = learnFromMessage(EMPTY_LEARNED, Array.from({ length: 900 }, (_, i) => 'W' + [...String(i)].map((d) => 'ABCDEFGHIJ'[+d]).join('')).join(' '));
  assert.ok(Object.keys(many.words).length <= 400);
});
