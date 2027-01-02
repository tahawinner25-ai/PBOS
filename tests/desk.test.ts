import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attentionItems } from '../src/lib/desk';

const now = new Date('2027-01-15T10:00:00Z');
const sponsor = { id: 's1', brand: 'Acme', stage: 'negotiating', value: 500, due: null, stageSince: '2027-01-06T00:00:00Z' };

test('flags are phrased as outcomes, most urgent first, and only from the data', () => {
  assert.deepEqual(attentionItems({ now, sponsors: [], connections: [], failedPosts: 0 }), []);
  assert.equal(attentionItems({ now, sponsors: [sponsor], connections: [], failedPosts: 0 })[0].headline, 'Acme has gone quiet for 9 days');
  const all = attentionItems({ now, sponsors: [{ ...sponsor, due: '2027-01-12' }], connections: [{ platform: 'gmail', status: 'needs_reauth', name: null }], failedPosts: 1 });
  assert.deepEqual(all.map((a) => a.key), ['failed', 'reauth-gmail', 'due-s1']);
  assert.equal(all[2].headline, 'Acme is 3 days past its deadline');
  assert.deepEqual(attentionItems({ now, sponsors: [{ ...sponsor, stage: 'paid', due: '2027-01-01' }], connections: [], failedPosts: 0 }), []);
});
