import { PITCH_NAMES } from '../../harmony/chroma.js';
import { changeCost, DEFAULT_CHORD_MODEL, qualityBonus } from './prior.js';

const quality = (label, symbol, intervals) => Object.freeze({ label, symbol, intervals: Object.freeze(intervals) });

export const CHORD_QUALITIES = Object.freeze({
  major: quality(' major', 'maj', [0, 4, 7]),
  minor: quality(' minor', 'min', [0, 3, 7]),
  7: quality('7', '7', [0, 4, 7, 10]),
  maj7: quality('maj7', 'maj7', [0, 4, 7, 11]),
  m7: quality('m7', 'min7', [0, 3, 7, 10]),
  dim: quality('dim', 'dim', [0, 3, 6]),
  aug: quality('aug', 'aug', [0, 4, 8]),
  sus2: quality('sus2', 'sus2', [0, 2, 7]),
  sus4: quality('sus4', 'sus4', [0, 5, 7]),
  5: quality('5', '5', [0, 7]),
});
const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', '#5', '6', 'b7', '7'];
const TEMPLATES = PITCH_NAMES.flatMap((_, root) => Object.entries(CHORD_QUALITIES).map(([name, { intervals }]) => ({
  root, quality: name, pcs: intervals.map((pc) => (pc + root) % 12), norm: Math.sqrt(intervals.length),
})));
const EMPTY_CHORD = TEMPLATES.length;
/** The chord templates in observation order ({ root, quality, pcs }); index TEMPLATES.length is "no chord". */
export const CHORD_TEMPLATES = TEMPLATES;
const TRANSITION_PENALTY = .16; // into or out of "no chord"

const costCache = new WeakMap();
/** costs[to * n + from]: the learned cost of each chord change (src/sound/harmony/prior.js), uniform for no-chord. */
function changeCosts(model) {
  let costs = costCache.get(model);
  if (costs) return costs;
  const n = TEMPLATES.length + 1;
  costs = new Float64Array(n * n);
  for (let to = 0; to < n; to += 1) {
    for (let from = 0; from < n; from += 1) {
      if (to === from) continue;
      costs[to * n + from] = to === EMPTY_CHORD || from === EMPTY_CHORD ? TRANSITION_PENALTY : changeCost(TEMPLATES[from], TEMPLATES[to], model);
    }
  }
  costCache.set(model, costs);
  return costs;
}
const AUDIBLE_THIRD = .3; // share of the strongest pitch class above which a third counts as played
const HIDDEN_THIRD_PENALTY = .12;
const TRUE_BASS_ROOT_BONUS = .19;
const BASS_OUTSIDE_PENALTY = .08;
const KEY_SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
export const CHORD_FAMILY = Object.freeze({
  major: 'major', minor: 'minor', 7: 'major', maj7: 'major', m7: 'minor', dim: 'dim', aug: 'major',
  sus2: 'neutral', sus4: 'neutral', 5: 'neutral',
});

export function chordSymbol(chord) {
  if (!chord) return 'N';
  const { root, quality: name, bass } = chord;
  const degree = Number.isInteger(bass) ? (bass - root + 12) % 12 : 0;
  const scaleDegree = degree === 8 && name !== 'aug' ? 'b6' : DEGREES[degree];
  const letter = PITCH_NAMES[root].replace('♯', '#').replace('♭', 'b');
  return letter + ':' + CHORD_QUALITIES[name].symbol + (degree ? '/' + scaleDegree : '');
}

function contextBonus(template, bass, key, chroma, peak) {
  let score = 0;
  if (bass?.confidence >= .3) {
    // A bass note remembered after it faded anchors the chord: in fingerpicking it is struck once a bar, while the
    // upper strings and the melody can spell a neighbouring chord (B♭ + sung A → Dm, C + A → Am).
    const isTrueBass = Boolean(bass.isHeld);
    if (isTrueBass && !template.pcs.includes(bass.pc)) score -= BASS_OUTSIDE_PENALTY * bass.confidence;
    if (bass.pc === template.root) {
      score += (isTrueBass ? TRUE_BASS_ROOT_BONUS : .132) * bass.confidence;
      const hasBassFifth = template.pcs.length === 3 && chroma[(bass.pc + 7) % 12] >= .22 * peak;
      const hasMajorSixthAbove = chroma[(bass.pc + 8) % 12] >= .30 * peak;
      if (hasBassFifth && !hasMajorSixthAbove) score += .055 * bass.confidence;
    } else if (template.quality === 'm7' && (bass.pc - template.root + 12) % 12 === 3) {
      // A major triad with a melody 6th shares all 4 notes with relative m7/b3; favour the root-position major triad.
      score -= .07 * bass.confidence;
    } else if (template.pcs.includes(bass.pc)) {
      score += .025 * bass.confidence;
    }
  }
  if (key?.confidence >= .08 && KEY_SCALES[key.mode]) {
    const relative = (template.root - key.tonic + 12) % 12;
    score += KEY_SCALES[key.mode].includes(relative) ? .016 : 0;
  }
  return score;
}

/**
 * A power chord has no third. When a major or minor third above the root is clearly audible, the "5" template only
 * wins because reverb made the third quieter than root and fifth, so it is held back in favour of the triad.
 */
function hiddenThirdPenalty(template, chroma, peak) {
  if (template.quality !== '5') return 0;
  const third = Math.max(chroma[(template.root + 3) % 12], chroma[(template.root + 4) % 12]);
  return third >= AUDIBLE_THIRD * peak ? HIDDEN_THIRD_PENALTY : 0;
}

/** Chord observation scores, with a separate no-chord state. */
export function chordCandidates(chroma, bass, key = null, observedBass = bass, model = DEFAULT_CHORD_MODEL) {
  const norm = Math.hypot(...chroma);
  const peak = Math.max(...chroma);
  const active = chroma.filter((value) => value >= .19 * peak && value > 0).length;
  const states = TEMPLATES.map((template) => {
    if (!(norm > 0) || active < 2) return -1;
    const support = template.pcs.map((pc) => chroma[pc]);
    const affinity = support.reduce((sum, value) => sum + value, 0) / (norm * template.norm);
    const missing = support.filter((value) => value < .15 * peak).length;
    const weakExtension = template.pcs.length === 4 && support[3] < .33 * peak;
    return affinity - .17 * missing - (weakExtension ? .10 : 0) - hiddenThirdPenalty(template, chroma, peak)
      + contextBonus(template, bass, key, chroma, peak) + qualityBonus(template.quality, model);
  });
  const best = Math.max(...states);
  return { scores: [...states, best < .70 ? .79 : .55], bass: observedBass };
}

function bestState(scores) {
  return scores.reduce((best, value, i) => value > scores[best] ? i : best, 0);
}

/** Last state of a fixed-window Viterbi pass; changing chord costs what real songs say about that change. */
export function smoothChord(history, model = DEFAULT_CHORD_MODEL) {
  if (!history.length) return null;
  const costs = changeCosts(model);
  const n = EMPTY_CHORD + 1;
  let scores = history[0].scores;
  for (const observation of history.slice(1)) {
    const previous = scores;
    scores = observation.scores.map((score, to) => {
      let best = previous[to];
      const row = to * n;
      for (let from = 0; from < n; from += 1) {
        const value = previous[from] - costs[row + from];
        if (value > best) best = value;
      }
      return score + best;
    });
  }
  return chordFromState(bestState(scores), scores, history.at(-1), history.at(-2));
}

/**
 * The chord for every observation of a whole recording at once (offline Viterbi). Each frame's chord is chosen
 * knowing the frames after it too, so a chord is only changed when later evidence agrees: no flicker on a
 * passing note. changeScale multiplies the learned change costs (higher holds chords longer).
 * Returns one chord (smoothChord's shape) or null per observation.
 */
export function chordPath(observations, model = DEFAULT_CHORD_MODEL, { changeScale = 1 } = {}) {
  const frames = observations.length;
  if (!frames) return [];
  const costs = changeCosts(model);
  const n = EMPTY_CHORD + 1;
  const back = new Uint16Array(frames * n);
  let scores = Float64Array.from(observations[0].scores);
  for (let t = 1; t < frames; t += 1) {
    const next = new Float64Array(n);
    const observed = observations[t].scores;
    for (let to = 0; to < n; to += 1) {
      let best = scores[to];
      let from = to;
      const row = to * n;
      for (let k = 0; k < n; k += 1) {
        const value = scores[k] - changeScale * costs[row + k];
        if (value > best) { best = value; from = k; }
      }
      next[to] = observed[to] + best;
      back[t * n + to] = from;
    }
    scores = next;
  }
  const states = new Array(frames);
  states[frames - 1] = bestState(scores);
  for (let t = frames - 1; t > 0; t -= 1) states[t - 1] = back[t * n + states[t]];
  return states.map((index, t) => chordFromState(index, observations[t].scores, observations[t], observations[t - 1]));
}

/** A chord result for template `index`; `scores` decide how clear it is against its challengers. */
function chordFromState(index, scores, observation, previousObservation) {
  if (index === EMPTY_CHORD) return null;
  const { root, quality: name } = TEMPLATES[index];
  const { scores: latest, bass: observed } = observation;
  const previous = previousObservation?.bass;
  const reliableBass = observed?.confidence >= .55
    && (!previous || previous.pc === observed.pc || observed.confidence >= .85);
  const bass = reliableBass ? observed.pc : null;
  const chord = { root, quality: name, bass };
  const score = Math.max(0, Math.min(1, latest[index]));
  const label = PITCH_NAMES[root] + CHORD_QUALITIES[name].label + (bass !== null && bass !== root ? '/' + PITCH_NAMES[bass] : '');
  const family = CHORD_FAMILY[name];
  const challenger = Math.max(...scores.filter((_, candidate) => {
    if (candidate === index) return false;
    if (candidate === EMPTY_CHORD) return true;
    const other = TEMPLATES[candidate];
    if (other.root !== root) return true;
    const otherFamily = CHORD_FAMILY[other.quality];
    return family !== 'neutral' && otherFamily !== 'neutral' && family !== otherFamily;
  }));
  const margin = scores[index] - challenger;
  return { ...chord, symbol: chordSymbol(chord), label, score, isClear: score >= .67 && margin >= .01 };
}
