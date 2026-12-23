// When the notes of a page are played. All parts of a system share one clock: what stands in one upright line sounds together, and
// a voice's next note begins where its last note or rest ends.
const TOGETHER = 0.9; // spaces: columns of different parts this near are one moment
const SLACK = 0.01;
const SOME_FAULT = 0.5; // a way through a bar that is only taken when the plainer ones do not fit
const LEAST = 0.125; // beats from one moment to the next, when nothing tells

/** The moments of a system, left to right: [{ x, items: [{ part, voice, beats }], columns: [column by part] }]. */
function momentsOf(parts, space) {
  const all = parts.flatMap(({ columns, rests = [] }, part) => [
    ...columns.map((column) => ({ x: column.x, part, column, items: column.notes.filter(({ isSmall }) => !isSmall) })),
    ...rests.filter(({ beats }) => beats !== 'bar').map((rest) => ({ x: rest.x, part, rest, items: [rest] })),
  ]).filter(({ items }) => items.length).sort((a, b) => a.x - b.x);
  const moments = [];
  for (const one of all) {
    const last = moments.at(-1);
    const isTogether = last && one.x - last.x < TOGETHER * space && !last.members.some((other) => other.part === one.part && Boolean(other.column) && Boolean(one.column));
    if (isTogether) last.members.push(one);
    else moments.push({ x: one.x, members: [one] });
  }
  return moments;
}

/** What of an item each voice plays: [{ way: 'up', 'down' or null (either), beats }]. */
const lengthsOf = (item) => item.lengths ?? [{ way: null, beats: item.beats }]; // a rest, or a note of a photographed page

/** The voices of a bar: Map(id → { part, entries: [{ moment, beats, isShort }] }). bar: how long it should be, or null. */
function voicesOf(moments, bar) {
  const staves = new Map();
  moments.forEach(({ members }, moment) => members.forEach(({ part, items }) => items.forEach((item) => {
    const id = `${part}:${item.staffIndex ?? 0}`;
    if (!staves.has(id)) staves.set(id, { part, all: [] });
    lengthsOf(item).forEach(({ way, beats, isTuplet = false }) => staves.get(id).all.push({ moment, way: way ?? item.way ?? null, beats, isTuplet, isRest: item.diatonic === undefined }));
  })));
  const voices = new Map();
  staves.forEach(({ part, all }, id) => {
    const at = Map.groupBy(all, ({ moment }) => moment);
    const alone = [...at.values()].reduce((sum, items) => sum + Math.min(...items.map(({ beats }) => beats)), 0);
    const hasBoth = ['up', 'down'].every((way) => all.some((item) => item.way === way && !item.isRest));
    const isDouble = [...at.values()].some((items) => new Set(items.map(({ way, beats }) => way ?? beats)).size > 1) || (hasBoth && bar !== null && alone > bar + SLACK);
    const add = (voice, { moment, beats, isTuplet }) => {
      if (!voices.has(voice)) voices.set(voice, { part, entries: [] });
      const { entries } = voices.get(voice);
      const same = entries.find((entry) => entry.moment === moment);
      if (!same) entries.push({ moment, beats, isTuplet });
      else if (beats < same.beats) Object.assign(same, { beats, isTuplet });
    };
    if (!isDouble) { all.forEach((item) => add(id, item)); return; }
    // First what is sure; then whole notes and rests, to the voice that has nothing there.
    all.filter(({ way }) => way).forEach((item) => add(id + item.way, item));
    all.filter(({ way }) => !way).forEach((item) => {
      const isFree = (way) => { const last = voices.get(id + way)?.entries.filter(({ moment }) => moment <= item.moment).at(-1); return !last || last.moment < item.moment; };
      add(id + (isFree('up') ? 'up' : 'down'), item);
    });
  });
  voices.forEach(({ entries }) => entries.sort((a, b) => a.moment - b.moment));
  return voices;
}

const sumOf = (entries) => entries.reduce((sum, { beats }) => sum + beats, 0);

/**
 * Makes a voice fill its bar. Triplets are often marked once and then left to the reader, and a rest at the start may not be
 * written. Sets `start`: when the voice's first note begins.
 */
function fillBar(voice, bar) {
  const { entries } = voice;
  const isFirst = entries[0].moment === 0;
  voice.start = isFirst ? 0 : null;
  if (bar === null) return;
  const over = sumOf(entries) - bar;
  if (over > SLACK) {
    // Runs of equal short notes: as many of them in threes as the bar needs.
    const runs = [];
    entries.forEach((entry) => {
      const run = runs.at(-1);
      if (entry.isTuplet || entry.beats >= 1) runs.push(null);
      else if (run && run[0].beats === entry.beats) run.push(entry);
      else runs.push([entry]);
    });
    let left = over;
    for (const run of runs.filter((run) => run?.length > 1).toSorted((a, b) => b.length - a.length)) {
      const three = 3 * run[0].beats;
      const gain = three / 3; // three of them in the time of two
      const count = Math.min(Math.ceil(run.length / 3), Math.ceil((left - SLACK) / gain));
      if (count <= 0) break;
      run.slice(0, count * 3).forEach((entry) => { entry.beats *= 2 / 3; entry.isTuplet = true; });
      left -= gain * count;
    }
  }
  if (!isFirst && sumOf(entries) < bar + SLACK) voice.start = bar - sumOf(entries);
}

const mostOften = (values) => {
  const counts = new Map();
  values.forEach((value) => { const key = Math.round(value * 48) / 48; counts.set(key, (counts.get(key) ?? 0) + 1); });
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
};

/** Every run of short notes in threes, as when only one of its groups is marked so. */
function allInThrees({ entries }) {
  const marked = entries.find(({ isTuplet }) => isTuplet)?.beats;
  entries.forEach((entry) => { if (!entry.isTuplet && entry.beats < 1 && (!marked || Math.abs(entry.beats * 2 / 3 - marked) < SLACK)) Object.assign(entry, { beats: entry.beats * 2 / 3, isTuplet: true }); });
}

/**
 * Goes through a bar by one rule: 'voice' (a note begins where its voice's last one ended), 'nearest' (where any voice's last note ends), 'every'
 * (where any note ends, for what looks like one voice and is two) or
 * 'opening' (the same, and the bar opens with a short rest that is not written, over a long note). Returns { beats: [the beat of each moment], length, faults: notes that begin before their voice's last one ended }. */
function walk(moments, bar, rule, inThrees = false) {
  const isNearest = rule !== 'voice';
  const voices = [...voicesOf(moments, bar).values()];
  voices.forEach((voice) => { if (inThrees) allInThrees(voice); else if (rule !== 'every') fillBar(voice, bar); voice.next = 0; voice.end = 0; });
  const ends = []; // of every note so far: a voice may be two, a long bass under an inner line
  let now = 0;
  let faults = 0;
  const beats = moments.map((_, index) => {
    const here = voices.filter(({ entries, next }) => entries[next]?.moment === index);
    if (index > 0) {
      const known = here.map(({ next, end, start }) => (next > 0 ? end : start)).filter((time) => time !== null && time > now + SLACK);
      const later = (rule === 'every' ? ends : voices.map(({ end }) => end)).filter((end) => end > now + SLACK);
      const nearest = later.length ? Math.min(...later) : now + LEAST;
      now = rule === 'opening' && index === 1 ? 0 : isNearest ? nearest : mostOften(known) ?? nearest;
    }
    here.forEach((voice) => {
      if (voice.next > 0 && Math.abs(voice.end - now) > SLACK) faults += 1;
      if (rule !== 'opening' || index > 0) ends.push(now + voice.entries[voice.next].beats);
      if (rule !== 'opening' || index > 0) voice.end = Math.max(now + voice.entries[voice.next].beats, isNearest ? voice.end : 0);
      voice.next += 1;
    });
    return now;
  });
  const byPart = new Map();
  voices.forEach(({ part, end }) => byPart.set(part, Math.max(byPart.get(part) ?? 0, end)));
  const length = mostOften([...byPart.values()]) ?? 0;
  if (rule === 'every') return { beats, length, faults: SOME_FAULT };
  if (rule !== 'opening') return { beats, length, faults };
  const rest = bar - length;
  const isShort = rest > 0.1 && voices.every(({ entries }) => entries[0].moment > 0 || rest < entries[0].beats - SLACK);
  return isShort ? { beats: beats.map((beat, i) => (i ? beat + rest : 0)), length: bar, faults: faults + 1 } : null;
}

const GRID = 0.25; // beats

/** A bar of tablature, which shows no lengths: its notes by where they stand. end: the place of the bar line. */
function spread(moments, bar, end) {
  const from = moments[0].x;
  let last = -GRID;
  return moments.map(({ x }) => { last = Math.max(last + GRID / 2, Math.min(bar - GRID, Math.round((x - from) / Math.max(1, end - from) * bar / GRID) * GRID)); return last; });
}

/**
 * Sets the `beat` of every moment and column in a bar, from its start, and returns how long the bar is. bar: how long it should be,
 * or null; end: where its last line stands. A stem's direction does not always tell the voices apart, so a bar is read in several ways, and the one that fills it is kept.
 */
function timeBar(moments, bar, end) {
  if (moments.some(({ members }) => members.some(({ items }) => items.some(({ isUnsure }) => isUnsure))) && Number.isFinite(end)) {
    const length = bar ?? 4;
    spread(moments, length, end).forEach((beat, i) => { moments[i].beat = beat; moments[i].members.forEach(({ column }) => { if (column) column.beat = beat; }); });
    return length;
  }
  const ways = [walk(moments, bar, 'voice'), walk(moments, bar, 'nearest'), walk(moments, bar, 'every')];
  if (bar !== null && moments.length > 2) {
    const isOff = ways.every(({ length }) => Math.abs(length - bar) > SLACK);
    if (isOff) ways.push(walk(moments, bar, 'voice', true), walk(moments, bar, 'nearest', true), walk(moments, bar, 'opening'), walk(moments, bar, 'opening', true));
  }
  const off = ({ length }) => (bar === null ? 0 : Math.abs(length - bar));
  const best = ways.filter(Boolean).reduce((a, b) => (off(b) + SLACK < off(a) || (Math.abs(off(b) - off(a)) <= SLACK && b.faults < a.faults) ? b : a));
  // When something was misread, the bar still keeps its length, so the beat goes on.
  const isLong = bar !== null && best.length > bar + SLACK;
  const scale = isLong ? bar / best.length : 1;
  moments.forEach((moment, i) => {
    moment.beat = best.beats[i] * scale;
    moment.members.forEach(({ column }) => { if (column) column.beat = moment.beat; });
  });
  return isLong ? bar : best.length;
}

/**
 * parts: the parts of one system. meter: how long a bar was at the end of the system before, or null. Returns its bars, left to right: [{ x (of the line that ends it, or Infinity), length, hasRest,
 * moments: [{ x, beat }], meter }], and sets each column's `beat` from the start of its bar and its `bar`.
 */
export function timeSystem(parts, meter = null) {
  const shown = parts.filter(Boolean);
  const space = shown.flatMap(({ columns }) => columns).find(({ notes }) => notes.length)?.notes[0].staff?.space ?? 5;
  const lines = shown.reduce((most, { bars }) => (bars.length > most.length ? bars : most), []);
  const moments = momentsOf(shown, space);
  const wholeRests = shown.flatMap(({ rests = [] }) => rests.filter(({ beats }) => beats === 'bar'));
  const meters = shown.flatMap((part) => part.meters ?? []).sort((a, b) => a.x - b.x);
  let current = meter;
  let from = -Infinity;
  return [...lines, Infinity].map((x, bar) => {
    const isInside = (item) => item.x > from && item.x <= x;
    const own = moments.filter(isInside);
    const change = meters.filter(isInside).find((item) => !own.length || item.x < own[0].x);
    current = change?.beats ?? current;
    const hasRest = wholeRests.some(isInside);
    from = x;
    const length = own.length ? timeBar(own, current, x) : 0;
    own.forEach(({ members }) => members.forEach(({ column }) => { if (column) column.bar = bar; }));
    const late = meters.filter(isInside).findLast((item) => own.length && item.x > own.at(-1).x); // told at the end of a line, for the next
    const read = { x, length, hasRest, meter: current, moments: own.map((moment) => ({ x: moment.x, beat: moment.beat })) };
    current = late?.beats ?? current;
    return read;
  });
}

/** The usual length of a bar, for those in which everybody rests. */
export const usualLength = (bars) => mostOften(bars.map(({ length }) => length).filter((length) => length > 0)) ?? 4;
