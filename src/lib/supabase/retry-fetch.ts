/**
 * Supabase rejects a token whose "issued at" time is ahead of its own clock with PGRST303 ("JWT issued at future").
 * That happens when the serverless host's clock runs a moment ahead of the database's. The same request succeeds
 * a second later, so one short retry removes the failure without hiding real auth errors.
 */
export const SKEW_RETRY_DELAY_MS = 1500;

/** True when a PostgREST response body says the token was issued in the future. */
export function isClockSkewBody(body: string): boolean {
  return body.includes('PGRST303') && /issued at future/i.test(body);
}

export function makeSkewRetryFetch(
  base: typeof fetch = fetch,
  delayMs: number = SKEW_RETRY_DELAY_MS,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): typeof fetch {
  return async (input, init) => {
    // Requests with a streamed body cannot be replayed; the Supabase client sends strings, FormData or Blobs.
    const first = await base(input, init);
    if (first.status !== 401) return first;
    let text = '';
    try {
      text = await first.clone().text();
    } catch {
      return first;
    }
    if (!isClockSkewBody(text)) return first;
    await sleep(delayMs);
    return base(input, init);
  };
}
