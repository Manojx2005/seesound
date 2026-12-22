// The dice of a poster. The same song always throws the same numbers; another version throws new ones. Pure.

/** Any text as a well-mixed whole number: ids that differ in one digit land far apart. */
export function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  value = Math.imul(value ^ (value >>> 16), 2246822507);
  value = Math.imul(value ^ (value >>> 13), 3266489909);
  return (value ^ (value >>> 16)) >>> 0;
}

/** A row of numbers from 0 to 1 that is the same every time (mulberry32). */
export function numbers(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Everything a style may decide by chance. Each decision has its own name, so adding one never moves the others.
 * layout goes round: every new version shows another composition before one comes back.
 */
export function throwDice(id, style, version, layouts) {
  const row = (name) => numbers(hash(`${id}|${style}|${version}|${name}`));
  return Object.freeze({
    layout: (hash(`${id}|${style}|layout`) + version) % layouts,
    row,
    between: (name, from, to) => from + (to - from) * row(name)(),
    pick: (name, list) => list[Math.floor(row(name)() * list.length)],
  });
}
