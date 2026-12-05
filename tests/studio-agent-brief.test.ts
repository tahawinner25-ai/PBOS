import assert from 'node:assert/strict';
import test from 'node:test';
import { BRIEF_MAX, buildAgentBrief, cleanAsk } from '../src/lib/studio/agent-brief';

test('the brief describes the edit without any file names or caption text', () => {
  const t = buildAgentBrief({ seconds: 29.6, clips: 3, aspect: '9:16', look: 'cinematic', captionCount: 12, usesAiClip: true });
  assert.match(t, /30 seconds, 3 clips, vertical 9:16, cinematic colour look, with on-screen captions/);
  assert.match(t, /AI generated/);
  assert.ok(t.length <= BRIEF_MAX);
  const plain = buildAgentBrief({ seconds: 1, clips: 1, aspect: null, look: null, captionCount: 0, usesAiClip: false });
  assert.match(plain, /1 second, 1 clip, no captions yet/);
  assert.ok(!/AI generated/.test(plain));
});

test('the ask parameter is plain, capped text', () => {
  assert.equal(cleanAsk(undefined), '');
  assert.equal(cleanAsk(['  hello\n\nworld  ', 'x']), 'hello world');
  assert.equal(cleanAsk('a'.repeat(900)).length, BRIEF_MAX);
});
