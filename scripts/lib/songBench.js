// Real-song chord benchmark: timed chord charts from the ChoCo partitions (CC BY 4.0) cut into excerpts,
// split into a tuning set and a held-out test set. Songs whose title also appears in McGill Billboard are left
// out, because Billboard is what the chord-transition prior learns from (scripts/build-chord-prior.js).
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseJams } from '../progressions/international.js';

export const BENCH_SOURCES = Object.freeze(['isophonics', 'uspop2002', 'rwc-pop', 'robbie-williams']);
const EXCERPT_SECONDS = 40;
const SKIP_SECONDS = 25; // past the intro, where most charts have their verse

export const titleKey = (title = '') => title.normalize('NFKD').toLowerCase().replace(/\p{M}+/gu, '')
  .replace(/\(.*?\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** 'dev' or 'test' for a song id: a stable hash, about one song in three for tuning. */
export function splitOf(id) {
  return createHash('sha1').update(id).digest()[0] % 3 === 0 ? 'dev' : 'test';
}

/** Median beat period from a JAMS beat annotation, or null. */
function beatPeriod(jams) {
  const beats = jams.annotations.find((a) => a.namespace === 'beat')?.data.map(({ time }) => time) ?? [];
  const gaps = beats.slice(1).map((time, i) => time - beats[i]).filter((gap) => gap > .25 && gap < 1.5).sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
}

/** A song's chords between from and from + seconds, shifted to start at 0. */
export function excerpt(chords, from, seconds = EXCERPT_SECONDS) {
  const to = from + seconds;
  return chords.filter(({ time, duration }) => time < to && time + duration > from).map(({ time, duration, value }) => ({
    start: Math.max(0, time - from), end: Math.min(seconds, time + duration - from), label: value,
  }));
}

export function benchSong(jams, id) {
  const chords = jams.annotations.find((a) => a.namespace === 'chord')?.data ?? [];
  if (chords.length < 4) return null;
  const end = Math.max(...chords.map(({ time, duration }) => time + duration));
  const from = Math.max(0, Math.min(SKIP_SECONDS, end - EXCERPT_SECONDS));
  const seed = createHash('sha1').update(id).digest().readUInt32LE(4);
  return { id, title: jams.file_metadata?.title ?? id, seed, beat: beatPeriod(jams), chords: excerpt(chords, from) };
}

export async function billboardTitles(folder) {
  const titles = new Set();
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const text = await readFile(join(folder, entry.name, 'salami_chords.txt'), 'utf8');
      const title = /^# title: (.+)$/m.exec(text)?.[1];
      if (title) titles.add(titleKey(title));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return titles;
}

/** { dev, test, excluded } song lists from the raw progression folder. */
export async function readSongBench(raw = 'data/progressions/raw', { limit = Infinity } = {}) {
  const exclude = await billboardTitles(join(raw, 'McGill-Billboard'));
  const sets = { dev: [], test: [], excluded: 0 };
  for (const source of BENCH_SOURCES) {
    const files = (await readdir(join(raw, source))).filter((name) => name.endsWith('.jams')).sort();
    for (const file of files) {
      const jams = parseJams(await readFile(join(raw, source, file), 'utf8'));
      if (exclude.has(titleKey(jams.file_metadata?.title))) {
        sets.excluded += 1;
        continue;
      }
      const song = benchSong(jams, file.replace('.jams', ''));
      if (song) sets[splitOf(song.id)].push(song);
    }
  }
  return { ...sets, dev: sets.dev.slice(0, limit), test: sets.test.slice(0, limit) };
}
