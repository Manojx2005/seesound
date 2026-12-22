// A two-drum print: large flat shapes in the song's own three main colours, overprinted a little out of place, with halftone and grain.
import { FULL, W, bill, disc, foot, groundOf, lightOf, mix, paint, partsOf, specks } from '../kit.js';
import { mainChords } from '../posterSong.js';
import { numbers } from '../seed.js';

const KINDS = ['suns', 'tiles', 'arches', 'bars', 'petals', 'scales', 'stones', 'moonrise'];
const PAPERS = ['#f4ecd8', '#f1efe6', '#f7e3d4', '#e6ecdf'];

function plan(dice) {
  const [next, slip] = [dice.row('shapes'), dice.row('slip')];
  return {
    kind: KINDS[dice.layout],
    paper: dice.pick('paper', PAPERS),
    slips: [0, 1, 2].map(() => [(slip() - 0.5) * 16, (slip() - 0.5) * 16]),
    turn: dice.between('turn', 0, FULL),
    side: dice.pick('side', [1, -1]),
    count: dice.pick('count', [5, 6, 7, 8]),
    tiles: Array.from({ length: 24 }, () => [Math.floor(next() * 4), Math.floor(next() * 4), Math.floor(next() * 3)]),
    grain: Math.floor(dice.between('grain', 1, 1e6)),
    dots: dice.pick('dots', [11, 14, 18]),
  };
}

/** Three inks. Songs with fewer chords print the rest darker or paler; light inks are mixed a little stronger. */
function inksOf(song) {
  const main = mainChords(song.chords, 3).map(({ color }) => mix(color, '#d08a00', Math.max(0, lightOf(color) - 0.8) * 0.9));
  return [main[0], main[1] ?? mix(main[0], '#1d1470', 0.55), main[2] ?? mix(main[0], '#ffd9a0', 0.45)];
}

/** Dots that grow downward (or upward), kept inside the shape of the path given. */
function halftone(ctx, addPath, color, [left, top, right, bottom], gap, isUp) {
  ctx.save();
  ctx.beginPath();
  addPath();
  ctx.clip();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let y = top, row = 0; y <= bottom + gap; y += gap * 0.866, row += 1) {
    const part = Math.max(0, Math.min(1, (y - top) / (bottom - top)));
    const size = gap * (0.08 + 0.58 * (isUp ? 1 - part : part));
    for (let x = left + (row % 2) * gap * 0.5; x <= right + gap; x += gap) { ctx.moveTo(x + size, y); ctx.arc(x, y, size, 0, FULL); }
  }
  ctx.fill();
  ctx.restore();
}

/** One shape in one ink, flat or in dots. */
function print(ctx, poster, ink, inks, addPath, box = null, isUp = false) {
  ctx.save();
  ctx.translate(...poster.slips[ink]);
  if (box) halftone(ctx, addPath, inks[ink], box, poster.dots, isUp);
  else { ctx.fillStyle = inks[ink]; ctx.beginPath(); addPath(); ctx.fill(); }
  ctx.restore();
}

const PRINTS = {
  suns(ctx, song, poster, inks) {
    [[0, 250, 330], [1, 236, 300], [2, 220, 270]].forEach(([ink, size, away], i) => {
      const a = poster.turn + (i / 3) * FULL;
      const [x, y] = [400 + Math.cos(a) * away * 0.52, 430 + Math.sin(a) * away * 0.62];
      const r = Math.min(890 - y, size * (0.86 + 0.34 * song.loud((i + 0.5) / 3))); // never into the title
      const circle = () => ctx.arc(x, y, r, 0, FULL);
      print(ctx, poster, ink, inks, circle, i === 1 ? [x - r, y - r, x + r, y + r] : null, poster.side > 0);
    });
    print(ctx, poster, 1, inks, () => { for (let k = 0; k < 7; k += 1) ctx.rect(0, 742 + k * 22, W, 13 - k * 1.6); });
  },
  tiles(ctx, song, poster, inks) {
    const size = 172;
    partsOf(song, 20).forEach(({ loud }, i) => {
      const [turn, form, ink] = poster.tiles[i];
      const [x, y] = [56 + (i % 4) * size, 56 + Math.floor(i / 4) * size];
      const [cx, cy] = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]][turn];
      const box = [x, y, x + size, y + size];
      const start = (turn * Math.PI) / 2;
      const quarter = (r) => () => { ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, start, start + Math.PI / 2); };
      if (form === 0) { print(ctx, poster, (ink + 1) % 3, inks, () => ctx.rect(x, y, size, size), box, turn > 1); print(ctx, poster, ink, inks, quarter(size)); }
      if (form === 1) print(ctx, poster, ink, inks, () => { ctx.arc(x + size / 2, y + size / 2, size * (0.26 + 0.24 * loud), 0, FULL); });
      if (form === 2) { print(ctx, poster, ink, inks, () => ctx.rect(x, y, size, size)); print(ctx, poster, (ink + 1) % 3, inks, quarter(size * (0.5 + 0.5 * loud))); }
      if (form === 3) { print(ctx, poster, ink, inks, quarter(size)); print(ctx, poster, (ink + 2) % 3, inks, quarter(size * 0.5)); }
    });
  },
  arches(ctx, song, poster, inks) {
    const count = poster.count;
    const x = 400 + poster.side * 70;
    partsOf(song, count).forEach(({ loud }, i) => {
      const [outer, thick] = [380 - i * (330 / count), (330 / count) * (0.42 + 0.5 * loud)];
      const arch = () => {
        ctx.arc(x, 470, outer, Math.PI, 0); ctx.lineTo(x + outer, 850); ctx.lineTo(x + outer - thick, 850);
        ctx.arc(x, 470, outer - thick, 0, Math.PI, true); ctx.lineTo(x - outer + thick, 850); ctx.lineTo(x - outer, 850); ctx.closePath();
      };
      print(ctx, poster, i % 3, inks, arch, i % 3 === 1 ? [x - outer, 90, x + outer, 850] : null, true);
    });
    const sun = [400 - poster.side * 230, 250, 170];
    print(ctx, poster, 2, inks, () => ctx.arc(...sun, 0, FULL));
  },
  bars(ctx, song, poster, inks) {
    const count = poster.count + 3;
    const wide = W / count;
    const [x, y, r] = [400 + poster.side * 130, 360, 250];
    print(ctx, poster, 0, inks, () => ctx.arc(x, y, r, 0, FULL), [x - r, y - r, x + r, y + r]);
    partsOf(song, count).forEach(({ loud }, i) => {
      const tall = 180 + 560 * loud * (0.55 + 0.45 * Math.sin(i * 1.7 + poster.turn) ** 2);
      print(ctx, poster, 1 + (i % 2), inks, () => ctx.rect(i * wide, 880 - tall, wide * (i % 2 ? 1 : 0.62), tall));
    });
  },
  /** Seigaiha, the Japanese wave pattern: rows of half rings. */
  scales(ctx, song, poster, inks) {
    const across = poster.count > 6 ? 5 : 4;
    const r = W / across / 2;
    const rows = Math.ceil(900 / r) + 1;
    ctx.beginPath();
    ctx.rect(0, 0, W, 890);
    ctx.clip();
    const parts = partsOf(song, rows);
    for (let row = 0; row < rows; row += 1) for (let i = -1; i <= across; i += 1) {
      const [x, y] = [(i * 2 + 1 + (row % 2)) * r, row * r + r * 0.6];
      const wide = 0.09 + 0.09 * parts[row].loud;
      ctx.save(); // each row covers the one behind it
      ctx.globalCompositeOperation = 'source-over';
      disc(ctx, x, y, r, poster.paper);
      ctx.restore();
      [1, 0.74, 0.48, 0.22].forEach((size, k) => print(ctx, { ...poster, slips: poster.slips.map(([dx, dy]) => [dx * 0.4, dy * 0.4]) }, (row + (k > 1 ? 1 : 0) + poster.tiles[row % 24][2]) % 3, inks, () => {
        ctx.arc(x, y, r * size * 0.97, 0, FULL);
        if (k < 3) ctx.arc(x, y, r * Math.max(0.05, size * 0.97 - wide), 0, FULL, true);
      }));
    }
  },
  /** Smooth stones on each other, large ones for loud parts. */
  stones(ctx, song, poster, inks) {
    const count = poster.count - 1;
    let y = 880;
    const sizes = partsOf(song, count).map(({ loud }, i) => (1 - i / (count + 3)) * (0.7 + 0.5 * loud));
    const scale = 830 / sizes.reduce((sum, value) => sum + value, 0);
    sizes.forEach((size, i) => {
      const tall = size * scale;
      const wide = Math.min(350, tall * (0.95 + 0.6 * (poster.tiles[i][0] / 3)));
      const x = 400 + (poster.tiles[i][1] - 1.5) * 34;
      const middle = y - tall / 2;
      print(ctx, poster, i % 3, inks, () => ctx.ellipse(x, middle, wide, tall * 0.56, (poster.tiles[i][0] - 1.5) * 0.06, 0, FULL), i % 3 === 1 ? [x - wide, y - tall * 1.1, x + wide, y + 10] : null, poster.side > 0);
      y -= tall;
    });
  },
  /** A moon over slanted light. */
  moonrise(ctx, song, poster, inks) {
    const x = 400 + poster.side * 110;
    print(ctx, poster, 0, inks, () => ctx.arc(x, 330, 230, 0, FULL));
    print(ctx, poster, 1, inks, () => { ctx.arc(x - poster.side * 90, 290, 190, 0, FULL); }, [0, 100, W, 480], true);
    partsOf(song, 9).forEach(({ loud }, i) => {
      const [left, wide] = [-420 + i * 150, 34 + 84 * loud];
      const lean = poster.side * 330;
      const start = lean > 0 ? left : left + 420;
      print(ctx, poster, 1 + (i % 2), inks, () => { ctx.moveTo(start + lean, 470); ctx.lineTo(start + lean + wide, 470); ctx.lineTo(start + wide, 890); ctx.lineTo(start, 890); ctx.closePath(); });
    });
  },
  petals(ctx, song, poster, inks) {
    const count = poster.count + 2;
    partsOf(song, count).forEach(({ loud }, i) => {
      const a = poster.turn + (i / count) * FULL;
      const [long, half] = [250 + 150 * loud, 1.5 / count + 0.12];
      const at = (r, angle) => [400 + Math.cos(angle) * r, 465 + Math.sin(angle) * r];
      const petal = () => { ctx.moveTo(400, 465); ctx.quadraticCurveTo(...at(long * 0.82, a - half * 1.7), ...at(long, a)); ctx.quadraticCurveTo(...at(long * 0.82, a + half * 1.7), 400, 465); };
      print(ctx, poster, i % 3, inks, petal, i % 3 === 2 ? [0, 60, W, 870] : null);
    });
    print(ctx, poster, 1, inks, () => ctx.arc(400, 465, 74, 0, FULL));
  },
};

function draw(ctx, song, poster, detail) {
  paint(ctx, poster.paper);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  PRINTS[poster.kind](ctx, song, poster, inksOf(song));
  ctx.restore();
  specks(ctx, numbers(poster.grain), // the bare paper that shows through the ink
    Math.round(5200 * Math.min(1, detail)), poster.paper, 2);
}

function words(song, { kind, slips }) {
  const [, second] = inksOf(song);
  const look = { ink: groundOf(song, 'cream').ink, soft: '#4c4154' };
  const twice = { shadow: { dx: 5 + Math.abs(slips[1][0]) * 0.4, dy: 4, color: second } }; // the title printed twice, not quite in place
  if (kind === 'arches' || kind === 'suns') return foot(look, twice);
  return kind === 'petals' ? bill(look, twice) : foot(look, twice);
}

export default { layouts: KINDS.length, plan, draw, words, centre: () => 450 };
