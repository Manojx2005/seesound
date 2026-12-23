// How long the notes and rests of a page last: from their heads, flags, beams, dots and tuplet numbers.
const FLAGS = 0xe240; // SMuFL: eighth up, eighth down, sixteenth up, …
const RESTS = Object.freeze({ 0xe4e3: 'bar', 0xe4e4: 2, 0xe4e5: 1, 0xe4e6: 0.5, 0xe4e7: 0.25, 0xe4e8: 0.125 }); // a whole rest also stands for any whole bar
const DOT = 0xe1e7;
const isMusicCode = (code) => code >= 0xe000 && code <= 0xf8ff;

/** Where an upright line at x meets a filled polygon: [top, bottom], or null. */
function cutAt(polygon, x) {
  let [top, bottom] = [Infinity, -Infinity];
  for (let i = 0; i < polygon.length; i += 2) {
    const j = (i + 2) % polygon.length;
    const [x1, y1, x2, y2] = [polygon[i], polygon[i + 1], polygon[j], polygon[j + 1]];
    if (Math.min(x1, x2) > x || Math.max(x1, x2) < x || x1 === x2) continue;
    const y = y1 + (x - x1) * (y2 - y1) / (x2 - x1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return top <= bottom ? [top, bottom] : null;
}

/** How many separate bands of ink an upright line at x crosses: the hooks of a flag. */
function bandsAt(polygons, x) {
  const ys = polygons.flatMap((polygon) => {
    const found = [];
    for (let i = 0; i < polygon.length; i += 2) {
      const j = (i + 2) % polygon.length;
      if ((polygon[i] <= x) !== (polygon[j] <= x)) found.push(polygon[i + 1] + (x - polygon[i]) * (polygon[j + 1] - polygon[i + 1]) / (polygon[j] - polygon[i]));
    }
    return found;
  });
  return ys.length >> 1;
}

/** The beams of a page: [{ left, right, at(x) }]. */
function beamsOf({ shapes, lines }, space) {
  const slanted = shapes.filter(({ isCurved, code, bounds }) => !isCurved && !code && bounds.width > 0.6 * space).flatMap(({ polygons }) => polygons).flatMap((polygon) => {
    const xs = polygon.filter((_, i) => i % 2 === 0);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const cut = cutAt(polygon, (left + right) / 2);
    const isBeam = cut && right - left > 0.6 * space && cut[1] - cut[0] > 0.25 * space && cut[1] - cut[0] < 0.85 * space;
    const at = (x) => { const [top, bottom] = cutAt(polygon, Math.max(left + 0.02 * space, Math.min(right - 0.02 * space, x))) ?? cut; return (top + bottom) / 2; };
    return isBeam ? [{ left, right, at }] : [];
  });
  const level = lines.filter(({ x1, x2, y1, y2, weight }) => y1 === y2 && weight > 0.3 * space && weight < 0.85 * space && x2 - x1 > 0.6 * space).map(({ x1, x2, y1 }) => ({ left: x1, right: x2, at: () => y1 }));
  return [...slanted, ...level];
}

/** The beams a stem ends at, nearest to its tip first. */
function beamsAt(stem, beams, space, heads) {
  const { x1: x, y1, y2 } = stem;
  const found = beams.filter((beam) => x > beam.left - 0.2 * space && x < beam.right + 0.2 * space).map((beam) => ({ beam, y: beam.at(x) }))
    .filter(({ y }) => y > y1 - 0.6 * space && y < y2 + 0.6 * space && heads.every((head) => Math.abs(head.y - y) > 1.2 * space));
  const levels = found.toSorted((a, b) => a.y - b.y).filter(({ y }, i, all) => i === 0 || y - all[i - 1].y > 0.4 * space);
  return { count: levels.length, beams: found.map(({ beam }) => beam) };
}

function flagsAt(stem, shapes, space, isUp) {
  const tip = isUp ? stem.y1 : stem.y2;
  for (const { bounds, polygons, code } of shapes) {
    if (Math.abs(bounds.left - stem.x1) > 0.25 * space || !(bounds.width > 0.6 * space && bounds.width < 1.7 * space && bounds.height > 1.6 * space)) continue;
    if (Math.abs((isUp ? bounds.top : bounds.bottom) - tip) > 1.3 * space) continue;
    if (code >= FLAGS && code < FLAGS + 16) return ((code - FLAGS) >> 1) + 1;
    if (!isMusicCode(code)) return Math.max(1, Math.min(4, bandsAt(polygons, bounds.left + 0.3 * bounds.width)));
  }
  return 0;
}

/** The kind of a rest from its size alone, for fonts that do not say what their characters are. */
function restLike({ width, height, top, bottom }, staff) {
  const { space } = staff;
  const [w, h] = [width / space, height / space];
  const middle = staff.top + 2 * space;
  if (Math.abs((top + bottom) / 2 - middle) > 1.6 * space) return null;
  if (w > 0.9 && w < 1.8 && h > 0.35 && h < 0.75) return Math.abs(top - (staff.top + space)) < 0.25 * space ? 'bar' : Math.abs(bottom - middle) < 0.25 * space ? 2 : null;
  if (w > 0.75 && w < 1.35 && h > 1.4 && h < 2.1) return 0.5;
  if (w > 0.75 && w < 1.3 && h > 2.4 && h < 3.4) return 1;
  if (w >= 1.3 && w < 1.7 && h > 2.4 && h < 3.2) return 0.25;
  return null;
}

/**
 * Sets each head's beats, and returns the rests of a part: [{ x, y, staffIndex, way (the voice it was moved out of the other's way for), beats: a number or 'bar' }]. staves: of the part;
 * isKnown(shape): whether a shape was read as another symbol; meters: from readMeters.
 */
export function readLengths(drawing, staves, columns, isKnown, meters) {
  const { space } = staves[0];
  const [top, bottom] = [staves[0].top - 12 * space, staves.at(-1).bottom + 12 * space];
  const near = drawing.shapes.filter(({ bounds }) => bounds.bottom > top && bounds.top < bottom);
  const beams = beamsOf({ shapes: near, lines: drawing.lines.filter(({ y1 }) => y1 > top && y1 < bottom) }, space);
  const signs = near.filter(({ code }) => code);
  const dots = near.filter(({ bounds, code }) => code === DOT || (!isMusicCode(code) && Math.max(bounds.width, bounds.height) < 0.6 * space && Math.min(bounds.width, bounds.height) > 0.25 * space));
  const isInSpace = (y) => staves.some((staff) => { const at = (y - staff.top) / space; return Math.abs(at - Math.floor(at) - 0.5) < 0.22; }); // where dots of notes are put
  const dotted = ({ right, y }) => {
    const found = dots.filter(({ bounds }) => bounds.left > right + 0.05 * space && bounds.left < right + 1.7 * space).filter(({ bounds }) => {
      const middle = (bounds.top + bounds.bottom) / 2;
      return Math.abs(middle - y) < 0.7 * space && isInSpace(middle);
    }).map(({ bounds }) => bounds.left);
    return new Set(found.map((x) => Math.round(2 * x / space))).size;
  };
  const longer = (beats, count) => (count === 1 ? beats * 1.5 : count > 1 ? beats * 1.75 : beats);
  const heads = columns.flatMap(({ notes }) => notes);
  const groups = new Map(); // by a beam: its stems
  heads.forEach((head) => { head.lengths = head.stems?.length ? [] : [{ way: null, beats: head.beats }]; });
  for (const stem of new Set(heads.flatMap((head) => head.stems ?? []))) {
    const own = heads.filter((head) => head.stems?.includes(stem));
    const isUp = stem.y1 < Math.min(...own.map(({ y }) => y)) - 1.2 * space;
    const way = isUp ? 'up' : 'down';
    const joined = beamsAt(stem, beams, space, own);
    const count = joined.count || flagsAt(stem, signs, space, isUp);
    const isShared = count > 0 && own.some(({ stems }) => stems.length > 1); // a hollow head that begins a run in the other voice as well
    if (!isShared && own.some(({ beats }) => beats !== 1)) { own.forEach((head) => head.lengths.push({ way, beats: head.beats, stem })); continue; } // hollow
    own.forEach((head) => head.lengths.push({ way, beats: 1 / 2 ** count, stem }));
    joined.beams.forEach((beam) => groups.set(beam, [...(groups.get(beam) ?? []), { stem, own, y: beam.at(stem.x1) }]));
  }
  for (const column of columns) {
    // Dots of notes a step apart stand in the same spaces, so a stem's notes are asked together.
    const right = Math.max(...column.notes.map((note) => note.right));
    for (const note of column.notes) {
      const dots = dotted({ right: note.right, y: note.y }) || (right > note.right ? dotted({ right, y: note.y }) : 0);
      const longest = note.lengths.reduce((a, b) => (b.beats > a.beats ? b : a)); // of two voices on one head, the dot is the longer one's
      longest.beats = longer(longest.beats, dots);
    }
  }
  markTuplets(drawing.texts.filter(({ y }) => y > top && y < bottom), groups, space);
  heads.forEach((head) => { head.beats = Math.max(...head.lengths.map(({ beats }) => beats)); });
  const rests = signs.filter((shape) => !isKnown(shape)).flatMap(({ bounds, code }) => {
    const y = (bounds.top + bounds.bottom) / 2;
    const staffIndex = staves.findIndex((staff) => y > staff.top - 2 * space && y < staff.bottom + 2 * space);
    if (staffIndex < 0 || bounds.left < staves[0].left + 2 * space || meters.some(({ x }) => Math.abs(bounds.left - x) < 0.5 * space)) return [];
    if (columns.some(({ notes }) => notes.some((note) => note.left < bounds.right && note.right > bounds.left && note.top < bounds.bottom && note.bottom > bounds.top))) return [];
    const isFlag = heads.some(({ stems = [] }) => stems.some(({ x1, y1, y2 }) => Math.abs(bounds.left - x1) < 0.25 * space && bounds.top < y2 && bounds.bottom > y1));
    const beats = RESTS[code] ?? (isMusicCode(code) || isFlag ? null : restLike(bounds, staves[staffIndex]));
    if (!beats) return [];
    const away = (y - staves[staffIndex].top) / space - 2;
    return [{ x: bounds.left, y, staffIndex, way: away < -0.8 ? 'up' : away > 0.8 ? 'down' : null, beats: beats === 'bar' ? beats : longer(beats, dotted({ right: bounds.right, y: y - 0.5 * space }) || dotted({ right: bounds.right, y })) }];
  });
  return rests.sort((a, b) => a.x - b.x);
}

const digitOf = (code) => (code >= 0xe080 && code <= 0xe089 ? code - 0xe080 : code >= 0x30 && code <= 0x39 ? code - 0x30 : null);

/** The time signatures on a staff: [{ x, beats: how many quarter notes a bar has }]. */
export function readMeters(shapes, staff) {
  const { space, top } = staff;
  const digits = [];
  const found = [];
  for (const { bounds, code } of shapes) {
    const middle = (bounds.top + bounds.bottom) / 2;
    if (bounds.left < staff.left || bounds.right > staff.right + space || middle < top - 0.5 * space || middle > top + 4.5 * space) continue;
    if (code === 0xe08a || code === 0xe08b) found.push({ x: bounds.left, beats: 4 }); // C, and C with a line through it
    const [wide, high] = [bounds.width / space, bounds.height / space];
    if ((code === 0x63 || code === 0x43) && wide > 1.3 && wide < 2.2 && high > 1.7 && high < 3.3 && Math.abs(middle - (top + 2 * space)) < 0.3 * space) found.push({ x: bounds.left, beats: 4 }); // the same in older fonts
    const digit = digitOf(code);
    if (digit === null || bounds.height < 1.6 * space || bounds.height > 2.4 * space) continue;
    const row = Math.abs(middle - (top + space)) < 0.4 * space ? 0 : Math.abs(middle - (top + 3 * space)) < 0.4 * space ? 1 : null;
    if (row !== null) digits.push({ digit, row, left: bounds.left, right: bounds.right });
  }
  digits.sort((a, b) => a.left - b.left);
  while (digits.length) {
    const group = [digits.shift()];
    while (digits.length && digits[0].left < Math.max(...group.map(({ right }) => right)) + 0.4 * space) group.push(digits.shift());
    const [upper, lower] = [0, 1].map((row) => Number(group.filter((item) => item.row === row).map(({ digit }) => digit).join('')));
    if (upper && [1, 2, 4, 8, 16].includes(lower)) found.push({ x: group[0].left, beats: 4 * upper / lower });
  }
  return found.sort((a, b) => a.x - b.x);
}

/** Three in the time of two, and the like: a number in the middle of its beam. A finger's number stands at a note. */
function markTuplets(texts, groups, space) {
  const numbers = texts.flatMap(({ text, x, right, y, size }) => {
    const [, digit] = /^\s*([3567]|[\ue883\ue885-\ue887])\s*$/.exec(text) ?? [];
    return digit ? [{ count: digit >= '\ue880' ? digit.codePointAt(0) - 0xe880 : Number(digit), x: (x + right) / 2, y: y - 0.35 * size }] : [];
  });
  for (const { count, x, y } of numbers) {
    const [beam] = [...groups].filter(([{ left, right }]) => Math.abs((left + right) / 2 - x) < 0.8 * space)
      .filter(([{ at }]) => Math.abs(at(x) - y) < 3 * space).toSorted((a, b) => b[1].length - a[1].length);
    if (!beam) continue;
    const members = [...new Map(beam[1].map((item) => [item.stem, item])).values()];
    const isMiddle = count % 2 === 1 && members.length === count ? Math.abs(members.toSorted((a, b) => a.stem.x1 - b.stem.x1)[count >> 1].stem.x1 - x) < 1.6 * space : true;
    if (members.length > count || !isMiddle || members.some(({ stem, own }) => own.some(({ lengths }) => lengths.some((length) => length.stem === stem && length.isTuplet)))) continue;
    const fits = 2 ** Math.floor(Math.log2(count));
    members.forEach(({ stem, own }) => own.forEach(({ lengths }) => lengths.filter((length) => length.stem === stem).forEach((length) => { length.beats *= fits / count; length.isTuplet = true; })));
  }
}
