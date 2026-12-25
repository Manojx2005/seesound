// Is the right family's colour on the screen? The best guess alone against the glow of likely families (src/genre/blend.js), on
// the 100 genre test clips. Reads the scores saved in eval/reports/genre_per_clip.csv: node eval/genre_blend.mjs
import { readFileSync } from 'node:fs';
import { BLEND, likelyFamilies } from '../src/genre/blend.js';
import { FAMILIES } from '../src/genre/taxonomy.js';

const [head, ...lines] = readFileSync(new URL('./reports/genre_per_clip.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).map((line) => line.split(','));
const clips = lines.map((line) => Object.fromEntries(head.map((name, i) => [name, line[i]])));
for (const share of [1, 0.7, 0.5, BLEND.share, 0.2]) {
  const shown = clips.map((clip) => ({ right: clip.true_family, ids: likelyFamilies(FAMILIES.map(({ id, color }) => ({ id, color, score: Number(clip[`fam_${id}`]) })).sort((a, b) => b.score - a.score), { ...BLEND, share }).map(({ id }) => id) }));
  const count = (test) => shown.filter(test).length;
  console.log(`guesses from ${share} of the best: right colour shown for ${count(({ right, ids }) => ids.includes(right))} of ${clips.length}; one colour ${count(({ ids }) => ids.length === 1)}, two ${count(({ ids }) => ids.length === 2)}, three ${count(({ ids }) => ids.length === 3)}`);
}
