import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { JSDOM } from 'jsdom';
import { normalizedSongId } from '../../src/progressions/alignment.js';
import { UNKNOWN } from '../../src/progressions/degrees.js';
import { triad } from './dataset.js';

function chordToken(value) {
  const name = value.normalize('NFKC').trim().replaceAll('♯', '#').replaceAll('♭', 'b');
  if (/^N\.?C\.?$/i.test(name)) return UNKNOWN;
  const match = /^([A-G][#b]?)([^/\s]*)(?:\/[A-G][#b]?)?$/.exec(name);
  if (!match) return null;
  const [, root, quality] = match;
  if (/^(?:dim|aug|ø|°|5$)|(?:[-+b#]5)/.test(quality)) return UNKNOWN;
  if (/^m(?:M7|add9|6|7|9|11|13)?$/.test(quality)) return triad(root + ':min');
  if (/^(?:M|M7|M9|7[-+]9)?$/.test(quality)) return triad(root + ':maj');
  return triad(root + ':' + quality);
}

function chartIdentity(document, file) {
  const stem = basename(file, extname(file));
  const named = /^(.+?) - (.+)$/.exec(stem);
  if (named) return normalizedSongId({ artist: named[1], title: named[2] });
  const heading = document.querySelector('meta[property="og:title"]')?.content || document.title;
  const clean = heading.replace(/\s*[-|｜]\s*U[-ー]?(?:FRET|フレット).*$/i, '')
    .replace(/\s*[（(][^()（）]*コード[^()（）]*[）)]\s*$/, '');
  const names = /^(.+?)\s+[\/／]\s+(.+)$/.exec(clean);
  return names && normalizedSongId({ title: names[1], artist: names[2] });
}

function extractLabels(document) {
  document.querySelectorAll('script,style,noscript,template').forEach((node) => node.remove());
  const tagged = [...document.querySelectorAll('[data-chord],rt')];
  const labels = tagged.filter((node) => !node.parentElement?.closest('[data-chord],rt'))
    .map((node) => node.getAttribute('data-chord') || node.textContent)
    .map(chordToken).filter(Boolean);
  if (labels.some((token) => token !== UNKNOWN)) return labels;
  const text = document.querySelector('textarea')?.value || document.body.textContent;
  return Array.from(text.matchAll(/\[([^\]\r\n]+)\]/g), ([, name]) => chordToken(name)).filter(Boolean);
}

export function parseUfret(input, file = '') {
  const { window } = new JSDOM(/\.txt$/i.test(file) ? '' : input);
  try {
    const { document } = window;
    if (/\.txt$/i.test(file)) document.body.textContent = input;
    const id = chartIdentity(document, file);
    if (!id) throw new Error('Missing artist or title. Use Artist - Title.html / 歌手名 - 曲名.html の形式で保存してください。');
    const sequence = extractLabels(document).join('').replace(/(.)\1+/g, '$1').replace(/^-|-$/g, '');
    if (!/[A-X]{5}/.test(sequence)) {
      throw new Error('Need five consecutive chord changes. / 連続するコードが5つ以上必要です。');
    }
    return { id, sequence };
  } finally {
    window.close();
  }
}

export async function parseFolder(folder) {
  const files = (await readdir(folder)).filter((name) => /\.(?:html?|txt)$/i.test(name)).sort();
  if (!files.length) throw new Error('No HTML or text charts found. / HTML またはテキストのコード譜がありません。');
  const catalog = {};
  for (const name of files) {
    try {
      const { id, sequence } = parseUfret(await readFile(join(folder, name), 'utf8'), name);
      if (catalog[id] && catalog[id] !== sequence) throw new Error('Conflicting charts / 同じ曲のコード譜が一致しません。');
      catalog[id] = sequence;
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  }
  return catalog;
}
