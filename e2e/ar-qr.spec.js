import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');
const TUNNEL = { kind: 'tunnel', app: 'https://quiet-river.trycloudflare.com/', ar: 'https://quiet-river.trycloudflare.com/ar.html' };

test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, deviceScaleFactor: 1 });

test('the AR camera button opens the computer version, which starts phone access and shows a QR code', async ({ page }) => {
  mkdirSync(RENDER_DIR, { recursive: true });
  await page.addInitScript(() => localStorage.setItem('seesound.lang', 'ja'));
  // The real server would start a Cloudflare tunnel here; the test answers for it: starting, then ready.
  const asked = [];
  await page.route('**/api/phone-url', (route) => {
    asked.push(route.request().method());
    const body = asked.length < 2 ? { state: 'starting', phone: null, reason: null } : { state: 'ready', phone: TUNNEL, reason: null };
    return route.fulfill({ json: body });
  });
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'カメラ' }).click();
  await expect(page).toHaveURL(/ar\.html$/);
  await expect(page.getByRole('button', { name: 'カメラとマイクを開始' })).toBeVisible(); // the computer version
  const panel = page.getByRole('complementary', { name: 'スマホで開く' });
  await expect(panel.getByRole('img', { name: 'スマホでARカメラを開くQRコード' })).toBeVisible();
  await expect(panel.getByRole('link', { name: TUNNEL.ar })).toBeVisible();
  expect(asked[0]).toBe('POST'); // opening the page started phone access
  await page.screenshot({ path: join(RENDER_DIR, 'e2e-ar-qr.png') });
});

test('a phone gets the AR page without the QR panel', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  let asked = 0;
  await page.route('**/api/phone-url', (route) => { asked += 1; return route.fulfill({ json: { state: 'off', phone: null, reason: null } }); });
  await page.addInitScript(() => localStorage.setItem('seesound.lang', 'en'));
  await page.goto('/ar.html');
  await expect(page.getByRole('button', { name: 'Start camera and microphone' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Open on your phone' })).toHaveCount(0);
  expect(asked).toBe(0);
  await context.close();
});
