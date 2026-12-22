// A player without sound for practising a saved song: only its chords are stored, not its recording. It has the parts
// of an <audio> element that Learn uses, so the lane, the speeds and the loop work the same way.

/** seconds: how long the song is. now: milliseconds, for tests. */
export function createSilentPlayer(seconds, now = () => performance.now()) {
  let position = 0;
  let startedAt = null; // when the current stretch of playing began; null while paused
  let rate = 1;
  const read = () => Math.min(seconds, startedAt === null ? position : position + (rate * (now() - startedAt)) / 1000);
  const moveTo = (time) => {
    position = Math.min(seconds, Math.max(0, time));
    if (startedAt !== null) startedAt = now();
  };
  return {
    duration: seconds,
    preservesPitch: true,
    get currentTime() { return read(); },
    set currentTime(time) { moveTo(time); },
    get playbackRate() { return rate; },
    set playbackRate(next) { moveTo(read()); rate = next; },
    get ended() { return read() >= seconds; },
    get paused() { return startedAt === null || read() >= seconds; },
    async play() {
      if (read() >= seconds) position = 0;
      else position = read();
      startedAt = now();
    },
    pause() { position = read(); startedAt = null; },
  };
}
