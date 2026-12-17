import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectClipWish, findHighlights, isClipRequest, keepWindowOperations, splitSentences, wantsVertical, DEFAULT_WISH } from '../src/lib/studio/clip-finder';
import type { Word } from '../src/lib/studio/fillers';

/** Builds words at a steady pace: each sentence is a list of words, with a pause after it. */
function speak(sentences: string[], { wps = 2.5, pause = 0.5, from = 0 }: { wps?: number; pause?: number; from?: number } = {}): Word[] {
  const out: Word[] = [];
  let t = from;
  for (const s of sentences) {
    for (const w of s.split(' ')) { out.push({ text: w, start: t, end: t + 1 / wps - 0.05 }); t += 1 / wps; }
    t += pause;
  }
  return out;
}

const filler = (n: number) => Array.from({ length: n }, (_, i) => `This is a calm ordinary sentence number ${i} about nothing special.`);

test('sentences split on punctuation and on long pauses', () => {
  const w = speak(['Hello there my friend.', 'Second one here']);
  assert.equal(splitSentences(w).length, 2);
});

test('a clip starts and ends on sentence edges and respects the length wish', () => {
  const words = speak(filler(30));
  const hs = findHighlights(words, DEFAULT_WISH, words[words.length - 1].end);
  assert.ok(hs.length >= 1);
  for (const h of hs) {
    const d = h.end - h.start;
    assert.ok(d >= DEFAULT_WISH.minSeconds - 0.5 && d <= DEFAULT_WISH.maxSeconds + 0.5, `${d}`);
  }
});

test('the strong hook is ranked above flat talk', () => {
  const lines = [...filler(8), 'Why do most creators quit in the first three months?', 'Because they never plan the second video before posting the first one.', 'Here is the rule that fixed it for me.', 'Plan three videos ahead and always post on the same day each week.', 'That one change doubled my views in a month.', ...filler(8)];
  const words = speak(lines);
  const hs = findHighlights(words, { count: 1, minSeconds: 15, maxSeconds: 40 }, words[words.length - 1].end);
  assert.equal(hs.length, 1);
  assert.match(hs[0].hook, /^Why do most creators quit/);
  assert.ok(hs[0].reasons.includes('opens with a question'));
});

test('clips never overlap and are limited to the count', () => {
  const words = speak(filler(60));
  const hs = findHighlights(words, { count: 3, minSeconds: 15, maxSeconds: 30 }, words[words.length - 1].end);
  assert.ok(hs.length <= 3);
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) assert.ok(hs[i].end <= hs[j].start || hs[j].end <= hs[i].start);
});

test('no speech or too little speech gives no clips', () => {
  assert.deepEqual(findHighlights([], DEFAULT_WISH, 100), []);
  const short = speak(['Only one short line.']);
  assert.deepEqual(findHighlights(short, DEFAULT_WISH, 10), []);
});

test('requests are recognised without catching ordinary clip edits', () => {
  for (const t of ['find the best clips', 'make 3 shorts from this', 'pull the viral moments', 'clip this video', 'what are the best moments?']) assert.ok(isClipRequest(t), t);
  for (const t of ['remove clip 2', 'mute clip 1', 'trim the clip', 'speed up clip 3', 'make it 30 seconds']) assert.ok(!isClipRequest(t), t);
});

test('count, length and vertical are read from the request', () => {
  assert.equal(detectClipWish('give me 5 shorts').count, 5);
  assert.equal(detectClipWish('make two clips').count, 2);
  const w = detectClipWish('find 3 clips of 30 seconds');
  assert.ok(w.maxSeconds > 30 && w.maxSeconds < 40 && w.minSeconds >= 15);
  assert.deepEqual(detectClipWish('best clips'), DEFAULT_WISH);
  assert.ok(wantsVertical('make shorts') && wantsVertical('a reel') && !wantsVertical('find clips'));
});

test('keeping a window trims the edges, drops clips outside, and can make it vertical', () => {
  const clips = [
    { id: 'a', sourceDuration: 100, start: 0, end: 40, volume: 1 },
    { id: 'b', sourceDuration: 100, start: 0, end: 40, volume: 1 },
    { id: 'c', sourceDuration: 100, start: 10, end: 50, volume: 1 },
  ];
  // timeline: a 0-40, b 40-80, c 80-120. Keep 30-95: tail of a, all of b, head of c.
  const ops = keepWindowOperations(clips, { start: 30, end: 95 }, '9:16')!;
  assert.deepEqual(ops[0], { op: 'trim_clip', clipId: 'a', start: 30, end: 40 });
  assert.deepEqual(ops[1], { op: 'trim_clip', clipId: 'c', start: 10, end: 25 });
  assert.deepEqual(ops[2], { op: 'set_aspect', aspect: '9:16' });
  const only = keepWindowOperations(clips, { start: 45, end: 60 })!;
  assert.deepEqual(only.filter((o) => o.op === 'remove_clip').map((o) => (o as { clipId: string }).clipId), ['a', 'c']);
  assert.deepEqual(only.find((o) => o.op === 'trim_clip'), { op: 'trim_clip', clipId: 'b', start: 5, end: 20 });
  assert.equal(keepWindowOperations(clips, { start: 500, end: 600 }), null);
});

test('reelOperations joins several moments of one long clip into one validated reel', async () => {
  const { reelOperations } = await import('../src/lib/studio/clip-finder');
  const { snapshotRevision, validateProposal, PROPOSAL_VERSION } = await import('../src/lib/studio/edit-proposal');
  const snap = { aspect: '16:9' as const, complex: false, texts: [], clips: [{ id: 'x', sourceDuration: 600, start: 0, end: 600, volume: 1 }] };
  const windows = [{ start: 100, end: 130 }, { start: 300, end: 340 }, { start: 450, end: 480 }];
  const ops = reelOperations(snap.clips, windows, '9:16');
  assert.ok(ops);
  const r = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snap), summary: 'Reel', operations: ops }, snap);
  assert.equal(r.ok, true, r.ok ? '' : r.error);
  if (r.ok) {
    assert.equal(r.edit.clips.length, 3);
    assert.equal(Math.round(r.edit.seconds), 100);
    assert.deepEqual(r.edit.clips.map((c) => [c.start, c.end]), [[100, 130], [300, 340], [450, 480]]);
    assert.equal(r.edit.aspect, '9:16');
  }
  assert.equal(reelOperations([...snap.clips, { ...snap.clips[0], id: 'y' }], windows), null);
  assert.equal(reelOperations(snap.clips, [windows[0]]), null);
});

test('sceneTransitionOps splits at measured scene changes and dips at every seam', async () => {
  const { sceneTransitionOps, isSceneTransitionRequest } = await import('../src/lib/studio/clip-finder');
  const { snapshotRevision, validateProposal, PROPOSAL_VERSION } = await import('../src/lib/studio/edit-proposal');
  const snap = { aspect: '9:16' as const, complex: false, texts: [], clips: [{ id: 'a', sourceDuration: 60, start: 0, end: 30, volume: 1 }, { id: 'b', sourceDuration: 40, start: 5, end: 25, volume: 1 }] };
  const res = sceneTransitionOps(snap.clips, { a: [{ t: 10, strength: 0.9 }, { t: 10.5, strength: 0.4 }, { t: 20, strength: 0.7 }, { t: 0.3, strength: 1 }], b: [{ t: 15, strength: 0.5 }] });
  assert.ok(res);
  assert.equal(res.scenes, 3);
  const r = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(snap), summary: 's', operations: res.operations }, snap);
  assert.equal(r.ok, true, r.ok ? '' : r.error);
  if (r.ok) assert.equal(r.edit.clips.length, 5);
  assert.equal(sceneTransitionOps(snap.clips, {})?.operations.length, 1);
  assert.equal(sceneTransitionOps([snap.clips[0]], {}), null);
  assert.equal(isSceneTransitionRequest('add transitions at the scene changes'), true);
  assert.equal(isSceneTransitionRequest('fade in and out'), false);
});
