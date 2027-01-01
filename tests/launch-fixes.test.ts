import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenExpiresSoon } from '../src/lib/token-expiry';
import { toolByName } from '../src/lib/agent/tools/specs';

const jwt = (exp: number) => `x.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.y`;
const ctx = { now: new Date(), userNumbers: new Set<number>(), allowedNumbers: new Set<number>() };
const ID = '6c6c6c6c-6c6c-4c6c-8c6c-6c6c6c6c6c6c';

test('a session token is renewed only when it is about to expire or cannot be read', () => {
  const now = 1_800_000_000_000;
  assert.equal(tokenExpiresSoon(jwt(now / 1000 + 50), now), false);
  assert.equal(tokenExpiresSoon(jwt(now / 1000 + 5), now), true);
  assert.equal(tokenExpiresSoon('nonsense', now), true);
});

test('the control tools accept their own stored arguments again, as Approve re-checks them', () => {
  const samples: Record<string, unknown> = {
    update_profile: { niche: 'Cooking for students' },
    update_agent_settings: { tone: 'direct', name: 'Max' },
    add_task: { instruction: 'Draft three ideas from my best posts', repeat: 'weekly', hour: 9 },
    set_task: { task_id: ID, active: false },
    set_background_goal: { level: 'off' },
    cancel_post: { job_id: ID },
  };
  for (const [name, input] of Object.entries(samples)) {
    const spec = toolByName(name)!;
    assert.equal(spec.tier, 'change', name);
    const first = spec.parse(input, ctx);
    assert.ok(first.ok, name);
    const again = spec.parse(first.value, { ...ctx, stored: true });
    assert.deepEqual(again, first, name);
  }
});

test('the control tools refuse unknown fields and values', () => {
  assert.equal(toolByName('update_profile')!.parse({ user_id: 'someone-else' }, ctx).ok, false);
  assert.equal(toolByName('update_agent_settings')!.parse({ tone: 'rude' }, ctx).ok, false);
  assert.equal(toolByName('set_background_goal')!.parse({ level: 'publish' }, ctx).ok, false);
});
