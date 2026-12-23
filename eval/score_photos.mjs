// How well photographed sheets are read: node eval/score_photos.mjs <folder> [scan|photo|both] [-only=text in the name] [-v] [-keep=<folder for the pictures>]
// The folder holds pairs as for score_pages.mjs. The first page of each PDF is drawn, and for "photo" tilted, bent out of square,
// shaded, blurred and pressed as a JPEG, then opened in Chrome through the app's own code. Needs Chrome and the reading model
// (docs/guide.md); about 10 to 60 s a page. These are not real photos.
import { chromium } from '@playwright/test';
import { JSDOM } from 'jsdom';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createServer } from 'vite';
import { readDrawing } from '../src/score/pdf/drawing.js';
import { joinSystems } from '../src/score/pdf/joinPages.js';
import { readPage } from '../src/score/pdf/readPage.js';
import { settleTabs } from '../src/score/pdf/readTab.js';
import { readScore } from '../src/score/readScore.js';
import { align, notesOf } from './scoreNotes.mjs';

globalThis.DOMParser = new JSDOM().window.DOMParser;
const [folder, ...rest] = process.argv.slice(2);
const flag = (name) => rest.find((text) => text.startsWith(`-${name}=`))?.slice(name.length + 2);
const kinds = rest.includes('scan') ? ['scan'] : rest.includes('photo') ? ['photo'] : ['scan', 'photo'];
const AT_ONCE = 2; // the model takes four threads
const shapes = JSON.parse(readFileSync(new URL('../src/score/pdf/shapes.json', import.meta.url), 'utf8'));

/** How many bars stand on the first page, from its drawing. */
async function barsOnPage(bytes) {
  const pdf = await pdfjs.getDocument({ data: bytes, disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
  const page = await pdf.getPage(1);
  const list = await page.getOperatorList();
  const objects = (id) => { const store = id.startsWith('g_') ? page.commonObjs : page.objs; return store.has(id) ? store.get(id) : null; };
  const [part] = joinSystems(settleTabs(readPage(readDrawing(list, { ops: pdfjs.OPS, objects, view: page.view }), shapes, new Map())));
  return part.measures.length;
}

/** Runs in the page: the first page of a PDF as a picture. */
async function draw({ base64, isPhoto }) {
  const library = await import('/@id/pdfjs-dist');
  library.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
  const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
  const page = await (await library.getDocument({ data: bytes }).promise).getPage(1);
  const viewport = page.getViewport({ scale: 2200 / page.getViewport({ scale: 1 }).height });
  const sheet = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
  await page.render({ canvas: sheet, viewport }).promise;
  if (!isPhoto) return sheet.toDataURL('image/png').split(',')[1];
  const [width, height] = [Math.round(sheet.width * 1.16), Math.round(sheet.height * 1.12)];
  const shot = Object.assign(document.createElement('canvas'), { width, height });
  const context = shot.getContext('2d');
  context.fillStyle = '#6b5442'; // a table
  context.fillRect(0, 0, width, height);
  context.translate(width / 2, height / 2);
  context.rotate(1.6 * Math.PI / 180);
  context.filter = 'blur(0.9px)';
  for (let y = 0; y < sheet.height; y += 2) { // the far edge is narrower
    const scale = 0.93 + 0.07 * y / sheet.height;
    context.drawImage(sheet, 0, y, sheet.width, 2, -sheet.width * scale / 2, y - sheet.height / 2, sheet.width * scale, 2.6);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.filter = 'none';
  const shade = context.createLinearGradient(0, 0, width, height);
  shade.addColorStop(0, 'rgba(40,30,10,0.05)');
  shade.addColorStop(1, 'rgba(30,25,20,0.5)');
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
  const picture = context.getImageData(0, 0, width, height);
  let seed = 7;
  for (let i = 0; i < picture.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647 - 0.5) * 22;
    for (let c = 0; c < 3; c += 1) picture.data[i + c] += noise;
  }
  context.putImageData(picture, 0, 0);
  return shot.toDataURL('image/jpeg', 0.8).split(',')[1];
}

/** Runs in the page: the picture as somebody opens it. */
async function open({ base64, type }) {
  const { readScore: read } = await import('/src/score/readScore.js');
  const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
  const from = performance.now();
  try { return { score: await read([new File([bytes], `page.${type}`, { type: `image/${type}` })]), seconds: (performance.now() - from) / 1000 }; } catch (error) { return { error: `${error.key ?? ''} ${error.cause?.message ?? error.message}` }; }
}

function compare(truth, got, bars, isVerbose) {
  const left = new Set(got.parts);
  const row = { notes: 0, read: got.parts.reduce((sum, part) => sum + notesOf(part, true).length, 0), right: 0, timed: 0 };
  const odd = [];
  truth.parts.forEach((part, i) => {
    const a = notesOf(part).filter(({ measure }) => measure < bars);
    const best = [...left].map((other) => { const b = notesOf(other, true); return { other, b, pairs: align(a, b) }; }).sort((x, y) => y.pairs.length - x.pairs.length)[0] ?? { b: [], pairs: [] };
    left.delete(best.other);
    row.notes += a.length;
    row.right += best.pairs.length;
    row.timed += best.pairs.filter(([x, y]) => Math.abs(a[x].inBar - best.b[y].inBar) < 0.05).length;
    if (!isVerbose) return;
    const [mine, theirs] = [new Set(best.pairs.map(([x]) => x)), new Set(best.pairs.map(([, y]) => y))];
    odd.push(...a.filter((_, x) => !mine.has(x)).map((n) => `missed ${i}.${n.staff} bar ${n.measure + 1}: ${n.pitch}`), ...best.b.filter((_, y) => !theirs.has(y)).map((n) => `extra ${i}.${n.staff} bar ${n.measure + 1}: ${n.pitch}`));
  });
  return { ...row, odd };
}

const files = readdirSync(folder);
const names = files.filter((name) => name.endsWith('.pdf') && name.includes(flag('only') ?? '')).map((name) => name.slice(0, -4));
const jobs = names.flatMap((name) => kinds.map((kind) => ({ name, kind })));
if (!jobs.length) throw new Error(`No PDF in ${folder} goes with these options`);
const sums = Object.fromEntries(kinds.map((kind) => [kind, { notes: 0, read: 0, right: 0, timed: 0 }]));
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext();
async function work() {
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'domcontentloaded' });
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { name, kind } = job;
    const pdf = readFileSync(join(folder, `${name}.pdf`));
    const source = files.find((file) => !file.endsWith('.pdf') && file.replace(/\.[^.]+$/, '') === name);
    const truth = await readScore([new File([readFileSync(join(folder, source))], source)]);
    const type = kind === 'photo' ? 'jpeg' : 'png';
    const base64 = await page.evaluate(draw, { base64: pdf.toString('base64'), isPhoto: kind === 'photo' });
    if (flag('keep')) { mkdirSync(flag('keep'), { recursive: true }); writeFileSync(join(flag('keep'), `${name.slice(0, 40)}-${kind}.${type}`), Buffer.from(base64, 'base64')); }
    const { score, seconds, error } = await page.evaluate(open, { base64, type });
    if (error) { console.log(name.slice(0, 50).padEnd(50), kind, 'FAILED', error); continue; }
    const bars = await barsOnPage(new Uint8Array(pdf));
    const row = compare(truth, score, bars, rest.includes('-v'));
    for (const key of Object.keys(sums[kind])) sums[kind][key] += row[key];
    console.log(name.slice(0, 50).padEnd(50), kind.padEnd(5), `parts ${score.parts.length}/${truth.parts.length} bars ${score.parts[0].measures.length}/${bars} notes ${row.right}/${row.notes} ${(100 * row.right / row.notes).toFixed(1)}% extra ${row.read - row.right} in place ${(100 * row.timed / (row.right || 1)).toFixed(1)}% ${seconds.toFixed(0)} s`);
    if (row.odd.length) console.log('   ' + row.odd.slice(0, 40).join(' | '));
  }
}
try { await Promise.all(Array.from({ length: AT_ONCE }, work)); } finally { await browser.close(); await server.close(); }
for (const [kind, { notes, read, right, timed }] of Object.entries(sums)) console.log(`all ${kind}: ${right} of ${notes} notes right, ${read - right} extra, ${timed} at the right place in their bar`);
