import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chordId } from '../src/harmony/theory.js';
import { rankNext, rankTheory } from '../src/learn/predict.js';
import { rankCorpus } from '../src/progressions/corpus.js';
import { decodeChord, UNKNOWN } from '../src/progressions/degrees.js';
import { buildModel, splitSongs } from './progressions/dataset.js';
import { readCatalog } from './progressions/international.js';

const WALL_CLOCK_ZONE = 'Asia/Tokyo';
const HISTORY = 32;
const percent = (hits, total) => `${(100 * hits / total).toFixed(2)}%`;

function evaluate(songs, model) {
  const scores = { 'Theory only': [0, 0], 'Corpus only': [0, 0], Combined: [0, 0], 'Repeats + theory': [0, 0] };
  const topOneChanges = { corrected: 0, regressed: 0 };
  let total = 0;
  for (const song of songs) {
    for (const { tonic, mode, degrees } of song.sections) {
      const key = { tonic, mode };
      for (const phrase of degrees.split(UNKNOWN)) {
        const chords = Array.from(phrase, (degree) => decodeChord(degree, tonic));
        for (let i = 1; i < chords.length; i += 1) {
          const history = chords.slice(Math.max(0, i - HISTORY), i);
          const actual = chordId(chords[i]);
          const rankings = [
            rankTheory(history.at(-1), key),
            rankCorpus(history, key, model),
            rankNext(history, key, { model }),
            rankNext(history, key, { model: null }),
          ];
          const correct = (ranked) => ranked.length > 0 && chordId(ranked[0]) === actual;
          if (correct(rankings[2]) && !correct(rankings[3])) topOneChanges.corrected += 1;
          if (!correct(rankings[2]) && correct(rankings[3])) topOneChanges.regressed += 1;
          Object.values(scores).forEach((score, index) => {
            const guesses = rankings[index].slice(0, 3).map(chordId);
            score[0] += Number(guesses[0] === actual);
            score[1] += Number(guesses.includes(actual));
          });
          total += 1;
        }
      }
    }
  }
  return { scores, total, topOneChanges };
}

function report(date, train, holdout, { scores, total, topOneChanges }) {
  const [theory, corpus, combined] = Object.values(scores);
  const delta = (count) => {
    const points = 100 * count / total;
    return `${points > 0 ? '+' : ''}${points.toFixed(2)} pp`;
  };
  return [
    `# Chord prediction evaluation · ${date}`, '',
    `Billboard, POP909, MPB and four ChoCo partitions supplied ${train.length} training songs and ${holdout.length} held-out songs for ${total.toLocaleString('en-US')} next-chord decisions. Short Hindi excerpts and tracks without usable keys are excluded.`,
    'The split sorts deduplicated song identities by SHA-256 and holds out the first 10%, rounded to whole songs. Corpus counts for this report use the training split. The shipped model uses all eligible songs.',
    '', '| Predictor | Top-1 | Top-3 |', '| --- | ---: | ---: |',
    ...Object.entries(scores).map(([name, hits]) => `| ${name} | ${percent(hits[0], total)} | ${percent(hits[1], total)} |`),
    '', `Corpus minus theory was ${delta(corpus[0] - theory[0])} for top-1 and ${delta(corpus[1] - theory[1])} for top-3. Combined minus corpus was ${delta(combined[0] - corpus[0])} and ${delta(combined[1] - corpus[1])}, respectively.`, '',
    `Compared with repeats + theory, adding the corpus corrected ${topOneChanges.corrected} top-1 decisions and made ${topOneChanges.regressed} previously correct top-1 decisions wrong.`, '',
    'Decisions use reduced annotation changes. POP909 and MPB supply keys, Billboard mode comes from tonic chords, and ChoCo keys are estimated from duration-weighted triads. Unknown chords and key changes end the current context. Missing predictions count as misses. The combined predictor ranks the song’s earlier repeats, corpus candidates and theory in that order. Recognised-song lookup is disabled for the holdout. Theory starts with the existing functional guess, then adds other triads of the target function and primary chords when available.',
    '', 'These are results on annotated changes from the combined training collections. Live chord and key detection errors, recognition accuracy and other repertoires are outside this evaluation.', '',
  ].join('\n');
}

try {
  const folder = process.argv[2] ?? 'data/progressions/raw/McGill-Billboard';
  const date = process.argv[3] ?? new Intl.DateTimeFormat('sv-SE', { timeZone: WALL_CLOCK_ZONE }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Report date must use YYYY-MM-DD.');
  const songs = await readCatalog(folder);
  const { train, holdout } = splitSongs(songs.filter((song) => song.sections.some(({ degrees }) => /[A-X]{2}/.test(degrees))));
  const result = evaluate(holdout, buildModel(train));
  if (!result.total) throw new Error('The holdout contains no evaluable chord transitions.');
  const output = join('eval', 'progressions', date);
  await mkdir(output, { recursive: true });
  const markdown = report(date, train, holdout, result);
  await writeFile(join(output, 'report.md'), markdown);
  console.log(markdown);
} catch (error) {
  console.error(`Could not evaluate progressions: ${error.message}`);
  process.exitCode = 1;
}
