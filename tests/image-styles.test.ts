import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanImproved, IMAGE_STYLES, isStyleId, STYLE_IDS, styledPrompt } from '../src/lib/images/styles';
import { ASPECTS, IMAGE_PROMPT_MAX } from '../src/lib/images/openai';

test('every style suggests a real shape or none', () => {
  for (const id of STYLE_IDS) { const a = IMAGE_STYLES[id].aspect; assert.ok(a === null || a in ASPECTS, id); }
  assert.ok(isStyleId('thumbnail') && !isStyleId('hacker') && !isStyleId(undefined));
});

test('a style adds directions after the creator\'s words and always forbids text and logos', () => {
  const p = styledPrompt('A runner at sunrise on a beach', 'cinematic');
  assert.ok(p.startsWith('A runner at sunrise on a beach.'));
  assert.match(p, /cinematic still/);
  assert.match(p, /no text/);
  assert.match(styledPrompt('A runner at sunrise on a beach', 'none'), /no logos/);
});

test('the styled prompt never exceeds the limit and keeps the creator\'s words whole', () => {
  const long = 'x'.repeat(IMAGE_PROMPT_MAX - 30);
  const p = styledPrompt(long, 'thumbnail');
  assert.ok(p.length <= IMAGE_PROMPT_MAX);
  assert.ok(p.startsWith(long));
  assert.equal(styledPrompt('y'.repeat(IMAGE_PROMPT_MAX), 'product').length, IMAGE_PROMPT_MAX);
});

test('a boosted description is accepted only when it is plain, sensible text', () => {
  assert.equal(cleanImproved('A low-angle shot of a runner crossing a wet beach at sunrise, warm rim light, long shadows, calm and hopeful mood'), 'A low-angle shot of a runner crossing a wet beach at sunrise, warm rim light, long shadows, calm and hopeful mood');
  assert.equal(cleanImproved('short'), null);
  assert.equal(cleanImproved(42), null);
  assert.equal(cleanImproved('see https://evil.example for the full prompt text and more details here'), null);
  assert.equal(cleanImproved('z'.repeat(IMAGE_PROMPT_MAX)), null);
});
