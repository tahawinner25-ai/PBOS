/**
 * How the agent opens a conversation: a personal hello, what it sees in the creator's own records, and one-click things to
 * say next. Rule-based (no AI call, no cost) and built only from `computeInsights` output and plain flags, so every number it
 * shows is a real figure from the creator's workspace. Pure, so it is tested.
 */
import type { computeInsights } from './insights';

type Insights = ReturnType<typeof computeInsights>;

export type OpeningInput = {
  name: string | null;
  insights: Insights;
  connected: { youtube: boolean; instagram: boolean; gmail: boolean };
  ideas: number;
  hasNiche: boolean;
};

export type Suggestion = { label: string; message: string };
export type Opening = { text: string; suggestions: Suggestion[] };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function buildOpening(i: OpeningInput): Opening {
  const first = i.name?.trim().split(/\s+/)[0];
  const hello = first ? `Hi ${first}, I’m your PBOS agent.` : 'Hi, I’m your PBOS agent.';
  const intro = `${hello} I’m the one to talk to about anything here: I read your workspace, make drafts, plan videos, and line up emails and posts for your OK. Nothing goes out until you press Allow.`;
  const noAccount = !i.connected.youtube && !i.connected.instagram;
  const published = i.insights.posts.published;
  const suggestions: Suggestion[] = [];
  const parts: string[] = [intro];

  if (noAccount && published === 0) {
    parts.push('Right now I can’t see any of your posts, so I’m working blind. Connect YouTube or Instagram and I’ll read your recent posts and tell you what’s working. You can also just tell me about your channel and I’ll start from there.');
    suggestions.push({ label: 'How do I connect my channel?', message: 'How do I connect my YouTube or Instagram, and what will you do with it?' });
    suggestions.push({ label: 'Plan my first week', message: i.hasNiche ? 'Plan my first week of content from what you know about me.' : 'Ask me what I need to know about my channel, then plan my first week of content.' });
  } else {
    const top = i.insights.priorities.slice(0, 3);
    if (top.length > 0) {
      parts.push(`Here is what I would do first:\n${top.map((p, n) => `${n + 1}. ${p.text}`).join('\n')}`);
      suggestions.push({ label: 'Do the first one for me', message: clip(`Do this first and prepare whatever it needs: ${top[0].text}`, 400) });
      suggestions.push({ label: 'Give me my daily brief', message: 'Give me my daily brief: what should I do today?' });
    } else {
      parts.push('Nothing in your records looks urgent right now. A good use of the time is planning ahead.');
      suggestions.push({ label: 'Plan my next week', message: 'Plan my next week of content from my ideas and what has worked for me.' });
    }
    if (i.insights.posts.with_view_numbers >= 3) suggestions.push({ label: 'What is working?', message: 'What is working in my posts, and what should I make more of?' });
    else if (published > 0) parts.push('I have read your posts, but too few have view numbers to say what works yet.');
  }
  if (i.ideas === 0) suggestions.push({ label: 'Give me 5 ideas', message: 'Give me 5 video ideas for my niche, each with a hook, and save them as ideas.' });
  parts.push('Tell me what you need, or pick one of these.');
  return { text: parts.join('\n\n'), suggestions: suggestions.slice(0, 4) };
}
