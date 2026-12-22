// Openly licensed recordings with timed chords, as one song list for features, training and evaluation, already split.
//   node scripts/chord-model/open-sets.mjs <out songs.json> --guitarset <dir> --winterreise <dir> --aam <dir>
//   node scripts/chord-model/open-sets.mjs <out songs.json> --rwc-pop <dir> --charts <songs.json used for training>
// A song: { id, source, split: 'train' | 'tune' | 'test', cluster, audio, segments: [[start, end, class]] }.
// `cluster` groups recordings that are not independent (the same song sung twice): intervals are drawn over clusters.
// Splits are fixed here, before any training: GuitarSet by player, Winterreise by song, AAM by song.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { classOf, IGNORE } from './labels.mjs';

// Every real clip of data/chord_testset/real_charts.json is GuitarSet player 00, so that player is never trained on.
export const GUITARSET_SPLIT = Object.freeze({ '00': 'test', '01': 'train', '02': 'train', '03': 'train', '04': 'tune', '05': 'test' });
const MAX_IGNORED = 0.35; // more labelled time than this unreadable: the label format is not what this file expects

/** Stable split of a song name: 60 % train, 15 % tune, 25 % test. */
export function splitByName(name) {
  const share = createHash('sha1').update(name).digest().readUInt32LE(0) / 2 ** 32;
  return share < 0.6 ? 'train' : share < 0.75 ? 'tune' : 'test';
}

const filesUnder = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

/** GuitarSet's chords as played: each take has the lead sheet's chords first and the performed ones after them. */
export function performedChords(jams) {
  const all = jams.annotations.filter((a) => a.namespace === 'chord' || a.namespace === 'chord_harte');
  return (all.at(-1)?.data ?? []).map(({ time, duration, value }) => [time, time + duration, classOf(value)]);
}

/** Accompaniment takes only: a solo take need not sound the chord it is labelled with. */
export function guitarSet(dir) {
  const files = filesUnder(dir);
  const audio = new Map(files.filter((f) => /_comp_mic\.(wav|flac)$/.test(f)).map((f) => [basename(f).replace(/_mic\.\w+$/, ''), f]));
  return files.filter((f) => f.endsWith('_comp.jams')).flatMap((file) => {
    const name = basename(file, '.jams');
    const [player, ...piece] = name.split('_');
    if (!audio.has(name) || !GUITARSET_SPLIT[player]) return [];
    return [{ id: `guitarset_${name}`, source: 'guitarset', split: GUITARSET_SPLIT[player], cluster: `guitarset_${piece.join('_')}`, audio: audio.get(name),
      segments: performedChords(JSON.parse(readFileSync(file, 'utf8').replace(/:\s*NaN/g, ': null'))) }];
  });
}

/** A chord CSV with a header (start;end;…;majmin or shorthand) as segments. */
export function csvSegments(text) {
  const [head, ...rows] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((line) => line.split(line.includes(';') ? ';' : ',').map((v) => v.trim().replace(/^"|"$/g, '')));
  const column = (...names) => names.map((name) => head.indexOf(name)).find((i) => i >= 0) ?? -1;
  const [start, end, label] = [column('start', 't_start'), column('end', 't_end'), column('shorthand', 'majmin', 'extended', 'chord')];
  if (start < 0 || end < 0 || label < 0) throw new Error(`chord table without start, end and a chord column: ${head}`);
  return rows.map((row) => [Number(row[start]), Number(row[end]), classOf(row[label])]);
}

export function winterreise(dir) {
  const files = filesUnder(dir);
  // 03_ExtraMaterial has tables and audio of the same names for other versions of the recordings: their times differ.
  const chords = files.filter((f) => /[\\/]02_Annotations[\\/]ann_audio_chord[\\/][^\\/]+\.csv$/.test(f));
  const byName = new Map(chords.map((f) => [basename(f, '.csv'), f]));
  return files.filter((f) => /[\\/]01_RawData[\\/]audio_wav[\\/][^\\/]+\.wav$/.test(f)).flatMap((audio) => {
    const name = basename(audio, '.wav'); // Schubert_D911-01_HU33
    if (!byName.has(name)) return [];
    const song = name.split('_').slice(0, 2).join('_');
    if (name.endsWith('_SC06') && splitByName(song) !== 'test') return []; // CC BY-NC-ND in its own licence file: heard in tests, never trained on
    return [{ id: `winterreise_${name}`, source: 'winterreise', split: splitByName(song), cluster: song, audio, segments: csvSegments(readFileSync(byName.get(name), 'utf8')) }];
  });
}

/** AAM's beat table (ARFF): each beat's time and chord; a chord lasts to the next beat. */
export function arffSegments(text) {
  const names = [...text.matchAll(/^@ATTRIBUTE\s+('[^']*'|"[^"]*"|\S+)/gim)].map((m) => m[1].replace(/^['"]|['"]$/g, '').toLowerCase());
  const time = names.findIndex((n) => n.includes('time'));
  const chord = names.findIndex((n) => n.includes('chord'));
  if (time < 0 || chord < 0) throw new Error(`beat table without a time and a chord: ${names}`);
  const rows = text.split(/^@DATA\s*$/im)[1].trim().split(/\r?\n/).filter((line) => line && !line.startsWith('%'))
    .map((line) => line.split(',').map((v) => v.trim().replace(/^['"]|['"]$/g, '')));
  return rows.slice(0, -1).map((row, i) => [Number(row[time]), Number(rows[i + 1][time]), classOf(row[chord].replace(/^([A-G][#b]?):?(?=[a-z0-9])/, '$1:'))]);
}

export function aam(dir) {
  const files = filesUnder(dir);
  const tables = new Map(files.filter((f) => /beatinfo\.arff$/i.test(f)).map((f) => [/\d{4}/.exec(basename(f))?.[0], f]));
  return files.filter((f) => /\.(flac|wav|mp3)$/i.test(f)).flatMap((audio) => {
    const id = /\d{4}/.exec(basename(audio))?.[0];
    if (!tables.has(id)) return [];
    return [{ id: `aam_${id}`, source: 'aam', split: splitByName(`aam_${id}`), cluster: `aam_${id}`, audio, segments: arffSegments(readFileSync(tables.get(id), 'utf8')) }];
  });
}

const GRID = 0.25; // seconds
const onGrid = (segments) => {
  const cells = new Int8Array(Math.ceil(segments.at(-1)[1] / GRID)).fill(IGNORE);
  for (const [start, end, c] of segments) cells.fill(c, Math.round(start / GRID), Math.round(end / GRID));
  return cells;
};

/** How well an excerpt's chords fit a whole song where they fit best: the share of its time with the same chord. */
export function excerptFit(song, excerpt) {
  const [whole, part] = [onGrid(song), onGrid(excerpt)];
  const counted = part.reduce((n, c) => n + (c >= 0 && c < 36), 0);
  let best = 0;
  for (let at = 0; at + part.length * 0.9 <= whole.length; at += 1) {
    let same = 0;
    for (let i = 0; i < part.length; i += 1) if (part[i] >= 0 && part[i] < 36 && part[i] === whole[at + i]) same += 1;
    best = Math.max(best, same);
  }
  return best / Math.max(1, counted);
}

const SAME_CHART = 0.85;
const MAX_UNMATCHED = 0.05;

/**
 * RWC Popular Music (RWC-P): real pop with a full band. Bands synthesized from charts of these very
 * songs were in training, under other numbers,  so each recording is matched to its chart by its chords and takes
 * that chart's split. One that fits no chart might have been seen and is left out; many such
 * mean the matching itself is wrong, and it throws.
 */
export function rwcPop(dir, charts) {
  const files = filesUnder(dir);
  const known = charts.filter(({ source, id }) => source === 'rwc-pop' || id.startsWith('rwc-pop_'));
  const tables = new Map(files.filter((f) => /RWC_P\d{3}\.csv$/.test(f)).map((f) => [/P(\d{3})\.csv$/.exec(f)[1], f]));
  const taken = new Map();
  const unmatched = [];
  const songs = files.filter((f) => /\.(wav|flac)$/i.test(f)).flatMap((audio) => {
    const number = /P(\d{3})/.exec(basename(audio))?.[1];
    if (!tables.has(number)) return [];
    const id = `rwcpop_${number}`;
    const segments = csvSegments(readFileSync(tables.get(number), 'utf8'));
    const [best] = known.map((chart) => ({ chart, likeness: excerptFit(segments, chart.segments) })).sort((a, b) => b.likeness - a.likeness);
    if (!best || best.likeness < SAME_CHART) { unmatched.push(id); return []; }
    if (taken.has(best.chart.id)) throw new Error(`${id} and ${taken.get(best.chart.id)} match one chart`);
    taken.set(best.chart.id, id);
    return [{ id, source: 'rwcpop', split: best.chart.split, cluster: id, audio, segments }];
  });
  if (unmatched.length > MAX_UNMATCHED * tables.size) throw new Error(`no chart fits ${unmatched.join(', ')}: they may have been in training`);
  if (unmatched.length) console.error(`left out, no chart fits: ${unmatched.join(', ')}`);
  return songs;
}

/** Refuses a list that would train on nonsense or test on training material; returns counts per source and split. */
export function checkSongs(songs) {
  const splits = new Map();
  const counts = {};
  const labels = {};
  for (const { id, source, split, cluster, segments } of songs) {
    if (!segments.length || segments.some(([a, b]) => !(b >= a))) throw new Error(`${id}: broken chord times`);
    // GuitarSet players share the same pieces, so there the player decides the split and the piece is only a cluster.
    if (source !== 'guitarset' && splits.has(cluster) && splits.get(cluster) !== split) throw new Error(`${cluster}: in two splits`);
    splits.set(cluster, split);
    (counts[source] ??= { train: 0, tune: 0, test: 0 })[split] += 1;
    const tally = labels[source] ??= { seconds: 0, ignored: 0, families: [0, 0, 0, 0] };
    for (const [a, b, c] of segments) {
      tally.seconds += b - a;
      if (c === IGNORE) tally.ignored += b - a;
      else tally.families[c === 36 ? 3 : c % 3] += b - a;
    }
  }
  if (new Set(songs.map((s) => s.id)).size !== songs.length) throw new Error('two songs share an id');
  for (const [source, { seconds, ignored, families }] of Object.entries(labels)) {
    if (ignored > MAX_IGNORED * seconds) throw new Error(`${source}: ${(100 * ignored / seconds).toFixed(0)} % of the time has no usable label`);
    if (!families[0] || !families[1]) throw new Error(`${source}: no ${families[0] ? 'minor' : 'major'} chords were read`);
  }
  return { counts, labels };
}

if (process.argv[1]?.endsWith('open-sets.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { guitarset: { type: 'string' }, winterreise: { type: 'string' }, aam: { type: 'string' }, 'rwc-pop': { type: 'string' }, charts: { type: 'string' } } });
  const songs = [['guitarset', guitarSet], ['winterreise', winterreise], ['aam', aam], ['rwc-pop', (dir) => rwcPop(dir, JSON.parse(readFileSync(values.charts, 'utf8')))]].flatMap(([name, read]) => (values[name] ? read(values[name]) : []));
  const { counts, labels } = checkSongs(songs);
  writeFileSync(positionals[0], JSON.stringify(songs));
  console.table(counts);
  for (const [source, { seconds, ignored, families }] of Object.entries(labels)) {
    console.log(source, `${(seconds / 60).toFixed(0)} min, ${(100 * ignored / seconds).toFixed(1)} % unlabelled; major/minor/dim/none min:`, families.map((s) => (s / 60).toFixed(0)).join(' / '), extname(songs.find((s) => s.source === source).audio));
  }
}
