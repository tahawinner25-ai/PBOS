import assert from 'node:assert/strict';
import test from 'node:test';
import { studioAiSettings } from '../src/lib/studio/ai-settings';

test('DeepSeek settings still work as before', () => {
  const s = studioAiSettings({ DEEPSEEK_API_KEY: 'k' });
  assert.deepEqual(s && { model: s.model, baseUrl: s.baseUrl }, { model: 'deepseek-flash', baseUrl: 'https://api.deepseek.com' });
  assert.equal(studioAiSettings({}), null);
  assert.equal(studioAiSettings({ DEEPSEEK_API_KEY: 'k', DEEPSEEK_BASE_URL: 'http://insecure.test' }), null);
});

test('a custom provider wins over DeepSeek and needs key, model and https URL together', () => {
  const env = { DEEPSEEK_API_KEY: 'd', STUDIO_AI_API_KEY: 'c', STUDIO_AI_MODEL: 'some-model', STUDIO_AI_BASE_URL: 'https://api.example.test/v1/' };
  const s = studioAiSettings(env);
  assert.deepEqual(s && { key: s.apiKey, model: s.model, baseUrl: s.baseUrl }, { key: 'c', model: 'some-model', baseUrl: 'https://api.example.test/v1' });
  assert.equal(studioAiSettings({ ...env, STUDIO_AI_MODEL: '' }), null);
  assert.equal(studioAiSettings({ ...env, STUDIO_AI_BASE_URL: 'http://x.test' }), null);
});

test('STUDIO_AI_PROVIDER=main turns the dedicated provider off', () => {
  assert.equal(studioAiSettings({ DEEPSEEK_API_KEY: 'd', STUDIO_AI_PROVIDER: 'main' }), null);
  assert.equal(studioAiSettings({ DEEPSEEK_API_KEY: 'd', STUDIO_AI_PROVIDER: 'Main ' }), null);
});
