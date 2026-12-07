import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanDeviceMeta, cleanDevicePrompt, DEVICE_PROMPT_MAX, isDeviceModel } from '../src/lib/images/device';

test('only the known on-device model is accepted', () => {
  assert.equal(isDeviceModel('sd-turbo'), true);
  for (const bad of ['SD-TURBO', 'sdxl', '', null, undefined, 3, {}]) assert.equal(isDeviceModel(bad), false);
});

test('prompts are plain, trimmed and capped', () => {
  assert.equal(cleanDevicePrompt('  a watercolor cabin  '), 'a watercolor cabin');
  assert.equal(cleanDevicePrompt('hi'), null);
  assert.equal(cleanDevicePrompt('   '), null);
  assert.equal(cleanDevicePrompt(42), null);
  assert.equal(cleanDevicePrompt('x'.repeat(1000))?.length, DEVICE_PROMPT_MAX);
  const dirty = cleanDevicePrompt('a cabin\u0000 by a lake\u202e');
  assert.ok(dirty && !/[\u0000\u202e]/.test(dirty));
});

test('what the server stores about a device picture is checked', () => {
  assert.deepEqual(cleanDeviceMeta({ model: 'sd-turbo', prompt: 'a cabin by a lake' }), { model: 'sd-turbo', prompt: 'a cabin by a lake' });
  assert.equal(cleanDeviceMeta({ model: 'other', prompt: 'a cabin by a lake' }), null);
  assert.equal(cleanDeviceMeta({ model: 'sd-turbo', prompt: 'a' }), null);
  assert.equal(cleanDeviceMeta(null), null);
  assert.equal(cleanDeviceMeta('sd-turbo'), null);
});
