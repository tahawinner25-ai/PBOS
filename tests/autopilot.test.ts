import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autopilotMessage, cleanGoal, GOAL_MAX, HEADLESS_TOOLS, isDue, isLevel, RUN_EVERY_HOURS } from '../src/lib/agent/autopilot';
import { toolByName } from '../src/lib/agent/tools/specs';

test('headless tools are real and none can change, send or publish', () => {
  for (const name of HEADLESS_TOOLS) {
    const spec = toolByName(name);
    assert.ok(spec, name);
    assert.ok(spec.tier === 'read' || spec.tier === 'create', `${name} is ${spec.tier}`);
  }
  for (const banned of ['send_email', 'publish_post', 'issue_stripe_invoice', 'render_edit', 'search_emails', 'move_deal']) assert.ok(!HEADLESS_TOOLS.includes(banned), banned);
});

test('the goal is cleaned and capped', () => {
  assert.equal(cleanGoal('  grow\n\n my   page \u0007 '), 'grow my page');
  assert.equal(cleanGoal('x'.repeat(GOAL_MAX + 50)).length, GOAL_MAX);
  assert.equal(cleanGoal(42), '');
});

test('only known levels are accepted', () => {
  assert.ok(isLevel('prepare') && isLevel('off'));
  assert.ok(!isLevel('autopilot'));
});

test('due when never run or after the interval', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  assert.ok(isDue(null, now));
  assert.ok(!isDue(new Date(now - 3_600_000).toISOString(), now));
  assert.ok(isDue(new Date(now - (RUN_EVERY_HOURS + 1) * 3_600_000).toISOString(), now));
});

test('the instruction states the no-posting rule and quotes the goal as data', () => {
  const m = autopilotMessage('get more followers');
  assert.ok(m.includes('"""get more followers"""'));
  assert.match(m, /cannot post, email or change/);
});
