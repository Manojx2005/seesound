// What a PDF page draws, as plain geometry with y downwards: straight lines, filled shapes and text.
import { boundsOf, polygonsOf } from './shapes.js';

const THIN = 6; // a filled bar this many times longer than thick is a line
const LEVEL = 0.4;
const FULL = 0.85; // of its box: a bar that fills less is slanted, like many beams
const WORD_GAP = 0.12; // of the size of the text

const multiply = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const scaleOf = ([a, b, c, d]) => Math.sqrt(Math.abs(a * d - b * c));

/** Splits an outline into its separate contours. */
function contoursOf(path) {
  const sizes = [3, 3, 7, 5, 1];
  const contours = [];
  for (let i = 0; i < path.length; i += sizes[path[i]] ?? 1) {
    if (path[i] === 0 || !contours.length) contours.push([]);
    contours.at(-1).push(...path.slice(i, i + (sizes[path[i]] ?? 1)));
  }
  return contours;
}

/**
 * operators: pdf.js's list for a page. ops: its codes (pdfjs.OPS). objects(id): a font, or the outline of one of its characters.
 * Returns { width, height, lines: [{ x1, y1, x2, y2, weight }], shapes: [{ polygons, bounds, isCurved }], texts: [{ x, y, size, text }] }.
 */
export function readDrawing({ fnArray, argsArray }, { ops, objects, view }) {
  const [left, bottom, right, top] = view;
  const lines = [];
  const shapes = [];
  const texts = [];
  let state = { matrix: [1, 0, 0, -1, -left, top], font: null, fontId: null, size: 1, leading: 0, spacing: 0, wordSpacing: 0, stretch: 1, rise: 0, weight: 1, fill: '#000000' };
  const saved = [];
  let textMatrix = [1, 0, 0, 1, 0, 0];
  let line = [0, 0];
  let pen = 0;

  const addLine = (x1, y1, x2, y2, weight) => {
    if (Math.abs(y1 - y2) <= LEVEL) lines.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y1: (y1 + y2) / 2, y2: (y1 + y2) / 2, weight });
    else if (Math.abs(x1 - x2) <= LEVEL) lines.push({ x1: (x1 + x2) / 2, x2: (x1 + x2) / 2, y1: Math.min(y1, y2), y2: Math.max(y1, y2), weight });
  };

  function stroke(path) {
    const weight = state.weight * scaleOf(state.matrix);
    for (const contour of contoursOf(path)) {
      if (contour.includes(2) && contour.length > 7 && !isStraight(contour)) continue; // a curve's outline
      const [points] = polygonsOf(contour, state.matrix);
      for (let i = 0; points && i + 3 < points.length; i += 2) addLine(points[i], points[i + 1], points[i + 2], points[i + 3], weight);
    }
  }

  function fill(path) {
    if (/^#f{6}$/i.test(state.fill)) return;
    const rest = [];
    let isCurved = false;
    for (const contour of contoursOf(path)) {
      const polygons = polygonsOf(contour, state.matrix);
      const box = boundsOf(polygons);
      const isBar = isStraight(contour) && areaOf(polygons) > FULL * box.width * box.height;
      if (isBar && box.width > THIN * box.height) addLine(box.left, (box.top + box.bottom) / 2, box.right, (box.top + box.bottom) / 2, box.height);
      else if (isBar && box.height > THIN * box.width) addLine((box.left + box.right) / 2, box.top, (box.left + box.right) / 2, box.bottom, box.width);
      else { rest.push(...polygons); isCurved ||= !isStraight(contour); }
    }
    if (rest.length) shapes.push({ polygons: rest, bounds: boundsOf(rest), isCurved });
  }

  function show(glyphs) {
    const { font, fontId, size, spacing, wordSpacing, stretch, rise } = state;
    if (!font) return;
    const unit = font.fontMatrix?.[0] ?? 0.001;
    let text = '';
    const at = (advance) => multiply(multiply(state.matrix, textMatrix), [size * stretch, 0, 0, size, line[0] + advance, line[1] + rise]);
    const start = at(pen);
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') { pen -= glyph * size * stretch / 1000; if (glyph < -200) text += ' '; continue; }
      if (!glyph) continue;
      const outline = objects(`${fontId}_path_${glyph.fontChar}`)?.path;
      if (outline?.length) {
        const polygons = polygonsOf(outline, at(pen));
        if (polygons.length) shapes.push({ polygons, bounds: boundsOf(polygons), isCurved: false, code: glyph.unicode?.codePointAt(0) });
      }
      text += glyph.unicode ?? '';
      pen += (glyph.width * size * unit + spacing + (glyph.isSpace ? wordSpacing : 0)) * stretch;
    }
    if (text.trim()) texts.push({ x: start[4], y: start[5], right: at(pen)[4], size: Math.hypot(start[2], start[3]), text });
  }

  const moveTo = (x, y) => { line = [line[0] + x, line[1] + y]; pen = 0; };
  const handlers = {
    save: () => saved.push(state),
    restore: () => { state = saved.pop() ?? state; },
    transform: (...matrix) => { state = { ...state, matrix: multiply(state.matrix, matrix) }; },
    paintFormXObjectBegin: (matrix) => { saved.push(state); if (matrix) state = { ...state, matrix: multiply(state.matrix, matrix) }; },
    paintFormXObjectEnd: () => { state = saved.pop() ?? state; },
    setLineWidth: (weight) => { state = { ...state, weight }; },
    setFillRGBColor: (colour) => { state = { ...state, fill: String(colour) }; },
    setFont: (fontId, size) => { state = { ...state, fontId, size, font: objects(fontId) }; },
    setCharSpacing: (spacing) => { state = { ...state, spacing }; },
    setWordSpacing: (wordSpacing) => { state = { ...state, wordSpacing }; },
    setHScale: (percent) => { state = { ...state, stretch: percent / 100 }; },
    setTextRise: (rise) => { state = { ...state, rise }; },
    setLeading: (leading) => { state = { ...state, leading: -leading }; },
    beginText: () => { textMatrix = [1, 0, 0, 1, 0, 0]; line = [0, 0]; pen = 0; },
    setTextMatrix: (matrix) => { textMatrix = [...matrix]; line = [0, 0]; pen = 0; },
    moveText: moveTo,
    setLeadingMoveText: (x, y) => { state = { ...state, leading: y }; moveTo(x, y); },
    nextLine: () => moveTo(0, state.leading),
    showText: show,
    constructPath: (op, [path]) => {
      if (!path) return;
      const isFilled = [ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke].includes(op);
      if (isFilled) fill(path);
      else if (op === ops.stroke || op === ops.closeStroke) stroke(path);
    },
  };
  const byCode = new Map(Object.entries(handlers).filter(([name]) => name in ops).map(([name, handler]) => [ops[name], handler]));
  fnArray.forEach((code, i) => byCode.get(code)?.(...(argsArray[i] ?? [])));
  return { width: right - left, height: top - bottom, lines, shapes, texts };
}

function areaOf(polygons) {
  return polygons.reduce((sum, points) => {
    let twice = 0;
    for (let i = 0; i < points.length; i += 2) { const j = (i + 2) % points.length; twice += points[i] * points[j + 1] - points[j] * points[i + 1]; }
    return sum + Math.abs(twice) / 2;
  }, 0);
}

function isStraight(contour) {
  const sizes = [3, 3, 7, 5, 1];
  for (let i = 0; i < contour.length; i += sizes[contour[i]] ?? 1) if (contour[i] === 2 || contour[i] === 3) return false;
  return true;
}

/** Joins texts in reading order. Some apps draw a word in several pieces, so only a real gap or a new line is a space. */
export function joinText(texts) {
  return texts.reduce((all, { text, x, y, size }, i) => {
    const last = texts[i - 1];
    const isTouching = last && Math.abs(last.y - y) < size * 0.3 && x - last.right < size * WORD_GAP;
    return all + (all && !isTouching ? ' ' : '') + text.trim();
  }, '');
}
