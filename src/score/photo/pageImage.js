// Finds the staves in a picture of a page, a scan or a photo, and cuts each out straightened for the reading model.
// image: { width, height, data }, one byte per pixel (0 black, 255 white).
export const STAFF_IMAGE = Object.freeze({ width: 1280, height: 256 });
const STRIPS = 48;
const AROUND = 4; // staff spaces kept above and below a staff
const PAPER_CELL = 24;

/** Evens out the light: every pixel against the paper around it, so shadows on a photo do not count as ink. */
export function evenLight({ width, height, data }) {
  const columns = Math.ceil(width / PAPER_CELL);
  const rows = Math.ceil(height / PAPER_CELL);
  const paper = new Float32Array(columns * rows);
  const counts = new Uint32Array(256);
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    counts.fill(0);
    let total = 0;
    for (let y = row * PAPER_CELL; y < Math.min(height, (row + 1) * PAPER_CELL); y += 1) for (let x = column * PAPER_CELL; x < Math.min(width, (column + 1) * PAPER_CELL); x += 1) { counts[data[y * width + x]] += 1; total += 1; }
    let value = 255;
    for (let seen = 0; value > 0 && (seen += counts[value]) < total * 0.2; value -= 1);
    paper[row * columns + column] = value;
  }
  const smooth = new Float32Array(paper.length); // the brightest nearby, so a dark symbol is not taken for dark paper
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    let best = 40;
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1) for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c += 1) best = Math.max(best, paper[r * columns + c]);
    smooth[row * columns + column] = best;
  }
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const v = Math.min(rows - 1, Math.max(0, y / PAPER_CELL - 0.5));
    const r = Math.min(rows - 2 < 0 ? 0 : rows - 2, Math.floor(v));
    const fy = Math.min(1, v - r);
    const below = Math.min(rows - 1, r + 1);
    for (let x = 0; x < width; x += 1) {
      const u = Math.min(columns - 1, Math.max(0, x / PAPER_CELL - 0.5));
      const c = Math.floor(u);
      const fx = u - c;
      const right = Math.min(columns - 1, c + 1);
      const light = (smooth[r * columns + c] * (1 - fx) + smooth[r * columns + right] * fx) * (1 - fy) + (smooth[below * columns + c] * (1 - fx) + smooth[below * columns + right] * fx) * fy;
      out[y * width + x] = Math.min(255, data[y * width + x] * 255 / light);
    }
  }
  return { width, height, data: out };
}

const INK = 150;
const LINE = 170; // a staff line on a photo is a little lighter
const ALSO_COMMON = 0.2; // of the commonest distance
const MOST_SIZES = 3;
const LOOKS = 200; // places along a staff where its lines are checked

/** The distances between staff lines in pixels, commonest first: sums of a thin dark run and the light run after it. Tablature stands wider than notes. */
export function lineDistances({ width, height, data }) {
  const counts = new Float32Array(80);
  for (let x = Math.floor(width * 0.1); x < width * 0.9; x += 3) {
    let start = 0;
    let dark = 0;
    let isDark = false;
    for (let y = 0; y < height; y += 1) {
      const now = data[y * width + x] < INK;
      if (now === isDark) continue;
      if (now) { // a light run ends
        const light = y - start;
        const sum = dark + light;
        if (dark > 0 && dark <= light * 0.6 && sum >= 5 && sum < 80) counts[sum] += 1;
      } else dark = y - start;
      start = y;
      isDark = now;
    }
  }
  const around = (i) => counts[i - 1] + counts[i] + counts[i + 1];
  const sizes = Array.from({ length: 74 }, (_, i) => i + 5).sort((a, b) => around(b) - around(a));
  const most = around(sizes[0]);
  if (most <= width / 20) return [];
  const found = [];
  for (const i of sizes) {
    if (around(i) < most * ALSO_COMMON || found.length === MOST_SIZES) break;
    const distance = (counts[i - 1] * (i - 1) + counts[i] * i + counts[i + 1] * (i + 1)) / around(i);
    if (found.every((other) => Math.abs(other - distance) > Math.max(2, other * 0.2))) found.push(distance);
  }
  return found;
}

/** In one upright strip of the page: where five evenly spaced dark rows stand. [{ y (of the middle line), space, score }] */
function stavesInStrip({ width, height, data }, from, to, distance) {
  const ink = new Float32Array(height);
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = from; x < to; x += 1) sum += 255 - data[y * width + x];
    ink[y] = sum / (to - from) / 255;
  }
  const at = (y) => { const i = Math.floor(y); return i < 0 || i + 1 >= height ? 0 : ink[i] + (ink[i + 1] - ink[i]) * (y - i); };
  const peak = (y) => Math.max(at(y - 0.7), at(y), at(y + 0.7));
  const found = [];
  for (let y = 2 * distance; y < height - 2 * distance; y += 1) {
    if (ink[Math.round(y)] < 0.15 && ink[Math.round(y) + 1] < 0.15 && ink[Math.round(y) - 1] < 0.15) continue;
    let best = null;
    for (let k = -4; k <= 4; k += 1) {
      const space = distance * (1 + k * 0.025);
      const lines = [-2, -1, 0, 1, 2].map((n) => peak(y + n * space));
      const gaps = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((n) => at(y + n * space));
      const weakest = Math.min(...lines);
      const score = lines.reduce((a, b) => a + b, 0) / 5 - gaps.reduce((a, b) => a + b, 0) / 6 + weakest * 0.5;
      if (!best || score > best.score) best = { y, space, score, weakest };
    }
    if (best.weakest < 0.18 || best.score < 0.32) continue;
    const last = found.at(-1);
    if (last && y - last.y < distance * 1.5) { if (best.score > last.score) found[found.length - 1] = best; } else found.push(best);
  }
  return found;
}

/**
 * Whether five lines are a staff of notes. The edge of a table under the page is dark between the lines as well, and tablature
 * has a sixth line: the model would make up music for either.
 */
function isNoteStaff({ width, data }, { left, right, middle, space }) {
  const at = (x, y) => data[Math.round(y) * width + Math.round(x)] ?? 255;
  const xs = Array.from({ length: LOOKS }, (_, i) => left + (right - left) * (i + 0.5) / LOOKS);
  const between = xs.map((x) => at(x, middle(x) + 0.5 * space(x))).sort((a, b) => a - b)[LOOKS / 2];
  const hasLine = (n) => xs.filter((x) => [-2, -1, 0, 1, 2].some((k) => at(x, middle(x) + n * space(x) + k) < LINE)).length > LOOKS * 0.7;
  return between > LINE && !hasLine(-3) && !hasLine(3);
}

/** The staves of notes on a page: [{ left, right, middle(x), space(x) }] from top to bottom. The page may be tilted or slightly curved. */
export function findStaves(image) {
  const all = lineDistances(image).reduce((found, distance) => addStaves(image, distance, found), []);
  const longest = Math.max(...all.map(({ left, right }) => right - left));
  const staves = all.filter(({ left, right }) => right - left > longest * 0.2);
  return staves.sort((a, b) => a.middle((a.left + a.right) / 2) - b.middle((b.left + b.right) / 2));
}

/** before: the staves of commoner sizes, which are kept: lines of two staves together can look like one of another size. */
function addStaves(image, distance, before) {
  const step = image.width / STRIPS;
  const tracks = [];
  for (let strip = 0; strip < STRIPS; strip += 1) {
    const found = stavesInStrip(image, Math.floor(strip * step), Math.floor((strip + 1) * step), distance);
    const open = tracks.filter((track) => strip - track.points.at(-1).strip <= 5);
    const pairs = open.flatMap((track) => found.map((spot) => ({ track, spot, away: Math.abs(spot.y - ahead(track, strip)) }))).filter(({ away }) => away < distance * 0.9).sort((a, b) => a.away - b.away);
    const taken = new Set();
    for (const { track, spot } of pairs) {
      if (taken.has(track) || taken.has(spot)) continue;
      taken.add(track).add(spot);
      track.points.push({ strip, x: (strip + 0.5) * step, ...spot });
    }
    for (const spot of found) if (!taken.has(spot)) tracks.push({ points: [{ strip, x: (strip + 0.5) * step, ...spot }] });
  }
  stitch(tracks, distance);
  const weight = ({ points }) => points.reduce((sum, { score }) => sum + score, 0);
  const kept = [...before];
  for (const track of tracks.filter(({ points }) => points.length >= STRIPS * 0.2).sort((p, q) => weight(q) - weight(p))) {
    const staff = describe(track.points, step, image.width);
    if (!isNoteStaff(image, staff)) continue;
    // Beams and ledger lines beside a staff can look like another one, a little higher or lower.
    const isGhost = kept.some((other) => {
      const [from, to] = [Math.max(staff.left, other.left), Math.min(staff.right, other.right)];
      return to > from && Math.abs(staff.middle((from + to) / 2) - other.middle((from + to) / 2)) < 5.5 * distance;
    });
    if (!isGhost) kept.push(staff);
  }
  return kept;
}

/** Joins pieces of one staff that dense beams have cut apart: they lie on the same slightly sloping line. */
function stitch(tracks, distance) {
  tracks.sort((a, b) => a.points[0].strip - b.points[0].strip);
  for (let i = 0; i < tracks.length; i += 1) {
    for (let j = i + 1; j < tracks.length;) {
      const [a, b] = [tracks[i], tracks[j]];
      const next = b.points[0];
      const isAfter = next.strip > a.points.at(-1).strip;
      const isShort = a.points.length < 3 || b.points.length < 3;
      if (isAfter && !isShort && Math.abs(ahead(a, next.strip) - next.y) < distance * 0.8) { a.points.push(...b.points); tracks.splice(j, 1); } else j += 1;
    }
  }
}

function ahead({ points }, strip) {
  const last = points.at(-1);
  const before = points.at(-Math.min(points.length, 5));
  return before === last ? last.y : last.y + (last.y - before.y) / (last.strip - before.strip) * (strip - last.strip);
}

function describe(points, step, width) {
  const smooth = (key) => {
    const values = points.map((_, i) => { const near = points.slice(Math.max(0, i - 2), i + 3).map((point) => point[key]).sort((a, b) => a - b); return near[near.length >> 1]; });
    return (x) => {
      const i = points.findIndex((point) => point.x > x);
      const [a, b] = i === -1 ? [Math.max(0, points.length - 4), points.length - 1] : i === 0 ? [0, Math.min(3, points.length - 1)] : [i - 1, i];
      if (a === b) return values[a];
      return values[a] + (values[b] - values[a]) * (x - points[a].x) / (points[b].x - points[a].x);
    };
  };
  const space = smooth('space');
  return { left: Math.max(0, points[0].x - step), right: Math.min(width, points.at(-1).x + step), middle: smooth('y'), space };
}

const LEANS = Object.freeze([0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2]); // staff spaces a bar line may lean between two staves, on a photo

/** Whether a line runs all the way from one staff down to the next, starting at x. */
const isJoined = (image, upper, lower, x) => LEANS.some((lean) => isDark(image, upper, lower, x, lean * upper.space(x)));

function isDark({ width, data }, upper, lower, x, lean) {
  const from = upper.middle(x) + 1.8 * upper.space(x);
  const to = lower.middle(x) - 1.8 * lower.space(x);
  let dark = 0;
  let total = 0;
  for (let y = Math.round(from); y < to; y += 1) {
    total += 1;
    const at = y * width + Math.round(x + lean * (y - from) / (to - from));
    if (data[at] < INK || data[at - 1] < INK || data[at + 1] < INK) dark += 1;
    else if (total - dark > 3 + (to - from) * 0.07) return false;
  }
  return total > 0 && dark > total * 0.93;
}

/** Shares the staves out into systems and parts, by the bar lines that join them: [[[staff, staff], [staff]], …]. */
export function groupStaves(image, staves) {
  const systems = [];
  staves.forEach((staff, i) => {
    const above = staves[i - 1];
    const distance = staff.space((staff.left + staff.right) / 2);
    const gap = above ? staff.middle(staff.left + distance) - above.middle(staff.left + distance) : Infinity;
    let atEdge = false;
    let inside = 0;
    if (gap < distance * 26) {
      const edge = Math.min(staff.left, above.left);
      let last = -Infinity;
      for (let x = Math.max(1, Math.round(edge - 2 * distance)); x < Math.min(image.width - 2 * distance, staff.right + distance); x += 1) {
        if (!isJoined(image, above, staff, x)) continue;
        if (x < edge + 4 * distance) atEdge = true;
        else if (x - last > distance) inside += 1;
        last = x;
      }
    }
    if (atEdge || inside >= 2) [staff.left, staff.right] = [Math.min(staff.left, above.left), Math.max(staff.right, above.right)];
    if (!atEdge && inside < 2) systems.push([{ staves: [staff], isShared: false }]);
    else if (inside >= 2) { systems.at(-1).at(-1).staves.push(staff); } else systems.at(-1).push({ staves: [staff] });
  });
  return agree(systems.map((system) => system.flatMap(({ staves: together }) => (together.length <= 2 ? [together] : together.map((staff) => [staff])))));
}

/** Systems with as many staves share them out alike: where one differs from most, a bar line was missed or imagined. */
function agree(systems) {
  const shapeOf = (system) => system.map((part) => part.length).join();
  return systems.map((system) => {
    const alike = systems.filter((other) => other.flat().length === system.flat().length).map(shapeOf);
    const votes = (shape) => alike.filter((other) => other === shape).length;
    const usual = alike.reduce((a, b) => (votes(b) > votes(a) ? b : a), shapeOf(system));
    const staves = system.flat();
    let at = 0;
    return usual.split(',').map((size) => staves.slice(at, at += Number(size)));
  });
}

/** One part's staves, straightened, as the model's input picture: { data (bytes), width, height }. */
export function cutOut(image, together, neighbours = {}) {
  const [first, last] = [together[0], together.at(-1)];
  const left = Math.min(...together.map((staff) => staff.left));
  const right = Math.max(...together.map((staff) => staff.right));
  const centre = (left + right) / 2;
  const distance = first.space(centre);
  const margin = (other, own) => (other ? Math.min(AROUND, Math.abs(own.middle(centre) - other.middle(centre)) / distance - 4 - 0.3) : AROUND);
  const above = 2 + Math.max(1.5, margin(neighbours.above, first));
  const below = 2 + Math.max(1.5, margin(neighbours.below, last));
  const spread = (last.middle(centre) - first.middle(centre)) / distance;
  const from = Math.max(0, left - 1.5 * distance);
  const wide = Math.min(image.width - 1, right + 1.5 * distance) - from;
  const tall = (above + spread + below) * distance;
  const scale = Math.min(STAFF_IMAGE.width / wide, STAFF_IMAGE.height / tall);
  const out = { width: STAFF_IMAGE.width, height: STAFF_IMAGE.height, data: new Uint8Array(STAFF_IMAGE.width * STAFF_IMAGE.height).fill(255) };
  const [columns, rows] = [Math.floor(wide * scale), Math.floor(tall * scale)];
  const shift = Math.floor((STAFF_IMAGE.height - rows) / 2);
  const size = 1 / scale;
  for (let column = 0; column < columns; column += 1) {
    const x = from + column / scale;
    const top = first.middle(x);
    const space = first.space(x);
    const stretch = last === first ? space / distance : (last.middle(x) - top) / (spread * distance);
    for (let row = 0; row < rows; row += 1) {
      const y = top + (row / scale - above * distance) * stretch;
      out.data[(row + shift) * STAFF_IMAGE.width + column] = average(image, x, y, size);
    }
  }
  return out;
}

/** The mean of a square of the picture, so shrinking it keeps thin lines. */
function average({ width, height, data }, x, y, size) {
  const count = Math.max(1, Math.ceil(size));
  let sum = 0;
  for (let j = 0; j < count; j += 1) for (let i = 0; i < count; i += 1) {
    const px = x + (count > 1 ? (i + 0.5) / count * size - size / 2 : 0);
    const py = y + (count > 1 ? (j + 0.5) / count * size - size / 2 : 0);
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= width || y0 + 1 >= height) { sum += 255; continue; }
    const fx = px - x0;
    const fy = py - y0;
    const at = y0 * width + x0;
    sum += (data[at] * (1 - fx) + data[at + 1] * fx) * (1 - fy) + (data[at + width] * (1 - fx) + data[at + width + 1] * fx) * fy;
  }
  return sum / count / count;
}

/** Every part of every system of a page, cut out: [[{ picture, staves }], …]. */
export function cutPage(page) {
  const image = evenLight(page);
  const staves = findStaves(image);
  return groupStaves(image, staves).map((system) => system.map((together) => ({
    staves: together.length,
    picture: cutOut(image, together, { above: staves[staves.indexOf(together[0]) - 1], below: staves[staves.indexOf(together.at(-1)) + 1] }),
  })));
}
