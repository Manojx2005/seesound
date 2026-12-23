// How well the score check hears right and wrong notes, on generated playing: node eval/score_check.mjs [clean|phone] [timbre] [-v]
// Each condition and timbre takes well under a minute; run them side by side.
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';
import { TIMBRES, playNotes } from '../src/sound/eval/playedNotes.js';
import { createFollower } from '../src/score/follower.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';

const RATE = 48000;
const MELODY = [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60, 72, 71, 72, 64, 76, 74, 60, 48, 55, 52].map((m) => [m]);
const LOW = [40, 45, 43, 47, 48, 52, 50, 45, 40, 52, 57, 55].map((m) => [m]);
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60, 65], [55, 59, 62], [48, 52, 55, 60], [48, 52, 55, 60], [62, 65, 69], [55, 59, 65], [48, 64, 67, 72]];
// A cello's own range: a scale from its open C string, the start of Bach's first suite, and two strings at once.
const CELLO = [['scale', [36, 38, 40, 41, 43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69].map((m) => [m]), 0.5],
  ['suite', [43, 50, 59, 57, 59, 50, 59, 50, 43, 50, 59, 57, 59, 50, 59, 50, 43, 52, 60, 59, 60, 52, 60, 52].map((m) => [m]), 0.3], ['double stops', [[36, 43], [43, 50], [50, 57], [48, 52], [45, 53]], 0.8]];
const WRONG_BY = [1, -1, 2, -2, 12, -12, 7, 3];
const steps = (notes) => notes.map((midis) => ({ notes: midis.map((midi) => ({ midi })) }));

function run(wanted, played, timbre, isPhone, gap) {
  const follower = createFollower(steps(wanted));
  const clean = playNotes(played.map((midis, i) => ({ at: 0.3 + i * gap, length: gap * 0.92, midis })), RATE, timbre);
  const sound = isPhone ? CHEAP_PHONE.apply(clean, RATE) : clean;
  const frames = createPitchFrames(RATE);
  const log = [];
  let last = follower.get();
  for (let at = 0; at < sound.length; at += 2048) {
    for (const frame of frames.push(sound.subarray(at, at + 2048))) {
      follower.hear(frame);
      const view = follower.get();
      if (view.index !== last.index || view.isDone !== last.isDone) log.push({ step: last.index, late: frame.time - 0.3 - last.index * gap });
      last = view;
    }
  }
  return { ...last, reached: last.isDone ? wanted.length : last.index, log };
}
const verbose = process.argv.includes('-v');
const asked = process.argv.slice(2);
const pick = (all) => (all.some((name) => asked.includes(name)) ? all.filter((name) => asked.includes(name)) : all);
for (const isPhone of pick(['clean', 'phone']).map((name) => name === 'phone')) {
  for (const timbre of pick(Object.keys(TIMBRES))) {
    const row = [];
    for (const [name, notes, gap] of [['melody', MELODY, 0.5], ['fast', MELODY, 0.25], ['low', LOW, 0.5], ['chords', CHORDS, 0.8], ...(timbre === 'cello' ? CELLO : [CELLO[1]])]) {
      if (name === 'chords' && (timbre === 'cello' || timbre === 'flute' || timbre === 'voice')) continue;
      const right = run(notes, notes, timbre, isPhone, gap);
      const lates = right.log.map(({ late }) => late).sort((a, b) => a - b);
      row.push(`${name} ${right.reached}/${notes.length} false ${right.missed.length} (${(lates[lates.length >> 1] * 1000 || 0).toFixed(0)} ms)`);
      if (verbose && (right.reached < notes.length || right.missed.length)) row.push(JSON.stringify([right.index, right.missed, right.wrong]));
    }
    // One wrong note where another is wanted, then nothing: it must not pass, and should be named.
    const first = timbre === 'cello' ? 47 : 62;
    let passed = 0; let named = 0; let total = 0; const odd = [];
    for (const note of timbre === 'cello' ? [38, 43, 50, 57, 64] : [48, 55, 60, 67, 72]) {
      for (const by of WRONG_BY) {
        const result = run([[first], [note]], [[first], [note + by]], timbre, isPhone, 0.7);
        total += 1;
        if (result.reached !== 1) { passed += 1; odd.push(`${note}${by > 0 ? '+' : ''}${by}:${result.reached}`); } else if (result.wrong === note + by) named += 1;
      }
    }
    // A chord with one note a semitone off, or one left out.
    if (timbre === 'piano' || timbre === 'guitar') {
      let bad = 0; let all = 0;
      for (const chord of CHORDS.slice(0, 5)) for (let i = 0; i < chord.length; i += 1) {
        for (const by of [1, -1, null]) {
          const played = by === null ? chord.filter((_, k) => k !== i) : chord.map((m, k) => (k === i ? m + by : m));
          if (played.some((m, k) => played.indexOf(m) !== k)) continue;
          all += 1;
          if (run([[74], chord], [[74], played], timbre, isPhone, 0.8).reached !== 1) { bad += 1; odd.push(`[${chord}]${i}${by}`); }
        }
      }
      row.push(`wrong chords let through ${bad}/${all}`);
    }
    console.log(isPhone ? 'phone' : 'clean', timbre.padEnd(6), row.join(' | '), `| wrong notes let through ${passed}/${total}, named ${named}`, verbose ? odd.join(' ') : '');
  }
}
