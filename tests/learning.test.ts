import assert from 'node:assert/strict';
import test from 'node:test';
import { computeInsights } from '../src/lib/agent/insights';
import { learningLines } from '../src/lib/agent/learning';

const now = new Date('2026-12-18T12:00:00Z');
const day = 86_400_000;
const post = (i: number, ageDays: number, views: number, format: string) => ({
  id: `p${i}`, platform: 'YouTube', format, title: `Post ${i}`, published_at: new Date(now.getTime() - ageDays * day).toISOString(),
  views, likes: 10, comments: 1, shares: 0, saves: 0, is_demo: false,
});
const data = (posts: unknown[]) => ({ posts, ideas: [], deals: [], revenue: [], events: [], profile: {} }) as never;

test('no posts, no learning lines', () => {
  assert.deepEqual(learningLines(computeInsights(data([]), now)), []);
});

test('too few numbers: says so instead of comparing', () => {
  const lines = learningLines(computeInsights(data([post(1, 2, 100, 'Short video'), post(2, 5, 50, 'Short video')]), now));
  assert.match(lines.join(' '), /too few posts/);
  assert.equal(lines.some((l) => l.includes('averages')), false);
});

test('with enough posts, quotes real figures from them', () => {
  const posts = [post(1, 1, 1000, 'Short video'), post(2, 3, 900, 'Short video'), post(3, 6, 800, 'Short video'), post(4, 9, 100, 'Long video'), post(5, 12, 120, 'Long video')];
  const text = learningLines(computeInsights(data(posts), now)).join('\n');
  assert.match(text, /Read 5 of your posts/);
  assert.match(text, /1,000 views/);
  assert.match(text, /Short video averages 900 views \(3 posts\) against 110 for Long video \(2 posts\)/);
  assert.match(text, /Small sample/);
});
