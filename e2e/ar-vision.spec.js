import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');
const SCREENS = [[390, 844], [844, 390], [834, 1194], [1194, 834], [320, 568], [667, 375]];
const LANGS = [
  { lang: 'en', demo: 'Demo', garden: 'My garden', flower: 'This song’s flower', keep: 'Keep', name: 'Song name', looks: ['Bloom', 'Door', 'World'], stop: 'Stop' },
  { lang: 'ja', demo: 'デモ', garden: 'わたしの庭', flower: 'この曲の花', keep: '庭に残す', name: '曲の名前', looks: ['花', 'とびら', '世界'], stop: '停止' },
];

/** Every button of the page on top that is not wholly inside the view. */
const outside = (page, root) => page.evaluate((selector) => [...document.querySelectorAll(`${selector} button:not(.ar-tap), ${selector} input`)]
  .filter((el) => !el.closest('.garden-bed'))
  .map((el) => ({ name: el.textContent || el.getAttribute('aria-label'), box: el.getBoundingClientRect() }))
  .filter(({ box }) => box.left < 0 || box.top < 0 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5).map(({ name }) => name), root);

for (const words of LANGS) test(`every look draws, and a song's flower can be kept (${words.lang})`, async ({ page, context }) => {
  test.setTimeout(150_000);
  mkdirSync(RENDER_DIR, { recursive: true });
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
  await context.addInitScript((lang) => {
    localStorage.setItem('seesound.lang', lang);
    Object.defineProperty(navigator, 'canShare', { value: () => false }); // no share menu in a test: the picture is saved instead
  }, words.lang);
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (error) => errors.push(String(error)));
  const shot = (name) => page.screenshot({ path: join(RENDER_DIR, `vision-${words.lang}-${name}.png`) });

  await page.goto('/ar.html');
  await page.getByRole('button', { name: words.demo, exact: true }).click();
  await expect(page.locator('.fx-canvas.is-on')).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(9000);
  for (const look of words.looks) {
    await page.getByRole('button', { name: look, exact: true }).click();
    await expect(page.locator('.fx-canvas.is-on')).toBeAttached({ timeout: 20_000 });
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(1100);
      expect(await outside(page, '.ar-root'), `${look} at ${width}×${height}`).toEqual([]);
      await shot(`${words.looks.indexOf(look)}-${width}x${height}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  }

  await page.getByRole('button', { name: words.looks[0], exact: true }).click();
  await page.mouse.click(120, 420); // it moves to where the screen is pressed
  await page.waitForTimeout(1500);
  await shot('0-moved');
  await page.getByRole('button', { name: words.flower }).click({ timeout: 30_000 });
  await page.waitForTimeout(1600);
  await shot('keep');
  for (const [width, height] of SCREENS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    expect(await outside(page, '.flower-sheet'), `flower at ${width}×${height}`).toEqual([]);
    await shot(`keep-${width}x${height}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('textbox', { name: words.name }).fill('Evening Train');
  await page.waitForTimeout(600); // the picture is made again with the name
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), page.locator('.flower-actions .is-main').click({ timeout: 15_000 })]);
  await download.saveAs(join(RENDER_DIR, `vision-${words.lang}-card.png`));
  await page.getByRole('button', { name: words.keep, exact: true }).click();
  await expect(page.locator('.garden-bed li')).toHaveCount(1);
  // A fuller garden, as it will look after a while.
  await page.evaluate(() => {
    const [mine] = JSON.parse(localStorage.getItem('seesound.garden'));
    const more = [[8, 7, 8, 1], [10, 11, 5, 0], [1, 4, 6, 0.6], [6, 5, 7, 0.35], [9, 0, 8, 0.6], [3, 4, 5, 0], [2, 1, 6, 1]].map(([heart, edge, petals, point], i) => ({ id: `f${i}`, addedAt: 1.79e12 + i * 9e7, name: null, heart, edge, petals, point, seed: i * 7 }));
    localStorage.setItem('seesound.garden', JSON.stringify([mine, ...more]));
  });
  await page.reload();
  await page.getByRole('button', { name: words.garden }).click();
  await expect(page.locator('.garden-bed li')).toHaveCount(8);
  await page.waitForTimeout(1200);
  await shot('garden');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  expect(await outside(page, '.garden')).toEqual([]);
  await shot('garden-wide');
  expect(errors).toEqual([]);
});

test('World is recorded as it is shown: the place, with the camera in its window', async ({ page, context }) => {
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
  await context.addInitScript(() => { localStorage.setItem('seesound.lang', 'en'); localStorage.setItem('seesound.ar.effect', 'world'); });
  await page.goto('/ar.html');
  await page.getByRole('button', { name: 'Demo', exact: true }).click();
  await expect(page.locator('.ar-root.is-world')).toBeAttached({ timeout: 20_000 });
  await expect(page.locator('.fx-canvas.is-on')).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.waitForTimeout(3500);
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('heading', { name: 'Your clip' })).toBeVisible();
  const frame = await page.evaluate(async () => {
    const video = Object.assign(document.createElement('video'), { src: document.querySelector('.clip-video').src.split('#')[0], muted: true });
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; });
    await new Promise((resolve) => { video.onseeked = resolve; video.currentTime = 2; });
    const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
    canvas.getContext('2d').drawImage(video, 0, 0);
    return canvas.toDataURL('image/png');
  });
  await page.evaluate((src) => { document.body.innerHTML = `<img src="${src}" style="height:844px">`; }, frame);
  await page.screenshot({ path: join(RENDER_DIR, 'vision-record-world.png') });
});
