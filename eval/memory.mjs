// How much memory and processor time the app takes: node eval/memory.mjs [address of a built app] [--browser path] [--page ar.html] [--profile folder] [--no-models] [--saver]
// Windows only. Build first (npm run build), then `npx vite preview --port 5198`. Music is played into the microphone. The real models
// are fetched as for any visitor; a profile folder keeps them for the next run. Counts the private memory of each browser process.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { songFile } from './songFile.mjs';

const { values: { browser: executablePath, page: file, profile, 'no-models': noModels, saver }, positionals: [address = 'http://localhost:5198/'] } = parseArgs({
  allowPositionals: true, options: { browser: { type: 'string' }, page: { type: 'string', default: '' }, profile: { type: 'string' }, 'no-models': { type: 'boolean' }, saver: { type: 'boolean' } },
});
const folder = mkdtempSync(join(tmpdir(), 'memory-'));
writeFileSync(join(folder, 'song.wav'), songFile());
const context = await chromium.launchPersistentContext(profile ?? join(folder, 'profile'), {
  ...(executablePath ? { executablePath } : { channel: 'chrome' }), headless: !executablePath,
  viewport: { width: 1280, height: 800 }, permissions: ['microphone'], locale: 'en-US',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + join(folder, 'song.wav')],
});
const page = context.pages()[0] ?? await context.newPage();
const devtools = await context.browser()?.newBrowserCDPSession() ?? await context.newCDPSession(page);
if (noModels) await context.route(/huggingface|hf\.co/, (route) => route.abort());
const errors = [];
page.on('pageerror', ({ message }) => errors.push(message));

async function processes() {
  const { processInfo } = await devtools.send('SystemInfo.getProcessInfo');
  const ids = processInfo.map(({ id }) => id);
  const rows = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64) | ConvertTo-Json`], { encoding: 'utf8' }));
  const bytes = new Map([rows].flat().map(({ Id, PrivateMemorySize64 }) => [Id, PrivateMemorySize64]));
  return processInfo.map(({ id, type, cpuTime }) => ({ type, cpuTime, mb: (bytes.get(id) ?? 0) / 1048576 }));
}
const sum = (rows, type, key) => rows.filter((row) => row.type === type).reduce((total, row) => total + row[key], 0);

async function stage(name, seconds) {
  const before = await processes();
  const started = performance.now();
  await page.evaluate(() => {
    window.frames = []; let last = performance.now(); const mine = window.counting = {};
    const step = (now) => { if (window.counting !== mine) return; window.frames.push(now - last); last = now; requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  await page.waitForTimeout(seconds * 1000);
  const after = await processes();
  const spent = (performance.now() - started) / 1000;
  const frames = await page.evaluate(() => window.frames);
  const cpu = (type) => `${Math.round(100 * (sum(after, type, 'cpuTime') - sum(before, type, 'cpuTime')) / spent)}%`;
  console.log(name.padEnd(28), `page ${sum(after, 'renderer', 'mb').toFixed(0)} MB, graphics ${sum(after, 'GPU', 'mb').toFixed(0)} MB | processor: page ${cpu('renderer')}, graphics ${cpu('GPU')} | ${(frames.length / spent).toFixed(0)} fps, over 50 ms ${frames.filter((ms) => ms > 50).length}, worst ${Math.max(0, ...frames).toFixed(0)} ms | ${page.workers().length} workers`);
}

await stage('empty page', 2);
await page.goto(new URL(file, address).href);
await page.evaluate((on) => { localStorage.setItem('seesound.lang', 'en'); localStorage.setItem('seesound.saveMemory', on ? 'on' : 'off'); }, Boolean(saver));
await page.reload();
await stage('opened, 5 s', 5);
await stage('opened, 45 s', 40);
if (!file) {
  await page.locator('.start button').first().click();
  await stage('listening, 30 s', 30);
  await stage('listening, 60 s', 30);
  for (const name of ['Explore', 'Play', 'Songs', 'Listen']) { await page.getByRole('tab', { name, exact: true }).click(); await stage('listening: ' + name, 8); }
  await page.getByRole('button', { name: /stop/i }).first().click();
  await stage('stopped, 10 s', 10);
  await stage('stopped, 100 s', 90);
}
console.log('errors:', JSON.stringify(errors));
await context.close();
rmSync(folder, { recursive: true, force: true });
