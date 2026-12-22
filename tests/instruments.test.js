import { describe, expect, it } from 'vitest';
import { createInstrumentModel } from '../src/sound/instrumentModel.js';
import MODEL from '../src/sound/instrumentModel.json' with { type: 'json' };
import {
  initialInstruments, INSTRUMENT_DEFAULTS, INSTRUMENT_FAMILIES, shownInstruments, updateInstruments,
} from '../src/sound/instruments.js';
import { EN as en } from '../src/ui/i18n/en.js';
import { JA as ja } from '../src/ui/i18n/ja.js';

const enterOf = (id) => INSTRUMENT_FAMILIES.find((family) => family.id === id).enter;
const run = (frames, options) => frames.reduce((state, [scores, t]) => updateInstruments(state, scores, t, options), initialInstruments);
const idsAfter = (frames) => shownInstruments(run(frames)).map(({ id }) => id);

/** One packed layer holding the given rows. */
const layer = (rows, b) => {
  const scales = rows.map((row) => Math.max(...row.map(Math.abs)) / 127 || 1);
  const bytes = Int8Array.from(rows.flatMap((row, r) => row.map((value) => Math.round(value / scales[r]))));
  return { rows: rows.length, cols: rows[0].length, scales, q: btoa(String.fromCharCode(...new Uint8Array(bytes.buffer))), b };
};
const TINY = {
  families: ['guitar', 'piano'],
  ast: layer([[1, 0], [0, -2]], [0, 1]),
  both: { ast: layer([[1, 0], [0, 1]], [0, 0]), clap: layer([[0, 0, 3], [1, 0, 0]], [0, 0]) },
};

describe('instrument model', () => {
  it('weighs the AudioSet scores alone until the second model is there', () => {
    const { guitar, piano } = createInstrumentModel(TINY)([2, 1]);
    expect(guitar).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
    expect(piano).toBeCloseTo(1 / (1 + Math.exp(1)), 3);
  });

  it('uses both models together', () => {
    const { guitar, piano } = createInstrumentModel(TINY)([2, 1], [1, 0, -1]);
    expect(guitar).toBeCloseTo(1 / (1 + Math.exp(1)), 3);
    expect(piano).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
  });

  it('gives no answer when the inputs do not fit', () => {
    const hear = createInstrumentModel(TINY);
    expect(hear([1, 2, 3])).toBeNull();
    expect(hear([1, 2], [1])).toBeNull();
    expect(hear(undefined)).toBeNull();
  });

  it('ships a model that fits the two sound models, with a reachable level and a name for every family', () => {
    const scores = createInstrumentModel(MODEL)(new Float32Array(527).fill(-6), new Float32Array(512));
    expect(Object.keys(scores)).toEqual(MODEL.families);
    expect(Object.values(scores).every((p) => p >= 0 && p <= 1)).toBe(true);
    for (const { id, enter } of INSTRUMENT_FAMILIES) {
      expect(enter).toBeGreaterThan(.2);
      expect(enter).toBeLessThan(.95);
      expect(en['instrument.' + id]).toBeTruthy();
      expect(ja['instrument.' + id]).toBeTruthy();
    }
  });
});

describe('steady instrument list', () => {
  it('shows likely families strongest first, at most four', () => {
    expect(idsAfter([[{ guitar: .97, drums: .96, bass: .94, piano: .95, voice: .98 }, 0]])).toEqual(['voice', 'guitar', 'drums', 'piano']);
  });

  it('shows a family only from its own level', () => {
    const level = enterOf('piano');
    expect(idsAfter([[{ piano: level - .02 }, 0]])).toEqual([]);
    expect(idsAfter([[{ piano: level + .02 }, 0]])).toEqual(['piano']);
  });

  it('keeps a shown family while it is a little under its level', () => {
    const dip = enterOf('piano') * (INSTRUMENT_DEFAULTS.exitRatio + .1);
    expect(idsAfter([[{ piano: .95 }, 0], [{ piano: dip }, 20000], [{ piano: dip }, 40000]])).toEqual(['piano']);
  });

  it('holds a family through a short pause, then lets it go', () => {
    const pause = [[{ woodwind: .95 }, 0], [{}, 1500], [{}, 3000]];
    expect(idsAfter(pause)).toEqual(['woodwind']);
    expect(idsAfter([...pause, [{}, 9000], [{}, 15000]])).toEqual([]);
  });

  it('does not change the state it was given', () => {
    const before = run([[{ piano: .95 }, 0]]);
    const copy = JSON.parse(JSON.stringify(before));
    updateInstruments(before, {}, 20000, INSTRUMENT_DEFAULTS);
    expect(before).toEqual(copy);
  });
});
