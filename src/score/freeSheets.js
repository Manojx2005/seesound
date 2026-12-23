// Sheet music that costs nothing. Only music whose composers' rights have ended, in editions that may be shared (public/sheets/CREDITS.txt).
import { readScore } from './readScore.js';

const FOLDER = `${import.meta.env.BASE_URL}sheets/`;

/** Comes with the app, easiest first. name: as printed over the music, the same in every language. */
export const FREE_SHEETS = Object.freeze([
  { id: 'carulli-241-16', name: 'Poco allegretto', composer: 'carulli', opus: 'Op. 241 No. 16' },
  { id: 'carulli-241-29', name: 'Allegretto grazioso', composer: 'carulli', opus: 'Op. 241 No. 29' },
  { id: 'sor-35-16', name: 'Moderato', composer: 'sor', opus: 'Op. 35 No. 16' },
  { id: 'aguado-11-3', name: 'Contredanse', composer: 'aguado', opus: 'Op. 11 No. 3' },
  { id: 'aguado-3-8', name: 'Minuetto', composer: 'aguado', opus: 'Op. 3 No. 8' },
  { id: 'sor-35-7', name: 'Andante', composer: 'sor', opus: 'Op. 35 No. 7' },
  { id: 'carcassi-60-14', name: 'Allegretto moderato', composer: 'carcassi', opus: 'Op. 60 No. 14' },
  { id: 'carulli-241-41', name: 'À la polonaise', composer: 'carulli', opus: 'Op. 241 No. 41' },
  { id: 'carcassi-60-4', name: 'Allegretto', composer: 'carcassi', opus: 'Op. 60 No. 4' },
  { id: 'carulli-241-54', name: 'Allegretto grazioso', composer: 'carulli', opus: 'Op. 241 No. 54' },
]);
export const CREDITS = `${FOLDER}CREDITS.txt`;

/** Sites with more of it. Their pieces have licences of their own. */
export const SHEET_SITES = Object.freeze([
  { id: 'mutopia', name: 'Mutopia', url: 'https://www.mutopiaproject.org/cgibin/make-table.cgi?Instrument=Guitar' },
  { id: 'classicalGuitar', name: 'Music for Classical Guitar', url: 'https://music4classicalguitar.github.io' },
  { id: 'imslp', name: 'IMSLP', url: 'https://imslp.org/wiki/Category:For_guitar' },
]);

/** The score of one that comes with the app. Rejects when it cannot be fetched. */
export async function openFreeSheet({ id, name, opus }, { signal } = {}) {
  const response = await fetch(`${FOLDER}${id}.mscz`, { signal });
  if (!response.ok) throw new Error(`No sheet ${id}`);
  return { ...await readScore([new File([await response.blob()], `${id}.mscz`)], { signal }), title: `${name}, ${opus}` }; // two of them share a name
}
