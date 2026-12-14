import { describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readdir, rmdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeChord, decodeChord, progressionKey } from '../src/progressions/degrees.js';
import { findProgression, rankCorpus } from '../src/progressions/corpus.js';
import { alignSong, checkSongChords, normalizedSongId } from '../src/progressions/alignment.js';
import { parseBillboard, buildModel, buildLoops, readSongs, splitSongs } from '../scripts/progressions/dataset.js';
import { predictNext } from '../src/learn/predict.js';

const key = { tonic: 0, mode: 'major' };
const chord = (root, quality = 'major') => ({ root, quality });
const axis = [chord(0), chord(7), chord(9, 'minor'), chord(5)];
const encode = (changes, tonic = 0) => changes.map((change) => encodeChord(change, tonic)).join('');
const fixture = (text, title = 'Example') => `# title: ${title}
# artist: Artist
# tonic: C
0\t| ${text} |`;

describe('Billboard input', () => {
  it('reduces extensions, resolves repeats, and keeps unknown chords as boundaries', () => {
    const song = parseBillboard(fixture('C:maj9 . | D:min7/F | G:sus4 | B:dim | F:add9 | C:5') + '\n# tonic: D\n7\t| D:maj | A:7 |');
    expect(song.sequence).toBe(encode([chord(0), chord(2, 'minor'), chord(7)]) + '-' + encode([chord(5)]) + '-' + encode([chord(2), chord(9)]));
    expect(song.sections.map(({ tonic }) => tonic)).toEqual([0, 2]);
    expect(song.sections[1].degrees).toBe(encode([chord(0), chord(7)]));
    expect(parseBillboard(fixture('D:hdim7'))).toBeNull();
  });

  it('infers a minor tonic quality and honors repeated bars', () => {
    const song = parseBillboard(fixture('C:min | Ab:maj | G:7') + ' x2');
    expect(song.sections[0].mode).toBe('minor');
    expect(song.sequence).toBe(encode([chord(0, 'minor'), chord(8), chord(7)]).repeat(2));
  });

  it('deduplicates chart slots by artist and title, retaining the longer sequence', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'seesound-billboard-'));
    try {
      const save = async (id, transcription) => {
        const slot = join(dir, String(id));
        await mkdir(slot);
        await writeFile(join(slot, 'salami_chords.txt'), transcription);
      };
      await save(0, fixture('C:maj | G:maj'));
      await expect(readSongs(dir)).rejects.toThrow('Expected at least 10');
      await Promise.all(Array.from({ length: 9 }, (_, index) => save(index + 1, fixture('C:maj | F:maj', `Title ${index}`))));
      await save(10, fixture('C:maj | G:maj | F:maj', ' Éxample '));
      await writeFile(join(dir, 'README.md'), 'Not an annotation slot');
      const songs = await readSongs(dir);
      expect(songs).toHaveLength(10);
      expect(songs.find(({ id }) => id === 'example|artist').sequence).toBe(encode([chord(0), chord(7), chord(5)]));
    } finally {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          await rm(join(path, 'salami_chords.txt'), { force: true });
          await rmdir(path);
        } else {
          await rm(path);
        }
      }
      await rmdir(dir);
    }
  });
});

describe('corpus progressions', () => {
  it('round-trips degrees and canonicalizes rotation', () => {
    const degrees = encode(axis);
    expect(decodeChord(degrees[2], 2)).toEqual(chord(11, 'minor'));
    expect(encodeChord(chord(0, 'diminished'))).toBe('-');
    expect(decodeChord('-', 0)).toBeNull();
    expect(decodeChord('AB')).toBeNull();
    expect(progressionKey(degrees.slice(1) + degrees[0])).toBe(progressionKey(degrees));
  });

  it('counts distinct songs and displays the played rotation in the detected key', () => {
    const section = { tonic: 0, mode: 'major', degrees: encode(axis).repeat(3) };
    const songs = ['One', 'Two'].map((title) => ({ title, artist: 'Artist', sections: [section] }));
    const loops = buildLoops(songs);
    const rotated = [...axis.slice(1), axis[0]].map((change) => ({ ...change, root: (change.root + 2) % 12 }));
    expect(findProgression(rotated, { ...key, tonic: 2 }, loops)).toMatchObject({
      degrees: ['V', 'vi', 'IV', 'I'], name: 'Axis progression', songCount: 2, examples: songs.map(({ title, artist }) => ({ title, artist })),
    });
    expect(findProgression(axis.slice(1), key, loops)).toBeNull();
    expect(findProgression([...axis.slice(0, 3), chord(1)], key, loops)).toBeNull();
  });

  it('backs off from long contexts and keeps patterns ahead of the corpus', () => {
    const model = buildModel([{ sections: [{ mode: 'major', degrees: encode(axis).repeat(3) }] }]);
    expect(rankCorpus(axis.slice(0, 3), key, model)[0]).toMatchObject({ ...chord(5), basis: 'corpus', matched: 3 });
    expect(rankCorpus([chord(1), axis[2]], { ...key, mode: 'minor' }, model)[0]).toMatchObject({ ...chord(5), matched: 1 });
    expect(rankCorpus([chord(1)], key, model)).toEqual([]);
    expect(predictNext(axis.slice(0, 3), key, { model })).toMatchObject({ root: 5, basis: 'corpus' });
    expect(predictNext([...axis, ...axis.slice(0, 2)], key, { model })).toMatchObject({ root: 9, basis: 'pattern' });
  });

  it('creates a stable, disjoint song holdout', () => {
    const songs = Array.from({ length: 20 }, (_, id) => ({ id: String(id) }));
    const split = splitSongs(songs);
    expect(split.holdout).toHaveLength(2);
    expect(splitSongs([...songs].reverse())).toEqual(split);
    expect(split.train.every((song) => !split.holdout.includes(song))).toBe(true);
  });
});

describe('song chord checks', () => {
  const sequence = encode([...axis, chord(2, 'minor'), chord(4), chord(10)]);
  const transposed = [...axis, chord(2, 'minor'), chord(4)].map((change) => ({ ...change, root: (change.root + 4) % 12 }));

  it('normalizes both metadata fields and skips incomplete identities', () => {
    expect(normalizedSongId({ title: '  It’s déjà-vu! ', artist: 'Ａ Band' })).toBe('its deja vu|a band');
    expect(normalizedSongId({ title: 'がっこう', artist: 'ｶﾞｸ' })).toBe('がっこう|ガク');
    expect(normalizedSongId({ title: 'Only title' })).toBeNull();
  });

  it('checks agreement across keys and flags a poor match only with enough evidence', () => {
    expect(checkSongChords(transposed, sequence)).toEqual({ checked: true, agreement: 1, chordsMismatch: false });
    expect(checkSongChords(transposed.slice(0, 5), sequence)).toBeNull();
    const noisy = transposed.map((change, index) => index === 1 || index === 4 ? chord(11, 'minor') : change);
    expect(checkSongChords(noisy, sequence)).toMatchObject({ agreement: 2 / 3, chordsMismatch: false });
    expect(checkSongChords([1, 3, 5, 7, 9, 11].map((root) => chord(root, 'minor')), sequence)).toMatchObject({ checked: true, chordsMismatch: true });
  });

  it('uses the transposed next chord and rejects ambiguous exits and unknown chords', () => {
    const next = alignSong(transposed, sequence);
    expect(next).toMatchObject({ ...chord(2), basis: 'song', matched: 6 });
    expect(predictNext(transposed, key, { songSequence: sequence })).toMatchObject({ root: 2, basis: 'song' });
    expect(alignSong(axis, encode(axis) + '-')).toBeNull();
    expect(alignSong([...axis, ...axis], encode([...axis, chord(2)]))).toMatchObject({ root: 2, basis: 'song' });
    expect(alignSong(axis, encode([...axis, chord(1), ...axis, chord(2)]))).toBeNull();
    expect(alignSong(axis, encode([...axis, chord(1), ...axis]))).toBeNull();
  });
});

it('labels cover suggestions and requires six exact changes even when transposed', () => {
  const phrase = [...axis, chord(2, 'minor'), chord(4), chord(10)];
  const songSequence = { cover: encode(phrase) };
  const live = phrase.slice(0, 6).map((change) => ({ ...change, root: (change.root + 2) % 12 }));
  expect(predictNext(live, key, { songSequence })).toMatchObject({ root: 0, basis: 'song', fromCover: true });
  expect(predictNext(live.slice(0, 5), key, { songSequence })?.fromCover).toBeUndefined();
  expect(predictNext([chord(3), ...live.slice(1)], key, { songSequence })?.fromCover).toBeUndefined();
});
