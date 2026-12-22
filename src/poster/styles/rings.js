// The song as a record: it starts in the middle and winds outward, one arc per chord, thicker where it is louder.
import { FULL, W, disc, foot, groundOf, head, isDark, keyColor, mix, onPaper, paint } from '../kit.js';

const PLACES = [[400, 432, 74, 276], [640, 470, 130, 520], [400, 760, 60, 330], [150, 330, 90, 560], [400, 440, 190, 170]]; // [x, y, hub, reach]

function plan(dice) {
  const [x, y, hub, reach] = PLACES[dice.layout];
  return {
    x, y, hub, reach, layout: dice.layout,
    tone: dice.pick('tone', ['white', 'cream', 'tint', 'night', 'shade']),
    turns: Math.round(dice.between('turns', 6, 10) * (dice.layout === 4 ? 0.6 : 1)),
    start: dice.between('start', 0, FULL),
    way: dice.pick('way', [1, -1]),
    cut: dice.pick('cut', ['butt', 'round']),
    wobble: dice.pick('wobble', [0, 0, 5, 9]),
    label: dice.pick('label', ['full', 'ring', 'half']),
  };
}

function drawLabel(ctx, song, { x, y, label, start }, size, { bg, ink }) {
  const key = keyColor(song);
  disc(ctx, x, y, size, label === 'ring' ? ink : key);
  if (label === 'ring') disc(ctx, x, y, size * 0.8, key);
  if (label === 'half') {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(x, y, size, start, start + Math.PI);
    ctx.fill();
  }
  disc(ctx, x, y, Math.max(6, size * 0.13), bg);
}

const isCropped = (layout) => layout === 1 || layout === 3; // too large for the page: the words get a field of their own

function draw(ctx, song, poster, detail) {
  const { x, y, hub, reach, tone, turns, start, way, cut, wobble, layout } = poster;
  const ground = groundOf(song, tone);
  const pitch = reach / turns;
  paint(ctx, ground.bg);
  if (isCropped(layout)) { ctx.beginPath(); ctx.rect(0, 0, W, 900); ctx.clip(); }
  if (isDark(tone)) disc(ctx, x, y, hub + reach + pitch, mix(ground.bg, '#000000', 0.45));
  const place = (u) => {
    const turned = u * turns * FULL;
    const radius = hub + reach * u + wobble * Math.sin(turned * 5.13);
    return [x + Math.cos(way * turned + start) * radius, y + Math.sin(way * turned + start) * radius];
  };
  ctx.lineCap = cut;
  song.chords.forEach(({ from, to, color }, index) => {
    const end = to - Math.min(cut === 'round' ? 0.006 : 0.0014, (to - from) * 0.2); // a thin gap between chords
    const parts = Math.max(3, Math.ceil((end - from) * turns * 64 * Math.max(0.5, detail)));
    ctx.strokeStyle = mix(isDark(tone) ? color : onPaper(color), ground.ink, index % 2 ? 0.07 : 0);
    for (let i = 0; i < parts; i += 1) {
      const u = from + ((end - from) * i) / parts;
      ctx.lineWidth = pitch * (0.18 + 0.72 * song.loud(u));
      ctx.beginPath();
      ctx.moveTo(...place(u));
      ctx.lineTo(...place(Math.min(end, u + ((end - from) * 1.15) / parts)));
      ctx.stroke();
    }
  });
  drawLabel(ctx, song, poster, hub - pitch * 0.75, ground);
}

function words(song, { tone, layout }) {
  const look = groundOf(song, tone);
  if (layout === 2) return head(look);
  if (isCropped(layout)) return foot(look);
  return { ...foot(look, { largest: 88, y: 1036, room: 152 }), chords: { x: 56, y: 1066 } };
}

export default { layouts: PLACES.length, plan, draw, words, centre: ({ y }) => Math.max(400, y) };
