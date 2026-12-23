// Finds the staves on a page, their bar lines, and which staves are played together.
const MIN_LENGTH = 0.08; // of the page's width
const SHORTEST = 6; // points: shorter pieces are ledger lines and corners
const GAP = Object.freeze({ least: 2, most: 16 });

const isLevel = ({ y1, y2 }) => y1 === y2;
const isUpright = ({ x1, x2 }) => x1 === x2;

/** Joins pieces of the same horizontal line: some apps draw the staff bar by bar. */
function joinLevel(lines) {
  let joined = [];
  const pieces = lines.filter(({ x1, x2 }) => x2 - x1 > SHORTEST);
  for (const line of pieces.toSorted((a, b) => (b.x2 - b.x1) - (a.x2 - a.x1) || a.x1 - b.x1)) { // the longest piece has the right height
    const touching = joined.filter((other) => Math.abs(other.y - line.y1) < 0.35 && line.x1 <= other.right + 1.5 && line.x2 >= other.left - 1.5);
    const all = [...touching, { y: line.y1, left: line.x1, right: line.x2 }]; // a piece may close the gap between two others
    joined = [...joined.filter((other) => !touching.includes(other)), { y: all[0].y, left: Math.min(...all.map(({ left }) => left)), right: Math.max(...all.map(({ right }) => right)) }];
  }
  return joined.sort((a, b) => a.y - b.y);
}

/** Joins pieces of the same upright line: a bar line through two staves is often drawn in three. */
function joinUpright(lines) {
  const places = [];
  for (const line of lines.toSorted((a, b) => a.x1 - b.x1)) {
    const place = places.at(-1);
    if (place && line.x1 - place.x < 0.3) place.lines.push(line);
    else places.push({ x: line.x1, lines: [line] });
  }
  return places.flatMap(({ x, lines: pieces }) => {
    const joined = [];
    for (const { y1, y2 } of pieces.toSorted((a, b) => a.y1 - b.y1)) {
      const last = joined.at(-1);
      if (last && y1 <= last.y2 + 0.6) last.y2 = Math.max(last.y2, y2);
      else joined.push({ x1: x, x2: x, y1, y2 });
    }
    return joined;
  });
}

function findFives(lines) {
  const used = new Set();
  const staves = [];
  const tabs = [];
  const fits = (from, y, gap) => lines.find((line) => !used.has(line) && Math.abs(line.y - y) < gap * 0.12 + 0.1 && Math.abs(line.left - from.left) < gap && Math.abs(line.right - from.right) < gap);
  for (const first of lines) {
    if (used.has(first)) continue;
    for (const second of lines) {
      const gap = second.y - first.y;
      if (used.has(second) || gap < GAP.least || gap > GAP.most) continue;
      const rows = [first];
      for (let next = fits(first, first.y + gap, gap); next; next = fits(first, first.y + rows.length * gap, gap)) rows.push(next);
      if (rows.length < 4) continue;
      rows.forEach((row) => used.add(row));
      if (rows.length === 5) staves.push({ top: first.y, bottom: rows[4].y, space: (rows[4].y - first.y) / 4, left: first.left, right: first.right });
      if (rows.length === 6) tabs.push({ top: first.y, bottom: rows[5].y, space: (rows[5].y - first.y) / 5, left: first.left, right: first.right });
      break; // four or six lines: tablature
    }
  }
  const inOrder = (list) => list.sort((a, b) => a.top - b.top || a.left - b.left);
  return { staves: inOrder(staves), tabs: inOrder(tabs) };
}

/** Shares the staves out into systems, and each system's staves into parts: [[[staff, staff], [staff]], …]. */
function group(staves, uprights, shapes) {
  const systems = [];
  staves.forEach((staff, i) => {
    const above = staves[i - 1];
    const bridges = above ? uprights.filter(({ x1, y1, y2 }) => x1 > staff.left - staff.space && x1 < staff.right + staff.space
      && y1 < above.bottom + 0.5 * staff.space && y2 > staff.top - 0.5 * staff.space) : [];
    if (!bridges.length) { systems.push([{ staves: [staff], isOpen: false }]); return; }
    const system = systems.at(-1);
    const isShared = bridges.some(({ x1 }) => x1 > staff.left + 2 * staff.space);
    if (isShared) system.at(-1).staves.push(staff);
    else system.push({ staves: [staff] });
  });
  return systems.map((system) => system.flatMap(({ staves: together }) => {
    if (together.length <= 2) return [together];
    // Bar lines through a whole choir or section: only a brace makes one player's part of it.
    const parts = [];
    for (let i = 0; i < together.length; i += 1) {
      const [staff, next] = [together[i], together[i + 1]];
      const isBraced = next && shapes.some(({ bounds: b }) => b.right < staff.left + staff.space && b.right > staff.left - 4 * staff.space
        && Math.abs(b.top - staff.top) < 1.5 * staff.space && Math.abs(b.bottom - next.bottom) < 1.5 * staff.space);
      parts.push(isBraced ? [staff, next] : [staff]);
      if (isBraced) i += 1;
    }
    return parts;
  }));
}

/** drawing: from readDrawing. Returns the systems of a page from top to bottom, each a list of parts, each a list of staves; and tabs, the tablatures of six strings. */
export function findSystems({ width, lines, shapes }) {
  const { staves, tabs } = findFives(joinLevel(lines.filter(isLevel)).filter(({ left, right }) => right - left > MIN_LENGTH * width));
  const uprights = joinUpright(lines.filter(isUpright));
  return { staves, tabs, uprights, systems: group(staves, uprights, shapes) };
}
