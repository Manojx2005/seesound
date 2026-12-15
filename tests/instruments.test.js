import { describe, expect, it } from 'vitest';
import {
  familyScores, initialInstruments, INSTRUMENT_DEFAULTS, shownInstruments, updateInstruments,
} from '../src/sound/instruments.js';

const heads = (instrument = {}, voice = {}) => ({ instrument, voice });
const run = (frames, options) => frames.reduce((state, [h, t]) => updateInstruments(state, h, t, options), initialInstruments);

describe('instrument families', () => {
  it('takes the best label of each family', () => {
    const scores = familyScores(heads({ Guitar: .2, 'Electric guitar': .6, Piano: .1 }, { 'Female singing': .4 }));
    expect(scores.guitar).toBe(.6);
    expect(scores.piano).toBe(.1);
    expect(scores.voice).toBe(.4);
    expect(scores.brass).toBe(0);
  });

  it('copes with missing heads', () => {
    expect(Object.values(familyScores(null)).every((v) => v === 0)).toBe(true);
  });
});

describe('steady instrument list', () => {
  it('shows clear families strongest first, at most four', () => {
    const h = heads({ 'Electric guitar': .7, 'Drum kit': .6, 'Bass guitar': .4, Piano: .3, Trumpet: .25 }, { Singing: .5 });
    const ids = shownInstruments(run([[h, 0]])).map(({ id }) => id);
    expect(ids).toEqual(['guitar', 'drums', 'voice', 'bass']);
  });

  it('ignores faint families', () => {
    const state = run([[heads({ Piano: .1, Organ: .09 }), 0]]);
    expect(shownInstruments(state)).toEqual([]);
  });

  it('shows the clearly leading family even when a phone mic lowers every score', () => {
    const state = run([[heads({ Piano: .09, Synthesizer: .04 }), 0]]);
    expect(shownInstruments(state).map(({ id }) => id)).toEqual(['piano']);
  });

  it('holds a family through a short pause instead of flickering', () => {
    const on = heads({ Saxophone: .5 });
    const off = heads({});
    const state = run([[on, 0], [off, 1500], [off, 3000]]);
    expect(shownInstruments(state).map(({ id }) => id)).toEqual(['woodwind']);
    const later = run([[on, 0], [off, 1500], [off, 3000], [off, 9000], [off, 15000]]);
    expect(shownInstruments(later)).toEqual([]);
  });

  it('needs a rising family to clear the enter level, not the exit level', () => {
    const between = heads({ 'Violin, fiddle': .1, Piano: .09 }); // above exit, below enter, no clear leader
    expect(shownInstruments(run([[between, 0], [between, 2000]]))).toEqual([]);
  });

  it('does not change the state it was given', () => {
    const before = run([[heads({ Piano: .5 }), 0]]);
    const copy = JSON.parse(JSON.stringify(before));
    updateInstruments(before, heads({}), 20000, INSTRUMENT_DEFAULTS);
    expect(before).toEqual(copy);
  });
});
