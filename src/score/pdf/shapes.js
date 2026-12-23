// Outlines of symbols: flattening them, drawing them small, and comparing them with the reference shapes. A PDF rarely says
// which symbol a character of a music font is, but every font draws a sharp or a clef in much the same way.
// Outline format (as pdf.js gives it): 0 x y move, 1 x y line, 2 x1 y1 x2 y2 x y curve, 3 x1 y1 x y quadratic, 4 close.
export const GRID = 16;
const CURVE_STEPS = 6;
const MAX_STRETCH = 0.16; // how far the proportions of two fonts' symbols may differ (as a logarithm)

/** An outline as polygons [[x, y, x, y, …], …], each point moved by the matrix. */
export function polygonsOf(path, [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0]) {
  const polygons = [];
  let current = null;
  let x = 0;
  let y = 0;
  const add = (px, py) => current.push(a * px + c * py + e, b * px + d * py + f);
  const begin = () => { if (!current) { current = []; polygons.push(current); add(x, y); } };
  for (let i = 0; i < path.length;) {
    const op = path[i];
    if (op === 0) { current = null; [x, y] = [path[i + 1], path[i + 2]]; begin(); i += 3; }
    else if (op === 1) { begin(); [x, y] = [path[i + 1], path[i + 2]]; add(x, y); i += 3; }
    else if (op === 2 || op === 3) {
      begin();
      const isCubic = op === 2;
      const [x1, y1] = [path[i + 1], path[i + 2]];
      const [x2, y2] = isCubic ? [path[i + 3], path[i + 4]] : [x1, y1];
      const at = i + (isCubic ? 5 : 3);
      const [x3, y3] = [path[at], path[at + 1]];
      for (let k = 1; k <= CURVE_STEPS; k += 1) {
        const t = k / CURVE_STEPS;
        const s = 1 - t;
        if (isCubic) add(s * s * s * x + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t * t * t * x3, s * s * s * y + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t * t * t * y3);
        else add(s * s * x + 2 * s * t * x1 + t * t * x3, s * s * y + 2 * s * t * y1 + t * t * y3);
      }
      [x, y] = [x3, y3];
      i = at + 2;
    } else { current = null; i += 1; }
  }
  return polygons.filter((polygon) => polygon.length >= 4);
}

export function boundsOf(polygons) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons) for (let i = 0; i < polygon.length; i += 2) {
    left = Math.min(left, polygon[i]);
    right = Math.max(right, polygon[i]);
    top = Math.min(top, polygon[i + 1]);
    bottom = Math.max(bottom, polygon[i + 1]);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** The filled outline on a small square grid stretched over its bounds: one row of bits per line (non-zero winding). */
export function bitmapOf(polygons, bounds = boundsOf(polygons)) {
  const rows = [];
  for (let row = 0; row < GRID; row += 1) {
    const y = bounds.top + (row + 0.5) * bounds.height / GRID;
    const crossings = [];
    for (const polygon of polygons) for (let i = 0; i < polygon.length; i += 2) {
      const j = (i + 2) % polygon.length;
      const [y1, y2] = [polygon[i + 1], polygon[j + 1]];
      if ((y1 <= y) !== (y2 <= y)) crossings.push([polygon[i] + (y - y1) * (polygon[j] - polygon[i]) / (y2 - y1), y2 > y1 ? 1 : -1]);
    }
    crossings.sort((p, q) => p[0] - q[0]);
    let bits = 0;
    let winding = 0;
    let next = 0;
    for (let column = 0; column < GRID; column += 1) {
      const x = bounds.left + (column + 0.5) * bounds.width / GRID;
      while (next < crossings.length && crossings[next][0] <= x) { winding += crossings[next][1]; next += 1; }
      if (winding !== 0) bits |= 1 << column;
    }
    rows.push(bits);
  }
  return rows;
}

function countBits(value) {
  let bits = value;
  let count = 0;
  while (bits) { bits &= bits - 1; count += 1; }
  return count;
}

/** How alike two bitmaps are: what both fill, over what either fills. */
export function likeness(a, b) {
  let both = 0;
  let either = 0;
  for (let i = 0; i < GRID; i += 1) { both += countBits(a[i] & b[i]); either += countBits(a[i] | b[i]); }
  return either ? both / either : 0;
}

/**
 * The reference shape most like a symbol: { name, likeness, scale, anchor }, or null. shapes: [{ name, width, height (in staff
 * spaces), anchor, rows }]. scale: its size against a normal one. anchor: how far down the symbol its own line lies (0 to 1).
 */
export function matchShape(rows, width, height, shapes) {
  let best = null;
  for (const shape of shapes) {
    if (Math.abs(Math.log((width / height) / (shape.width / shape.height))) > MAX_STRETCH * 2) continue;
    const scale = Math.sqrt((width * height) / (shape.width * shape.height));
    if (scale < 0.45 || scale > 1.3) continue;
    const alike = likeness(rows, shape.rows);
    if (!best || alike > best.likeness) best = { name: shape.name, likeness: alike, scale, anchor: shape.anchor };
  }
  return best;
}
