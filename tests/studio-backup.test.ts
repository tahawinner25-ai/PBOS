import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_BACKUP_BYTES, parseBackup } from '../src/lib/studio/backup';

const project = (over: Record<string, unknown> = {}) => JSON.stringify({ metadata: { id: 'p1', name: 'My reel', thumbnail: 'data:image/png;base64,AAAA' }, scenes: [], version: 3, ...over });

test('a project is accepted, its thumbnail dropped and its name cleaned', () => {
  const r = parseBackup(project({ metadata: { id: 'p1', name: '  Reel\u0000one  ', thumbnail: 'data:image/png;base64,AAAA' } }));
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.name, 'Reel one'); assert.equal(r.value.metadata.thumbnail, undefined); assert.ok(!JSON.stringify(r.value).includes('base64')); }
});

test('bad input is refused with a reason', () => {
  for (const bad of [undefined, '', 'not json', '[]', JSON.stringify({ scenes: [] }), JSON.stringify({ metadata: {}, scenes: [] }), JSON.stringify({ metadata: { id: 'x' }, scenes: 'no' })]) {
    assert.equal(parseBackup(bad).ok, false, String(bad));
  }
  assert.equal(parseBackup('x'.repeat(MAX_BACKUP_BYTES + 1)).ok, false);
});
