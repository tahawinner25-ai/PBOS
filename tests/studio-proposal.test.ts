import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_NEW_TEXTS, MAX_OPERATIONS, PROPOSAL_VERSION, cleanText, parseSnapshot, simulate, snapshotRevision, validateProposal,
  type EditSnapshot,
} from '../src/lib/studio/edit-proposal';

const snap = (over: Partial<EditSnapshot> = {}): EditSnapshot => ({
  aspect: '16:9',
  complex: false,
  clips: [
    { id: 'a', sourceDuration: 20, start: 0, end: 10, volume: 1 },
    { id: 'b', sourceDuration: 30, start: 5, end: 15, volume: 1 },
    { id: 'c', sourceDuration: 8, start: 0, end: 8, volume: 0.5 },
  ],
  texts: [],
  ...over,
});
const prop = (operations: unknown[], s = snap(), extra: Record<string, unknown> = {}) => ({ version: PROPOSAL_VERSION, revision: snapshotRevision(s), summary: 'Do it.', operations, ...extra });

test('a valid proposal parses, and every operation is described in plain language', () => {
  const s = snap();
  const r = validateProposal(prop([
    { op: 'trim_clip', clipId: 'a', start: 2, end: 9 },
    { op: 'split_clip', clipId: 'b', at: 10 },
    { op: 'reorder_clips', order: ['c', 'a', 'b', 'b.2'] },
    { op: 'set_volume', clipId: 'c', volume: 0 },
    { op: 'set_aspect', aspect: '9:16' },
    { op: 'add_text', text: 'Summer 2026', start: 0, end: 3, position: 'top', size: 'large', color: 'yellow', box: true },
    { op: 'remove_clip', clipId: 'b.2' },
  ], s), s);
  assert.ok(r.ok, !r.ok ? r.error : '');
  if (!r.ok) return;
  assert.equal(r.edit.lines.length, 7);
  assert.deepEqual(r.edit.clips.map((c) => c.id), ['c', 'a', 'b']);
  assert.equal(r.edit.clips[1].start, 2);
  assert.equal(r.edit.clips[0].volume, 0);
  assert.equal(r.edit.aspect, '9:16');
  assert.equal(r.edit.texts[0].text, 'Summer 2026');
  assert.match(r.edit.lines[0], /Trim clip 1/);
  // the split made a second clip that points back at the same source
  const split = simulate(s, [{ op: 'split_clip', clipId: 'a', at: 4 }]);
  assert.ok(split.ok);
  if (split.ok) assert.deepEqual(split.edit.clips.slice(0, 2).map((c) => [c.id, c.origin, c.start, c.end]), [['a', 'a', 0, 4], ['a.2', 'a', 4, 10]]);
});

test('unknown operations, fields and shapes are rejected (including anything that looks like code)', () => {
  const s = snap();
  for (const bad of [
    { op: 'run_ffmpeg', args: '-i x' },
    { op: 'eval', code: 'alert(1)' },
    { op: 'delete_everything' },
    { op: 42 },
    'trim_clip',
    null,
  ]) assert.equal(validateProposal(prop([bad], s), s).ok, false, JSON.stringify(bad));
  assert.equal(validateProposal(prop('not a list' as never), s).ok, false);
  assert.equal(validateProposal({ ...prop([], s), version: 2 }, s).ok, false, 'a different format version');
  assert.equal(validateProposal('{"version":1}', s).ok, false);
  // extra fields on a valid operation are dropped, never carried through
  const r = validateProposal(prop([{ op: 'set_aspect', aspect: '1:1', shell: 'rm -rf /', path: '/etc/passwd' }], s), s);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.proposal.operations, [{ op: 'set_aspect', aspect: '1:1' }]);
});

test('invalid, non-finite, negative and out-of-range times are rejected', () => {
  const s = snap();
  const cases: unknown[] = [
    { op: 'trim_clip', clipId: 'a', start: -1, end: 5 },
    { op: 'trim_clip', clipId: 'a', start: 5, end: 5 },
    { op: 'trim_clip', clipId: 'a', start: 6, end: 5 },
    { op: 'trim_clip', clipId: 'a', start: 0, end: 21 },
    { op: 'trim_clip', clipId: 'a', start: 0, end: Infinity },
    { op: 'trim_clip', clipId: 'a', start: NaN, end: 4 },
    { op: 'trim_clip', clipId: 'a', start: '1', end: 4 },
    { op: 'trim_clip', clipId: 'a', start: 0, end: 0.05 },
    { op: 'split_clip', clipId: 'a', at: 0 },
    { op: 'split_clip', clipId: 'a', at: 10 },
    { op: 'split_clip', clipId: 'a', at: 11 },
    { op: 'split_clip', clipId: 'a', at: NaN },
    { op: 'set_volume', clipId: 'a', volume: -1 },
    { op: 'set_volume', clipId: 'a', volume: 3 },
    { op: 'set_volume', clipId: 'a', volume: NaN },
    { op: 'add_text', text: 'x', start: -1, end: 2 },
    { op: 'add_text', text: 'x', start: 2, end: 2 },
    { op: 'add_text', text: 'x', start: 500, end: 600 },
    { op: 'add_text', text: 'x', start: 0, end: Infinity },
  ];
  for (const c of cases) assert.equal(validateProposal(prop([c], s), s).ok, false, JSON.stringify(c));
});

test('impossible clip references and bad orders are rejected; model-supplied ids and indices are never trusted', () => {
  const s = snap();
  const cases: unknown[] = [
    { op: 'trim_clip', clipId: 'zzz', start: 0, end: 4 },
    { op: 'trim_clip', clipId: 1, start: 0, end: 4 },
    { op: 'trim_clip', start: 0, end: 4 },
    { op: 'remove_clip', clipId: '__proto__' },
    { op: 'set_volume', clipId: 'constructor', volume: 1 },
    { op: 'reorder_clips', order: ['a', 'b'] },
    { op: 'reorder_clips', order: ['a', 'a', 'b'] },
    { op: 'reorder_clips', order: ['a', 'b', 'x'] },
    { op: 'reorder_clips', order: [0, 1, 2] },
    { op: 'reorder_clips', order: 'abc' },
  ];
  for (const c of cases) assert.equal(validateProposal(prop([c], s), s).ok, false, JSON.stringify(c));
  // an id removed by an earlier operation cannot be used again
  assert.equal(validateProposal(prop([{ op: 'remove_clip', clipId: 'a' }, { op: 'trim_clip', clipId: 'a', start: 0, end: 2 }], s), s).ok, false);
  // the last clip cannot be removed
  const one = snap({ clips: [snap().clips[0]] });
  assert.equal(validateProposal(prop([{ op: 'remove_clip', clipId: 'a' }], one), one).ok, false);
});

test('oversized text, bad styles, too many captions and too many operations are rejected', () => {
  const s = snap();
  assert.equal(validateProposal(prop([{ op: 'add_text', text: 'x'.repeat(121), start: 0, end: 2 }], s), s).ok, false);
  assert.equal(validateProposal(prop([{ op: 'add_text', text: '   ', start: 0, end: 2 }], s), s).ok, false);
  assert.equal(validateProposal(prop([{ op: 'add_text', text: 'hi', start: 0, end: 2, position: 'left' }], s), s).ok, false);
  assert.equal(validateProposal(prop([{ op: 'add_text', text: 'hi', start: 0, end: 2, color: 'javascript:alert(1)' }], s), s).ok, false);
  assert.equal(validateProposal(prop([{ op: 'add_text', text: 'hi', start: 0, end: 2, box: 'yes' }], s), s).ok, false);
  assert.equal(validateProposal(prop([{ op: 'set_aspect', aspect: '21:9' }], s), s).ok, false);
  const many = Array.from({ length: MAX_NEW_TEXTS + 1 }, (_, i) => ({ op: 'add_text', text: `t${i}`, start: 0, end: 1 }));
  assert.equal(validateProposal(prop(many, s), s).ok, false);
  const tooMany = Array.from({ length: MAX_OPERATIONS + 1 }, () => ({ op: 'set_aspect', aspect: '1:1' }));
  assert.equal(validateProposal(prop(tooMany, s), s).ok, false);
  assert.equal(validateProposal({ ...prop([], s), summary: 'x'.repeat(401) }, s).ok, false);
  // control characters and markup-ish text are flattened to plain text
  const ok = validateProposal(prop([{ op: 'add_text', text: 'Hello\u0000\n\tWorld', start: 0, end: 2 }], s), s);
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.edit.texts[0].text, 'Hello World');
  assert.equal(cleanText('a b'), 'a b');
});

test('a stale proposal is rejected: any change to the timeline changes the revision', () => {
  const s = snap();
  const p = prop([{ op: 'set_aspect', aspect: '1:1' }], s);
  assert.ok(validateProposal(p, s).ok);
  const moved = snap({ clips: [{ ...s.clips[0], end: 9 }, s.clips[1], s.clips[2]] });
  assert.notEqual(snapshotRevision(moved), snapshotRevision(s));
  const r = validateProposal(p, moved);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : '', /timeline changed/);
  assert.notEqual(snapshotRevision(snap({ aspect: '9:16' })), snapshotRevision(s));
  assert.notEqual(snapshotRevision(snap({ texts: [{ text: 'hi', start: 0, end: 1 }] })), snapshotRevision(s));
  assert.notEqual(snapshotRevision(snap({ clips: [s.clips[1], s.clips[0], s.clips[2]] })), snapshotRevision(s), 'order matters');
  assert.equal(validateProposal({ ...p, revision: undefined }, s).ok, false);
});

test('timelines the assistant cannot rebuild safely are refused', () => {
  const s = snap({ complex: true });
  const r = validateProposal(prop([{ op: 'set_aspect', aspect: '1:1' }], s), s);
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : '', /overlay clips or a custom frame size/);
  const empty = snap({ clips: [] });
  assert.equal(validateProposal(prop([], empty), empty).ok, false);
});

test('captions that fall outside the edit after a later trim are clamped or dropped, never kept past the end', () => {
  const s = snap();
  const r = validateProposal(prop([
    { op: 'add_text', text: 'late', start: 20, end: 26 },
    { op: 'trim_clip', clipId: 'a', start: 0, end: 1 },
    { op: 'trim_clip', clipId: 'b', start: 5, end: 6 },
    { op: 'trim_clip', clipId: 'c', start: 0, end: 1 },
  ], s), s);
  assert.ok(r.ok, !r.ok ? r.error : '');
  if (r.ok) { assert.equal(r.edit.seconds, 3); assert.equal(r.edit.texts.length, 0); }
});

test('parseSnapshot cleans what the browser sends and rejects nonsense', () => {
  assert.equal(parseSnapshot(null).ok, false);
  assert.equal(parseSnapshot({ clips: 'x' }).ok, false);
  assert.equal(parseSnapshot({ aspect: '4:3', clips: [] }).ok, false);
  assert.equal(parseSnapshot({ aspect: null, clips: [{ id: 'bad id!', sourceDuration: 5, start: 0, end: 5, volume: 1 }] }).ok, false);
  assert.equal(parseSnapshot({ aspect: null, clips: [{ id: 'a', sourceDuration: 5, start: 0, end: 9, volume: 1 }] }).ok, false);
  assert.equal(parseSnapshot({ aspect: null, clips: [{ id: 'a', sourceDuration: 5, start: 0, end: NaN, volume: 1 }] }).ok, false);
  const dup = { id: 'a', sourceDuration: 5, start: 0, end: 5, volume: 1 };
  assert.equal(parseSnapshot({ aspect: null, clips: [dup, dup] }).ok, false);
  assert.equal(parseSnapshot({ aspect: null, clips: Array.from({ length: 41 }, (_, i) => ({ ...dup, id: `c${i}` })) }).ok, false);
  const good = parseSnapshot({ aspect: '9:16', complex: true, clips: [{ ...dup, name: 'secret-file.mp4', blob: 'AAAA' }], texts: [{ text: 'hi\u0000', start: 0, end: 1, extra: 1 }] });
  assert.ok(good.ok);
  if (good.ok) {
    assert.deepEqual(Object.keys(good.snapshot.clips[0]).sort(), ['end', 'id', 'sourceDuration', 'start', 'volume']);
    assert.equal(good.snapshot.complex, true);
    assert.equal(good.snapshot.texts[0].text, 'hi');
  }
});

test('colour looks: only ids from the fixed list are accepted, and they appear in plain language', () => {
  const s = snap();
  const ok = validateProposal(prop([{ op: 'set_look', look: 'cinematic' }], s), s);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.edit.look, 'cinematic');
    assert.match(ok.edit.lines[0], /Cinematic/);
  }
  const off = validateProposal(prop([{ op: 'set_look', look: 'none' }], s), s);
  assert.ok(off.ok);
  if (off.ok) assert.equal(off.edit.look, null);
  for (const look of ['sepia(1) url(x)', 'Warm', '', 5, null, undefined, 'drop-shadow(0 0 9px red)']) {
    assert.equal(validateProposal(prop([{ op: 'set_look', look }], s), s).ok, false, String(look));
  }
  // a look on the timeline changes the revision, so a stale proposal is caught
  assert.notEqual(snapshotRevision({ ...s, look: 'warm' }), snapshotRevision(s));
  // an untouched look stays out of the planned edit
  const other = validateProposal(prop([{ op: 'set_aspect', aspect: '1:1' }], s), s);
  assert.ok(other.ok && other.edit.look === undefined);
});

test('zoom and fade operations are range checked, and a split keeps each fade on the right half', () => {
  const s = snap();
  const ok = validateProposal(prop([
    { op: 'zoom_clip', clipId: 'a', scale: 1.2 },
    { op: 'fade_clip', clipId: 'a', fadeIn: 0.5, fadeOut: 1 },
    { op: 'split_clip', clipId: 'a', at: 5 },
  ], s), s);
  assert.ok(ok.ok, !ok.ok ? ok.error : '');
  if (ok.ok) {
    const [first, second] = ok.edit.clips;
    assert.equal(first.zoom, 1.2); assert.equal(second.zoom, 1.2);
    assert.equal(first.fadeIn, 0.5); assert.equal(first.fadeOut, undefined);
    assert.equal(second.fadeIn, undefined); assert.equal(second.fadeOut, 1);
  }
  for (const op of [
    { op: 'zoom_clip', clipId: 'a', scale: 1 }, { op: 'zoom_clip', clipId: 'a', scale: 3 }, { op: 'zoom_clip', clipId: 'a', scale: NaN },
    { op: 'zoom_clip', clipId: 'zzz', scale: 1.2 }, { op: 'fade_clip', clipId: 'a', fadeIn: 0, fadeOut: 0 }, { op: 'fade_clip', clipId: 'a', fadeIn: 5, fadeOut: 0 },
    { op: 'fade_clip', clipId: 'a', fadeIn: -1, fadeOut: 0 }, { op: 'fade_clip', clipId: 'a', fadeIn: '1' },
  ]) assert.equal(validateProposal(prop([op], s), s).ok, false, JSON.stringify(op));
  assert.equal(validateProposal(prop([{ op: 'trim_clip', clipId: 'a', start: 0, end: 3 }, { op: 'fade_clip', clipId: 'a', fadeIn: 2, fadeOut: 2 }], s), s).ok, false, 'fades longer than the clip');
  // a later trim shortens the clip, so the fades are clamped to half of it
  const t = validateProposal(prop([{ op: 'fade_clip', clipId: 'a', fadeIn: 2, fadeOut: 2 }, { op: 'trim_clip', clipId: 'a', start: 0, end: 1 }], s), s);
  assert.ok(t.ok && t.edit.clips[0].fadeIn === 0.5 && t.edit.clips[0].fadeOut === 0.5);
});

test('a timeline with speed changes is editable: speed is kept, counted in the length and part of the revision', () => {
  const base = snap();
  const slow = snap({ clips: base.clips.map((c, i) => (i === 0 ? { ...c, speed: 0.5 } : c)) });
  assert.equal(slow.complex, false);
  assert.notEqual(snapshotRevision(slow), snapshotRevision(base));
  const r = validateProposal(prop([{ op: 'set_volume', clipId: 'b', volume: 0.5 }], slow), slow);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.edit.clips[0].speed, 0.5);
    const expected = slow.clips.reduce((n, c) => n + (c.end - c.start) / (c.speed ?? 1), 0);
    assert.equal(Math.round(r.edit.seconds * 1000), Math.round(expected * 1000));
  }
  const parsed = parseSnapshot({ ...slow, clips: slow.clips.map((c) => ({ ...c })) });
  assert.equal(parsed.ok && parsed.snapshot.clips[0].speed, 0.5);
  const junk = parseSnapshot({ ...base, clips: base.clips.map((c) => ({ ...c, speed: 99 })) });
  assert.equal(junk.ok && junk.snapshot.clips[0].speed, undefined);
});

test('animated text and scene transitions are validated and planned', () => {
  const s = snap();
  const ok = validateProposal(prop([
    { op: 'add_text', text: 'Maria, founder', start: 1, end: 4, position: 'bottom', size: 'small', color: 'white', box: true, animation: 'slide_up' },
    { op: 'add_text', text: 'Watch this', start: 0, end: 2, size: 'large', animation: 'pop' },
    { op: 'add_transition', clipId: 'a', seconds: 0.5 },
  ], s), s);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.edit.texts[0].animation, 'slide_up');
    assert.equal(ok.edit.clips[0].fadeOut, 0.25);
    assert.equal(ok.edit.clips[1].fadeIn, 0.25);
  }
  for (const op of [
    { op: 'add_text', text: 'x', start: 0, end: 2, animation: 'spin' },
    { op: 'add_transition', clipId: 'c', seconds: 0.5 },
    { op: 'add_transition', clipId: 'a', seconds: 5 },
    { op: 'add_transition', clipId: 'zzz', seconds: 0.5 },
  ]) assert.equal(validateProposal(prop([op], s), s).ok, false);
});

test('motion graphics shapes are validated, capped and clamped to the edit', () => {
  const s = snap();
  const ok = validateProposal(prop([
    { op: 'add_shape', shape: 'rectangle', size: 'bar', color: 'yellow', position: 'bottom', start: 1, end: 4, animation: 'grow' },
    { op: 'add_shape', shape: 'star', size: 'small', color: 'red', position: 'top', start: 2, end: 999, animation: 'pop' },
  ], s), s);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.edit.shapes.length, 2);
    assert.equal(ok.edit.shapes[1].end, ok.edit.seconds);
  }
  const bad = [
    { op: 'add_shape', shape: 'triangle', size: 'bar', color: 'white', start: 0, end: 1 },
    { op: 'add_shape', shape: 'star', size: 'huge', color: 'white', start: 0, end: 1 },
    { op: 'add_shape', shape: 'star', size: 'small', color: 'pink', start: 0, end: 1 },
    { op: 'add_shape', shape: 'star', size: 'small', color: 'white', start: 3, end: 1 },
    { op: 'add_shape', shape: 'star', size: 'small', color: 'white', start: 0, end: 1, animation: 'spin' },
  ];
  for (const op of bad) assert.equal(validateProposal(prop([op], s), s).ok, false);
  const many = Array.from({ length: 7 }, () => ({ op: 'add_shape', shape: 'star', size: 'small', color: 'white', start: 0, end: 1 }));
  assert.equal(validateProposal(prop(many, s), s).ok, false);
});
