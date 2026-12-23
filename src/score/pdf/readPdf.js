// Reads a PDF of sheet music. One made by a notation app is read exactly, from what it draws; a scanned one as pictures.
import { greyOf, readPictures } from '../photo/readPictures.js';
import { joinText, readDrawing } from './drawing.js';
import { joinSystems } from './joinPages.js';
import { readPage } from './readPage.js';
import { settleTabs } from './readTab.js';
import { findSystems } from './staves.js';

const MOST_PAGES = 80;
const PICTURE_WIDTH = 1650;

async function loadPdfjs() {
  const [pdfjs, { default: workerSrc }] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  return pdfjs;
}

/** The largest text above the music on the first page. top: where the first staff starts. */
export function titleOf({ height, texts }, top = height / 2) {
  const upper = texts.filter(({ y, text }) => y < top && /\p{L}{2}/u.test(text) && !/[\p{Cc}\p{Co}\ufffd]/u.test(text) && !/^[mpfsrz\s]+$/.test(text)); // “mf” is a sign
  const size = Math.max(0, ...upper.map((text) => text.size));
  const [first] = upper.filter((text) => text.size > size * 0.97).sort((a, b) => a.y - b.y || a.x - b.x);
  if (!first) return null;
  const pieces = upper.filter((text) => text.size > size * 0.97 && Math.abs(text.y - first.y) < size * 0.3).sort((a, b) => a.x - b.x);
  return joinText(pieces).slice(0, 80);
}

const hasNotes = (systems) => systems.some(({ parts, tabs = [] }) => parts.some(({ columns }) => columns.length) || tabs.some(({ frets }) => frets.length));

async function drawPage(page) {
  const viewport = page.getViewport({ scale: PICTURE_WIDTH / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(viewport.width), Math.round(viewport.height)];
  await page.render({ canvas, viewport }).promise;
  return greyOf(canvas, canvas.width, canvas.height);
}

/** bytes: the file. Resolves to { title, parts }. */
export async function readPdf(bytes, { onProgress, signal, pdfjs = null, references = null, readPages = readPictures } = {}) {
  const library = pdfjs ?? await loadPdfjs();
  const shapes = references ?? (await import('./shapes.json')).default;
  const { OPS } = library;
  const pictureCodes = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  // The outlines of the characters are needed, so the browser's own fonts are not used.
  const task = library.getDocument({ data: bytes, disableFontFace: true, fontExtraProperties: true, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const memories = new Map();
    const pages = []; // each the systems of a page, or a picture still to be read
    let title = null;
    for (let number = 1; number <= Math.min(MOST_PAGES, pdf.numPages); number += 1) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(number);
      const list = await page.getOperatorList();
      const objects = (id) => { const store = id.startsWith('g_') ? page.commonObjs : page.objs; return store.has(id) ? store.get(id) : null; };
      const drawing = readDrawing(list, { ops: OPS, objects, view: page.view });
      if (number === 1) title = titleOf(drawing, findSystems(drawing).staves[0]?.top);
      const systems = readPage(drawing, shapes, memories);
      const isPicture = !hasNotes(systems) && (systems.length > 0 || list.fnArray.some((code) => pictureCodes.includes(code)));
      pages.push(isPicture ? { picture: await drawPage(page) } : { systems });
      page.cleanup();
    }
    const pictures = pages.filter(({ picture }) => picture).map(({ picture }) => picture);
    const drawn = pages.flatMap(({ systems }) => systems ?? []);
    // A picture among pages with drawn notes is a cover or an illustration.
    if (hasNotes(drawn) || !pictures.length) return { title, parts: joinSystems(settleTabs(drawn)) };
    return { title, parts: joinSystems(await readPages(pictures, { onProgress, signal })) };
  } finally {
    await task.destroy();
  }
}
