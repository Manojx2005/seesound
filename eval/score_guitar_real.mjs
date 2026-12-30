// How well sheet music practice follows a real guitar: node eval/score_guitar_real.mjs <folder with audio/ and labels/ of
// GuitarSet's solo takes> [--players 01,02] [--phone] [--limit n]
// The notes that were played, with their times, serve as the sheet. The recordings are not in git (data/progressions/SOURCES.md).
//   heard: right notes that moved the practice on in time (a second, or until the next note has begun). blamed: right notes answered with "wrong note".
//   passed wrong: the sheet asks for another note than the one played, and the practice moves on all the same.
//   marks: play-through's score for these faultless performances, 100 being right.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { decode } from '../scripts/chord-features.mjs';
import { runPool } from '../scripts/chord-model/pool.mjs';
import { createFollower } from '../src/score/follower.js';
import { createPitchFrames } from '../src/score/pitchFrames.js';
import { createPlayThrough, scoreOf } from '../src/score/playThrough.js';
import { CHEAP_PHONE } from '../src/sound/eval/degrade.js';

const RATE = 48000;
const TOGETHER = 0.05; // seconds: notes this close are one step
const LATE = 1;
const EARLY = 0.12; // the window sees a note a little before its labelled start
const WRONG_EVERY = 6;
const WRONG_BY = [1, -1, 2, -2, 3, -3, 5];
const SLOW = 0.3; // seconds to the next note: a learner's speed

/** The played notes as steps with their times. */
export function stepsOfTake(jams) {
  const notes = jams.annotations.filter(({ namespace }) => namespace === 'note_midi').flatMap(({ data }) => data)
    .map(({ time, duration, value }) => ({ time, end: time + duration, midi: Math.round(value) })).sort((a, b) => a.time - b.time);
  const steps = [];
  for (const note of notes) {
    const last = steps.at(-1);
    if (last && note.time - last.time < TOGETHER) { if (!last.notes.some(({ midi }) => midi === note.midi)) last.notes.push({ midi: note.midi }); } else steps.push({ time: note.time, notes: [{ midi: note.midi }] });
  }
  return steps;
}

/**
 * Follows a take. A step not heard in time is given up and the practice goes on at the next note still to come, so one
 * hard note does not hide the rest: what was played meanwhile stays 'untested'.
 */
function follow(steps, frames) {
  const follower = createFollower(steps);
  const result = steps.map(() => 'untested');
  const patience = steps.map((step, i) => Math.min(step.time + LATE, Math.max(step.time + 0.35, (steps[i + 1]?.time ?? Infinity) + 0.25)));
  let blamed = null;
  for (const frame of frames) {
    const { index, isDone } = follower.get();
    if (isDone) break;
    if (frame.time > patience[index]) {
      result[index] = blamed === index ? 'blamed' : 'late';
      const next = steps.findIndex(({ time }, i) => i > index && time > frame.time - 0.05);
      if (next < 0) break;
      follower.jump(next);
    }
    const at = follower.get().index;
    follower.hear(frame);
    const view = follower.get();
    if (view.wrong !== null && view.index === at && frame.time > steps[at].time + 0.1) blamed = at;
    const reached = view.isDone ? steps.length : view.index;
    for (let i = at; i < reached; i += 1) result[i] = frame.time < steps[i].time - EARLY ? 'early' : blamed === i ? 'blamed' : 'heard';
  }
  return result;
}

export function runTask({ audio, label, isPhone }) {
  const steps = stepsOfTake(JSON.parse(readFileSync(label, 'utf8').replace(/:\s*NaN/g, ': null')));
  const clean = decode(audio, RATE);
  const sound = isPhone ? CHEAP_PHONE.apply(clean, RATE) : clean;
  const reader = createPitchFrames(RATE);
  const frames = [];
  for (let at = 0; at < sound.length; at += 2048) frames.push(...reader.push(sound.subarray(at, at + 2048)));
  const right = follow(steps, frames);
  const wrongFor = (i) => steps[i].notes[0].midi + WRONG_BY[(i * 5) % WRONG_BY.length];
  // Not where that letter is played close by: then moving on is right.
  const isWrong = (i) => i % WRONG_EVERY === 3 && steps[i].notes.length === 1 && !steps.some(({ time, notes }, k) => Math.abs(k - i) <= 2 || Math.abs(time - steps[i].time) < 1.5 ? notes.some(({ midi }) => (midi - wrongFor(i)) % 12 === 0) : false);
  const altered = steps.map((step, i) => (isWrong(i) ? { ...step, notes: [{ midi: wrongFor(i) }] } : step));
  const tricked = follow(altered, frames);
  const through = createPlayThrough(steps.map(({ notes }) => ({ notes })));
  frames.forEach(through.hear);
  through.finish();
  return { rows: steps.map((step, i) => ({ take: label, i, time: step.time, gap: (steps[i + 1]?.time ?? Infinity) - step.time, size: step.notes.length, midi: step.notes[0].midi, right: right[i], tricked: isWrong(i) ? tricked[i] : null,
    by: isWrong(i) ? altered[i].notes[0].midi - step.notes[0].midi : null })), mark: scoreOf(steps.length, through.get().missed.length) };
}

if (isMainThread && process.argv[1]?.endsWith('score_guitar_real.mjs')) {
  const { values, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { players: { type: 'string' }, phone: { type: 'boolean' }, limit: { type: 'string' }, json: { type: 'string' } } });
  const labels = readdirSync(join(folder, 'labels'), { recursive: true }).filter((name) => name.endsWith('_solo.jams') && (!values.players || values.players.split(',').includes(name.slice(0, 2))));
  const audio = new Map(readdirSync(join(folder, 'audio'), { recursive: true }).map((name) => [name.split(/[\\/]/).at(-1), name]));
  const tasks = labels.slice(0, Number(values.limit ?? labels.length)).map((name) => ({ label: join(folder, 'labels', name), audio: join(folder, 'audio', audio.get(name.replace('.jams', '_mic.wav'))), isPhone: Boolean(values.phone) }));
  const results = await runPool(import.meta.url, tasks, { workers: 8 });
  const rows = results.flatMap(({ rows: list }) => list);
  const share = (list, ...kinds) => `${(100 * list.filter((kind) => kinds.includes(kind)).length / Math.max(1, list.length)).toFixed(1)}%`;
  const print = (name, some) => {
    const right = some.map((row) => row.right).filter((kind) => kind !== 'untested');
    const wrong = some.flatMap(({ tricked }) => tricked ?? []).filter((kind) => kind !== 'untested');
    console.log(name.padEnd(22), `${right.length} notes  heard ${share(right, 'heard', 'early')}  blamed ${share(right, 'blamed')}  late ${share(right, 'late')}  early ${share(right, 'early')}  | passed wrong ${share(wrong, 'heard', 'early')} of ${wrong.length}`);
  };
  if (values.json) writeFileSync(values.json, JSON.stringify(rows));
  const singles = rows.filter(({ size }) => size === 1);
  console.log(values.phone ? 'cheap phone' : 'clean', `${results.length} takes`);
  print('all', rows);
  print('one note, slow', singles.filter(({ gap }) => gap >= SLOW));
  print('one note, quick', singles.filter(({ gap }) => gap < SLOW));
  print('low, below E3', singles.filter(({ midi, gap }) => midi < 52 && gap >= SLOW));
  print('high, from E5', singles.filter(({ midi, gap }) => midi >= 76 && gap >= SLOW));
  print('several notes', rows.filter(({ size }) => size > 1));
  console.log('play-through marks, mean', (results.reduce((sum, { mark }) => sum + mark, 0) / results.length).toFixed(1), 'lowest', Math.min(...results.map(({ mark }) => mark)));
}
