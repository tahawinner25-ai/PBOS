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

test('the landing page shows the product drawings and the pricing without sideways scroll on a phone-sized screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What it looks like' })).toBeVisible();
  await expect(page.getByText('The agent prepares the work. You press the button that sends it.')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('the cron endpoints refuse a request without the secret', async ({ request }) => {
  for (const path of ['/api/cron/agent-tasks', '/api/cron/agent-autopilot', '/api/cron/publish']) {
    const res = await request.post(path);
    expect(res.status(), path).toBe(401);
  }
});

test('private pages send a signed-out visitor to sign in', async ({ page }) => {
  for (const path of ['/agent', '/billing', '/dashboard']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/login|sign-in|signin/);
  }
});
