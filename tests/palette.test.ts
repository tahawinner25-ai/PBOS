import assert from 'node:assert/strict';
import test from 'node:test';
import { PALETTE_ITEMS, filterPalette } from '../src/lib/palette';

test('empty query shows the first items; matches rank label-start before keywords', () => {
  assert.equal(filterPalette(PALETTE_ITEMS, '').length, 8);
  const r = filterPalette(PALETTE_ITEMS, 'stu');
  assert.equal(r[0].label, 'Studio');
  const k = filterPalette(PALETTE_ITEMS, 'mcp');
  assert.ok(k.some((i) => i.href === '/settings#connected-apps'));
});

test('every word must match, and nothing matches nonsense', () => {
  assert.deepEqual(filterPalette(PALETTE_ITEMS, 'zzzz'), []);
  assert.ok(filterPalette(PALETTE_ITEMS, 'connect instagram').some((i) => i.label.startsWith('Connect YouTube')));
  assert.equal(filterPalette(PALETTE_ITEMS, 'deals stu').length, 0);
});

test('every destination is an app path', () => {
  for (const i of PALETTE_ITEMS) assert.match(i.href, /^\/[a-z]/);
});
