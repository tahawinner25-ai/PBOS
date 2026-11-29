import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describePlan, durationFrom, fadesFor, inferTarget, makeBrief, modeOf, paceOf, parseIntent, planCuts, revise, tagsOf,
  type Analysis, type Source,
} from '../src/opencut/agent/brain';

const an = (cutsAt: number[], motion: number, luma = 0.5, faces = 0): Analysis => ({
  cuts: cutsAt.map((t) => ({ t })),
  motion: Array.from({ length: 40 }, (_, i) => ({ t: i * 0.25, motion })),
  peaks: [], stats: { luma }, faces,
});
const src = (id: string, duration: number, analysis: Analysis): Source => ({ id, name: `${id}.mp4`, kind: 'video', duration, analysis });
const footage = (): Source[] => [src('night', 9, an([3, 6], 0.04, 0.2)), src('beach', 9, an([], 0.02, 0.7)), src('run', 9, an([4], 0.3, 0.5))];

test('durations and pace come from plain language', () => {
  assert.equal(durationFrom('something fun for instagram, 15 seconds'), 15);
  assert.equal(durationFrom('a 2 min recap'), 120);
  assert.equal(durationFrom('make it nice'), undefined);
  assert.equal(durationFrom('a 99 minute epic'), 600, 'capped');
  assert.equal(paceOf('fast energetic trailer'), 'punchy');
  assert.equal(paceOf('calm cinematic film'), 'smooth');
  assert.equal(paceOf('just edit it'), 'balanced');
});

test('inferTarget scales with the footage but stays sensible', () => {
  assert.equal(inferTarget(footage(), 'edit it'), 16.2);
  assert.ok(inferTarget(footage(), 'a tiktok reel') <= 30);
  assert.equal(inferTarget([], 'edit it'), 10);
});

test('any free-form brief becomes an edit; revisions need an existing edit', () => {
  const s = footage();
  const first = parseIntent('something fun, 15 seconds', s, null);
  assert.equal(first.kind, 'edit');
  assert.equal(first.kind === 'edit' && first.brief.target, 15);
  assert.equal(parseIntent('make it shorter', s, null).kind, 'edit', 'no edit yet, so it is just a brief');
  const brief = makeBrief(s, 'edit it');
  assert.deepEqual(parseIntent('make it shorter', s, brief), { kind: 'revise', change: 'shorter' });
  assert.deepEqual(parseIntent('more energetic', s, brief), { kind: 'revise', change: 'faster' });
  assert.deepEqual(parseIntent('calmer please', s, brief), { kind: 'revise', change: 'calmer' });
  assert.deepEqual(parseIntent('undo', s, brief), { kind: 'undo' });
  assert.deepEqual(parseIntent('export it', s, brief), { kind: 'export' });
  assert.equal(parseIntent('   ', s, brief).kind, 'unknown');
});

test('revisions change length or pace and keep the original wording', () => {
  const b = makeBrief(footage(), 'travel film, 20 seconds');
  assert.equal(revise(b, 'shorter').target, 14);
  assert.equal(revise(b, 'longer').target, 28);
  assert.equal(revise(b, 'faster').pace, 'punchy');
  assert.ok(revise(b, 'calmer').text.startsWith('travel film'));
  assert.equal(revise({ ...b, target: 6 }, 'shorter').target, 5, 'never below 5s');
});

test('plan: uses several sources, respects the target, opens calm and ends calm-ish', () => {
  const s = footage();
  const cuts = planCuts(s, makeBrief(s, 'edit it', 14));
  assert.ok(cuts.length >= 3);
  const total = cuts.reduce((n, c) => n + (c.end - c.start), 0);
  assert.ok(total <= 14.5 && total > 8, `total ${total}`);
  assert.ok(new Set(cuts.map((c) => c.sourceId)).size >= 2);
  assert.equal(cuts[0].role, 'Opener');
  assert.equal(cuts.at(-1)!.role, 'Closer');
  assert.ok(cuts[0].motion <= Math.max(...cuts.map((c) => c.motion)));
  for (const c of cuts) {
    const source = s.find((x) => x.id === c.sourceId)!;
    assert.ok(c.start >= 0 && c.end <= source.duration + 1e-6 && c.end > c.start, 'in/out stay inside the source');
  }
});

test('plan: a shorter target gives a shorter edit, punchy gives shorter shots', () => {
  const s = footage();
  const long = planCuts(s, makeBrief(s, 'edit it', 20));
  const short = planCuts(s, makeBrief(s, 'edit it', 8));
  const len = (c: typeof long) => c.reduce((n, x) => n + (x.end - x.start), 0);
  assert.ok(len(short) < len(long));
  const punchy = planCuts(s, makeBrief(s, 'fast energetic', 14));
  assert.ok(Math.max(...punchy.map((c) => c.end - c.start)) <= 2.51);
});

test('plan: unanalysed footage and still images still produce an edit; empty input produces none', () => {
  const raw: Source[] = [{ id: 'a', name: 'a.mp4', kind: 'video', duration: 20 }, { id: 'i', name: 'i.png', kind: 'image', duration: 0 }];
  const cuts = planCuts(raw, makeBrief(raw, 'edit', 8));
  assert.ok(cuts.length >= 1);
  assert.deepEqual(planCuts([], makeBrief([], 'edit', 8)), []);
  assert.deepEqual(planCuts([{ id: 'm', name: 'song.mp3', kind: 'audio', duration: 30 }], makeBrief([], 'edit', 8)), []);
});

test('the plan is described one line per cut', () => {
  const s = footage();
  const text = describePlan(planCuts(s, makeBrief(s, 'edit it', 14)));
  assert.match(text, /^\d+:\d\d from \d+ moments:/);
  assert.ok(text.split('\n').length >= 4);
});

test('"cut on the beat" selects peaks mode, and cuts land around the audio peaks', () => {
  assert.equal(modeOf('cut it on the beat'), 'peaks');
  assert.equal(modeOf('a calm film'), 'scenes');
  const peaky: Source = { id: 's', name: 'band', kind: 'video', duration: 30, analysis: { ...an([], 0.05), peaks: [{ t: 5, level: 0.9 }, { t: 15, level: 0.8 }, { t: 25, level: 0.7 }] } };
  const cuts = planCuts([peaky], { text: 'on the beat', target: 12, pace: 'balanced', mode: 'peaks' });
  assert.ok(cuts.length >= 2);
  for (const c of cuts) assert.ok([5, 15, 25].some((p) => c.start <= p + 0.01 && c.end >= p - 1), `cut ${c.start}-${c.end} is around a peak`);
});

test('peaks mode without audio peaks falls back to scenes', () => {
  const quiet: Source = { id: 's', name: 'q', kind: 'video', duration: 20, analysis: an([8], 0.05) };
  assert.ok(planCuts([quiet], { text: 'on the beat', target: 10, pace: 'balanced', mode: 'peaks' }).length >= 1);
});

test('fadesFor: edges only for punchy, dips for smooth, never more than a quarter of a clip', () => {
  const cuts = [0, 1, 2, 3].map((i) => ({ sourceId: 's', name: 'n', start: 0, end: 0.5 + i * 2, role: 'Clip' as const, motion: 0 }));
  const punchy = fadesFor(cuts, 'punchy');
  assert.ok(punchy[0].fadeIn > 0 && punchy[0].fadeOut === 0);
  assert.deepEqual(punchy.slice(1, -1), [{ fadeIn: 0, fadeOut: 0 }, { fadeIn: 0, fadeOut: 0 }]);
  assert.ok(punchy[3].fadeOut > 0);
  const smooth = fadesFor(cuts, 'smooth');
  assert.ok(smooth[1].fadeIn > 0 && smooth[1].fadeOut > 0);
  smooth.forEach((f, i) => assert.ok(f.fadeIn <= (cuts[i].end) * 0.25 + 1e-9 && f.fadeOut <= cuts[i].end * 0.25 + 1e-9));
});

test('play/pause only for the bare command; briefs that start with those words are edits', () => {
  assert.equal(parseIntent('play', [], null).kind, 'play');
  assert.equal(parseIntent('Stop.', [], null).kind, 'pause');
  assert.equal(parseIntent('start with a calm intro', [], null).kind, 'edit');
  assert.equal(parseIntent('stop motion style', [], null).kind, 'edit');
  assert.equal(parseIntent('what is in my clips', [], null).kind, 'tags');
});

test('tagsOf: dark and static footage is tagged, and a clip with no analysis only gets its kind', () => {
  const dark: Source = { id: 'd', name: 'd', kind: 'video', duration: 10, analysis: { ...an([], 0.005), stats: { luma: 0.1 } as never } };
  const tags = tagsOf(dark);
  assert.ok(tags.includes('dark') && tags.includes('static'), tags.join(','));
  assert.deepEqual(tagsOf({ id: 'x', name: 'x', kind: 'image', duration: 0 }), ['image']);
});
