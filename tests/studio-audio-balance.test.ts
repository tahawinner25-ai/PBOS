import assert from 'node:assert/strict';
import test from 'node:test';
import { PROPOSAL_VERSION, snapshotRevision, validateProposal, type EditSnapshot } from '../src/lib/studio/edit-proposal';
import { balanceOperations, loudnessOf } from '../src/lib/studio/audio-balance';
import { detectFade, detectZoom, isBalanceRequest } from '../src/lib/studio/intents';

const clip = (id: string, volume = 1) => ({ id, sourceDuration: 20, start: 0, end: 10, volume });

test('loudness ignores brief peaks and handles empty input', () => {
  assert.equal(loudnessOf([]), 0);
  const env = [...Array.from({ length: 95 }, () => 0.1), ...Array.from({ length: 5 }, () => 0.9)];
  assert.ok(Math.abs(loudnessOf(env) - 0.1) < 1e-9);
});

test('quiet and loud clips are pulled towards the middle one, within the allowed volume range', () => {
  const snapshot: EditSnapshot = { aspect: null, complex: false, texts: [], clips: [clip('a'), clip('b'), clip('c')] };
  const plan = balanceOperations(snapshot.clips, { a: 0.05, b: 0.1, c: 0.3 });
  const byId = Object.fromEntries(plan.operations.map((o) => [(o as { clipId: string }).clipId, (o as { volume: number }).volume]));
  assert.equal(byId.b, undefined, 'the middle clip is already on target');
  assert.ok(byId.a > 1 && byId.a <= 2);
  assert.ok(byId.c < 1 && byId.c >= 0.25);
  const checked = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snapshot), summary: 's', operations: plan.operations }, snapshot);
  assert.ok(checked.ok, !checked.ok ? checked.error : '');
});

test('muted, silent or unreadable clips are left alone and a balanced edit proposes nothing', () => {
  const clips = [clip('a', 0), clip('b'), clip('c')];
  const plan = balanceOperations(clips, { a: 0.2, b: 0.1 });
  assert.equal(plan.skipped, 2);
  assert.ok(!plan.operations.some((o) => (o as { clipId: string }).clipId === 'a'));
  assert.equal(balanceOperations([clip('a'), clip('b')], { a: 0.1, b: 0.1 }).operations.length, 0);
  assert.equal(balanceOperations([clip('a')], {}).operations.length, 0);
});

test('fade, zoom and balance requests are recognised', () => {
  assert.deepEqual(detectFade('add fades'), { fadeIn: true, fadeOut: true });
  assert.deepEqual(detectFade('fade in'), { fadeIn: true, fadeOut: false });
  assert.deepEqual(detectFade('fade it out at the end'), { fadeIn: false, fadeOut: true });
  assert.equal(detectFade('make it shorter'), null);
  assert.equal(detectZoom('slow zoom in'), 1.15);
  assert.equal(detectZoom('a subtle zoom'), 1.08);
  assert.equal(detectZoom('dramatic punch in'), 1.3);
  assert.equal(detectZoom('zoom out'), null);
  assert.equal(detectZoom('make it shorter'), null);
  assert.ok(isBalanceRequest('balance the audio') && isBalanceRequest('even out the volume') && isBalanceRequest('normalize the sound'));
  assert.ok(!isBalanceRequest('make it louder') && !isBalanceRequest('balance the colours'));
});
