import assert from 'node:assert/strict';
import test from 'node:test';
import { isOwnerEmail, referralCode, waitlistCsv, waitlistEmail, waitlistLinks } from '../src/lib/waitlist';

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

test('invite codes are strict, and the invite link never holds a secret', () => {
  assert.equal(referralCode('0123456789'), '0123456789');
  for (const bad of ['', 'ABCDEF0123', '012345678', "0123456789' or 1", 5, null]) assert.equal(referralCode(bad), null, String(bad));
  const links = waitlistLinks('https://p.example', { token: 'T', confirm_token: 'C', referral_code: '0123456789' });
  assert.equal(links.invite, 'https://p.example/?ref=0123456789#waitlist');
  assert.ok(!links.invite.includes('T') && !links.invite.includes('C'));
});

test('owner addresses come from OWNER_EMAILS only', () => {
  assert.ok(isOwnerEmail('Me@Example.com', ' me@example.com, other@example.com'));
  assert.ok(!isOwnerEmail('you@example.com', 'me@example.com'));
  assert.ok(!isOwnerEmail('me@example.com', undefined));
});
