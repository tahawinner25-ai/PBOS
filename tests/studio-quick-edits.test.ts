import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotRevision, validateProposal, PROPOSAL_VERSION, type EditSnapshot, type SnapshotClip } from '../src/lib/studio/edit-proposal';
import { detectAspectRequest, detectEdgeCut, detectMoveClip, detectRemoveClip, detectTextRequest, detectVolumeRequest, quickEdit } from '../src/lib/studio/quick-edits';
import { AGENT_ABILITIES, detectAgentRequest, studioAbilitiesForAgent } from '../src/lib/studio/agent-bridge';
import { buildAgentBrief } from '../src/lib/studio/agent-brief';

const clip = (id: string, start: number, end: number, volume = 1): SnapshotClip => ({ id, sourceDuration: 60, start, end, volume });
const three = [clip('a', 0, 10), clip('b', 5, 12), clip('c', 0, 8)]; // 10 + 7 + 8 = 25 s
const snap = (clips: SnapshotClip[]): EditSnapshot => ({ aspect: null, clips, texts: [], complex: false, look: null });

/** Every quick edit must pass the same validation as a proposal from the AI. */
function accepted(text: string, clips = three) {
  const q = quickEdit(text, clips);
  assert.ok(q && q.kind === 'edit', `${text}: expected an edit, got ${JSON.stringify(q)}`);
  const s = snap(clips);
  const checked = validateProposal({ version: PROPOSAL_VERSION, revision: snapshotRevision(s), summary: q.summary, operations: q.operations }, s);
  assert.ok(checked.ok, `${text}: ${checked.ok ? '' : checked.error}`);
  return { q, edit: checked.ok ? checked.edit : null };
}

test('frame shape', () => {
  assert.equal(detectAspectRequest('make it vertical'), '9:16');
  assert.equal(detectAspectRequest('Make it square'), '1:1');
  assert.equal(detectAspectRequest('Make it wide 16:9'), '16:9');
  assert.equal(detectAspectRequest('change the aspect ratio to 9:16'), '9:16');
  assert.equal(detectAspectRequest('vertical'), '9:16');
  assert.equal(detectAspectRequest('make a wide shot of the sea'), null);
  assert.equal(detectAspectRequest('fast reel for tiktok'), null);
  assert.equal(accepted('make it vertical').edit?.aspect, '9:16');
});

test('mute and volume', () => {
  assert.deepEqual(detectVolumeRequest('mute the video'), { volume: 0, clip: null });
  assert.deepEqual(detectVolumeRequest('mute clip 2'), { volume: 0, clip: 1 });
  assert.deepEqual(detectVolumeRequest('turn the volume down'), { volume: 0.5, clip: null });
  assert.deepEqual(detectVolumeRequest('make the audio louder'), { volume: 1.5, clip: null });
  assert.deepEqual(detectVolumeRequest('set the volume to 80%'), { volume: 0.8, clip: null });
  assert.equal(detectVolumeRequest('make it shorter'), null);
  const all = accepted('mute the video').edit;
  assert.ok(all?.clips.every((c) => c.volume === 0));
  const one = accepted('mute the second clip').edit;
  assert.deepEqual(one?.clips.map((c) => c.volume), [1, 0, 1]);
  const bad = quickEdit('mute clip 9', three);
  assert.ok(bad && bad.kind === 'reply');
});

test('cutting the first or last seconds', () => {
  assert.deepEqual(detectEdgeCut('cut the first 3 seconds'), { side: 'start', seconds: 3, keep: false });
  assert.deepEqual(detectEdgeCut('trim the last 2s'), { side: 'end', seconds: 2, keep: false });
  assert.deepEqual(detectEdgeCut('keep only the first 15 seconds'), { side: 'start', seconds: 15, keep: true });
  assert.equal(detectEdgeCut('make it 30 seconds'), null);
  assert.equal(detectEdgeCut('cut the first and last 3 seconds'), null);
  // 3 s off the start: only a trim on clip a.
  const a = accepted('cut the first 3 seconds').edit;
  assert.equal(Math.round((a?.seconds ?? 0) * 10) / 10, 22);
  assert.equal(a?.clips[0].start, 3);
  // 12 s off the start: clip a goes, clip b is trimmed by 2.
  const b = accepted('remove the first 12 seconds').edit;
  assert.deepEqual(b?.clips.map((c) => c.id), ['b', 'c']);
  assert.equal(b?.clips[0].start, 7);
  // 9 s off the end: clip c goes (8), clip b loses 1.
  const c = accepted('cut the last 9 seconds').edit;
  assert.deepEqual(c?.clips.map((x) => x.id), ['a', 'b']);
  assert.equal(c?.clips[1].end, 11);
  // keep only the first 15 s of a 25 s edit.
  assert.equal(Math.round((accepted('keep only the first 15 seconds').edit?.seconds ?? 0) * 10) / 10, 15);
  // cutting everything is refused with a plain reply.
  const all = quickEdit('cut the first 40 seconds', three);
  assert.ok(all && all.kind === 'reply');
  const none = quickEdit('keep only the first 60 seconds', three);
  assert.ok(none && none.kind === 'reply');
});

test('remove, move and reverse clips', () => {
  assert.equal(detectRemoveClip('remove clip 2'), 1);
  assert.equal(detectRemoveClip('delete the third clip'), 2);
  assert.equal(detectRemoveClip('cut the first 3 seconds'), null);
  assert.deepEqual(detectMoveClip('move clip 3 to the start'), { clip: 2, to: 'start' });
  assert.deepEqual(detectMoveClip('put the first clip last'), { clip: 0, to: 'end' });
  assert.deepEqual(accepted('remove clip 2').edit?.clips.map((c) => c.id), ['a', 'c']);
  assert.deepEqual(accepted('move clip 3 to the start').edit?.clips.map((c) => c.id), ['c', 'a', 'b']);
  assert.deepEqual(accepted('reverse the order of the clips').edit?.clips.map((c) => c.id), ['c', 'b', 'a']);
  const already = quickEdit('move clip 1 to the start', three);
  assert.ok(already && already.kind === 'reply');
  const only = quickEdit('remove clip 1', [clip('a', 0, 5)]);
  assert.ok(only && only.kind === 'reply');
  const missing = quickEdit('remove clip 7', three);
  assert.ok(missing && missing.kind === 'reply');
});

test('titles, hooks, outros and name tags need the creator\'s own words', () => {
  assert.deepEqual(detectTextRequest('add a title saying "Summer in Lisbon"'), { kind: 'title', text: 'Summer in Lisbon' });
  assert.deepEqual(detectTextRequest('add an outro: Follow for more'), { kind: 'outro', text: 'Follow for more' });
  assert.deepEqual(detectTextRequest('add a hook that says wait for it'), { kind: 'hook', text: 'wait for it' });
  assert.deepEqual(detectTextRequest('add a title'), { kind: 'title', text: null });
  assert.equal(detectTextRequest('what is a good title'), null);
  const t = accepted('add a title saying "Summer in Lisbon"').edit;
  assert.equal(t?.texts[0].text, 'Summer in Lisbon');
  assert.equal(t?.texts[0].start, 0);
  assert.equal(t?.texts[0].end, 3);
  const o = accepted('add an outro saying "Follow for more"').edit;
  assert.equal(o?.texts[0].start, 22);
  assert.equal(o?.texts[0].end, 25);
  const wm = accepted('add a watermark saying "@me"').edit;
  assert.equal(wm?.texts[0].end, 25);
  // No text given: ask for it, never invent it.
  const ask = quickEdit('add a title', three);
  assert.ok(ask && ask.kind === 'reply' && /never make up/.test(ask.text));
  // Text is cleaned and capped.
  const long = quickEdit(`add a title saying "${'x'.repeat(300)}"`, three);
  assert.ok(long);
});

test('anything else is left alone', () => {
  assert.equal(quickEdit('make it 30 seconds', three), null);
  assert.equal(quickEdit('remove the silences', three), null);
  assert.equal(quickEdit('cinematic look', three), null);
  assert.equal(quickEdit('make it more energetic', three), null);
  assert.equal(quickEdit('add a title saying "Hi"', []), null);
  assert.equal(quickEdit('open with the best part, trim the boring bits, add a title saying hi and then fade it all out nicely at the end please', three), null);
});

test('the main Agent and the Studio know each other', () => {
  const abilities = studioAbilitiesForAgent();
  assert.match(abilities, /Remove silences/i);
  assert.match(abilities, /frame shape/);
  assert.ok(AGENT_ABILITIES.every((a) => a.tools.length > 0));
  assert.equal(detectAgentRequest('write a caption and hashtags for it')?.id, 'caption');
  assert.equal(detectAgentRequest('post it to youtube')?.id, 'post');
  assert.equal(detectAgentRequest('when should I post this')?.id, 'schedule');
  assert.equal(detectAgentRequest('suggest a few hook ideas')?.id, 'hooks');
  assert.equal(detectAgentRequest('give me a hook for the video')?.id, 'hooks');
  assert.equal(detectAgentRequest('add captions from speech'), null);
  assert.equal(detectAgentRequest('remove the ums'), null);
  const brief = buildAgentBrief({ seconds: 25, clips: 3, aspect: '9:16', look: null, captionCount: 0, usesAiClip: false, request: 'Suggest a few hook and title options for the video I just edited.' });
  assert.match(brief, /25 seconds/);
  assert.match(brief, /hook and title options/);
  assert.ok(!/caption and a few hashtags/.test(brief));
});

test('every new catalog tool is understood by the chat', async () => {
  const { STUDIO_TOOLS } = await import('../src/lib/studio/tools-catalog');
  const { detectLook } = await import('../src/lib/studio/intents');
  const wanted: Record<string, 'quick' | 'look'> = {
    cut_first: 'quick', cut_last: 'quick', keep_first: 'quick', remove_clip: 'quick', vertical: 'quick', square: 'quick', wide: 'quick', reverse: 'quick', move_clip: 'quick',
    mute: 'quick', volume_down: 'quick', title: 'quick', hook: 'quick', outro: 'quick', lower_third: 'quick',
    blur: 'quick', add_music: 'quick', add_sfx: 'quick', slow_motion: 'quick', speed_up: 'quick', look_vintage: 'look', look_vivid: 'look', look_cool: 'look', look_faded: 'look', look_contrast: 'look', look_none: 'look',
  };
  for (const [id, how] of Object.entries(wanted)) {
    const tool = STUDIO_TOOLS.find((t) => t.id === id);
    assert.ok(tool, id);
    const say = tool.prompt || tool.example || '';
    assert.ok(say, `${id} has nothing to say`);
    if (how === 'look') assert.ok(detectLook(say) !== null, `${id}: "${say}"`);
    else {
      const q = quickEdit(say, three);
      assert.ok(q && q.kind === 'edit', `${id}: "${say}" gave ${JSON.stringify(q)}`);
    }
  }
  assert.equal(detectLook('Vintage look'), 'vintage');
  assert.equal(detectLook('Vivid look'), 'vivid');
  assert.equal(detectLook('Cool look'), 'cool');
  assert.equal(detectLook('Faded look'), 'faded');
  assert.equal(detectLook('High contrast look'), 'high_contrast');
  assert.equal(detectLook('Remove the colour look'), 'none');
});

test('questions about the timeline are answered instantly and change nothing', async () => {
  const { detectInfoRequest, infoReply } = await import('../src/lib/studio/quick-edits');
  assert.equal(detectInfoRequest('how long is my video?'), 'length');
  assert.equal(detectInfoRequest('how many clips do I have'), 'count');
  assert.equal(detectInfoRequest('make it longer'), null);
  const len = quickEdit('how long is my video', three);
  assert.ok(len && len.kind === 'reply' && /25 s/.test(len.text) && /clip 1: 10 s/.test(len.text));
  const count = quickEdit('how many clips are there', three);
  assert.ok(count && count.kind === 'reply' && /3 clips/.test(count.text));
  assert.ok(infoReply([three[0]], 'count').kind === 'reply');
});

test('speed: slow motion, fast forward, a number, one clip; the length follows the speed', async () => {
  const { detectSpeedRequest } = await import('../src/lib/studio/quick-edits');
  const { validateProposal, snapshotRevision } = await import('../src/lib/studio/edit-proposal');
  assert.deepEqual(detectSpeedRequest('slow motion'), { speed: 0.5, clip: null });
  assert.deepEqual(detectSpeedRequest('make it 2x speed'), { speed: 2, clip: null });
  assert.deepEqual(detectSpeedRequest('speed up clip 2 to 3x'), { speed: 3, clip: 1 });
  assert.deepEqual(detectSpeedRequest('half speed'), { speed: 0.5, clip: null });
  assert.equal(detectSpeedRequest('normal speed')?.speed, 1);
  assert.equal(detectSpeedRequest('slow zoom in'), null);
  assert.equal(detectSpeedRequest('add a title'), null);
  const q = quickEdit('slow motion on clip 1', three);
  assert.ok(q && q.kind === 'edit' && q.operations.length === 1 && q.operations[0].op === 'set_speed');
  const tooMuch = quickEdit('20x speed', three);
  assert.ok(tooMuch && tooMuch.kind === 'reply' && /0\.25x to 4x/.test(tooMuch.text));
  // A real proposal: clip a (10 s) at 2x takes 5 s, so the edit is 20 s, not 25 s.
  const snap = { aspect: null, clips: three, texts: [], look: null, complex: false };
  const ok = validateProposal({ version: 1, revision: snapshotRevision(snap), summary: 'x', operations: [{ op: 'set_speed', clipId: 'a', speed: 2 }] }, snap);
  assert.ok(ok.ok && ok.edit.seconds === 20);
  const slow = validateProposal({ version: 1, revision: snapshotRevision(snap), summary: 'x', operations: [{ op: 'set_speed', clipId: 'a', speed: 0.5 }] }, snap);
  assert.ok(slow.ok && slow.edit.seconds === 35);
  for (const speed of [0, 0.1, 5, NaN, '2']) {
    assert.equal(validateProposal({ version: 1, revision: snapshotRevision(snap), summary: 'x', operations: [{ op: 'set_speed', clipId: 'a', speed }] }, snap).ok, false, String(speed));
  }
  // Captions can use the new, longer timeline.
  const late = validateProposal({ version: 1, revision: snapshotRevision(snap), summary: 'x', operations: [{ op: 'set_speed', clipId: 'a', speed: 0.5 }, { op: 'add_text', text: 'late', start: 30, end: 34 }] }, snap);
  assert.ok(late.ok && late.edit.texts.length === 1);
});

test('music and sound effects: requests, validation, and what is sent', async () => {
  const { detectSoundRequest } = await import('../src/lib/studio/quick-edits');
  const { validateProposal, snapshotRevision } = await import('../src/lib/studio/edit-proposal');
  assert.deepEqual(detectSoundRequest('add calm lofi music'), { kind: 'music', query: 'calm lofi music', start: 0 });
  assert.deepEqual(detectSoundRequest('add background music'), { kind: 'music', query: 'background music instrumental', start: 0 });
  assert.deepEqual(detectSoundRequest('add a whoosh sound at 3 seconds'), { kind: 'sfx', query: 'whoosh', start: 3 });
  assert.equal(detectSoundRequest('make it louder'), null);
  assert.equal(detectSoundRequest('add a title'), null);
  const q = quickEdit('add upbeat music', three);
  assert.ok(q && q.kind === 'edit' && q.operations[0].op === 'add_audio' && /free library/.test(q.summary));
  const late = quickEdit('add a pop sound at 90 seconds', three);
  assert.ok(late && late.kind === 'reply');
  const snap = { aspect: null, clips: three, texts: [], look: null, complex: false };
  const rev = snapshotRevision(snap);
  const ok = validateProposal({ version: 1, revision: rev, summary: 'x', operations: [{ op: 'add_audio', kind: 'music', query: 'calm lofi', start: 0 }, { op: 'add_audio', kind: 'sfx', query: 'whoosh', start: 5, volume: 0.9 }] }, snap);
  assert.ok(ok.ok && ok.edit.audio.length === 2 && ok.edit.audio[0].volume === 0.2 && ok.edit.audio[1].volume === 0.9);
  const badOps = [
    { op: 'add_audio', kind: 'video', query: 'x y', start: 0 }, { op: 'add_audio', kind: 'music', query: 'a', start: 0 }, { op: 'add_audio', kind: 'music', query: 'ok query', start: 99 },
    { op: 'add_audio', kind: 'music', query: 'ok query', start: -1 }, { op: 'add_audio', kind: 'music', query: 'ok query', start: 0, volume: 5 }, { op: 'add_audio', kind: 'music', query: 'https://evil.example/x.mp3', start: 0, volume: 'loud' },
  ];
  for (const o of badOps) assert.equal(validateProposal({ version: 1, revision: rev, summary: 'x', operations: [o] }, snap).ok, false, JSON.stringify(o));
  const many = Array.from({ length: 5 }, () => ({ op: 'add_audio', kind: 'sfx', query: 'pop sound', start: 1 }));
  assert.equal(validateProposal({ version: 1, revision: rev, summary: 'x', operations: many }, snap).ok, false);
});

test('blur: requests and validation', async () => {
  const { detectBlurRequest } = await import('../src/lib/studio/quick-edits');
  const { validateProposal, snapshotRevision } = await import('../src/lib/studio/edit-proposal');
  assert.deepEqual(detectBlurRequest('blur the first 3 seconds'), { start: 0, end: 3 });
  assert.deepEqual(detectBlurRequest('blur from 2 to 5 seconds'), { start: 2, end: 5 });
  assert.deepEqual(detectBlurRequest('blur the video'), { start: 0, end: null });
  assert.equal(detectBlurRequest('blur the background'), null);
  assert.equal(detectBlurRequest('add a title'), null);
  const q = quickEdit('blur the first 3 seconds', three);
  assert.ok(q && q.kind === 'edit' && q.operations[0].op === 'add_effect');
  const snap = { aspect: null, clips: three, texts: [], look: null, complex: false };
  const rev = snapshotRevision(snap);
  const ok = validateProposal({ version: 1, revision: rev, summary: 'x', operations: [{ op: 'add_effect', effect: 'blur', start: 0, end: 99 }] }, snap);
  assert.ok(ok.ok && ok.edit.effects[0].end === 25 && ok.edit.effects[0].intensity === 15);
  for (const o of [{ op: 'add_effect', effect: 'glitch' }, { op: 'add_effect', effect: 'blur', start: 5, end: 2 }, { op: 'add_effect', effect: 'blur', intensity: 500 }, { op: 'add_effect', effect: 'blur', start: 40, end: 50 }]) {
    assert.equal(validateProposal({ version: 1, revision: rev, summary: 'x', operations: [o] }, snap).ok, false, JSON.stringify(o));
  }
});

test('long or multi-part requests are compound, so the AI planner gets them; simple ones stay as shortcuts', async () => {
  const { isCompoundRequest, asksForWording, quickEdit } = await import('../src/lib/studio/quick-edits');
  const clips = [{ id: 'a', sourceDuration: 60, start: 0, end: 60, volume: 1 }] as never;
  assert.equal(isCompoundRequest('make this a punchy 30 second Instagram reel with a hook'), true);
  assert.equal(isCompoundRequest('cut the first 5 seconds and add upbeat music'), true);
  assert.equal(isCompoundRequest('cut the first 5 seconds'), false);
  assert.equal(isCompoundRequest('make it square'), false);
  const q = quickEdit('add a hook', clips);
  assert.equal(q !== null && asksForWording(q), true);
});
