'use server';

import { revalidatePath } from 'next/cache';
import { getCreatorContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { MAX_CSV_BYTES, parseCsv, tiktokRows } from '@/lib/integrations/tiktok-csv';

export type TikTokImportResult = { ok: true; imported: number; skipped: number; notes: string[] } | { ok: false; error: string };

/** Reads a TikTok Studio export the creator uploaded and saves the rows as posts. The file is read here and not stored. */
export async function importTikTokCsv(formData: FormData): Promise<TikTokImportResult> {
  const ctx = await getCreatorContext();
  if (!ctx) return { ok: false, error: 'Sign in first.' };
  if (!(await sharedRateLimit(`tiktok-import:${ctx.profile.id}`, 10, 3_600_000)).allowed) return { ok: false, error: 'Too many imports. Try again in an hour.' };
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Choose the file you downloaded from TikTok Studio.' };
  if (file.size > MAX_CSV_BYTES) return { ok: false, error: 'That file is over 1 MB. Export a shorter date range and try again.' };
  if (!/\.(csv|tsv|txt)$/i.test(file.name)) return { ok: false, error: 'Upload the .csv file. If TikTok gave you an Excel file, save it as CSV first.' };
  const text = await file.text();
  if (text.includes('\u0000')) return { ok: false, error: 'That does not look like a CSV file. If it is an Excel file, save it as CSV first.' };

  const parsed = tiktokRows(parseCsv(text), new Date());
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'Not set up on this server.' };
  let imported = 0;
  for (let i = 0; i < parsed.result.rows.length; i += 200) {
    const { data, error } = await admin.rpc('upsert_synced_posts', { p_creator: ctx.profile.id, p_rows: parsed.result.rows.slice(i, i + 200) });
    if (error) {
      console.error(`[tiktok-import] ${error.code ?? ''} ${error.message}`);
      return { ok: false, error: 'Could not save the posts. Nothing more was imported. Try again in a moment.' };
    }
    imported += typeof data === 'number' ? data : 0;
  }
  for (const path of ['/analytics', '/dashboard', '/connections', '/posts']) revalidatePath(path);
  return { ok: true, imported, skipped: parsed.result.skipped, notes: parsed.result.notes };
}
