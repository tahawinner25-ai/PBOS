import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sandboxApply, sandboxView, type SandboxAction } from '../src/lib/demo-sandbox';
import { demoAgentData } from '../src/lib/demo-workspace';

const NOW = new Date('2026-10-23T12:00:00Z');
const keys = (d: ReturnType<typeof demoAgentData>) => sandboxView(d, new Set(), NOW).flags.map((f) => f.key);

test('paying the late invoice clears its finding and its draft, without touching the original', () => {
  const data = demoAgentData(NOW);
  assert.equal(sandboxView(data, new Set(), NOW).draft?.key, 'invoices_overdue');
  const late = data.revenue.find((r) => r.status === 'invoiced' && r.due_date! < '2026-10-23')!;
  const next = sandboxApply(data, { type: 'mark_paid', id: late.id }, NOW);
  assert.ok(!keys(next).includes('invoices_overdue'));
  assert.notEqual(sandboxView(next, new Set(), NOW).draft?.key, 'invoices_overdue');
  assert.ok(keys(data).includes('invoices_overdue'));
});

test('logging views and moving stalled deals update the findings', () => {
  let data = demoAgentData(NOW);
  for (const p of data.posts.filter((x) => x.views === null)) data = sandboxApply(data, { type: 'log_views', id: p.id, views: 100 }, NOW);
  assert.ok(!keys(data).includes('posts_unmeasured'));
  for (const d of data.deals.filter((x) => x.stage === 'negotiating')) data = sandboxApply(data, { type: 'move_deal', id: d.id, stage: 'contracted' }, NOW);
  assert.ok(!keys(data).includes('deals_stale'));
});

test('bad input changes nothing and ignored items leave the list', () => {
  const data = demoAgentData(NOW);
  const bad: SandboxAction[] = [{ type: 'add_idea', hook: '   ' }, { type: 'log_views', id: 'sample-post-1', views: -1 }, { type: 'log_views', id: 'sample-post-1', views: 1.5 }];
  for (const a of bad) assert.equal(sandboxApply(data, a, NOW), data);
  assert.equal(sandboxApply(data, { type: 'add_idea', hook: 'My idea' }, NOW).ideas.length, data.ideas.length + 1);
  const first = sandboxView(data, new Set(), NOW).top[0];
  assert.ok(!sandboxView(data, new Set([first.key]), NOW).top.some((c) => c.key === first.key));
});
