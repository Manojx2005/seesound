// One colour per class in the lab overlays (debug colours, not the chromesthesia palette).
import { ALL_CLASS_NAMES, PERSON } from '../vision/classes.js';

const HUE_STEP = 360 / (ALL_CLASS_NAMES.length - 1);
const HUES = new Map(ALL_CLASS_NAMES.filter((c) => c !== PERSON).map((c, i) => [c, Math.round(i * HUE_STEP)]));

export function classColor(cls) {
  if (cls === PERSON) return '#f4f1ea';
  return HUES.has(cls) ? `hsl(${HUES.get(cls)} 85% 62%)` : '#888';
}

export const GT_COLOR = '#7cf29a';
export const ERROR_COLOR = '#ff5a5f';
export const AUDIENCE_COLOR = '#8a8d9c';
