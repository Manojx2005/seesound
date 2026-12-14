import { expect, it } from 'vitest';
import { parseUfret, parseFolder } from '../scripts/progressions/ufret.js';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

it('extracts ordered ruby chords only and ignores scripts, readings and lyrics', () => {
  const html = '<title>星空 / 青空 (ギターコード譜) - U-フレット</title>' +
    '<script>throw Error("never execute")</script><ruby>空<rt>そら</rt></ruby>' +
    '<ruby>詞<rt>Cmaj7</rt><rt>G/B</rt><rt>Am7</rt><rt>Fadd9</rt><rt>C</rt></ruby>';
  expect(parseUfret(html)).toEqual({ id: '星空|青空', sequence: 'AOTKA' });
});

it('accepts bracketed U-FRET input and reduces embellishments without crossing unsupported chords', () => {
  const text = '[C][C7][Gsus4][AmM7][Fadd9][C][N.C.][Bdim][D♭m7][F#m7-5][C/E]';
  expect(parseUfret(text, '歌手 - 曲名.txt')).toEqual({ id: '曲名|歌手', sequence: 'AOTKA-D-A' });
});

it('recognizes data attributes, skips duplicate nested labels and decodes entities', () => {
  const html = '<meta property="og:title" content="Night / A &amp; B - U-FRET">' +
    ['C', 'D7', 'Em', 'F', 'G'].map((name) => `<span data-chord="${name}"><rt>${name}</rt></span>`).join('');
  expect(parseUfret(html)).toEqual({ id: 'night|a b', sequence: 'AEJKO' });
});

it('fails explicitly for missing names, empty charts, or too few changes', () => {
  expect(() => parseUfret('[C][G]')).toThrow(/artist/i);
  expect(() => parseUfret('<script>const s="[C][G][Am][F][C]"</script>', 'Band - Song.html')).toThrow(/chord/i);
  expect(() => parseUfret('[C][G][Am][F]', 'Band - Song.txt')).toThrow(/five/i);
});

it('builds a deterministic local catalog and reports bad files without writing a partial result', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'seesound-ufret-'));
  try {
    await writeFile(join(dir, 'Band - Song.txt'), '[C][G][Am][F][C]');
    await writeFile(join(dir, 'ignored.json'), '{}');
    expect(await parseFolder(dir)).toEqual({ 'song|band': 'AOTKA' });
    await writeFile(join(dir, 'empty.html'), '');
    await expect(parseFolder(dir)).rejects.toThrow(/empty.html/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
