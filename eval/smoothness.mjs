// How smoothly the app runs on a slow phone: node eval/smoothness.mjs [address of a built app] [slowdown, 4]
// Needs Chrome. Build first (npm run build), then `npx vite preview --port 5198`. Music is played into the microphone; the models are
// not downloaded, so this measures the page itself: missed frames, long tasks and what they were doing.
// --flame trace.json also records a flame graph of every thread and prints the hottest functions. For readable names, build with
// `npx vite build --minify false --outDir <folder>`. Recording slows the page: compare frame rates without it.
import { chromium } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { FLAME_CATEGORIES, printFlame } from './flame.mjs';
import { playNotes } from '../src/sound/eval/playedNotes.js';

const { values: { flame }, positionals: [address = 'http://localhost:5198/', slowdown = '4'] } = parseArgs({ allowPositionals: true, options: { flame: { type: 'string' } } });
const RATE = 48000;
const folder = mkdtempSync(join(tmpdir(), 'smooth-'));
const CHORDS = [[48, 55, 60, 64], [43, 55, 59, 62], [45, 57, 60, 64], [41, 53, 57, 60]];

/** A song of chords and a melody as a WAV file, which Chrome plays into the microphone over and over. */
function writeSong(path) {
  const sound = playNotes(Array.from({ length: 32 }, (_, i) => ({ at: i * 0.5, length: 0.48, midis: [...CHORDS[(i >> 2) % 4], 72 + [0, 4, 7, 5][i % 4]] })), RATE, 'piano');
  const file = Buffer.alloc(44 + sound.length * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + sound.length * 2, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24); file.writeUInt32LE(RATE * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((value, i) => file.writeInt16LE(Math.max(-1, Math.min(1, value)) * 32000, 44 + i * 2));
  writeFileSync(path, file);
}
writeSong(join(folder, 'song.wav'));

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + join(folder, 'song.wav')] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['microphone'], locale: 'en-US' });
await context.addInitScript(() => {
  localStorage.setItem('seesound.lang', 'en');
  const seen = { frames: [], long: [] };
  window.seen = seen;
  let last = performance.now();
  const step = (now) => { seen.frames.push(now - last); last = now; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  new PerformanceObserver((list) => list.getEntries().forEach((entry) => seen.long.push({ ms: entry.duration, at: entry.startTime, render: entry.renderStart ? entry.startTime + entry.duration - entry.renderStart : 0,
    scripts: entry.scripts.map((script) => `${script.invoker.slice(0, 50)} ${script.sourceFunctionName} ${Math.round(script.duration)}ms`).slice(0, 4) }))).observe({ type: 'long-animation-frame', buffered: true });
});
await context.route(/huggingface|hf\.co|cdn-lfs|\.onnx|fonts\.g/, (route) => route.abort());
const page = await context.newPage();
page.setDefaultTimeout(6000);
const errors = [];
page.on('pageerror', ({ message }) => errors.push(message));
const devtools = await context.newCDPSession(page);
await devtools.send('Performance.enable');
await devtools.send('Emulation.setCPUThrottlingRate', { rate: Number(slowdown) });
const metrics = async () => Object.fromEntries((await devtools.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));

/** Measures while `act` runs and for `seconds` after it. */
async function measure(name, seconds, act = async () => {}) {
  await page.evaluate(() => { window.seen.frames = []; window.seen.long = []; });
  const before = await metrics();
  await act();
  await page.waitForTimeout(seconds * 1000);
  const after = await metrics();
  const { frames, long } = await page.evaluate(() => window.seen);
  const spent = after.Timestamp - before.Timestamp;
  const share = (key) => `${Math.round(100 * (after[key] - before[key]) / spent)}%`;
  const sorted = frames.toSorted((a, b) => a - b);
  console.log(name.padEnd(26), `${(frames.length / spent).toFixed(0)} fps, worst ${Math.max(0, ...frames).toFixed(0)} ms, over 50 ms ${frames.filter((ms) => ms > 50).length}, 95% ${(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(0)} ms | busy ${share('TaskDuration')} script ${share('ScriptDuration')} style ${share('RecalcStyleDuration')} layout ${share('LayoutDuration')} (${after.LayoutCount - before.LayoutCount})`);
  long.toSorted((a, b) => b.ms - a.ms).slice(0, 2).forEach(({ ms, render, scripts }) => console.log(' '.repeat(28) + `${Math.round(ms)} ms, drawing ${Math.round(render)}: ${scripts.join(' ; ')}`));
}

if (flame) await browser.startTracing(page, { categories: FLAME_CATEGORIES });
await page.goto(address);
await page.waitForTimeout(2500);
const paint = await page.evaluate(() => performance.getEntriesByType('paint').map(({ name, startTime }) => `${name} ${Math.round(startTime)}`).join(', '));
const start = await metrics();
console.log('start:', paint, `| script ${start.ScriptDuration.toFixed(2)} s, tasks ${start.TaskDuration.toFixed(2)} s, memory ${(start.JSHeapUsedSize / 1e6).toFixed(0)} MB`);
(await page.evaluate(() => window.seen.long)).slice(0, 3).forEach(({ ms, scripts }) => console.log(' '.repeat(28) + `${Math.round(ms)} ms: ${scripts.join(' ; ')}`));
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
await measure('start page', 4);
for (const name of ['Explore', 'Play', 'Songs', 'Listen']) await measure('to ' + name, 1.2, () => tab(name));
await measure('microphone on', 2, () => page.locator('.start button').first().click());
await measure('listening: Listen', 6);
for (const name of ['Explore', 'Play', 'Songs']) { await measure('listening, to ' + name, 1.2, () => tab(name)); await measure('listening: ' + name, 5); }
await measure('scrolling Songs', 0.5, async () => { for (let i = 0; i < 12; i += 1) { await page.mouse.wheel(0, 300); await page.waitForTimeout(80); } });
await tab('Listen');
await measure('settings open', 3, () => page.getByRole('button', { name: /settings/i }).first().click());
await page.keyboard.press('Escape');
await tab('Play');
await page.getByRole('button', { name: /sheet music/i }).first().click();
await page.getByRole('button', { name: /free sheet music/i }).click();
await measure('open a score', 1.5, () => page.locator('.sheet .row-list button.row').first().click());
await measure('playing a score', 6);
await measure('hearing the example', 6, () => page.getByRole('button', { name: 'Listen', exact: true }).last().click());
console.log('errors:', JSON.stringify(errors), `memory ${((await metrics()).JSHeapUsedSize / 1e6).toFixed(0)} MB`);
if (flame) {
  const trace = await browser.stopTracing();
  writeFileSync(flame, trace);
  printFlame(JSON.parse(trace.toString()).traceEvents);
}
await browser.close();
rmSync(folder, { recursive: true, force: true });
