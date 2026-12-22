// Chord sequences with a human key label (POP909, Isophonics, MPB), for fit.py.
//   node scripts/chord-key/build-set.mjs <out.json>   (needs data/progressions/raw, see data/progressions/SOURCES.md)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import AdmZip from 'adm-zip';
import { parseJams, parseMpb } from '../progressions/international.js';
import { triad } from '../progressions/dataset.js';
import { decodeChord } from '../../src/progressions/degrees.js';

const RAW = 'data/progressions/raw/';
const MIN_CHORDS = 6;
const POP909_SONGS = 909;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
const pitchClass = (note) => NAMES.indexOf(FLATS[note] ?? note);
const chord = (label, seconds) => ({ ...decodeChord(triad(label)), d: seconds });
const isKnown = ({ root }) => root !== undefined;

function pop909() {
  const zip = new AdmZip(`${RAW}POP909.zip`);
  const rows = (path) => zip.readAsText(path).trim().split(/\r?\n/).map((line) => line.trim().split(/\s+/));
  return Array.from({ length: POP909_SONGS }, (_, i) => String(i + 1).padStart(3, '0')).flatMap((id) => {
    const keys = rows(`POP909/${id}/key_audio.txt`);
    const match = keys.length === 1 && /^([A-G][#b]?):(maj|min)/.exec(keys[0][2]);
    if (!match) return []; // songs that change key have no single answer
    const ch = rows(`POP909/${id}/chord_audio.txt`).map(([start, end, label]) => chord(label, end - start)).filter(isKnown);
    return [{ tonic: pitchClass(match[1]), mode: match[2] === 'maj' ? 'major' : 'minor', ch }];
  });
}

/** The longest stretch in one key of each Isophonics song. */
function isophonics() {
  return readdirSync(`${RAW}isophonics`).filter((file) => file.endsWith('.jams')).flatMap((file) => {
    const { annotations } = parseJams(readFileSync(`${RAW}isophonics/${file}`, 'utf8'));
    const find = (name) => annotations.find(({ namespace }) => namespace === name)?.data ?? [];
    const key = find('key_mode').filter(({ value }) => value && value !== 'N').sort((a, b) => b.duration - a.duration)[0];
    const match = key && /^([A-G][#b]?)(?::(major|minor|maj|min))?$/.exec(key.value);
    if (!match) return [];
    const ch = find('chord').filter(({ time }) => time >= key.time - 0.5 && time < key.time + key.duration)
      .map(({ value, duration }) => chord(value.replace(/^([A-G][#b]?)(?=\/|$)/, '$1:maj'), duration)).filter(isKnown);
    return ch.length < MIN_CHORDS ? [] : [{ tonic: pitchClass(match[1]), mode: (match[2] ?? 'major').startsWith('maj') ? 'major' : 'minor', ch }];
  });
}

function mpb() {
  return parseMpb(readFileSync(`${RAW}harmony.csv`, 'utf8'), readFileSync(`${RAW}corpora.csv`, 'utf8'))
    .filter(({ sections }) => sections.length === 1)
    .map(({ sections: [{ tonic, mode }], sequence }) => ({ tonic, mode, ch: [...sequence].map((token) => decodeChord(token)).filter(Boolean).map((c) => ({ ...c, d: 1 })) }))
    .filter(({ ch }) => ch.length >= MIN_CHORDS);
}

const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/chord-key/build-set.mjs <out.json>');
const sets = { POP909: pop909(), isophonics: isophonics(), MPB: mpb() };
writeFileSync(out, JSON.stringify(sets));
console.log(Object.entries(sets).map(([name, songs]) => `${name} ${songs.length}`).join(' · '));
