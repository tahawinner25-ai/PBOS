import assert from 'node:assert/strict';
import test from 'node:test';
import { PROPOSAL_VERSION, snapshotRevision } from '../src/lib/studio/edit-proposal';
import type { StudioHost } from '../src/opencut/agent/host-types';
import { requestProposal } from '../src/opencut/agent/proposal-client';

const host = (over: { complex?: boolean; clips?: number } = {}) => ({
  readTimeline: () => ({
    aspect: '16:9', complex: over.complex ?? false, texts: [],
    clips: Array.from({ length: over.clips ?? 1 }, (_, i) => ({ id: `c${i}`, assetId: `m${i}`, name: `secret${i}.mp4`, sourceDuration: 20, start: 0, end: 10, volume: 1 })),
  }),
}) as unknown as StudioHost;
const snap = { aspect: '16:9', complex: false, clips: [{ id: 'c0', sourceDuration: 20, start: 0, end: 10, volume: 1 }], texts: [] };

function withFetch(fn: typeof fetch, run: () => Promise<void>) {
  const old = globalThis.fetch;
  globalThis.fetch = fn;
  return run().finally(() => { globalThis.fetch = old; });
}
const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test('an empty or complex timeline never calls the server', async () => {
  let calls = 0;
  await withFetch((async () => { calls++; return new Response('{}'); }) as unknown as typeof fetch, async () => {
    assert.equal((await requestProposal(host({ clips: 0 }), 'shorter please')).ok, false);
    assert.equal((await requestProposal(host({ complex: true }), 'shorter please')).ok, false);
  });
  assert.equal(calls, 0);
});

test('sends only the request and numbers, then re-validates the proposal against the live timeline', async () => {
  let sent = '';
  const proposal = { version: PROPOSAL_VERSION, revision: snapshotRevision(snap as never), summary: 'Square.', operations: [{ op: 'set_aspect', aspect: '1:1' }] };
  await withFetch((async (_u: string, init: RequestInit) => { sent = String(init.body); return new Response(JSON.stringify({ proposal })); }) as unknown as typeof fetch, async () => {
    const r = await requestProposal(host(), 'make it square');
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.shown.lines.length, 1);
  });
  assert.ok(!sent.includes('secret0'), 'no file names');
  assert.match(sent, /make it square/);
  // a forged or stale answer is refused in the browser
  await withFetch(reply(200, { proposal: { ...proposal, revision: 'forged' } }), async () => {
    assert.equal((await requestProposal(host(), 'make it square')).ok, false);
  });
});

test('server errors keep their code so the chat can fall back when the AI is not set up', async () => {
  await withFetch(reply(503, { error: 'not set up', code: 'ai_unavailable' }), async () => {
    const r = await requestProposal(host(), 'shorter please');
    assert.ok(!r.ok && r.code === 'ai_unavailable');
  });
  await withFetch((async () => { throw new TypeError('offline'); }) as unknown as typeof fetch, async () => {
    const r = await requestProposal(host(), 'shorter please');
    assert.ok(!r.ok && r.code === 'network');
  });
});
