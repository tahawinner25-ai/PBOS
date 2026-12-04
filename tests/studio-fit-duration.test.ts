import assert from 'node:assert/strict';
import test from 'node:test';
import { PROPOSAL_VERSION, snapshotRevision, validateProposal, type EditSnapshot } from '../src/lib/studio/edit-proposal';
import { fitToDuration } from '../src/lib/studio/fit-duration';
import { detectTargetDuration } from '../src/lib/studio/intents';

const clip = (id: string, start: number, end: number) => ({ id, sourceDuration: 60, start, end, volume: 1 });

test('drops whole tail clips first, then trims evenly', () => {
  const clips = [clip('a', 0, 10), clip('b', 0, 10), clip('c', 0, 10)];
  const p = fitToDuration(clips, 25);
  assert.equal(p.removed, 0);
  assert.equal(p.trimmed, 3);
  assert.ok(Math.abs(p.after - 25) < 0.01);
  const q = fitToDuration(clips, 12);
  assert.equal(q.removed, 1);
  assert.ok(Math.abs(q.after - 12) < 0.01, String(q.after));
});

test('never empties the timeline and ignores targets that already fit', () => {
  const clips = [clip('a', 0, 10)];
  assert.equal(fitToDuration(clips, 30).operations.length, 0);
  const p = fitToDuration(clips, 2);
  assert.equal(p.removed, 0);
  assert.equal(p.operations.length, 1);
  assert.deepEqual(fitToDuration([], 5).operations, []);
});

test('plans validate', () => {
  const clips = [clip('a', 0, 10), clip('b', 5, 15), clip('c', 0, 4)];
  const snapshot: EditSnapshot = { aspect: null, complex: false, texts: [], clips };
  const plan = fitToDuration(clips, 9);
  const checked = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snapshot), summary: 's', operations: plan.operations }, snapshot);
  assert.ok(checked.ok, !checked.ok ? checked.error : '');
});

test('target durations are read from requests', () => {
  assert.equal(detectTargetDuration('make it 30 seconds'), 30);
  assert.equal(detectTargetDuration('cut it down to 15s'), 15);
  assert.equal(detectTargetDuration('shorten to 1 minute'), 60);
  assert.equal(detectTargetDuration('add 5 seconds of zoom'), null);
  assert.equal(detectTargetDuration('make it cinematic'), null);
});
