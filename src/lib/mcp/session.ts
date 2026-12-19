import { collectNumbers } from '@/lib/agent/validate';
import type { ActionStore, RuntimeTool } from '@/lib/agent/runner';
import { toolByName, type ToolCtx } from '@/lib/agent/tools/specs';
import type { McpDeps, McpTool } from './protocol';

/**
 * What an outside AI app (Claude, ChatGPT) may do through PBOS. A short allow-list, enforced here in code:
 *   read    runs and returns the creator's own data.
 *   create  makes a NEW private record (idea, script, draft, deal, invoice). Logged in the agent's activity, one-click undo.
 *   change  never runs. It becomes a pending approval card the creator presses Approve on inside PBOS.
 * Nothing that searches the web or mail, spends money, renders or generates media is offered.
 */
export const MCP_READ = ['get_overview', 'list_records', 'get_record', 'get_usage', 'get_insights', 'get_connections'] as const;
export const MCP_CREATE = ['create_idea', 'write_script', 'add_hook_variants', 'write_draft', 'add_deal', 'add_invoice', 'plan_video', 'plan_edit', 'plan_clip', 'queue_studio_order'] as const;
export const MCP_CHANGE = ['move_deal', 'set_invoice_status', 'set_idea_status', 'schedule_idea', 'update_idea', 'update_deal', 'send_email', 'publish_post'] as const;
export const MCP_TOOL_NAMES: readonly string[] = [...MCP_READ, ...MCP_CREATE, ...MCP_CHANGE];

/** Plain names shown in the connected app's tool list (the machine name stays the identifier). */
export const TOOL_TITLES: Record<string, string> = {
  get_overview: 'Workspace overview', list_records: 'List records', get_record: 'Open a record', get_usage: 'Plan usage', get_insights: 'What is working', get_connections: 'Connected accounts',
  create_idea: 'Save an idea', write_script: 'Write a script', add_hook_variants: 'Add hook variants', write_draft: 'Save a draft', add_deal: 'Add a deal', add_invoice: 'Add an invoice',
  plan_video: 'Plan a video', plan_edit: 'Plan an edit', plan_clip: 'Plan a clip', queue_studio_order: 'Queue a Studio order',
  move_deal: 'Move a deal (needs approval)', set_invoice_status: 'Change invoice status (needs approval)', set_idea_status: 'Change idea status (needs approval)',
  schedule_idea: 'Schedule an idea (needs approval)', update_idea: 'Edit an idea (needs approval)', update_deal: 'Edit a deal (needs approval)',
  send_email: 'Send an email (needs approval)', publish_post: 'Publish a post (needs approval)',
};

export const LIMITS = { creates: 8, changes: 8, resultChars: 7000 } as const;

const clip = (s: string) => (s.length > LIMITS.resultChars ? `${s.slice(0, LIMITS.resultChars - 1)}…` : s);

/** A tool that is not a plain PBOS tool: talking to an agent, or confirming a waiting card. Built by the server, which owns its limits. */
export type McpExtra = { tool: McpTool; run(args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> };

export type McpSessionInput = {
  extras?: McpExtra[];
  tools: RuntimeTool[];
  store: ActionStore;
  runId: string;
  now: () => Date;
  /** Figures that are in the creator's own data; a tool may only accept numbers from here or from what the app wrote. */
  dataNumbers: Set<number>;
};

/**
 * One session per request. Counters are per request, so a single call cannot flood the creator's account;
 * the route adds a per-creator rate limit across requests.
 */
export function createMcpDeps(input: McpSessionInput): McpDeps {
  const registry = new Map(input.tools.filter((t) => MCP_TOOL_NAMES.includes(t.spec.name)).map((t) => [t.spec.name as string, t]));
  const allowed = new Set<number>(input.dataNumbers);
  let creates = 0;
  let changes = 0;
  const pending = new Set<string>();

  const ctxFor = (userArgs: unknown, stored = false): ToolCtx => {
    const userNumbers = new Set<number>();
    // Numbers the connected app typed on the creator's behalf count as the creator's own words.
    collectNumbers(JSON.stringify(userArgs ?? {}), userNumbers);
    return { now: input.now(), userNumbers, allowedNumbers: new Set<number>([...allowed, ...userNumbers]), userEmails: new Set<string>(), stored };
  };

  return {
    tools(): McpTool[] {
      const out: McpTool[] = [];
      for (const name of MCP_TOOL_NAMES) {
        const spec = toolByName(name);
        if (!spec) continue;
        const tier = spec.tier;
        const note = tier === 'read' ? '' : tier === 'create' ? ' Makes a new private record in PBOS.' : ' Does NOT happen right away: it waits in PBOS for the creator to press Approve.';
        out.push({
          name,
          title: TOOL_TITLES[name],
          description: `${spec.description}${note}`.slice(0, 1200),
          inputSchema: spec.input as unknown as Record<string, unknown>,
          annotations: tier === 'read' ? { readOnlyHint: true, openWorldHint: false } : { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        });
      }
      for (const e of input.extras ?? []) out.push(e.tool);
      return out;
    },

    async call(name, rawArgs): Promise<{ text: string; isError: boolean }> {
      const extra = (input.extras ?? []).find((e) => e.tool.name === name);
      if (extra) {
        try {
          const a = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
          const r = await extra.run(a);
          return { text: clip(r.text), isError: r.isError };
        } catch (err) {
          console.error(`[mcp] ${name} threw:`, err instanceof Error ? err.message : 'unknown');
          return { text: 'That step failed on the server. Nothing was changed.', isError: true };
        }
      }
      const tool = registry.get(name);
      const spec = toolByName(name);
      if (!tool || !spec || !MCP_TOOL_NAMES.includes(name)) return { text: `There is no tool called “${name}”.`, isError: true };
      const ctx = ctxFor(rawArgs);
      const parsed = spec.parse(rawArgs ?? {}, ctx);
      if (!parsed.ok) return { text: parsed.error, isError: true };
      const args = parsed.value as Record<string, unknown>;
      const summary = spec.summary(parsed.value);

      try {
        if (spec.tier === 'read') {
          const r = await tool.run(args);
          if (!r.ok) return { text: r.error, isError: true };
          collectNumbers(r.text, allowed);
          return { text: clip(r.text), isError: false };
        }

        if (spec.tier === 'change') {
          if (changes >= LIMITS.changes) return { text: 'Too many changes are already waiting for approval in this request.', isError: true };
          let storedArgs = args;
          let cardSummary = summary;
          if (tool.check) {
            const checked = await tool.check(args);
            if (!checked.ok) return { text: checked.error, isError: true };
            if (checked.args) {
              const again = spec.parse(checked.args, { ...ctx, stored: true });
              if (!again.ok) return { text: `That request could not be prepared: ${again.error}`, isError: true };
              storedArgs = again.value as Record<string, unknown>;
            }
            if (checked.summary) cardSummary = checked.summary.slice(0, 400);
          }
          const key = `${name}:${JSON.stringify(storedArgs)}`;
          if (pending.has(key)) return { text: 'That is already waiting for the creator’s approval.', isError: false };
          pending.add(key);
          changes += 1;
          const id = await input.store.record({ runId: input.runId, tool: name, tier: 'change', status: 'pending', summary: `From a connected app: ${cardSummary}`.slice(0, 400), args: storedArgs, result: {} });
          return { text: id ? 'Queued. NOTHING has been changed, sent or posted yet. The creator has to press Approve in PBOS (Agent page) first. Tell them it is waiting.' : 'The approval card could not be written, so nothing was queued. Try again.', isError: !id };
        }

        if (creates >= LIMITS.creates) return { text: 'Limit of new items for one request reached.', isError: true };
        const r = await tool.run(args);
        if (!r.ok) return { text: r.error, isError: true };
        creates += 1;
        const result: Record<string, unknown> = r.record ? { ...r.record } : {};
        if (r.undo) result.undo = r.undo;
        if (r.draft) result.draft = true;
        if (r.verified) result.verified = true;
        await input.store.record({ runId: input.runId, tool: name, tier: 'create', status: 'done', summary: `From a connected app: ${summary}`.slice(0, 400), args, result });
        collectNumbers(r.text, allowed);
        return { text: clip(r.text), isError: false };
      } catch (err) {
        console.error(`[mcp] ${name} threw:`, err instanceof Error ? err.message : 'unknown');
        return { text: 'That step failed on the server. Nothing was changed.', isError: true };
      }
    },
  };
}
