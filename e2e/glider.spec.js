import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RENDER_DIR = join(process.cwd(), 'testImages', 'game-renders');

/** A microphone that hears one synthetic voice; window.sing(hz) sets its pitch, window.sing(0) is silence. */
function fakeVoice() {
  localStorage.setItem('seesound.lang', 'en');
  navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext();
    const voice = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 200 });
    const level = new GainNode(ctx, { gain: 0.1 });
    const out = ctx.createMediaStreamDestination();
    voice.connect(level).connect(out);
    voice.start();
    window.sing = (hz) => { level.gain.value = hz ? 0.1 : 0; if (hz) voice.frequency.setTargetAtTime(hz, ctx.currentTime, 0.02); };
    return out.stream;
  };
}

/** Plays by looking at the picture: finds the opening of the next gate and sings the height that leads there. */
function autopilot() {
  const canvas = document.querySelector('.glider canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const isSky = (d, i) => Math.abs(d[i] - 0xbf) + Math.abs(d[i + 1] - 0xea) + Math.abs(d[i + 2] - 0xff) < 12;
  window.pilot = setInterval(() => {
    const top = ctx.getImageData(0, 4, width, 1).data;
    const from = Math.round(Math.min(0.27 * width, 0.42 * height) - height * 0.05);
    let left = -1;
    for (let x = from; x < width; x += 1) if (!isSky(top, x * 4)) { left = x; break; }
    if (left < 0) return;
    const column = ctx.getImageData(left + 6, 0, 1, height).data;
    let start = -1;
    let end = -1;
    for (let y = 0; y < height; y += 1) {
      if (isSky(column, y * 4)) { if (start < 0) start = y; end = y; } else if (start >= 0 && y - start > height * 0.1) break;
    }
    const target = (1 - (start + end) / 2 / height - 0.1) / 0.8;
    const lift = Math.max(0, Math.min(1, target)) - 0.5;
    const steps = lift * (lift > 0 ? 18 : 12);
    window.sing(200 * 2 ** ((steps + Math.sign(steps)) / 12)); // the voice's first semitone moves nothing
  }, 40);
}

test('a voice flies through the gates; silence ends the game', async ({ page }) => {
  test.setTimeout(90_000);
  mkdirSync(RENDER_DIR, { recursive: true });
  await page.addInitScript(fakeVoice);
  await page.goto('/glider.html');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(RENDER_DIR, 'glider-start.png') });
  await page.getByRole('link', { name: 'Back to SeeSound' }).click({ trial: true }); // nothing lies over it
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('[data-phase="play"]')).toBeVisible({ timeout: 8000 });
  await page.evaluate(autopilot);
  await expect.poll(async () => Number(await page.locator('.glider-score').textContent()), { timeout: 35_000 }).toBeGreaterThanOrEqual(5);
  await page.screenshot({ path: join(RENDER_DIR, 'glider-play.png') });
  await page.evaluate(() => { clearInterval(window.pilot); window.sing(0); });
  await expect(page.getByRole('button', { name: 'Again' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('New best!')).toBeVisible();
  await page.waitForTimeout(300);
  await page.getByRole('link', { name: 'Back to SeeSound' }).click({ trial: true });
  await page.screenshot({ path: join(RENDER_DIR, 'glider-over.png') });
  await page.evaluate(() => window.sing(200));
  await page.getByRole('button', { name: 'Again' }).click();
  await expect(page.locator('.glider-score')).toHaveText('0');
});
