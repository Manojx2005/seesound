import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import AdmZip from 'adm-zip';
import { parse } from 'csv-parse/sync';
import { estimateKey } from '../../src/harmony/key.js';
import { normalizedSongId } from '../../src/progressions/alignment.js';
import { decodeChord, encodeChord, UNKNOWN } from '../../src/progressions/degrees.js';
import { filenames, partitions } from './choco.js';
import { readSongs, triad } from './dataset.js';

const csv = (text) => parse(text, { columns: true, skip_empty_lines: true });
const collapse = (text) => text.replace(/(.)\1+/gu, '$1').replace(/^-|-$/gu, '');
const identity = (title, artist) => normalizedSongId({ title, artist });

function songFromEvents(title, artist, events) {
  const sections = [];
  for (const { token, tonic, mode } of events) {
    const last = sections.at(-1);
    if (!last || last.tonic !== tonic || last.mode !== mode) sections.push({ tonic, mode, degrees: '' });
    const chord = decodeChord(token);
    sections.at(-1).degrees += chord ? encodeChord(chord, tonic) : UNKNOWN;
  }
  const sequence = collapse(events.map(({ token }) => token).join(''));
  return { title, artist, id: identity(title, artist), sequence,
    sections: sections.map((section) => ({ ...section, degrees: collapse(section.degrees) })) };
}

function timedLabels(text) {
  return text.trim().split(/\r?\n/).map((line) => {
    const [start, , label] = line.trim().split(/\s+/);
    return { start: Number(start), label };
  });
}

export function parsePop(title, artist, chords, keyText) {
  const keys = timedLabels(keyText);
  let index = 0;
  const events = timedLabels(chords).map(({ start, label }) => {
    while (keys[index + 1]?.start <= start) index += 1;
    const { root: tonic, quality: mode } = decodeChord(triad(keys[index].label));
    return { token: triad(label), tonic, mode };
  });
  return songFromEvents(title, artist, events);
}

// The pinned workbook uses inline strings in columns A–C, with numeric XML escapes.
export function popIndex(xml) {
  return Array.from(xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs), ([, row]) => {
    const fields = Array.from(row.matchAll(/<c r="[ABC]\d+"[^>]*><is><t>(.*?)<\/t>/gs), ([, text]) =>
      text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replaceAll('&amp;', '&'));
    if (fields.length !== 3) throw new Error('Unexpected POP909 index row');
    return fields;
  }).slice(1);
}

function readPop(path) {
  const archive = new AdmZip(path);
  const workbook = new AdmZip(archive.readFile('POP909/index.xlsx'));
  const rows = popIndex(workbook.readAsText('xl/worksheets/sheet1.xml'));
  if (rows.length !== 909) throw new Error('Incomplete POP909 index');
  return rows.map(([number, title, artist]) => {
    const read = (field) => archive.readAsText(`POP909/${number}/${field}_audio.txt`);
    return parsePop(title, artist, read('chord'), read('key'));
  });
}

export function parseMpb(text, credits) {
  const names = new Map(csv(credits).map((row) => [row.corpus_id, row.composer]));
  const groups = new Map();
  for (const row of csv(text)) {
    const id = [row.corpus_id, row.composition_id].join('/');
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return [...groups.values()].map((rows) => {
    const events = rows.map(({ chord_symbol: symbol, root, key, mode }) => {
      const quality = symbol.startsWith('*m') ? 'minor' : 'major';
      const token = /[Ø°]|[b#]5/.test(symbol) ? UNKNOWN : encodeChord({ root: Number(root), quality });
      return { token, tonic: Number(key), mode };
    });
    return songFromEvents(rows[0].composition_name, names.get(rows[0].corpus_id), events);
  });
}

const JAPANESE = {
  'Eien no replica': ['永遠のレプリカ', '西一男'],
  'Magic in your eyes': ['Magic in your eyes', '吉井弘美'],
  'Spice of Life': ['Spice of Life', '風戸ヒサヨシ'],
  'Koino Ver.2.4': ['恋のVer.2.4', 'イヴズ'],
  'Funky Life': ['Funky Life', 'オリケン'],
  PROLOGUE: ['PROLOGUE', '緒方智美'],
  'Jinsei konnamono': ['人生こんなもの', 'フィーバーズ'],
  Doukoku: ['慟哭', '西一男'],
};

export function parseChoco(track, source = 'rwc-pop') {
  const { title } = track.file_metadata;
  const artist = track.sandbox.performers.join(' & ');
  const annotation = track.annotations.find(({ namespace }) => namespace === 'chord');
  if (!annotation) throw new Error(`Missing chord data for ${title}`);
  const profile = Array(12).fill(0);
  const tokens = annotation.data.map(({ value, duration }) => {
    const token = triad(value.replace(/^([A-G][#b]?)(?=\/|$)/, '$1:maj'));
    const chord = decodeChord(token);
    if (chord) {
      for (const interval of [0, chord.quality === 'minor' ? 3 : 4, 7]) profile[(chord.root + interval) % 12] += duration;
    }
    return token;
  });
  const key = estimateKey(profile);
  const song = songFromEvents(title, artist, tokens.map((token) => ({ token, ...key })));
  if (!key) song.sections = [];
  if (source === 'rwc-pop' && JAPANESE[title]) song.aliases = [identity(...JAPANESE[title])];
  return song;
}

const HINDI = {
  'phir le aaya dil': ['Rekha Bhardwaj', 'फिर ले आया दिल', 'रेखा भारद्वाज', 'Phir Le Aya Dil'],
  'jo bhi main': ['Mohit Chauhan', 'जो भी मैं', 'मोहित चौहान'],
  'dil dhadakne do': ['Priyanka Chopra', 'दिल धड़कने दो', 'प्रियंका चोपड़ा'],
  bahara: ['Shreya Ghoshal', 'बहारा', 'श्रेया घोषाल'],
  'mast magan': ['Arijit Singh', 'मस्त मगन', 'अरिजीत सिंह'],
  'mere rashke qamar': ['Rahat Fateh Ali Khan', 'मेरे रश्के क़मर', 'राहत फ़तेह अली ख़ान'],
  iktara: ['Kavita Seth', 'इकतारा', 'कविता सेठ'],
  bulleya: ['Amit Mishra', 'बुल्लेया', 'अमित मिश्रा'],
  'tum hi ho': ['Arijit Singh', 'तुम ही हो', 'अरिजीत सिंह'],
  'kal ho na ho': ['Sonu Nigam', 'कल हो ना हो', 'सोनू निगम', 'Kal Ho Naa Ho'],
  'chahun main ya naa': ['Arijit Singh', 'चाहूँ मैं या ना', 'अरिजीत सिंह'],
  kesariya: ['Arijit Singh', 'केसरिया', 'अरिजीत सिंह'],
  'raataan lambiyan': ['Jubin Nautiyal', 'रातां लंबियां', 'जुबिन नौटियाल'],
  'ae dil hai mushkil': ['Arijit Singh', 'ऐ दिल है मुश्किल', 'अरिजीत सिंह'],
  kabira: ['Tochi Raina', 'कबीरा', 'तोची रैना'],
  'tera ban jaunga': ['Akhil Sachdeva', 'तेरा बन जाऊंगा', 'अखिल सचदेवा'],
  hawayein: ['Arijit Singh', 'हवाएँ', 'अरिजीत सिंह'],
  'channa mereya': ['Arijit Singh', 'चन्ना मेरेया', 'अरिजीत सिंह'],
  ilahi: ['Arijit Singh', 'इलाही', 'अरिजीत सिंह'],
  'abhi mujh mein kahin': ['Sonu Nigam', 'अभी मुझ में कहीं', 'सोनू निगम'],
  gerua: ['Arijit Singh', 'गेरुआ', 'अरिजीत सिंह'],
  'jeena jeena': ['Atif Aslam', 'जीना जीना', 'आतिफ असलम'],
  'pehla nasha': ['Udit Narayan', 'पहला नशा', 'उदित नारायण'],
  'tu jaane na': ['Atif Aslam', 'तू जाने ना', 'आतिफ असलम'],
  saware: ['Arijit Singh', 'सांवरे', 'अरिजीत सिंह', 'Saanware'],
  'enna sona': ['Arijit Singh', 'एन्ना सोना', 'अरिजीत सिंह'],
};

// Read the ordered chord events as text. Never execute downloaded source.
export function parseHindi(text) {
  const songs = [];
  for (const [, title, body] of text.matchAll(/^  "([^"]+)": \{([\s\S]*?)^  \}/gm)) {
    if (!Object.hasOwn(HINDI, title)) continue;
    const [artist, native, singer, alternate] = HINDI[title];
    const sequence = collapse(Array.from(body.matchAll(/name: "([^"]+)"/g), ([, name]) =>
      triad(name.replace(/^([A-G][#b]?)(m?)$/, (_, root, minor) => root + (minor ? ':min' : ':maj')))).join(''));
    const aliases = [title, native, alternate].filter(Boolean).flatMap((name) => [identity(name, singer), identity(name, artist)]);
    if (sequence.length >= 5) songs.push({ id: identity(title, artist), title, artist, aliases, sequence, partial: true, sections: [] });
  }
  return songs;
}

// These are related recordings, never evidence against a recognition result.
const COVER_LINKS = [
  ['長い間', 'Kiroro', '很爱很爱你|刘若英'],
  ['銀の龍の背に乗って', '中島みゆき', '最初的梦想|范玮琪'],
  ['幸せ', '小林幸子', '伤心太平洋|任贤齐'],
  ['愛される花 愛されぬ花', '中島みゆき', '原来你也在这里|刘若英'],
  ['ルージュ', '中島みゆき', '容易受伤的女人|邝美云'],
  ['ハーフムーン・セレナーデ', '河合奈保子', '月半小夜曲|陈慧娴'],
  ['Gaining Through Losing', '平井堅', '流星雨|f4'],
  ['水色', 'UA', '盛夏的果实|莫文蔚'],
  ['花咲く旅路', '原由子', '飘雪|陈慧娴'],
];

export function leadSheetSequence(labels) {
  return collapse(labels.map((label) => {
    const chord = /^([A-G][#b]?)(m?)(6|7|9)?$/.exec(label);
    return chord ? triad(chord[1] + (chord[2] ? ':min' : ':maj')) : UNKNOWN;
  }).join(''));
}

export function addReferences(hindi, sheet, demo) {
  const lead = sheet.annotations.find(({ namespace }) => namespace === 'chord_m21_leadsheet');
  const sequence = leadSheetSequence(lead.data.map(({ value }) => value));
  const title = '上を向いて歩こう';
  const artist = '坂本九';
  const aliases = ['Sukiyaki', 'Ue o Muite Arukou', 'Ue wo Muite Arukou', title]
    .flatMap((name) => [identity(name, artist), identity(name, 'Kyu Sakamoto')]);
  const sukiyaki = { id: identity(title, artist), title, artist, sequence, aliases, partial: true, sections: [] };
  const labels = demo.chords.split(/[|\s]+/).filter(Boolean).map((beat) => beat.split(':')[0]);
  const measured = leadSheetSequence(labels);
  if (sequence.length < 5 || measured.length < 5) throw new Error('Incomplete reference chart');
  return [sukiyaki, ...hindi.map((song) => song.id === 'channa mereya|arijit singh'
    ? { ...song, sequence: measured, aliases: [...song.aliases, identity(demo.title, 'Pritam & Arijit Singh')] }
    : song)];
}

export function catalogEntries(songs) {
  const entries = new Map();
  for (const { id, sequence, aliases = [], partial } of songs) {
    const value = partial ? { excerpt: sequence } : sequence;
    entries.set(id, value);
    for (const alias of aliases) if (!entries.has(alias)) entries.set(alias, value);
  }
  for (const [title, artist, source] of COVER_LINKS) {
    const id = identity(title, artist);
    if (!entries.has(id) && typeof entries.get(source) === 'string') entries.set(id, { cover: entries.get(source) });
  }
  return Object.fromEntries([...entries].sort(([a], [b]) => a.localeCompare(b, 'en')));
}

export function parseJams(text) {
  // Two Isophonics beat tracks encode missing beat numbers as bare NaN.
  return JSON.parse(text.replace(/^(\s*"value":\s*)NaN(?=,?\s*$)/gm, '$1null'));
}

export async function readCatalog(folder) {
  const raw = (file) => readFile(join(folder, '..', file), 'utf8');
  const groups = {
    Billboard: await readSongs(folder),
    POP909: readPop(join(folder, '..', 'POP909.zip')),
    MPB: parseMpb(await raw('harmony.csv'), await raw('corpora.csv')),
    'Hindi and Japanese references': addReferences(parseHindi(await raw('songDatabase.ts')),
      parseJams(await raw('wikifonia_4466.jams')), JSON.parse(await raw('channa_mereya.json'))),
  };
  for (const source of Object.keys(partitions)) {
    groups[source] = await Promise.all(filenames(source).map(async (file) =>
      parseChoco(parseJams(await raw(join(source, file))), source)));
  }
  const songs = new Map();
  for (const [source, tracks] of Object.entries(groups)) {
    const before = songs.size;
    for (const track of tracks) {
      if (track.id && track.sequence.length >= 2 && !songs.has(track.id)) songs.set(track.id, track);
    }
    console.log(`${source}: ${songs.size - before} additional songs`);
  }
  return [...songs.values()];
}
