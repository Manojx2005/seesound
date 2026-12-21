import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

// The four frames of the design's "Effects on the screen" row.
const SCREENS = [
  { name: 'phone-portrait', width: 390, height: 844 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'tablet-portrait', width: 834, height: 1194 },
  { name: 'tablet-landscape', width: 1194, height: 834 },
];

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
    localStorage.setItem('seesound.ar.effect', 'prism');
    localStorage.setItem('seesound.ar.target', 'band');
  });
});

const overlaps = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

async function layout(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    const groups = [...document.querySelectorAll('.fx-group')].map((g) => {
      const r = g.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    return {
      groups, cards: rect('.ar-cards'), staff: rect('.staff-strip'), sheet: rect('.ar-sheet-bottom'), top: rect('.ar-top'),
      canvasOn: document.querySelector('.fx-canvas')?.classList.contains('is-on') ?? false,
      view: { width: innerWidth, height: innerHeight },
    };
  });
}

test('screen effects draw over the band and the picker fits every screen and orientation', async ({ page }) => {
  mkdirSync(RENDER_DIR, { recursive: true });
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/ar.html');
  await page.getByRole('button', { name: 'Start camera and microphone' }).click();

  // Music from the fake mic switches the effects on, and the shader draws the camera through them.
  await expect.poll(async () => (await layout(page)).canvasOn, { timeout: 20_000, intervals: [250] }).toBe(true);
  await expect(page.getByRole('slider', { name: 'Stage and audience line' })).toBeVisible();

  for (const size of SCREENS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(400);
    const box = await layout(page);
    for (const group of box.groups) {
      expect(group.left, `${size.name}: picker inside the view`).toBeGreaterThanOrEqual(0);
      expect(group.right, `${size.name}: picker inside the view`).toBeLessThanOrEqual(box.view.width);
      expect(group.top, `${size.name}: picker inside the view`).toBeGreaterThanOrEqual(0);
      expect(overlaps(group, box.sheet), `${size.name}: picker clear of the controls ${JSON.stringify({ group, sheet: box.sheet })}`).toBeFalsy();
      expect(overlaps(group, box.cards), `${size.name}: picker clear of the chord cards`).toBeFalsy();
      expect(overlaps(group, box.staff), `${size.name}: picker clear of the staff`).toBeFalsy();
      expect(overlaps(group, box.top), `${size.name}: picker clear of the top bar`).toBeFalsy();
    }
    if (size.width > size.height) {
      expect(box.groups[0].left, `${size.name}: picker on the right edge`).toBeGreaterThan(size.width / 2);
    } else {
      expect(box.groups[0].top, `${size.name}: picker at the bottom`).toBeGreaterThan(size.height / 2);
    }
    expect(box.canvasOn, `${size.name}: effects still drawing`).toBe(true);
    await page.screenshot({ path: join(RENDER_DIR, `e2e-fx-${size.name}.png`) });
  }

  // Music from a speaker (a presentation): no crowd line, the effects cover the whole view.
  await page.getByRole('button', { name: 'Speaker' }).click();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.screen-fx')).toHaveAttribute('data-mask', '2');
  await page.screenshot({ path: join(RENDER_DIR, 'e2e-fx-speaker.png') });

  expect(errors.filter((e) => /shader|WebGL/i.test(e))).toEqual([]);
});
