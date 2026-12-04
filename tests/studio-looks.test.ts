import assert from 'node:assert/strict';
import test from 'node:test';
import { LOOKS, LOOK_IDS, isLookId, lookFilter } from '../src/lib/studio/looks';
import { SetLookCommand, currentLookFilter, getLook } from '../src/opencut/look/look-store';

test('every look is a plain list of safe filter functions', () => {
  for (const id of LOOK_IDS) {
    assert.ok(/^([a-z-]+\([0-9.\-]+(deg)?\)\s?)+$/.test(LOOKS[id].filter), `${id}: ${LOOKS[id].filter}`);
    assert.ok(!/url|var|expression|;/.test(LOOKS[id].filter));
  }
  assert.equal(lookFilter(null), 'none');
  assert.equal(lookFilter('warm'), LOOKS.warm.filter);
  assert.equal(lookFilter('url(evil)' as never), 'none');
  assert.ok(isLookId('vivid') && !isLookId('nope'));
});

test('setting a look is an undoable command', () => {
  assert.equal(getLook(), null);
  const a = new SetLookCommand('warm');
  a.execute();
  assert.equal(getLook(), 'warm');
  assert.equal(currentLookFilter(), LOOKS.warm.filter);
  const b = new SetLookCommand('cool');
  b.execute();
  b.undo();
  assert.equal(getLook(), 'warm');
  a.undo();
  assert.equal(getLook(), null);
  assert.equal(currentLookFilter(), 'none');
  a.redo();
  assert.equal(getLook(), 'warm');
  a.undo();
});
