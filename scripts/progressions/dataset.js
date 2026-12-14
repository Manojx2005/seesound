import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizedSongId } from '../../src/progressions/alignment.js';
import { decodeChord, encodeChord, progressionKey, UNKNOWN, wrapPitch } from '../../src/progressions/degrees.js';

const PITCHES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAJOR = /^(?:maj(?:6|7|9|11|13)?|6|7|9|11|13|sus[24]?|7sus[24]?|add(?:2|4|6|9|11|13))$/;
const MINOR = /^min(?:6|7|9|11|13|maj7)?$/;
const MAX_CONTEXT = 4;

function pitchClass(note) {
  const match = /^([A-G])([#b]?)$/.exec(note);
  if (!match) return null;
  return wrapPitch(PITCHES[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0));
}

export function triad(symbol) {
  const match = /^([A-G][#b]?):([a-z0-9]+)?(?:\(([^)]*)\))?(?:\/.+)?$/i.exec(symbol);
  if (!match || match[3]?.match(/\*3|\*b3/)) return UNKNOWN;
  const [, note, quality = ''] = match;
  if (MAJOR.test(quality)) return encodeChord({ root: pitchClass(note), quality: 'major' });
  if (MINOR.test(quality)) return encodeChord({ root: pitchClass(note), quality: 'minor' });
  return UNKNOWN;
}

function collapse(sequence) {
  return sequence.replace(/(.)\1+/gu, '$1');
}

function relativeSection(tonic, raw) {
  if (tonic === null || !raw) return null;
  const degrees = Array.from(collapse(raw), (token) => {
    const chord = decodeChord(token);
    return chord ? encodeChord(chord, tonic) : UNKNOWN;
  }).join('');
  const tonicMajor = degrees.split('A').length;
  const tonicMinor = degrees.split('B').length;
  return { tonic, mode: tonicMinor > tonicMajor ? 'minor' : 'major', degrees };
}

function lineChords(line) {
  const first = line.indexOf('|');
  const last = line.lastIndexOf('|');
  if (first < 0 || first === last) return /\t(?:silence|end)\b/i.test(line) ? UNKNOWN : '';
  const times = Number(/^\s*x(\d+)/i.exec(line.slice(last + 1))?.[1] ?? 1);
  return line.slice(first + 1, last).split(/[|\s]+/u)
    .filter((symbol) => symbol && symbol !== '.')
    .map(triad).join('').repeat(Math.min(200, times));
}

export function parseBillboard(text) {
  const header = (field) => new RegExp(`^# ${field}: (.+)$`, 'm').exec(text)?.[1].trim();
  const title = header('title');
  const artist = header('artist');
  const id = normalizedSongId({ title, artist });
  if (!id) return null;
  const sections = [];
  let tonic = null;
  let raw = '';
  let sequence = '';
  for (const line of text.split(/\r?\n/u)) {
    if (line.startsWith('# tonic:')) {
      const section = relativeSection(tonic, raw);
      if (section) sections.push(section);
      tonic = pitchClass(line.slice('# tonic:'.length).trim());
      raw = '';
      continue;
    }
    const chords = lineChords(line);
    raw += chords;
    sequence += chords;
  }
  const section = relativeSection(tonic, raw);
  if (section) sections.push(section);
  sequence = collapse(sequence).replace(/^-|-$/gu, '');
  return sequence.length >= 2 ? { id, title, artist, sections, sequence } : null;
}

export async function readSongs(folder) {
  const songs = new Map();
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const song = parseBillboard(await readFile(join(folder, entry.name, 'salami_chords.txt'), 'utf8'));
    if (song && song.sequence.length > (songs.get(song.id)?.sequence.length ?? 0)) songs.set(song.id, song);
  }
  if (songs.size < 10) throw new Error('Expected at least 10 usable McGill Billboard songs.');
  return [...songs.values()];
}

function increment(table, context, next) {
  const counts = (table[context] ??= {});
  counts[next] = (counts[next] ?? 0) + 1;
}

function prune(table) {
  return Object.fromEntries(Object.entries(table).sort().flatMap(([context, counts]) => {
    const ranked = Object.entries(counts).sort(([a, left], [b, right]) => right - left || a.localeCompare(b));
    const total = ranked.reduce((sum, [, count]) => sum + count, 0);
    return context.length === 1 || total >= 2 ? [[context, ranked]] : [];
  }));
}

export function buildModel(songs) {
  const counts = { major: {}, minor: {}, usual: {} };
  for (const song of songs) {
    for (const { mode, degrees } of song.sections) {
      for (const phrase of degrees.split(UNKNOWN)) {
        for (let i = 1; i < phrase.length; i += 1) {
          increment(counts.usual, phrase[i - 1], phrase[i]);
          for (let length = 1; length <= Math.min(i, MAX_CONTEXT); length += 1) {
            increment(counts[mode], phrase.slice(i - length, i), phrase[i]);
          }
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(counts).map(([mode, table]) => [mode, prune(table)]));
}

function repeatedLoops(degrees) {
  const patterns = new Set();
  for (let i = 0; i + 8 <= degrees.length; i += 1) {
    const pattern = degrees.slice(i, i + 4);
    if (!pattern.includes(UNKNOWN) && pattern.slice(0, 2) !== pattern.slice(2) && degrees.slice(i + 4, i + 8) === pattern) {
      patterns.add(progressionKey(pattern));
    }
  }
  return patterns;
}

export function buildLoops(songs) {
  const counts = { major: {}, minor: {} };
  for (const { title, artist, sections } of songs) {
    const found = { major: new Set(), minor: new Set() };
    for (const { mode, degrees } of sections) {
      for (const pattern of repeatedLoops(degrees)) found[mode].add(pattern);
    }
    for (const [mode, patterns] of Object.entries(found)) {
      for (const pattern of patterns) {
        const entry = (counts[mode][pattern] ??= [0]);
        entry[0] += 1;
        if (entry.length <= 3) entry.push([title, artist]);
      }
    }
  }
  return Object.fromEntries(Object.entries(counts).map(([mode, table]) => [
    mode, Object.fromEntries(Object.entries(table).sort().filter(([, [count]]) => count >= 2)),
  ]));
}

export function splitSongs(songs) {
  const hash = (id) => createHash('sha256').update(id).digest('hex');
  const sorted = songs.map((song) => [hash(song.id), song]).sort(([a], [b]) => a.localeCompare(b)).map(([, song]) => song);
  const count = Math.max(1, Math.round(sorted.length / 10));
  return { holdout: sorted.slice(0, count), train: sorted.slice(count) };
}
