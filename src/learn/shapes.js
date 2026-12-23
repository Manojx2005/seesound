// How to play a chord: a guitar fingering and the piano keys. Pure data, no React.
// A chord is { root: 0–11 (C = 0), quality: 'major' | 'minor', kind?: 'dim' }, as everywhere in src/harmony.

export const GUITAR_TUNING = Object.freeze([40, 45, 50, 55, 59, 64]); // E2 A2 D3 G3 B3 E4, low string first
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

/**
 * The guitar fingering: frets (low E → high e, -1 = muted), the fret the diagram starts at, and a barre if the
 * index finger presses several strings at once. Null for no chord.
 */
export function guitarShape(chord) {
  if (!chord) return null;
  const frets = OPEN[shapeId(chord)] ?? movable(chord);
  const fretted = frets.filter((f) => f > 0);
  const lowest = fretted.length ? Math.min(...fretted) : 1;
  const highest = fretted.length ? Math.max(...fretted) : 1;
  const baseFret = highest <= FRET_SPAN ? 1 : lowest;
  const onLowest = frets.filter((f) => f === lowest).length;
  const barre = lowest > 0 && onLowest >= 3 && !frets.includes(0)
    ? { fret: lowest, from: frets.indexOf(lowest), to: frets.lastIndexOf(lowest) }
    : null;
  return { frets, baseFret, span: FRET_SPAN, barre };
}

/** MIDI notes that a guitar fingering sounds, low to high. */
export function soundingNotes(frets) {
  return frets.flatMap((fret, string) => (fret === MUTED ? [] : [GUITAR_TUNING[string] + fret]));
}

const LAST_FRET = 19;
const FAR = 10; // what a place outside the drawing costs, against one inside it
const STRETCH = 0.2; // for every fret between the lowest and highest finger

/** Whether a fret is among those a drawing of this shape shows. */
export const isShown = (fret, { baseFret, span }) => fret === 0 || (fret >= baseFret && fret < baseFret + span);

function placeCost(string, fret, shape) {
  if (!shape) return fret;
  if (shape.frets[string] === fret) return 0;
  return isShown(fret, shape) ? 1 + fret / FAR : FAR + fret;
}

/**
 * Where notes are played on a guitar, each on a string of its own: [{ midi, string (0 = low E), fret }]. The fingers of
 * the chord shape come first, then the frets near it, and without a shape the lowest frets. Null when a guitar cannot play them.
 */
export function placeNotes(midis, shape = null) {
  let best = null;
  const place = (index, places, cost) => {
    if (index === midis.length) {
      const fretted = places.map(({ fret }) => fret).filter((fret) => fret > 0);
      const total = cost + (fretted.length ? STRETCH * (Math.max(...fretted) - Math.min(...fretted)) : 0);
      if (!best || total < best.total) best = { total, places };
      return;
    }
    GUITAR_TUNING.forEach((open, string) => {
      const fret = midis[index] - open;
      if (fret < 0 || fret > LAST_FRET || places.some((other) => other.string === string)) return;
      place(index + 1, [...places, { midi: midis[index], string, fret }], cost + placeCost(string, fret, shape));
    });
  };
  if (midis.length <= GUITAR_TUNING.length) place(0, [], 0);
  return best?.places ?? null;
}

/** Piano keys in root position from the root at or above C4 (MIDI 60): [root, third, fifth] as MIDI notes. */
export function pianoKeys(chord) {
  if (!chord) return [];
  const [root, ...rest] = chordPitchClasses(chord);
  const base = 60 + root;
  return [base, ...rest.map((pc) => base + mod12(pc - root))];
}
