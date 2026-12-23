// The song so far, as the looks without ribbons draw it: a beat count that flows on evenly, and the colours heard on
// each beat. A beat keeps the colours it was born with. Pure apart from the arrays it reuses.
import { noteColor } from '../../harmony/palette.js';
import { chordVoicing } from '../../visual/stageLight.js';
import { MELODY } from '../melody.js';

/** Beats remembered. A power of two: the shader reads them from a repeating texture. */
export const HISTORY = 64;
/** Rows of that texture: the chord's root; the melody (its height in alpha); the colour of the land. */
export const ROWS = 4;
const FREE_BPM = 96; // until a tempo is heard
const [MIN_BPM, MAX_BPM] = [45, 190];
const LEAN = 0.3; // how much faster or slower the count may run to meet a heard beat: never back, never a jump
const LONGEST_STEP_MS = 100;
const EASE_MS = 300; // starting and stopping

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const heightOf = (midi) => Math.min(1, Math.max(0, (midi - MELODY.minMidi) / (MELODY.maxMidi - MELODY.minMidi)));

export function createSongGrowth() {
  const history = new Uint8Array(HISTORY * ROWS * 4);
  let count = 0;
  let owed = 0; // beats the count still has to gain (or lose) to meet the last heard beat
  let perMs = FREE_BPM / 60_000;
  let speed = 0; // 0 = held, 1 = in time
  let last = null;
  let version = 0;
  let isStarted = false;
  let notes = chordVoicing({ root: 0, quality: 'major' }).map(({ pc }) => pc);
  let lead = null;

  function write(beat) {
    const column = ((beat % HISTORY) + HISTORY) % HISTORY;
    const put = (row, color, alpha = 255) => history.set([...color, alpha], (row * HISTORY + column) * 4);
    const root = rgb(noteColor(notes[0]));
    const sung = lead ? rgb(noteColor(lead.pc)) : rgb(noteColor(notes[(beat & 1) + 1] ?? notes[0]));
    put(0, root);
    put(1, sung, Math.round(255 * (lead ? heightOf(lead.midi) : 0.35)));
    put(2, (beat >> 1) & 1 ? rgb(noteColor(notes[1] ?? notes[0])) : root);
    version += 1;
  }

  /** What sounds now. The first chord also colours the land that was there before the song. */
  function hear(chord, melody) {
    if (chord) notes = chordVoicing(chord).map(({ pc }) => pc);
    lead = melody ?? null;
    if (!isStarted && chord) {
      isStarted = true;
      for (let beat = Math.floor(count) - HISTORY + 1; beat <= Math.floor(count); beat += 1) write(beat);
    }
  }

  /** A beat that was heard, or is about to land (`at` on the clock of `step`). */
  function beat(at, bpm, now) {
    if (Number.isFinite(bpm) && bpm > 0) perMs = Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) / 60_000;
    if (!Number.isFinite(at)) return;
    const there = count + (at - now) * perMs;
    owed = Math.round(there) - there;
  }

  /** Moves on to `now`; while the music pauses the count eases to a stop and holds. */
  function step(now, isPlaying) {
    const dt = last === null ? 0 : Math.min(LONGEST_STEP_MS, Math.max(0, now - last));
    last = now;
    speed += ((isPlaying ? 1 : 0) - speed) * (1 - Math.exp(-dt / EASE_MS));
    if (!isPlaying && speed < 0.01) speed = 0;
    const plain = dt * perMs * speed;
    const lean = Math.min(LEAN * plain, Math.max(-LEAN * plain, owed));
    owed -= lean;
    const before = Math.floor(count);
    count += plain + lean;
    for (let b = before + 1; b <= Math.floor(count); b += 1) write(b);
    return count;
  }

  /** A new song: the flower starts again from a bud. */
  function reset() {
    count = 0;
    owed = 0;
    isStarted = false;
    lead = null;
    write(0);
  }
  reset();
  return { history, hear, beat, step, reset, get count() { return count; }, get version() { return version; } };
}
