import assert from 'node:assert/strict';
import test from 'node:test';
import { waitlistCsv, waitlistEmail } from '../src/lib/waitlist';

test('emails are trimmed and lower-cased; junk is refused', () => {
  assert.equal(waitlistEmail('  Sam@Example.COM '), 'sam@example.com');
  for (const bad of ['', 'sam', 'sam@host', 'a b@c.com', 'a@b.com,c@d.com', '<a@b.com>', 5, null, `${'a'.repeat(260)}@b.com`]) assert.equal(waitlistEmail(bad), null, String(bad));
});

test('the CSV cannot run formulas in a spreadsheet', () => {
  const csv = waitlistCsv([{ email: '=cmd@x.com', created_at: '2026-12-22' }, { email: 'a@b.co', created_at: '2026-12-22' }]);
  assert.ok(csv.includes(`"'=cmd@x.com"`));
  assert.ok(csv.startsWith('email,joined_at\n'));
  assert.ok(csv.includes('"a@b.co","2026-12-22"'));
});
