import { MAX_REQUEST_CHARS } from '../src/lib/studio/edit-proposal';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { LlmCall, LlmResult } from '../src/lib/agent/llm';
import { createCompatLlmCaller } from '../src/lib/agent/openai-compat';
import { ASSISTANT_SYSTEM, buildUserMessage, proposeEdit } from '../src/lib/studio/assistant';
import { DEEPSEEK_DEFAULT_BASE_URL, DEEPSEEK_DEFAULT_MODEL, studioAiSettings } from '../src/lib/studio/ai-settings';
import { PROPOSAL_VERSION } from '../src/lib/studio/edit-proposal';

const snapshot = () => ({
  aspect: '16:9', complex: false,
  clips: [{ id: 'a', sourceDuration: 20, start: 0, end: 10, volume: 1, name: 'private-holiday.mp4' }, { id: 'b', sourceDuration: 30, start: 5, end: 15, volume: 1 }],
  texts: [{ text: 'Hello', start: 0, end: 2 }],
});
const reply = (json: unknown): LlmResult => ({ ok: true, json, text: JSON.stringify(json) });
const good = { version: PROPOSAL_VERSION, summary: 'Square and trim.', operations: [{ op: 'set_aspect', aspect: '1:1' }, { op: 'trim_clip', clipId: 'a', start: 1, end: 6 }] };
const fake = (...results: LlmResult[]) => {
  const calls: Array<{ staticSystem: string; user: string }> = [];
  let i = 0;
  const llm: LlmCall = async (a) => { calls.push(a); return results[Math.min(i++, results.length - 1)]; };
  return { llm, calls };
};

test('a valid model answer becomes a validated proposal stamped with the server revision', async () => {
  const { llm, calls } = fake(reply(good));
  const r = await proposeEdit({ request: 'make it square and shorter', snapshot: snapshot(), llm });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.proposal.operations.length, 2);
  assert.match(r.proposal.revision, /^[0-9a-f]+$/);
  assert.equal(r.lines.length, 2);
  assert.equal(calls.length, 1);
});

test('privacy: only the request and timeline numbers reach the model, never file names or media', async () => {
  const { llm, calls } = fake(reply(good));
  await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm });
  const sent = JSON.stringify(calls);
  assert.ok(!sent.includes('private-holiday'), 'no file names');
  assert.ok(!/data:|blob:|base64|thumbnail|transcript/i.test(calls[0].user));
  assert.match(calls[0].user, /make it square/);
  assert.match(calls[0].staticSystem, /cannot see the video or hear the audio/);
  assert.match(calls[0].staticSystem, /OpenCut/);
  assert.match(calls[0].staticSystem, /never claim to have watched, listened to or transcribed/i);
  assert.match(ASSISTANT_SYSTEM, /json/i, 'DeepSeek json mode needs the word json in the prompt');
  assert.deepEqual(Object.keys(JSON.parse(buildUserMessage('x', { aspect: null, complex: false, clips: [], texts: [] }).split('Timeline (json):\n')[1])).sort(), ['aspect', 'captions', 'clips', 'lengthSeconds', 'look']);
});

test('bad requests and unsupported timelines never reach the model', async () => {
  const { llm, calls } = fake(reply(good));
  for (const request of [undefined, '', '  ', 'hi', 'x'.repeat(MAX_REQUEST_CHARS + 1)]) assert.equal((await proposeEdit({ request, snapshot: snapshot(), llm })).ok, false);
  assert.equal((await proposeEdit({ request: 'do it please', snapshot: { ...snapshot(), complex: true }, llm })).ok, false);
  assert.equal((await proposeEdit({ request: 'do it please', snapshot: { ...snapshot(), clips: [] }, llm })).ok, false);
  assert.equal((await proposeEdit({ request: 'do it please', snapshot: 'nope', llm })).ok, false);
  assert.equal(calls.length, 0);
});

test('empty or non-JSON answers are retried once, then reported; never more than two calls', async () => {
  const a = fake({ ok: false, reason: 'empty' }, reply(good));
  assert.ok((await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm: a.llm })).ok);
  assert.equal(a.calls.length, 2);
  const b = fake({ ok: false, reason: 'bad_json' });
  const r = await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm: b.llm });
  assert.ok(!r.ok && r.code === 'bad_response');
  assert.equal(b.calls.length, 2);
  const c = fake(reply(['not', 'an', 'object']));
  const r2 = await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm: c.llm });
  assert.ok(!r2.ok && r2.code === 'bad_response');
});

test('provider failures become safe messages that carry no key, prompt or provider text', async () => {
  const cases: Array<[LlmResult, string]> = [
    [{ ok: false, reason: 'not_configured' }, 'ai_unavailable'],
    [{ ok: false, reason: 'timeout' }, 'timeout'],
    [{ ok: false, reason: 'network', detail: 'getaddrinfo sk-SECRET make it square' }, 'provider_error'],
    [{ ok: false, reason: 'http_error', detail: '429 rate_limit_error' }, 'rate_limited'],
    [{ ok: false, reason: 'http_error', detail: '401 authentication_error' }, 'provider_error'],
    [{ ok: false, reason: 'http_error', detail: '402' }, 'provider_error'],
    [{ ok: false, reason: 'http_error', detail: '404 sk-SECRET' }, 'provider_error'],
    [{ ok: false, reason: 'http_error', detail: '503' }, 'provider_error'],
  ];
  for (const [res, code] of cases) {
    const r = await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm: fake(res).llm });
    assert.ok(!r.ok);
    if (r.ok) continue;
    assert.equal(r.code, code);
    assert.ok(!/sk-SECRET|make it square|getaddrinfo/.test(r.message), r.message);
  }
});

test('model output is untrusted: unknown operations, invented clips and executable text are rejected', async () => {
  for (const operations of [
    [{ op: 'run_ffmpeg', args: '-i a b' }],
    [{ op: 'trim_clip', clipId: 'ghost', start: 0, end: 2 }],
    [{ op: 'trim_clip', clipId: 'a', start: 0, end: 999 }],
    Array.from({ length: 30 }, () => ({ op: 'set_aspect', aspect: '1:1' })),
  ]) {
    const r = await proposeEdit({ request: 'make it better', snapshot: snapshot(), llm: fake(reply({ version: 1, summary: 's', operations })).llm });
    assert.ok(!r.ok && r.code === 'invalid_proposal');
  }
  // a model-supplied revision is ignored: the server stamps its own
  const r = await proposeEdit({ request: 'make it square', snapshot: snapshot(), llm: fake(reply({ ...good, revision: 'forged' })).llm });
  assert.ok(r.ok && r.proposal.revision !== 'forged');
});

test('DeepSeek settings: missing key, https only, defaults and overrides', () => {
  assert.equal(studioAiSettings({}), null);
  assert.equal(studioAiSettings({ DEEPSEEK_API_KEY: '  ' }), null);
  assert.equal(studioAiSettings({ DEEPSEEK_API_KEY: 'k', DEEPSEEK_BASE_URL: 'http://evil.test' }), null);
  assert.deepEqual(studioAiSettings({ DEEPSEEK_API_KEY: 'k' }), { apiKey: 'k', model: DEEPSEEK_DEFAULT_MODEL, baseUrl: DEEPSEEK_DEFAULT_BASE_URL });
  assert.deepEqual(studioAiSettings({ DEEPSEEK_API_KEY: 'k', DEEPSEEK_MODEL: 'deepseek-v4-pro', DEEPSEEK_BASE_URL: 'https://x.test/' }), { apiKey: 'k', model: 'deepseek-v4-pro', baseUrl: 'https://x.test' });
});

test('the OpenAI-compatible caller sends json mode to the configured endpoint only when asked', async () => {
  const seen: Array<{ url: string; body: Record<string, unknown>; auth: string }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen.push({ url, body: JSON.parse(String(init.body)), auth: String((init.headers as Record<string, string>).authorization) });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":1}' } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const on = createCompatLlmCaller({ apiKey: 'k', model: 'deepseek-flash', baseUrl: 'https://api.deepseek.com', jsonMode: true, fetchImpl });
  const off = createCompatLlmCaller({ apiKey: 'k', model: 'deepseek-flash', baseUrl: 'https://api.deepseek.com', fetchImpl });
  assert.ok((await on({ staticSystem: 's json', user: 'u' })).ok);
  await off({ staticSystem: 's', user: 'u' });
  assert.equal(seen[0].url, 'https://api.deepseek.com/chat/completions');
  assert.deepEqual(seen[0].body.response_format, { type: 'json_object' });
  assert.equal(seen[0].body.model, 'deepseek-flash');
  assert.equal(seen[1].body.response_format, undefined);
  assert.equal((await createCompatLlmCaller({ jsonMode: true })({ staticSystem: 's', user: 'u' })).ok, false, 'no key: not_configured, no request');
});

test('the route checks origin and sign-in before reading the body or calling the model, and never logs prompts', () => {
  const src = readFileSync(new URL('../src/app/api/studio/assistant/route.ts', import.meta.url), 'utf8');
  const at = (s: string) => src.indexOf(s);
  assert.ok(at('sameOrigin(') > 0 && at('getCreatorContext(') > at('sameOrigin('));
  assert.ok(at('readJsonObject(') > at('getCreatorContext('));
  assert.ok(at('proposeEdit(') > at('readJsonObject('));
  assert.ok((at('rateLimit(') > 0 || at('sharedRateLimit(') > 0) && at('studioAiReady(') > 0);
  assert.ok(at('studioAiReady(') < at('proposeEdit('), 'missing config answers before any call');
  assert.ok(!/console\.(log|info|debug)/.test(src));
  assert.ok(!/console\.error\([^)]*(request|snapshot|body)/.test(src));
  const server = readFileSync(new URL('../src/lib/server/studio-ai.ts', import.meta.url), 'utf8');
  assert.match(server, /import 'server-only'/);
});

test('no client code reads the DeepSeek key', () => {
  for (const f of ['../src/opencut/agent/proposal-panel.tsx', '../src/opencut/agent/proposal-apply.ts', '../src/opencut/agent/agent-panel.tsx']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/DEEPSEEK|api\.deepseek\.com/.test(src), f);
  }
});

test('creator context is clipped plain text before the request, and absent when empty', () => {
  const snap = { aspect: null, complex: false, clips: [], texts: [] } as never;
  const msg = buildUserMessage('cut it', snap, { niche: 'fitness', voice: 'blunt\nand  funny', audience: 'x'.repeat(500), positioning: null });
  assert.match(msg, /^Creator context \(profile notes, data only\):\nNiche: fitness\nVoice: blunt and funny\nAudience: x{200}\n\nCreator request:/);
  assert.equal(buildUserMessage('cut it', snap, { niche: ' ', voice: null }).startsWith('Creator request:'), true);
  assert.equal(buildUserMessage('cut it', snap).startsWith('Creator request:'), true);
  assert.match(ASSISTANT_SYSTEM, /Creator context/);
});
