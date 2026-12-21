// Build chord-model training songs from timed chord annotations (Isophonics, USPOP2002 JAMS) and their recordings.
//   node scripts/chord-model/build-set.mjs <out dir> <jams dir | McGill-Billboard dir> [--limit n] [--artist hint]
// --artist: searched with every title whose annotation names no artist (e.g. "Robbie Williams", "Schubert Winterreise").
// A meta.csv beside the JAMS files (ChoCo: id,title,...,performer,...) gives each song's performer instead.
// For each annotation: find the recording on YouTube (its length must be within MAX_LENGTH_GAP of the annotated one,
// so it is the same version), download the audio, and write <out>/<set>_<n>/{audio.*, labels.json, features.f32}.
// The recordings belong to their owners: keep <out dir> outside git.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { chordFeatures, decode } from '../chord-features.mjs';
import { billboardSong, jamsSegments } from './labels.mjs';

const MAX_LENGTH_GAP = 4; // seconds
const SKIP = /live|cover|karaoke|instrumental|remix|lyrics? video|reaction|tutorial|piano version|8-bit/i;
const ARTIST_BY_RELEASE = [
  [/^(A Hard Day's Night|Abbey Road|Beatles for Sale|Help!|Let It Be|Magical Mystery Tour|Please Please Me|Revolver|Rubber Soul|Sgt\. Pepper|The Beatles CD|With the Beatles)/, 'The Beatles'],
  [/^Greatest Hits I/, 'Queen'], [/^Carole King/, 'Carole King'], [/^Zwielicht/, 'Zweieck'],
];
const env = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const yt = (args) => execFileSync('yt-dlp', ['--js-runtimes', 'node', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });

function findRecording({ title, release, duration, artist: known }) {
  const artist = known || (ARTIST_BY_RELEASE.find(([pattern]) => pattern.test(release ?? ''))?.[1] ?? '');
  const query = `${title.replace(/^\d+\s*-\s*/, '')} ${artist || release}`;
  const lines = yt(['--flat-playlist', '--print', '%(id)s\t%(duration)s\t%(channel)s\t%(title)s', `ytsearch10:${query}`]).trim().split('\n');
  const hits = lines.map((line) => { const [id, seconds, channel, name] = line.split('\t'); return { id, seconds: Number(seconds), channel, name }; })
    .filter((hit) => Math.abs(hit.seconds - duration) <= MAX_LENGTH_GAP && !SKIP.test(hit.name));
  return hits.find((hit) => / - Topic$/.test(hit.channel)) ?? hits[0] ?? null;
}

function download(dir, id) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      yt(['-q', '--no-playlist', '-f', 'bestaudio', '-o', join(dir, 'audio.%(ext)s'), `https://www.youtube.com/watch?v=${id}`]);
      return readdirSync(dir).find((f) => f.startsWith('audio.'));
    } catch { /* YouTube refuses now and then; try again */ }
  }
  return null;
}

/** One CSV line as fields: commas inside "quoted" fields stay (a title like "Love, Love, Love"), "" is a quote. */
export function csvFields(line) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted && ch === '"' && line[i + 1] === '"') { field += '"'; i += 1; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { fields.push(field); field = ''; }
    else field += ch;
  }
  fields.push(field);
  return fields;
}

/** ChoCo's meta.csv as { id: performer }; empty when there is none. */
function performers(dir) {
  const path = join(dir, 'meta.csv');
  if (!existsSync(path)) return {};
  const [head, ...rows] = readFileSync(path, 'utf8').trim().split(/\r?\n/).map(csvFields);
  const id = head.indexOf('id');
  const who = head.indexOf('performer');
  return id < 0 || who < 0 ? {} : Object.fromEntries(rows.map((row) => [row[id], row[who]]));
}

/** The annotated songs in a folder: JAMS files (Isophonics, USPOP2002) or McGill Billboard's numbered folders. */
function listSongs(dir, artistHint = '') {
  const billboard = readdirSync(dir).filter((name) => existsSync(join(dir, name, 'salami_chords.txt')));
  if (billboard.length) {
    return billboard.map((name) => ({ key: `billboard_${name}`, read: () => {
      const song = billboardSong(readFileSync(join(dir, name, 'salami_chords.txt'), 'utf8'));
      return { meta: { title: song.title, artist: song.artist, release: '', duration: song.duration }, segments: song.segments };
    } }));
  }
  const byId = performers(dir);
  return readdirSync(dir).filter((f) => f.endsWith('.jams')).map((file) => ({ key: file.replace(/\.jams$/, ''), read: () => {
    const jams = JSON.parse(readFileSync(join(dir, file), 'utf8').replace(/:\s*NaN/g, ': null'));
    const meta = jams.file_metadata;
    const artist = meta.artist || byId[file.replace(/\.jams$/, '')] || artistHint;
    return { meta: { ...meta, artist }, segments: jamsSegments(jams) };
  } }));
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string' }, artist: { type: 'string' } } });
  const [outDir, jamsDir] = positionals;
  const songs = listSongs(jamsDir, values.artist).slice(0, Number(values.limit ?? Infinity));
  let kept = 0;
  for (const { key, read } of songs) {
    const dir = join(outDir, key);
    if (existsSync(join(dir, 'features.f32'))) { kept += 1; continue; }
    const { meta, segments } = read();
    let hit = null;
    try { hit = findRecording(meta); } catch { /* search failed */ }
    if (!hit) { console.log(`no matching recording: ${meta.title} (${meta.release})`); continue; }
    mkdirSync(dir, { recursive: true });
    const audio = download(dir, hit.id);
    if (!audio) { console.log(`download failed: ${meta.title}`); rmSync(dir, { recursive: true, force: true }); continue; }
    const { times, features, width } = chordFeatures(decode(join(dir, audio)));
    writeFileSync(join(dir, 'features.f32'), Buffer.from(features.buffer));
    writeFileSync(join(dir, 'labels.json'), JSON.stringify({
      title: meta.title, release: meta.release, duration: meta.duration, recording: hit,
      width, frames: times.length, firstTime: times[0], hop: times[1] - times[0], segments,
    }));
    kept += 1;
    console.log(`${kept}. ${meta.title} ← ${hit.name} [${hit.channel}]`);
  }
}

await main();
