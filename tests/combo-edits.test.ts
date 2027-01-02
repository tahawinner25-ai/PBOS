import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comboEdit, splitSteps } from '../src/lib/studio/combo-edits';
import type { SnapshotClip } from '../src/lib/studio/edit-proposal';

const clips = [{ id: 'a', start: 0, end: 5 }, { id: 'b', start: 0, end: 5 }] as unknown as SnapshotClip[];

test('several plain steps become one plan', () => {
  const plan = comboEdit('make it vertical, cinematic and fade in and out', clips);
  assert.ok(plan);
  assert.deepEqual([...new Set(plan.operations.map((o) => o.op))].sort(), ['fade_clip', 'set_aspect', 'set_look']);
  assert.ok(comboEdit('make it a short', clips));
  assert.deepEqual(splitSteps('black and white and fade in and out'), ['black&white', 'fade in and out']);
});

test('nothing is half done: one unknown part means no plan', () => {
  assert.equal(comboEdit('make it vertical and write me a poem', clips), null);
  assert.equal(comboEdit('make it vertical', clips), null);
  assert.equal(comboEdit('make it vertical and cinematic', []), null);
});
