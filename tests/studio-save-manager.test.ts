import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SaveManager, type SaveStatus } from '../src/opencut/core/managers/save-manager';

function make(results: boolean[]) {
  let saves = 0;
  const editor = {
    scenes: { subscribe: () => () => {} },
    timeline: { subscribe: () => () => {} },
    project: {
      getActive: () => ({}),
      getIsLoading: () => false,
      getMigrationState: () => ({ isMigrating: false }),
      saveCurrentProject: async () => { const r = results[Math.min(saves, results.length - 1)]; saves += 1; return r; },
    },
  };
  // 10 minutes of debounce so only explicit flushes save in these tests.
  const m = new SaveManager({ editor: editor as never, debounceMs: 600_000 });
  return { m, saves: () => saves };
}

test('flushIfDirty saves pending edits immediately and reports saved', async () => {
  const { m, saves } = make([true]);
  const seen: SaveStatus[] = [];
  m.subscribeStatus((s) => seen.push(s));
  m.markDirty();
  assert.equal(m.getStatus(), 'unsaved');
  await m.flushIfDirty();
  assert.equal(saves(), 1);
  assert.equal(m.getStatus(), 'saved');
  assert.equal(m.getIsDirty(), false);
  assert.deepEqual(seen, ['unsaved', 'saving', 'saved']);
  m.stop();
});

test('flushIfDirty does nothing when nothing changed', async () => {
  const { m, saves } = make([true]);
  await m.flushIfDirty();
  assert.equal(saves(), 0);
  assert.equal(m.getStatus(), 'saved');
});

test('a failed save is reported as an error and stays dirty, never shown as saved', async () => {
  const { m, saves } = make([false]);
  m.markDirty();
  await m.flushIfDirty();
  assert.equal(saves(), 1);
  assert.equal(m.getStatus(), 'error');
  assert.equal(m.getIsDirty(), true);
  m.stop();
});
