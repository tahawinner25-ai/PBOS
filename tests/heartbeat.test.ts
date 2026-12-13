import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeBeat } from '../src/lib/heartbeat';

const now = Date.parse('2026-12-13T12:00:00Z');
test('a recent check reads as running, an old one as late, none as never', () => {
  assert.equal(describeBeat('2026-12-13T11:55:00Z', now).state, 'ok');
  assert.match(describeBeat('2026-12-13T11:55:00Z', now).text, /5 minutes ago/);
  assert.equal(describeBeat('2026-12-13T11:59:50Z', now).state, 'ok');
  assert.equal(describeBeat('2026-12-13T11:20:00Z', now).state, 'late');
  assert.match(describeBeat('2026-12-13T09:00:00Z', now).text, /3 hours ago/);
  assert.equal(describeBeat(null, now).state, 'never');
  assert.equal(describeBeat('not a date', now).state, 'never');
});
