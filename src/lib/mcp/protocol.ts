import { MCP_PROMPTS, getPrompt } from './prompts';

/**
 * A minimal, stateless MCP server over HTTP (JSON-RPC 2.0): initialize, ping, tools/list, tools/call, prompts/list, prompts/get. Pure: the tools
 * and how a call runs are passed in, so it is testable without a database. Batching is not supported (removed from the spec).
 */
export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const SERVER_INFO = { name: 'pbos', title: 'PBOS', version: '1.1.0' } as const;
export const INSTRUCTIONS =
  'PBOS is the creator\'s own workspace. Read tools show their ideas, posts, deals and invoices. Create tools make private drafts. ' +
  'Ready-made prompts (daily brief, weekly plan, hooks, repurpose, deal follow-ups, edit plan) are listed under prompts. ' +
  'ask_pbos_agent and ask_studio_agent hand a whole job to the creator\'s PBOS agents. ' +
  'Anything that changes an existing record, sends an email or publishes a post is only QUEUED and marked WAITING: it has NOT happened. ' +
  'Show the creator the exact summary, and only after they clearly say yes in this chat call confirm_action with that id (if confirming is switched off, tell them to press Approve in PBOS). Never confirm on your own. ' +
  'Never state a number that did not come from a tool result or from the creator.';

export type McpTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
};
export type McpDeps = {
  tools(): McpTool[];
  call(name: string, args: unknown): Promise<{ text: string; isError: boolean }>;
};
export type RpcReply = { status: 202 } | { status: 200; body: Record<string, unknown> };

const rpcError = (id: unknown, code: number, message: string): RpcReply => ({ status: 200, body: { jsonrpc: '2.0', id: id ?? null, error: { code, message } } });
const rpcResult = (id: unknown, result: unknown): RpcReply => ({ status: 200, body: { jsonrpc: '2.0', id, result } });

export async function handleRpc(msg: unknown, deps: McpDeps): Promise<RpcReply> {
  if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) return rpcError(null, -32600, 'Send one JSON-RPC request object.');
  const m = msg as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return rpcError(m.id, -32600, 'Not a JSON-RPC 2.0 request.');
  const hasId = typeof m.id === 'string' || typeof m.id === 'number';
  if (!hasId) return { status: 202 }; // a notification: nothing to answer
  const params = typeof m.params === 'object' && m.params !== null && !Array.isArray(m.params) ? (m.params as Record<string, unknown>) : {};

  switch (m.method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      const protocolVersion = (SUPPORTED_VERSIONS as readonly string[]).includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return rpcResult(m.id, { protocolVersion, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
    }
    case 'ping':
      return rpcResult(m.id, {});
    case 'tools/list':
      return rpcResult(m.id, { tools: deps.tools() });
    case 'prompts/list':
      return rpcResult(m.id, { prompts: MCP_PROMPTS });
    case 'prompts/get': {
      const r = getPrompt(params.name, params.arguments);
      if (!r.ok) return rpcError(m.id, -32602, r.error);
      return rpcResult(m.id, { description: r.description, messages: [{ role: 'user', content: { type: 'text', text: r.text } }] });
    }
    case 'tools/call': {
      const name = params.name;
      if (typeof name !== 'string' || name.length === 0 || name.length > 80) return rpcError(m.id, -32602, 'Give the tool name.');
      const out = await deps.call(name, params.arguments ?? {});
      return rpcResult(m.id, { content: [{ type: 'text', text: out.text }], isError: out.isError });
    }
    default:
      return rpcError(m.id, -32601, `Unknown method: ${m.method.slice(0, 60)}`);
  }
}
