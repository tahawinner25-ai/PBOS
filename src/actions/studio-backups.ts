'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, withCreator } from '@/lib/action-helpers';
import { MAX_BACKUPS, parseBackup } from '@/lib/studio/backup';
import { rateLimit } from '@/lib/server/rate-limit';
import { rules } from '@/lib/validation';
import type { ActionResult } from '@/lib/types';

export type BackupRow = { id: string; project_id: string; name: string; bytes: number; updated_at: string };

/** Saves (or replaces) the edit data of one Studio project. No media files are included or accepted. */
export async function backUpStudioProject(json: string): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    if (!rateLimit(`studio-backup:${profile.id}`, 20, 60_000).allowed) return fail('Too many backups in a minute. Wait a moment.');
    const parsed = parseBackup(json);
    if (!parsed.ok) return fail(parsed.error);
    const projectId = parsed.value.metadata.id;
    const existing = await supabase.from('studio_project_backups').select('id').eq('creator_id', profile.id).eq('project_id', projectId).maybeSingle();
    if (existing.error) return dbFail('backUpStudioProject find', existing.error);
    if (existing.data) {
      const { error } = await supabase.from('studio_project_backups').update({ name: parsed.name, data: parsed.value, bytes: parsed.bytes, updated_at: new Date().toISOString() }).eq('id', existing.data.id).eq('creator_id', profile.id);
      if (error) return dbFail('backUpStudioProject update', error);
    } else {
      const { count, error: cErr } = await supabase.from('studio_project_backups').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id);
      if (cErr) return dbFail('backUpStudioProject count', cErr);
      if ((count ?? 0) >= MAX_BACKUPS) return fail(`You can keep ${MAX_BACKUPS} project backups. Delete one first.`);
      const { error } = await supabase.from('studio_project_backups').insert({ creator_id: profile.id, project_id: projectId, name: parsed.name, data: parsed.value, bytes: parsed.bytes });
      if (error) return dbFail('backUpStudioProject insert', error);
    }
    revalidatePath('/studio');
    return { ok: true, message: `Backed up “${parsed.name}”. The edit data is saved to your account; your video files are not.` };
  });
}

export async function listStudioBackups(): Promise<ActionResult<BackupRow[]>> {
  return withCreator<BackupRow[]>(async ({ supabase, profile }) => {
    const { data, error } = await supabase.from('studio_project_backups').select('id, project_id, name, bytes, updated_at').eq('creator_id', profile.id).order('updated_at', { ascending: false }).limit(MAX_BACKUPS);
    if (error) return dbFail('listStudioBackups', error);
    return { ok: true, data: (data ?? []) as BackupRow[] };
  });
}

/** Returns the stored edit data as text for the browser to restore as a new copy. */
export async function getStudioBackup(id: string): Promise<ActionResult<string>> {
  return withCreator<string>(async ({ supabase, profile }) => {
    const idRes = rules.uuid()(id, 'Backup');
    if (!idRes.ok) return fail(idRes.error);
    const { data, error } = await supabase.from('studio_project_backups').select('data').eq('id', idRes.value).eq('creator_id', profile.id).maybeSingle();
    if (error) return dbFail('getStudioBackup', error);
    if (!data) return fail('That backup was not found.');
    return { ok: true, data: JSON.stringify((data as { data: unknown }).data) };
  });
}

export async function deleteStudioBackup(id: string): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const idRes = rules.uuid()(id, 'Backup');
    if (!idRes.ok) return fail(idRes.error);
    const { error } = await supabase.from('studio_project_backups').delete().eq('id', idRes.value).eq('creator_id', profile.id);
    if (error) return dbFail('deleteStudioBackup', error);
    revalidatePath('/studio');
    return { ok: true, message: 'Backup deleted.' };
  });
}
