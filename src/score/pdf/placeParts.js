// Which instrument each line of a system is. A system leaves out the parts that rest, and gives the others short names.
const SAME_CLEF = 0.3; // against a name that fits wholly: 1
const NO_NAME = 0.05;
const SHORT = 0.8; // "Vln." for "Violin I"

const wordsOf = (label) => (label ?? '').toLowerCase().match(/\p{L}+|\d+/gu) ?? [];
const isNumber = (word) => /^(\d+|i{1,3}|iv)$/.test(word);

/** "vln" is short for "violin": the same first letter, and its other letters in the same order. */
function isShortFor(short, long) {
  if (isNumber(short) || isNumber(long) || short[0] !== long[0]) return false;
  let at = 0;
  for (const letter of long) if (letter === short[at]) at += 1;
  return at === short.length;
}

const likeWord = (a, b) => (a === b ? 1 : isShortFor(a, b) || isShortFor(b, a) ? SHORT : 0);
const covers = (some, others) => some.reduce((sum, word) => sum + Math.max(0, ...others.map((other) => likeWord(word, other))), 0) / some.length;

/** How well two names of an instrument agree, 0 to 1. */
export function likeName(a, b) {
  const [first, second] = [wordsOf(a), wordsOf(b)];
  return first.length && second.length ? (covers(first, second) + covers(second, first)) / 2 : 0;
}

/** Puts the lines of a system in the places of the parts they fit best, in the same order. */
function place(lines, full) {
  const fit = (line, part) => {
    if (line.clefs.length !== part.clefs.length) return -Infinity;
    return NO_NAME + Math.max(...part.names.map((name) => likeName(line.label, name))) + (line.clefs[0]?.base === part.clefs[0]?.base ? SAME_CLEF : 0);
  };
  const best = Array.from({ length: lines.length + 1 }, () => new Array(full.length + 1).fill(-Infinity)); // of the lines from i on, among the parts from j on
  best[lines.length].fill(0);
  for (let i = lines.length - 1; i >= 0; i -= 1) for (let j = full.length - 1; j >= 0; j -= 1) best[i][j] = Math.max(best[i][j + 1], fit(lines[i], full[j]) + best[i + 1][j + 1]);
  if (best[0][0] === -Infinity) return null;
  const places = full.map(() => null);
  for (let i = 0, j = 0; i < lines.length; j += 1) {
    if (best[i][j] > best[i][j + 1]) { places[j] = lines[i]; i += 1; }
  }
  return places;
}

/** systems: the parts of every system. Returns them with every part in its own place, and null where it is left out. */
export function placeByName(systems) {
  const most = Math.max(0, ...systems.map((parts) => parts.length));
  const whole = systems.filter((parts) => parts.length === most);
  const full = Array.from({ length: most }, (_, index) => ({ clefs: whole[0][index].clefs, names: whole.map((parts) => parts[index].label ?? '') }));
  return systems.map((parts) => (parts.length === most ? parts : place(parts, full) ?? full.map((_, index) => parts[index] ?? null)));
}
