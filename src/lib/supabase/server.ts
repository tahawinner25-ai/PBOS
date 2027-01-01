import 'server-only';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { supabasePublicKey, supabaseUrl } from '@/lib/env';
import { tokenExpiresSoon } from '@/lib/token-expiry';

/**
 * Supabase client acting as the signed-in creator.
 *
 * Clerk is the identity provider. Each request carries the creator's Clerk session token; Supabase
 * verifies it through Third-Party Auth, and row-level security reads the user id from its `sub` claim
 * (`auth.jwt() ->> 'sub'`). A signed-out request carries no token, so it runs as `anon`, which has no
 * table privileges at all.
 */
export function createClient() {
  // Kept for this client only, so one long request asks Clerk for a new token about once a minute, not for every query.
  let fresh: string | null = null;
  return createSupabaseClient(supabaseUrl()!, supabasePublicKey()!, {
    async accessToken() {
      const { getToken, sessionId } = await auth();
      const token = await getToken();
      // A session token lives about a minute, and the one that came with the request is not renewed while it runs. A long
      // agent run would then fail to save ("JWT expired"), so ask Clerk for a new one for the same, already verified, session.
      if (!token || !sessionId || !tokenExpiresSoon(token, Date.now())) return token;
      if (fresh && !tokenExpiresSoon(fresh, Date.now())) return fresh;
      try {
        fresh = (await (await clerkClient()).sessions.getToken(sessionId)).jwt;
        return fresh;
      } catch {
        console.error('[auth] could not renew the session token');
        return token;
      }
    },
  });
}

export type ServerSupabase = ReturnType<typeof createClient>;
