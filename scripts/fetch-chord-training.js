// Fetch the extra chord collections the chord prior learns from (scripts/build-chord-prior.js), pinned:
//   - ChoCo's converted (Harte) annotations for its open, non-benchmark partitions (CC BY 4.0), via a sparse git clone;
//   - Chordonomicon v2 (CC BY-NC 4.0; SeeSound is non-commercial), checked against its SHA-256.
//   node scripts/fetch-chord-training.js [--no-chordonomicon]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { OPEN_CHOCO_PARTITIONS } from './build-chord-prior.js';

const RAW = 'data/progressions/raw';
const CHOCO_COMMIT = '5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a';
const CHORDONOMICON = {
  url: 'https://huggingface.co/datasets/ailsntua/Chordonomicon/resolve/f3a8b678bd65639c01caa342921733f1db01be23/chordonomicon_v2.csv',
  sha256: '9d2f4ccdc876a4e816712f128e4772b2af558c2a2923cce5be3a0364fbad9a8d',
};

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });

function fetchChoco() {
  const folder = join(RAW, 'choco-open');
  if (!existsSync(folder)) git(RAW, 'clone', '-q', '--filter=blob:none', '--no-checkout', 'https://github.com/smashub/choco.git', 'choco-open');
  // Some raw ChoCo files have names Windows cannot store; the sparse checkout below never writes them.
  git(folder, 'config', 'core.protectNTFS', 'false');
  git(folder, 'sparse-checkout', 'set', '--no-cone',
    ...OPEN_CHOCO_PARTITIONS.flatMap((name) => [`partitions/${name}/choco/jams-converted/*`, `partitions/${name}/choco/*/jams-converted/*`]));
  git(folder, 'checkout', '-q', CHOCO_COMMIT);
  console.log(`ChoCo open partitions checked out at ${CHOCO_COMMIT.slice(0, 7)}.`);
}

async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function fetchChordonomicon() {
  const folder = join(RAW, 'chordonomicon');
  const path = join(folder, 'chordonomicon_v2.csv');
  if (!existsSync(path) || await sha256(path) !== CHORDONOMICON.sha256) {
    await mkdir(folder, { recursive: true });
    const response = await fetch(CHORDONOMICON.url, { signal: AbortSignal.timeout(15 * 60 * 1000) });
    if (!response.ok) throw new Error(`Chordonomicon: HTTP ${response.status}`);
    await writeFile(path, new Uint8Array(await response.arrayBuffer()));
  }
  const digest = await sha256(path);
  if (digest !== CHORDONOMICON.sha256) throw new Error(`Chordonomicon checksum mismatch: ${digest}`);
  console.log('Chordonomicon v2 verified.');
}

try {
  const { values } = parseArgs({ options: { 'no-chordonomicon': { type: 'boolean' } } });
  await mkdir(RAW, { recursive: true });
  fetchChoco();
  if (!values['no-chordonomicon']) await fetchChordonomicon();
} catch (error) {
  console.error(`Could not fetch the chord training data: ${error.message}`);
  process.exitCode = 1;
}
