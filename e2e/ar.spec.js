import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_TONES } from '../src/ar/demoSong.js';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
  });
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

  // Switch to phone landscape and verify HUD cards do not overlap the bottom controls.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  const boxes = await page.evaluate(() => {
    const cards = document.querySelector('.ar-cards')?.getBoundingClientRect();
    const sheet = document.querySelector('.ar-sheet-bottom')?.getBoundingClientRect();
    return {
      cards: cards ? { top: cards.top, bottom: cards.bottom } : null,
      sheet: sheet ? { top: sheet.top, bottom: sheet.bottom } : null,
    };
  });
  expect(boxes.cards).not.toBeNull();
  expect(boxes.sheet).not.toBeNull();
  expect(boxes.cards.bottom).toBeLessThanOrEqual(boxes.sheet.top);
  await page.screenshot({ path: join(RENDER_DIR, 'e2e-ar-landscape.png') });
});
