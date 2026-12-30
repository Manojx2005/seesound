// How fast a page opens the first time on a slow phone: node eval/opening.mjs [page, index.html] [runs, 7] [--dir dist] [--json out.json]
// Needs Chrome. Build first (npm run build); the files are served from here, compressed as a web host does. Slow 4G (1.6 Mbit/s, 150 ms) and a processor
// slowed 4 times, nothing cached. Prints medians; "kB before" is what was downloaded before the first screen was complete.
import { chromium } from '@playwright/test';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const { values, positionals: [path = 'index.html', runs = '7'] } = parseArgs({ allowPositionals: true, options: { json: { type: 'string' }, dir: { type: 'string', default: 'dist' }, list: { type: 'boolean' } } });
const late = readdirSync(join(values.dir, 'assets')).find((name) => name.startsWith('listeningParts'));
if (late) {
  const page = readFileSync(join(values.dir, path), 'utf8');
  const missing = [...readFileSync(join(values.dir, 'assets', late), 'utf8').matchAll(/(?:from|import)\s*["']\.\/([^"']+)["']/g)].map((match) => match[1]).filter((name) => !page.includes(name));
  if (missing.length) { console.error(`${path}: listeningParts shares files the page has not loaded (see src/harmony/listeningParts.js): ${missing.join(', ')}`); process.exitCode = 1; }
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/json' };
const ready = new Map();
const server = createServer((request, response) => {
  const name = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html';
  try {
    if (!ready.has(name)) ready.set(name, name.endsWith('.png') || name.endsWith('.mp3') ? { body: readFileSync(join(values.dir, name)) } : { body: gzipSync(readFileSync(join(values.dir, name))), encoding: 'gzip' });
    const { body, encoding } = ready.get(name);
    response.writeHead(200, { 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream', ...(encoding && { 'Content-Encoding': encoding }), 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const results = [];
for (let run = 0; run < Number(runs); run += 1) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'en-US' });
  await context.addInitScript(() => {
    window.paints = [];
    window.blocked = 0; window.jump = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.jump += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => window.paints.push(entry.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => { window.blocked += Math.max(0, entry.duration - 50); })).observe({ type: 'longtask', buffered: true });
  });
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  await devtools.send('Network.enable');
  await devtools.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const files = new Map();
  devtools.on('Network.responseReceived', ({ requestId, response }) => files.set(requestId, { url: response.url }));
  devtools.on('Network.loadingFinished', ({ requestId, encodedDataLength, timestamp }) => Object.assign(files.get(requestId) ?? {}, { bytes: encodedDataLength, at: timestamp }));
  let began = null;
  devtools.on('Network.requestWillBeSent', ({ timestamp }) => { began ??= timestamp; });
  await page.goto(`http://127.0.0.1:${server.address().port}/${path}`, { waitUntil: 'load' });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name, responseEnd }) => /listeningParts/.test(name) && responseEnd), null, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => ({ first: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0, largest: window.paints.at(-1) ?? 0, blocked: window.blocked, jump: Math.round(window.jump * 1000),
    canListen: performance.getEntriesByType('resource').find(({ name }) => /listeningParts/.test(name))?.responseEnd ?? 0 }));
  if (values.list && run === 0) console.log((await page.evaluate(() => performance.getEntriesByType('resource').map((e) => `${Math.round(e.startTime)}-${Math.round(e.responseEnd)} ${Math.round(e.transferSize / 1000)} kB ${e.name.slice(0, 90)}`))).join('\n'));
  const loaded = [...files.values()].filter((f) => f.bytes).map((f) => ({ ...f, at: (f.at - began) * 1000 }));
  results.push({ ...seen, before: loaded.filter((f) => f.at <= seen.largest).reduce((sum, f) => sum + f.bytes, 0) / 1000, all: loaded.reduce((sum, f) => sum + f.bytes, 0) / 1000 });
  await context.close();
}
await browser.close();
server.close();
const summary = Object.fromEntries(Object.keys(results[0]).map((key) => [key, Math.round(median(results.map((r) => r[key])))]));
console.log(`${path}: first content ${summary.first} ms, main content ${summary.largest} ms (${results.map((r) => Math.round(r.largest)).join(' ')}), blocked ${summary.blocked} ms, listening code here ${summary.canListen} ms, layout shift ${summary.jump / 1000}, ${summary.before} kB before, ${summary.all} kB in all`);
if (values.json) writeFileSync(values.json, JSON.stringify({ path, summary, results }));
