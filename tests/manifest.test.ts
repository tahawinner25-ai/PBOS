import assert from 'node:assert/strict';
import { test } from 'node:test';
import manifest from '../src/app/manifest';

test('the web app manifest makes PBOS installable and opens on the dashboard', () => {
  const m = manifest();
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/dashboard');
  const sizes = (m.icons ?? []).map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  for (const i of m.icons ?? []) assert.match(i.src, /^\/pwa-icon\/(192|512)$/);
});
