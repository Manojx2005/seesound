// Pure checks for the data teammate's CSV files. Each check returns
// { errors: string[], warnings: string[], stats } and never throws on bad data.

export const SCHEMAS = Object.freeze({
  manifest: ['clip_id', 'file', 'source', 'license', 'true_genre', 'true_family', 'duration_s', 'notes'],
  genreMap: ['source', 'source_genre', 'true_genre', 'true_family'],
  concertSources: ['url', 'license', 'length', 'instruments', 'lighting'],
});

export const TARGETS = Object.freeze({ clips: 60, families: 8, clipsPerFamily: 5 });

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, ''); // Excel adds a BOM
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

/** Turn parsed rows into objects, checking the header matches the schema exactly. */
export function toRecords(rows, expectedHeader) {
  if (rows.length === 0) return { records: [], headerError: 'the file is empty (it needs at least the header row)' };
  const header = rows[0].map((h) => h.trim());
  if (header.join(',') !== expectedHeader.join(',')) {
    return { records: [], headerError: `header should be "${expectedHeader.join(',')}" but is "${header.join(',')}"` };
  }
  const records = rows.slice(1).map((cells, i) => ({
    line: i + 2,
    cellCount: cells.length,
    ...Object.fromEntries(expectedHeader.map((key, j) => [key, (cells[j] ?? '').trim()])),
  }));
  return { records, headerError: null };
}

function taxonomyIndex(taxonomy) {
  const familyIds = new Set(taxonomy.families.map((f) => f.id));
  const familyOfGenre = new Map(taxonomy.families.flatMap((f) => f.genres.map((g) => [g, f.id])));
  return { familyIds, familyOfGenre };
}

function checkGenreAndFamily(record, index, errors) {
  const where = `line ${record.line}`;
  if (!index.familyIds.has(record.true_family)) {
    errors.push(`${where}: true_family "${record.true_family}" is not a family id in data/taxonomy.json`);
  }
  const genreFamily = index.familyOfGenre.get(record.true_genre);
  if (!genreFamily) {
    errors.push(`${where}: true_genre "${record.true_genre}" is not a genre in data/taxonomy.json (check spelling and capitals)`);
  } else if (index.familyIds.has(record.true_family) && genreFamily !== record.true_family) {
    errors.push(`${where}: "${record.true_genre}" belongs to family "${genreFamily}", not "${record.true_family}"`);
  }
}

function checkCellCounts(records, width, errors) {
  records.filter((r) => r.cellCount !== width)
    .forEach((r) => errors.push(`line ${r.line}: has ${r.cellCount} columns, expected ${width} (a comma inside a value needs "quotes")`));
}

export function checkManifest(rows, taxonomy) {
  const { records, headerError } = toRecords(rows, SCHEMAS.manifest);
  if (headerError) return { errors: [headerError], warnings: [], stats: null };
  const errors = [];
  const warnings = [];
  const index = taxonomyIndex(taxonomy);
  const seen = new Set();
  checkCellCounts(records, SCHEMAS.manifest.length, errors);

  for (const r of records) {
    const where = `line ${r.line}`;
    if (!r.clip_id) errors.push(`${where}: clip_id is empty`);
    else if (seen.has(r.clip_id)) errors.push(`${where}: clip_id "${r.clip_id}" is used twice`);
    seen.add(r.clip_id);
    if (!r.file) errors.push(`${where}: file is empty`);
    if (!r.source) errors.push(`${where}: source is empty`);
    if (!r.license) errors.push(`${where}: license is empty (write "research-only" if unsure)`);
    const duration = Number(r.duration_s);
    if (!(duration > 0)) errors.push(`${where}: duration_s "${r.duration_s}" must be a number of seconds above 0`);
    else if (duration < 8) warnings.push(`${where}: clip is ${duration}s; the model listens to 8s, so shorter clips are less reliable`);
    checkGenreAndFamily(r, index, errors);
  }

  const perFamily = Object.fromEntries(taxonomy.families.map((f) => [f.id, 0]));
  records.forEach((r) => { if (r.true_family in perFamily) perFamily[r.true_family] += 1; });
  const familiesCovered = Object.values(perFamily).filter((n) => n > 0).length;
  if (records.length < TARGETS.clips) warnings.push(`${records.length} clips so far; the day-1 target is ${TARGETS.clips}`);
  if (familiesCovered < TARGETS.families) warnings.push(`${familiesCovered} families covered; the target is ${TARGETS.families}`);
  Object.entries(perFamily)
    .filter(([, n]) => n > 0 && n < TARGETS.clipsPerFamily)
    .forEach(([id, n]) => warnings.push(`family "${id}" has ${n} clips; aim for at least ${TARGETS.clipsPerFamily}`));

  return { errors, warnings, stats: { clips: records.length, familiesCovered, perFamily } };
}

export function checkGenreMap(rows, taxonomy) {
  const { records, headerError } = toRecords(rows, SCHEMAS.genreMap);
  if (headerError) return { errors: [headerError], warnings: [], stats: null };
  const errors = [];
  const index = taxonomyIndex(taxonomy);
  const seen = new Set();
  checkCellCounts(records, SCHEMAS.genreMap.length, errors);
  for (const r of records) {
    const key = `${r.source}/${r.source_genre}`;
    if (!r.source || !r.source_genre) errors.push(`line ${r.line}: source and source_genre are required`);
    else if (seen.has(key)) errors.push(`line ${r.line}: "${key}" is mapped twice`);
    seen.add(key);
    checkGenreAndFamily(r, index, errors);
  }
  return { errors, warnings: [], stats: { mappings: records.length } };
}

export function checkConcertSources(rows) {
  const { records, headerError } = toRecords(rows, SCHEMAS.concertSources);
  if (headerError) return { errors: [headerError], warnings: [], stats: null };
  const errors = [];
  const warnings = [];
  checkCellCounts(records, SCHEMAS.concertSources.length, errors);
  for (const r of records) {
    if (!/^https:\/\//.test(r.url) && r.url !== 'own-recording') errors.push(`line ${r.line}: url must start with https:// (or be "own-recording")`);
    if (!r.license) errors.push(`line ${r.line}: license is empty; only use videos whose licence you know`);
  }
  if (records.length < 10) warnings.push(`${records.length} videos so far; the day-1 target is 10`);
  return { errors, warnings, stats: { videos: records.length } };
}
