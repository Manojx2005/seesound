import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MODEL_PATTERN = /huggingface|hf\.co|\.onnx|ort-wasm/i;
const RENDER_DIR = join(process.cwd(), 'testImages', 'ar-renders');

function outputPath() {
  const label = process.env.AR_MEASURE_LABEL ?? 'current';
  return join(RENDER_DIR, `measure-${label}.json`);
}

function saveReport(patch) {
  mkdirSync(RENDER_DIR, { recursive: true });
  const file = outputPath();
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const next = { ...prev, ...patch, measuredAt: new Date().toISOString() };
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

async function taskDurationSeconds(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return metrics.find((m) => m.name === 'TaskDuration')?.value ?? 0;
}

async function measureWindow(page, cdp, durationSeconds, sampleRate) {
  const t0 = await taskDurationSeconds(cdp);
  await page.waitForTimeout(durationSeconds * 1000);
  const t1 = await taskDurationSeconds(cdp);
  const deltaMs = (t1 - t0) * 1000;
  const chunks = (durationSeconds * sampleRate) / 2048;
  return {
    durationSeconds,
    taskDurationMs: Number(deltaMs.toFixed(2)),
    mainThreadMsPerSecond: Number((deltaMs / durationSeconds).toFixed(2)),
    mainThreadMsPerChunk: Number((deltaMs / chunks).toFixed(3)),
  };
}

async function cacheStorageBytes(page) {
  return page.evaluate(async () => {
    if (!('caches' in globalThis)) return 0;
    let total = 0;
    const names = await caches.keys();
    for (const name of names) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      for (const req of keys) {
        const res = await cache.match(req);
        if (res) total += (await res.blob()).size;
      }
    }
    return total;
  });
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    localStorage.setItem('seesound.lang', 'en');
  });
});

test('network bytes and main-thread time per chunk', async ({ page, context }) => {
  const sizePromises = [];
  const workerUrls = [];
  page.on('worker', (worker) => workerUrls.push(worker.url()));
  page.on('requestfinished', (request) => {
    const url = request.url();
    sizePromises.push(
      request.sizes()
        .then((s) => ({
          url,
          bytes: (s.responseBodySize > 0 ? s.responseBodySize : 0) + (s.responseHeadersSize > 0 ? s.responseHeadersSize : 0),
        }))
        .catch(() => ({ url, bytes: 0 })),
    );
  });

  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const query = process.env.AR_MEASURE_QUERY ?? '';
  await page.goto(`/ar.html${query}`);
  const startBtn = page.getByRole('button', { name: 'Start camera and microphone' });
  await expect(startBtn).toBeVisible();
  await startBtn.click();

  const sampleRate = await page.evaluate(() => {
    const ctx = new AudioContext();
    const rate = ctx.sampleRate;
    ctx.close();
    return rate;
  });

  await page.waitForTimeout(5_000);
  const window1 = await measureWindow(page, cdp, 20, sampleRate);
  await page.waitForTimeout(35_000);
  const window2 = await measureWindow(page, cdp, 20, sampleRate);

  const requests = await Promise.all(sizePromises);
  const totalBytes = requests.reduce((sum, r) => sum + r.bytes, 0);
  const modelEntries = requests.filter((r) => MODEL_PATTERN.test(r.url));
  const modelBytes = modelEntries.reduce((sum, r) => sum + r.bytes, 0);
  const cachedBytes = await cacheStorageBytes(page);

  const report = saveReport({
    sampleRate,
    network: {
      requestCount: requests.length,
      totalBytes,
      modelRequests: modelEntries.length,
      modelBytes,
      cacheStorageBytes: cachedBytes,
      workerCount: workerUrls.length,
      workerUrls,
    },
    windows: { early_5_25s: window1, late_60_80s: window2 },
  });
  console.log('AR_MEASURE_NETWORK_CPU:', JSON.stringify(report));
});

test('load on a phone-like connection', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 60,
    downloadThroughput: 1_125_000,
    uploadThroughput: 93_750,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const start = performance.now();
  await page.goto('/ar.html');
  const startBtn = page.getByRole('button', { name: 'Start camera and microphone' });
  await expect(startBtn).toBeVisible();
  await expect(startBtn).toBeEnabled();
  const readyMs = Number((performance.now() - start).toFixed(1));
  const loadEventEndMs = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    return nav ? Number(nav.loadEventEnd.toFixed(1)) : null;
  });

  const report = saveReport({ load: { readyMs, loadEventEndMs } });
  console.log('AR_MEASURE_LOAD:', JSON.stringify(report.load));
});

test('frame rate on a 4x throttled CPU', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const query = process.env.AR_MEASURE_QUERY ? `${process.env.AR_MEASURE_QUERY}&debug` : '?debug';
  await page.goto(`/ar.html${query}`);
  await page.getByRole('button', { name: 'Start camera and microphone' }).click();
  await page.waitForTimeout(8_000);

  const samples = [];
  for (let i = 0; i < 10; i += 1) {
    const raw = await page.locator('[data-debug="fps"] dd').textContent();
    const value = Number.parseInt(raw ?? '', 10);
    if (Number.isFinite(value)) samples.push(value);
    await page.waitForTimeout(1_000);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianFps = sorted.length === 0 ? null : (sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
  const minFps = sorted[0] ?? null;
  const report = saveReport({ fps4xCpu: { samples, minFps, medianFps } });
  console.log('AR_MEASURE_FPS:', JSON.stringify(report.fps4xCpu));
});
