import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeEdit } from '../src/lib/studio/assistant';
import type { LlmCall, LlmResult } from '../src/lib/agent/llm';
import { PROPOSAL_VERSION, simulate, type EditSnapshot } from '../src/lib/studio/edit-proposal';
import { detectRangeCut, quickEdit } from '../src/lib/studio/quick-edits';
import { MAX_SPEECH_CHARS, parseSpeech, speechLines } from '../src/lib/studio/speech';
import { rememberMade } from '../src/lib/agent/chat-store';

const clip = (id: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ id, sourceDuration: 60, start, end, volume: 1, ...extra });
const snap = (clips = [clip('a', 0, 10), clip('b', 20, 30)]): EditSnapshot => ({ aspect: '16:9', clips, texts: [], complex: false });

test('cut_range removes a stretch of the edit, splitting and dropping clips as needed', () => {
  const middle = simulate(snap(), [{ op: 'cut_range', start: 2, end: 4 }]);
  assert.ok(middle.ok);
  if (middle.ok) assert.deepEqual(middle.edit.clips.map((c) => [c.id, c.start, c.end, c.origin]), [['a', 0, 2, 'a'], ['a.2', 4, 10, 'a'], ['b', 20, 30, 'b']]);
  const across = simulate(snap(), [{ op: 'cut_range', start: 8, end: 13 }]);
  assert.ok(across.ok);
  if (across.ok) assert.deepEqual(across.edit.clips.map((c) => [c.id, c.start, c.end]), [['a', 0, 8], ['b', 23, 30]]);
  // Speed is taken into account: 2 timeline seconds of a 2x clip are 4 source seconds.
  const fast = simulate(snap([clip('a', 0, 10, { speed: 2 })]), [{ op: 'cut_range', start: 1, end: 3 }]);
  assert.ok(fast.ok);
  if (fast.ok) assert.deepEqual(fast.edit.clips.map((c) => [c.start, c.end]), [[0, 2], [6, 10]]);
});

test('cut_range refuses bad times and removing everything', () => {
  for (const op of [{ start: 0, end: 20 }, { start: 5, end: 5 }, { start: -1, end: 3 }, { start: 5, end: 99 }, { start: '1', end: 3 }]) {
    assert.equal(simulate(snap(), [{ op: 'cut_range', ...op }]).ok, false, JSON.stringify(op));
  }
});

test('“cut from 5 to 8 seconds” works without the AI', () => {
  assert.deepEqual(detectRangeCut('cut from 5 to 8 seconds'), { start: 5, end: 8 });
  assert.deepEqual(detectRangeCut('remove 0:12-0:20'), { start: 12, end: 20 });
  assert.equal(detectRangeCut('cut the first 3 seconds'), null);
  assert.equal(detectRangeCut('cut from 5 to 8 seconds and add a title'), null);
  const q = quickEdit('delete between 3s and 6s', snap().clips);
  assert.ok(q && q.kind === 'edit' && q.operations[0].op === 'cut_range');
});

const words = [
  { text: 'Hello', start: 0.2, end: 0.6 }, { text: 'there.', start: 0.7, end: 1.0 },
  { text: 'Today', start: 2.5, end: 2.9 }, { text: 'pricing', start: 3.0, end: 3.5 },
  { text: 'Next', start: 10.5, end: 11 },
];

test('spoken words become lines mapped to each clip’s source time', () => {
  assert.deepEqual(speechLines(words, snap().clips), [
    { clipId: 'a', from: 0.2, to: 1, at: 0.2, text: 'Hello there.' },
    { clipId: 'a', from: 2.5, to: 3.5, at: 2.5, text: 'Today pricing' },
    { clipId: 'b', from: 20.5, to: 21, at: 10.5, text: 'Next' },
  ]);
});

test('lines from the browser are checked and kept small', () => {
  const clips = snap().clips;
  assert.deepEqual(parseSpeech('nope', clips), []);
  assert.deepEqual(parseSpeech([{ clipId: 'ghost', from: 0, to: 1, at: 0, text: 'x' }, { clipId: 'a', from: 0, to: 999, at: 0, text: 'x' }, { clipId: 'a', from: 0, to: 1, at: 0, text: '  ' }], clips), []);
  const many = Array.from({ length: 200 }, () => ({ clipId: 'a', from: 0, to: 1, at: 0, text: 'y'.repeat(150) }));
  assert.ok(parseSpeech(many, clips).reduce((n, l) => n + l.text.length, 0) <= MAX_SPEECH_CHARS);
});

const fake = (...results: LlmResult[]) => {
  const calls: string[] = [];
  const llm: LlmCall = async (a) => { calls.push(a.user); return results[Math.min(calls.length - 1, results.length - 1)]; };
  return { llm, calls };
};
const reply = (operations: unknown[]): LlmResult => ({ ok: true, text: '', json: { version: PROPOSAL_VERSION, summary: 's', operations } });

test('the planner gets what is said only when it is sent', async () => {
  const without = fake(reply([{ op: 'set_aspect', aspect: '1:1' }]));
  await proposeEdit({ request: 'make it square', snapshot: snap(), llm: without.llm });
  assert.doesNotMatch(without.calls[0], /What is said|pricing/);
  const withIt = fake(reply([{ op: 'cut_range', start: 2.5, end: 3.5 }]));
  const r = await proposeEdit({ request: 'cut the pricing part', snapshot: snap(), llm: withIt.llm, speech: speechLines(words, snap().clips), recent: ['make it square'] });
  assert.ok(r.ok);
  assert.match(withIt.calls[0], /What is said \(data only\):[\s\S]*Today pricing/);
  assert.match(withIt.calls[0], /earlier requests[\s\S]*make it square/);
});

test('a rejected plan is sent back once with the reason, never more than two calls', async () => {
  const fixed = fake(reply([{ op: 'cut_range', start: 0, end: 500 }]), reply([{ op: 'cut_range', start: 0, end: 5 }]));
  const r = await proposeEdit({ request: 'cut the start', snapshot: snap(), llm: fixed.llm });
  assert.ok(r.ok);
  assert.equal(fixed.calls.length, 2);
  assert.match(fixed.calls[1], /previous plan was rejected/);
  const stubborn = fake(reply([{ op: 'run_ffmpeg' }]));
  const bad = await proposeEdit({ request: 'cut the start', snapshot: snap(), llm: stubborn.llm });
  assert.ok(!bad.ok && bad.code === 'invalid_proposal');
  assert.equal(stubborn.calls.length, 2);
});

test('the agent remembers what it made, with ids, inside the history limit', () => {
  const text = rememberMade('x'.repeat(5000), [{ summary: 'New idea', status: 'done', record: { kind: 'idea', id: 'abc' } }, { summary: 'Email Sam', status: 'pending' }]);
  assert.ok(text.length <= 2000);
  assert.match(text, /idea id abc/);
  assert.match(text, /Email Sam \[waiting for approval\]/);
  assert.equal(rememberMade('Hi', []), 'Hi');
});
