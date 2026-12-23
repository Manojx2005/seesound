// How to play a chord or a note: fingerings on strings and the piano keys. Pure data, no React.
// A chord is { root: 0–11 (C = 0), quality: 'major' | 'minor', kind?: 'dim' }, as everywhere in src/harmony.
import { isBowed, STRINGED } from './instruments.js';

export const GUITAR_TUNING = STRINGED.guitar.tuning; // E2 A2 D3 G3 B3 E4, low string first
export const MUTED = -1;
const FRET_SPAN = 4; // frets a diagram shows

const mod12 = (n) => ((n % 12) + 12) % 12;

/** Pitch classes of the chord: root, third, fifth. */
export function chordPitchClasses({ root, quality, kind }) {
  if (kind === 'dim') return [root, mod12(root + 3), mod12(root + 6)];
  return [root, mod12(root + (quality === 'minor' ? 3 : 4)), mod12(root + 7)];
}

const shapeId = (chord) => `${chord.root}:${chord.kind === 'dim' ? 'dim' : chord.quality}`;

// The open chords a beginner learns first (frets low string → high string; -1 = don't play).
const OPEN = Object.freeze({
  '0:major': [-1, 3, 2, 0, 1, 0], // C
  '2:major': [-1, -1, 0, 2, 3, 2], // D
  '4:major': [0, 2, 2, 1, 0, 0], // E
  '7:major': [3, 2, 0, 0, 0, 3], // G
  '9:major': [-1, 0, 2, 2, 2, 0], // A
  '2:minor': [-1, -1, 0, 2, 3, 1], // Dm
  '4:minor': [0, 2, 2, 0, 0, 0], // Em
  '9:minor': [-1, 0, 2, 2, 1, 0], // Am
});

// The ukulele chords beginners learn first (frets G C E A).
const UKULELE = Object.freeze({
  '0:major': [0, 0, 0, 3], // C
  '2:major': [2, 2, 2, 0], // D
  '5:major': [2, 0, 1, 0], // F
  '7:major': [0, 2, 3, 2], // G
  '9:major': [2, 1, 0, 0], // A
  '10:major': [3, 2, 1, 1], // B♭
  '0:minor': [0, 3, 3, 3], // Cm
  '2:minor': [2, 2, 1, 0], // Dm
  '4:minor': [0, 4, 3, 2], // Em
  '7:minor': [0, 2, 3, 1], // Gm
  '9:minor': [2, 0, 0, 0], // Am
  '11:minor': [4, 2, 2, 2], // Bm
});

// Movable shapes, as frets relative to the root's fret on the string the root sits on.
const MOVABLE = Object.freeze({
  major: { E: [0, 2, 2, 1, 0, 0], A: [MUTED, 0, 2, 2, 2, 0] },
  minor: { E: [0, 2, 2, 0, 0, 0], A: [MUTED, 0, 2, 2, 1, 0] },
  dim: { A: [MUTED, 0, 1, 2, 1, MUTED] },
});

function movable(chord) {
  const family = MOVABLE[chord.kind === 'dim' ? 'dim' : chord.quality];
  const options = Object.entries(family).map(([string, relative]) => {
    const rootFret = mod12(chord.root - (string === 'E' ? GUITAR_TUNING[0] : GUITAR_TUNING[1]));
    const fret = rootFret === 0 && chord.kind === 'dim' ? 12 : rootFret; // an open diminished shape isn't playable
    return relative.map((step) => (step === MUTED ? MUTED : step + fret));
  });
  // The shape lowest on the neck is the easiest to reach.
  return options.reduce((best, frets) => (Math.max(...frets) < Math.max(...best) ? frets : best));
}

const isPressed = (fret) => fret > 0;

/** What a drawing needs of a fingering: the fret it starts at, and a barre if the index finger presses several strings at once. */
function drawnShape(frets) {
  const fretted = frets.filter(isPressed);
  const lowest = fretted.length ? Math.min(...fretted) : 1;
  const highest = fretted.length ? Math.max(...fretted) : 1;
  const onLowest = frets.filter((f) => f === lowest).length;
  const barre = lowest > 0 && onLowest >= 3 && !frets.includes(0)
    ? { fret: lowest, from: frets.indexOf(lowest), to: frets.lastIndexOf(lowest) }
    : null;
  return { frets, baseFret: highest <= FRET_SPAN ? 1 : lowest, span: Math.max(FRET_SPAN, highest <= FRET_SPAN ? 0 : highest - lowest + 1), barre };
}

/**
 * The guitar fingering: frets (low E → high e, -1 = muted), the fret the diagram starts at, and a barre if the
 * index finger presses several strings at once. Null for no chord.
 */
export const guitarShape = (chord) => (chord ? drawnShape(OPEN[shapeId(chord)] ?? movable(chord)) : null);

/** Whether a chord is held with open strings, as beginners learn first, and not with a barre. */
export const isOpenChord = (chord) => shapeId(chord) in OPEN;

const EASY_FRETS = 7;
const EASY_STRINGS = [[3, 4, 5], [2, 3, 4, 5]]; // the thin ones, side by side
const EASY_STRETCH = 3;

/**
 * The same chord on three or four thin strings, with as few fingers as it can be: all three of its notes stay in it, so it is
 * no other chord. In the form of guitarShape.
 */
export const easyShape = (chord) => (chord ? searchShape(chord, GUITAR_TUNING, EASY_STRINGS) : null);

/** The chord with as few fingers as it can be, on one of these sets of strings, with all of its notes. */
function searchShape(chord, tuning, sets) {
  const wanted = chordPitchClasses(chord);
  let best = null;
  const tryStrings = (strings, frets) => {
    if (frets.length < strings.length) {
      const open = tuning[strings[frets.length]];
      for (let fret = 0; fret <= EASY_FRETS; fret += 1) if (wanted.includes(mod12(open + fret))) tryStrings(strings, [...frets, fret]);
      return;
    }
    if (new Set(frets.map((fret, i) => mod12(tuning[strings[i]] + fret))).size < wanted.length) return;
    const fretted = frets.filter(isPressed);
    const stretch = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
    if (stretch > EASY_STRETCH) return;
    const isOver = frets.some((fret, i) => fret === 0 && frets.slice(0, i).some(isPressed) && frets.slice(i).some(isPressed)); // a finger beside an open string mutes it easily
    const cost = 2 * fretted.length + 1.5 * stretch + Math.max(0, ...fretted) / 2 + (strings.length - 3) + (isOver ? 2 : 0);
    if (!best || cost < best.cost) best = { cost, frets: tuning.map((_, string) => frets[strings.indexOf(string)] ?? MUTED) };
  };
  sets.forEach((strings) => tryStrings(strings, []));
  return drawnShape(best.frets);
}

/** How a chord is held on a guitar or ukulele, in the form of guitarShape. isEasy: on a guitar, with fewer strings and fingers. */
export function chordShape(chord, instrument = 'guitar', isEasy = false) {
  if (!chord) return null;
  if (instrument !== 'ukulele') return isEasy ? easyShape(chord) : guitarShape(chord);
  const known = UKULELE[shapeId(chord)];
  return known ? drawnShape(known) : searchShape(chord, STRINGED.ukulele.tuning, [[0, 1, 2, 3]]);
}

/** Notes held on strings, without the rest of a chord. places: from placesOf(). In the form of guitarShape, without strings marked as muted. */
export function placesShape(places, instrument = 'guitar') {
  const { span } = STRINGED[instrument];
  const fretted = places.map(({ fret }) => fret).filter(isPressed);
  const [lowest, highest] = fretted.length ? [Math.min(...fretted), Math.max(...fretted)] : [1, 1];
  return { frets: [], baseFret: highest <= span ? 1 : lowest, span: Math.max(span, highest <= span ? 0 : highest - lowest + 1), barre: null };
}

/** MIDI notes that a fingering sounds, string by string. */
export function soundingNotes(frets, instrument = 'guitar') {
  return frets.flatMap((fret, string) => (fret === MUTED ? [] : [STRINGED[instrument].tuning[string] + fret]));
}

const STRETCH = 0.2; // for every fret between the lowest and highest finger

/** A bow reaches strings that lie side by side. */
const isReached = (places) => { const strings = places.map(({ string }) => string); return Math.max(...strings) - Math.min(...strings) < strings.length; };

/**
 * Where notes are played, each on a string of its own, on the lowest frets: [{ midi, string (0 = the first drawn), fret }]. Without
 * frets, fret counts semitones above the open string. Null when the instrument cannot play them.
 */
export function placeNotes(midis, instrument = 'guitar') {
  const { tuning, last } = STRINGED[instrument];
  let best = null;
  const place = (index, places, cost) => {
    if (index === midis.length) {
      if (isBowed(instrument) && !isReached(places)) return;
      const fretted = places.map(({ fret }) => fret).filter(isPressed);
      const total = cost + (fretted.length ? STRETCH * (Math.max(...fretted) - Math.min(...fretted)) : 0);
      if (!best || total < best.total) best = { total, places };
      return;
    }
    tuning.forEach((open, string) => {
      const fret = midis[index] - open;
      if (fret < 0 || fret > last || places.some((other) => other.string === string)) return;
      place(index + 1, [...places, { midi: midis[index], string, fret }], cost + fret);
    });
  };
  if (midis.length && midis.length <= tuning.length) place(0, [], 0);
  return best?.places ?? null;
}

/** Where a step's notes are played: as the file says when that is right for how they sound here, or on the lowest frets. Null when the instrument cannot. */
export function placesOf(notes, capo = 0, instrument = 'guitar') {
  const midis = notes.map(({ midi }) => midi - capo);
  const isGiven = instrument === 'guitar' && notes.every(({ place }, i) => place && GUITAR_TUNING[place.string] + place.fret === midis[i])
    && new Set(notes.map(({ place }) => place.string)).size === notes.length;
  return isGiven ? notes.map(({ place }, i) => ({ midi: midis[i], ...place })) : placeNotes(midis, instrument);
}

/** A chord's notes on an instrument that plays them one by one: each on its lowest place, the root first. [{ midi, string, fret }] */
export function chordPlaces(chord, instrument) {
  const { tuning } = STRINGED[instrument];
  const lowest = Math.min(...tuning);
  const pcs = chordPitchClasses(chord);
  const root = lowest + mod12(pcs[0] - lowest);
  return pcs.map((pc) => placeNotes([root + mod12(pc - pcs[0])], instrument)[0]);
}

/** Piano keys in root position from the root at or above C4 (MIDI 60): [root, third, fifth] as MIDI notes. */
export function pianoKeys(chord) {
  if (!chord) return [];
  const [root, ...rest] = chordPitchClasses(chord);
  const base = 60 + root;
  return [base, ...rest.map((pc) => base + mod12(pc - root))];
}
