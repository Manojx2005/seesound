import { createRingBuffer } from '../../audio/ringBuffer.js';
import { BASIC_PITCH } from './transcriber.js';

const BUFFER_SECONDS = 8;

export function createNoteStream(rate) {
  const ring = createRingBuffer(Math.ceil(rate * BUFFER_SECONDS));
  const length = Math.ceil(BASIC_PITCH.samples * rate / BASIC_PITCH.sampleRate);
  const lead = Math.round(rate / 2);
  let total = 0;
  let cursor = 0;
  let origin = null;
  let ended = false;

  function push(chunk, t) {
    if (ended || chunk.length === 0) return;
    if (origin === null) origin = Math.max(0, t - chunk.length * 1000 / rate);
    ring.push(chunk);
    total += chunk.length;
  }

  function take(slow = false) {
    if (origin === null || cursor >= total) return null;
    if (total > ring.size) {
      const earliest = Math.ceil((total - ring.size + lead) / rate) * rate;
      cursor = Math.max(cursor, earliest);
    }
    const start = cursor - (slow ? 0 : lead);
    if (cursor >= total || !ended && start + length > total) return null;
    const first = Math.max(0, start);
    const audio = new Float32Array(length);
    const available = ring.latest(total - first);
    audio.set(available.subarray(0, length - (first - start)), first - start);
    const millis = (sample) => origin + sample * 1000 / rate;
    const end = Math.min(total, cursor + (slow ? length : rate));
    const window = {
      audio, sampleRate: rate, windowStart: millis(start), commitStart: millis(cursor), commitEnd: millis(end),
      final: ended && end === total, suppressEdgeOnsets: slow,
    };
    cursor += slow ? 2 * rate : rate;
    return window;
  }

  return { push, take, finish: () => { ended = true; }, time: () => (origin ?? 0) + total * 1000 / rate };
}
