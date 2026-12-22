import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_TONES } from '../src/ar/demoSong.js';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
    localStorage.setItem('seesound.ar.effect', 'prism');
    localStorage.setItem('seesound.ar.target', 'band'); // stage beams belong to the ribbons, and to a band
    localStorage.setItem('seesound.ar.showScore', 'true'); // this test reads the chord cards and the staff
  });
  // Never open a real Cloudflare tunnel from a test.
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
});

test('AR detects fake-mic chords, labels stage beams, draws the staff, and adapts to landscape', async ({ page }) => {
  mkdirSync(RENDER_DIR, { recursive: true });
  await page.goto('/ar.html?debug');
  await page.getByRole('button', { name: 'Start camera and microphone' }).click();

  let matched = null;
  await expect.poll(async () => {
    const reading = await page.evaluate(() => {
      const now = document.querySelector('.ar-card .ar-card-chord')?.textContent?.trim() ?? '';
      const lamps = [...document.querySelectorAll('.stage-lamps li:not(.is-melody)')].map((el) => el.textContent?.trim() ?? '');
      const staffHeads = document.querySelectorAll('.staff-now .staff-head').length;
      const hasCamera = document.querySelector('.ar-root')?.classList.contains('has-camera') ?? false;
      return { now, lamps, staffHeads, hasCamera };
    });
    const expectedLamps = DEMO_TONES[reading.now];
    const ok = Boolean(expectedLamps)
      && reading.lamps.length === expectedLamps.length
      && expectedLamps.every((tone, i) => reading.lamps[i] === tone)
      && reading.staffHeads === 3
      && reading.hasCamera;
    if (ok) matched = reading;
    return ok;
  }, { timeout: 15_000, intervals: [250] }).toBe(true);

  expect(matched.now).toMatch(/^(C|Am|F|G)$/);
  await page.screenshot({ path: join(RENDER_DIR, 'e2e-ar-portrait.png') });

  // Switch to phone landscape and verify the chord cards stay clear of the effect column and the stop button.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  const boxes = await page.evaluate(() => {
    const rect = (s) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    return { cards: rect('.ar-cards'), effects: rect('.hud-effects'), stop: rect('.hud-stop') };
  });
  const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  expect(boxes.cards).not.toBeNull();
  expect(overlaps(boxes.cards, boxes.effects)).toBe(false);
  expect(overlaps(boxes.cards, boxes.stop)).toBe(false);
  await page.screenshot({ path: join(RENDER_DIR, 'e2e-ar-landscape.png') });
});
