/**
 * Fixed-size audio history. The internal buffer is private and reused for
 * speed; everything handed out is a fresh copy.
 */
export function createRingBuffer(capacity) {
  if (!Number.isInteger(capacity) || capacity <= 0) throw new RangeError('capacity must be a positive integer');
  const data = new Float32Array(capacity);
  let writeIndex = 0;
  let filled = 0;

  function push(chunk) {
    const source = chunk.length > capacity ? chunk.subarray(chunk.length - capacity) : chunk;
    const firstPart = Math.min(source.length, capacity - writeIndex);
    data.set(source.subarray(0, firstPart), writeIndex);
    data.set(source.subarray(firstPart), 0);
    writeIndex = (writeIndex + source.length) % capacity;
    filled = Math.min(capacity, filled + source.length);
  }

  /** The most recent `count` samples (or everything stored), oldest first. */
  function latest(count = filled) {
    const n = Math.min(count, filled);
    const out = new Float32Array(n);
    const start = (writeIndex - n + capacity) % capacity;
    const firstPart = Math.min(n, capacity - start);
    out.set(data.subarray(start, start + firstPart), 0);
    out.set(data.subarray(0, n - firstPart), firstPart);
    return out;
  }

  function clear() {
    writeIndex = 0;
    filled = 0;
  }

  return { push, latest, clear, get size() { return filled; }, capacity };
}
