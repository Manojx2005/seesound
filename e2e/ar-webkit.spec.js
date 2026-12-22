import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
    localStorage.setItem('seesound.ar.target', 'band'); // stage beams belong to a band
  });
});

test('AR page loads and runs cleanly in WebKit without cross-origin isolation', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/ar.html');
  const env = await page.evaluate(() => ({
    isolated: Boolean(globalThis.crossOriginIsolated),
    hasWebAudio: Boolean(globalThis.AudioContext ?? globalThis.webkitAudioContext),
  }));
  console.log('WEBKIT_ENV:', JSON.stringify(env));
  expect(env.isolated).toBe(false);

  await page.getByRole('button', { name: 'Demo' }).click();
  if (env.hasWebAudio) {
    await expect.poll(async () => page.locator('.stage-beams polygon').count(), { timeout: 15_000, intervals: [250] })
      .toBeGreaterThanOrEqual(3);
  } else {
    // Windows Playwright WebKit (WinCairo) is compiled without Web Audio; confirm graceful localized error.
    await expect(page.getByRole('alert').filter({ hasText: 'no Web Audio' })).toBeVisible();
  }
  expect(pageErrors).toEqual([]);
});
