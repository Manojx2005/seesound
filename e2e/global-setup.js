import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeWav, encodeY4m, rgbaToI420, syntheticFrame } from '../scripts/lib/fakeMedia.js';
import { renderDemo } from '../src/ar/demoSong.js';
import { CAMERA_Y4M, MEDIA_DIR, MIC_WAV } from './media.js';

const WIDTH = 640;
const HEIGHT = 480;

async function decodePhotoRgba(photoPath) {
  const dataUrl = `data:image/jpeg;base64,${readFileSync(photoPath).toString('base64')}`;
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  try {
    const page = await browser.newPage();
    await page.setContent(`<canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas>`);
    const base64 = await page.evaluate(async ({ url, w, h }) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.getElementById('c');
      const ctx = canvas.getContext('2d');
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const bytes = ctx.getImageData(0, 0, w, h).data;
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    }, { url: dataUrl, w: WIDTH, h: HEIGHT });
    return new Uint8Array(Buffer.from(base64, 'base64'));
  } finally {
    await browser.close();
  }
}

export default async function globalSetup() {
  mkdirSync(MEDIA_DIR, { recursive: true });
  writeFileSync(MIC_WAV, encodeWav(renderDemo(48000, 4), 48000));

  const photo = join(process.cwd(), 'testImages', '1.jpeg');
  const rgba = existsSync(photo) ? await decodePhotoRgba(photo) : syntheticFrame(WIDTH, HEIGHT);
  const i420 = rgbaToI420(rgba, WIDTH, HEIGHT);
  writeFileSync(CAMERA_Y4M, encodeY4m(i420, WIDTH, HEIGHT, 10));
}
