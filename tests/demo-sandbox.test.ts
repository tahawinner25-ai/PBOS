import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sandboxApply, sandboxView, type SandboxAction } from '../src/lib/demo-sandbox';
import { demoAgentData } from '../src/lib/demo-workspace';

const NOW = new Date('2026-10-23T12:00:00Z');
const keys = (d: ReturnType<typeof demoAgentData>) => sandboxView(d, new Set(), NOW).flags.map((f) => f.key);

test('the sample workspace has no deals or invoices, and no finding about them', () => {
  const data = demoAgentData(NOW);
  assert.equal(data.deals.length + data.revenue.length, 0);
  assert.ok(keys(data).length > 0);
  assert.ok(!keys(data).includes('invoices_overdue') && !keys(data).includes('deals_stale'));
});

test('the draft is an outline around the sample creator’s own hook, on a card that is shown', () => {
  const data = demoAgentData(NOW);
  const view = sandboxView(data, new Set(), NOW);
  assert.ok(view.draft);
  assert.ok(view.top.some((c) => c.key === view.draft!.key));
  assert.ok(data.ideas.some((i) => view.draft!.body.startsWith(i.hook!)));
  assert.doesNotMatch(view.draft.body, /guarantee|[$%]/i);
});

test('logging views updates the findings, without touching the original', () => {
  const data = demoAgentData(NOW);
  let next = data;
  for (const p of data.posts.filter((x) => x.views === null)) next = sandboxApply(next, { type: 'log_views', id: p.id, views: 100 }, NOW);
  assert.ok(!keys(next).includes('posts_unmeasured'));
  assert.ok(keys(data).includes('posts_unmeasured'));
});

test('bad input changes nothing and ignored items leave the list', () => {
  const data = demoAgentData(NOW);
  const bad: SandboxAction[] = [{ type: 'add_idea', hook: '   ' }, { type: 'log_views', id: 'sample-post-1', views: -1 }, { type: 'log_views', id: 'sample-post-1', views: 1.5 }];
  for (const a of bad) assert.equal(sandboxApply(data, a, NOW), data);
  assert.equal(sandboxApply(data, { type: 'add_idea', hook: 'My idea' }, NOW).ideas.length, data.ideas.length + 1);
  const first = sandboxView(data, new Set(), NOW).top[0];
  assert.ok(!sandboxView(data, new Set([first.key]), NOW).top.some((c) => c.key === first.key));
});
