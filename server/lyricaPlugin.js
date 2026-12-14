import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = join(homedir(), '.seesound-lyrica');
const python = join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const bridge = join(process.cwd(), 'scripts', 'lyrica.py');

// One bounded process per lookup. Never expose the upstream admin routes or a listening port.
export function localLookup(artist, song) {
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-X', 'utf8', bridge], {
      cwd: root, timeout: 35000, windowsHide: true, maxBuffer: 2 ** 20,
    }, (error, output) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(output)); } catch (err) { reject(err); }
    });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify({ artist, song }));
  });
}

export function lyricaPlugin({ lookup = localLookup } = {}) {
  const active = new Map();
  function install(server) {
    server.middlewares.use('/api/lyrica', async (req, res) => {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const artist = params.get('artist')?.trim();
      const song = params.get('song')?.trim();
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'GET' || !artist || !song || artist.length > 200 || song.length > 200) {
        res.statusCode = 400;
        return res.end('{}');
      }
      const key = JSON.stringify([artist, song]);
      if (!active.has(key) && active.size >= 2) {
        res.statusCode = 429;
        return res.end('{}');
      }
      try {
        if (!active.has(key)) active.set(key, lookup(artist, song).finally(() => active.delete(key)));
        const result = await active.get(key);
        res.end(JSON.stringify(result));
      } catch {
        res.statusCode = 503;
        res.end('{}');
      }
    });
  }
  return { name: 'seesound-lyrica', configureServer: install, configurePreviewServer: install };
}
