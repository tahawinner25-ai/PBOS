import { expect, test } from '@playwright/test';

// Public pages only: no sign-in and no data is created. Signed-in flows (Agent, Studio) need a test account and are not here yet.

test('the landing page loads with pricing and no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/analytics|posthog|plausible|clerk|favicon|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/PBOS/);
  await expect(page.getByRole('heading', { name: 'Pricing' })).toBeVisible();
  await expect(page.getByText('Free', { exact: true }).first()).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('no sideways scrolling on the landing page', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('the app can be installed: manifest and icons are served', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const m = await res.json();
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('/dashboard');
  for (const icon of m.icons as Array<{ src: string }>) {
    const r = await request.get(icon.src);
    expect(r.status(), icon.src).toBe(200);
    expect(r.headers()['content-type']).toContain('image/png');
  }
});

test('the health endpoint answers', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
});

test('a signed-out visitor to a private page is sent to sign in, not shown an error', async ({ page }) => {
  const res = await page.goto('/studio');
  expect(res?.status()).toBeLessThan(400);
  await expect(page).toHaveURL(/login|sign-in|signin/);
});

test('public pages the app links to all load', async ({ request }) => {
  for (const path of ['/privacy', '/terms', '/security', '/data-deletion', '/accessibility', '/blog', '/demo']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
  }
});
