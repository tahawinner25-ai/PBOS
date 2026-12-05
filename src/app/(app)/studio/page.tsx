import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { StudioApp } from '@/components/studio-app';
import { requireCreator } from '@/lib/auth';
import { loadEditPlan } from '@/lib/server/agent-plans';
import type { LibraryVideo, StudioPlan } from '@/lib/studio/types';

export const metadata: Metadata = { title: 'Studio' };
export const dynamic = 'force-dynamic';

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { supabase, profile } = ctx;
  const planParam = (await searchParams).plan;
  const planId = Array.isArray(planParam) ? planParam[0] : planParam;

  // Only the fields the editor needs. Storage paths never leave the server; the editor asks for a short-lived link per video.
  const res = await supabase
    .from('media_assets')
    .select('id, label, bytes, duration_s, width, height')
    .eq('creator_id', profile.id)
    .eq('kind', 'video')
    .order('created_at', { ascending: false })
    .limit(40);
  if (res.error) throw new Error(`studio: ${res.error.message}`);
  const library: LibraryVideo[] = ((res.data ?? []) as Array<{ id: string; label: string | null; bytes: number | null; duration_s: number | null; width: number | null; height: number | null }>)
    .map((r) => ({ id: r.id, label: r.label, bytes: r.bytes, duration: r.duration_s, width: r.width, height: r.height }));

  // A plan from the agent: its videos are looked up again here, for this creator only, and anything missing is left out.
  let plan: StudioPlan | null = null;
  const planned = await loadEditPlan(supabase, profile.id, planId);
  if (planned) {
    const ids = Array.from(new Set(planned.clips.map((c) => c.media_id)));
    const found = await supabase.from('media_assets').select('id, label, bytes, duration_s, width, height').eq('creator_id', profile.id).eq('kind', 'video').in('id', ids);
    if (found.error) throw new Error(`studio plan: ${found.error.message}`);
    const byId = new Map(((found.data ?? []) as Array<{ id: string; label: string | null; bytes: number | null; duration_s: number | null; width: number | null; height: number | null }>).map((r) => [r.id, { id: r.id, label: r.label, bytes: r.bytes, duration: r.duration_s, width: r.width, height: r.height } as LibraryVideo]));
    const clips = planned.clips.flatMap((c) => { const video = byId.get(c.media_id); return video ? [{ video, start: c.start, end: c.end, volume: c.volume }] : []; });
    if (clips.length > 0) plan = { aspect: planned.aspect, fit: planned.fit, clips, texts: planned.texts, skipped: planned.clips.length - clips.length };
  }

  return (
    <>
      {/* The editor's own styles (Tailwind 4, compiled separately from PBOS's Tailwind 3). */}
      <link rel="stylesheet" href="/studio/opencut.css" precedence="default" />
      <PageHeader
        title="Studio"
        description="Import your videos and tell the assistant what you want, or edit by hand on the timeline. Your footage stays in this browser while you edit."
      />
      <div className="h-[calc(100dvh-13rem)] min-h-[600px]">
        <StudioApp library={library} plan={plan} planRequested={Boolean(planId)} />
      </div>
    </>
  );
}
