import assert from 'node:assert/strict';
import test from 'node:test';
import { TOKEN_DAYS, TOKEN_PREFIX, cleanTokenName, looksLikeAgentToken, tokenExpiry } from '../src/lib/agent-token';
import { randomSecret, sha256hex } from '../src/lib/mcp/oauth';

test('a generated token matches the format; OAuth tokens and junk do not', () => {
  const t = randomSecret(TOKEN_PREFIX);
  assert.equal(looksLikeAgentToken(t), true);
  assert.equal(sha256hex(t).length, 64);
  assert.equal(looksLikeAgentToken(randomSecret('pbos_at_')), false);
  assert.equal(looksLikeAgentToken('pbos_pat_short'), false);
  assert.equal(looksLikeAgentToken(`${t} extra`), false);
});

test('token names are cleaned and bounded', () => {
  assert.deepEqual(cleanTokenName('  Claude   Code <b>laptop</b> '), { ok: true, name: 'Claude Code b laptop /b' });
  assert.equal(cleanTokenName('').ok, false);
  assert.equal(cleanTokenName('x'.repeat(61)).ok, false);
  assert.equal(cleanTokenName(42).ok, false);
});

test('tokens expire after the set number of days', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  assert.equal(tokenExpiry(now).toISOString(), new Date(now.getTime() + TOKEN_DAYS * 86_400_000).toISOString());
});
