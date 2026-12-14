import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { buildLoops, buildModel } from './progressions/dataset.js';
import { catalogEntries, readCatalog } from './progressions/international.js';

const folder = process.argv[2] ?? 'data/progressions/raw/McGill-Billboard';
try {
  const songs = await readCatalog(folder);
  const files = {
    patterns: { model: buildModel(songs), loops: buildLoops(songs) },
    songs: catalogEntries(songs),
  };
  for (const [name, data] of Object.entries(files)) {
    const json = JSON.stringify(data) + '\n';
    await writeFile(`src/progressions/${name}.json`, json);
    console.log(`${name}.json: ${Buffer.byteLength(json)} bytes, ${gzipSync(json).length} bytes gzip`);
  }
  console.log(`${songs.length} distinct songs`);
} catch (error) {
  console.error(`Could not build progressions from ${folder}: ${error.message}`);
  process.exitCode = 1;
}
