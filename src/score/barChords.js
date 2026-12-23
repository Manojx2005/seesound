// The chords of a tune, worked out from its notes: a page of single notes rarely says which chords go with it. The best way
// through the whole piece is looked for, as a player would: few chords, changing on the strong beats, coming home at the end.
import { estimateKey } from '../harmony/key.js';
import { diatonicChords } from '../harmony/theory.js';

const OUTSIDE = 0.7; // what a note outside the chord costs, against one inside it
const DOWNBEAT = 2; // the note a bar or half begins with says most about its chord
const OFFBEAT = 0.5; // passing notes
// How usual a chord is, by the distance of its root from the key's.
const USUAL = Object.freeze({ major: { 0: 0.14, 7: 0.12, 5: 0.08, 9: -0.12, 2: -0.2, 4: -0.35 }, minor: { 0: 0.14, 7: 0.1, 5: 0.02, 10: 0.04, 8: 0, 3: 0.02 } });
const SELDOM = -0.5; // the other chords
const SPELLED = 0.08; // of a stretch's weight: a chord with this much of each of its notes is written out there
const SPELLED_BONUS = 0.2;
const SPELLED_TRUST = 0.25; // how much its usualness still counts then: the notes know better than the key
const KEY_BARS = 6; // a piece may change its key, so the bars around a stretch say which one it is in
const WHOLE_SHARE = 0.3; // against the whole piece
const SEVENTH = 0.6; // the fifth's chord is often played with its seventh: that note is mostly inside
const BASS = 0.3; // the lowest note is the root, where there is a bass below the tune
const BASS_BELOW = 12; // semitones
const CHANGE = 0.08; // a new chord at a bar line
const CHANGE_INSIDE = 0.6; // and in the middle of a bar
const HOME = 0.5; // a piece ends on its own chord
const HALF_BEATS = 2; // a shorter half is too little for a chord of its own
const BEAT_SLACK = 0.01;

const mod12 = (n) => ((n % 12) + 12) % 12;
const ALL = Array.from({ length: 24 }, (_, i) => ({ root: i % 12, quality: i < 12 ? 'major' : 'minor' }));
const tonesOf = ({ root, quality }) => [root, mod12(root + (quality === 'minor' ? 3 : 4)), mod12(root + 7)];

const isSame = (a, b) => Boolean(a && b) && a.root === b.root && a.quality === b.quality;

function weigh(steps, weightOf) {
  const weights = new Float32Array(12);
  steps.forEach((step) => step.notes.forEach(({ midi, beats }) => { weights[mod12(midi)] += Math.max(beats, 0.25) * weightOf(step); }));
  return weights;
}

/** The stretches that may have a chord of their own: bars, or their halves where these are long enough. */
function stretchesOf(steps, measures) {
  return measures.flatMap(({ beat }, index) => {
    const bar = steps.filter((step) => step.measure === index);
    if (!bar.length) return [];
    const length = (measures[index + 1]?.beat ?? 2 * beat - (measures[index - 1]?.beat ?? beat)) - beat; // the last is as long as the one before
    const middle = beat + length / 2;
    const isLong = length / 2 >= HALF_BEATS && Number.isInteger(length / 2) && length % 3 !== 0;
    const parts = isLong ? [{ beat, notes: bar.filter((step) => step.beat < middle - BEAT_SLACK) }, { beat: middle, notes: bar.filter((step) => step.beat >= middle - BEAT_SLACK) }] : [{ beat, notes: bar }];
    return parts.filter(({ notes }) => notes.length).map((part, i) => ({ ...part, isInside: i > 0 }));
  });
}

/** The key around each bar. */
function keysAround(steps, measures) {
  const whole = weigh(steps, () => 1);
  const share = WHOLE_SHARE * Math.min(1, (2 * KEY_BARS) / measures.length);
  const bars = measures.map(() => new Float32Array(12));
  steps.forEach((step) => weigh([step], () => 1).forEach((weight, pc) => { if (bars[step.measure]) bars[step.measure][pc] += weight; }));
  return measures.map((_, index) => estimateKey(Array.from(whole, (weight, pc) => bars.slice(Math.max(0, index - KEY_BARS), index + KEY_BARS + 1).reduce((sum, bar) => sum + bar[pc], share * weight))));
}

/** How well every chord fits a stretch by itself. */
function fitsOf({ beat, notes }, key) {
  const midis = notes.flatMap((step) => step.notes.map(({ midi }) => midi));
  const weights = weigh(notes, (step) => {
    const at = step.beat - beat;
    if (at < BEAT_SLACK) return DOWNBEAT;
    return Math.abs(at - Math.round(at)) < BEAT_SLACK ? 1 : OFFBEAT;
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const lowest = Math.min(...midis);
  const bass = Math.max(...midis) - lowest >= BASS_BELOW ? mod12(lowest) : null;
  return ALL.map((chord) => {
    const step = key ? mod12(chord.root - key.tonic) : null;
    const isFifth = step === 7 && chord.quality === 'major';
    const isSpelled = tonesOf(chord).every((pc) => weights[pc] >= SPELLED * total);
    const inside = (tonesOf(chord).reduce((sum, pc) => sum + weights[pc], 0) + (isFifth ? SEVENTH * weights[mod12(chord.root + 10)] : 0)) / total;
    return inside - OUTSIDE * (1 - inside) + (chord.root === bass ? BASS : 0) + (isSpelled ? SPELLED_BONUS + SPELLED_TRUST * usualness(chord, key) : usualness(chord, key));
  });
}

function usualness(chord, key) {
  if (!key) return 0;
  // Minor keys borrow the major chord on the fifth.
  const isOwn = diatonicChords(key).some((other) => isSame(other, chord)) || (key.mode === 'minor' && isSame(chord, { root: mod12(key.tonic + 7), quality: 'major' }));
  return isOwn ? USUAL[key.mode]?.[mod12(chord.root - key.tonic)] ?? SELDOM : SELDOM;
}

/**
 * steps, measures: of the whole part. Returns { key, chords: [{ beat, chord: { root, quality } }] }, one for a bar, or two
 * where its halves differ. A bar of rests goes on with the chord before.
 */
export function barChords(steps, measures) {
  const key = estimateKey(weigh(steps, () => 1));
  const stretches = stretchesOf(steps, measures);
  if (!stretches.length) return { key, chords: [] };
  const keys = keysAround(steps, measures);
  let scores = null;
  const from = stretches.map((stretch, index) => {
    const fits = fitsOf(stretch, keys[stretch.notes[0].measure]);
    const isLast = index === stretches.length - 1;
    const change = stretch.isInside ? CHANGE_INSIDE : CHANGE;
    const best = scores ? scores.indexOf(Math.max(...scores)) : -1;
    const origins = ALL.map((_, i) => (scores && scores[best] - change > scores[i] ? best : i));
    const last = scores;
    scores = ALL.map((chord, i) => fits[i] + (last ? last[origins[i]] - (origins[i] === i ? 0 : change) : 0)
      + (isLast && isSame(chord, { root: keys.at(-1)?.tonic, quality: keys.at(-1)?.mode }) ? HOME : 0));
    return origins;
  });
  let at = scores.indexOf(Math.max(...scores));
  const path = from.map(() => 0);
  for (let i = path.length - 1; i >= 0; i -= 1) { path[i] = at; at = from[i][at]; }
  return { key, chords: stretches.flatMap(({ beat, isInside }, i) => (isInside && path[i] === path[i - 1] ? [] : [{ beat, chord: ALL[path[i]] }])) };
}
