// Checks the real week-1 data files and eval reports (not synthetic rows):
// data/genre_testset/manifest.csv, data/genre_map.csv, data/concert_sources.csv,
// data/taxonomy.json, data/instrument_classes.md and eval/reports/*.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import audiosetLabels from './fixtures/audioset-labels.json';
import { FAMILIES, MUSIC_LABEL } from '../src/genre/taxonomy.js';
import {
  SCHEMAS, TARGETS, checkConcertSources, checkGenreMap, checkManifest, parseCsv, toRecords,
} from '../scripts/lib/dataChecks.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const records = (path, header) => toRecords(parseCsv(read(path)), header).records;
const csvObjects = (path) => {
  const [header, ...rows] = parseCsv(read(path));
  return rows.map((cells) => Object.fromEntries(header.map((key, i) => [key, cells[i]])));
};

const taxonomy = JSON.parse(read('data/taxonomy.json'));
const manifest = records('data/genre_testset/manifest.csv', SCHEMAS.manifest);
const genreMap = records('data/genre_map.csv', SCHEMAS.genreMap);
const concerts = records('data/concert_sources.csv', SCHEMAS.concertSources);

describe('data/taxonomy.json', () => {
  test('is in sync with src/genre/taxonomy.js (run npm run export:taxonomy if this fails)', () => {
    expect(taxonomy.musicLabel).toBe(MUSIC_LABEL);
    expect(taxonomy.families).toEqual(JSON.parse(JSON.stringify(FAMILIES)));
  });
});

describe('data/genre_testset/manifest.csv', () => {
  const result = checkManifest(parseCsv(read('data/genre_testset/manifest.csv')), taxonomy);

  test('passes the data checks with no errors', () => {
    expect(result.errors).toEqual([]);
  });

  test('meets the day-1 targets: 60+ clips, 8+ families, 5+ clips per covered family', () => {
    expect(result.stats.clips).toBeGreaterThanOrEqual(TARGETS.clips);
    expect(result.stats.familiesCovered).toBeGreaterThanOrEqual(TARGETS.families);
    for (const n of Object.values(result.stats.perFamily)) {
      if (n > 0) expect(n).toBeGreaterThanOrEqual(TARGETS.clipsPerFamily);
    }
    expect(result.warnings).toEqual([]);
  });

  test('file paths are relative, use forward slashes and are unique', () => {
    for (const r of manifest) {
      expect(r.file, `line ${r.line}`).not.toMatch(/^([/\\]|[A-Za-z]:)/);
      expect(r.file, `line ${r.line}`).not.toContain('\\');
      expect(r.file, `line ${r.line}`).toMatch(/\.(wav|mp3|flac|ogg)$/);
    }
    expect(new Set(manifest.map((r) => r.file)).size).toBe(manifest.length);
  });

  test('GTZAN clip ids and paths follow gtzan/<genre>/<genre>.<nnnnn>.wav', () => {
    const gtzan = manifest.filter((r) => r.source === 'GTZAN');
    expect(gtzan.length).toBeGreaterThan(0);
    for (const r of gtzan) {
      const m = r.file.match(/^gtzan\/([a-z]+)\/\1\.(\d{5})\.wav$/);
      expect(m, `line ${r.line}: ${r.file}`).not.toBeNull();
      expect(r.clip_id).toBe(`gtzan-${m[1]}-${m[2]}`);
      expect(r.license).toBe('research-only');
    }
  });

  test('FMA clip ids end with the track number in the file name', () => {
    for (const r of manifest.filter((x) => x.source === 'FMA-small')) {
      const m = r.file.match(/^fma_small\/(\d{3})\/(\d{6})\.mp3$/);
      expect(m, `line ${r.line}: ${r.file}`).not.toBeNull();
      expect(m[2].startsWith(m[1])).toBe(true);
      expect(r.clip_id.endsWith(`-${m[2]}`)).toBe(true);
    }
  });

  test('every row agrees with a genre_map.csv mapping for its source', () => {
    for (const r of manifest) {
      const fromSource = genreMap.filter((g) => g.source === r.source);
      expect(fromSource.length, `no genre_map rows for source ${r.source}`).toBeGreaterThan(0);
      const match = fromSource.find((g) => g.true_genre === r.true_genre && g.true_family === r.true_family);
      expect(match, `line ${r.line}: ${r.true_genre}/${r.true_family}`).toBeDefined();
    }
  });

  test('GTZAN rows use exactly the mapping of their folder genre', () => {
    for (const r of manifest.filter((x) => x.source === 'GTZAN')) {
      const folder = r.file.split('/')[1];
      const map = genreMap.find((g) => g.source === 'GTZAN' && g.source_genre === folder);
      expect(map, `line ${r.line}: ${folder} is not in genre_map.csv`).toBeDefined();
      expect([r.true_genre, r.true_family]).toEqual([map.true_genre, map.true_family]);
    }
  });

  test('durations are long enough for the 8 s the model listens to', () => {
    for (const r of manifest) expect(Number(r.duration_s), `line ${r.line}`).toBeGreaterThanOrEqual(8);
  });
});

describe('data/genre_map.csv', () => {
  test('passes the data checks with no errors', () => {
    expect(checkGenreMap(parseCsv(read('data/genre_map.csv')), taxonomy).errors).toEqual([]);
  });

  test('covers all 10 GTZAN genres', () => {
    const gtzan = genreMap.filter((g) => g.source === 'GTZAN').map((g) => g.source_genre).sort();
    expect(gtzan).toEqual(['blues', 'classical', 'country', 'disco', 'hiphop', 'jazz', 'metal', 'pop', 'reggae', 'rock']);
  });
});

describe('data/concert_sources.csv', () => {
  test('passes the data checks with no errors and meets the 10-video target', () => {
    const { errors, warnings, stats } = checkConcertSources(parseCsv(read('data/concert_sources.csv')));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(stats.videos).toBeGreaterThanOrEqual(10);
  });

  test('urls are unique, lengths are m:ss or h:mm:ss, lighting is bright/dark/mixed', () => {
    expect(new Set(concerts.map((c) => c.url)).size).toBe(concerts.length);
    for (const c of concerts) {
      expect(c.length, `line ${c.line}`).toMatch(/^(\d+:)?\d{1,2}:\d{2}$/);
      expect(['bright', 'dark', 'mixed'], `line ${c.line}`).toContain(c.lighting);
      expect(c.instruments.length, `line ${c.line}`).toBeGreaterThan(0);
    }
  });
});

describe('data/instrument_classes.md', () => {
  const md = read('data/instrument_classes.md');
  const chosen = md.split('## Chosen classes')[1].split('\n## ')[0];
  const rows = chosen.split('\n')
    .filter((line) => /^\|\s*\d+\s*\|/.test(line))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

  test('lists 12 classes numbered 1 to 12 with unique names', () => {
    expect(rows.map((r) => Number(r[0]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(new Set(rows.map((r) => r[1])).size).toBe(12);
  });

  test('each class has an Open Images MID and a real AudioSet label', () => {
    const known = new Set(audiosetLabels);
    for (const [, name, openImages, , audioset] of rows) {
      expect(openImages, name).toMatch(/\(`\/m\/[0-9a-z_]+`\)/);
      expect(known.has(audioset), `${name}: "${audioset}"`).toBe(true);
    }
  });
});

describe('eval/reports (baseline genre eval output)', () => {
  const metrics = JSON.parse(read('eval/reports/genre_metrics.json'));
  const perClip = csvObjects('eval/reports/genre_per_clip.csv');
  const ids = metrics.confusion_labels;

  test('was run on the current manifest', () => {
    expect(metrics.n_clips).toBe(manifest.length);
    expect(metrics.manifest_rows).toBe(manifest.length);
    expect(perClip.map((r) => r.clip_id).sort()).toEqual(manifest.map((r) => r.clip_id).sort());
  });

  test('confusion labels are the taxonomy families in order', () => {
    expect(ids).toEqual(taxonomy.families.map((f) => f.id));
  });

  test('confusion matrix rows add up to the clips per true family', () => {
    const cm = metrics.confusion_matrix;
    expect(cm.flat().reduce((a, b) => a + b, 0)).toBe(metrics.n_clips);
    ids.forEach((fid, i) => {
      const n = manifest.filter((r) => r.true_family === fid).length;
      expect(cm[i].reduce((a, b) => a + b, 0), fid).toBe(n);
    });
  });

  test('accuracies match the per-clip results', () => {
    const mean = (key) => perClip.filter((r) => r[key] === 'True').length / perClip.length;
    expect(metrics.top1_family_accuracy).toBeCloseTo(mean('top1_correct'), 10);
    expect(metrics.top3_family_accuracy).toBeCloseTo(mean('top3_correct'), 10);
    expect(metrics.top1_family_accuracy).toBeCloseTo(
      metrics.confusion_matrix.reduce((sum, row, i) => sum + row[i], 0) / metrics.n_clips, 10);
    expect(metrics.top3_family_accuracy).toBeGreaterThanOrEqual(metrics.top1_family_accuracy);
  });

  test('per-clip predictions are consistent with their family scores', () => {
    for (const r of perClip) {
      const scores = Object.fromEntries(ids.map((fid) => [fid, Number(r[`fam_${fid}`])]));
      const best = Math.max(...Object.values(scores));
      expect(scores[r.pred_family], r.clip_id).toBeCloseTo(best, 4);
      expect(r.top1_correct, r.clip_id).toBe(String(r.pred_family === r.true_family ? 'True' : 'False'));
      const top3 = [r.pred_family, r.pred_family_2, r.pred_family_3];
      expect(r.top3_correct, r.clip_id).toBe(top3.includes(r.true_family) ? 'True' : 'False');
    }
  });

  test('genre_confusion.csv holds the same matrix as genre_metrics.json', () => {
    const [header, ...rows] = parseCsv(read('eval/reports/genre_confusion.csv'));
    expect(header.slice(1)).toEqual(ids);
    expect(rows.map((r) => r[0])).toEqual(ids);
    expect(rows.map((r) => r.slice(1).map(Number))).toEqual(metrics.confusion_matrix);
  });

  test('genre_summary.md has the 5 numbered lines', () => {
    const lines = read('eval/reports/genre_summary.md').trim().split('\n');
    expect(lines.map((l) => l.slice(0, 3))).toEqual(['1. ', '2. ', '3. ', '4. ', '5. ']);
  });
});
