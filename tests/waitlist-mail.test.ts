import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gmailMessage, joinedMail, leaveLinks, mailerFrom, mailRequest, openMail, parseSender } from '../src/lib/waitlist-mail';

test('sender: a bare or named address, nothing else', () => {
  assert.deepEqual(parseSender('PBOS <hello@example.com>'), { email: 'hello@example.com', name: 'PBOS' });
  assert.deepEqual(parseSender(' hello@example.com '), { email: 'hello@example.com', name: 'PBOS' });
  for (const bad of [undefined, '', 'PBOS', 'a@b', 'x <a@b.co> y', 'a@b.co, c@d.co']) assert.equal(parseSender(bad), null, String(bad));
});

test('email is off without a sender and a key; Resend wins over Brevo', () => {
  assert.equal(mailerFrom({ RESEND_API_KEY: 'k' }), null);
  assert.equal(mailerFrom({ EMAIL_FROM: 'a@b.co' }), null);
  assert.equal(mailerFrom({ EMAIL_FROM: 'a@b.co', BREVO_API_KEY: 'b' })?.provider, 'brevo');
  assert.equal(mailerFrom({ EMAIL_FROM: 'a@b.co', BREVO_API_KEY: 'b', RESEND_API_KEY: 'r' })?.provider, 'resend');
});

test('each provider gets the key in a header only, and a one-click unsubscribe', () => {
  const mail = { to: 'x@example.com', subject: 's', text: 't', unsubscribeUrl: 'https://p.example/u', idempotencyKey: 'i/1' };
  for (const provider of ['resend', 'brevo'] as const) {
    const r = mailRequest({ provider, key: 'SECRET', from: { email: 'a@b.co', name: 'PBOS' } }, mail);
    assert.ok(r.url.startsWith('https://'));
    assert.ok(Object.values(r.headers).some((v) => v.includes('SECRET')));
    assert.ok(!r.body.includes('SECRET') && !r.url.includes('SECRET'));
    assert.equal(JSON.parse(r.body).headers['List-Unsubscribe'], '<https://p.example/u>');
  }
});

test('every waitlist email carries the leave link', () => {
  const { page, oneClick } = leaveLinks('https://p.example', 'abc');
  assert.equal(page, 'https://p.example/waitlist/leave?token=abc');
  assert.equal(oneClick, 'https://p.example/api/waitlist/leave?token=abc');
  assert.ok(joinedMail(page, { confirm: 'https://p.example/c', invite: 'https://p.example/i', status: 'https://p.example/s' }).text.includes(page));
  const open = openMail('https://p.example', page);
  assert.ok(open.text.includes(page) && open.text.includes('https://p.example/signup'));
});

test('Gmail needs no domain: address plus app password, sent as that account', () => {
  const config = mailerFrom({ GMAIL_USER: 'me@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' });
  assert.deepEqual(config, { provider: 'gmail', key: 'abcdefghijklmnop', from: { email: 'me@gmail.com', name: 'PBOS' } });
  assert.equal(mailerFrom({ GMAIL_USER: 'me@gmail.com' }), null);
  assert.equal(mailerFrom({ GMAIL_USER: 'me@gmail.com', GMAIL_APP_PASSWORD: 'x', EMAIL_FROM: 'Taha <other@b.co>' })?.from.email, 'me@gmail.com');
  assert.ok(config?.provider === 'gmail');
  const message = gmailMessage(config, { to: 'x@example.com', subject: 's', text: 't', unsubscribeUrl: 'https://p.example/u' });
  assert.equal(message.headers['List-Unsubscribe'], '<https://p.example/u>');
  assert.ok(!JSON.stringify(message).includes(config.key));
});

test('the joined email carries the confirm, invite and place links', () => {
  const text = joinedMail('https://p.example/leave', { confirm: 'https://p.example/c', invite: 'https://p.example/i', status: 'https://p.example/s' }).text;
  for (const link of ['/c', '/i', '/s']) assert.ok(text.includes(`https://p.example${link}`), link);
});
