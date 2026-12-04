import assert from 'node:assert/strict';
import test from 'node:test';
import { PROPOSAL_VERSION, type EditProposal } from '../src/lib/studio/edit-proposal';
import type { HostClip, HostText, StudioHost, Aspect } from '../src/opencut/agent/host-types';
import { applyProposal, readTimelineView } from '../src/opencut/agent/proposal-apply';

function fakeHost(opts: { failReplace?: boolean; failText?: boolean } = {}) {
  const state = { clips: [{ assetId: 'm0', start: 0, end: 10, volume: 1 }, { assetId: 'm1', start: 2, end: 8, volume: 1 }] as HostClip[], texts: [] as HostText[], aspect: '16:9' as Aspect };
  const history: string[] = [];
  let depth = 0;
  let undos = 0;
  const snap = () => JSON.stringify(state);
  const restore = (s: string) => Object.assign(state, JSON.parse(s));
  const host = {
    readTimeline: () => ({ aspect: state.aspect, complex: false, clips: state.clips.map((c, i) => ({ id: `c${i}`, assetId: c.assetId, name: `secret${i}.mp4`, sourceDuration: 30, start: c.start, end: c.end, volume: c.volume ?? 1 })), texts: state.texts.map((t) => ({ text: t.text, start: t.start, end: t.end })) }),
    async replaceClips(c: HostClip[]) { if (opts.failReplace) { state.clips = []; throw new Error('boom'); } state.clips = c; state.aspect = '16:9'; return 0; },
    async addTexts(t: HostText[]) { if (opts.failText) throw new Error('boom'); state.texts = t; },
    async setAspect(a: Aspect) { state.aspect = a; },
    async group(run: () => Promise<unknown>) { if (depth++ === 0) history.push(snap()); try { return await run(); } finally { depth--; } },
    seek() {},
    undo() { undos++; const p = history.pop(); if (p) restore(p); },
  } as unknown as StudioHost;
  return { host, state, undos: () => undos, history };
}
const make = (host: StudioHost, operations: EditProposal['operations']): EditProposal => {
  // build a proposal the way the server would, against the live snapshot
  const { snapshot } = readTimelineView(host);
  return { version: PROPOSAL_VERSION, revision: revisionOf(snapshot), summary: 's', operations };
};
import { snapshotRevision } from '../src/lib/studio/edit-proposal';
const revisionOf = snapshotRevision;

test('a valid proposal is applied as one undo step and rebuilds the clips, frame and captions', async () => {
  const { host, state, history } = fakeHost();
  const r = await applyProposal(host, make(host, [
    { op: 'trim_clip', clipId: 'c0', start: 1, end: 5 },
    { op: 'set_aspect', aspect: '9:16' },
    { op: 'add_text', text: 'Hi', start: 0, end: 2, position: 'bottom', size: 'medium', color: 'white', box: false },
  ]));
  assert.ok(r.ok, !r.ok ? r.error : '');
  assert.deepEqual(state.clips[0], { assetId: 'm0', start: 1, end: 5, volume: 1 });
  assert.equal(state.aspect, '9:16');
  assert.equal(state.texts[0].text, 'Hi');
  assert.equal(history.length, 1, 'one undo step');
  assert.match(r.ok ? r.message : '', /Nothing was exported or saved/);
});

test('a stale proposal is rejected and the timeline is untouched', async () => {
  const { host, state, history } = fakeHost();
  const p = make(host, [{ op: 'set_aspect', aspect: '1:1' }]);
  state.clips[0].end = 9; // the creator edited in the meantime
  const before = JSON.stringify(state);
  const r = await applyProposal(host, p);
  assert.ok(!r.ok && r.stale);
  assert.equal(JSON.stringify(state), before);
  assert.equal(history.length, 0);
});

test('an invalid or forged proposal changes nothing', async () => {
  const { host, state } = fakeHost();
  const before = JSON.stringify(state);
  const base = make(host, []);
  for (const operations of [[{ op: 'trim_clip', clipId: 'nope', start: 0, end: 1 }], [{ op: 'run_ffmpeg' }], []] as unknown as EditProposal['operations'][]) {
    const r = await applyProposal(host, { ...base, operations });
    assert.equal(r.ok, false);
  }
  assert.equal(JSON.stringify(state), before);
});

test('if the editor fails part-way the single step is undone and the timeline is as it was', async () => {
  for (const opts of [{ failReplace: true }, { failText: true }]) {
    const { host, state, undos } = fakeHost(opts);
    const before = JSON.stringify(state);
    const r = await applyProposal(host, make(host, [
      { op: 'trim_clip', clipId: 'c0', start: 1, end: 5 },
      { op: 'add_text', text: 'Hi', start: 0, end: 2, position: 'bottom', size: 'medium', color: 'white', box: false },
    ]));
    assert.ok(!r.ok && !r.stale);
    assert.equal(undos(), 1);
    assert.equal(JSON.stringify(state), before);
  }
});

test('readTimelineView never exposes file names to the snapshot sent to the model', () => {
  const { host } = fakeHost();
  const v = readTimelineView(host);
  assert.ok(!JSON.stringify(v.snapshot).includes('secret'));
  assert.deepEqual(v.names, ['secret0.mp4', 'secret1.mp4']);
});
