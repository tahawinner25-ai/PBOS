import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectAgentRequest } from '../src/lib/studio/agent-bridge';

test('pasted advice that mentions hashtags stays with the Studio; a short ask is still handed over', () => {
  const advice = 'Focus on a repeatable format and a strong idea. Hook in the first frame so it is clear with sound off. Posting time had little impact, while title hashtags only added a small edge. Stay original.';
  assert.equal(detectAgentRequest(advice), null);
  assert.equal(detectAgentRequest('write hashtags for this')?.id, 'caption');
});
