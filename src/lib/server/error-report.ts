import 'server-only';
import { buildEnvelope, parseDsn, type ErrorContext } from '@/lib/error-report';

/** Fire-and-forget: reports an error to Sentry when SENTRY_DSN is set, never throws and never waits more than 3 seconds. */
export async function reportError(error: unknown, ctx: ErrorContext): Promise<void> {
  const dsn = parseDsn(process.env.SENTRY_DSN);
  if (!dsn) return;
  try {
    const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown error');
    const body = buildEnvelope(e, ctx, dsn, { release: process.env.VERCEL_GIT_COMMIT_SHA, environment: process.env.VERCEL_ENV });
    await fetch(dsn.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=pbos/1` },
      body,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    /* error reporting must never cause an error */
  }
}
