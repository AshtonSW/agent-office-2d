import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, countStates } from '../web/js/ui/store.js';
import { strings, LANGS, detectLang } from '../web/js/ui/i18n.js';
import { phaseFor, skyFor } from '../web/js/render/timeofday.js';
import { shade, mix, hexToRgb } from '../web/js/render/color.js';

const now = 1e12;
const s = (o) => ({ id: 'x', provider: 'claude', state: 'working', name: 'Fix login bug', project: 'moon-bakery', cwd: '~/code/moon-bakery', lastChangeAt: now, ...o });

test('matches: provider, state (incl. sleeping) and multi-word search', () => {
  assert.ok(matches(s(), { provider: 'all', state: 'all', query: '' }, now));
  assert.ok(!matches(s(), { provider: 'codex' }, now));
  assert.ok(matches(s({ state: 'waiting' }), { state: 'waiting' }, now));
  const sleepy = s({ state: 'idle', lastChangeAt: now - 31 * 60_000 });
  assert.ok(matches(sleepy, { state: 'sleeping' }, now));
  assert.ok(matches(sleepy, { state: 'idle' }, now)); // "on break" includes nappers
  assert.ok(!matches(s({ state: 'idle' }), { state: 'sleeping' }, now));
  assert.ok(matches(s(), { query: 'login moon' }, now));
  assert.ok(!matches(s(), { query: 'login otter' }, now));
});

test('countStates ignores departed sessions', () => {
  const c = countStates([s(), s({ state: 'waiting' }), s({ state: 'idle' }), s({ gone: true })]);
  assert.deepEqual(c, { present: 3, working: 1, waiting: 1, idle: 1 });
});

test('i18n tables have the same keys in every language', () => {
  const keys = (l) => Object.keys(strings(l)).sort();
  for (const l of LANGS) assert.deepEqual(keys(l), keys('en'), l);
  assert.equal(strings('xx'), strings('en'));
  assert.equal(detectLang({ language: 'ko-KR' }), 'ko');
  assert.equal(detectLang({ language: 'fr' }), 'en');
  assert.equal(strings('ko').ago(30), '방금');
  assert.equal(strings('en').ago(600), '10 min ago');
});

test('time of day phases', () => {
  const at = (h, m = 0) => new Date(2026, 0, 1, h, m);
  assert.equal(phaseFor(at(12)), 'day');
  assert.equal(phaseFor(at(18)), 'sunset');
  assert.equal(phaseFor(at(23)), 'night');
  assert.equal(phaseFor(at(3)), 'night');
  assert.equal(phaseFor(at(6)), 'dawn');
  assert.equal(skyFor('night').phase, 'night');
  assert.equal(skyFor('bogus').top, skyFor('day').top);
});

test('color helpers', () => {
  assert.deepEqual(hexToRgb('#fff'), { r: 255, g: 255, b: 255 });
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(shade('#808080', 1), '#ffffff');
  assert.match(shade('#808080', -0.2), /^#[0-9a-f]{6}$/);
});
