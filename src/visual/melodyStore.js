// The melody note sounding now, kept outside React like the input level: only the ribbons' canvas reads it.
import { MELODY, estimateMelody, initialMelodyState, nextMelody } from '../ar/melody.js';
import { createRingBuffer } from '../audio/ringBuffer.js';

const STALE_MS = 600; // no sound has arrived for this long: the source stopped

/**
 * push(chunk, { sampleRate, run }) reads the note about seven times a second (about 3 ms each); a new run starts afresh.
 * get(): { midi, pc, octave, … } or null, the same object for as long as the note lasts.
 */
export function createMelodyStore(clock = () => performance.now()) {
  let source = {};
  let ring = null;
  let state = initialMelodyState;
  let heardMs = 0;
  let readMs = 0;
  let pushedAt = -Infinity;
  let note = null;

  function restart(next) {
    ring = createRingBuffer(Math.ceil(next.sampleRate * MELODY.windowSeconds));
    source = next;
    state = initialMelodyState;
    heardMs = readMs = 0;
    note = null;
  }

  return {
    push(chunk, { sampleRate, run }) {
      if (run !== source.run || sampleRate !== source.sampleRate) restart({ run, sampleRate });
      pushedAt = clock();
      ring.push(chunk);
      heardMs += chunk.length * 1000 / sampleRate;
      if (heardMs - readMs < MELODY.everyMs) return;
      readMs = heardMs;
      state = nextMelody(state, estimateMelody(ring.latest(ring.size), sampleRate), heardMs);
      if (state.current?.midi !== note?.midi) note = state.current;
    },
    get: () => (clock() - pushedAt > STALE_MS ? null : note),
  };
}
