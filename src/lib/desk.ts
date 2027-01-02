/**
 * What the quiet desk (/desk) says, worked out from the creator's own rows. Pure and deterministic: the one thing that
 * needs them now, phrased as an outcome, with one action. No AI, and no figure that is not in the data.
 */
export type DeskSponsor = { id: string; brand: string; stage: string; value: number | null; due: string | null; stageSince: string };
export type DeskConnection = { platform: string; status: string; name: string | null };
export type DeskAttention = { key: string; headline: string; detail: string; action: string; href: string };

const DAY = 86_400_000;
const QUIET_DAYS = 9;
const NAMES: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', gmail: 'Gmail', calendar: 'Google Calendar' };
export const platformName = (p: string) => NAMES[p] ?? p;

const askAgent = (text: string) => `/agent?ask=${encodeURIComponent(text)}`;
const days = (from: string, now: Date) => Math.floor((Date.parse(now.toISOString().slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Everything flagged, most urgent first: a failed post, a broken connection, a deadline, then a quiet sponsor. */
export function attentionItems(input: { now: Date; sponsors: DeskSponsor[]; connections: DeskConnection[]; failedPosts: number }): DeskAttention[] {
  const { now } = input;
  const out: DeskAttention[] = [];
  if (input.failedPosts > 0) {
    out.push({ key: 'failed', headline: input.failedPosts === 1 ? 'a post did not go out' : `${input.failedPosts} posts did not go out`, detail: 'See what happened and try again.', action: 'Check the post', href: '/publish' });
  }
  for (const c of input.connections.filter((x) => x.status !== 'active')) {
    out.push({ key: `reauth-${c.platform}`, headline: `${platformName(c.platform)} needs you to sign in again`, detail: 'Until then, nothing new comes in from it.', action: 'Reconnect', href: '/connections' });
  }
  const open = input.sponsors.filter((s) => s.stage !== 'paid');
  const due = open.filter((s) => s.due && days(s.due, now) >= -3).sort((a, b) => (a.due! < b.due! ? -1 : 1));
  for (const s of due) {
    const late = days(s.due!, now);
    const headline = late > 0 ? `${s.brand} is ${plural(late)} past its deadline` : late === 0 ? `${s.brand} is due today` : `${s.brand} is due in ${plural(-late)}`;
    out.push({ key: `due-${s.id}`, headline, detail: 'One short note keeps them in the loop.', action: 'Draft the note', href: askAgent(`Write a short update to ${s.brand} (sponsor record ${s.id}) about the deadline and queue it for my approval.`) });
  }
  for (const s of open.filter((x) => (x.stage === 'negotiating' || x.stage === 'prospecting') && !due.includes(x))) {
    const quiet = days(s.stageSince, now);
    if (quiet >= QUIET_DAYS) out.push({ key: `quiet-${s.id}`, headline: `${s.brand} has gone quiet for ${plural(quiet)}`, detail: 'A gentle follow-up is usually enough.', action: 'Draft a follow-up', href: askAgent(`Write a short, friendly follow-up to ${s.brand} (sponsor record ${s.id}) and queue it for my approval.`) });
  }
  return out;
}
