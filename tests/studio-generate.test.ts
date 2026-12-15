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

import { cleanClipPlan } from '../src/lib/agent/handoff';
const IMG = '4a4a4a4a-4a4a-4a4a-8a4a-4a4a4a4a4a4a';

test('each model keeps to its own lengths, shapes and payload', () => {
  const wan = checkGenerateRequest({ model: 'wan2.7-text-to-video', prompt: 'a calm lake', aspect: '9:16', duration: 6 });
  assert.ok(wan.ok);
  if (wan.ok) assert.deepEqual(providerPayload(wan.request), { prompt: 'a calm lake', aspect_ratio: '9:16', duration: 6, resolution: '720p' });
  const ltx = checkGenerateRequest({ model: 'ltx-2-fast-text-to-video', prompt: 'a calm lake', duration: 8 });
  assert.ok(ltx.ok);
  if (ltx.ok) assert.deepEqual(providerPayload(ltx.request), { prompt: 'a calm lake', duration: 8, generate_audio: false });
  assert.equal(checkGenerateRequest({ model: 'ltx-2-fast-text-to-video', prompt: 'a calm lake', duration: 5 }).ok, false, 'LTX starts at 6 s');
  assert.equal(checkGenerateRequest({ model: 'ltx-2-fast-text-to-video', prompt: 'a calm lake', duration: 7 }).ok, false);
});

test('image-to-video needs one of the creator\'s pictures, and text models refuse one', () => {
  assert.equal(checkGenerateRequest({ model: 'happywan-image-to-video', prompt: 'slow push in' }).ok, false);
  assert.equal(checkGenerateRequest({ model: 'happywan-image-to-video', prompt: 'slow push in', imageAssetId: 'http://evil.example/x.png' }).ok, false);
  const ok = checkGenerateRequest({ model: 'happywan-image-to-video', prompt: 'slow push in', imageAssetId: IMG });
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(providerPayload(ok.request, 'https://signed.example.com/a.png?t=1'), { prompt: 'slow push in', image_url: 'https://signed.example.com/a.png?t=1', aspect_ratio: '16:9', duration: 5, resolution: '480p', audio: false });
  assert.equal(checkGenerateRequest({ prompt: 'a calm lake', imageAssetId: IMG }).ok, false);
});

test('the agent may suggest a text model, never an image model or an unknown one', () => {
  const base = { title: 'Lake', prompt: 'slow drone shot over a misty lake at sunrise' };
  const ok = cleanClipPlan({ ...base, model: 'wan2.7-text-to-video', seconds: 6 });
  assert.ok(ok.ok && ok.value.model === 'wan2.7-text-to-video');
  assert.equal(cleanClipPlan({ ...base, model: 'happywan-image-to-video' }).ok, false);
  assert.equal(cleanClipPlan({ ...base, model: 'veo3' }).ok, false);
  assert.equal(cleanClipPlan({ ...base, model: 'ltx-2-fast-text-to-video', seconds: 5 }).ok, false);
  assert.ok(cleanClipPlan(base).ok);
});
