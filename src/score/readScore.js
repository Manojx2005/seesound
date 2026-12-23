// Opens a person's own score, on the device: MusicXML (.musicxml, .xml, .mxl), MuseScore (.mscz, .mscx), MIDI (.mid), PDF or photos of its pages.
//
// score: { title, parts: [{ name, clefs: [{ sign, base }], measures: [{ beat, label }], steps, chords? }] }
// step:  { beat, measure (an index), notes: [{ midi (as it sounds), diatonic (as it is written), letter, alter, staff, beats }] }
// chords: the names printed over the staff, [{ beat, chord: { root, quality } }], as they are written
// A step is everything that starts together: one note, or a chord.
import { isMidi, readMidi } from './midi.js';
import { readMusicXml } from './musicxml.js';
import { readMscx } from './mscx.js';
import { openZip } from './unzip.js';

const MAX_BYTES = 60e6;

/** An error with a translation key for the screen. */
function scoreError(key, cause) {
  return Object.assign(new Error(key), { name: 'ScoreError', key, cause });
}

function decodeText(bytes) {
  const [a, b] = bytes;
  const encoding = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

async function readCompressed(bytes) {
  const read = openZip(bytes, MAX_BYTES);
  const container = await read('META-INF/container.xml');
  const named = container && new DOMParser().parseFromString(decodeText(container), 'application/xml').querySelector('rootfile')?.getAttribute('full-path');
  const path = named || read.names.find((name) => /\.mscx$/i.test(name));
  const score = path && await read(path);
  if (!score) throw new Error('No score in this archive');
  return readText(decodeText(score));
}

const readText = (text) => (/<museScore[\s>]/.test(text.slice(0, 2000)) ? readMscx(text) : readMusicXml(text));
const isPdf = (bytes) => new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');
const isPicture = ({ type, name }) => type.startsWith('image/') || /\.(jpe?g|png|webp|hei[cf]|avif|gif|bmp)$/i.test(name);

function readBytes(bytes, options) {
  if (isPdf(bytes)) return import('./pdf/readPdf.js').then(({ readPdf }) => readPdf(bytes, options)).then((score) => ({ ...score, isPrinted: true }));
  if (isMidi(bytes)) return readMidi(bytes);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readCompressed(bytes); // "PK"
  return readText(decodeText(bytes));
}

/** Pages photographed one by one, in the order of their names. */
async function readPhotos(files, options) {
  const [{ openPicture, readPictures }, { joinSystems }] = await Promise.all([import('./photo/readPictures.js'), import('./pdf/joinPages.js')]);
  const pages = [];
  for (const file of files.toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) pages.push(await openPicture(file));
  return { title: null, parts: joinSystems(await readPictures(pages, options)), isPrinted: true, isPhoto: true };
}

const nameWithoutType = (name) => name.replace(/\.[^.]+$/, '');

/**
 * files: one score file, or photos of its pages. onProgress({ loading } | { reading }), each 0 to 1, while pictures are read.
 * Resolves to the score, with only the parts that have notes. isPrinted: read from its looks, which do not tell how a
 * transposing instrument sounds. Throws a ScoreError whose key says why not, or the signal's reason.
 */
export async function readScore(files, { onProgress, signal } = {}) {
  const [file] = files;
  if (files.some(({ size }) => size > MAX_BYTES)) throw scoreError('score.error.unread');
  let score;
  try {
    score = files.every(isPicture) ? await readPhotos(files, { onProgress, signal }) : await readBytes(new Uint8Array(await file.arrayBuffer()), { onProgress, signal });
  } catch (error) {
    signal?.throwIfAborted();
    throw scoreError(error.key ?? 'score.error.unread', error);
  }
  const parts = score.parts.filter(({ steps }) => steps.length);
  if (!parts.length) throw scoreError('score.error.empty');
  return { title: score.title ?? (score.isPhoto ? null : nameWithoutType(file.name)), isPrinted: Boolean(score.isPrinted), parts };
}

/** The steps to play: the whole part, or one staff of it (0 = upper, 1 = lower). */
export function stepsOf(part, staff = null) {
  if (staff === null) return part.steps;
  return part.steps.map((step) => ({ ...step, notes: step.notes.filter((note) => note.staff === staff) })).filter(({ notes }) => notes.length);
}
