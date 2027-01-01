import type { Metadata } from 'next';
import { AiVideoGenerator } from '@/components/ai-video-generator';
import { StoryboardVideo } from '@/components/storyboard-video';
import { PageHeader } from '@/components/page-header';
import { requireCreator } from '@/lib/auth';
import { loadClipPlan, loadVideoPlan } from '@/lib/server/agent-plans';
import { aiReady } from '@/lib/server/ai';
import { generateConfigured, generateReady } from '@/lib/server/studio-generate';
import { sceneImageDailyLimit } from '@/lib/storyboard/limits';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata: Metadata = { title: 'Video' };
export const dynamic = 'force-dynamic';
// Making a scene picture can take close to a minute.
export const maxDuration = 120;


export default async function VideoPage({ searchParams }: { searchParams: Promise<{ topic?: string | string[]; plan?: string | string[] }> }) {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { supabase, profile } = ctx;
  const params = await searchParams;
  const topicParam = params.topic;
  const planParam = Array.isArray(params.plan) ? params.plan[0] : params.plan;
  const [plan, clip] = await Promise.all([loadVideoPlan(supabase, profile.id, planParam), loadClipPlan(supabase, profile.id, planParam)]);
  const pics = await supabase.from('media_assets').select('id, label, created_at').eq('creator_id', profile.id).eq('kind', 'image').order('created_at', { ascending: false }).limit(30);
  const images = ((pics.data ?? []) as Array<{ id: string; label: string | null; created_at: string }>).map((m) => ({ id: m.id, label: `${(m.label ?? 'Picture').slice(0, 60)} (${m.created_at.slice(0, 10)})` }));
  const initialTopic = (Array.isArray(topicParam) ? topicParam[0] : topicParam)?.slice(0, 600) ?? '';
  const day = new Date().toISOString().slice(0, 10);
  const usage = await supabase.from('api_usage').select('units').eq('creator_id', profile.id).eq('provider', 'image').eq('bucket', 'storyboard').eq('day', day).maybeSingle();
  if (usage.error) throw new Error(`video usage: ${usage.error.message}`);

  return (
    <>
      <PageHeader
        title="Video"
        description="Type an idea and get a short video, free. It is made in your browser and nothing is posted."
      />
      <StoryboardVideo owner={profile.id} aiReady={aiReady()} picturesReady={Boolean(createAdminClient())} dailyLimit={sceneImageDailyLimit()} usedToday={(usage.data as { units: number } | null)?.units ?? 0} initialTopic={initialTopic} initialPlan={plan} planRequested={Boolean(planParam)} />
      {/* Paid AI clips are optional and folded away: the free maker above does not depend on them. */}
      {generateReady() && Boolean(createAdminClient()) ? (
        <details className="mt-8 rounded-lg border border-border bg-card" open={Boolean(clip)}>
          <summary className="cursor-pointer px-5 py-4 text-sm font-medium">AI video clip (uses paid credits)</summary>
          <div className="border-t border-border p-1">
            <AiVideoGenerator ready={generateReady() && Boolean(createAdminClient())} missing={[!generateConfigured() ? 'MUAPI_API_KEY (the video provider key)' : '', !createAdminClient() ? 'SUPABASE_SERVICE_ROLE_KEY (file storage)' : ''].filter(Boolean)} suggestion={clip} images={images} />
          </div>
        </details>
      ) : null}
    </>
  );
}
