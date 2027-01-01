'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { dbFail, fail, withCreator } from '@/lib/action-helpers';
import { openClipId } from '@/lib/server/clip-id';
import { sniffMedia } from '@/lib/media-sniff';
import { checkGenerateRequest } from '@/lib/studio/generate';
import { downloadVideo, generateReady, pollGeneration } from '@/lib/server/studio-generate';
import { createAdminClient } from '@/lib/supabase/admin';
import type { ActionResult } from '@/lib/types';

const touch = () => ['/library', '/publish', '/video'].forEach((p) => revalidatePath(p));

/**
 * Saves a finished AI clip (started through /api/studio/generate) into the creator's private library, labelled as
 * AI-generated. Nothing is posted: the clip becomes available on the Publish page, which has its own approval step.
 */
export async function saveGeneratedVideo(input: { id: string; prompt: string; model: string; aspect: string; duration: number; imageAssetId?: string }): Promise<ActionResult<{ id: string }>> {
  return withCreator<{ id: string }>(async ({ supabase, profile, user }) => {
    if (!generateReady()) return fail('Clip generation is not set up on this server yet.');
    const clipId = openClipId(input.id, profile.id);
    if (!clipId) return fail('That clip id is not valid.');
    const checked = checkGenerateRequest({ model: input.model, prompt: input.prompt, aspect: input.aspect, duration: input.duration, imageAssetId: input.imageAssetId });
    if (!checked.ok) return fail(checked.error);
    const db = createAdminClient();
    if (!db) return fail('File storage is not set up on this deployment yet (SUPABASE_SERVICE_ROLE_KEY is missing).');

    const outcome = await pollGeneration(clipId);
    if (outcome.state === 'running') return fail('The clip is not finished yet. Try again in a moment.');
    if (outcome.state === 'failed') return fail(outcome.message);
    const bytes = await downloadVideo(outcome.url);
    if (!bytes) return fail('The finished clip could not be downloaded or is too large. Nothing was saved.');
    const sniffed = sniffMedia(bytes);
    if (!sniffed || sniffed.kind !== 'video') return fail('The provider returned a file that is not a video, so it was discarded.');

    const path = `${user.id}/${randomUUID()}.${sniffed.mime === 'video/quicktime' ? 'mov' : 'mp4'}`;
    const up = await db.storage.from('creator-media').upload(path, bytes, { contentType: sniffed.mime, upsert: false, cacheControl: '3600' });
    if (up.error) {
      console.error('[video-generate] storage upload failed');
      return fail('The clip was generated but could not be saved. Try again.');
    }
    const { request } = checked;
    const row = await supabase.from('media_assets').insert({
      creator_id: profile.id, kind: 'video', source: 'generated', storage_path: path, mime_type: sniffed.mime, bytes: bytes.length,
      duration_s: request.duration, label: request.prompt.slice(0, 80), prompt: request.prompt, provider: 'muapi', model: request.model, ai_generated: true,
    }).select('id').single();
    if (row.error) {
      await db.storage.from('creator-media').remove([path]);
      return dbFail('saveGeneratedVideo.insert', row.error);
    }
    touch();
    return { ok: true, message: 'Video added to your library, labelled as AI-generated.', data: { id: (row.data as { id: string }).id } };
  });
}
