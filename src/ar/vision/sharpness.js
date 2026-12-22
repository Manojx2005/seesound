// How finely a look is drawn: as sharp as this device can keep smooth. Pure.

const SIZES = [400, 512, 640, 800, 960, 1120, 1280, 1440, 1680, 1920, 2240, 2560, 2880]; // the longest side, in drawn pixels
const SMOOTH_MS = 15; // 60 fps
const EASY_MS = 32; // 30 fps, for phones that cannot keep up at the smallest size
const WINDOW_MS = 700; // judged this long at a time…
const SETTLE_FRAMES = 12; // …once a new size has settled
const GOOD_WINDOWS = 2; // before it gets sharper
const RETRY_MS = 30_000; // a size that was too much is tried again after this long, then after twice as long
const levelOf = (side) => Math.max(0, SIZES.findLastIndex((size) => size <= side));

/** The first size that is at least `side`: more than the screen's own pixels would be wasted. */
const levelFor = (side) => { const level = SIZES.findIndex((size) => size >= side); return level < 0 ? SIZES.length - 1 : level; };

/** `screen`: the longest side of the screen in its own pixels. Takes the time between two frames (ms) and says how to draw the next: { maxSide, frameMs }. */
export function createSharpness({ start, top, screen = Infinity }) {
  const highestLevel = Math.min(levelOf(top), levelFor(screen));
  const first = Math.min(levelOf(start), highestLevel);
  let level = first;
  let frameMs = SMOOTH_MS;
  let settle = SETTLE_FRAMES;
  let time = 0;
  let frames = 0;
  let slow = 0;
  let good = 0;
  let clock = 0;
  let tooMuch = Infinity; // the smallest level that was too slow
  let retryAt = Infinity;
  let wait = RETRY_MS;
  const change = (to) => { level = to; settle = SETTLE_FRAMES; good = 0; };

  function judge() {
    const share = slow / frames;
    if (share > 0.25) {
      if (level > 0) {
        tooMuch = level;
        retryAt = clock + wait;
        wait *= 2;
        change(level - 1);
      } else if (frameMs === SMOOTH_MS) {
        frameMs = EASY_MS; // and stays there: switching back and forth would show
        tooMuch = Infinity;
        change(0);
      }
      return;
    }
    good = share < 0.08 ? good + 1 : 0;
    if (clock >= retryAt) { tooMuch = Infinity; retryAt = Infinity; }
    const highest = Math.min(frameMs === EASY_MS ? first : highestLevel, tooMuch - 1);
    if (good >= GOOD_WINDOWS && level < highest) change(level + 1);
  }

  return (elapsed) => {
    clock += elapsed;
    if (settle > 0) settle -= 1;
    else {
      time += elapsed;
      frames += 1;
      if (elapsed > (frameMs === EASY_MS ? 45 : 25)) slow += 1;
      if (time >= WINDOW_MS) {
        judge();
        time = 0;
        frames = 0;
        slow = 0;
      }
    }
    return { maxSide: SIZES[level], frameMs };
  };
}
