import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanFeedback, cleanPage, FEEDBACK_MAX, isFeedbackKind } from '../src/lib/feedback';

test('feedback text is cleaned and capped', () => {
  assert.equal(cleanFeedback('  hello\u0007 there  '), 'hello there');
  assert.equal(cleanFeedback('x'.repeat(FEEDBACK_MAX + 10)).length, FEEDBACK_MAX);
  assert.equal(cleanFeedback(5), '');
});
test('only known kinds are accepted', () => {
  assert.ok(isFeedbackKind('bug') && isFeedbackKind('praise'));
  assert.ok(!isFeedbackKind('spam') && !isFeedbackKind(undefined));
});
test('only an in-app path without a query is kept', () => {
  assert.equal(cleanPage('/studio?token=abc#x'), '/studio');
  assert.equal(cleanPage('https://evil.test/x'), null);
  assert.equal(cleanPage('//evil.test'), null);
  assert.equal(cleanPage(undefined), null);
});
