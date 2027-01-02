import type { Metadata, Viewport } from 'next';
import { redirect } from 'next/navigation';
import { DeskView, type DeskData } from '@/components/desk/desk-view';
import { toFeedItem } from '@/lib/agent/activity';
import { requireCreator } from '@/lib/auth';
import { DEFAULT_CURRENCY } from '@/lib/constants';
import { attentionItems, type DeskConnection, type DeskSponsor } from '@/lib/desk';
import { formatDate, truncate } from '@/lib/format';
import { loadActions } from '@/lib/server/agent-log';
import './desk.css';

export const metadata: Metadata = { title: 'Desk', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#f7f4ef' };
export const dynamic = 'force-dynamic';

export default async function DeskPage() {
  const ctx = await requireCreator();
  if (!ctx) redirect('/onboarding');
  const { supabase, profile } = ctx;
  const [actions, ideas, posts, deals, conns, failed] = await Promise.all([
    loadActions(supabase, profile.id, 40),
    supabase.from('ideas').select('hook, status', { count: 'exact' }).eq('creator_id', profile.id).neq('status', 'posted').order('updated_at', { ascending: false }).limit(1),
    supabase.from('posts').select('platform, format, published_at', { count: 'exact' }).eq('creator_id', profile.id).order('published_at', { ascending: false, nullsFirst: false }).limit(1),
    supabase.from('deals').select('id, brand, stage, value, expected_close_date, stage_updated_at', { count: 'exact' }).eq('creator_id', profile.id).order('updated_at', { ascending: false }).limit(200),
    supabase.from('social_connections').select('platform, status, display_name').eq('creator_id', profile.id),
    supabase.from('publish_jobs').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id).eq('status', 'failed'),
  ]);
  for (const r of [ideas, posts, deals, conns, failed]) if (r.error) throw new Error(`desk: ${r.error.message}`);

  const sponsors: DeskSponsor[] = ((deals.data ?? []) as Array<{ id: string; brand: string | null; stage: string; value: number | null; expected_close_date: string | null; stage_updated_at: string }>)
    .map((d) => ({ id: d.id, brand: d.brand ?? 'A sponsor', stage: d.stage, value: d.value, due: d.expected_close_date, stageSince: d.stage_updated_at }));
  const connections: DeskConnection[] = ((conns.data ?? []) as Array<{ platform: string; status: string; display_name: string | null }>)
    .map((c) => ({ platform: c.platform, status: c.status, name: c.display_name }));
  const money = sponsors.filter((s) => s.value !== null && (s.stage === 'contracted' || s.stage === 'delivery'));
  const currency = profile.rate_card?.[0]?.currency || DEFAULT_CURRENCY;
  const idea = (ideas.data ?? [])[0] as { hook: string | null } | undefined;
  const post = (posts.data ?? [])[0] as { platform: string | null; format: string | null; published_at: string | null } | undefined;

  const data: DeskData = {
    greeting: profile.name ? `hello, ${profile.name.split(' ')[0]}` : 'hello',
    attention: attentionItems({ now: new Date(), sponsors, connections, failedPosts: failed.count ?? 0 }),
    drafts: actions.map(toFeedItem).filter((x) => x.canApprove).map((x) => ({ id: x.id, summary: x.summary, body: x.draft?.body ?? null })),
    streams: [
      { key: 'ideas', title: 'Ideas', count: ideas.count ?? 0, latest: idea?.hook ? truncate(idea.hook, 80) : null, href: '/ideas', empty: 'No ideas waiting. Your agent can suggest one.' },
      { key: 'content', title: 'Content', count: posts.count ?? 0, latest: post ? [post.platform, post.format, post.published_at ? formatDate(post.published_at) : null].filter(Boolean).join(' · ') : null, href: '/analytics', empty: 'No posts logged yet.' },
      { key: 'sponsors', title: 'Deals', count: deals.count ?? 0, latest: sponsors[0]?.brand ?? null, href: '/sponsors', empty: 'No deals need you today.' },
      { key: 'money', title: 'Money', count: money.length, latest: money.length ? `${money.reduce((n, s) => n + Number(s.value), 0)} ${currency} agreed, not yet done` : null, href: '/sponsors', empty: 'No agreed fees waiting.', private: true },
      { key: 'connections', title: 'Connections', count: connections.length, latest: connections.length ? `${connections.filter((c) => c.status === 'active').length} working` : null, href: '/connections', empty: 'Nothing linked yet.' },
    ],
    connections,
  };
  return <DeskView data={data} />;
}
