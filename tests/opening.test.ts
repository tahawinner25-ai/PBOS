import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_GUIDE } from '../src/lib/agent/app-guide';
import { computeInsights } from '../src/lib/agent/insights';
import { buildOpening } from '../src/lib/agent/opening';
import { APP_NAV } from '../src/lib/nav';

const now = new Date('2026-12-18T12:00:00Z');
const day = 86_400_000;
const post = (i: number, age: number, views: number) => ({ id: `p${i}`, platform: 'YouTube', format: 'Short video', title: `P${i}`, published_at: new Date(now.getTime() - age * day).toISOString(), views, likes: 5, comments: 1, shares: 0, saves: 0, is_demo: false });
const insights = (posts: unknown[], extra: Record<string, unknown> = {}) => computeInsights({ posts, ideas: [], deals: [], revenue: [], events: [], profile: {}, ...extra } as never, now);
const none = { youtube: false, instagram: false, gmail: false };

test('a brand-new creator is told what is missing and how to start, not shown made-up findings', () => {
  const o = buildOpening({ name: 'Maya Lopez', insights: insights([]), connected: none, ideas: 0, hasNiche: false });
  assert.match(o.text, /^Hi Maya, I’m your PBOS agent/);
  assert.match(o.text, /Connect YouTube or Instagram/);
  assert.ok(o.suggestions.some((s) => /connect/i.test(s.label)));
  assert.ok(o.suggestions.length <= 4 && o.suggestions.every((s) => s.message.length >= 3 && s.message.length <= 400));
});

test('with data, it leads with the real priorities from the records and offers to do the first', () => {
  const o = buildOpening({ name: null, insights: insights([post(1, 20, 500), post(2, 30, 400), post(3, 40, 300)]), connected: { ...none, youtube: true }, ideas: 4, hasNiche: true });
  assert.match(o.text, /^Hi, I’m your PBOS agent/);
  assert.match(o.text, /Here is what I would do first:\n1\. /);
  assert.ok(o.suggestions.some((s) => s.label === 'Do the first one for me'));
  assert.ok(o.suggestions.some((s) => s.label === 'What is working?'));
  assert.equal(o.suggestions.some((s) => /5 ideas/.test(s.label)), false);
});

test('every page the agent is told about is a real page', () => {
  const real = new Set(APP_NAV.flatMap((g) => g.items.map((i) => i.href)));
  for (const e of APP_GUIDE) assert.ok(real.has(e.path), `${e.path} is not in the app navigation`);
});
