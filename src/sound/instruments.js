// Which instruments are playing, in words a listener uses. The AudioSet model (AST, src/model/classifier.worker.js)
// scores ~70 instrument and voice labels every couple of seconds; this folds them into a dozen families and keeps the
// answer steady: a family appears once its smoothed score clears `enter`, stays until it falls under `exit`, and is
// held at least `minHoldMs`, so the list does not flicker while a riff pauses. Pure; the caller owns the state.

/** id, AudioSet labels that count for it, and its own thresholds where the default does not suit. */
export const INSTRUMENT_FAMILIES = Object.freeze([
  { id: 'voice', group: 'voice', labels: ['Singing', 'Male singing', 'Female singing', 'Child singing', 'Choir', 'Rapping', 'Humming'], enter: .2, exit: .08 },
  { id: 'guitar', labels: ['Guitar', 'Electric guitar', 'Acoustic guitar', 'Steel guitar, slide guitar'] },
  { id: 'bass', labels: ['Bass guitar', 'Double bass'] },
  { id: 'drums', labels: ['Drum kit', 'Drum', 'Snare drum', 'Bass drum', 'Hi-hat', 'Cymbal', 'Drum machine'], enter: .2, exit: .08 },
  { id: 'percussion', labels: ['Percussion', 'Tabla', 'Tambourine', 'Wood block', 'Maraca', 'Rattle (instrument)', 'Timpani', 'Gong'], enter: .2, exit: .08 },
  { id: 'piano', labels: ['Piano', 'Electric piano', 'Keyboard (musical)', 'Harpsichord'] },
  { id: 'synth', labels: ['Synthesizer', 'Sampler', 'Organ', 'Electronic organ', 'Hammond organ', 'Theremin'] },
  { id: 'strings', labels: ['Violin, fiddle', 'Cello', 'String section', 'Bowed string instrument', 'Orchestra'] },
  { id: 'brass', labels: ['Brass instrument', 'Trumpet', 'Trombone', 'French horn'] },
  { id: 'woodwind', labels: ['Saxophone', 'Clarinet', 'Flute', 'Wind instrument, woodwind instrument'] },
  { id: 'plucked', labels: ['Ukulele', 'Banjo', 'Mandolin', 'Sitar', 'Harp', 'Zither'] },
  { id: 'mallets', labels: ['Marimba, xylophone', 'Vibraphone', 'Glockenspiel', 'Steelpan', 'Mallet percussion', 'Tubular bells'] },
  { id: 'reed', labels: ['Accordion', 'Harmonica', 'Bagpipes'] },
].map((family) => Object.freeze({ group: 'instrument', ...family, labels: Object.freeze(family.labels) })));

export const INSTRUMENT_DEFAULTS = Object.freeze({
  enter: .15, // smoothed AudioSet probability that adds a family…
  exit: .06, // …and the level under which it leaves
  // A phone microphone roughly halves every score (measured with the cheap-phone simulation), so the clearly
  // leading family is also shown from leadEnter when it beats the runner-up by leadRatio.
  leadEnter: .07,
  leadRatio: 1.5,
  tauMs: 3000, // smoothing time constant
  minHoldMs: 4000, // a family stays listed at least this long once shown
  slots: 4, // at most this many are shown, strongest first
});

/** Raw family scores (the best of each family's labels) from AST heads { instrument: {label: p}, voice: {label: p} }. */
export function familyScores(heads) {
  return Object.fromEntries(INSTRUMENT_FAMILIES.map(({ id, group, labels }) => {
    const values = labels.map((label) => heads?.[group]?.[label]).filter(Number.isFinite);
    return [id, values.length ? Math.max(...values) : 0];
  }));
}

export const initialInstruments = Object.freeze({ at: null, smoothed: Object.freeze({}), shown: Object.freeze({}) });

/**
 * Fold one model result into the state; returns a new state (the old one is untouched).
 * state.shown maps family id → time it appeared; state.smoothed maps id → smoothed score.
 */
export function updateInstruments(state, heads, now, options = INSTRUMENT_DEFAULTS) {
  const raw = familyScores(heads);
  const alpha = state.at === null ? 1 : 1 - Math.exp(-Math.max(0, now - state.at) / options.tauMs);
  const smoothed = Object.fromEntries(INSTRUMENT_FAMILIES.map(({ id }) =>
    [id, (state.smoothed[id] ?? 0) + alpha * (raw[id] - (state.smoothed[id] ?? 0))]));
  const [lead, runnerUp] = Object.entries(smoothed).sort((a, b) => b[1] - a[1]);
  const leader = lead && lead[1] >= options.leadEnter && lead[1] >= options.leadRatio * (runnerUp?.[1] ?? 0) ? lead[0] : null;
  const shown = Object.fromEntries(INSTRUMENT_FAMILIES.flatMap((family) => {
    const { id } = family;
    const since = state.shown[id];
    const enter = id === leader ? Math.min(options.leadEnter, family.enter ?? options.enter) : family.enter ?? options.enter;
    const exit = family.exit ?? options.exit;
    if (since === undefined) return smoothed[id] >= enter ? [[id, now]] : [];
    const isHeld = now - since < options.minHoldMs;
    return smoothed[id] >= exit || isHeld ? [[id, since]] : [];
  }));
  return { at: now, smoothed, shown };
}

/** The families to show: [{ id, score }] strongest first, at most options.slots. */
export function shownInstruments(state, options = INSTRUMENT_DEFAULTS) {
  return Object.keys(state.shown)
    .map((id) => ({ id, score: state.smoothed[id] ?? 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, options.slots);
}
