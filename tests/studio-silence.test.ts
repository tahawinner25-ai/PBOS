import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_OPERATIONS, PROPOSAL_VERSION, snapshotRevision, validateProposal, type EditSnapshot } from '../src/lib/studio/edit-proposal';
import { findSilences, silenceOperations } from '../src/lib/studio/silence';

const HOP = 0.05;
/** speech (loud) and quiet stretches, in seconds */
const env = (parts: Array<[number, number]>) => parts.flatMap(([secs, level]) => Array.from({ length: Math.round(secs / HOP) }, () => level));

test('finds silences of at least 0.8 s and keeps a breath of quiet on each side', () => {
  const e = env([[2, 0.3], [1.5, 0.001], [3, 0.3], [0.5, 0.001], [2, 0.3]]);
  const s = findSilences(e, HOP);
  assert.equal(s.length, 1, 'the 0.5 s pause is kept');
  assert.ok(Math.abs(s[0].start - 2.15) < 0.06 && Math.abs(s[0].end - 3.35) < 0.06, JSON.stringify(s));
});

test('a silent or empty recording is not treated as pauses to remove', () => {
  assert.deepEqual(findSilences(env([[10, 0]]), HOP), []);
  assert.deepEqual(findSilences([], HOP), []);
  assert.deepEqual(findSilences(env([[10, 0.3]]), HOP), []);
  assert.deepEqual(findSilences(env([[5, 0.3]]), 0), []);
});

test('silence operations validate: leading, trailing and middle silences, with consistent clip ids', () => {
  const snapshot: EditSnapshot = { aspect: '16:9', complex: false, texts: [], clips: [{ id: 'a', sourceDuration: 30, start: 0, end: 20, volume: 1 }, { id: 'b', sourceDuration: 10, start: 0, end: 10, volume: 1 }] };
  const plan = silenceOperations(snapshot.clips, {
    a: [{ start: 0, end: 1 }, { start: 5, end: 7 }, { start: 12, end: 14 }, { start: 19, end: 20 }],
    b: [{ start: 4, end: 6 }],
  });
  assert.equal(plan.found, 5);
  assert.equal(plan.handled, 5);
  const checked = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snapshot), summary: 's', operations: plan.operations }, snapshot);
  assert.ok(checked.ok, !checked.ok ? checked.error : '');
  if (!checked.ok) return;
  const total = checked.edit.clips.reduce((n, c) => n + (c.end - c.start), 0);
  assert.ok(Math.abs(total - (30 - plan.secondsRemoved)) < 0.01, `${total} vs ${30 - plan.secondsRemoved}`);
  assert.ok(Math.abs(plan.secondsRemoved - (1 + 2 + 2 + 1 + 2)) < 0.01);
  assert.deepEqual(checked.edit.clips.map((c) => [c.origin, c.start, c.end]), [['a', 1, 5], ['a', 7, 12], ['a', 14, 19], ['b', 0, 4], ['b', 6, 10]]);
});

test('never exceeds the operation budget and never removes a whole clip', () => {
  const snapshot: EditSnapshot = { aspect: null, complex: false, texts: [], clips: [{ id: 'a', sourceDuration: 200, start: 0, end: 200, volume: 1 }] };
  const many = Array.from({ length: 30 }, (_, i) => ({ start: 5 + i * 6, end: 7 + i * 6 }));
  const plan = silenceOperations(snapshot.clips, { a: many });
  assert.ok(plan.operations.length <= MAX_OPERATIONS);
  assert.ok(plan.handled < plan.found);
  assert.ok(validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snapshot), summary: 's', operations: plan.operations }, snapshot).ok);
  const whole = silenceOperations(snapshot.clips, { a: [{ start: 0, end: 200 }] });
  assert.equal(whole.operations.length, 0);
});
