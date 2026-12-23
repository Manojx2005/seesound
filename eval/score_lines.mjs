// How well each instrument is followed in its own range: node eval/score_lines.mjs [clean|phone] [instrument]. Generated notes, a few seconds each.
// right: a scale over the first position and a tune with leaps and repeated notes. wrong: another note where one is wanted, which must not pass.
import { STRINGED } from '../src/learn/instruments.js';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { playNotes } from '../src/sound/eval/playedNotes.js';
import { createFollower } from '../src/score/follower.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';

const RATE = 48000;
const GAP = 0.5;
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const TUNE = [0, 0, 7, 7, 9, 9, 7, 5, 5, 4, 4, 2, 2, 0, 12, 7, 4, 0, 11, 12];
const WRONG_BY = [1, -1, 2, -2, 5, 7];

let isLine = false;
function hear(wanted, played, sound, isPhone) {
  const follower = createFollower(wanted.map((midi) => ({ notes: [{ midi }] })));
  const clean = playNotes(played.map((midi, i) => ({ at: 0.3 + i * GAP, length: GAP * 0.9, midis: [midi] })), RATE, sound === 'bowed' ? 'cello' : 'guitar');
  const heard = isPhone ? CHEAP_PHONE.apply(clean, RATE) : clean;
  const frames = createPitchFrames(RATE, { isLine });
  for (let at = 0; at < heard.length; at += 2048) frames.push(heard.subarray(at, at + 2048)).forEach(follower.hear);
  const { isDone, index, missed } = follower.get();
  return { reached: isDone ? wanted.length : index, missed };
}

const asked = process.argv.slice(2);
const pick = (all) => (all.some((name) => asked.includes(name)) ? all.filter((name) => asked.includes(name)) : all);
for (const condition of pick(['clean', 'phone'])) for (const id of pick(Object.keys(STRINGED))) {
  const { tuning, span, sound, plays } = STRINGED[id];
  const [low, high] = [Math.min(...tuning), Math.max(...tuning) + span];
  const isPhone = condition === 'phone';
  isLine = plays === 'line';
  const scale = Array.from({ length: high - low + 1 }, (_, i) => low + i).filter((midi) => SCALE.includes((midi - low) % 12));
  const tune = TUNE.map((step) => low + step);
  const rows = Object.entries({ scale, 'low tune': tune }).map(([name, notes]) => { const { reached, missed } = hear(notes, notes, sound, isPhone); return `${name} ${reached}/${notes.length}, wrongly marked ${missed.length}${missed.length ? ` (${missed.map((i) => notes[i])})` : ''}`; });
  const wrong = [low + 3, low + 8, low + 15].flatMap((note) => WRONG_BY.map((by) => hear([low + 12, note], [low + 12, note + by], sound, isPhone).reached));
  console.log(condition, id.padEnd(10), `${low}-${high}`, rows.join(' | '), `| wrong let through ${wrong.filter((reached) => reached !== 1).length}/${wrong.length}`);
}
