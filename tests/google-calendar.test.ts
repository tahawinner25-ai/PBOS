import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventBody } from '../src/lib/integrations/google-calendar';
import { toolByName } from '../src/lib/agent/tools/specs';

const base = { title: 'Send draft to Acme', date: '2027-01-31', duration_minutes: 90, time_zone: 'Africa/Casablanca', notes: null };
const parse = (args: unknown) => toolByName('add_calendar_event')!.parse(args, { now: new Date('2027-01-02T00:00:00Z'), userNumbers: new Set(), allowedNumbers: new Set() });

test('all-day events end the next day; timed events roll over midnight', () => {
  assert.deepEqual(eventBody({ ...base, time: null }).end, { date: '2027-02-01' });
  assert.deepEqual(eventBody({ ...base, time: '23:00' }).end, { dateTime: '2027-02-01T00:30:00', timeZone: 'Africa/Casablanca' });
});

test('adding an event needs approval and a real date, time and zone', () => {
  assert.equal(toolByName('add_calendar_event')!.tier, 'change');
  assert.ok(parse({ title: base.title, date: base.date }).ok);
  assert.ok(parse({ title: base.title, date: base.date, time: '09:30', time_zone: 'Africa/Casablanca' }).ok);
  assert.equal(parse({ title: base.title, date: base.date, time: '09:30' }).ok, false);
  assert.equal(parse({ title: base.title, date: '2026-01-01' }).ok, false);
  assert.equal(parse({ title: base.title, date: base.date, attendees: ['a@b.co'] }).ok, false);
});
