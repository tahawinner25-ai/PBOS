import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeFounderMetrics, founderIds } from '../src/lib/founder-metrics';

const DAY = 86_400_000;
const now = Date.parse('2026-12-09T12:00:00Z');
const at = (daysAgo: number) => new Date(now - daysAgo * DAY).toISOString();

test('rates are null, not zero, when there is nothing to divide by', () => {
  const m = computeFounderMetrics({ now, creators: [], activity: [], actions: [], paying: 0 });
  assert.equal(m.activationRate, null);
  assert.equal(m.week1Retention, null);
  assert.equal(m.approvalRate, null);
  assert.equal(m.paidConversion, null);
});

test('activation, weekly active and week-one retention', () => {
  const m = computeFounderMetrics({
    now,
    creators: [{ creator_id: 'a', created_at: at(30) }, { creator_id: 'b', created_at: at(30) }, { creator_id: 'c', created_at: at(2) }],
    activity: [
      { creator_id: 'a', created_at: at(30) }, { creator_id: 'a', created_at: at(21) }, // a is active in week two: retained
      { creator_id: 'b', created_at: at(29) },                                           // b only in week one: not retained
      { creator_id: 'c', created_at: at(1) },                                            // c is new and active now
      { creator_id: 'ghost', created_at: at(1) },                                        // unknown creator is ignored
    ],
    actions: [], paying: 1,
  });
  assert.equal(m.signups, 3);
  assert.equal(m.signups7d, 1);
  assert.equal(m.activated, 3);
  assert.equal(m.weeklyActive, 1);
  assert.equal(m.week1Cohort, 2);
  assert.equal(m.week1Retention, 0.5);
  assert.equal(m.paidConversion, 1 / 3);
});

test('approval and undo rates only count decided actions', () => {
  const a = (tier: string, status: string) => ({ creator_id: 'a', created_at: at(1), tier, status });
  const m = computeFounderMetrics({ now, creators: [{ creator_id: 'a', created_at: at(5) }], activity: [], paying: 0, actions: [a('change', 'approved'), a('change', 'approved'), a('change', 'dismissed'), a('change', 'pending'), a('create', 'done'), a('create', 'undone'), a('create', 'failed')] });
  assert.equal(m.approvalDecided, 3);
  assert.equal(m.approvalRate, 2 / 3);
  assert.equal(m.undoRate, 0.5);
});

test('founder ids parse from a comma list and default to nobody', () => {
  assert.deepEqual(founderIds(' user_1, user_2 ,'), ['user_1', 'user_2']);
  assert.deepEqual(founderIds(undefined), []);
});

import { studioHealth } from '../src/lib/founder-metrics';
test('studio health counts failures by cause in the last 7 days only', () => {
  const r = (outcome: string, daysAgo: number) => ({ outcome, created_at: new Date(now - daysAgo * DAY).toISOString() });
  const h = studioHealth([r('ok', 1), r('ok', 2), r('provider_error', 1), r('provider_error', 3), r('timeout', 0), r('ok', 20)], now);
  assert.equal(h.total, 5);
  assert.equal(h.failed, 3);
  assert.equal(h.successRate, 2 / 5);
  assert.deepEqual(h.byOutcome, { ok: 2, provider_error: 2, timeout: 1 });
  assert.equal(studioHealth([], now).successRate, null);
});

test('churn is cancelled over (paying + cancelled), and null when nobody has paid', async () => {
  const { computeFounderMetrics } = await import('../src/lib/founder-metrics');
  const base = { now: Date.now(), creators: [], activity: [], actions: [] };
  const a = computeFounderMetrics({ ...base, paying: 9, canceled30d: 1 });
  assert.equal(a.churn30d, 0.1);
  assert.equal(computeFounderMetrics({ ...base, paying: 0 }).churn30d, null);
});
