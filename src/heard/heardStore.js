// The songs heard lately, for their posters: chords and a name, never any sound. Kept in this browser only.
const STORE = 'seesound.heard';
export const MAX_HEARD = 12;

const isSong = (song) => typeof song?.id === 'string' && Number.isFinite(song.addedAt) && Array.isArray(song.stripe) && song.stripe.length > 0
  && song.stripe.every(({ root, length } = {}) => Number.isInteger(root) && root >= 0 && root < 12 && length > 0);

export function readHeard() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isSong) : [];
  } catch {
    return []; // no storage, or not ours
  }
}

export function writeHeard(songs) {
  try {
    localStorage.setItem(STORE, JSON.stringify(songs));
  } catch {
    // Private mode or full: the list lasts until the page closes.
  }
}

/** The list with this song in it, newest first. A name the listener typed stays. */
export function putHeard(songs, song) {
  const old = songs.find(({ id }) => id === song.id);
  const next = { ...song, ...(old && { addedAt: old.addedAt }), name: song.name ?? old?.name ?? null };
  return [next, ...songs.filter(({ id }) => id !== song.id)].sort((a, b) => b.addedAt - a.addedAt).slice(0, MAX_HEARD);
}

const formats = new Map(); // by language: making one is slow, and the list is drawn often
function whenHeard(lang) {
  if (!formats.has(lang)) formats.set(lang, new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
  return formats.get(lang);
}

/** What a heard song is called: the typed name, else the name that was found, else when it was heard. */
export function heardTitle({ name, title, addedAt }, lang) {
  return name?.trim() || title || whenHeard(lang).format(addedAt);
}
