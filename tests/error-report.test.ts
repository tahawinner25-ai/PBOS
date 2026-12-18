import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildEnvelope, parseDsn, scrub } from '../src/lib/error-report';

test('parseDsn reads a Sentry DSN and rejects junk', () => {
  assert.deepEqual(parseDsn('https://abc123@o1.ingest.sentry.io/4507'), { endpoint: 'https://o1.ingest.sentry.io/api/4507/envelope/', key: 'abc123' });
  assert.equal(parseDsn(undefined), null);
  assert.equal(parseDsn('not a url'), null);
  assert.equal(parseDsn('https://o1.ingest.sentry.io/4507'), null);
  assert.equal(parseDsn('ftp://k@host/1'), null);
});

test('scrub removes emails, tokens, query strings and long opaque ids', () => {
  const s = scrub('failed for maria@example.com with sk_live_abcdefgh12345678 at /page?token=secret123 id 0123456789abcdef0123456789abcdef01');
  assert.ok(!s.includes('maria@') && !s.includes('sk_live') && !s.includes('secret123') && !s.includes('0123456789abcdef0123456789abcdef01'));
  assert.equal(scrub('word '.repeat(200), 50).length, 50);
  assert.equal(scrub('x'.repeat(1000), 50), '[redacted]');
});

test('the envelope carries only the scrubbed error, route and release', () => {
  const dsn = parseDsn('https://k@o1.ingest.sentry.io/9')!;
  const env = buildEnvelope(Object.assign(new Error('bad thing for a@b.co'), { stack: 'Error: x\n    at fn (/var/task/a.js:1:1)' }), { source: 'server', route: '/billing?x=1' }, dsn, { release: 'abc', environment: 'production' });
  const [, , event] = env.split('\n').map((l) => JSON.parse(l));
  assert.equal(event.transaction, '/billing');
  assert.equal(event.release, 'abc');
  assert.ok(!env.includes('a@b.co'));
  assert.equal(event.exception.values[0].type, 'Error');
});
