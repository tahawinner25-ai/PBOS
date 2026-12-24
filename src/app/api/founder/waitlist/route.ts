import { getCreatorContext } from '@/lib/auth';
import { json } from '@/lib/server/http';
import { isFounder } from '@/lib/server/founder';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { waitlistCsv } from '@/lib/waitlist';

export const dynamic = 'force-dynamic';

/** The waitlist as a CSV file, for the owner only. Everyone else gets "not found". */
export async function GET() {
  const ctx = await getCreatorContext();
  const db = createAdminClient();
  if (!ctx || !db || !(await isFounder(db, ctx.user.id, ctx.profile.id))) return json({ error: 'Not found.' }, 404);
  if (!(await sharedRateLimit(`waitlist-export:${ctx.profile.id}`, 20, 3_600_000)).allowed) return json({ error: 'Too many downloads. Try again later.' }, 429);
  const { data, error } = await db.from('waitlist').select('email, created_at').order('created_at', { ascending: true }).limit(20000);
  if (error) return json({ error: 'The list could not be read.' }, 500);
  return new Response(waitlistCsv((data ?? []) as Array<{ email: string; created_at: string }>), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="pbos-waitlist.csv"', 'Cache-Control': 'no-store' },
  });
}
