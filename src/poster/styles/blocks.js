// A chart to play from: every chord is a block with its name, longer where it lasts longer.
import { FULL, W, foot, groundOf, head, inkOn, isDark, mix, paint } from '../kit.js';

const MOST = 140; // chords one poster can show
const LOOKS = ['wall', 'tiles', 'discs', 'steps', 'pills'];

function plan(dice) {
  const look = LOOKS[dice.layout];
  return {
    look,
    tone: look === 'wall' ? dice.pick('tone', ['night', 'shade', 'cream']) : dice.pick('tone', ['night', 'shade', 'cream', 'white', 'tint']),
    isLow: look !== 'wall' && dice.pick('low', [true, false]), // the chart under the title
    round: dice.pick('round', [0, 14, 60]),
    columns: dice.pick('columns', [7, 8, 9, 10]),
    rows: dice.pick('rows', [6, 7, 8]),
    gap: dice.pick('gap', [0, 0, 8]), // between the stones of the wall
    lean: dice.pick('lean', [-1, 1]) * dice.between('lean-by', 0.1, 0.24),
  };
}

/** The chords laid into the places of a grid: each has at least one, and more the longer it lasts. */
export function fillPlaces(chords, columns, rows) {
  const line = chords.slice(0, columns * rows);
  const spare = columns * rows - line.length;
  const total = line.at(-1).to;
  let used = 0;
  return line.flatMap((chord, index) => {
    const end = index + 1 + Math.round((spare * chord.to) / total);
    const places = Array.from({ length: end - used }, (_, k) => ({ chord, index, isFirst: k === 0 }));
    used = end;
    return places;
  });
}

/** How many rows: what the plan says, and one more whenever the chords need it. The columns never change. */
const rowsFor = ({ chords }, { columns, rows }) => Math.max(rows, Math.ceil(Math.min(MOST, chords.length) / columns));

// Each adds one block to the path. `at`: its box, whether it starts a chord and whether the chord goes on beside it.
const BLOCKS = {
  wall: (ctx, { x, y, wide, tall }, { gap }) => ctx.rect(x + gap / 2, y + gap / 2, wide + 0.5 - gap, tall + 0.5 - gap),
  tiles: (ctx, { x, y, wide, tall }, { round }) => ctx.roundRect(x + 4, y + 4, wide - 8, tall - 8, Math.min(round, tall / 2 - 4, wide / 2 - 4)),
  discs: (ctx, { x, y, wide, tall, loud, isFirst }) => ctx.arc(x + wide / 2, y + tall / 2, Math.min(wide, tall) * (0.3 + 0.18 * loud) * (isFirst ? 1 : 0.55), 0, FULL),
  steps: (ctx, { x, y, wide, tall }, { lean }) => {
    const by = lean * tall;
    [[x + by, y + 3], [x + wide + by - 5, y + 3], [x + wide - by - 5, y + tall - 3], [x - by, y + tall - 3]].forEach((point, i) => ctx[i ? 'lineTo' : 'moveTo'](...point));
  },
  pills: (ctx, { x, y, wide, tall, isFirst, goesOn }) => {
    const [left, right] = [isFirst ? x + 5 : x - 1, goesOn ? x + wide : x + wide - 5];
    const bend = Math.min(tall * 0.36, wide / 2 - 5);
    ctx.roundRect(left, y + tall * 0.14, right - left, tall * 0.72, [isFirst ? bend : 0, goesOn ? 0 : bend, goesOn ? 0 : bend, isFirst ? bend : 0]);
  },
};

function drawName(ctx, { chord, x, y, wide, tall }, look, color, size) {
  const isMiddle = look === 'discs';
  ctx.font = `700 ${size}px Unbounded, sans-serif`;
  ctx.fillStyle = inkOn(color);
  ctx.textAlign = isMiddle ? 'center' : 'left';
  const top = look === 'wall' ? 24 : 32;
  ctx.fillText(chord.name, isMiddle ? x + wide / 2 : x + (look === 'wall' ? 10 : 20), isMiddle || look === 'pills' ? y + tall / 2 : y + Math.min(top, tall / 2), wide - 24);
  ctx.textAlign = 'left';
}

function draw(ctx, song, poster) {
  const { look, tone, isLow } = poster;
  const { columns } = poster;
  const rows = rowsFor(song, poster);
  const places = fillPlaces(song.chords, columns, rows);
  const box = look === 'wall' ? [0, 0, W, 870] : [56, isLow ? 340 : 64, W - 112, isLow ? 750 : 800];
  const wide = box[2] / columns;
  const louds = Array.from({ length: rows }, (_, row) => 0.5 + song.loud(row / rows));
  const total = louds.reduce((sum, value) => sum + value, 0);
  paint(ctx, groundOf(song, tone).bg);
  ctx.textBaseline = 'middle';
  let y = box[1];
  louds.forEach((loud, row) => {
    const tall = (box[3] * loud) / total;
    for (let i = 0; i < columns; i += 1) {
      const place = places[row * columns + i];
      const at = { ...place, x: box[0] + i * wide, y, wide, tall, loud, goesOn: places[row * columns + i + 1]?.isFirst === false };
      const color = mix(place.chord.color, isDark(tone) ? '#ffffff' : '#0a0418', place.index % 2 ? 0.08 : 0);
      ctx.fillStyle = color;
      ctx.beginPath();
      BLOCKS[look](ctx, at, poster);
      ctx.fill();
      if (place.isFirst) drawName(ctx, at, look, color, rows > 11 || columns > 9 ? 16 : 20);
    }
    y += tall;
  });
}

const words = (song, { tone, isLow }) => (isLow ? head(groundOf(song, tone)) : foot(groundOf(song, tone)));

export default { layouts: LOOKS.length, plan, draw, words, centre: ({ isLow }) => (isLow ? 720 : 450) };
