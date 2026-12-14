import { expect, it } from 'vitest';
import { parseMpb, parsePop, parseChoco, parseHindi, catalogEntries } from '../scripts/progressions/international.js';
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
  expect(() => parseChoco(track)).toThrow(/chord/i);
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
  const song = parseChoco({ file_metadata: { title: 'Eien no replica' }, sandbox: { performers: ['Kazuo Nishi'] },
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
  expect(parseChoco(track)).toMatchObject({ sequence: '', sections: [] });
  const song = parsePop('夜', '歌手', '0 1 N\n1 2 C:maj\n2 3 B:dim\n3 4 G:7', '0 4 C:maj');
  expect(song.sections[0].degrees).toBe('A-O');
});

it('reads bare major roots and inversions in ChoCo charts', () => {
  const data = ['C','F/3','G:7','C','A:min'].map((value) => ({ value, duration: 2 }));
  const song = parseChoco({ file_metadata: { title: 'Test' }, sandbox: { performers: ['Band'] },
    annotations: [{ namespace: 'chord', data }] });
  expect(song.sequence).toBe('AKOAT');
});

it('uses only the chart IDs present in the pinned ChoCo release', async () => {
  const { filenames } = await import('../scripts/progressions/choco.js');
  const files = filenames('isophonics');
  expect(new Set(files).size).toBe(225);
  expect(files).not.toContain('isophonics_199.jams');
  expect(files.at(-1)).toBe('isophonics_292.jams');
});

it('handles missing beat numbers without changing strings or accepting other invalid JSON', async () => {
  const { parseJams } = await import('../scripts/progressions/international.js');
  expect(parseJams('{\n  "value": NaN,\n  "title": "NaN"\n}')).toEqual({ value: null, title: 'NaN' });
  expect(() => parseJams('{"time": NaN}')).toThrow();
});

it.each(['here comes the sun|the beatles', 'nothing else matters|metallica', 'killing me|robbie williams'])('ships the ChoCo chart for %s', (id) => {
  expect(songs[id]).toMatch(/[A-X]{5}/);
});

it('ships Japanese lead-sheet names, separate cover references and Hindi excerpts', () => {
  expect(songs['上を向いて歩こう|坂本九'].excerpt).toHaveLength(63);
  expect(songs['sukiyaki|kyu sakamoto']).toEqual(songs['上を向いて歩こう|坂本九']);
  expect(songs['長い間|kiroro'].cover).toBe(songs['很爱很爱你|刘若英']);
  expect(songs['iktara|kavita seth'].excerpt).toHaveLength(5);
  expect(songs['channa mereya|arijit singh'].excerpt.length).toBeGreaterThan(30);
});

it('uses the measured demo chart for all Channa Mereya spellings and handles missing chords', async () => {
  const { addReferences, leadSheetSequence } = await import('../scripts/progressions/international.js');
  const sheet = { annotations: [{ namespace: 'chord_m21_leadsheet', data: ['G','Am7','Bm','C','D9'].map((value) => ({ value })) }] };
  const demo = { title: 'Channa Mereya', chords: 'Am F Dm C:2 G:2 | Am' };
  const original = { id: 'channa mereya|arijit singh', aliases: ['चन्ना मेरेया|अरिजीत सिंह'], partial: true };
  const unrelated = { id: 'other|artist', sequence: 'ABCDE' };
  const entries = catalogEntries(addReferences([original, unrelated], sheet, demo));
  expect(entries['चन्ना मेरेया|अरिजीत सिंह']).toEqual({ excerpt: 'TKFAOT' });
  expect(entries['other|artist']).toBe('ABCDE');
  expect(entries['sukiyaki|kyu sakamoto'].excerpt).toBe('OTXAE');
  expect(leadSheetSequence(['G','Bdim','C'])).toBe('O-A');
  expect(() => addReferences([], sheet, { chords: 'C G' })).toThrow(/Incomplete/);
});
