// How practice hears strummed chords: node eval/score_strum.mjs [clean|phone] [seconds between strums]. A right strum should move
// one note on, a wrong one none.
import { chordPitchClasses, easyShape, guitarShape, soundingNotes } from '../src/learn/shapes.js';
import { barChords } from '../src/score/barChords.js';
import { createFollower } from '../src/score/follower.js';
import { createPlayThrough } from '../src/score/playThrough.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { sampleScore } from '../src/score/sampleScore.js';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { strumGuitar } from '../src/sound/eval/pluckedStrings.js';

const RATE = 48000;
const COUNT = 12;
const [part] = sampleScore('').parts;
const { chords } = barChords(part.steps, part.measures);
const steps = part.steps.slice(0, COUNT + 6).map((step) => {
  const chord = chords.findLast(({ beat }) => beat <= step.beat).chord;
  return { ...step, chord: chordPitchClasses(chord), easy: soundingNotes(easyShape(chord).frets), shape: soundingNotes(guitarShape(chord).frets) };
});
const shape = (root, quality) => soundingNotes(guitarShape({ root, quality }).frets);
const WRONG = [shape(7, 'major'), shape(9, 'minor'), shape(2, 'major'), shape(4, 'minor'), shape(9, 'major'), shape(4, 'major'), shape(2, 'minor')];
const isRightChord = (midis, step) => new Set([...midis.map((m) => m % 12), ...step.chord]).size === 3;

const HOW = {
  right: (step) => step.shape,
  'right, scraping': (step) => step.shape,
  'thin strings only': (step) => step.shape.slice(-4),
  'slow sweep': (step) => step.shape,
  'easy shapes': (step) => step.easy,
  'the note alone': (step) => step.notes.map(({ midi }) => midi),
};
const isPhone = process.argv[2] === 'phone';
const gap = Number(process.argv[3] ?? 1.2);

function hear(follower, strums, sweep) {
  const sound = strumGuitar(strums, RATE, { sweep });
  const frames = createPitchFrames(RATE);
  const moves = strums.map(() => 0);
  const named = new Set();
  for (const frame of frames.push(isPhone ? CHEAP_PHONE.apply(sound, RATE) : sound)) {
    const before = follower.get().index;
    follower.hear(frame);
    const strum = strums.findLastIndex(({ at }) => at <= frame.time);
    if (strum >= 0) moves[strum] += follower.get().index - before;
    if (follower.get().heardChord) named.add(follower.get().heardChord.root + follower.get().heardChord.quality);
  }
  return { moves, named };
}
for (const [name, play] of Object.entries(HOW)) {
  const strums = steps.slice(0, COUNT).map((step, i) => ({ at: 0.5 + i * gap, midis: play(step), isUp: i % 2 === 1, scrape: name.includes('scraping') }));
  const follower = createFollower(steps);
  const { moves } = hear(follower, strums, name === 'slow sweep' ? 0.03 : 0.012);
  console.log(isPhone ? 'phone' : 'clean', `${gap}s`, name.padEnd(18), 'notes moved by each strum:', moves.join(' '), 'marked wrong', follower.get().missed.length);
}
let let_ = 0; let total = 0; const which = [];
for (const at of [0, 2, 4, 10]) {
  for (const midis of WRONG) {
    if (isRightChord(midis, steps[at])) continue;
    const follower = createFollower(steps);
    if (at) follower.jump(at);
    const { moves, named } = hear(follower, [{ at: 0.5, midis }, { at: 0.5 + gap, midis }], 0.012);
    total += 1;
    if (moves.some((n) => n > 0)) { let_ += 1; which.push(`${steps[at].chord}<-${midis}`); }
  }
}
console.log(isPhone ? 'phone' : 'clean', `${gap}s`, `wrong chords let through ${let_}/${total}`, which.slice(0, 6).join(' | '));

// Every easy shape, strummed when it is the chord to play, and when the chord a fifth above it is.
const missed = { major: [], minor: [] };
const passed = { major: [], minor: [] };
for (const quality of ['major', 'minor']) {
  for (let root = 0; root < 12; root += 1) {
    const midis = soundingNotes(easyShape({ root, quality }).frets);
    for (const [list, other] of [[missed, 0], [passed, 7]]) {
      const chord = chordPitchClasses({ root: (root + other) % 12, quality });
      const follower = createFollower([0, 1, 2].map(() => ({ notes: [{ midi: 60 + chord[0] }], chord })));
      const { moves } = hear(follower, [{ at: 0.5, midis }], 0.012);
      if ((moves[0] > 0) === (other > 0)) list[quality].push(root);
    }
  }
}
console.log(isPhone ? 'phone' : 'clean', `easy shapes not taken as right: major ${missed.major.join(' ') || 'none'}, minor ${missed.minor.join(' ') || 'none'}; taken for the chord a fifth up: major ${passed.major.join(' ') || 'none'}, minor ${passed.minor.join(' ') || 'none'}`);

// Played through to a mark: every chord right, and with every fourth one wrong.
for (const share of [0, 4]) {
  const run = createPlayThrough(steps);
  const strums = steps.map((step, i) => ({ at: 0.5 + i * gap, midis: share && i % share === 2 ? WRONG.find((midis) => !isRightChord(midis, step)) : step.shape, isUp: i % 2 === 1 }));
  const sound = strumGuitar(strums, RATE);
  createPitchFrames(RATE).push(isPhone ? CHEAP_PHONE.apply(sound, RATE) : sound).forEach(run.hear);
  run.finish();
  const wrong = steps.flatMap((_, i) => (share && i % share === 2 ? [i] : []));
  const { missed } = run.get();
  console.log(isPhone ? 'phone' : 'clean', `${gap}s`, `through: ${wrong.length} of ${steps.length} wrong, marked ${missed.length}, of them truly wrong ${missed.filter((i) => wrong.includes(i)).length}`);
}
