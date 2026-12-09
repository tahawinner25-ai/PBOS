import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headlessCreator, runAsCreator } from '../src/lib/headless-context';

test('the background creator is visible inside runAsCreator and gone outside', async () => {
  const ctx = { supabase: {}, user: { id: 'u1' }, profile: { id: 'p1' } } as never;
  assert.equal(headlessCreator(), null);
  const seen = await runAsCreator(ctx, async () => { await Promise.resolve(); return headlessCreator(); });
  assert.equal(seen, ctx);
  assert.equal(headlessCreator(), null);
});
