import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseReview, reviewAgreement } from '../../src/sound-lab/reports.js';

export async function readSoundReviews(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = entries.filter((file) => file.isFile() && file.name.toLowerCase().endsWith('.json'))
    .sort((a, b) => a.name.localeCompare(b.name));
  const loaded = await Promise.allSettled(files.map(async ({ name }) => parseReview(await readFile(join(directory, name), 'utf8'))));
  const valid = loaded.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []);
  return { ...reviewAgreement(valid), rejected: loaded.length - valid.length };
}
