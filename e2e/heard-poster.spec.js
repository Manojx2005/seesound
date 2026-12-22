import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'poster-renders');
const DEMO = join(process.cwd(), 'public', 'demo', 'demo-song.mp3');

/** A microphone in a room where the demo song is playing. */
function micHearsDemo() {
  localStorage.setItem('seesound.lang', 'en');
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    const bytes = await (await fetch('/demo/demo-song.mp3')).arrayBuffer();
    const song = new AudioBufferSourceNode(ctx, { buffer: await ctx.decodeAudioData(bytes) });
    const out = ctx.createMediaStreamDestination();
    song.connect(out);
    song.start();
    return out.stream;
  };
}

test.use({ viewport: { width: 390, height: 844 } });
test.beforeAll(() => mkdirSync(RENDER_DIR, { recursive: true }));

test('a song heard by the microphone becomes a poster that can be named and is kept in Songs', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(micHearsDemo);
  await page.goto('/#listen');
  await page.getByRole('button', { name: 'Listen', exact: true }).click();
  const poster = page.getByRole('button', { name: 'Poster', exact: true });
  await expect(poster).toBeDisabled();
  const places = await poster.evaluate(async (node) => {
    const seen = [];
    for (let i = 0; i < 40; i += 1) { seen.push(Math.round(node.getBoundingClientRect().top)); await new Promise(requestAnimationFrame); }
    return seen;
  });
  expect(new Set(places).size).toBe(1); // it stays put while the page opens
  await page.screenshot({ path: join(RENDER_DIR, 'listen-waiting.png') });
  await expect(poster).toBeEnabled({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('seesound.heard') ?? '[]').length), { timeout: 40_000 }).toBe(1);
  await page.screenshot({ path: join(RENDER_DIR, 'listen-growing.png') });
  await poster.click();
  await page.getByRole('textbox', { name: 'Song name' }).fill('Busker at the station');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(RENDER_DIR, 'heard-poster.png') });
  await page.getByRole('button', { name: 'Shuffle' }).click();
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('seesound.posters')))[0].version)).toBe(1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(RENDER_DIR, 'heard-poster-shuffled.png') });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Songs' }).click();
  await expect(page.getByRole('button', { name: 'Poster of Busker at the station' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(RENDER_DIR, 'songs-heard.png') });
});

test('a file gets the poster of the whole song, and the note colours open from the header', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('seesound.lang', 'ja'));
  await page.goto('/#listen');
  await page.locator('.start input[type=file]').setInputFiles(DEMO);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('seesound.heard') ?? '[]')[0]?.durationS ?? 0), { timeout: 40_000 }).toBeGreaterThan(50);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(RENDER_DIR, 'listen-file-ja.png') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(RENDER_DIR, 'listen-file-wide-ja.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '音の色' }).click();
  await expect(page.locator('.note-keyboard li')).toHaveCount(12);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(RENDER_DIR, 'note-colours-ja.png') });
});
