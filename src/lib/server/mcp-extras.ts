import 'server-only';
import { randomUUID } from 'node:crypto';
import { agentSystem } from '@/lib/agent/agent-prompt';
import { loadMemories } from '@/lib/server/agent-memory';
import { loadPreferences } from '@/lib/server/agent-preferences';
import { MESSAGE_MAX } from '@/lib/agent/request';
import { runAgent, type RuntimeTool } from '@/lib/agent/runner';
import type { AgentData } from '@/lib/agent/types';
import type { CreatorContext } from '@/lib/auth';
import type { McpExtra } from '@/lib/mcp/session';
import { approveStoredAction } from '@/lib/server/agent-approve';
import { createActionStore } from '@/lib/server/agent-log';
import { dataNumbersFor } from '@/lib/server/agent-tools';
import { aiReady, makeToolLlm, makeWebSearch } from '@/lib/server/ai';
import { checkAllowance } from '@/lib/server/allowance';
import { GLOBAL_LIMIT_MESSAGE, underGlobalLimit } from '@/lib/server/budget';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';

const STUDIO_TOOLS = ['get_overview', 'list_records', 'get_record', 'plan_video', 'plan_edit', 'plan_clip', 'queue_studio_order', 'write_script'];

export async function confirmAllowed(creatorId: string): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data } = await admin.from('mcp_settings').select('allow_confirm').eq('creator_id', creatorId).maybeSingle();
  return (data as { allow_confirm: boolean } | null)?.allow_confirm === true;
}

const obj = (props: Record<string, unknown>, required: string[]) => ({ type: 'object', properties: props, required, additionalProperties: false });
const err = (text: string) => ({ text, isError: true });

/**
 * Tools beyond the plain PBOS ones. Same limits as the PBOS app: the agents use the creator's daily allowance and rate limits,
 * and a confirmation only runs a card the server stored earlier, only when the creator switched confirmation on in Settings.
 */
export function buildExtras(ctx: CreatorContext, data: AgentData, tools: RuntimeTool[]): McpExtra[] {
  const { profile } = ctx;

  async function runAgentFor(message: unknown, only: string[] | null, kind: 'agent' | 'studio') {
    if (typeof message !== 'string' || message.trim().length < 3) return err('Say what you need first.');
    if (message.length > MESSAGE_MAX) return err(`Keep the request under ${MESSAGE_MAX} characters.`);
    if (!aiReady()) return err('The PBOS agent is not set up on this server (no AI key).');
    if (!(await sharedRateLimit(`mcp-agent:${profile.id}`, 3, 60_000)).allowed || !(await sharedRateLimit(`mcp-agent-hour:${profile.id}`, 20, 3_600_000)).allowed) return err('Too many agent requests. Wait a few minutes.');
    const admin = createAdminClient();
    if (admin) {
      if (!(await underGlobalLimit(admin))) return err(GLOBAL_LIMIT_MESSAGE);
      const gate = await checkAllowance(admin, profile.id, 'agent_run');
      if (!gate.allowed) return err(gate.message);
      const bumped = await admin.rpc('bump_api_usage', { p_creator: profile.id, p_provider: 'agent', p_bucket: 'run', p_day: new Date().toISOString().slice(0, 10), p_units: 1 });
      if (bumped.error) console.error('[mcp] usage counter failed:', bumped.error.code);
    }
    const now = () => new Date();
    const useTools = only ? tools.filter((t) => only.includes(t.spec.name)) : tools;
    const result = await runAgent({
      llm: makeToolLlm(),
      system: agentSystem(profile, now().toISOString().slice(0, 10), (await loadMemories(ctx.supabase, profile.id)).map((m) => m.note), await loadPreferences(ctx.supabase, profile.id)) + (kind === 'studio' ? '\nYou are acting as the Studio agent: plan videos, edits and clips and queue Studio orders. The creator opens them in PBOS Studio to apply; you cannot render or post.' : ''),
      tools: useTools,
      history: [],
      message: message.trim(),
      runId: randomUUID(),
      store: createActionStore(ctx.supabase, profile.id),
      now: () => Date.now(),
      dataNumbers: dataNumbersFor(data, now()),
    });
    if (!result.ok) return err(result.message);
    const lines = result.actions.map((a) => `- ${a.status === 'pending' ? 'WAITING' : a.status.toUpperCase()}: ${a.summary}${a.id ? ` (id ${a.id})` : ''}`);
    const waiting = result.actions.some((a) => a.status === 'pending');
    return { text: `${result.reply}${lines.length ? `\n\nWhat it did:\n${lines.join('\n')}` : ''}${waiting ? '\n\nItems marked WAITING have NOT happened. Show the creator the exact summary and ask if they want it done; only then call confirm_action with its id.' : ''}`, isError: false };
  }

  return [
    {
      tool: { name: 'ask_pbos_agent', title: 'Ask the PBOS agent', description: 'Hand a job to the PBOS main agent: it reads the workspace, can search the web, and makes drafts. Anything that changes a record, sends an email or posts comes back WAITING. Counts against the creator’s daily agent allowance.', inputSchema: obj({ request: { type: 'string', description: 'What the creator needs, in plain words.' } }, ['request']), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true } },
      run: (a) => runAgentFor(a.request, null, 'agent'),
    },
    {
      tool: { name: 'ask_studio_agent', title: 'Ask the Studio agent', description: 'Hand a video job to the PBOS Studio agent: it plans videos, edits and clips and queues Studio orders. The creator opens the result in PBOS Studio to apply it; media never leaves their browser. Counts against the daily agent allowance.', inputSchema: obj({ request: { type: 'string', description: 'The video or edit you want planned.' } }, ['request']), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
      run: (a) => runAgentFor(a.request, STUDIO_TOOLS, 'studio'),
    },
    {
      tool: { name: 'list_waiting_actions', title: 'Waiting for approval', description: 'Lists the changes, emails and posts waiting for the creator’s approval, with their exact summaries and ids.', inputSchema: obj({}, []), annotations: { readOnlyHint: true, openWorldHint: false } },
      run: async () => {
        const { data, error } = await ctx.supabase.from('agent_actions').select('id, tool, summary, created_at').eq('creator_id', profile.id).eq('tier', 'change').eq('status', 'pending').order('created_at', { ascending: false }).limit(20);
        if (error) return err('Could not read the waiting list.');
        const rows = (data ?? []) as Array<{ id: string; tool: string; summary: string }>;
        return { text: rows.length ? rows.map((r) => `- ${r.summary} (id ${r.id})`).join('\n') : 'Nothing is waiting.', isError: false };
      },
    },
    {
      tool: { name: 'confirm_action', title: 'Confirm a waiting action', description: 'Runs ONE waiting action, exactly as stored (the text and recipient cannot be changed here). Only call this after the creator has clearly said yes in this chat to that exact item. Works only if the creator switched on “Let connected apps confirm” in PBOS Settings.', inputSchema: obj({ action_id: { type: 'string', description: 'The id of the waiting action.' } }, ['action_id']), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
      run: async (a) => {
        if (!(await confirmAllowed(profile.id))) return err('Confirming from a connected app is switched off. The creator can press Approve on the PBOS Agent page, or turn this on in Settings > Connected apps.');
        if (!(await sharedRateLimit(`mcp-confirm:${profile.id}`, 10, 60_000)).allowed) return err('Too many confirmations in a minute.');
        const r = await approveStoredAction(ctx, typeof a.action_id === 'string' ? a.action_id : '');
        return r.ok ? { text: `Done: ${r.message}`, isError: false } : err(r.error);
      },
    },
  ];
}
