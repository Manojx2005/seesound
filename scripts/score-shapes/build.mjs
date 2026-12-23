// Turns outlines (extract.py) into src/score/pdf/shapes.json: small bitmaps, without near-duplicates.
import { readFileSync, writeFileSync } from 'node:fs';
import { bitmapOf, boundsOf, likeness, polygonsOf } from '../../src/score/pdf/shapes.js';

const SAME = 0.93;
const round = (value) => Math.round(value * 1000) / 1000;
const kept = [];
for (const { name, path } of JSON.parse(readFileSync(process.argv[2], 'utf8'))) {
  const polygons = polygonsOf(path, [1, 0, 0, -1, 0, 0]); // y downwards, as on a page
  const bounds = boundsOf(polygons);
  const rows = bitmapOf(polygons, bounds);
  const shape = { name, width: round(bounds.width), height: round(bounds.height), anchor: round(-bounds.top / bounds.height), rows };
  const isKnown = kept.some((other) => other.name === name && Math.abs(Math.log(other.width / shape.width)) < 0.08 && Math.abs(Math.log(other.height / shape.height)) < 0.08 && likeness(other.rows, rows) > SAME);
  if (!isKnown) kept.push(shape);
}
writeFileSync(new URL('../../src/score/pdf/shapes.json', import.meta.url), `[\n${kept.map((shape) => JSON.stringify(shape)).join(',\n')}\n]\n`);
console.log(kept.length, 'shapes', JSON.stringify(Object.groupBy(kept, ({ name }) => name), (key, value) => (Array.isArray(value) && key ? value.length : value)));
