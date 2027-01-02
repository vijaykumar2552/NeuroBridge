import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SECTIONS } from './components/advanced/sections';
import { EMPTY_NAV, NAV_GROUPS, PLACES, RECENT_KEPT, findPlaces, placeNow, readNavState, visited } from './navigation';
import { VIEW_TITLE, ViewId } from './types';

const at = { view: 'dashboard' as ViewId, section: 'connection' as const, read: 'texts' as const, tab: 'overview' as const };

describe('navigation', () => {
  it('has an entry for every screen and every advanced section, each once', () => {
    for (const view of Object.keys(VIEW_TITLE)) assert.ok(PLACES.some((p) => p.key === view), view);
    for (const s of SECTIONS) assert.ok(PLACES.some((p) => p.section === s.id), s.id);
    assert.equal(new Set(PLACES.map((p) => p.key)).size, PLACES.length);
    assert.equal(new Set(PLACES.map((p) => p.title)).size, PLACES.length);
    assert.equal(new Set(NAV_GROUPS.map((g) => g.id)).size, NAV_GROUPS.length);
  });

  it('shows every screen without “More”', () => {
    for (const p of PLACES) if (p.more) assert.notEqual(p.key, p.view);
  });

  it('names the part that is open, and otherwise the screen', () => {
    assert.equal(placeNow(at).key, 'dashboard');
    assert.equal(placeNow({ ...at, view: 'read' }).key, 'read');
    assert.equal(placeNow({ ...at, view: 'read', read: 'phrases' }).key, 'read:phrases');
    assert.equal(placeNow({ ...at, view: 'advanced', section: 'timing' }).key, 'advanced:timing');
    assert.equal(placeNow({ ...at, view: 'recognition' }).key, 'recognition');
    assert.equal(placeNow({ ...at, view: 'recognition', tab: 'method' }).key, 'recognition:method');
  });

  it('finds screens by title first, and by words people would use', () => {
    assert.equal(findPlaces('cal')[0].key, 'calibration');
    assert.equal(findPlaces('signal mon')[0].key, 'monitor');
    assert.ok(findPlaces('dwell').some((p) => p.key === 'advanced:timing'));
    assert.ok(findPlaces('voice').some((p) => p.key === 'advanced:communication'));
    assert.ok(findPlaces('confusion matrix').some((p) => p.key === 'recognition:evaluation'));
    assert.deepEqual(findPlaces('  '), []);
    assert.deepEqual(findPlaces('zzz'), []);
  });

  it('keeps the newest places, each once', () => {
    let nav = EMPTY_NAV;
    for (const p of [...PLACES.slice(0, 9), PLACES[4]]) nav = visited(nav, p.key);
    assert.equal(nav.recent.length, RECENT_KEPT);
    assert.equal(nav.recent[0], PLACES[4].key);
    assert.equal(new Set(nav.recent).size, RECENT_KEPT);
    assert.equal(visited(nav, nav.recent[0]), nav);
  });

  it('reads stored arrangements and leaves out what does not exist', () => {
    assert.deepEqual(readNavState(null), EMPTY_NAV);
    assert.deepEqual(readNavState({ folded: ['signal', 'gone', 5], more: 'all', favourites: ['read', 'read', 'nowhere'], recent: ['write'] }), { folded: ['signal'], more: [], favourites: ['read'], recent: ['write'] });
  });
});
