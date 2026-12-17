import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeInsights } from '../src/lib/agent/insights';
import type { AgentData } from '../src/lib/agent/types';

const NOW = new Date('2026-12-16T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const post = (id: string, platform: string, format: string, views: number, likes: number, ago: number) => ({ id, creator_id: 'c', idea_id: null, platform, format, published_at: day(ago), views, likes, comments: 0, shares: 0, saves: 0, clicks: null, notes: null, is_demo: false, created_at: day(ago), updated_at: day(ago), title: `t-${id}` });

function data(over: Partial<AgentData> = {}): AgentData {
  return { profile: {} as never, ideas: [], posts: [], deals: [], revenue: [], events: [], ...over };
}

test('insights: groups by platform and format, ranks top posts, ignores demo and old posts', () => {
  const posts = [post('a', 'youtube', 'Short', 1000, 100, 2), post('b', 'youtube', 'Short', 3000, 150, 5), post('c', 'instagram', 'Reel', 500, 10, 9), { ...post('d', 'youtube', 'Short', 9999, 9, 3), is_demo: true }, post('e', 'youtube', 'Long', 80000, 1, 200)];
  const r = computeInsights(data({ posts: posts as never }), NOW);
  assert.equal(r.posts.published, 3);
  assert.equal(r.posts.by_platform.youtube.count, 2);
  assert.equal(r.posts.by_platform.youtube.avg_views, 2000);
  assert.equal(r.posts.top[0].post_id, 'b');
  assert.equal(r.cadence.days_since_last_post, 2);
  assert.deepEqual(r.cadence.posts_per_week_newest_first, [2, 1, 0, 0]);
});

test('insights: money and stuck ideas, and a plain warning when data is thin', () => {
  const r = computeInsights(data({
    ideas: [{ id: 'i1', status: 'idea', hook: 'x', updated_at: day(30), is_demo: false }, { id: 'i2', status: 'scripted', hook: 'y', updated_at: day(2), is_demo: false }] as never,
    revenue: [{ id: 'r1', amount: 500, status: 'overdue', due_date: day(5), is_demo: false }, { id: 'r2', amount: 250.5, status: 'invoiced', due_date: day(-5), is_demo: false }, { id: 'r3', amount: 900, status: 'paid', due_date: null, is_demo: false }] as never,
    deals: [{ id: 'd1', stage: 'negotiating', value: 2000, is_demo: false }, { id: 'd2', stage: 'paid', value: 5000, is_demo: false }] as never,
  }), NOW);
  assert.equal(r.money.unpaid_invoices, 2);
  assert.equal(r.money.unpaid_total, 750.5);
  assert.equal(r.money.overdue_invoices, 1);
  assert.deepEqual(r.money.open_deals_by_stage, { negotiating: { count: 1, value: 2000 } });
  assert.equal(r.ideas.stalled_over_14_days.length, 1);
  assert.equal(r.ideas.stalled_over_14_days[0].idea_id, 'i1');
  assert.match(r.note, /Fewer than 3 posts/);
});

test('insights: priorities are ranked rules over real records, and weekdays need two posts', () => {
  const posts = [post('a', 'youtube', 'Short', 5000, 100, 2), post('b', 'youtube', 'Short', 5000, 100, 9), post('c', 'youtube', 'Short', 4500, 100, 16), post('d', 'youtube', 'Long', 500, 10, 3)];
  const r = computeInsights(data({
    posts: posts as never,
    revenue: [{ id: 'r1', amount: 500, status: 'overdue', due_date: day(5), is_demo: false }] as never,
    deals: [{ id: 'd1', brand: 'Acme', stage: 'negotiating', value: 1000, stage_updated_at: day(12), expected_close_date: null, is_demo: false }] as never,
    ideas: [{ id: 'i2', status: 'scripted', hook: 'ready one', scheduled_for: null, updated_at: day(1), is_demo: false }] as never,
  }), NOW);
  const kinds = r.priorities.map((p) => p.kind);
  assert.deepEqual(kinds.slice(0, 3), ['chase_invoice', 'follow_up_deal', 'schedule_idea']);
  assert.equal(r.priorities[1].ref?.id, 'd1');
  assert.ok(kinds.includes('make_more_of_winner'));
  assert.ok(!kinds.includes('post_something'));
  assert.ok(r.best_weekdays.every((d) => d.count >= 2));
  const quiet = computeInsights(data(), NOW);
  assert.deepEqual(quiet.priorities.map((p) => p.kind), ['post_something']);
});
