/**
 * Error tracking without a dependency: events go to a Sentry-compatible endpoint (SENTRY_DSN) with a plain fetch.
 * Pure helpers live here so they can be tested; nothing is sent unless a DSN is set. Only the error's name, a scrubbed
 * message, its stack, the route path (no query string), the release and the environment are sent: never request
 * bodies, headers, cookies, user ids, emails or content.
 */
export type Dsn = { endpoint: string; key: string };

export function parseDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn.trim());
    const project = u.pathname.split('/').filter(Boolean).pop();
    if (!u.username || !project || !/^https?:$/.test(u.protocol)) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username };
  } catch {
    return null;
  }
}

/** Removes things that look like emails, bearer/API tokens and long opaque strings, and caps the length. */
export function scrub(text: string, max = 400): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b(?:sk|pk|rk|whsec|pbos_at|pbos_rt|phc|eyJ)[\w-]{8,}\b/g, '[token]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .replace(/[?#]\S*/g, '')
    .slice(0, max);
}

export type ErrorContext = { source: 'server' | 'client'; route?: string };

export function buildEnvelope(error: { name?: string; message?: string; stack?: string }, ctx: ErrorContext, dsn: Dsn, env: { release?: string; environment?: string }, now = new Date()): string {
  const eventId = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  const frames = (error.stack ?? '')
    .split('\n')
    .slice(1, 25)
    .map((line) => ({ filename: scrub(line.trim(), 160) }))
    .reverse();
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: 'javascript',
    level: 'error',
    release: env.release,
    environment: env.environment ?? 'production',
    tags: { source: ctx.source },
    transaction: ctx.route ? scrub(ctx.route, 120) : undefined,
    exception: { values: [{ type: scrub(error.name ?? 'Error', 60), value: scrub(error.message ?? '', 300), stacktrace: frames.length ? { frames } : undefined }] },
  };
  const header = { event_id: eventId, sent_at: now.toISOString(), dsn: `${dsn.endpoint}` };
  return `${JSON.stringify(header)}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}`;
}
