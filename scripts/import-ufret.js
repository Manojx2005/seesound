import { mkdir, rename, writeFile } from 'node:fs/promises';
import { parseFolder } from './progressions/ufret.js';

const root = 'data/progressions/raw';
const folder = process.argv[2] ?? root + '/ufret';
const output = root + '/ufret.local.json';
try {
  const catalog = await parseFolder(folder);
  await mkdir(root, { recursive: true });
  const temporary = output + '.' + process.pid + '.tmp';
  await writeFile(temporary, JSON.stringify(catalog) + '\n');
  await rename(temporary, output);
  console.log(`${Object.keys(catalog).length} charts / コード譜を保存しました → ${output}`);
} catch (error) {
  console.error(`U-FRET import failed / 読み込みに失敗しました (${folder}): ${error.message}`);
  process.exitCode = 1;
}
