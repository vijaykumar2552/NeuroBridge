import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HELP_PHRASES,
  DEFAULT_SETTINGS,
  INITIAL_SAVED_MESSAGES,
  loadCalibration,
  loadDraft,
  loadLearnedWords,
  loadHelpPhrases,
  loadPhraseUsage,
  loadSavedCalibrationProfiles,
  loadSavedMessages,
  loadSessions,
  loadSettings,
  onStorageProblem,
  resetAllLocalData,
  sanitizeSettings,
  saveCalibration,
  saveDraft,
  saveHelpPhrases,
  saveLearnedWords,
  savePhraseUsage,
  saveSavedCalibrationProfiles,
  saveSavedMessages,
  saveSessions,
  saveSettings,
  unsavedRecords,
} from './storage';
import { DEFAULT_CALIBRATION_PROFILE } from './eogSimulator';
import { SessionRecord, serializeSessionsToCsv } from './communications';

interface MockStorageOptions {
  throwOnGet?: boolean;
  throwOnSet?: boolean;
  throwOnRemove?: boolean;
}

function installMockWindow(initial: Record<string, string> = {}, opts: MockStorageOptions = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const localStorage = {
    getItem(key: string): string | null {
      if (opts.throwOnGet) throw new Error('SecurityError: storage denied');
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      if (opts.throwOnSet) throw new Error('QuotaExceededError: storage full');
      store.set(key, String(value));
    },
    removeItem(key: string): void {
      if (opts.throwOnRemove) throw new Error('SecurityError: remove denied');
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    get length(): number {
      return store.size;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
  };
  (globalThis as unknown as { window?: unknown }).window = { localStorage };
  return store;
}

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe('sanitizeSettings', () => {
  it('returns defaults for null, arrays, and primitives', () => {
    assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings(['bad']), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings('invalid'), DEFAULT_SETTINGS);
    assert.deepEqual(sanitizeSettings(42), DEFAULT_SETTINGS);
  });

  it('clamps out-of-range numeric settings and rejects invalid enums/types', () => {
    const cleaned = sanitizeSettings({
      theme: 'sepia',
      textScale: 'giant',
      highContrastFocus: 'yes',
      scanIntervalMs: 99999,
      dwellGuardMs: -50,
      ttsEnabled: 1,
      ttsRate: 0.1,
      ttsPitch: 1.35,
      ttsVolume: 5,
      ttsVoiceURI: 123,
      defaultSignalCondition: 'broken',
      notchFilterEnabled: 'false',
    });

    assert.equal(cleaned.theme, DEFAULT_SETTINGS.theme);
    assert.equal(cleaned.textScale, DEFAULT_SETTINGS.textScale);
    assert.equal(cleaned.highContrastFocus, DEFAULT_SETTINGS.highContrastFocus);
    assert.equal(cleaned.scanIntervalMs, 3500);
    assert.equal(cleaned.dwellGuardMs, 150);
    assert.equal(cleaned.ttsEnabled, DEFAULT_SETTINGS.ttsEnabled);
    assert.equal(cleaned.ttsRate, 0.5);
    assert.equal(cleaned.ttsPitch, 1.35);
    assert.equal(cleaned.ttsVolume, 1);
    assert.equal(cleaned.ttsVoiceURI, '');
    assert.equal(cleaned.defaultSignalCondition, DEFAULT_SETTINGS.defaultSignalCondition);
    assert.equal(cleaned.notchFilterEnabled, DEFAULT_SETTINGS.notchFilterEnabled);
  });

  it('rejects NaN and Infinity for numeric fields', () => {
    const cleaned = sanitizeSettings({
      scanIntervalMs: Number.NaN,
      dwellGuardMs: Number.POSITIVE_INFINITY,
      ttsPitch: Number.NEGATIVE_INFINITY,
    });
    assert.equal(cleaned.scanIntervalMs, DEFAULT_SETTINGS.scanIntervalMs);
    assert.equal(cleaned.dwellGuardMs, DEFAULT_SETTINGS.dwellGuardMs);
    assert.equal(cleaned.ttsPitch, DEFAULT_SETTINGS.ttsPitch);
  });
});

describe('localStorage safety and validation', () => {
  it('handles missing window.localStorage gracefully across all loaders, savers, and reset', () => {
    assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
    assert.deepEqual(loadCalibration(), DEFAULT_CALIBRATION_PROFILE);
    assert.deepEqual(loadSessions(), []);
    assert.deepEqual(loadHelpPhrases(), DEFAULT_HELP_PHRASES);
    assert.deepEqual(loadSavedMessages(), INITIAL_SAVED_MESSAGES);
    assert.deepEqual(loadPhraseUsage(), {});
    assert.deepEqual(loadSavedCalibrationProfiles(), []);

    assert.doesNotThrow(() => saveSettings(DEFAULT_SETTINGS));
    assert.doesNotThrow(() => saveCalibration(DEFAULT_CALIBRATION_PROFILE));
    assert.doesNotThrow(() => saveSessions([]));
    assert.doesNotThrow(() => saveHelpPhrases(DEFAULT_HELP_PHRASES));
    assert.doesNotThrow(() => saveSavedMessages(INITIAL_SAVED_MESSAGES));
    assert.doesNotThrow(() => savePhraseUsage({ YES: 2 }));
    assert.doesNotThrow(() => saveSavedCalibrationProfiles([]));
    assert.doesNotThrow(() => resetAllLocalData());
  });

  it('catches throwing localStorage getItem/setItem/removeItem (SecurityError)', () => {
    installMockWindow({}, { throwOnGet: true, throwOnSet: true, throwOnRemove: true });
    assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
    assert.deepEqual(loadCalibration(), DEFAULT_CALIBRATION_PROFILE);
    assert.deepEqual(loadSessions(), []);
    assert.deepEqual(loadHelpPhrases(), DEFAULT_HELP_PHRASES);
    assert.deepEqual(loadSavedMessages(), INITIAL_SAVED_MESSAGES);
    assert.deepEqual(loadPhraseUsage(), {});
    assert.deepEqual(loadSavedCalibrationProfiles(), []);

    assert.doesNotThrow(() => saveSettings(DEFAULT_SETTINGS));
    assert.doesNotThrow(() => resetAllLocalData());
  });

  it('filters malformed JSON and invalid entry shapes without crashing', () => {
    installMockWindow({
      'neurobridge.settings.v1': '{not-json',
      'neurobridge.calibration.v1': JSON.stringify({
        isCalibrated: 'nope',
        horizontalLeftThresholdUv: -9999,
        blinkThresholdUv: 5,
        baselineNoiseUv: -12,
      }),
      'neurobridge.sessions.v1': JSON.stringify([
        { id: 'bad-type', timestamp: '2026-01-01', type: 'corrupt', title: 'Bad', summary: 'Bad' },
        {
          id: 'good-1',
          timestamp: '2026-12-23T10:00:00.000Z',
          type: 'help',
          title: 'Help Request',
          summary: 'Need Water',
          dataSource: 'simulated',
        },
        null,
      ]),
      'neurobridge.helpPhrases.v1': JSON.stringify([
        { id: 'bad-cat', label: 'Bad', message: 'Bad', category: 'Unknown' },
      ]),
      'neurobridge.savedMessages.v1': JSON.stringify([
        { id: 'm1', text: 'HELLO', savedAt: '2026-12-23T10:00:00.000Z' },
        { id: 123, text: 'BAD' },
      ]),
      'neurobridge.phraseUsage.v1': JSON.stringify({ YES: 3, NO: -2, BAD: 'x', INF: null }),
      'neurobridge.calibrationProfiles.v1': JSON.stringify([
        { id: 'invalid-profile', name: 'Broken' },
      ]),
    });

    assert.deepEqual(loadSettings(), DEFAULT_SETTINGS);
    const cal = loadCalibration();
    assert.equal(cal.isCalibrated, false);
    assert.equal(cal.horizontalLeftThresholdUv, -400);
    assert.equal(cal.blinkThresholdUv, 20);
    assert.equal(cal.baselineNoiseUv, 0);

    const sessions = loadSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].id, 'good-1');

    // All invalid help phrases fall back to defaults
    assert.deepEqual(loadHelpPhrases(), DEFAULT_HELP_PHRASES);

    const savedMsgs = loadSavedMessages();
    assert.equal(savedMsgs.length, 1);
    assert.equal(savedMsgs[0].id, 'm1');

    assert.deepEqual(loadPhraseUsage(), { YES: 3 });
    assert.deepEqual(loadSavedCalibrationProfiles(), []);
  });

  it('persists valid data across round-trips and clears every key on resetAllLocalData', () => {
    const store = installMockWindow();
    const customSettings = {
      ...DEFAULT_SETTINGS,
      theme: 'dark' as const,
      ttsPitch: 1.35,
      scanIntervalMs: 3200,
    };
    saveSettings(customSettings);
    saveCalibration({ ...DEFAULT_CALIBRATION_PROFILE, isCalibrated: true, blinkThresholdUv: 185 });
    saveSessions([
      {
        id: 's-1',
        timestamp: '2026-12-23T11:00:00.000Z',
        type: 'write',
        title: 'Composed Phrase',
        summary: '"WATER PLEASE"',
        dataSource: 'simulated',
      },
    ]);
    saveHelpPhrases([
      { id: 'hp-1', label: 'Tea', message: 'May I have tea?', category: 'Comfort' },
    ]);
    saveSavedMessages([{ id: 'sm-1', text: 'TEST MSG', savedAt: '2026-12-23T11:00:00.000Z' }]);
    savePhraseUsage({ 'PLEASE WAIT': 4 });
    saveSavedCalibrationProfiles([]);

    saveDraft('UNFINISHED ');
    saveLearnedWords({ words: { TEA: 2 }, pairs: {} });

    assert.equal(store.size, 9);
    assert.equal(loadDraft(), 'UNFINISHED ');
    assert.deepEqual(loadLearnedWords(), { words: { TEA: 2 }, pairs: {} });
    assert.deepEqual(loadSettings(), customSettings);
    assert.equal(loadCalibration().isCalibrated, true);
    assert.equal(loadSessions()[0].id, 's-1');
    assert.equal(loadHelpPhrases()[0].id, 'hp-1');
    assert.equal(loadSavedMessages()[0].id, 'sm-1');
    assert.equal(loadPhraseUsage()['PLEASE WAIT'], 4);

    resetAllLocalData();
    assert.equal(store.size, 0);
  });
});

describe('honest and safe stored data', () => {
  it('removes the invented demo sessions of earlier versions but keeps real entries', () => {
    const entry = { timestamp: '2026-12-23T09:00:00.000Z', type: 'write', title: 'T', summary: 'S', dataSource: 'simulated' };
    installMockWindow({
      'neurobridge.sessions.v1': JSON.stringify([{ ...entry, id: 'demo-1' }, { ...entry, id: 'sess-1' }, { ...entry, id: 'demo-3' }]),
    });
    assert.deepEqual(loadSessions().map((s) => s.id), ['sess-1']);
  });

  it('rejects calibration profiles whose thresholds would disable detection', () => {
    const thresholds = {
      baselineHorizontalUv: 0, baselineVerticalUv: 0, noiseStdDevUv: 4, rmsDiffNoiseUv: 1,
      horizontalLeftThresholdUv: -80, horizontalRightThresholdUv: 80, blinkThresholdUv: 140,
      doubleBlinkMinGapMs: 150, doubleBlinkMaxGapMs: 550, uncertaintyBandRatio: 0.18, maxNoiseRatioFactor: 3.4,
    };
    const p = (id: string, t: object, source = 'SIMULATED') => ({ id, name: id, source, profile: {}, qualityReport: {}, thresholds: t });
    installMockWindow({
      'neurobridge.calibrationProfiles.v1': JSON.stringify([
        p('ok', thresholds),
        p('null', { ...thresholds, blinkThresholdUv: null }),
        p('zero', { ...thresholds, horizontalLeftThresholdUv: 0 }),
        p('source', thresholds, 'REAL'),
      ]),
    });
    assert.deepEqual(loadSavedCalibrationProfiles().map((x) => x.id), ['ok']);
  });

  it('reports when changes cannot be stored', () => {
    installMockWindow({}, { throwOnSet: true });
    const seen: boolean[] = [];
    onStorageProblem((failed) => seen.push(failed));
    saveDraft('A');
    onStorageProblem(null);
    assert.deepEqual(seen, [true]);
  });

  /** Storage in which only the named records can be written or not. */
  function partlyFull() {
    const opts: MockStorageOptions = {};
    const store = installMockWindow({}, opts);
    resetAllLocalData();
    const full = new Set<string>();
    const { localStorage } = (globalThis as unknown as { window: { localStorage: { setItem(k: string, v: string): void } } }).window;
    const write = localStorage.setItem;
    localStorage.setItem = (key, value) => {
      if (full.has(key.split('.')[1])) throw new Error('QuotaExceededError: storage full');
      write(key, value);
    };
    return { store, full, opts };
  }

  it('keeps the warning while one record is not stored, whatever else is saved', () => {
    const { store, full } = partlyFull();
    const seen: boolean[] = [];
    onStorageProblem((failed) => seen.push(failed));
    full.add('sessions');
    saveSessions([]);
    saveDraft('A');
    saveSettings(DEFAULT_SETTINGS);
    assert.deepEqual(seen, [true, true, true], 'the draft was saved, the history was not');
    assert.equal(store.get('neurobridge.draft.v1'), '"A"');
    assert.equal(store.has('neurobridge.sessions.v1'), false);
    full.clear();
    saveDraft('AB');
    assert.equal(seen.at(-1), false, 'there is room again, so the history was stored as well');
    assert.equal(store.get('neurobridge.sessions.v1'), '[]');
    onStorageProblem(null);
  });

  it('names what is not stored and stores its newest state as soon as there is room', () => {
    const { store, full } = partlyFull();
    saveSavedMessages([{ id: 'a', text: 'OLD', savedAt: '2026-12-25' }]);
    let named: string[] = [];
    onStorageProblem((_, records) => (named = records));
    full.add('savedMessages').add('sessions');
    saveSavedMessages([{ id: 'b', text: 'FIRST TRY', savedAt: '2026-12-25' }]);
    saveSavedMessages([{ id: 'c', text: 'NEWEST', savedAt: '2026-12-25' }]);
    saveSessions([]);
    assert.deepEqual(named, ['session history', 'saved messages']);
    assert.match(store.get('neurobridge.savedMessages.v1')!, /OLD/, 'a failure leaves the stored version alone');
    // Room for one of the two only.
    full.delete('sessions');
    saveDraft('A');
    assert.deepEqual([named, unsavedRecords()], [['saved messages'], ['saved messages']]);
    full.clear();
    saveDraft('AB');
    assert.deepEqual([named, unsavedRecords()], [[], []]);
    assert.deepEqual(loadSavedMessages().map((m) => m.text), ['NEWEST'], 'as it will be read after a reload');
    assert.equal(loadDraft(), 'AB');
    onStorageProblem(null);
  });

  it('does not take a browser without storage for a successful save', () => {
    (globalThis as unknown as { window?: unknown }).window = { localStorage: null };
    const seen: boolean[] = [];
    onStorageProblem((failed) => seen.push(failed));
    saveDraft('A');
    assert.deepEqual([seen, unsavedRecords()], [[true], ['message being written']]);
    installMockWindow();
    resetAllLocalData();
    onStorageProblem(null);
  });

  it('ends the warning only when every failed record is stored', () => {
    const { full } = partlyFull();
    let failed = false;
    onStorageProblem((f) => (failed = f));
    full.add('sessions').add('savedMessages');
    saveSessions([]);
    saveSavedMessages([]);
    saveSessions([]);
    full.delete('sessions');
    saveSessions([]);
    assert.equal(failed, true, 'the messages are still missing');
    full.clear();
    saveSavedMessages([]);
    assert.equal(failed, false);
    // A record that was saved before can fail again.
    full.add('sessions');
    saveSessions([]);
    assert.equal(failed, true);
    full.clear();
    saveSessions([]);
    assert.equal(failed, false);
    onStorageProblem(null);
  });

  it('reports a failure from before anyone listened, and forgets it when all data is deleted', () => {
    const { full, opts } = partlyFull();
    full.add('settings');
    saveSettings(DEFAULT_SETTINGS);
    const seen: boolean[] = [];
    onStorageProblem((failed) => seen.push(failed));
    assert.deepEqual(seen, [true]);
    opts.throwOnRemove = true;
    resetAllLocalData();
    assert.deepEqual(seen, [true], 'nothing was deleted, so nothing is solved');
    opts.throwOnRemove = false;
    resetAllLocalData();
    assert.deepEqual(seen, [true, false]);
    onStorageProblem(null);
  });
});

describe('session export integration', () => {
  it('neutralizes CSV formula injection prefixes and preserves valid JSON round-trip', () => {
    const store = installMockWindow();
    const malicious: SessionRecord[] = [
      {
        id: 'inj-1',
        timestamp: '2026-12-23T12:00:00.000Z',
        type: 'write',
        title: '=CMD|calc!A0',
        summary: '+1-2@SUM(A1:A2)',
        durationMs: 12500,
        dataSource: 'simulated',
      },
    ];
    saveSessions(malicious);

    const parsedFromStorage = JSON.parse(store.get('neurobridge.sessions.v1')!) as SessionRecord[];
    assert.equal(parsedFromStorage.length, 1);
    assert.equal(parsedFromStorage[0].id, 'inj-1');

    const csv = serializeSessionsToCsv(parsedFromStorage);
    const lines = csv.split('\n');
    assert.equal(lines.length, 2);
    assert.equal(lines[0], 'ID,Timestamp,Type,Title,Summary,Duration (s),Data Source');
    assert.ok(lines[1].includes(`"'=CMD|calc!A0"`));
    assert.ok(lines[1].includes(`"'+1-2@SUM(A1:A2)"`));
    assert.ok(lines[1].includes('"12.5"'));
  });
});
