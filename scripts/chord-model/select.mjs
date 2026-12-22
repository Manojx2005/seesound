// Pick the training epoch and how far to move from the shipped model, on the tuning songs only (never the test ones),
// with the app's own live tracker, clean and through a cheap phone.
//   node scripts/chord-model/select.mjs <songs.json> <train out dir> <chosen.json> [--alphas 0.25,0.5,1] [--epochs 2,4,6] [--workers n]
// alpha 0 is the shipped model, 1 the trained one. A choice counts only if its mean gain over all sources is above zero.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { compare, SHIPPED, summarize } from './compare.mjs';
import { defaultWorkers } from './pool.mjs';
import { packModel } from './pack-model.mjs';
import { blend } from './weights.mjs';

/** The candidate with the best mean gain, each source and condition counting the same; null if none gains. */
export function bestCandidate(summary) {
  const ranked = Object.entries(Object.groupBy(summary, (r) => r.candidate)).map(([candidate, rows]) => ({
    candidate, gain: rows.reduce((s, r) => s + r.difference, 0) / rows.length, worst: Math.min(...rows.map((r) => r.difference)),
  })).sort((a, b) => b.gain - a.gain);
  return { ranked, best: ranked[0]?.gain > 0 ? ranked[0] : null };
}

if (isMainThread && process.argv[1]?.endsWith('select.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { alphas: { type: 'string', default: '0.25,0.5,1' }, epochs: { type: 'string', default: '2,4,6' }, modes: { type: 'string', default: 'live' }, sources: { type: 'string' }, workers: { type: 'string' } } });
  const [list, trained, output] = positionals;
  if (!output || output.replace(/\\/g, '/').endsWith(SHIPPED)) throw new Error('usage: node scripts/chord-model/select.mjs <songs.json> <train out dir> <chosen.json, not the shipped model>');
  const shipped = JSON.parse(readFileSync(SHIPPED, 'utf8'));
  const dir = join(trained, 'candidates');
  mkdirSync(dir, { recursive: true });
  const candidates = values.epochs.split(',').flatMap((epoch) => values.alphas.split(',').map((alpha) => {
    const path = join(dir, `epoch-${epoch}-alpha-${alpha}.json`);
    writeFileSync(path, JSON.stringify(packModel(blend(shipped, JSON.parse(readFileSync(join(trained, `epoch-${epoch}.json`), 'utf8')), Number(alpha)))));
    return path;
  }));
  const songs = JSON.parse(readFileSync(list, 'utf8')).filter((s) => s.split === 'tune' && (!values.sources || values.sources.split(',').includes(s.source)));
  const results = await compare(songs, candidates, { conditions: ['clean', 'other-phone'], modes: values.modes.split(','), workers: Number(values.workers ?? defaultWorkers()) });
  const { ranked, best } = bestCandidate(summarize(results, candidates));
  for (const { candidate, gain, worst } of ranked) console.log(`${candidate}: mean gain ${(100 * gain).toFixed(2)}, worst set ${(100 * worst).toFixed(2)}`);
  if (best) writeFileSync(output, readFileSync(best.candidate));
  console.log(best ? `chosen: ${best.candidate} → ${output}` : 'no candidate is better than the shipped model on the tuning songs');
}
