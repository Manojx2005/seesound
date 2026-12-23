import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const FILES = new Set(['encoder.onnx', 'decoder.onnx']);

/** Serves the model that reads photos of sheet music from this computer: it is too large for the repository. */
export function scoreModelsPlugin({ folder = join(homedir(), '.seesound-score-models') } = {}) {
  const install = (server) => {
    server.middlewares.use('/score-models', async (req, res) => {
      const name = req.url.split('?')[0].slice(1);
      try {
        if (!FILES.has(name)) throw new Error('No such model');
        const path = join(folder, name);
        const { size } = await stat(path);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', size);
        createReadStream(path).on('error', () => res.destroy()).pipe(res);
      } catch {
        res.statusCode = 404;
        res.end();
      }
    });
  };
  return { name: 'seesound:score-models', configureServer: install, configurePreviewServer: install };
}
