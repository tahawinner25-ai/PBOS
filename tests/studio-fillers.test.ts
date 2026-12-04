import assert from 'node:assert/strict';
import test from 'node:test';
import { PROPOSAL_VERSION, snapshotRevision, validateProposal, type EditSnapshot } from '../src/lib/studio/edit-proposal';
import { findFillers, groupWords, toSourceRanges } from '../src/lib/studio/fillers';
import { isFillerRequest } from '../src/lib/studio/intents';
import { silenceOperations } from '../src/lib/studio/silence';

const words = [
  { text: 'So', start: 0, end: 0.3 }, { text: 'um,', start: 0.4, end: 0.8 }, { text: 'we', start: 0.9, end: 1.1 }, { text: 'Uh', start: 1.15, end: 1.5 },
  { text: 'uhm', start: 1.52, end: 1.9 }, { text: 'start', start: 2, end: 2.4 }, { text: 'umbrella', start: 2.5, end: 3 },
];

test('only filler sounds are found, never real words that start the same way', () => {
  const r = findFillers(words);
  assert.equal(r.length, 2, JSON.stringify(r));
  assert.ok(r[0].start < 0.4 && r[0].end > 0.8);
  assert.ok(r[1].start < 1.15 && r[1].end > 1.9, 'two touching fillers merge');
  assert.deepEqual(findFillers([{ text: 'um', start: 1, end: 1 }]), []);
});

test('timeline ranges map into the right clip, with source times', () => {
  const clips = [{ id: 'a', sourceDuration: 30, start: 10, end: 14, volume: 1 }, { id: 'b', sourceDuration: 30, start: 0, end: 6, volume: 1 }];
  const m = toSourceRanges([{ start: 1, end: 2 }, { start: 3.5, end: 4.5 }], clips);
  assert.deepEqual(m.a, [{ start: 11, end: 12 }, { start: 13.5, end: 14 }]);
  assert.deepEqual(m.b, [{ start: 0, end: 0.5 }]);
});

test('filler ranges become validated cut operations', () => {
  const clips = [{ id: 'a', sourceDuration: 30, start: 0, end: 10, volume: 1 }];
  const snapshot: EditSnapshot = { aspect: null, complex: false, texts: [], clips };
  const plan = silenceOperations(clips, toSourceRanges(findFillers(words), clips));
  assert.equal(plan.handled, 2);
  const checked = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snapshot), summary: 's', operations: plan.operations }, snapshot);
  assert.ok(checked.ok, !checked.ok ? checked.error : '');
});

test('words group into timed captions that never overlap', () => {
  const g = groupWords(words, 2);
  assert.equal(g.length, 4);
  assert.equal(g[0].text, 'So um,');
  assert.ok(g.every((c, i) => i === g.length - 1 || c.startTime + c.duration <= g[i + 1].startTime + 1e-9));
  assert.deepEqual(groupWords([], 3), []);
  assert.equal(groupWords(words, 0)[0].text, 'So', 'at least one word per caption');
});

test('filler requests are recognised', () => {
  assert.ok(isFillerRequest('remove the ums') && isFillerRequest('cut filler words') && isFillerRequest('get rid of the uhs'));
  assert.ok(!isFillerRequest('make it shorter') && !isFillerRequest('I said um'));
});
