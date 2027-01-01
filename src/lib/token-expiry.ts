/**
 * Reads only the expiry of a session token, to know when to ask for a new one. It does NOT verify anything: the token
 * was already verified by Clerk, and Supabase verifies whatever is sent to it.
 */
export function tokenExpiresSoon(jwt: string, nowMs: number, marginMs = 15_000): boolean {
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
    return typeof payload.exp !== 'number' || payload.exp * 1000 - nowMs < marginMs;
  } catch {
    return true;
  }
}
