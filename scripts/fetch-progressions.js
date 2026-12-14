import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const raw = 'data/progressions/raw';
const github = 'https://raw.githubusercontent.com';
const mpb = 'ProjetoMPB/mpb-corpus/e6dcf1f93e7f013e34e830f9d7f4332fa8e5394e';
const rwc = 'smashub/choco/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/partitions/rwc-pop/choco/jams';

async function download(path, file) {
  const response = await fetch(`${github}/${path}`, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  await writeFile(join(raw, file), new Uint8Array(await response.arrayBuffer()));
}

try {
  await mkdir(join(raw, 'rwc-pop'), { recursive: true });
  await download('music-x-lab/POP909-Dataset/d83e6edba6872a704f5d3b8b32f5cb540088dae6/POP909.zip', 'POP909.zip');
  await download(`${mpb}/dataset_aggregated/harmony.csv`, 'harmony.csv');
  await download(`${mpb}/metadata/corpora.csv`, 'corpora.csv');
  await download('offxronit121/hindi-chords/bd0d1ca0ca6c79fa2ae79208c57ef6d6442a76ee/services/songDatabase.ts', 'songDatabase.ts');
  for (let start = 0; start < 100; start += 5) {
    await Promise.all(Array.from({ length: 5 }, (_, index) => {
      const file = `rwc-pop_${start + index}.jams`;
      return download(`${rwc}/${file}`, `rwc-pop/${file}`);
    }));
  }
  console.log('Downloaded POP909, MPB, RWC-Pop and Hindi Chords.');
} catch (error) {
  console.error(`Could not fetch progressions: ${error.message}`);
  process.exitCode = 1;
}
