import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('seesound.lang', 'en'));
  // Never open a real Cloudflare tunnel from a test.
  await context.route('**/api/phone-url', (route) => route.fulfill({ json: { state: 'off', phone: null, reason: null } }));
});

/** What the finished clip holds: its size and length, how bright its middle frame is, and how loud its sound is. */
const readClip = (page) => page.evaluate(async () => {
  const { src } = document.querySelector('.clip-video');
  const bytes = await (await fetch(src)).arrayBuffer();
  const video = Object.assign(document.createElement('video'), { src: src.split('#')[0], muted: true });
  await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; });
  await new Promise((resolve) => { video.onseeked = resolve; video.currentTime = 2; });
  const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
  const ctx = canvas.getContext('2d');
  let pixels;
  for (let tries = 0; tries < 20; tries += 1) { // "seeked" can come before the frame can be drawn: nothing is drawn then, not even black
    ctx.drawImage(video, 0, 0);
    pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    if (pixels[3]) break;
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  const light = pixels.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (pixels.length * 0.75);
  const sound = await new AudioContext().decodeAudioData(bytes.slice(0));
  const wave = sound.getChannelData(0);
  const loudness = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
  return { size: bytes.byteLength, width: canvas.width, height: canvas.height, light, loudness, seconds: sound.duration, frame: canvas.toDataURL('image/png') };
});

test('records the camera, the ribbons and the sound into one video that can be saved', async ({ page }) => {
  mkdirSync(RENDER_DIR, { recursive: true });
  await page.goto('/ar.html');
  await page.getByRole('button', { name: 'Start camera and microphone' }).click();
  await expect(page.locator('.fx-canvas.is-on')).toBeAttached({ timeout: 15_000 });
  await page.screenshot({ path: join(RENDER_DIR, 'record-ready.png') });

  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('0:04', { timeout: 10_000 });
  await page.screenshot({ path: join(RENDER_DIR, 'record-rolling.png') });
  await page.getByRole('button', { name: 'Stop recording' }).click();

  await expect(page.getByRole('heading', { name: 'Your clip' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(RENDER_DIR, 'record-done.png') });
  const { frame, ...clip } = await readClip(page);
  await page.evaluate((src) => { document.body.innerHTML = `<img src="${src}" style="height:844px">`; }, frame).catch(() => {});
  await page.screenshot({ path: join(RENDER_DIR, 'record-frame.png') });
  test.info().annotations.push({ type: 'clip', description: JSON.stringify(clip) });
  expect(clip.height).toBeGreaterThan(clip.width);
  expect(clip.light).toBeGreaterThan(15); // a picture, not a black frame
  expect(clip.loudness).toBeGreaterThan(0.005); // the microphone is in it
  expect(clip.seconds).toBeGreaterThan(3);
});

test('saves the clip as a file, and asks before an unsaved one is deleted', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/ar.html');
  await page.getByRole('button', { name: 'Start camera and microphone' }).click();
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('0:02', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Delete this clip?' })).toBeVisible();
  await page.screenshot({ path: join(RENDER_DIR, 'record-landscape.png') });
  await page.getByRole('button', { name: 'Go back' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save' }).click();
  expect((await download).suggestedFilename()).toMatch(/^SeeSound .+\.(mp4|webm)$/);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Record', exact: true })).toBeVisible();
});
