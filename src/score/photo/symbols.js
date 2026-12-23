// The words of the reading model (homr's TrOMR weights): each branch of its output is a number into one of these lists.
const DURATIONS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 32, 64, 128].flatMap((n) => ['', '.', '..', 'G', 'G.', 'G..'].map((end) => n + end));
const TUPLET_DURATIONS = [7, 11, 13, 18, 20, 21, 22, 24, 26, 28, 30, 34, 36, 40, 48, 56, 96];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const RHYTHMS = Object.freeze([
  'PAD', 'BOS', 'EOS', 'chord', 'barline', 'doublebarline', 'bolddoublebarline', 'repeatStart', 'repeatEnd', 'repeatEndStart', 'voltaStart', 'voltaStop', 'voltaDiscontinue',
  ...range(3, 5).map((n) => `clef_F${n}`), ...range(1, 5).map((n) => `clef_C${n}`), 'clef_G1', 'clef_G2', 'clef_TAB5',
  ...range(-7, 7).map((n) => `keySignature_${n}`), ...[1, 2, 3, 4, 6, 8, 12, 16, 32, 48].map((n) => `timeSignature/${n}`), ...range(2, 10).map((n) => `rest_${n}m`),
  ...DURATIONS.map((d) => `note_${d}`), ...TUPLET_DURATIONS.map((d) => `note_${d}`), ...DURATIONS.map((d) => `rest_${d}`), ...TUPLET_DURATIONS.map((d) => `rest_${d}`),
  ...['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'sffz', 'fp', 'sf', 'fz', 'rf', 'rfz', 'sfp', 'empty'].map((d) => `dynamic_${d}`),
  'clef_G2_8vb', 'clef_G2_8va', 'clef_F4_8vb', 'clef_F4_8va', 'octaveShift_8va', 'octaveShift_8vb', 'octaveShiftStop',
]);
export const PITCHES = Object.freeze(['.', '_', ...range(0, 9).flatMap((octave) => [...'CDEFGAB'].map((letter) => letter + octave)).reverse()]);
export const LIFTS = Object.freeze(['.', '_', '#', '##', 'N', 'b', 'bb']);
export const POSITIONS = Object.freeze(['.', 'upper', 'upper2', 'lower', 'lower2']);
const CURVES = ['slurStart_slurStop', 'slurStart', 'slurStop'];
export const SLURS = Object.freeze(['.', '_', ...CURVES, ...['beamStart', 'beamContinue', 'beamStop'].flatMap((beam) => [beam, ...CURVES.map((curve) => `${beam}_${curve}`)])]);
export const END = RHYTHMS.indexOf('EOS');
