// Learn how real songs use chords, for the live detector (src/sound/harmony/prior.js):
//   - how common each chord quality is (power chords and sus chords are rare; plain triads are not)
//   - which chord tends to follow which, relative to the previous root (V→I is "up a fourth, major to major")
// from the McGill Billboard annotations (CC0). Key-free, so it works before a key is established.
// Optionally also from Chordonomicon (CC BY-NC 4.0; SeeSound is non-commercial), ~680,000 crowd-sourced charts.
//   node scripts/build-chord-prior.js [--billboard folder] [--chordonomicon chordonomicon_v2.csv] [--no-billboard]
import { createReadStream } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { CHORD_QUALITIES } from '../src/sound/harmony/chord.js';
import { parseHarte } from '../src/sound/harmony/harte.js';

const QUALITIES = Object.keys(CHORD_QUALITIES);
const SMOOTHING = 0.5; // add-k for unseen transitions
const round = (value) => Math.round(value * 1000) / 1000;

/** Chord symbols in bar order from one salami_chords.txt; null marks silence or no-chord (a break in the sequence). */
export function billboardTokens(text) {
  const tokens = [];
  for (const line of text.split(/\r?\n/u)) {
    if (line.startsWith('#')) continue;
    const first = line.indexOf('|');
    const last = line.lastIndexOf('|');
    if (first < 0 || first === last) {
      if (/\t(?:silence|end)\b/i.test(line)) tokens.push(null);
      continue;
    }
    let previous = null;
    for (const symbol of line.slice(first + 1, last).split(/[|\s]+/u).filter(Boolean)) {
      if (symbol === '.') {
        tokens.push(previous);
        continue;
      }
      previous = symbol === 'N' || symbol === 'X' ? null : symbol;
      tokens.push(previous);
    }
  }
  return tokens;
}

// Chordonomicon suffix → Harte shorthand (or interval list). Covers >99.9 % of its chords; the rest break the sequence.
const CHORDONOMICON_SUFFIXES = Object.freeze({
  '': 'maj', min: 'min', 7: '7', min7: 'min7', no3d: '5', maj7: 'maj7', add9: 'maj(9)', sus4: 'sus4', sus2: 'sus2',
  add13: 'maj6', 9: '9', '7sus4': 'sus4(b7)', dim: 'dim', add11: 'maj(11)', min9: 'min9', minadd13: 'min6', dim7: 'dim7',
  maj9: 'maj9', aug: 'aug', 13: '13', min11: 'min11', 11: '11', '7sus2': 'sus2(b7)', minadd9: 'min(9)', minmaj7: 'minmaj7',
  '7b9': '7(b9)', maj7sus2: 'sus2(7)', augmaj7: '(1,3,#5,7)', min13: 'min13', maj13: 'maj13', maj7sus4: 'sus4(7)',
  maj11: 'maj11', dimb7: 'hdim7',
});

/**
 * One Chordonomicon token ("Csmin", "Bbmaj7", "A/Cs", "Csus4", "Cssus4") as a Harte label, or null.
 * Sharps are written "s", so "Csus4" is C sus4 while "Cssus4" is C♯ sus4.
 */
export function chordonomiconToHarte(token) {
  const match = /^([A-G])(b|s(?!us))?([^/]*)(?:\/.*)?$/.exec(token ?? '');
  if (!match) return null;
  const [, letter, accidental = '', suffix] = match;
  const shorthand = CHORDONOMICON_SUFFIXES[suffix];
  if (shorthand === undefined) return null;
  const root = letter + (accidental === 's' ? '#' : accidental);
  return root + ':' + shorthand;
}

/** The chord tokens of one Chordonomicon row's chord field, section tags dropped. */
export const chordonomiconTokens = (field) => field.split(' ').filter((token) => token && !token.startsWith('<'))
  .map(chordonomiconToHarte);

/** Add one song's counts into the accumulator in place (the builder's own scratch state). */
function addSong(counts, tokens) {
  const { quality, transition } = counts;
  let previous = null;
  for (const token of tokens) {
    const chord = token ? parseHarte(token) : null;
    const q = chord?.quality ? QUALITIES.indexOf(chord.quality) : -1;
    if (q < 0) {
      previous = null;
      continue;
    }
    quality[q] += 1; // one per beat-ish token: roughly time-weighted
    const isChange = previous && (previous.root !== chord.root || previous.q !== q);
    if (isChange) transition[previous.q][(chord.root - previous.root + 12) % 12][q] += 1;
    previous = { root: chord.root, q };
  }
  return counts;
}

const cloneCounts = (counts) => ({
  quality: [...counts.quality],
  transition: counts.transition.map((byInterval) => byInterval.map((row) => [...row])),
});

/** Add one song's counts into { quality: number[10], transition: number[10][12][10] } (returns a new object). */
export function countSong(counts, tokens) {
  return addSong(cloneCounts(counts), tokens);
}

export const emptyCounts = () => ({
  quality: QUALITIES.map(() => 0),
  transition: QUALITIES.map(() => Array.from({ length: 12 }, () => QUALITIES.map(() => 0))),
});

/** Log-probabilities: quality[q] = log P(q); change[from][interval][to] = log P(to, interval | a change from `from`). */
export function priorFromCounts(counts) {
  const qualityTotal = counts.quality.reduce((a, b) => a + b, 0) + SMOOTHING * QUALITIES.length;
  const change = counts.transition.map((byInterval, from) => {
    // A change must move: the same root and quality is not a change, so that cell is impossible.
    const cells = byInterval.flatMap((row, interval) => row.map((count, to) => (interval === 0 && to === from ? null : count + SMOOTHING)));
    const total = cells.reduce((sum, value) => sum + (value ?? 0), 0);
    return byInterval.map((row, interval) => row.map((_, to) => {
      const value = cells[interval * QUALITIES.length + to];
      return value === null ? null : round(Math.log(value / total));
    }));
  });
  return {
    qualities: QUALITIES,
    quality: counts.quality.map((count) => round(Math.log((count + SMOOTHING) / qualityTotal))),
    change,
  };
}

async function addBillboard(counts, folder) {
  let songs = 0;
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const text = await readFile(join(folder, entry.name, 'salami_chords.txt'), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!text) continue;
    addSong(counts, billboardTokens(text));
    songs += 1;
  }
  return songs;
}

/** Stream the Chordonomicon CSV (id,chords,…; the chord field never holds a comma). */
async function addChordonomicon(counts, path) {
  let songs = 0;
  let header = true;
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    if (header) {
      if (!line.startsWith('id,chords,')) throw new Error('Unexpected Chordonomicon header: ' + line.slice(0, 40));
      header = false;
      continue;
    }
    const first = line.indexOf(',');
    const second = line.indexOf(',', first + 1);
    if (first < 0 || second < 0) continue;
    addSong(counts, chordonomiconTokens(line.slice(first + 1, second)));
    songs += 1;
  }
  return songs;
}

// ChoCo partitions released under CC BY 4.0 (ChoCo's LICENSE.md). Left out on purpose: Chordify, Mozart piano sonatas
// and JAAH (CC BY-NC-SA, whose share-alike would bind the shipped statistics), and Isophonics, USpop2002, RWC-Pop and
// Robbie Williams, which the real-song benchmark tests on (scripts/lib/songBench.js).
export const OPEN_CHOCO_PARTITIONS = Object.freeze([
  'wikifonia', 'biab-internet-corpus', 'ireal-pro', 'real-book', 'jazz-corpus', 'weimar', 'nottingham', 'rock-corpus',
  'when-in-rome', 'schubert-winterreise',
]);

/** The Harte chord labels of a ChoCo JAMS document (its converted chord_harte annotation, else plain chord), or []. */
export function jamsTokens(jams) {
  const annotation = jams.annotations?.find(({ namespace }) => namespace === 'chord_harte')
    ?? jams.annotations?.find(({ namespace }) => namespace === 'chord');
  return annotation ? annotation.data.map(({ value }) => (typeof value === 'string' ? value : null)) : [];
}

async function jamsFiles(folder) {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith('.jams')
    && (entry.parentPath ?? entry.path).replaceAll('\\', '/').includes('/jams-converted'))
    .map((entry) => join(entry.parentPath ?? entry.path, entry.name));
}

/** Count the open ChoCo partitions under root (…/choco/partitions); returns { partition: songs }. */
async function addChoco(counts, root, partitions = OPEN_CHOCO_PARTITIONS) {
  const unknown = partitions.filter((name) => !OPEN_CHOCO_PARTITIONS.includes(name));
  if (unknown.length) throw new Error('Not an open, non-benchmark ChoCo partition: ' + unknown.join(', '));
  const tally = {};
  for (const partition of partitions) {
    let songs = 0;
    for (const file of await jamsFiles(join(root, partition))) {
      const text = await readFile(file, 'utf8');
      addSong(counts, jamsTokens(JSON.parse(text.replace(/\bNaN\b/g, 'null'))));
      songs += 1;
    }
    if (songs) tally[partition] = songs;
  }
  return tally;
}

/** POP909 (MIT): the audio-aligned Harte chord labels of each song, from the release zip. */
async function addPop909(counts, path) {
  const { default: AdmZip } = await import('adm-zip');
  let songs = 0;
  for (const entry of new AdmZip(path).getEntries()) {
    if (!/^POP909\/\d{3}\/chord_audio\.txt$/.test(entry.entryName)) continue;
    const labels = entry.getData().toString('utf8').trim().split(/\r?\n/).map((line) => line.trim().split(/\s+/)[2] ?? null);
    addSong(counts, labels);
    songs += 1;
  }
  return songs;
}

/**
 * A weighted mixture of priors, in probability space: [{ prior, weight }] → prior. Lets small, well-matched collections
 * (pop charts) set the character while large ones (jazz lead sheets, crowd-sourced charts) fill in rare changes.
 */
export function mixPriors(parts) {
  const total = parts.reduce((sum, { weight }) => sum + weight, 0);
  if (!(total > 0)) throw new Error('Mixture weights must add up to more than 0');
  const [{ prior: first }] = parts;
  if (parts.some(({ prior }) => prior.qualities.join() !== first.qualities.join())) throw new Error('Priors use different qualities');
  const mix = (pick) => round(Math.log(parts.reduce((sum, { prior, weight }) => sum + weight * Math.exp(pick(prior)), 0) / total));
  return {
    source: parts.map(({ prior, weight }) => `${Math.round(100 * weight / total)} %: ${prior.source}`).join(' | '),
    qualities: first.qualities,
    quality: first.quality.map((_, q) => mix((prior) => prior.quality[q])),
    change: first.change.map((byInterval, from) => byInterval.map((row, interval) => row.map((value, to) =>
      (value === null ? null : mix((prior) => prior.change[from][interval][to]))))),
  };
}

const RAW = 'data/progressions/raw';
const PATHS = Object.freeze({
  billboard: RAW + '/McGill-Billboard', pop909: RAW + '/POP909.zip', choco: RAW + '/choco-open/partitions',
  chordonomicon: RAW + '/chordonomicon/chordonomicon_v2.csv',
});

/**
 * The shipped prior: one prior per style, mixed. Pop charts set the character; lead sheets, jazz and classical fill in
 * rarer changes without letting 36,000 iReal Pro jazz charts turn every chord into a seventh. Weights were chosen on the
 * real-song benchmark's dev split (npm run eval:songs -- --set dev) and checked on its test split.
 */
export const RECIPE = Object.freeze([
  { name: 'pop', weight: .7, billboard: true, pop909: true, partitions: ['rock-corpus'] },
  { name: 'lead sheets and folk', weight: .2, partitions: ['wikifonia', 'biab-internet-corpus', 'nottingham'] },
  { name: 'jazz', weight: .05, partitions: ['ireal-pro', 'real-book', 'weimar', 'jazz-corpus'] },
  { name: 'classical', weight: .05, partitions: ['when-in-rome', 'schubert-winterreise'] },
]);

/** Count one group's sources into a prior: { source, quality, change, … }. */
async function buildGroup({ billboard = false, pop909 = false, partitions = [], chordonomicon = false }, paths = PATHS) {
  const counts = emptyCounts();
  const sources = [];
  if (billboard) sources.push(`McGill Billboard v2.0 (CC0), ${await addBillboard(counts, paths.billboard)} songs`);
  if (pop909) sources.push(`POP909 (MIT), ${await addPop909(counts, paths.pop909)} songs`);
  if (partitions.length) {
    const tally = await addChoco(counts, paths.choco, partitions);
    const missing = partitions.filter((name) => !tally[name]);
    if (missing.length) throw new Error(`No ChoCo charts for ${missing.join(', ')}: run npm run fetch:chord-training`);
    sources.push(`ChoCo (CC BY 4.0): ${Object.entries(tally).map(([name, n]) => `${name} ${n}`).join(', ')}`);
  }
  if (chordonomicon) {
    sources.push(`Chordonomicon v2 (Kantarelis et al. 2024, CC BY-NC 4.0), ${await addChordonomicon(counts, paths.chordonomicon)} songs`);
  }
  if (!sources.length) throw new Error('A group needs at least one source');
  return { source: sources.join('; '), ...priorFromCounts(counts) };
}

async function main() {
  const { values } = parseArgs({ options: {
    billboard: { type: 'string' }, 'no-billboard': { type: 'boolean' }, chordonomicon: { type: 'string' },
    choco: { type: 'string' }, pop909: { type: 'string' }, partitions: { type: 'string' }, mix: { type: 'string' },
    out: { type: 'string', default: 'src/sound/harmony/chordPrior.json' },
  } });
  let prior;
  if (values.mix) {
    // --mix prior-a.json=0.6,prior-b.json=0.4
    const parts = await Promise.all(values.mix.split(',').map(async (item) => {
      const [file, weight] = item.split('=');
      return { prior: JSON.parse(await readFile(file, 'utf8')), weight: Number(weight) };
    }));
    if (parts.some(({ weight }) => !(weight >= 0))) throw new Error('Each --mix entry needs file=weight');
    prior = mixPriors(parts);
  } else if (values.choco || values.pop909 || values.chordonomicon || values['no-billboard'] || values.billboard) {
    // One pooled prior from the sources named on the command line.
    const paths = { ...PATHS, ...Object.fromEntries(['billboard', 'pop909', 'choco', 'chordonomicon'].filter((k) => values[k]).map((k) => [k, values[k]])) };
    prior = await buildGroup({
      billboard: !values['no-billboard'], pop909: Boolean(values.pop909), chordonomicon: Boolean(values.chordonomicon),
      partitions: values.choco ? (values.partitions ? values.partitions.split(',') : OPEN_CHOCO_PARTITIONS) : [],
    }, paths);
  } else {
    const parts = [];
    for (const group of RECIPE) {
      const built = await buildGroup(group);
      parts.push({ prior: { ...built, source: `${group.name}: ${built.source}` }, weight: group.weight });
    }
    prior = mixPriors(parts);
  }
  await writeFile(values.out, JSON.stringify(prior) + '\n');
  const shares = prior.quality.map((logP, q) => `${prior.qualities[q]} ${(100 * Math.exp(logP)).toFixed(1)}%`).join(', ');
  console.log(`${prior.source}\nQuality shares: ${shares}\nWritten to ${values.out}`);
}

if (process.argv[1]?.endsWith('build-chord-prior.js')) {
  main().catch((error) => {
    console.error('Could not build the chord prior: ' + error.message);
    process.exitCode = 1;
  });
}
