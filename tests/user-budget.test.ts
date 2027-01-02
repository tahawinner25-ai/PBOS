import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_USER_DAILY_AI_CALLS, USER_BUDGET_DETAIL, dailyUserAiCap, userBudgetKey } from '../src/lib/ai-budget';
import { explainAiError } from '../src/lib/agent/ai-errors';

test('each person has their own daily AI budget, which the owner can change or turn off', () => {
  assert.equal(dailyUserAiCap({}), DEFAULT_USER_DAILY_AI_CALLS);
  assert.equal(dailyUserAiCap({ AI_DAILY_CALLS_PER_USER: '25' }), 25);
  assert.equal(dailyUserAiCap({ AI_DAILY_CALLS_PER_USER: '0' }), 0);
  assert.equal(dailyUserAiCap({ AI_DAILY_CALLS_PER_USER: 'lots' }), DEFAULT_USER_DAILY_AI_CALLS);
  const day = new Date('2027-01-01T23:00:00Z');
  assert.notEqual(userBudgetKey('a', day), userBudgetKey('b', day));
  assert.notEqual(userBudgetKey('a', day), userBudgetKey('a', new Date('2027-01-02T00:00:00Z')));
  assert.match(explainAiError(USER_BUDGET_DETAIL)!, /your|You/);
});
