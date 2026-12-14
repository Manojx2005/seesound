import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { buildLoops, buildModel, readSongs } from './progressions/dataset.js';

const folder = process.argv[2] ?? 'data/progressions/raw/McGill-Billboard';
try {
  const songs = await readSongs(folder);
  const files = {
    patterns: { model: buildModel(songs), loops: buildLoops(songs) },
    songs: Object.fromEntries(songs.map(({ id, sequence }) => [id, sequence]).sort(([a], [b]) => a.localeCompare(b))),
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
