import assert from 'node:assert/strict';
import test from 'node:test';
import { BUDGET_DETAIL, DEFAULT_DAILY_AI_CALLS, budgetKey, dailyAiCap } from '../src/lib/ai-budget';
import { explainAiError } from '../src/lib/agent/ai-errors';
import { interpretShared } from '../src/lib/shared-limit';

const local = { allowed: true, retryAfterSec: 0 };

test('the shared answer wins when well formed', () => {
  assert.deepEqual(interpretShared(local, [{ allowed: false, retry_after: 42, hits: 9 }], null), { allowed: false, retryAfterSec: 42 });
  assert.deepEqual(interpretShared(local, [{ allowed: true, retry_after: 0 }], null), { allowed: true, retryAfterSec: 0 });
});

test('any database trouble falls back to the in-memory answer instead of blocking everyone', () => {
  assert.deepEqual(interpretShared(local, null, { message: 'boom' }), local);
  assert.deepEqual(interpretShared(local, [], null), local);
  assert.deepEqual(interpretShared(local, [{ allowed: 'yes' }], null), local);
  assert.deepEqual(interpretShared(local, undefined, undefined), local);
});

test('daily AI cap: default, override, off, and junk', () => {
  assert.equal(dailyAiCap({}), DEFAULT_DAILY_AI_CALLS);
  assert.equal(dailyAiCap({ AI_DAILY_CALL_CAP: '1500' }), 1500);
  assert.equal(dailyAiCap({ AI_DAILY_CALL_CAP: '0' }), 0);
  assert.equal(dailyAiCap({ AI_DAILY_CALL_CAP: '-5' }), DEFAULT_DAILY_AI_CALLS);
  assert.equal(dailyAiCap({ AI_DAILY_CALL_CAP: 'lots' }), DEFAULT_DAILY_AI_CALLS);
  assert.equal(dailyAiCap({ AI_DAILY_CALL_CAP: '1.5' }), DEFAULT_DAILY_AI_CALLS);
});

test('the budget counter is per UTC day and the failure explains itself', () => {
  assert.equal(budgetKey(new Date('2026-12-19T23:59:59Z')), 'ai-day:2026-12-19');
  assert.equal(budgetKey(new Date('2026-12-20T00:00:01Z')), 'ai-day:2026-12-20');
  assert.match(explainAiError(BUDGET_DETAIL) ?? '', /daily AI limit.*AI_DAILY_CALL_CAP/);
});
