// Ground-truth labels for the vision test images, and their validation.
// Format (data/vision_testset/README.md has the full description):
// {
//   "version": 1,
//   "images": [{
//     "file": "gig01/frame_0001.jpg",
//     "performers": [{ "box": [x, y, w, h], "instrument": "Electric guitar" | null,
//                      "instrumentBox": [x, y, w, h], "position": "left" }],
//     "looseInstruments": [{ "instrument": "Keyboard", "box": [x, y, w, h] }],
//     "audience": [[x, y, w, h]]
//   }]
// }
// Boxes are 0–1 fractions of the image. instrumentBox, position,
// looseInstruments and audience are optional; without them some metrics are skipped.
import { INSTRUMENT_NAMES, POSITIONS } from '../classes.js';
import { isValidBox } from '../geometry.js';

export const ANNOTATION_VERSION = 1;
const INSTRUMENTS = new Set(INSTRUMENT_NAMES);

function checkPerformer(performer, where, errors) {
  if (!isValidBox(performer?.box)) errors.push(`${where}: box must be [x, y, w, h] inside 0–1`);
  const { instrument, instrumentBox, position } = performer ?? {};
  if (instrument !== null && instrument !== undefined && !INSTRUMENTS.has(instrument)) {
    errors.push(`${where}: unknown instrument "${instrument}" (use one of: ${INSTRUMENT_NAMES.join(', ')}, or null)`);
  }
  if (instrumentBox !== undefined && !isValidBox(instrumentBox)) errors.push(`${where}: instrumentBox must be [x, y, w, h] inside 0–1`);
  if (instrumentBox !== undefined && !instrument) errors.push(`${where}: instrumentBox given but instrument is empty`);
  if (position !== undefined && !POSITIONS.includes(position)) errors.push(`${where}: position must be one of ${POSITIONS.join(', ')}`);
}

function checkImage(image, index, seen, errors) {
  const where = `images[${index}]${image?.file ? ` (${image.file})` : ''}`;
  if (typeof image?.file !== 'string' || image.file.trim() === '') { errors.push(`${where}: "file" is required`); return; }
  if (seen.has(image.file)) errors.push(`${where}: file is listed twice`);
  seen.add(image.file);
  if (!Array.isArray(image.performers)) { errors.push(`${where}: "performers" must be a list (use [] for an empty stage)`); return; }
  image.performers.forEach((p, i) => checkPerformer(p, `${where} performers[${i}]`, errors));
  (image.looseInstruments ?? []).forEach((item, i) => {
    if (!INSTRUMENTS.has(item?.instrument)) errors.push(`${where} looseInstruments[${i}]: unknown instrument "${item?.instrument}"`);
    if (!isValidBox(item?.box)) errors.push(`${where} looseInstruments[${i}]: box must be [x, y, w, h] inside 0–1`);
  });
  if (image.audience !== undefined && !Array.isArray(image.audience)) errors.push(`${where}: "audience" must be a list of boxes`);
  (Array.isArray(image.audience) ? image.audience : []).forEach((box, i) => {
    if (!isValidBox(box)) errors.push(`${where} audience[${i}]: box must be [x, y, w, h] inside 0–1`);
  });
}

/** True when every instrument in the image has a box, so instrument detection can be scored. */
export function hasAllInstrumentBoxes(image) {
  return image.performers.every((p) => !p.instrument || p.instrumentBox);
}

/**
 * Check an annotation file. Never throws on bad content: returns every problem.
 * @param {unknown} json parsed JSON
 * @returns {{ images: object[], errors: string[], warnings: string[] }}
 */
export function parseAnnotations(json) {
  const errors = [];
  const warnings = [];
  if (json?.version !== ANNOTATION_VERSION) errors.push(`"version" must be ${ANNOTATION_VERSION}`);
  if (!Array.isArray(json?.images)) return { images: [], errors: [...errors, '"images" must be a list'], warnings };
  const seen = new Set();
  json.images.forEach((image, i) => checkImage(image, i, seen, errors));
  if (errors.length > 0) return { images: [], errors, warnings };

  const images = json.images.map((image) => ({ ...image, looseInstruments: image.looseInstruments ?? [], audience: image.audience ?? [] }));
  const withoutBoxes = images.filter((image) => !hasAllInstrumentBoxes(image)).length;
  if (withoutBoxes > 0) warnings.push(`${withoutBoxes} image(s) have an instrument without instrumentBox: instrument detection and oracle mode skip them`);
  if (images.length === 0) warnings.push('no images listed');
  return { images, errors, warnings };
}
