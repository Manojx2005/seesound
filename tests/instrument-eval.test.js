import { describe, expect, it } from 'vitest';
import map from '../data/instrument_testset/openmic_map.json' with { type: 'json' };
import { familyTruth, rocAuc, scoreFamilies, weakestFirst } from '../eval/instrument_eval.mjs';
import { INSTRUMENT_FAMILIES } from '../src/sound/instruments.js';

const clip = (present, absent, detected = []) => ({ present, absent, detected });

describe('instrument evaluation', () => {
  it('maps each of the 20 OpenMIC instruments to exactly one of our families', () => {
    expect(Object.keys(map.families).sort()).toEqual(INSTRUMENT_FAMILIES.map(({ id }) => id).sort());
    const names = Object.values(map.families).flat();
    expect(names).toHaveLength(20);
    expect(new Set(names).size).toBe(20);
  });

  it('calls a family absent only when all of its instruments were ruled out', () => {
    expect(familyTruth(clip(['violin'], []), ['violin', 'cello'])).toBe(true);
    expect(familyTruth(clip([], ['violin']), ['violin', 'cello'])).toBe(null);
    expect(familyTruth(clip([], ['violin', 'cello']), ['violin', 'cello'])).toBe(false);
    expect(familyTruth(clip([], []), [])).toBe(null);
  });

  it('counts precision and recall on labelled clips and keeps the rest apart', () => {
    const [row] = scoreFamilies([
      clip(['bass'], [], ['bass']), clip(['bass'], [], []), clip([], ['bass'], ['bass']), clip([], [], ['bass']),
    ], { bass: ['bass'] });
    expect(row).toMatchObject({ tp: 1, fn: 1, fp: 1, unknown: 1, precision: .5, recall: .5, f1: .5 });
  });

  it('ranks the weakest family first and skips families without labels', () => {
    const rows = scoreFamilies([clip(['bass', 'piano'], [], ['piano'])], { piano: ['piano'], bass: ['bass'], percussion: [] });
    expect(weakestFirst(rows).map(({ id }) => id)).toEqual(['bass', 'piano']);
  });

  it('computes ROC-AUC', () => {
    expect(rocAuc([.9, .4], [.1, .4])).toBe(.875);
    expect(rocAuc([], [.1])).toBe(null);
  });
});
