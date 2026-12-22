// Unpack a dataset zip front to back from its local headers, without the directory at the end, so the first part of
// a very large archive is usable too. The archive is untrusted: only data files are written (by extension), only
// inside the output folder, and nothing is ever run.
//   node scripts/chord-model/zip-stream.mjs <archive.zip> <new empty folder> [--match text]
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { crc32, inflateRawSync } from 'node:zlib';

const DATA_FILES = new Set(['.wav', '.flac', '.mp3', '.ogg', '.jams', '.json', '.csv', '.arff', '.txt', '.md', '.lab']);
const LOCAL = 0x04034b50;
const DESCRIPTOR = 0x08074b50;
const MAX_ENTRY = 512 * 1024 * 1024; // no song is larger: a bigger claim is a broken or hostile archive

/** The path an entry may be written to, or null (outside the folder, a folder itself, or not a data file). */
export function safeTarget(outDir, name) {
  const clean = name.replace(/\\/g, '/');
  if (!clean || clean.endsWith('/') || clean.startsWith('/') || /[:\0]/.test(clean) || clean.split('/').includes('..')) return null;
  if (!DATA_FILES.has(extname(clean).toLowerCase())) return null;
  const root = resolve(outDir);
  const target = resolve(root, clean);
  return target.startsWith(root + sep) ? target : null;
}

/** Each complete entry as { name, data() }; stops quietly at the archive's directory or where the file is cut off. */
export function* zipEntries(path) {
  const fd = openSync(path, 'r');
  try {
    const { size: fileSize } = fstatSync(fd);
    const read = (at, length) => {
      const buffer = Buffer.alloc(Math.max(0, Math.min(length, fileSize - at)));
      readSync(fd, buffer, 0, buffer.length, at);
      return buffer;
    };
    let at = 0;
    while (at + 30 <= fileSize) {
      const head = read(at, 30);
      if (head.readUInt32LE(0) !== LOCAL) return;
      const flags = head.readUInt16LE(6);
      const method = head.readUInt16LE(8);
      let crc = head.readUInt32LE(14);
      let packed = head.readUInt32LE(18);
      let size = head.readUInt32LE(22);
      const nameLength = head.readUInt16LE(26);
      const extraLength = head.readUInt16LE(28);
      const start = at + 30 + nameLength + extraLength;
      if (start > fileSize) return;
      const name = read(at + 30, nameLength).toString('utf8');
      const extra = read(at + 30 + nameLength, extraLength);
      let isZip64 = false;
      for (let i = 0; i + 4 <= extra.length; i += 4 + extra.readUInt16LE(i + 2)) {
        if (extra.readUInt16LE(i) !== 1) continue;
        isZip64 = true;
        if (size === 0xffffffff) size = Number(extra.readBigUInt64LE(i + 4));
        if (packed === 0xffffffff) packed = Number(extra.readBigUInt64LE(i + 12));
      }
      if (flags & 1) throw new Error(`${name}: encrypted`);
      if (method !== 0 && method !== 8) throw new Error(`${name}: compression ${method} is not supported`);
      const hasDescriptor = Boolean(flags & 8);
      let content = null;
      if (hasDescriptor && packed === 0) { // sizes come after the data: the deflate stream says where it ends
        if (method !== 8) throw new Error(`${name}: stored without a size`);
        try {
          const { buffer, engine } = inflateRawSync(read(start, MAX_ENTRY), { info: true, maxOutputLength: MAX_ENTRY });
          content = buffer;
          packed = engine.bytesWritten;
          size = buffer.length;
        } catch (error) { if (error.code === 'Z_BUF_ERROR') return; throw error; }
      }
      if (packed > MAX_ENTRY || size > MAX_ENTRY) throw new Error(`${name}: ${size} bytes is too large`);
      if (start + packed > fileSize) return; // cut off here
      let end = start + packed;
      if (hasDescriptor) {
        const tail = read(end, 8);
        if (tail.length < 8) return;
        const signed = tail.readUInt32LE(0) === DESCRIPTOR;
        crc = tail.readUInt32LE(signed ? 4 : 0);
        end += (signed ? 4 : 0) + 4 + (isZip64 ? 16 : 8);
      }
      const expected = crc;
      yield {
        name,
        data() {
          content ??= method === 0 ? read(start, packed) : inflateRawSync(read(start, packed), { maxOutputLength: MAX_ENTRY });
          if (content.length !== size || crc32(content) !== expected) throw new Error(`${name}: damaged`);
          return content;
        },
      };
      at = end;
    }
  } finally { closeSync(fd); }
}

/** Writes the data files of an archive into a new folder. Returns { written, skipped }. */
export function unpack(archive, outDir, { match = '' } = {}) {
  if (existsSync(outDir) && readdirSync(outDir).length) throw new Error(`${outDir} is not empty`);
  mkdirSync(outDir, { recursive: true });
  const counts = { written: 0, skipped: 0 };
  for (const entry of zipEntries(archive)) {
    const target = entry.name.includes(match) ? safeTarget(outDir, entry.name) : null;
    if (!target) { counts.skipped += 1; continue; }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, entry.data(), { flag: 'wx' });
    counts.written += 1;
  }
  return counts;
}

if (process.argv[1]?.endsWith('zip-stream.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { match: { type: 'string' } } });
  if (positionals.length !== 2) throw new Error('usage: node scripts/chord-model/zip-stream.mjs <archive.zip> <new empty folder> [--match text]');
  console.log(unpack(positionals[0], join(positionals[1]), values));
}
