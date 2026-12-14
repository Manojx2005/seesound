import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { filenames, partitions } from './progressions/choco.js';

const raw = 'data/progressions/raw';
const github = 'https://raw.githubusercontent.com';
const mpb = 'ProjetoMPB/mpb-corpus/e6dcf1f93e7f013e34e830f9d7f4332fa8e5394e';
const choco = 'smashub/choco/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/partitions';

async function download(path, file) {
  const response = await fetch(`${github}/${path}`, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  await writeFile(join(raw, file), new Uint8Array(await response.arrayBuffer()));
}

try {
  await mkdir(raw, { recursive: true });
  await download(`${choco}/wikifonia/choco/jams/wikifonia_4466.jams`, 'wikifonia_4466.jams');
  await download('SharathK4/Solaris_Studio/31aed6b617c54469c9a8d82d15ee23e2c7140748/Assets/StreamingAssets/Songs/channa_mereya.json', 'channa_mereya.json');
  await download('music-x-lab/POP909-Dataset/d83e6edba6872a704f5d3b8b32f5cb540088dae6/POP909.zip', 'POP909.zip');
  await download(`${mpb}/dataset_aggregated/harmony.csv`, 'harmony.csv');
  await download(`${mpb}/metadata/corpora.csv`, 'corpora.csv');
  await download('offxronit121/hindi-chords/bd0d1ca0ca6c79fa2ae79208c57ef6d6442a76ee/services/songDatabase.ts', 'songDatabase.ts');
  for (const source of Object.keys(partitions)) {
    await mkdir(join(raw, source), { recursive: true });
    const files = filenames(source);
    for (let start = 0; start < files.length; start += 8) {
      await Promise.all(files.slice(start, start + 8).map((file) =>
        download(`${choco}/${source}/choco/jams/${file}`, `${source}/${file}`)));
    }
    console.log(`Downloaded ${files.length} ${source} charts.`);
  }
} catch (error) {
  console.error(`Could not fetch progressions: ${error.message}`);
  process.exitCode = 1;
}
