import assert from 'node:assert/strict';
import test from 'node:test';
import { isClockSkewBody, makeSkewRetryFetch } from '../src/lib/supabase/retry-fetch';

const skew = () => new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }), { status: 401 });
const noSleep = async () => {};

test('recognises only the clock-skew rejection', () => {
  assert.equal(isClockSkewBody('{"code":"PGRST303","message":"JWT issued at future"}'), true);
  assert.equal(isClockSkewBody('{"code":"PGRST301","message":"JWT expired"}'), false);
  assert.equal(isClockSkewBody('{"code":"PGRST303","message":"JWT expired"}'), false);
});

test('retries once after a clock-skew rejection and returns the second answer', async () => {
  let calls = 0;
  const base = (async () => (++calls === 1 ? skew() : new Response('[]', { status: 200 }))) as unknown as typeof fetch;
  const res = await makeSkewRetryFetch(base, 0, noSleep)('https://x.test/rest/v1/t');
  assert.equal(calls, 2);
  assert.equal(res.status, 200);
});

test('does not retry other 401s or successes, and never loops', async () => {
  let calls = 0;
  const other = (async () => (calls++, new Response('{"code":"PGRST301"}', { status: 401 }))) as unknown as typeof fetch;
  assert.equal((await makeSkewRetryFetch(other, 0, noSleep)('https://x.test')).status, 401);
  assert.equal(calls, 1);
  calls = 0;
  const always = (async () => (calls++, skew())) as unknown as typeof fetch;
  assert.equal((await makeSkewRetryFetch(always, 0, noSleep)('https://x.test')).status, 401);
  assert.equal(calls, 2);
});
