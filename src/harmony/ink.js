// Text on a chord colour: white or near-black, whichever stands out more (WCAG contrast).
const WHITE = '#ffffff';
const DARK = '#0a0418';

function luminance(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

/** The readable text colour for a #rrggbb background. */
export const inkOn = (hex) => (contrast(hex, WHITE) >= contrast(hex, DARK) ? WHITE : DARK);

/** Inline style for a block in a chord's colour: --c the colour, --on-c the text on it. */
export const chordStyle = (color) => (color ? { '--c': color, '--on-c': inkOn(color) } : { '--c': 'transparent', '--on-c': WHITE });
