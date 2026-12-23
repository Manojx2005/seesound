// A song played through by strumming: every strum is one event, lined up with the steps as two texts are compared, so a wrong
// chord, one too many or one left out costs that step only.
import { isStrumOfMany, judgeStrum, struckAlone } from './strumCheck.js';

const LEAST_STRUMS = 2; // of several strings, before the song counts as strummed
const MOST = 0.6; // of what was struck
const WRONG = 1;
const UNCLEAR = 0.3;
const EXTRA = 0.9;
const LEFT_OUT = 1;

/** What an event costs as the playing of a step: 0 is right. */
function costOf(strum, step) {
  const alone = struckAlone(strum);
  if (alone !== null && step.notes.length === 1 && Math.abs(alone - step.notes[0].midi) < 0.5) return 0;
  if (!step.chord || !isStrumOfMany(strum)) return WRONG;
  const verdict = judgeStrum(strum, step.chord);
  if (verdict === 'right') return 0;
  return verdict === 'unclear' ? UNCLEAR : WRONG;
}

/** steps: with their chords. hear(strum) takes what strumReader.js says. */
export function createStrumPath(steps) {
  const START = steps.map((_, i) => (i + 1) * LEFT_OUT);
  let rows = []; // rows[n][j]: the least cost after n + 1 events, with steps 0 to j behind
  let costs = [];
  let many = 0;
  const hasChords = steps.some(({ chord }) => chord);
  const isAgain = (n, j) => j >= 0 && Boolean(steps[j].mayRepeat) && costs[n][j] === 0; // the chord strummed once more
  const extraAt = (n, j) => (isAgain(n, j) ? 0 : EXTRA);
  const before = (n, j) => (j < 0 ? (n + 1) * EXTRA : n < 0 ? START[j] : rows[n][j]);

  function hear(strum) {
    const n = rows.length;
    many += isStrumOfMany(strum) && struckAlone(strum) === null ? 1 : 0;
    const own = steps.map((step) => costOf(strum, step));
    const row = [];
    costs = [...costs, own];
    own.forEach((cost, j) => row.push(Math.min(before(n - 1, j - 1) + cost, before(n - 1, j) + extraAt(n, j), (j ? row[j - 1] : (n + 1) * EXTRA) + LEFT_OUT)));
    rows = [...rows, row];
  }

  const place = () => (rows.length ? rows.at(-1).indexOf(Math.min(...rows.at(-1))) : 0);

  /** The steps that were not played right, those after the place reached included. */
  function missed() {
    const right = new Set();
    let n = rows.length - 1;
    let j = place();
    while (n >= 0 && j >= 0) {
      const now = rows[n][j];
      if (now === before(n - 1, j - 1) + costs[n][j]) { if (costs[n][j] < WRONG) right.add(j); n -= 1; j -= 1; } else if (now === before(n - 1, j) + extraAt(n, j)) n -= 1;
      else j -= 1;
    }
    return steps.flatMap((_, i) => (right.has(i) ? [] : [i]));
  }

  return {
    hear, place, missed,
    /** Whether the song is mostly strummed, not played note by note. One without a sheet has only chords, or on a bass their roots. */
    isStrummed: () => Boolean(steps[0]?.mayRepeat && steps[0].chord) || (hasChords && many >= LEAST_STRUMS && many >= rows.length * MOST),
    restart() { rows = []; costs = []; many = 0; },
  };
}
