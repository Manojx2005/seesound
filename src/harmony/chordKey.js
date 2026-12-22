// The key worked out from the chords heard, not from raw pitch energy: which chords last, how often they come back and
// (for a whole song) where it starts and ends say more about "home" than the notes do. A linear model with the same
// weights in all 12 transpositions, fitted on 3 of every 4 annotated songs of POP909, Isophonics and the MPB corpus;
// on the songs kept aside it names the exact key 9 times in 10. Pure.
import { PITCH_NAMES } from './chroma.js';
import WEIGHTS from './chordKeyWeights.json' with { type: 'json' };

const DEGREES = 24; // 12 roots × major / minor
const MODES = Object.freeze(['major', 'minor']);
const MAX_SHARE = 4; // one long chord counts at most this many typical chords
const MIN_CHORDS = 4;
const MIN_DISTINCT = 3; // two chords fit several keys equally well
const wrap = (pc) => ((pc % 12) + 12) % 12;
const degreeOf = (chord, tonic) => wrap(chord.root - tonic) * 2 + Number(chord.quality === 'minor');

/** Neighbouring spans of the same triad joined into one: [{ root, quality, seconds }]. */
function joinRepeats(chords) {
  return chords.reduce((joined, { root, quality, seconds }) => {
    const last = joined.at(-1);
    if (last?.root === root && last.quality === quality) {
      return [...joined.slice(0, -1), { ...last, seconds: last.seconds + seconds }];
    }
    return [...joined, { root, quality, seconds }];
  }, []);
}

function features(chords, tonic, isWholeSong) {
  const out = new Float64Array(DEGREES * (isWholeSong ? 4 : 2));
  const typical = chords.map(({ seconds }) => seconds).sort((a, b) => a - b)[Math.floor(chords.length / 2)] || 1;
  const shares = chords.map(({ seconds }) => Math.min(seconds / typical, MAX_SHARE));
  const total = shares.reduce((sum, share) => sum + share, 0) || 1;
  chords.forEach((chord, i) => {
    out[degreeOf(chord, tonic)] += shares[i] / total;
    out[DEGREES + degreeOf(chord, tonic)] += 1 / chords.length;
  });
  if (isWholeSong) {
    out[2 * DEGREES + degreeOf(chords[0], tonic)] = 1;
    out[3 * DEGREES + degreeOf(chords.at(-1), tonic)] = 1;
  }
  return out;
}

/** Every key with its probability, likeliest first; [] when there are too few different chords to tell. */
export function rankKeys(chords, { isWholeSong = false } = {}) {
  const joined = joinRepeats(chords);
  const distinct = new Set(joined.map(({ root, quality }) => `${root}:${quality}`)).size;
  if (joined.length < MIN_CHORDS || distinct < MIN_DISTINCT) return [];
  const weights = WEIGHTS[isWholeSong ? 'file' : 'live'];
  const scored = PITCH_NAMES.flatMap((_, tonic) => {
    const x = features(joined, tonic, isWholeSong);
    return MODES.map((mode) => ({
      tonic, mode, logit: x.reduce((sum, value, i) => sum + value * weights[mode][i], mode === 'minor' ? weights.minorBias : 0),
    }));
  });
  const highest = Math.max(...scored.map(({ logit }) => logit));
  const total = scored.reduce((sum, { logit }) => sum + Math.exp(logit - highest), 0);
  return scored.map(({ tonic, mode, logit }) => ({ tonic, mode, score: Math.exp(logit - highest) / total }))
    .sort((a, b) => b.score - a.score);
}

const toKey = ({ tonic, mode, score }, confidence) => ({ tonic, mode, score, confidence, label: `${PITCH_NAMES[tonic]} ${mode}` });

/** { tonic, mode, score, confidence, label } from [{ root, quality: 'major' | 'minor', seconds }], or null. */
export function keyFromChords(chords, options) {
  const [best, second] = rankKeys(chords, options);
  return best ? toKey(best, best.score - second.score) : null;
}

export const CHORD_KEY = Object.freeze({
  history: 24, // chords remembered: about a verse and a chorus, so a key change is followed
  minSeconds: 0.3, // shorter chords are passing notes or slips
  switchLead: 0.15, // a new key must be this much more probable than the shown one, so the label does not flip back and forth
  forgetSeconds: 3, // silence this long means another song
});

/** Follows the key of a live chord stream. push(chord | null, time, isSilent) returns the key so far, or null. */
export function createChordKeyTracker(config = CHORD_KEY) {
  let chords = [];
  let current = null; // the chord sounding now: { root, quality, start, end }
  let key = null;
  let silentSince = null;

  function settle() {
    const ranked = rankKeys(chords);
    if (!ranked.length) return;
    const [best, second] = ranked;
    const shown = key && ranked.find(({ tonic, mode }) => tonic === key.tonic && mode === key.mode);
    if (shown && shown !== best && best.score - shown.score < config.switchLead) return;
    key = toKey(best, best.score - second.score);
  }

  function finish() {
    const seconds = current ? current.end - current.start : 0;
    if (seconds >= config.minSeconds) {
      chords = [...chords, { root: current.root, quality: current.quality, seconds }].slice(-config.history);
      settle();
    }
    current = null;
  }

  function push(chord, time, isSilent = false) {
    silentSince = isSilent ? silentSince ?? time : null;
    if (silentSince !== null && time - silentSince >= config.forgetSeconds) {
      chords = [];
      current = null;
      key = null;
      return null;
    }
    if (!chord) return key;
    if (current && (chord.root !== current.root || chord.quality !== current.quality)) finish();
    current = current ? { ...current, end: time } : { root: chord.root, quality: chord.quality, start: time, end: time };
    return key;
  }

  return { push };
}
