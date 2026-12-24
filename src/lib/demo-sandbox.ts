/**
 * The hands-on part of the demo: small changes to the invented records, then the same rules as the real
 * app run again. Pure and browser-safe: nothing here is sent, stored or published.
 */
import { runChecks, selectDraftIntent } from './agent/checks';
import type { AgentData, Candidate, Flag } from './agent/types';
import { DEAL_STAGES, type DealStage } from './constants';
import { todayISO } from './dates';
import { followupTemplates, outreachTemplate } from './generate/templates';

export type SandboxDraft = { key: string; title: string; subject: string | null; body: string; sources: string[] };
export type SandboxView = { flags: Flag[]; top: Candidate[]; draft: SandboxDraft | null };

export type SandboxAction =
  | { type: 'add_idea'; hook: string }
  | { type: 'script_idea'; id: string }
  | { type: 'mark_paid'; id: string }
  | { type: 'move_deal'; id: string; stage: DealStage }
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
    case 'mark_paid':
      return { ...data, revenue: data.revenue.map((e) => (e.id === action.id ? { ...e, status: 'paid', paid_at: todayISO(now), updated_at: at } : e)) };
    case 'move_deal':
      if (!DEAL_STAGES.includes(action.stage)) return data;
      return { ...data, deals: data.deals.map((d) => (d.id === action.id ? { ...d, stage: action.stage, stage_updated_at: at, updated_at: at } : d)) };
    case 'log_views':
      if (!Number.isInteger(action.views) || action.views < 0) return data;
      return { ...data, posts: data.posts.map((p) => (p.id === action.id ? { ...p, views: action.views, updated_at: at } : p)) };
  }
}

/** Template-built draft (no AI) for whatever the rules would write about first. */
export function sandboxDraft(data: AgentData, activeKeys: Set<string>, now: Date): SandboxDraft | null {
  const intent = selectDraftIntent(data, activeKeys, now);
  if (!intent) return null;
  if (intent.key === 'invoices_overdue') {
    const invoice = data.revenue.find((r) => r.id === intent.source_record_ids[0]);
    if (!invoice) return null;
    const deal = data.deals.find((d) => d.id === invoice.deal_id) ?? null;
    const draft = followupTemplates(data.profile, invoice, deal, now)[0];
    return { key: intent.key, title: 'Overdue invoice follow-up', subject: draft.subject, body: draft.body, sources: intent.source_record_ids };
  }
  if (intent.key === 'deals_stale') {
    const deal = data.deals.find((d) => d.id === intent.source_record_ids[0]);
    if (!deal) return null;
    const draft = outreachTemplate(data.profile, deal);
    return { key: intent.key, title: 'Follow-up for a stalled deal', subject: draft.subject, body: draft.body, sources: intent.source_record_ids };
  }
  return null;
}

export function sandboxView(data: AgentData, ignored: ReadonlySet<string>, now: Date): SandboxView {
  const checks = runChecks(data, now);
  const ranked = checks.candidates.filter((c) => !ignored.has(c.key)).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return { flags: checks.flags, top: ranked.slice(0, 3), draft: sandboxDraft(data, new Set(ranked.map((c) => c.key)), now) };
}
