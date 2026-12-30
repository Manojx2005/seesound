// The twelve note colours in use: SeeSound's own, or the ones the listener chose. Remembered on this device.
// Workers have no storage and always see SeeSound's own, so a chord's colour is looked up where it is shown.
//
// SEESOUND is our own set. The hue climbs the wheel one step per semitone (C raspberry … B pink), so the notes of a
// chord, and the chords that usually share a song (C, F, G, Am), land far apart. Lightness also jumps between
// neighbours, so the notes stay apart for colour-blind eyes and every shade is readable on the dark panels.
// tests/harmony.test.js holds these distances.
export const SEESOUND = Object.freeze([
  '#ff116b', // C   raspberry
  '#e05113', // C♯  ember
  '#ffc084', // D   apricot
  '#c39f00', // E♭  old gold
  '#fbf502', // E   lemon
  '#00f086', // F   spring green
  '#00a28d', // F♯  deep teal
  '#51e5ff', // G   ice blue
  '#2087ff', // A♭  azure
  '#9da5ff', // A   lavender
  '#ae6bc2', // B♭  plum
  '#ff75c3', // B   pink
]);

const NOTES = SEESOUND.length;
const STORAGE_KEY = 'seesound.colours';
const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const listeners = new Set();

function readStored() {
  try {
    const saved = JSON.parse(globalThis.window?.localStorage?.getItem(STORAGE_KEY) ?? 'null');
    const isWhole = Array.isArray(saved) && (saved.length === NOTES || saved.length === NOTES * 2);
    return isWhole && saved.every((color, i) => isColor(color) || (i >= NOTES && color === null)) ? Object.freeze(saved) : SEESOUND;
  } catch {
    return SEESOUND; // storage may be blocked, or hold something else
  }
}

let current = readStored();

function keep(palette) {
  try { globalThis.window?.localStorage?.setItem(STORAGE_KEY, JSON.stringify(palette)); } catch { /* storage may be blocked */ }
  show(palette);
}

function show(palette) {
  current = palette;
  for (const listener of listeners) listener();
}

globalThis.window?.addEventListener?.('storage', ({ key }) => { if (key === STORAGE_KEY || key === null) show(readStored()); }); // changed in another tab

/** The twelve notes; after them, once one was chosen, the twelve minor chords (null: a darker shade of the note). */
export const getPalette = () => current;

/** The colour of a pitch class (0 = C). */
export const noteColor = (pc) => current[pc];

/** Gives a chord the listener's own colour, '#rrggbb'. A major chord shares its colour with its note. Anything else is ignored. */
export function setChordColor(root, quality, color) {
  const at = quality === 'minor' ? NOTES + root : root;
  if (!(root in SEESOUND) || !isColor(color) || color === current[at]) return;
  const length = Math.max(current.length, at < NOTES ? NOTES : NOTES * 2);
  const next = Object.freeze(Array.from({ length }, (_, i) => (i === at ? color : current[i] ?? null)));
  keep(next);
}

/** All twelve notes at once. The minor chords become shades of them again. */
export function setPalette(colors) {
  if (colors.length === NOTES && colors.every(isColor)) keep(Object.freeze([...colors]));
}

export const setNoteColor = (pc, color) => setChordColor(pc, 'major', color);

/** Back to SeeSound's own colours. */
export function resetPalette() {
  try { globalThis.window?.localStorage?.removeItem(STORAGE_KEY); } catch { /* storage may be blocked */ }
  show(SEESOUND);
}

export function subscribePalette(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
