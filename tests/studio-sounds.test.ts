import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioPath, cleanSoundQuery, isAllowedSoundUrl, isSoundId, numericId, parseSearch, rankSounds, searchUrl, sniffAudio, toSound } from '../src/lib/studio/sounds';

const ID = '1b2c3d4e-1111-4222-8333-444455556666';
const rec = (over: Record<string, unknown> = {}) => ({ id: ID, title: 'Whoosh 1', creator: 'someone', license: 'cc0', duration: 1500, filetype: 'mp3', url: 'https://cdn.freesound.org/previews/1/2_3-hq.mp3', foreign_landing_url: 'https://freesound.org/s/2/', tags: [{ name: 'whoosh' }], ...over });

test('queries are cleaned and bounded', () => {
  assert.equal(cleanSoundQuery('  calm   lofi!! '), 'calm lofi');
  assert.equal(cleanSoundQuery('a'), null);
  assert.equal(cleanSoundQuery('x'.repeat(61)), null);
  assert.equal(cleanSoundQuery(42), null);
  assert.equal(cleanSoundQuery('hi\u202e there'), 'hi there');
});

test('only CC0 / public domain sounds from allowed hosts are accepted', () => {
  assert.ok(toSound(rec()));
  assert.ok(toSound(rec({ license: 'pdm' })));
  for (const license of ['by', 'by-nc', 'by-sa', 'cc-by', '']) assert.equal(toSound(rec({ license })), null, license);
  for (const url of ['http://cdn.freesound.org/a.mp3', 'https://evil.example/a.mp3', 'https://cdn.freesound.org.evil.example/a.mp3', 'https://user@cdn.freesound.org/a.mp3', 'https://cdn.freesound.org:8443/a.mp3', 'file:///etc/passwd', 'https://169.254.169.254/x']) assert.equal(toSound(rec({ url })), null, url);
  assert.ok(isAllowedSoundUrl('https://upload.wikimedia.org/a.ogg') && isAllowedSoundUrl('https://ia800.us.archive.org/a.mp3'));
  assert.equal(toSound(rec({ id: 'not-a-uuid' })), null);
  assert.equal(toSound(rec({ duration: 0 })), null);
  assert.equal(toSound(rec({ duration: 700_000 })), null);
  assert.equal(toSound(rec({ filetype: 'exe' })), null);
  assert.equal(toSound(null), null);
});

test('ranking prefers a useful length', () => {
  const mk = (seconds: number) => ({ ...toSound(rec({ duration: seconds * 1000 }))!, id: `${seconds}` });
  assert.deepEqual(rankSounds([mk(5), mk(100), mk(400)], 'music').map((s) => s.id), ['100', '400', '5']);
  assert.deepEqual(rankSounds([mk(30), mk(2), mk(9)], 'sfx').map((s) => s.id), ['2', '9', '30']);
  assert.equal(parseSearch({ results: [rec(), rec({ license: 'by' }), 'junk'] }, 'sfx').length, 1);
  assert.equal(parseSearch(null, 'sfx').length, 0);
});

test('the search asks for licences with no credit duty and the right category', () => {
  const u = new URL(searchUrl('calm lofi', 'music'));
  assert.equal(u.searchParams.get('license'), 'cc0,pdm');
  assert.equal(u.searchParams.get('category'), 'music');
  assert.equal(new URL(searchUrl('pop', 'sfx')).searchParams.get('category'), 'sound_effect');
});

test('audio is recognised by its bytes', () => {
  const b = (...n: number[]) => new Uint8Array([...n, ...new Array(20).fill(0)]);
  assert.equal(sniffAudio(b(0x49, 0x44, 0x33)), 'audio/mpeg');
  assert.equal(sniffAudio(b(0xff, 0xfb)), 'audio/mpeg');
  assert.equal(sniffAudio(b(0x4f, 0x67, 0x67, 0x53)), 'audio/ogg');
  assert.equal(sniffAudio(b(0x66, 0x4c, 0x61, 0x43)), 'audio/flac');
  assert.equal(sniffAudio(new TextEncoder().encode('<html><body>not audio</body></html>')), null);
  assert.equal(sniffAudio(new Uint8Array(4)), null);
});

test('ids and addresses', () => {
  assert.ok(isSoundId(ID) && !isSoundId('../../etc') && !isSoundId(undefined));
  assert.equal(numericId(ID), numericId(ID));
  assert.ok(Number.isInteger(numericId(ID)) && numericId(ID) >= 0);
  assert.equal(audioPath(ID), `/api/sounds/audio?id=${ID}`);
});
