// The closer look's readings in words a listener would use: "Low", "20 a minute", "A4". Pure.
import { PITCH_NAMES } from '../../harmony/chroma.js';
import { shortName } from '../../harmony/theory.js';
import { keyLabel } from '../../ui/i18n/terms.js';
import { averageLevel } from './closerLook.js';

const THIRDS = Object.freeze([1 / 3, 2 / 3]);

/** Readings said as one of three words ('plain.<id>.0' to '.2'), split where the words fit what people hear. */
export const WORD_CUTS = Object.freeze({
  'harmony.tension': THIRDS,
  'harmony.mode': [0.4, 0.6], // around 0.5 the music leans neither way
  'rhythm.pulseClarity': THIRDS,
  'rhythm.syncopation': THIRDS,
  'structure.novelty': THIRDS,
  'structure.energyTrend': THIRDS,
  'level.loudnessShortTerm': THIRDS,
  'level.dynamics': [0.2, 0.45], // 6 and 13.5 LU: most songs stay under the first
  'timbre.spectralCentroid': THIRDS,
  'timbre.roughness': THIRDS,
  'timbre.richness': THIRDS,
  'space.reverb': THIRDS,
  'space.width': THIRDS,
  'affect.valence': [0.4, 0.6],
  'affect.arousal': [0.4, 0.6],
  'context.crowd': THIRDS,
});
const CERTAINTY_CUTS = Object.freeze([0.35, 0.6]);
const NOTE_IDS = new Set(['pitch.melody', 'pitch.bass']);
const PACE_CHANGES = 9; // the eight latest changes
const MIN_PACE_CHANGES = 3;
const PHRASE = 4; // chords in the pattern that counts as a repeat

const MINOR_SHAPES = new Set(['minor', 'm7']);

/** The plain chord inside a richer one: Cmaj7/E is said as C, Am7 as Am. */
const asTriad = ({ root, quality }) => ({ root, quality: quality === 'dim' ? 'dim' : MINOR_SHAPES.has(quality) ? 'minor' : 'major' });

const wordIndex = (value, [low, high]) => (value < low ? 0 : value < high ? 1 : 2);

/** A MIDI number as people name a note: 60 → C4. */
export const noteName = (midi) => PITCH_NAMES[Math.round(midi) % 12] + (Math.floor(Math.round(midi) / 12) - 1);

/** 0 possible, 1 likely, 2 clear: how sure a detector's 0–1 score is. */
export const certaintyIndex = (score) => wordIndex(score, CERTAINTY_CUTS);

/**
 * One reading for people: { key, vars?, value } with a translation key, { text, value } when it is a name or number,
 * or null without a reading. value (0–1) draws the bar; null means a bar would say nothing.
 */
export function plainReading(history, id) {
  const raw = history.at(-1)?.frame.params[id]?.raw;
  if (raw == null) return null;
  if (id === 'harmony.chord') return { text: shortName(asTriad(raw), { key: history.at(-1).frame.params['harmony.key']?.raw }), value: null };
  if (id === 'harmony.key') return { text: keyLabel(raw.label), value: averageLevel(history, 'harmony.keyClarity') };
  if (id === 'rhythm.tempo') return { key: 'summary.bpm', vars: { bpm: Math.round(raw.bpm) }, value: null };
  if (id === 'rhythm.meter') return raw.label ? { text: raw.label.split('/')[0], value: null } : null;
  if (NOTE_IDS.has(id)) return { text: noteName(raw), value: null };
  const value = averageLevel(history, id);
  if (value === null || !WORD_CUTS[id]) return null;
  return { key: `plain.${id}.${wordIndex(value, WORD_CUTS[id])}`, value };
}

/** How sure the melody note is, as a reading of its own. */
export function melodyCertainty(history) {
  const sample = history.at(-1)?.frame.params['pitch.melody'];
  return sample?.raw == null ? null : { key: `plain.certainty.${certaintyIndex(sample.conf)}`, value: sample.conf };
}

/** How often the chord has changed lately, from the confirmed chords the page shows, or null before there are enough. */
export function chordPace(changes) {
  const recent = changes.slice(-PACE_CHANGES);
  if (recent.length < MIN_PACE_CHANGES) return null;
  const seconds = recent.at(-1).time - recent[0].time;
  return seconds > 0 ? { key: 'plain.perMinute', vars: { count: Math.round((60 * (recent.length - 1)) / seconds) }, value: null } : null;
}

/** How many times the last four chords have been played in a row before now, or null before there are four. */
export function repeatsHeard(changes) {
  if (changes.length < PHRASE) return null;
  const names = changes.map(({ root, quality }) => `${root}${quality}`);
  const last = names.slice(-PHRASE).join();
  return names.slice(0, -PHRASE).filter((_, i) => names.slice(i, i + PHRASE).join() === last).length;
}

/** The styles the quick model hears most, strongest first: [{ name, score }]. */
export function topStyles(history, count = 3) {
  const scores = history.at(-1)?.frame.params['style.genre']?.raw?.scores;
  if (!scores) return [];
  return Object.entries(scores).map(([name, score]) => ({ name, score })).sort((a, b) => b.score - a.score).slice(0, count);
}
