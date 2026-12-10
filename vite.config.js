import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checklistPlugin } from './server/checklistPlugin.js';
import { identifyPlugin } from './server/identifyPlugin.js';
import { fileAnalysisPlugin } from './server/fileAnalysisPlugin.js';

// Cross-origin isolation lets the model run on several CPU threads (SharedArrayBuffer).
// "credentialless" keeps Google Fonts, album art and the model downloads working.
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig(({ mode }) => {
  // Server-side only: SHAZAM_RAPIDAPI_KEY, AUDIOTAG_API_KEY and ACOUSTID_CLIENT_KEY are read from .env.local and never bundled into the page
  // (only VITE_-prefixed variables reach the browser).
  const env = loadEnv(mode, process.cwd(), '');
  const localPython = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
  const analysisPython = join(homedir(), '.seesound-analysis', ...localPython);
  return {
    plugins: [react(), checklistPlugin(),
      identifyPlugin({ shazamKey: env.SHAZAM_RAPIDAPI_KEY ?? '', audiotagKey: env.AUDIOTAG_API_KEY ?? '', acoustidKey: env.ACOUSTID_CLIENT_KEY ?? '' }),
      fileAnalysisPlugin({ python: env.SEESOUND_ANALYSIS_PYTHON ?? (existsSync(analysisPython) ? analysisPython : '') })],
    server: { headers: ISOLATION_HEADERS },
    preview: { headers: ISOLATION_HEADERS },
    build: { rollupOptions: { input: ['index.html', 'sound-lab.html'] } },
    worker: { format: 'es' },
    optimizeDeps: { exclude: ['@huggingface/transformers', 'onnxruntime-web/wasm'] },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.{js,jsx}'],
      setupFiles: ['tests/setup.js'],
      coverage: {
        provider: 'v8',
        include: ['server/**', 'scripts/lib/**', 'src/genre/**', 'src/ui/**', 'src/song/**', 'src/components/**', 'src/audio/resample.js', 'src/audio/ringBuffer.js', 'src/sound/**', 'src/sound-lab/**'],
        thresholds: { lines: 80, functions: 80, branches: 80 },
      },
    },
  };
});
