// Vite plugin: lets docs/week1-checklist.html save ticks into the repo.
//   GET  /api/checklist                        → { progress }
//   POST /api/checklist  { id, done, name }    → writes docs/checklist-progress.json → { progress }
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CHECKLIST_HTML, PROGRESS_FILE, applyTick, formatProgress, parseProgress, readTasks, validateTick } from './checklist.js';

const MAX_BODY_BYTES = 4 * 1024;

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve(null); }
    });
    req.on('error', reject);
  });
}

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

/** Middleware (exported for tests). fs functions are injectable. */
export function createChecklistMiddleware({ root = process.cwd(), read = readFile, write = writeFile, now = () => new Date() } = {}) {
  const loadProgress = async () => parseProgress(await read(join(root, PROGRESS_FILE), 'utf8').catch(() => '{}'));
  let queue = Promise.resolve(); // one write at a time, so two quick ticks can't overwrite each other

  return async function checklistMiddleware(req, res, next) {
    if (req.url !== '/api/checklist') return next();
    try {
      if (req.method === 'GET') return send(res, 200, { progress: await loadProgress() });
      if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST.' });
      const body = await readJson(req);
      const tasks = readTasks(await read(join(root, CHECKLIST_HTML), 'utf8'));
      const problem = validateTick(body, new Set(tasks.map((t) => t.id)));
      if (problem) return send(res, 400, { error: problem });
      const saved = queue.then(async () => {
        const progress = applyTick(await loadProgress(), body, now());
        await write(join(root, PROGRESS_FILE), formatProgress(progress, tasks), 'utf8');
        return progress;
      });
      queue = saved.catch(() => {});
      return send(res, 200, { progress: await saved });
    } catch (error) {
      return send(res, error.status ?? 500, { error: error.status === 413 ? 'Request too large.' : `Couldn’t save the checklist: ${error.message}` });
    }
  };
}

export function checklistPlugin() {
  // Braces matter: if configureServer returns a function, Vite runs it as a late middleware hook.
  const install = (server) => { server.middlewares.use(createChecklistMiddleware({ root: server.config.root })); };
  return { name: 'seesound-checklist', configureServer: install, configurePreviewServer: install };
}
