// Harmony → colour. The hue comes from the root note, the shade from major/minor.
import { SEESOUND, getPalette } from './palette.js';

export { SEESOUND };

// SCRIABIN is his "clavier à lumières" (Prometheus, 1910) as commonly reconstructed:
// the roots go round the circle of fifths C red → G orange → D yellow → A green → E sky blue…
// The app used it before SEESOUND. It is kept for data/mapping.json's research profiles; every colour lookup takes
// the palette as a parameter.
export const SCRIABIN = Object.freeze([
  '#ff0000', // C   red
  '#8f00ff', // C♯  violet
  '#ffff00', // D   yellow
  '#b7468b', // E♭  flesh / steel with a metallic sheen
  '#c3f2ff', // E   pale sky blue
  '#ab0034', // F   deep red
  '#7f8bfd', // F♯  bright blue
  '#ff7f00', // G   orange
  '#bb75fc', // A♭  purple-violet
  '#33cc33', // A   green
  '#a9677c', // B♭  steel, rosy
  '#8ec9ff', // B   pearly blue
]);

// Minor is the same hue, darker and greyer.
export const MINOR_SHADE = Object.freeze({ saturation: 0.7, lightness: 0.8 });

/** '#rrggbb' → { h: 0–360, s: 0–1, l: 0–1 }. */
export function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/** { h, s, l } → '#rrggbb'. */
export function hslToHex({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h / 60) % 6;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][sector];
  return `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** Colour of a chord or key: root (0 = C) picks the hue, quality/mode the shade. */
export function harmonyColor(root, quality, palette = getPalette()) {
  const base = palette[root];
  if (quality !== 'minor') return base;
  const own = palette[SEESOUND.length + root]; // chosen by the listener
  if (own) return own;
  const { h, s, l } = hexToHsl(base);
  return hslToHex({ h, s: s * MINOR_SHADE.saturation, l: l * MINOR_SHADE.lightness });
}

/** A chord's colour now. A chord also carries the colour it had when it was found, which may have been changed since. */
export const chordColor = (chord) => (chord ? harmonyColor(chord.root, chord.quality) : null);

/** A beat's colour: its chord when clear, else the key, else null (nothing to show). */
export function beatColor({ chord, key }, palette = getPalette()) {
  if (chord?.isClear) return harmonyColor(chord.root, chord.quality, palette);
  if (key) return harmonyColor(key.tonic, key.mode, palette);
  return null;
}
