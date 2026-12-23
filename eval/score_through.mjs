// How fairly a whole performance is marked, on generated playing: node eval/score_through.mjs [clean|phone] [timbre] [low]. low: played an octave below the page, as a guitar does
// Each tune is played at a wandering speed, after 6 s of quiet and with a pause of 5 s, once without a mistake and once with about 15 in 100 steps wrong or left out.
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { TIMBRES, playNotes } from '../src/sound/eval/playedNotes.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { createPlayThrough, scoreOf } from '../src/score/playThrough.js';
import { sampleScore } from '../src/score/sampleScore.js';

const RATE = 48000;
const SUITE = [43, 50, 59, 57, 59, 50, 59, 50, 43, 52, 60, 59, 60, 52, 60, 52, 43, 54, 60, 59, 60, 54, 60, 54, 43, 55, 59, 57, 59, 55, 59, 55];
const TUNES = { star: sampleScore('').parts[0].steps.map(({ notes }) => notes.map(({ midi }) => midi)), suite: SUITE.map((midi) => [midi]) };
const IS_LOW = process.argv.includes('low');
const PAUSE_AFTER = 15; // a rest of 5 s, or a page turned
const WRONG_BY = [1, -1, 2, -2, 3];

function perform(notes, plan, timbre, isPhone, random) {
  let at = 6; // the player gets ready: a phone turns the room up meanwhile
  let tempo = 1;
  const played = notes.flatMap((midis, i) => {
    tempo = Math.min(1.35, Math.max(0.75, tempo + (random() - 0.5) * 0.12));
    if (plan[i] === 'out') return [];
    const by = plan[i] === 'wrong' ? WRONG_BY[Math.floor(random() * WRONG_BY.length)] : 0;
    const note = { at, length: 0.46 * tempo, midis: midis.map((midi, k) => midi + (k ? 0 : by) - (IS_LOW ? 12 : 0)) };
    at += 0.5 * tempo + (i === PAUSE_AFTER ? 5 : 0);
    return [note];
  });
  const clean = playNotes(played, RATE, timbre);
  const padded = new Float32Array(clean.length + RATE * 5);
  padded.set(clean);
  const sound = isPhone ? CHEAP_PHONE.apply(padded, RATE) : padded;
  const run = createPlayThrough(notes.map((midis) => ({ notes: midis.map((midi) => ({ midi })) })));
  const frames = createPitchFrames(RATE);
  for (let from = 0; from < sound.length; from += 2048) frames.push(sound.subarray(from, from + 2048)).forEach(run.hear);
  const hasEnded = run.get().isDone;
  run.finish();
  return { missed: run.get().missed, hasEnded };
}

const asked = process.argv.slice(2);
const pick = (all) => (all.some((name) => asked.includes(name)) ? all.filter((name) => asked.includes(name)) : all);
for (const condition of pick(['clean', 'phone'])) {
  for (const timbre of pick(Object.keys(TIMBRES))) {
    const row = Object.entries(TUNES).map(([name, notes]) => {
      let seed = 11;
      const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
      const perfect = perform(notes, notes.map(() => 'right'), timbre, condition === 'phone', random);
      const plan = notes.map((_, i) => (i > 0 && random() < 0.15 ? (random() < 0.7 ? 'wrong' : 'out') : 'right'));
      const flawed = perform(notes, plan, timbre, condition === 'phone', random);
      const mistakes = plan.flatMap((kind, i) => (kind === 'right' ? [] : [i]));
      const found = mistakes.filter((i) => flawed.missed.includes(i)).length;
      return `${name}: perfect ${scoreOf(notes.length, perfect.missed.length)}${perfect.hasEnded ? '' : ' (no end)'}, true ${scoreOf(notes.length, mistakes.length)} given ${scoreOf(notes.length, flawed.missed.length)}, mistakes found ${found}/${mistakes.length}`;
    });
    console.log(condition, timbre.padEnd(6), row.join(' | '));
  }
}
