import { expect, test } from '@playwright/test';
import { join } from 'node:path';

const SONG = join(process.cwd(), 'public', 'demo', 'demo-song.mp3');

test.beforeEach(async ({ context }) => {
  // Never open a real Cloudflare tunnel from a test.
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
    localStorage.setItem('seesound.ar.effect', 'prism');
    localStorage.setItem('seesound.ar.target', 'speaker');
  });
});

test('a song played on this device starts the effects by itself once its music is heard', async ({ page }) => {
  await page.goto('/ar.html');
  await page.getByLabel('Play a song from this device').setInputFiles(SONG);
  const status = page.getByRole('status').first();
  // No tap needed after choosing the song: the music detector turns the effects on.
  await expect.poll(async () => page.evaluate(() => document.querySelector('.fx-canvas')?.classList.contains('is-on') ?? false),
    { timeout: 20_000, intervals: [250] }).toBe(true);
  await expect(status).not.toHaveText('Waiting for music');
  await expect(page.locator('.fx-overlays')).toHaveAttribute('data-on', 'true');
});

test('music already playing on this device: effects over the whole view, no spotlights', async ({ page }) => {
  await page.goto('/ar.html');
  await page.getByRole('button', { name: 'Try with music playing on this device' }).click();
  await expect.poll(async () => page.evaluate(() => document.querySelector('.fx-canvas')?.classList.contains('is-on') ?? false),
    { timeout: 20_000, intervals: [250] }).toBe(true);
  await expect(page.locator('.screen-fx')).toHaveAttribute('data-mask', '2');
  await expect(page.locator('.stage-light')).toHaveCount(0);
  await page.screenshot({ path: 'testImages/ar-renders/e2e-device-music.png' });
});
