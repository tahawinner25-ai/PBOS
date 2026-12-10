import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Analysis } from '../src/opencut/agent/brain';
import type { LookId } from '../src/lib/studio/looks';
import type { Aspect, HostAsset, HostClip, HostText, StudioHost } from '../src/opencut/agent/host-types';
import { applyStudioPlan } from '../src/opencut/agent/plan-bridge';
import { createStudioAgent } from '../src/opencut/agent/studio-agent';
import type { StudioPlan } from '../src/lib/studio/types';

/** A fake editor: records what the agent does, and has real undo through snapshots. */
function fakeHost() {
  const state = { sequence: [] as HostClip[], texts: [] as HostText[], aspect: '16:9' as Aspect, played: false, exported: 0, seek: -1, look: null as LookId | null };
  let history: string[] = [];
  let future: string[] = [];
  let depth = 0;
  const snap = () => JSON.stringify({ s: state.sequence, t: state.texts, a: state.aspect });
  const push = () => { if (!depth) { history.push(snap()); future = []; } };
  const assets: HostAsset[] = [];
  let exportOpen = true;
  const host: StudioHost = {
    async importFile(file) { const a: HostAsset = { id: `m${assets.length}`, name: file.name, kind: 'video', duration: 9, file }; assets.push(a); return a; },
    assets: () => assets,
    readTimeline() {
      const clips = state.sequence.map((c, i) => ({ id: `c${i}`, assetId: c.assetId, name: c.assetId, sourceDuration: 9, start: c.start, end: c.end, volume: c.volume ?? 1 }));
      return { aspect: state.aspect, clips, texts: state.texts.map((t) => ({ text: t.text, start: t.start, end: t.end })), complex: false, look: state.look };
    },
    async replaceClips(clips) { push(); state.sequence = clips; state.aspect = '16:9'; return clips.reduce((n, c) => n + (c.end - c.start), 0); },
    async buildSequence(clips) { push(); state.sequence = clips; state.aspect = '16:9'; /* like OpenCut: the first clip resets the canvas */ return clips.reduce((n, c) => n + (c.end - c.start), 0); },
    async addTexts(t) { push(); state.texts = t; },
    async addEffect() { return true; },
    async addSound(a) { return { ok: true, name: a.query, seconds: 1 }; },
    setAspect(a) { state.aspect = a; },
    setLook(l) { state.look = l; },
    async speechCaptions() { return 0; },
    async speechWords() { return []; },
    timelineSeconds: () => state.sequence.reduce((n, c) => n + (c.end - c.start), 0),
    async group(run) { if (depth++ === 0) history.push(snap()); try { return await run(); } finally { depth--; } },
    seek(s) { state.seek = s; }, play() { state.played = true; }, pause() { state.played = false; },
    undo() { const p = history.pop(); if (p) { future.push(snap()); const o = JSON.parse(p); state.sequence = o.s; state.texts = o.t; state.aspect = o.a; } },
    redo() { const p = future.pop(); if (p) { history.push(snap()); const o = JSON.parse(p); state.sequence = o.s; state.texts = o.t; state.aspect = o.a; } },
    exportVideo() { state.exported += 1; return exportOpen; },
  };
  return { host, state, assets, noExportButton: () => { exportOpen = false; } };
}
const analysis = (cuts: number[], motion: number): Analysis => ({ cuts: cuts.map((t) => ({ t })), motion: Array.from({ length: 36 }, (_, i) => ({ t: i * 0.25, motion })), peaks: [], stats: { luma: 0.5 }, faces: 0 });
const analyze = async (a: HostAsset) => analysis(a.name.startsWith('n') ? [3, 6] : [], a.name.startsWith('r') ? 0.3 : 0.03);
const file = (n: string) => new File(['x'], n, { type: 'video/mp4' });
const len = (c: HostClip[]) => c.reduce((n, x) => n + (x.end - x.start), 0);

test('the chat agent edits on its own: import, say anything, get a cut', async () => {
  const { host, state } = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4', 'run.mp4']) await host.importFile(file(n));
  const agent = createStudioAgent(host, analyze);
  assert.match(agent.greet(host.assets()), /3 files/);
  const reply = await agent.say('something fun for instagram, 15 seconds');
  assert.match(reply, /What I did/);
  assert.ok(state.sequence.length >= 3);
  assert.ok(len(state.sequence) > 6 && len(state.sequence) <= 17, `length ${len(state.sequence)}`);
  assert.ok(new Set(state.sequence.map((c) => c.assetId)).size >= 2, 'uses several sources');
  assert.equal(state.seek, 0, 'ends on the first frame');
  assert.ok(agent.hasEdit());
});

test('revisions re-edit, and one undo reverts a whole agent turn', async () => {
  const { host, state } = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4', 'run.mp4']) await host.importFile(file(n));
  const agent = createStudioAgent(host, analyze);
  await agent.say('edit it for me');
  const first = len(state.sequence);
  await agent.say('make it shorter');
  assert.ok(len(state.sequence) < first * 0.9);
  const shorter = len(state.sequence);
  await agent.say('longer');
  assert.ok(len(state.sequence) > shorter);
  await agent.say('undo');
  assert.ok(Math.abs(len(state.sequence) - shorter) < 0.01, 'undo returns to the previous edit');
  await agent.say('play'); assert.equal(state.played, true);
  await agent.say('export'); assert.equal(state.exported, 1);
});

test('no footage: it asks for a video instead of failing', async () => {
  const { host, state } = fakeHost();
  const reply = await createStudioAgent(host, analyze).say('edit it for me');
  assert.match(reply, /Import a video first/);
  assert.equal(state.sequence.length, 0);
});

test('a clip that cannot be analysed is still edited', async () => {
  const { host, state } = fakeHost();
  await host.importFile(file('broken.mp4'));
  const agent = createStudioAgent(host, async () => { throw new Error('decode failed'); });
  await agent.say('edit it');
  assert.ok(state.sequence.length >= 1);
});

const video = (id: string, duration: number) => ({ id, label: `Clip ${id}`, bytes: 1, duration, width: 1080, height: 1920 });
const plan = (): StudioPlan => ({
  aspect: '9:16', fit: 'cover', skipped: 0,
  clips: [{ video: video('a', 30), start: 2, end: 8, volume: 1 }, { video: video('b', 30), start: 0, end: 20, volume: 0.5 }],
  texts: [{ text: 'Hello', start: 0, end: 3, position: 'bottom', size: 'large', color: 'white', box: true }, { text: 'Too late', start: 500, end: 510, position: 'top', size: 'small', color: 'yellow', box: false }],
});

test('PBOS agent plan: clips, trims, volume, aspect and captions land on the timeline as one undoable step', async () => {
  const { host, state } = fakeHost();
  const result = await applyStudioPlan(host, plan(), async (v) => file(`${v.id}.mp4`));
  assert.ok(result.ok, result.message);
  assert.equal(state.aspect, '9:16');
  assert.equal(state.sequence.length, 2);
  assert.deepEqual(state.sequence[0], { assetId: 'm0', start: 2, end: 8, volume: 1 });
  assert.equal(state.sequence[1].end, 9, 'a trim past the real length is clamped to the file');
  assert.equal(state.sequence[1].volume, 0.5);
  assert.equal(state.texts.length, 1, 'a caption past the end of the edit is left out');
  host.undo();
  assert.equal(state.sequence.length, 0, 'one undo removes the whole plan');
});

test('PBOS agent plan: if a library video cannot be opened nothing is changed', async () => {
  const { host, state } = fakeHost();
  const result = await applyStudioPlan(host, plan(), async (v) => (v.id === 'b' ? null : file('a.mp4')));
  assert.equal(result.ok, false);
  assert.match(result.message, /Nothing was changed/);
  assert.equal(state.sequence.length, 0);
});

test('the agent adds soft starts and ends, and says what it cannot do yet', async () => {
  const { host, state } = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4', 'run.mp4']) await host.importFile(file(n));
  const agent = createStudioAgent(host, analyze);
  const reply = await agent.say('calm cinematic film, 20 seconds');
  const seq = state.sequence;
  assert.ok(seq[0].fadeIn! > 0, 'the first clip fades in');
  assert.ok(seq[seq.length - 1].fadeOut! > 0, 'last clip fades out');
  assert.ok(seq.some((c, i) => i > 0 && c.fadeIn! > 0), 'smooth pace dips through black between cuts');
  for (const c of seq) assert.ok((c.fadeIn ?? 0) + (c.fadeOut ?? 0) <= (c.end - c.start) * 0.5 + 1e-9, 'a fade never eats more than a quarter per side');
  assert.match(reply, /colour correction and style filters/);
});

test('a punchy edit keeps hard cuts between clips', async () => {
  const { host, state } = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4', 'run.mp4']) await host.importFile(file(n));
  const agent = createStudioAgent(host, analyze);
  await agent.say('fast tiktok reel');
  const middle = state.sequence.slice(1, -1);
  assert.ok(middle.every((c) => !c.fadeIn && !c.fadeOut));
});

test('"start with a calm intro" is a brief, not the play command', async () => {
  const { host, state } = fakeHost();
  await host.importFile(file('beach.mp4'));
  const agent = createStudioAgent(host, analyze);
  const reply = await agent.say('start with a calm intro, 10 seconds');
  assert.match(reply, /What I did/);
  assert.equal(state.played, false);
  await agent.say('play');
  assert.equal(state.played, true);
});

test('tags: the agent reports what it found in each clip', async () => {
  const { host } = fakeHost();
  await host.importFile(file('night.mp4'));
  const agent = createStudioAgent(host, async () => ({ ...analysis([3, 6], 0.2), stats: { luma: 0.15 } as never }));
  assert.match(await agent.say('what is in my clips'), /night\.mp4.*dark/);
  const empty = createStudioAgent(fakeHost().host, analyze);
  assert.match(await empty.say('tag my clips'), /Import a video first/);
});

test('export says so when the export panel cannot be opened', async () => {
  const { host, noExportButton } = fakeHost();
  const agent = createStudioAgent(host, analyze);
  assert.match(await agent.say('export'), /Exporting/);
  noExportButton();
  assert.match(await agent.say('export'), /Export button/);
});

test('PBOS agent plan: the plan aspect survives the timeline resetting the canvas', async () => {
  const { host, state } = fakeHost();
  await applyStudioPlan(host, plan(), async (v) => file(`${v.id}.mp4`));
  assert.equal(state.aspect, '9:16');
});

test('a reel is built vertical (after the build resets the canvas), a film is not', async () => {
  const a = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4']) await a.host.importFile(file(n));
  const reply = await createStudioAgent(a.host, analyze).say('fast tiktok reel');
  assert.equal(a.state.aspect, '9:16');
  assert.match(reply, /vertical 9:16/);

  const b = fakeHost();
  for (const n of ['night.mp4', 'beach.mp4']) await b.host.importFile(file(n));
  await createStudioAgent(b.host, analyze).say('calm cinematic film, 20 seconds');
  assert.equal(b.state.aspect, '16:9');
});
