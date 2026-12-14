import { expect, it } from 'vitest';
import { parseMpb, parsePop, parseRwc, parseHindi, catalogEntries } from '../scripts/progressions/international.js';
import { normalizedSongId } from '../src/progressions/alignment.js';
import songs from '../src/progressions/songs.json' with { type: 'json' };

it('reads Chinese titles and changes key at the annotated timestamp', () => {
  const song = parsePop('晴天', '周杰伦', '0 1 C:maj7\n1 2 G:7\n2 3 D:min\n3 4 A:maj', '0 2 C:maj\n2 4 D:min');
  expect(song.sections.map((part) => part.degrees)).toEqual(['AO', 'BO']);
  expect(song.id).toBe('晴天|周杰伦');
});

it('reads quoted Portuguese titles and marks altered fifths as boundaries', () => {
  const rows = 'corpus_id,composition_id,composition_name,chord_symbol,root,key,mode\n' +
    ['*m7','*7','*Ø','*M7','*6','*7'].map((symbol,i) => `JOBIM,1,"O, amor",${symbol},${i},0,major`).join('\n');
  expect(parseMpb(rows, 'corpus_id,composer\nJOBIM,Tom Jobim')[0]).toMatchObject({ title: 'O, amor', sequence: 'BC-GIK' });
});

it('preserves Japanese performer aliases and rejects missing annotations', () => {
  const track = { file_metadata: { title: 'Eien no replica' }, sandbox: { performers: ['Kazuo Nishi'] }, annotations: [] };
  expect(() => parseRwc(track)).toThrow(/chord/i);
  expect(catalogEntries([{ id: 'a|b', sequence: 'AO', aliases: ['別名|歌手'] }])).toMatchObject({ '別名|歌手': 'AO' });
});

it('keeps Hindi song excerpts separate from complete charts', () => {
  const excerpts = parseHindi('  "tum hi ho": {\n' + ['Am','F','C','G','Am','F'].map((name) => `{ name: "${name}" }`).join(',') + '\n  }');
  expect(excerpts[0]).toMatchObject({ id: 'tum hi ho|arijit singh', partial: true, sequence: 'TKAOTK' });
  expect(parseHindi('')).toEqual([]);
});

it.each([['晴天','周杰伦'],['Agnus sei','João Bosco'],['永遠のレプリカ','西一男'],['Tum Hi Ho','Arijit Singh'],['तुम ही हो','अरिजीत सिंह']])('ships a lookup for %s', (title,artist) => {
  expect(songs[normalizedSongId({ title, artist })]).toBeTruthy();
});

it('reads the pinned POP909 inline sheet format and validates its columns', async () => {
  const { popIndex } = await import('../scripts/progressions/international.js');
  const row = (fields) => '<row r="1">' + fields.map((value, i) =>
    `<c r="${'ABC'[i]}1" t="inlineStr"><is><t>${value}</t></is></c>`).join('') + '</row>';
  expect(popIndex(row(['id', 'name', 'artist']) + row(['001', '&#25105;', 'A &amp; B']))).toEqual([['001', '我', 'A & B']]);
  expect(() => popIndex(row(['001']))).toThrow(/index row/);
});

it('derives an RWC key from durations and looks up original performer spellings', () => {
  const data = ['C:maj','F:maj','G:7','C:maj'].map((value) => ({ value, duration: 2 }));
  const song = parseRwc({ file_metadata: { title: 'Eien no replica' }, sandbox: { performers: ['Kazuo Nishi'] },
    annotations: [{ namespace: 'chord', data }] });
  expect(song.sequence).toBe('AKOA');
  expect(song.aliases).toContain('永遠のレプリカ|西一男');
  expect(song.sections[0].tonic).toBe(0);
  expect(catalogEntries([{ ...song, partial: true }])[song.id]).toEqual({ excerpt: 'AKOA' });
});

it('skips unsupported excerpts and retains complete data over colliding aliases', () => {
  expect(parseHindi('  "unknown": {\n  }\n  "tum hi ho": {\n  }')).toEqual([]);
  const complete = { id: 'original|artist', sequence: 'AO' };
  const other = { id: 'another|artist', sequence: 'KA', aliases: [complete.id] };
  expect(catalogEntries([complete, other])[complete.id]).toBe('AO');
});

it('keeps RWC sequences without estimating a key from silence', () => {
  const track = { file_metadata: { title: 'Unknown' }, sandbox: { performers: ['Artist'] },
    annotations: [{ namespace: 'chord', data: [{ value: 'N', duration: 2 }] }] };
  expect(parseRwc(track)).toMatchObject({ sequence: '', sections: [] });
  const song = parsePop('夜', '歌手', '0 1 N\n1 2 C:maj\n2 3 B:dim\n3 4 G:7', '0 4 C:maj');
  expect(song.sections[0].degrees).toBe('A-O');
});
