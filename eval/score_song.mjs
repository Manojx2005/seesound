// Practising a song's chords without a sheet: node eval/score_song.mjs [clean|phone] [guitar|piano|ukulele|bass|cello]. Every chord is strummed one to four times, as
// people do; the first strum of a chord should move on, the others change nothing, and a wrong chord should not move on.
import { STRINGED, playsLine } from '../src/learn/instruments.js';
import { fitSteps } from '../src/score/fitInstrument.js';
import { chordShape, easyShape, guitarShape, pianoKeys, soundingNotes, chordPitchClasses } from '../src/learn/shapes.js';
import { createFollower } from '../src/score/follower.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { createPlayThrough } from '../src/score/playThrough.js';
import { songScore } from '../src/score/songScore.js';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { playNotes } from '../src/sound/eval/playedNotes.js';
import { strumGuitar } from '../src/sound/eval/pluckedStrings.js';

const RATE = 48000;
const isPhone = process.argv[2] === 'phone';
const instrument = process.argv[3] ?? 'guitar';
const isPiano = instrument === 'piano';
const isLine = playsLine(instrument); // the root of each chord
const isBow = STRINGED[instrument]?.sound === 'bowed';
const SONGS = { 'C G Am F': '0 7 9m 5 0 7 9m 5', 'G D Em C': '7 2 4m 0 7 2 4m 0', 'Am F C G E': '9m 5 0 7 9m 5 4 9m', 'Bm G D A': '11m 7 2 9 11m 7 2 9', 'E A B7 C#m': '4 9 11 1m 4 9 11 4', 'Bb F Gm Eb': '10 5 7m 3 10 5 7m 3' };
const chordOf = (name) => ({ root: parseInt(name, 10), quality: name.endsWith('m') ? 'minor' : 'major' });
const frames = (strums) => { const sound = isPiano || isBow ? playNotes(strums.map((strum) => ({ length: 0.65, ...strum })), RATE, isBow ? 'cello' : 'piano') : strumGuitar(strums, RATE); return createPitchFrames(RATE, { isPiano, isUkulele: instrument === 'ukulele', isLine }).push(isPhone ? CHEAP_PHONE.apply(sound, RATE) : sound); };

/** The notes of a chord: strings, or the keys that are drawn, with a bass note under them when full. */
const notesOf = (kind, chord) => (instrument === 'ukulele' ? soundingNotes(chordShape(chord, instrument).frets, instrument) : isPiano ? [...(kind === 'full' ? [pianoKeys(chord)[0] - 12] : []), ...pianoKeys(chord)] : soundingNotes((kind === 'full' ? guitarShape : easyShape)(chord).frets));

for (const kind of isLine || instrument === 'ukulele' ? ['full'] : ['full', 'easy']) {
  for (const [name, text] of Object.entries(SONGS)) {
    const chords = text.split(' ').map(chordOf);
    const { parts: [part] } = songScore({ segments: chords.map((chord, i) => ({ ...chord, start: i * 2, end: i * 2 + 2 })), key: null, beatSeconds: 0.5 }, name);
    const steps = isLine ? fitSteps(part.steps, { instrument, isSong: true }).steps : part.steps.map((step, i) => ({ ...step, chord: chordPitchClasses(chords[i]) }));
    const midis = (chord) => (isLine ? [steps[chords.findIndex(({ root }) => root === chord.root)].notes[0].midi] : notesOf(kind, chord));
    const strums = chords.flatMap((chord, i) => Array.from({ length: 1 + (i % 4) }, () => ({ midis: midis(chord), of: i }))).map((strum, i) => ({ ...strum, at: 0.5 + i * 0.7, isUp: i % 2 === 1 }));
    const heard = frames(strums);
    const follower = createFollower(steps);
    const at = []; // which strum each step was passed at
    for (const frame of heard) {
      const before = follower.get().index + (follower.get().isDone ? 1 : 0);
      follower.hear(frame);
      const now = follower.get().index + (follower.get().isDone ? 1 : 0);
      for (let i = before; i < now; i += 1) at.push(strums.findLast((strum) => strum.at <= frame.time)?.of);
    }
    const onTime = at.filter((of, i) => of === i).length;
    const through = createPlayThrough(steps);
    heard.forEach(through.hear);
    through.finish();
    // Another chord of the song in place of the one wanted, three times.
    const wrong = chords.map((chord, i) => {
      const other = chords.find((item) => item.root !== chord.root && !(i && item.root === chords[i - 1].root));
      const one = createFollower(steps);
      one.jump(i);
      frames([0.5, 1.2, 1.9].map((time) => ({ at: time, midis: midis(other) }))).forEach(one.hear);
      return one.get().index !== i;
    }).filter(Boolean).length;
    console.log(isPhone ? 'phone' : 'clean', kind, name.padEnd(12), `on time ${onTime}/${steps.length}, marked wrong ${follower.get().missed.length}, through missed ${through.get().missed.length}, wrong let through ${wrong}/${steps.length}`);
  }
}
