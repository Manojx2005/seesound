// How well the score check follows a guitar as it is really played: node eval/score_guitar.mjs [clean|phone]
// Strings ring on until they are plucked again, the tuning is a little off, and the tune is played where a guitarist reads
// it (an octave below the page), as well as where the page says.
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { pickGuitar } from '../src/sound/eval/pluckedStrings.js';
import { createFollower } from '../src/score/follower.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { placeNotes } from '../src/learn/shapes.js';

const RATE = 48000;
const TUNES = {
  twinkle: [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60],
  scale: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60],
  arpeggio: [60, 64, 67, 72, 67, 64, 57, 60, 64, 69, 64, 60, 55, 59, 62, 67, 62, 59],
  leaps: [64, 72, 60, 76, 67, 55, 71, 62, 74, 57, 65, 72],
};
const WRONG_BY = [1, -1, 2, -2, 3, 5, 7];
const asked = process.argv[2];

function listen(wanted, played, { isPhone, gap, detune }) {
  const follower = createFollower(wanted.map((midi) => ({ notes: [{ midi }] })));
  const picks = played.map((midi, i) => ({ at: 0.3 + i * gap, midi: midi + detune, string: placeNotes([midi])[0].string }));
  const clean = pickGuitar(picks, RATE);
  for (const frame of createPitchFrames(RATE).push(isPhone ? CHEAP_PHONE.apply(clean, RATE) : clean)) follower.hear(frame);
  const view = follower.get();
  return { reached: view.isDone ? wanted.length : view.index, missed: view.missed.length };
}

for (const isPhone of [false, true].filter((value) => !asked || (asked === 'phone') === value)) {
  for (const [name, tune] of Object.entries(TUNES)) {
    const row = [0, -12].flatMap((by) => [0.6, 0.35].map((gap) => {
      const { reached, missed } = listen(tune, tune.map((midi) => midi + by), { isPhone, gap, detune: -0.12 });
      return `${by ? 'octave down' : 'as written'} ${gap}s ${reached}/${tune.length} false ${missed}`;
    }));
    const odd = [];
    let passed = 0; let total = 0;
    for (const by of WRONG_BY) for (const down of [0, -12]) {
      const wanted = [tune[0], tune[3]];
      total += 1;
      if (listen(wanted, [wanted[0] + down, wanted[1] + down + by], { isPhone, gap: 0.8, detune: -0.12 }).reached > 1) { passed += 1; odd.push(`${down ? 'low' : ''}${by > 0 ? '+' : ''}${by}`); }
    }
    console.log(isPhone ? 'phone' : 'clean', name.padEnd(9), row.join(' | '), `| wrong notes let through ${passed}/${total}`, odd.join(' '));
  }
}
