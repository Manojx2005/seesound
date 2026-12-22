// Download the openly licensed training sets from their official hosts. Lists them with sizes and licences unless
// --yes is given: ask the project owner first (CLAUDE.md), then run it.
//   node scripts/chord-model/fetch-open.mjs <folder outside the repository> [--yes] [--only guitarset,winterreise,aam,choco]
// Each file is checked against the MD5 its page publishes and logged in <folder>/downloads.json. Only the first 3 GB of
// AAM's 14.7 GB archive are taken: zip-stream.mjs reads a cut-off archive and checks each file in it by itself.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { finished } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { filenames, partitions } from '../progressions/choco.js';

const zenodo = (record, file) => ({ page: `https://zenodo.org/records/${record}`, url: `https://zenodo.org/records/${record}/files/${file}?download=1` });
const CHOCO = '5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a';

export const OPEN_FILES = Object.freeze([
  { set: 'guitarset', name: 'GuitarSet', file: 'audio_mono-mic.zip', ...zenodo(3371780, 'audio_mono-mic.zip'), licence: 'CC BY 4.0', bytes: 656927981, md5: '275966d6610ac34999b58426beb119c3' },
  { set: 'guitarset', name: 'GuitarSet', file: 'annotation.zip', ...zenodo(3371780, 'annotation.zip'), licence: 'CC BY 4.0', bytes: 39132574, md5: 'b39b78e63d3446f2e54ddb7a54df9b10' },
  { set: 'winterreise', name: 'Schubert Winterreise Dataset v2.1', file: 'Schubert_Winterreise_Dataset_v2-1.zip', ...zenodo(10839767, 'Schubert_Winterreise_Dataset_v2-1.zip'), licence: 'CC BY 3.0', bytes: 517380038, md5: '591c377c6d3db522fd159b8b70180978' },
  { set: 'aam', name: 'AAM: Artificial Audio Multitracks (mixes 0001-1000, first part)', file: '0001-1000-audio-mixes.zip', ...zenodo(5794629, '0001-1000-audio-mixes.zip'), licence: 'CC BY 4.0', bytes: 14710551938, stopAt: 3_000_000_000 },
  { set: 'aam', name: 'AAM: Artificial Audio Multitracks (annotations)', file: '0001-1000-annotations-v1.1.0.zip', ...zenodo(5794629, '0001-1000-annotations-v1.1.0.zip'), licence: 'CC BY 4.0', bytes: 8451769, md5: 'fab44c247f53292e7f4c37d4850aed70' },
]);

/** Saves a response body, stopping after stopAt bytes. Returns { bytes, md5, sha256 } of what was written. */
export async function save(body, path, stopAt = Infinity) {
  const hashes = [createHash('md5'), createHash('sha256')];
  const out = createWriteStream(path);
  let bytes = 0;
  for await (const chunk of body) {
    const part = chunk.subarray(0, stopAt - bytes);
    hashes.forEach((h) => h.update(part));
    bytes += part.length;
    if (!out.write(part)) await new Promise((r) => { out.once('drain', r); });
    if (bytes >= stopAt) break; // leaving the loop also closes the connection
  }
  out.end();
  await finished(out);
  return { bytes, md5: hashes[0].digest('hex'), sha256: hashes[1].digest('hex') };
}

async function download(entry, folder) {
  const target = join(folder, entry.set, entry.file);
  if (existsSync(target)) return null;
  mkdirSync(dirname(target), { recursive: true });
  const response = await fetch(entry.url);
  if (!response.ok) throw new Error(`${entry.file}: HTTP ${response.status}`);
  const got = await save(response.body, `${target}.part`, entry.stopAt);
  if (entry.md5 && got.md5 !== entry.md5) throw new Error(`${entry.file}: MD5 ${got.md5}, the page says ${entry.md5}`);
  if (got.bytes !== Math.min(entry.bytes, entry.stopAt ?? Infinity)) throw new Error(`${entry.file}: ${got.bytes} bytes`);
  renameSync(`${target}.part`, target);
  return got;
}

/** The ChoCo charts eval:songs uses, at the project's pinned commit. No checksums are published; the commit fixes them. */
async function downloadCharts(folder) {
  let bytes = 0;
  for (const source of Object.keys(partitions)) {
    const dir = join(folder, 'choco', source);
    mkdirSync(dir, { recursive: true });
    const files = filenames(source).filter((file) => !existsSync(join(dir, file)));
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async (file) => {
        const response = await fetch(`https://raw.githubusercontent.com/smashub/choco/${CHOCO}/partitions/${source}/choco/jams/${file}`, { signal: AbortSignal.timeout(90000) });
        if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
        const content = new Uint8Array(await response.arrayBuffer());
        bytes += content.length;
        writeFileSync(join(dir, file), content);
      }));
    }
  }
  return { bytes };
}

if (process.argv[1]?.endsWith('fetch-open.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { yes: { type: 'boolean' }, only: { type: 'string', default: 'guitarset,winterreise,aam,choco' } } });
  if (!positionals[0]) throw new Error('usage: node scripts/chord-model/fetch-open.mjs <folder outside the repository> [--yes] [--only sets]');
  const folder = resolve(positionals[0]);
  if (!relative(process.cwd(), folder).startsWith('..') && !/^[a-z]:/i.test(relative(process.cwd(), folder))) throw new Error('keep recordings outside the repository');
  const only = values.only.split(',');
  const charts = { set: 'choco', name: 'ChoCo chord charts (rwc-pop, isophonics, uspop2002, robbie-williams)', page: `https://github.com/smashub/choco/tree/${CHOCO}/partitions`, licence: 'CC BY 4.0', bytes: 18_100_000 };
  const wanted = [...OPEN_FILES, charts].filter((f) => only.includes(f.set));
  for (const f of wanted) console.log(`${f.name}\n  ${f.file ?? '582 text files'}, ${(Math.min(f.bytes, f.stopAt ?? Infinity) / 1e6).toFixed(0)} MB, ${f.licence}, ${f.page}`);
  if (!values.yes) console.log('\nNothing was downloaded. Add --yes once the owner has agreed to this list.');
  else {
    const logPath = join(folder, 'downloads.json');
    mkdirSync(folder, { recursive: true });
    const log = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : [];
    for (const { md5, ...f } of wanted) {
      const got = f.set === 'choco' ? await downloadCharts(folder) : await download({ ...f, md5 }, folder);
      if (!got) continue;
      log.push({ ...f, officialBytes: f.bytes, ...got, isChecked: Boolean(md5) });
      writeFileSync(logPath, JSON.stringify(log, null, 2));
      console.log(`saved ${f.file ?? f.name}: ${(got.bytes / 1e6).toFixed(0)} MB`);
    }
  }
}
