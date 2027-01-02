import { getCalendarToken, NotConnectedError, ReauthRequiredError } from './connections';
import { IntegrationError } from './errors';
import { requestJson } from './http';
import type { Env } from './ports';

/**
 * The creator's own primary Google Calendar (scope calendar.events): read what is coming up, and add one event after the
 * creator approved its card. Nothing is ever edited or deleted, and no guests are invited, so Google emails nobody.
 */
export const CALENDAR_EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export type CalendarEventInput = { title: string; date: string; time: string | null; duration_minutes: number; time_zone: string; notes: string | null };
export type CalendarItem = { title: string; start: string; end: string; all_day: boolean };
export type CalendarOutcome<T> = { ok: true; value: T } | { ok: false; reason: 'not_configured' | 'not_connected' | 'reauth' | 'unclear' | 'failed'; message: string };

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const pad = (n: number) => String(n).padStart(2, '0');

/** The request body for Google. All-day events end on the following day, as the API requires. Pure, so it is tested. */
export function eventBody(e: CalendarEventInput): Record<string, unknown> {
  const base = { summary: e.title, ...(e.notes ? { description: e.notes } : {}) };
  const [y, m, d] = e.date.split('-').map(Number);
  if (!e.time) {
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    return { ...base, start: { date: e.date }, end: { date: next.toISOString().slice(0, 10) } };
  }
  const [h, min] = e.time.split(':').map(Number);
  const end = new Date(Date.UTC(y, m - 1, d, h, min + e.duration_minutes));
  const local = `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}T${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}:00`;
  return { ...base, start: { dateTime: `${e.date}T${e.time}:00`, timeZone: e.time_zone }, end: { dateTime: local, timeZone: e.time_zone } };
}

type CalendarEnv = Pick<Env, 'deps' | 'conns' | 'events' | 'calendar'>;

async function run<T>(env: CalendarEnv, creatorId: string, write: boolean, call: (auth: Record<string, string>) => Promise<T>): Promise<CalendarOutcome<T>> {
  if (!env.calendar) return { ok: false, reason: 'not_configured', message: 'Google Calendar is not set up on this deployment (the Google app credentials are missing).' };
  try {
    const { token } = await getCalendarToken({ deps: env.deps, conns: env.conns, events: env.events, creatorId, google: env.calendar });
    return { ok: true, value: await call({ Authorization: `Bearer ${token}` }) };
  } catch (err) {
    if (err instanceof NotConnectedError) return { ok: false, reason: 'not_connected', message: 'Google Calendar is not connected. Connect it on the Connections page, then ask again.' };
    if (err instanceof ReauthRequiredError) return { ok: false, reason: 'reauth', message: 'Google Calendar needs to be reconnected on the Connections page.' };
    if (err instanceof IntegrationError) {
      console.error(`[calendar] failed: ${err.kind} ${err.code ?? ''} ${err.status ?? ''}`);
      if (err.kind === 'auth') {
        await env.conns.update(creatorId, 'calendar', { status: 'needs_reauth', lastError: 'Google Calendar no longer accepts the saved sign-in.' }).catch(() => undefined);
        return { ok: false, reason: 'reauth', message: 'Google Calendar no longer accepts the saved sign-in. Reconnect it on the Connections page.' };
      }
      // A write that timed out may have happened: never retried, and said plainly.
      if (write && (err.kind === 'transient' || err.kind === 'rate_limit' || err.kind === 'unknown')) {
        return { ok: false, reason: 'unclear', message: 'Google did not confirm it. Check your calendar before trying again.' };
      }
    }
    return { ok: false, reason: 'failed', message: 'Google Calendar could not be reached right now.' };
  }
}

export function listEventsAs(env: CalendarEnv, creatorId: string, days: number): Promise<CalendarOutcome<CalendarItem[]>> {
  return run(env, creatorId, false, async (auth) => {
    const now = env.deps.now();
    const q = new URLSearchParams({ timeMin: now.toISOString(), timeMax: new Date(now.getTime() + days * 86_400_000).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '25' });
    type Raw = { items?: Array<{ summary?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } }> };
    const body = await requestJson<Raw>(env.deps, `${CALENDAR_EVENTS_URL}?${q}`, { method: 'GET', headers: auth }, { platform: 'calendar', maxAttempts: 2, timeoutMs: 15_000 });
    return (body.items ?? []).map((x) => ({
      title: clean(x.summary, 160) || '(no title)',
      start: clean(x.start?.dateTime ?? x.start?.date, 40),
      end: clean(x.end?.dateTime ?? x.end?.date, 40),
      all_day: Boolean(x.start?.date),
    }));
  });
}

/** One approved event, one attempt. */
export async function addEventAs(env: CalendarEnv, creatorId: string, event: CalendarEventInput): Promise<CalendarOutcome<{ id: string }>> {
  const r = await run(env, creatorId, true, async (auth) => {
    const body = await requestJson<{ id?: string }>(env.deps, CALENDAR_EVENTS_URL, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody(event)) }, { platform: 'calendar', maxAttempts: 1, timeoutMs: 20_000 });
    if (!body.id) throw new IntegrationError({ kind: 'unknown', platform: 'calendar', code: 'no_event_id', detail: 'Google did not return an event id' });
    return { id: body.id };
  });
  if (r.ok) await env.events.record(creatorId, 'calendar', 'event_added', {}).catch(() => undefined);
  return r;
}
