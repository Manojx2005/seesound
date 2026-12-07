import { describe, expect, test } from 'vitest';
import { FAMILIES, MUSIC_LABEL } from '../src/genre/taxonomy.js';
import {
  SCHEMAS, checkConcertSources, checkGenreMap, checkManifest, parseCsv, toRecords,
} from '../scripts/lib/dataChecks.js';

const taxonomy = { musicLabel: MUSIC_LABEL, families: FAMILIES };
const csv = (header, ...lines) => parseCsv([header.join(','), ...lines].join('\n'));
const clip = (id, genre, family, duration = '30') => `${id},a/${id}.wav,GTZAN,research-only,${genre},${family},${duration},`;

describe('parseCsv', () => {
  test('handles quotes, escaped quotes, CRLF, a BOM and blank lines', () => {
    const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
  });

  test('keeps a last line without a newline', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('toRecords', () => {
  test('reports an empty file and a wrong header', () => {
    expect(toRecords([], ['a']).headerError).toMatch(/empty/);
    expect(toRecords([['b']], ['a']).headerError).toMatch(/header should be "a"/);
  });
});

describe('checkManifest', () => {
  test('accepts valid rows and counts clips per family', () => {
    const result = checkManifest(csv(SCHEMAS.manifest, clip('c1', 'Jazz', 'jazz'), clip('c2', 'Techno', 'electronic')), taxonomy);
    expect(result.errors).toEqual([]);
    expect(result.stats.clips).toBe(2);
    expect(result.stats.perFamily.jazz).toBe(1);
  });

  test('catches typos, wrong families, duplicates and missing fields', () => {
    const rows = csv(SCHEMAS.manifest,
      clip('c1', 'jazz', 'jazz'), // lowercase genre
      clip('c2', 'Techno', 'rock'), // wrong family
      clip('c2', 'Jazz', 'jazzz'), // duplicate id + unknown family
      ',,,,Jazz,jazz,abc,', // empty fields + bad duration
      'c5,x.wav,GTZAN,research-only,Jazz,jazz', // missing column
    );
    const { errors } = checkManifest(rows, taxonomy);
    const text = errors.join('\n');
    expect(text).toMatch(/"jazz" is not a genre/);
    expect(text).toMatch(/"Techno" belongs to family "electronic", not "rock"/);
    expect(text).toMatch(/"c2" is used twice/);
    expect(text).toMatch(/"jazzz" is not a family id/);
    expect(text).toMatch(/clip_id is empty/);
    expect(text).toMatch(/file is empty/);
    expect(text).toMatch(/source is empty/);
    expect(text).toMatch(/license is empty/);
    expect(text).toMatch(/duration_s "abc"/);
    expect(text).toMatch(/line 6: has 6 columns, expected 8/);
  });

  test('warns about short clips and missing coverage, not errors', () => {
    const { errors, warnings } = checkManifest(csv(SCHEMAS.manifest, clip('c1', 'Jazz', 'jazz', '5')), taxonomy);
    expect(errors).toEqual([]);
    expect(warnings.join('\n')).toMatch(/5s/);
    expect(warnings.join('\n')).toMatch(/1 clips so far/);
    expect(warnings.join('\n')).toMatch(/family "jazz" has 1 clips/);
  });

  test('a header-only file has no errors', () => {
    expect(checkManifest(csv(SCHEMAS.manifest), taxonomy).errors).toEqual([]);
  });

  test('a wrong header stops the check', () => {
    expect(checkManifest(parseCsv('id,file\n'), taxonomy)).toMatchObject({ stats: null });
  });
});

describe('checkGenreMap', () => {
  test('validates mappings and catches duplicates', () => {
    const rows = csv(SCHEMAS.genreMap, 'GTZAN,jazz,Jazz,jazz', 'GTZAN,jazz,Jazz,jazz', ',metal,Heavy metal,rock');
    const { errors, stats } = checkGenreMap(rows, taxonomy);
    expect(stats.mappings).toBe(3);
    expect(errors.join('\n')).toMatch(/mapped twice/);
    expect(errors.join('\n')).toMatch(/source and source_genre are required/);
  });

  test('reports a wrong header', () => {
    expect(checkGenreMap(parseCsv('a\n'), taxonomy).errors[0]).toMatch(/header/);
  });
});

describe('checkConcertSources', () => {
  test('requires https urls and a licence, warns below 10 videos', () => {
    const rows = csv(SCHEMAS.concertSources,
      'https://example.com/v,CC-BY-4.0,4:10,guitar,dark',
      'own-recording,own,2:00,drums,bright',
      'http://bad.example,,1:00,piano,bright');
    const { errors, warnings } = checkConcertSources(rows);
    expect(errors.join('\n')).toMatch(/line 4: url must start with https/);
    expect(errors.join('\n')).toMatch(/line 4: license is empty/);
    expect(errors).toHaveLength(2);
    expect(warnings[0]).toMatch(/3 videos/);
  });

  test('reports a wrong header', () => {
    expect(checkConcertSources(parseCsv('a\n')).errors[0]).toMatch(/header/);
  });
});
