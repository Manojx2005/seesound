// Chord names as they are printed over the staff: "C", "F#m7", "B♭maj7", "G/B".
const NATURAL = Object.freeze({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });
const NAME = /^([A-G])([#♯b♭\ue260\ue262]?)((?:[Mm]aj|[Mm]in|dim|aug|sus|add|omit|no|alt|M|m|-|−|\+|°|º|o|ø|Δ|[#♯b♭()\d,])*)(?:\/[A-G][#♯b♭\ue260\ue262]?)?$/;
const IS_SIGN = /^[#♯b♭\ue260\ue262]$/; // drawn by itself, it may stand a little higher
const SPACED = /^([A-G][#♯b♭\ue260\ue262]?)\s+(?=(?:[Mm]aj|[Mm]in|dim|aug|sus)\d*)/; // "B Maj7"
const LEAST_NAMES = 2; // one lone letter over a staff is a rehearsal mark

const alterOf = (sign) => (/[#♯\ue262]/.test(sign) ? 1 : /[b♭\ue260]/.test(sign) ? -1 : 0);

/** What a chord's ending says of its triad: "m7" is minor, "maj7" major. */
export function qualityOf(ending = '') {
  if (/^(dim|°|º|o|ø)/.test(ending) || /^(m|[Mm]in|-|−)7?\(?[b♭-]5/.test(ending)) return { quality: 'minor', kind: 'dim' };
  return { quality: /^(m(?!aj)|Min|-|−)/.test(ending) ? 'minor' : 'major' };
}

/** A printed name as { root, quality, kind? }, or null when it is another text. */
export function readChordName(text) {
  const match = NAME.exec(text.replace(/\s+/g, ''));
  return match && { root: (NATURAL[match[1]] + alterOf(match[2]) + 12) % 12, ...qualityOf(match[3]) };
}

/** The names over one line of a PDF, left to right: [{ x, chord }]. A name may be drawn in several pieces. */
export function namesOver({ texts }, staff) {
  const { space, top, left, right } = staff;
  const near = texts.filter((text) => text.y < top + 0.5 * space && text.y > top - 7 * space && text.x > left - space && text.x < right + space && text.size > 1.2 * space)
    .toSorted((a, b) => a.x - b.x);
  const joined = near.reduce((all, piece) => {
    const at = all.findIndex((last) => Math.abs(last.y - piece.y) < (IS_SIGN.test(piece.text) ? 0.9 : 0.6) * Math.max(last.size, piece.size) && piece.x - last.right < 0.25 * piece.size && piece.x - last.right > -0.5 * piece.size);
    return at < 0 ? [...all, { ...piece }] : all.with(at, { ...all[at], right: piece.right, text: all[at].text + piece.text });
  }, []);
  return joined.flatMap(({ x, text }) => {
    const pieces = text.trim().replace(SPACED, '$1').split(/\s+/);
    const chord = pieces.length === 1 ? readChordName(pieces[0]) : null;
    return chord ? [{ x, chord }] : [];
  });
}

/** Printed names are used when there are enough of them to be chords. */
export const areChords = (chords) => (chords?.length ?? 0) >= LEAST_NAMES && new Set(chords.map(({ chord }) => `${chord.root}${chord.quality}`)).size > 1;
