/**
 * Where things are in PBOS, so the agent can answer "how do I...?" with the exact page. Plain data: the prompt prints it,
 * and a test checks every path is a real page, so the agent never points the creator at a page that does not exist.
 */
export type GuideEntry = { path: string; page: string; does: string };

export const APP_GUIDE: GuideEntry[] = [
  { path: '/dashboard', page: 'Today', does: 'Today: what PBOS learned from your posts, flags from your records, recommendations and one draft.' },
  { path: '/agent', page: 'Home', does: 'This chat, the cards waiting for Allow or Deny, scheduled work and recent activity.' },
  { path: '/agent/automations', page: 'Automations', does: 'Tasks for the agent, once or repeating, and a goal for background work.' },
  { path: '/agent/settings', page: 'Agent settings', does: 'The agent’s name, tone, reply length and language, optional voice, and the notes it remembers.' },
  { path: '/ideas', page: 'Ideas', does: 'Add ideas, write hooks and scripts, schedule an idea.' },
  { path: '/sponsors', page: 'Sponsors', does: 'Brands to pitch and deals in progress, with pitch, follow-up and calendar reminders.' },
  { path: '/library', page: 'AI images', does: 'Make pictures with AI and keep your uploads (images and videos).' },
  { path: '/video', page: 'Video', does: 'Turn a plan into a short video in the browser, or generate an AI clip.' },
  { path: '/studio', page: 'Studio', does: 'The video editor: cuts, captions, looks, audio, text and shapes, with its own edit assistant. Videos stay in your browser.' },
  { path: '/ads', page: 'Ad drafts', does: 'Write ad copy drafts. Nothing is submitted to an ad platform.' },
  { path: '/publish', page: 'Posting', does: 'Draft, approve, schedule and send posts to YouTube and Instagram.' },
  { path: '/analytics', page: 'Analytics', does: 'Your real numbers from connected accounts, and numbers you log by hand.' },
  { path: '/connections', page: 'Connections', does: 'Connect YouTube, Instagram, Gmail and Google Calendar, sync numbers, disconnect. TikTok has no live connection yet; numbers come from uploading the TikTok Studio data file (CSV) here.' },
  { path: '/billing', page: 'Billing', does: 'Your plan (Free, Pro, Max), what you have used, payment method, cancel.' },
  { path: '/settings', page: 'Settings', does: 'Your profile and voice, media kit, connected AI apps and access tokens, demo data, delete account.' },
];

export function appGuideText(): string {
  return APP_GUIDE.map((e) => `- ${e.page} (${e.path}): ${e.does}`).join('\n');
}
