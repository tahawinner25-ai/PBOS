/**
 * What the creator's own numbers say, computed from their records (no AI, no guessing). Pure: the server hands it the
 * data it already loaded. Everything returned is a plain figure or an id from their workspace, so the agent can quote
 * it and its "no invented numbers" check will accept it.
 */
import type { AgentData } from './types';

const DAY = 86_400_000;
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

const engagement = (p: AgentData['posts'][number]): number | null => {
  const views = p.views ?? 0;
  if (views <= 0) return null;
  return ((p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0) + (p.saves ?? 0)) / views;
};

type Group = { count: number; avg_views: number; avg_engagement_pct: number | null };
function groupBy(posts: AgentData['posts'], key: (p: AgentData['posts'][number]) => string): Record<string, Group> {
  const acc = new Map<string, { n: number; views: number; eng: number[] }>();
  for (const p of posts) {
    const k = key(p);
    const g = acc.get(k) ?? { n: 0, views: 0, eng: [] };
    g.n += 1;
    g.views += p.views ?? 0;
    const e = engagement(p);
    if (e !== null) g.eng.push(e);
    acc.set(k, g);
  }
  const out: Record<string, Group> = {};
  for (const [k, g] of acc) out[k] = { count: g.n, avg_views: Math.round(g.views / g.n), avg_engagement_pct: g.eng.length ? round((g.eng.reduce((a, b) => a + b, 0) / g.eng.length) * 100) : null };
  return out;
}

export function computeInsights(data: AgentData, now: Date) {
  const t = now.getTime();
  const posts = data.posts.filter((p) => !p.is_demo && p.published_at && t - Date.parse(p.published_at) <= 90 * DAY);
  const measured = posts.filter((p) => (p.views ?? 0) > 0);

  const top = [...measured]
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 3)
    .map((p) => ({ post_id: p.id, title: p.title ?? null, platform: p.platform, format: p.format, views: p.views ?? 0, engagement_pct: round((engagement(p) ?? 0) * 100) }));

  const weekly = [0, 1, 2, 3].map((w) => posts.filter((p) => { const age = t - Date.parse(p.published_at as string); return age >= w * 7 * DAY && age < (w + 1) * 7 * DAY; }).length);
  const last = posts.length ? Math.min(...posts.map((p) => t - Date.parse(p.published_at as string))) : null;

  const ideaStatus: Record<string, number> = {};
  for (const i of data.ideas.filter((x) => !x.is_demo)) ideaStatus[i.status] = (ideaStatus[i.status] ?? 0) + 1;
  const stalled = data.ideas.filter((i) => !i.is_demo && ['idea', 'scripted'].includes(i.status as string) && t - Date.parse(i.updated_at) > 14 * DAY).slice(0, 5).map((i) => ({ idea_id: i.id, hook: (i.hook ?? '').slice(0, 80), days_untouched: Math.floor((t - Date.parse(i.updated_at)) / DAY) }));

  const invoices = data.revenue.filter((r) => !r.is_demo);
  const open = invoices.filter((r) => r.status !== 'paid');
  const overdue = open.filter((r) => r.status === 'overdue' || (r.due_date && Date.parse(r.due_date) < t));
  const deals = data.deals.filter((d) => !d.is_demo && d.stage !== 'paid');
  const stage: Record<string, { count: number; value: number }> = {};
  for (const d of deals) { const s = (stage[d.stage] ??= { count: 0, value: 0 }); s.count += 1; s.value += d.value ?? 0; }

  return {
    window: 'last 90 days of published posts',
    posts: { published: posts.length, with_view_numbers: measured.length, by_platform: groupBy(measured, (p) => p.platform ?? 'unknown'), by_format: groupBy(measured, (p) => p.format ?? 'unknown'), top },
    cadence: { posts_per_week_newest_first: weekly, days_since_last_post: last === null ? null : Math.floor(last / DAY) },
    ideas: { by_status: ideaStatus, stalled_over_14_days: stalled },
    money: {
      unpaid_invoices: open.length,
      unpaid_total: round(open.reduce((n, r) => n + r.amount, 0), 2),
      overdue_invoices: overdue.length,
      overdue_total: round(overdue.reduce((n, r) => n + r.amount, 0), 2),
      open_deals_by_stage: stage,
    },
    note: measured.length < 3 ? 'Fewer than 3 posts have view numbers, so platform and format comparisons are weak. Say so instead of drawing conclusions.' : 'Averages are per post. Small samples (under 5 posts) are a hint, not proof.',
  };
}
