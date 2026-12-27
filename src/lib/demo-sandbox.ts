/**
 * The hands-on part of the demo: small changes to the invented records, then the same rules as the real
 * app run again. Pure and browser-safe: nothing here is sent, stored or published.
 */
import { runChecks } from './agent/checks';
import type { AgentData, Candidate, Flag } from './agent/types';

export type SandboxDraft = { key: string; title: string; body: string };
export type SandboxView = { flags: Flag[]; top: Candidate[]; draft: SandboxDraft | null };

export type SandboxAction =
  | { type: 'add_idea'; hook: string }
  | { type: 'script_idea'; id: string }
  | { type: 'log_views'; id: string; views: number };

export function sandboxApply(data: AgentData, action: SandboxAction, now: Date): AgentData {
  const at = now.toISOString();
  switch (action.type) {
    case 'add_idea': {
      const hook = action.hook.trim().slice(0, 140);
      if (!hook) return data;
      const idea = {
        ...data.ideas[0], id: `sample-new-${data.ideas.length + 1}`, hook, platform: 'Instagram', format: 'Short video',
        status: 'idea', script: null, hook_variants: [], scheduled_for: null, created_at: at, updated_at: at,
      } as AgentData['ideas'][number];
      return { ...data, ideas: [idea, ...data.ideas] };
    }
    case 'script_idea':
      return { ...data, ideas: data.ideas.map((i) => (i.id === action.id ? { ...i, status: 'scripted', scheduled_for: null, updated_at: at } : i)) };
    case 'log_views':
      if (!Number.isInteger(action.views) || action.views < 0) return data;
      return { ...data, posts: data.posts.map((p) => (p.id === action.id ? { ...p, views: action.views, updated_at: at } : p)) };
  }
}

/** A fill-in outline (no AI) around the creator's own hook, for the first card that is about an idea. */
function sandboxDraft(data: AgentData, top: Candidate[]): SandboxDraft | null {
  for (const c of top) {
    if (c.key !== 'schedule_slipped' && c.key !== 'ideas_stale') continue;
    const idea = data.ideas.find((i) => i.id === c.source_record_ids[0]);
    if (idea?.hook) {
      return { key: c.key, title: `Outline for your ${idea.platform} post`, body: `${idea.hook}\n\n1. The problem, in one sentence.\n2. One example from your own work.\n3. What to do instead.\n\nClose by asking one question.` };
    }
  }
  return null;
}

export function sandboxView(data: AgentData, ignored: ReadonlySet<string>, now: Date): SandboxView {
  const checks = runChecks(data, now);
  const ranked = checks.candidates.filter((c) => !ignored.has(c.key)).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const top = ranked.slice(0, 3);
  return { flags: checks.flags, top, draft: sandboxDraft(data, top) };
}
