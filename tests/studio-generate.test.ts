import assert from 'node:assert/strict';
import test from 'node:test';
import { checkGenerateRequest, isRequestId, providerPayload, readPoll, safeResultUrl } from '../src/lib/studio/generate';

test('requests are validated and defaulted to the cheap model', () => {
  const ok = checkGenerateRequest({ prompt: '  a drone shot\nover a beach ' });
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.request.model, 'seedance-lite-t2v');
    assert.equal(ok.request.prompt, 'a drone shot over a beach');
    assert.deepEqual(providerPayload(ok.request), { prompt: 'a drone shot over a beach', aspect_ratio: '16:9', duration: 5, resolution: '480p' });
  }
});

test('anything outside the allowlist is rejected', () => {
  for (const bad of [null, [], { prompt: 5 }, { prompt: 'ab' }, { prompt: 'x'.repeat(601) }, { prompt: 'ok go', model: 'veo3-ultra' }, { prompt: 'ok go', model: '__proto__' },
    { prompt: 'ok go', aspect: '4:5' }, { prompt: 'ok go', duration: 60 }, { prompt: 'ok go', duration: 4.5 }, { prompt: 'ok go', duration: 1 }, { prompt: 'ok go', duration: '5' }]) {
    assert.equal(checkGenerateRequest(bad).ok, false, JSON.stringify(bad));
  }
});

test('provider status is read defensively', () => {
  assert.deepEqual(readPoll({ status: 'processing' }), { state: 'running' });
  assert.deepEqual(readPoll(null), { state: 'running' });
  assert.deepEqual(readPoll({ status: 'Completed', outputs: ['https://cdn.example.com/a.mp4'] }), { state: 'done', url: 'https://cdn.example.com/a.mp4' });
  assert.deepEqual(readPoll({ status: 'completed', output: { url: 'https://cdn.example.com/b.mp4' } }), { state: 'done', url: 'https://cdn.example.com/b.mp4' });
  assert.equal(readPoll({ status: 'completed', outputs: [] }).state, 'failed');
  assert.equal(readPoll({ status: 'failed', error: 'secret detail' }).state, 'failed');
  assert.ok(!JSON.stringify(readPoll({ status: 'failed', error: 'secret detail' })).includes('secret'));
});

test('result urls must be plain https to a named host', () => {
  assert.ok(safeResultUrl('https://cdn.example.com/a.mp4'));
  for (const bad of ['http://cdn.example.com/a.mp4', 'https://127.0.0.1/a', 'https://localhost/a', 'https://10.0.0.1/a', 'https://[::1]/a', 'https://user:pw@cdn.example.com/a', 'https://cdn.example.com:8443/a', 'https://intranet/a', 'file:///etc/passwd', 'not a url'])
    assert.equal(safeResultUrl(bad), null, bad);
});

test('request ids keep to a safe alphabet', () => {
  assert.ok(isRequestId('abc123-DEF_456'));
  for (const bad of ['', 'a/b', '../x', 'abc def', 'x'.repeat(81), 5, null]) assert.equal(isRequestId(bad), false);
});

import { detectGenerateRequest } from '../src/lib/studio/intents';
test('generation requests are read from chat', () => {
  assert.equal(detectGenerateRequest('generate a clip of a sunrise over the sea'), 'a sunrise over the sea');
  assert.equal(detectGenerateRequest('create an AI video of a cat on a skateboard'), 'a cat on a skateboard');
  assert.equal(detectGenerateRequest('make me a 5s b-roll shot of city traffic at night'), 'city traffic at night');
  assert.equal(detectGenerateRequest('make it cinematic'), null);
  assert.equal(detectGenerateRequest('remove the clip of the intro'), null);
});
