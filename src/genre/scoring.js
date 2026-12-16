import { FAMILIES, GENRE_LABELS, MUSIC_LABEL, familyOf } from './taxonomy.js';

export const DEFAULT_THRESHOLDS = Object.freeze({
  music: 0.3, // below this "Music" probability we say no music is playing
  // The genre is unclear when the top genre scores under `genre`, or the top family is less than
  // `familyLead` times the runner-up. Chosen in eval/reports/ambient_and_unclear.md (100 clips): answers shown
  // went from 66% to 75% right. A lead is a ratio, so it does not depend on the score scale (the 4-bit GPU
  // model scores lower overall); how far the winner leads is a much better sign of a right answer than its score.
  genre: 0.03,
  familyLead: 1.5,
});

/** True when the top family does not lead the runner-up by the required factor. */
function isCloseCall(families, familyLead) {
  const [top, second] = families;
  if (!top || !second || !(familyLead > 1)) return false;
  return top.score < familyLead * second.score;
}

export const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/**
 * AudioSet is multi-label, so each logit gets its own sigmoid (not a softmax).
 * Returns { label: probability } for the wanted labels only.
 */
export function pickScores(logits, id2label, wantedLabels) {
  const wanted = new Set(wantedLabels);
  const entries = [];
  for (const [index, label] of Object.entries(id2label)) {
    if (wanted.has(label)) entries.push([label, sigmoid(logits[Number(index)])]);
  }
  return Object.fromEntries(entries);
}

/** Exponential moving average. Returns a new object; inputs are not touched. */
export function smoothScores(previous, next, alpha) {
  if (!previous) return { ...next };
  return Object.fromEntries(
    Object.entries(next).map(([label, value]) => {
      const before = previous[label];
      return [label, before === undefined ? value : before + alpha * (value - before)];
    }),
  );
}

const byScoreDesc = (a, b) => b.score - a.score;

export function rankGenres(scores) {
  return GENRE_LABELS
    .filter((label) => scores[label] !== undefined)
    .map((label) => ({ label, score: scores[label], familyId: familyOf(label).id }))
    .sort(byScoreDesc);
}

/** A family is as strong as its strongest genre (scores are independent sigmoids, so summing would overshoot). */
export function rankFamilies(scores) {
  return FAMILIES
    .map(({ id, name, color, genres }) => ({
      id, name, color,
      score: Math.max(0, ...genres.map((genre) => scores[genre] ?? 0)),
    }))
    .sort(byScoreDesc);
}

/**
 * Turn label scores into what the UI shows.
 * state: 'no-music' | 'unclear' | 'music'
 */
export function summarize(scores, thresholds = DEFAULT_THRESHOLDS) {
  const music = scores[MUSIC_LABEL] ?? 0;
  const genres = rankGenres(scores);
  const families = rankFamilies(scores);
  const topGenre = genres[0] ?? null;

  let state = 'music';
  if (music < thresholds.music) state = 'no-music';
  else if (!topGenre || topGenre.score < thresholds.genre || isCloseCall(families, thresholds.familyLead)) state = 'unclear';

  return { state, music, genres, families, topGenre, topFamily: families[0] ?? null };
}

/** The genre part of the team's shared MusicFrame format (see docs/plan.html). */
export function toMusicFrame(t, summary, topN = 5) {
  return {
    t,
    isMusic: summary.music,
    genre: {
      top: summary.state === 'music' ? summary.topGenre.label : null,
      family: summary.state === 'music' ? summary.topFamily.name : null,
      scores: Object.fromEntries(summary.genres.slice(0, topN).map((g) => [g.label, g.score])),
    },
  };
}
