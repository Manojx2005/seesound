import { describe, expect, it } from 'vitest';
import { billboardTokens, countSong, emptyCounts, priorFromCounts } from '../scripts/build-chord-prior.js';
import { excerpt, splitOf, titleKey } from '../scripts/lib/songBench.js';
import { chordCandidates, smoothChord } from '../src/sound/harmony/chord.js';
import { changeCost, DEFAULT_CHORD_MODEL, qualityBonus } from '../src/sound/harmony/prior.js';
import { automaticGain, biquad, cheapPhone } from '../src/sound/eval/degrade.js';
import { chartBlocks, renderSong, voicing } from '../src/sound/eval/songRender.js';

const BILLBOARD = `# title: Example
# tonic: C

0.0\tsilence
1.0\tA, verse, | C:maj | F:maj . | G:7 | C:maj |
5.0\t| A:min | N | C:maj |
9.0\tend
`;

describe('learning chord habits from Billboard charts', () => {
  it('reads bar tokens, repeats "." and breaks on silence and N', () => {
    expect(billboardTokens(BILLBOARD)).toEqual([null, 'C:maj', 'F:maj', 'F:maj', 'G:7', 'C:maj', 'A:min', null, 'C:maj', null]);
  });

  it('counts qualities per token and transitions per change, relative to the previous root', () => {
    const counts = countSong(emptyCounts(), billboardTokens(BILLBOARD));
    const prior = priorFromCounts(counts);
    const q = (name) => prior.qualities.indexOf(name);
    expect(counts.quality[q('major')]).toBe(5);
    expect(counts.quality[q('7')]).toBe(1);
    expect(counts.transition[q('major')][5][q('major')]).toBe(1); // C → F: up a fourth
    expect(counts.transition[q('major')][2][q('7')]).toBe(1); // F → G7: up a whole step
    expect(counts.transition[q('7')][5][q('major')]).toBe(1); // G7 → C
    expect(counts.transition[q('major')][9][q('minor')]).toBe(1); // C → Am
    expect(prior.change[q('major')][0][q('major')]).toBeNull(); // staying is not a change
  });

  it('does not change the counts it was given', () => {
    const counts = emptyCounts();
    countSong(counts, ['C:maj', 'G:maj']);
    expect(counts.quality.every((n) => n === 0)).toBe(true);
  });
});

describe('the learned prior in the detector', () => {
  it('holds back power and sus chords but not triads or sevenths', () => {
    expect(qualityBonus('major')).toBe(0);
    expect(qualityBonus('7')).toBe(0);
    expect(qualityBonus('5')).toBeLessThan(0);
    expect(qualityBonus('sus4')).toBeLessThan(0);
    expect(qualityBonus('5')).toBeGreaterThanOrEqual(DEFAULT_CHORD_MODEL.qualityFloor);
  });

  it('makes common changes cheaper than rare ones, and staying free', () => {
    const C = { root: 0, quality: 'major' };
    expect(changeCost(C, C)).toBe(0);
    const toG = changeCost(C, { root: 7, quality: 'major' });
    const toFsharp = changeCost(C, { root: 6, quality: 'major' });
    expect(toG).toBeLessThan(DEFAULT_CHORD_MODEL.changeBase);
    expect(toFsharp).toBeGreaterThan(toG);
  });

  it('falls back to a uniform cost when the change weight is zero', () => {
    const flat = { ...DEFAULT_CHORD_MODEL, changeWeight: 0, changeBase: .16 };
    expect(changeCost({ root: 0, quality: 'major' }, { root: 6, quality: 'dim' }, flat)).toBe(.16);
  });

  it('reads a triad with a quiet third as the triad, not a power chord', () => {
    const chroma = Array(12).fill(0);
    chroma[0] = 1; chroma[7] = .9; chroma[4] = .33; // C, G loud; E quiet
    const history = Array.from({ length: 5 }, () => chordCandidates(chroma, null));
    expect(smoothChord(history)).toMatchObject({ root: 0, quality: 'major' });
  });
});

describe('real-song benchmark', () => {
  it('cuts an excerpt and shifts it to start at zero', () => {
    const chords = [{ time: 0, duration: 10, value: 'A' }, { time: 10, duration: 5, value: 'D' }, { time: 15, duration: 50, value: 'E' }];
    expect(excerpt(chords, 12, 10)).toEqual([{ start: 0, end: 3, label: 'D' }, { start: 3, end: 10, label: 'E' }]);
  });

  it('splits songs stably and matches titles loosely', () => {
    expect(splitOf('isophonics_0')).toBe(splitOf('isophonics_0'));
    expect(titleKey('Here Comes The Sun (Remastered)')).toBe(titleKey('here comes the sun'));
  });

  it('renders a seeded band the same way twice and scores only real chords', () => {
    const song = { id: 't', seed: 5, beat: .5, chords: [{ start: 0, end: 1, label: 'C' }, { start: 1, end: 2, label: 'N' }, { start: 2, end: 3, label: 'A:min/b3' }] };
    const a = renderSong(song, 8000);
    const b = renderSong(song, 8000);
    expect(a.samples).toEqual(b.samples);
    expect(a.blocks).toEqual([{ start: 0, end: 1, root: 0, quality: 'major', bass: 0 }, { start: 2, end: 3, root: 9, quality: 'minor', bass: 0 }]);
    expect(Math.max(...a.samples.subarray(0, 8000).map(Math.abs))).toBeGreaterThan(.01);
    expect(Math.max(...a.samples.map(Math.abs))).toBeLessThanOrEqual(.9 + 1e-6);
  });

  it('voices chords closely above a floor', () => {
    expect(voicing(0, [0, 4, 7], 52)).toEqual([60, 64, 67]);
    expect(voicing(9, [0, 3, 7, 14], 52)).toEqual([57, 59, 60, 64]);
    expect(chartBlocks([{ start: 0, end: 1, label: 'C:(1)' }])).toEqual([]);
  });
});

describe('cheap phone microphone', () => {
  const RATE = 16000;
  const sine = (hz) => Float32Array.from({ length: RATE }, (_, i) => .3 * Math.sin(2 * Math.PI * hz * i / RATE));
  const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

  it('removes most of the bass and keeps the mids', () => {
    expect(rms(biquad(biquad(sine(60), RATE, 'highpass', 180), RATE, 'highpass', 180))).toBeLessThan(.02);
    expect(rms(biquad(sine(1000), RATE, 'highpass', 180))).toBeGreaterThan(.19);
  });

  it('rides a quiet signal up toward the target level', () => {
    const quiet = sine(500).map((v) => v * .05);
    expect(rms(automaticGain(quiet, RATE).subarray(RATE / 2))).toBeGreaterThan(3 * rms(quiet));
  });

  it('returns the same length, inside full scale', () => {
    const out = cheapPhone(sine(440), RATE);
    expect(out).toHaveLength(RATE);
    expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(1);
  });
});

describe('benchmark loading and arrangements', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { benchSong, readSongBench } = await import('../scripts/lib/songBench.js');
  const { COMPING } = await import('../src/sound/eval/songRender.js');

  const jams = (title, n = 8) => ({
    file_metadata: { title },
    annotations: [
      { namespace: 'chord', data: Array.from({ length: n }, (_, i) => ({ time: i * 10, duration: 10, value: i % 2 ? 'G' : 'C:min' })) },
      { namespace: 'beat', data: Array.from({ length: 40 }, (_, i) => ({ time: i * .5, duration: 0, value: 1 })) },
    ],
  });

  it('builds a 40 s excerpt with the median beat period', () => {
    const song = benchSong(jams('Song'), 'x_1');
    expect(song.beat).toBeCloseTo(.5);
    expect(song.chords[0].start).toBe(0);
    expect(song.chords.at(-1).end).toBe(40);
    expect(benchSong(jams('Short', 2), 'x_2')).toBeNull();
  });

  it('reads the partitions and leaves out songs that Billboard also has', async () => {
    const raw = await mkdtemp(join(tmpdir(), 'bench-'));
    try {
      await mkdir(join(raw, 'McGill-Billboard', '0001'), { recursive: true });
      await writeFile(join(raw, 'McGill-Billboard', '0001', 'salami_chords.txt'), '# title: Shared Song\n');
      await mkdir(join(raw, 'McGill-Billboard', 'notes.txt'.replace('.txt', '')), { recursive: true });
      for (const source of ['isophonics', 'uspop2002', 'rwc-pop', 'robbie-williams']) {
        await mkdir(join(raw, source));
        await writeFile(join(raw, source, `${source}_0.jams`), JSON.stringify(jams('Shared Song')));
        for (let i = 1; i <= 6; i += 1) await writeFile(join(raw, source, `${source}_${i}.jams`), JSON.stringify(jams(`Own ${source} ${i}`)));
      }
      const bench = await readSongBench(raw);
      expect(bench.excluded).toBe(4);
      expect(bench.dev.length + bench.test.length).toBe(24);
      expect((await readSongBench(raw, { limit: 2 })).test.length).toBeLessThanOrEqual(2);
    } finally {
      await rm(raw, { recursive: true, force: true });
    }
  });

  it('renders every comping style', () => {
    const seen = new Set();
    for (let seed = 1; seed < 60 && seen.size < COMPING.length; seed += 1) {
      const out = renderSong({ id: "s", seed: Math.imul(seed, 2654435761) >>> 0, beat: .4, chords: [{ start: 0, end: 1.2, label: 'D:7' }, { start: 1.2, end: 2.4, label: 'B:min7' }] }, 8000);
      seen.add(out.arrangement.comping);
      expect(out.samples.some((v) => Math.abs(v) > .005)).toBe(true);
    }
    expect([...seen].sort()).toEqual([...COMPING].sort());
  });
});

describe('more training sources', async () => {
  const { chordonomiconToHarte, chordonomiconTokens, jamsTokens, mixPriors, OPEN_CHOCO_PARTITIONS } = await import('../scripts/build-chord-prior.js');

  it('reads Chordonomicon spellings, telling a sharp "s" from "sus"', () => {
    expect(chordonomiconToHarte('Csmin')).toBe('C#:min');
    expect(chordonomiconToHarte('Csus4')).toBe('C:sus4');
    expect(chordonomiconToHarte('Cssus4')).toBe('C#:sus4');
    expect(chordonomiconToHarte('Bbmaj7')).toBe('Bb:maj7');
    expect(chordonomiconToHarte('A/Cs')).toBe('A:maj');
    expect(chordonomiconToHarte('Dno3d')).toBe('D:5');
    expect(chordonomiconToHarte('Gweird')).toBeNull();
    expect(chordonomiconTokens('<verse_1> C Amin <chorus_1> F G7')).toEqual(['C:maj', 'A:min', 'F:maj', 'G:7']);
  });

  it('reads converted ChoCo JAMS chords', () => {
    const jams = { annotations: [{ namespace: 'key_mode', data: [] }, { namespace: 'chord_harte', data: [{ value: 'C:maj' }, { value: 'N' }, { value: 5 }] }] };
    expect(jamsTokens(jams)).toEqual(['C:maj', 'N', null]);
    expect(jamsTokens({ annotations: [] })).toEqual([]);
  });

  it('never trains on benchmark or share-alike partitions', () => {
    for (const name of ['isophonics', 'uspop2002', 'rwc-pop', 'robbie-williams', 'chordify', 'mozart-piano-sonatas', 'jaah']) {
      expect(OPEN_CHOCO_PARTITIONS).not.toContain(name);
    }
  });

  it('mixes priors in probability space', () => {
    const counts = (tokens) => priorFromCounts(countSong(emptyCounts(), tokens));
    const a = { ...counts(['C:maj', 'G:maj', 'C:maj']), source: 'a' };
    const b = { ...counts(['A:min', 'D:min', 'A:min']), source: 'b' };
    const mixed = mixPriors([{ prior: a, weight: 3 }, { prior: b, weight: 1 }]);
    const q = (name) => a.qualities.indexOf(name);
    const expected = Math.log((3 * Math.exp(a.quality[q('major')]) + Math.exp(b.quality[q('major')])) / 4);
    expect(mixed.quality[q('major')]).toBeCloseTo(expected, 2);
    expect(mixed.change[q('major')][0][q('major')]).toBeNull();
    expect(mixed.source).toBe('75 %: a | 25 %: b');
    expect(() => mixPriors([{ prior: a, weight: 0 }])).toThrow();
  });
});
