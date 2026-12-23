// How well PDFs of sheet music are read: node eval/score_pages.mjs <folder> [-v: which notes are wrong] [-t: which stand in the wrong place]
// The folder holds pairs of files with the same name, a .pdf and the notes behind it (.musicxml, .mscz or .mid). No test sheets are in git.
import { JSDOM } from 'jsdom';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPdf } from '../src/score/pdf/readPdf.js';
import { readScore } from '../src/score/readScore.js';
import { align, notesOf } from './scoreNotes.mjs';

globalThis.DOMParser = new JSDOM().window.DOMParser;
const [folder, ...flags] = process.argv.slice(2);
const shapes = JSON.parse(readFileSync(new URL('../src/score/pdf/shapes.json', import.meta.url), 'utf8'));
const readPages = async () => { throw new Error('taken for a scan'); };

const files = readdirSync(folder);
const sum = { notes: 0, read: 0, right: 0, timed: 0 };
for (const pdf of files.filter((name) => name.endsWith('.pdf'))) {
  const name = pdf.slice(0, -4);
  const source = files.find((file) => file !== pdf && file.replace(/\.[^.]+$/, '') === name);
  try {
    const truth = await readScore([new File([readFileSync(join(folder, source))], source)]);
    const got = await readPdf(new Uint8Array(readFileSync(join(folder, pdf))), { pdfjs, references: shapes, readPages });
    const parts = got.parts.filter(({ steps }) => steps.length);
    const row = { notes: 0, read: 0, right: 0, timed: 0 };
    const odd = [];
    const late = [];
    const left = new Set(parts); // a file may join what the page writes on two staves, so parts are paired by their notes
    truth.parts.forEach((part, i) => {
      const a = notesOf(part);
      const near = [...left].filter((other) => Math.abs(parts.indexOf(other) - i) <= Math.abs(parts.length - truth.parts.length) + 1);
      const tried = near.map((other) => { const b = notesOf(other, true); return { other, b, pairs: align(a, b) }; }).sort((x, y) => y.pairs.length - x.pairs.length);
      const { other, b, pairs } = tried[0]?.pairs.length ? tried[0] : { b: [], pairs: [] };
      left.delete(other);
      row.notes += a.length;
      row.right += pairs.length;
      row.timed += pairs.filter(([x, y]) => Math.abs(a[x].inBar - b[y].inBar) < 0.05).length;
      if (flags.includes('-t')) late.push(...pairs.filter(([x, y]) => Math.abs(a[x].inBar - b[y].inBar) >= 0.05).map(([x, y]) => `${i}.${a[x].staff} bar ${a[x].measure + 1}: ${a[x].pitch} at ${b[y].inBar.toFixed(2)}, not ${a[x].inBar.toFixed(2)}`));
      const [mine, theirs] = [new Set(pairs.map(([x]) => x)), new Set(pairs.map(([, y]) => y))];
      const at = ({ measure, pitch, staff }) => `${i}.${staff} bar ${measure + 1}: ${pitch}`;
      odd.push(...a.filter((_, x) => !mine.has(x)).map((note) => 'missed ' + at(note)), ...b.filter((_, y) => !theirs.has(y)).map((note) => 'extra ' + at(note)));
    });
    row.read = parts.reduce((total, part) => total + notesOf(part).length, 0);
    Object.keys(sum).forEach((key) => { sum[key] += row[key]; });
    const share = (n, of) => (of ? (100 * n / of).toFixed(1) : '0') + '%';
    console.log(name.slice(0, 60).padEnd(60), `parts ${parts.length}/${truth.parts.length} notes ${row.right}/${row.notes} ${share(row.right, row.notes)} extra ${row.read - row.right} in its place in the bar ${share(row.timed, row.right)}`);
    if (flags.includes('-v')) for (const kind of ['missed', 'extra']) console.log('   ' + odd.filter((text) => text.startsWith(kind)).slice(0, 12).join(' | '));
    if (late.length) console.log('   ' + late.slice(0, 14).join(' | '));
  } catch (error) { console.log(name.slice(0, 60).padEnd(60), 'FAILED', error.key ?? error.message); }
}
console.log(`all: ${sum.right} of ${sum.notes} notes right, ${sum.read - sum.right} extra, ${sum.timed} at the right place in their bar`);
