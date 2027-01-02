import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppSettings, DEFAULT_SETTINGS } from '../../utils/storage';
import { SETTINGS_COUNT, changedSettings } from './changed';
import { SECTIONS } from './sections';

describe('settings that differ from the standard', () => {
  it('lists none when nothing was changed', () => {
    assert.deepEqual(changedSettings(DEFAULT_SETTINGS), []);
  });

  it('knows every setting, each in a section that exists', () => {
    const other = Object.fromEntries(
      Object.entries(DEFAULT_SETTINGS).map(([key, v]) => [key, typeof v === 'boolean' ? !v : typeof v === 'number' ? v + 1 : v === null ? 500 : `${v}-other`])
    ) as unknown as AppSettings;
    const all = changedSettings(other);
    assert.equal(all.length, Object.keys(DEFAULT_SETTINGS).length);
    assert.equal(SETTINGS_COUNT, all.length);
    for (const c of all) assert.ok(SECTIONS.some((s) => s.id === c.section), c.name);
  });

  it('says the value now and the standard value in the words of the screens', () => {
    const list = changedSettings({ ...DEFAULT_SETTINGS, scanIntervalMs: 2000, confirmMode: 'off', keyIntervalMs: 900, theme: 'dark', ttsVolume: 0.5 });
    assert.deepEqual(list.map((c) => [c.name, c.now, c.standard]), [
      ['Time per row', '2.0 s', '1.4 s'],
      ['Time per key', '0.9 s', 'Same as for rows'],
      ['Volume', '50 %', '100 %'],
      ['Ask before', 'Nothing', 'Speaking and clearing'],
      ['Theme', 'Dark', 'Light'],
    ]);
  });
});
