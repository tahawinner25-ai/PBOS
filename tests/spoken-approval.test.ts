import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardsFor, spokenVerdict } from '../src/lib/agent/spoken-approval';

test('a short yes approves; anything longer is an ordinary request', () => {
  for (const s of ['approved', 'Approved!', 'yes approve it', 'go ahead', 'send it', 'ok do it please']) assert.deepEqual(spokenVerdict(s), { kind: 'approve', all: false }, s);
  assert.deepEqual(spokenVerdict('approve all'), { kind: 'approve', all: true });
  assert.deepEqual(spokenVerdict('deny'), { kind: 'deny', all: false });
  assert.deepEqual(spokenVerdict("don't send it"), { kind: 'deny', all: false });
  for (const s of ['yes', 'ok', 'approve the draft after you change the title', 'do not approve', 'is it approved?', 'not approved', 'write a script']) assert.equal(spokenVerdict(s), null, s);
});

test('without "all" only the newest reply’s cards are covered', () => {
  const messages = [{ role: 'agent', itemIds: ['old'] }, { role: 'agent', itemIds: ['a', 'b'] }, { role: 'user', itemIds: [] }];
  assert.deepEqual(cardsFor({ kind: 'approve', all: false }, ['old', 'a', 'b'], messages), ['a', 'b']);
  assert.deepEqual(cardsFor({ kind: 'approve', all: true }, ['old', 'a', 'b'], messages), ['old', 'a', 'b']);
  assert.deepEqual(cardsFor({ kind: 'approve', all: false }, [], messages), []);
});
