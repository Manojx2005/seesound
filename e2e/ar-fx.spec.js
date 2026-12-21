import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

// The four frames of the design's "Effects on the screen" row, plus small and short screens.
const SCREENS = [
  { name: 'phone-portrait', width: 390, height: 844 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'tablet-portrait', width: 834, height: 1194 },
  { name: 'tablet-landscape', width: 1194, height: 834 },
  { name: 'small-phone-portrait', width: 320, height: 568 },
  { name: 'small-phone-landscape', width: 667, height: 375 },
  { name: 'short-desktop-window', width: 1917, height: 420 },
];

// Japanese labels are wider, so every layout is checked in both languages.
const LANGS = [
  { lang: 'en', start: 'Start camera and microphone', settings: 'Settings', speaker: 'Speaker' },
  { lang: 'ja', start: 'カメラとマイクを開始', settings: '設定', speaker: 'スピーカー' },
];

async function useSettings(context, lang) {
  // Never open a real Cloudflare tunnel from a test.
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
  await context.addInitScript((value) => {
    localStorage.setItem('seesound.lang', value);
    localStorage.setItem('seesound.ar.effect', 'prism');
    localStorage.setItem('seesound.ar.target', 'band');
    localStorage.removeItem('seesound.ar.showScore');
  }, lang);
}

const overlaps = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

async function layout(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    const controls = [...document.querySelectorAll('.hud-top .hud-pill, .hud-top button, .hud-effect, .hud-stop')]
      .map((el) => ({ label: el.textContent || el.getAttribute('aria-label'), ...rect(el) }));
    const effects = [...document.querySelectorAll('.hud-effect')].map((el) => rect(el));
    return {
      controls, effects, top: rect(document.querySelector('.hud-top')), bottom: rect(document.querySelector('.hud-effects')),
      stop: rect(document.querySelector('.hud-stop')),
      clutter: ['.ar-cards', '.staff-strip', '.ar-sheet-bottom', '.crowd-line', '.ar-settings'].filter((s) => document.querySelector(s)),
      canvasOn: document.querySelector('.fx-canvas')?.classList.contains('is-on') ?? false,
      view: { width: innerWidth, height: innerHeight },
    };
  });
}

for (const words of LANGS) test(`the camera screen follows the design on every screen and orientation (${words.lang})`, async ({ page, context }) => {
  await useSettings(context, words.lang);
  mkdirSync(RENDER_DIR, { recursive: true });
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/ar.html');
  await page.getByRole('button', { name: words.start }).click();

  // Music from the fake mic switches the effects on, and the shader draws the camera through them.
  await expect.poll(async () => (await layout(page)).canvasOn, { timeout: 20_000, intervals: [250] }).toBe(true);

  for (const size of SCREENS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(400);
    const box = await layout(page);
    expect(box.clutter, `${size.name}: only the HUD on the camera screen`).toEqual([]);
    for (const c of box.controls) {
      const where = `${size.name}: "${c.label}" fully visible ${JSON.stringify(c)}`;
      expect(c.left, where).toBeGreaterThanOrEqual(0);
      expect(c.right, where).toBeLessThanOrEqual(box.view.width);
      expect(c.top, where).toBeGreaterThanOrEqual(0);
      expect(c.bottom, where).toBeLessThanOrEqual(box.view.height);
    }
    expect(overlaps(box.top, box.bottom), `${size.name}: top bar clear of the effect bar`).toBeFalsy();
    expect(overlaps(box.top, box.stop), `${size.name}: top bar clear of the stop button`).toBeFalsy();
    const tops = new Set(box.effects.map((e) => Math.round(e.top)));
    const lefts = new Set(box.effects.map((e) => Math.round(e.left)));
    if (size.width > size.height) {
      expect(lefts.size, `${size.name}: effects in one column`).toBe(1);
      expect(box.bottom.left, `${size.name}: column on the right edge`).toBeGreaterThan(size.width / 2);
    } else {
      expect(tops.size, `${size.name}: effects on one line`).toBe(1);
      expect(box.bottom.top, `${size.name}: effect bar at the bottom`).toBeGreaterThan(size.height / 2);
    }
    expect(box.canvasOn, `${size.name}: effects still drawing`).toBe(true);
    await page.screenshot({ path: join(RENDER_DIR, `e2e-fx-${words.lang}-${size.name}.png`) });
  }

  // Music from a speaker (a presentation): chosen in the settings, the effects cover the whole view.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: words.settings }).click();
  await page.screenshot({ path: join(RENDER_DIR, `e2e-fx-${words.lang}-settings.png`) });
  await page.getByRole('button', { name: words.speaker }).click();
  await expect(page.locator('.screen-fx')).toHaveAttribute('data-mask', '2');

  expect(errors.filter((e) => /shader|WebGL/i.test(e))).toEqual([]);
});
