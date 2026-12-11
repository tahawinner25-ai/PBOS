import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LlmCall, LlmResult } from '../src/lib/agent/llm';
import { providerUnusable, withFallback } from '../src/lib/studio/llm-fallback';
import { wouldRebuildByAccident } from '../src/opencut/agent/brain';

const ok: LlmResult = { ok: true, json: { fine: true }, text: '{}' };
const caller = (r: LlmResult, calls: { n: number }): LlmCall => async () => { calls.n++; return r; };
const args = { staticSystem: 's', user: 'u' };

test('a rejected or missing DeepSeek key falls back to the main AI, a bad answer does not', async () => {
  for (const bad of [{ ok: false, reason: 'http_error', detail: '401 x' }, { ok: false, reason: 'http_error', detail: '402' }, { ok: false, reason: 'not_configured' }, { ok: false, reason: 'network' }] as LlmResult[]) {
    const a = { n: 0 }, b = { n: 0 };
    assert.deepEqual(await withFallback(caller(bad, a), caller(ok, b))(args), ok);
    assert.equal(a.n, 1); assert.equal(b.n, 1);
  }
  for (const keep of [{ ok: false, reason: 'bad_json' }, { ok: false, reason: 'empty' }, { ok: false, reason: 'http_error', detail: '429 slow down' }, { ok: false, reason: 'http_error', detail: '500' }, { ok: false, reason: 'timeout' }] as LlmResult[]) {
    const a = { n: 0 }, b = { n: 0 };
    assert.deepEqual(await withFallback(caller(keep, a), caller(ok, b))(args), keep);
    assert.equal(b.n, 0, 'the fallback is not tried');
  }
  assert.equal(providerUnusable(ok), false);
});

test('a good primary answer is returned without calling the fallback', async () => {
  const a = { n: 0 }, b = { n: 0 };
  assert.deepEqual(await withFallback(caller(ok, a), caller(ok, b))(args), ok);
  assert.equal(b.n, 0);
});

test('without AI, a vague request never rebuilds an existing timeline', () => {
  assert.equal(wouldRebuildByAccident('swap the first two clips and add a title at 2s', true, true), true);
  assert.equal(wouldRebuildByAccident('trim the first part', true, false), true);
  assert.equal(wouldRebuildByAccident('edit it for me', true, false), false);
  assert.equal(wouldRebuildByAccident('make me a reel from this', true, false), false);
  assert.equal(wouldRebuildByAccident('shorter', true, true), false, 'a known revision on an existing edit is handled');
  assert.equal(wouldRebuildByAccident('make it punchy', false, false), false, 'empty timeline: building a first cut is the point');
  assert.equal(wouldRebuildByAccident('undo', true, true), false);
});

test('after the primary provider is rejected it is skipped for a while, then tried again', async () => {
  const { withFallback, SKIP_PRIMARY_MS } = await import('../src/lib/studio/llm-fallback');
  let primaryCalls = 0;
  let fallbackCalls = 0;
  const primary = async () => { primaryCalls += 1; return { ok: false as const, reason: 'http_error' as const, detail: '401 bad key' }; };
  const fallback = async () => { fallbackCalls += 1; return { ok: true as const, text: '{}' } as never; };
  let t = 1000;
  const call = withFallback(primary as never, fallback as never, { skipPrimaryUntil: 0 }, () => t);
  await call({} as never);
  await call({} as never);
  assert.equal(primaryCalls, 1);
  assert.equal(fallbackCalls, 2);
  t += SKIP_PRIMARY_MS + 1;
  await call({} as never);
  assert.equal(primaryCalls, 2);
});
