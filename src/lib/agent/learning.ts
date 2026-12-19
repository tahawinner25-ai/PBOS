/**
 * The "what PBOS has learned about you" lines shown on Today. Pure: built only from `computeInsights` output, so every
 * number is a real figure from the creator's own posts. Nothing is shown when there is too little data to say anything.
 */
import type { computeInsights } from './insights';

type Insights = ReturnType<typeof computeInsights>;

const n = (v: number) => v.toLocaleString('en-US');

export function learningLines(i: Insights): string[] {
  const { published, with_view_numbers: measured } = i.posts;
  if (published === 0) return [];
  const lines: string[] = [`Read ${published} of your posts from the last 90 days${measured < published ? `, ${measured} with view numbers` : ''}.`];
  if (measured < 3) {
    lines.push('That is too few posts with numbers to compare formats or days yet, so PBOS will not guess.');
    return lines;
  }
  const top = i.posts.top[0];
  if (top) lines.push(`Your best post: ${top.title ? `“${top.title.slice(0, 60)}”` : 'an untitled post'} with ${n(top.views)} views${top.platform ? ` on ${top.platform}` : ''}.`);
  const formats = Object.entries(i.posts.by_format).filter(([k, g]) => k !== 'unknown' && g.count >= 2).sort((a, b) => b[1].avg_views - a[1].avg_views);
  if (formats.length >= 2) {
    const [best, worst] = [formats[0], formats[formats.length - 1]];
    lines.push(`${best[0]} averages ${n(best[1].avg_views)} views (${best[1].count} posts) against ${n(worst[1].avg_views)} for ${worst[0]} (${worst[1].count} posts).`);
  }
  const day = i.best_weekdays[0];
  if (day) lines.push(`${day.weekday_utc} posts do best so far: ${n(day.avg_views)} views on average across ${day.count} posts (days are UTC).`);
  const perWeek = i.cadence.posts_per_week_newest_first;
  const recent = perWeek[0] + perWeek[1];
  lines.push(recent === 0 ? 'Nothing posted in the last two weeks.' : `You posted ${recent} time${recent === 1 ? '' : 's'} in the last two weeks.`);
  if (measured < 10) lines.push('Small sample: treat these as hints, not proof.');
  return lines;
}
