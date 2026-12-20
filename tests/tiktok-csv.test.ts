import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCount, parseCsv, parseDate, tiktokRows } from '../src/lib/integrations/tiktok-csv';

const now = new Date('2026-12-20T12:00:00Z');

test('csv: quotes, doubled quotes, newlines in a cell, BOM, semicolons', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
  assert.deepEqual(parseCsv('a,b\r\n"line1\nline2",2'), [['a', 'b'], ['line1\nline2', '2']]);
  assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
});

test('dates: several layouts, impossible and future ones rejected', () => {
  assert.equal(parseDate('2026-12-05 14:30', now), '2026-12-05T14:30:00.000Z');
  assert.equal(parseDate('12/05/2026', now), '2026-12-05T12:00:00.000Z');
  assert.equal(parseDate('25/12/2025', now), '2025-12-25T12:00:00.000Z');
  assert.equal(parseDate('Dec 5, 2026', now), '2026-12-05T12:00:00.000Z');
  assert.equal(parseDate('5 Dec 2026', now), '2026-12-05T12:00:00.000Z');
  assert.equal(parseDate('2026-02-31', now), null);
  assert.equal(parseDate('2027-06-01', now), null);
  assert.equal(parseDate('soon', now), null);
});

test('counts: plain whole numbers only', () => {
  assert.equal(parseCount('1,234'), 1234);
  assert.equal(parseCount(' 12 '), 12);
  assert.equal(parseCount('1.2K'), null);
  assert.equal(parseCount('-5'), null);
  assert.equal(parseCount(''), null);
  assert.equal(parseCount(undefined), null);
});

test('a TikTok Studio style export becomes post rows; bad rows are skipped and counted', () => {
  const csv = [
    'Video title,Post time,Video views,Likes,Comments,Shares,Video link',
    '"My first, best video",2026-12-01 10:00,"12,500",900,40,25,https://www.tiktok.com/@me/video/7300000000000000001',
    'Second one,2026-11-20,800,50,3,2,',
    'No date,,500,1,1,1,',
    'Bad views,2026-11-10,lots,1,1,1,',
    'Second one,2026-11-20,999,60,4,3,',
  ].join('\n');
  const r = tiktokRows(parseCsv(csv), now);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.result.rows.length, 2);
  assert.equal(r.result.skipped, 3);
  const [a, b] = r.result.rows;
  assert.equal(a.external_id, 'tt:7300000000000000001');
  assert.equal(a.views, 12500);
  assert.equal(a.title, 'My first, best video');
  assert.equal(a.platform, 'TikTok');
  assert.equal(a.source, 'tiktok_csv');
  assert.equal(b.external_url, null);
  assert.match(b.external_id, /^csv:2026-11-20T12:00:second-one$/);
  assert.equal(b.saves, null);
  assert.ok(r.result.notes.some((n) => /no saves column/.test(n)));
});

test('missing columns and empty files give a clear error, never an empty success', () => {
  assert.equal(tiktokRows(parseCsv('Title,Likes\nx,1'), now).ok, false);
  assert.equal(tiktokRows(parseCsv('only a header'), now).ok, false);
  assert.equal(tiktokRows(parseCsv('Post time,Views\nnot a date,5'), now).ok, false);
});

test('a link that is not TikTok is not stored', () => {
  const r = tiktokRows(parseCsv('Post time,Views,Link\n2026-12-01,10,https://evil.example/video/123456789012'), now);
  assert.ok(r.ok && r.result.rows[0].external_url === null);
});
