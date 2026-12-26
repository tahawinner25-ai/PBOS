import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentSystem } from '../src/lib/agent/agent-prompt';
import { looksSecret, memoryBlock } from '../src/lib/agent/memory';
import { matchRows } from '../src/lib/agent/read-views';
import { runAgent, type RunInput } from '../src/lib/agent/runner';
import type { ToolLlmResult } from '../src/lib/agent/tool-llm';
import { toolByName } from '../src/lib/agent/tools/specs';
import { makeProfile } from './fixtures';

const ctx = { now: new Date('2026-12-01'), userNumbers: new Set<number>(), allowedNumbers: new Set<number>() };

test('remember needs approval and refuses anything that looks like a credential', () => {
  const spec = toolByName('remember')!;
  assert.equal(spec.tier, 'change');
  assert.ok(spec.parse({ note: 'Never post on Sundays' }, ctx).ok);
  assert.equal(spec.parse({ note: 'My password is hunter2' }, ctx).ok, false);
  assert.ok(looksSecret('key sk_live_abc'));
  assert.equal(memoryBlock([]), '');
  assert.match(agentSystem(makeProfile(), '2026-12-01', ['Never post on Sundays']), /Never post on Sundays/);
});

test('search matches every word, only in fields the model may see', () => {
  const rows = [{ id: 'a', brand: 'Northwind Audio', stage: 'negotiating', contact_email: 'secret@northwind.example', deliverables: ['two videos'] }, { id: 'b', brand: 'Orbit Coffee', stage: 'paid' }];
  const view = { now: new Date('2026-12-01'), dealBrands: new Map<string, string>() };
  assert.deepEqual(matchRows('deals', rows, 'northwind videos', view).map((r) => r.id), ['a']);
  assert.equal(matchRows('deals', rows, 'secret@northwind', view).length, 0);
});

const say = (text: string): ToolLlmResult => ({ ok: true, stopReason: 'end_turn', content: [{ type: 'text', text }] });
const input = (replies: ToolLlmResult[]): RunInput => {
  let i = 0;
  return { llm: async () => replies[Math.min(i++, replies.length - 1)], system: 's', tools: [], history: [], message: 'how am I doing', runId: 'r', store: { record: async () => null }, now: () => 0, dataNumbers: new Set<number>() };
};

test('a reply that fails the check is rewritten once, and replaced if it still fails', async () => {
  const fixed = await runAgent(input([say('You got 9999 views.'), say('I have no view figures for you yet.')]));
  assert.ok(fixed.ok && fixed.reply === 'I have no view figures for you yet.' && fixed.notice === null && fixed.steps === 2);
  const stubborn = await runAgent(input([say('You got 9999 views.')]));
  assert.ok(stubborn.ok && stubborn.notice && stubborn.steps === 2);
});
