import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checklistPlugin } from './server/checklistPlugin.js';
import { identifyPlugin } from './server/identifyPlugin.js';
import { lyricaPlugin } from './server/lyricaPlugin.js';
import { phoneModePlugin } from './server/phoneModePlugin.js';
import { fileAnalysisPlugin } from './server/fileAnalysisPlugin.js';
import { scoreModelsPlugin } from './server/scoreModelsPlugin.js';
import { visionRuntimePlugin } from './server/visionRuntimePlugin.js';
import { arIconsPlugin } from './scripts/lib/arIcons.js';

// Cross-origin isolation lets the model run on several CPU threads (SharedArrayBuffer).
// "credentialless" keeps Google Fonts, album art and the model downloads working.
// iPhone Safari ignores COEP: credentialless (so crossOriginIsolated is false there); the AR page no longer uses
// SharedArrayBuffer or ML workers, so it works on Safari without cross-origin isolation.
export const TUNNEL_PORT = 5173;

// The app's own pages. The dependency scanner starts from these only, instead of globbing the whole project.
const PAGES = ['index.html', 'sound-lab.html', 'ar.html', 'glider.html', 'vision-lab.html'];

// Folders the page never imports from. data/ alone holds ~54k files, and the project sits in OneDrive, so
// walking or watching them makes startup and dependency scanning very slow.
const NOT_APP_CODE = ['**/data/**', '**/eval/**', '**/testImages/**', '**/coverage/**', '**/dist/**', '**/docs/**', '**/runs/**', '**/.venv/**'];

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

// What the main page fetches later (src/ui/parts.js), each with the file asked for before it.
const LATE_PARTS = { songs: [], play: [], inspector: [], explore: ['inspector'], PhoneQr: [], PhoneSheet: ['PhoneQr'] };

/** A late part may import only files that are there already: Safari never asks again for an imported file that once failed. */
const latePartsCheck = () => ({
  name: 'seesound-late-parts',
  apply: 'build',
  generateBundle(_, bundle) {
    const chunks = Object.values(bundle).filter(({ type }) => type === 'chunk');
    const page = new Set();
    const add = (file) => { if (!page.has(file)) { page.add(file); bundle[file]?.imports.forEach(add); } };
    chunks.filter(({ facadeModuleId }) => /[\\/]index\.html$/.test(facadeModuleId ?? '')).forEach(({ fileName }) => add(fileName));
    if (!page.size) return; // a worker's own bundle
    const byName = (name) => chunks.find((chunk) => chunk.name === name) ?? this.error(`src/ui/parts.js: no file for the late part "${name}"`);
    for (const [name, before] of Object.entries(LATE_PARTS)) {
      const here = new Set([...page, ...before.map((other) => byName(other).fileName)]);
      if (page.has(byName(name).fileName)) this.error(`The late part "${name}" is loaded with the page: something there imports it.`);
      const missing = byName(name).imports.filter((file) => !here.has(file));
      if (missing.length) this.error(`The late part "${name}" shares files the page has not loaded: ${missing.join(', ')}. Put them in a group in vite.config.js.`);
    }
  },
});

export default defineConfig(({ mode }) => {
  // Server-side only: SHAZAM_RAPIDAPI_KEY, AUDIOTAG_API_KEY and ACOUSTID_CLIENT_KEY are read from .env.local and never bundled into the page
  // (only VITE_-prefixed variables reach the browser).
  const env = loadEnv(mode, process.cwd(), '');
  const localPython = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
  const analysisPython = join(homedir(), '.seesound-analysis', ...localPython);
  // `npm run dev:phone` uses mode "tunnel" (Cloudflare quick tunnel) or falls back to mode "lan" (self-signed HTTPS
  // on the local Wi-Fi). The checklist API writes to disk, so it stays off in both phone modes.
  const isTunnel = mode === 'tunnel';
  const isLan = mode === 'lan';
  const isPhone = isTunnel || isLan;
  return {
    plugins: [phoneModePlugin(), react(), arIconsPlugin(), visionRuntimePlugin(), ...(isLan ? [basicSsl({ name: 'seesound-lan' })] : []), ...(isPhone ? [] : [checklistPlugin()]),
      lyricaPlugin(),
      scoreModelsPlugin(),
      latePartsCheck(),
      identifyPlugin({ shazamKey: env.SHAZAM_RAPIDAPI_KEY ?? '', audiotagKey: env.AUDIOTAG_API_KEY ?? '', acoustidKey: env.ACOUSTID_CLIENT_KEY ?? '' }),
      fileAnalysisPlugin({ python: env.SEESOUND_ANALYSIS_PYTHON ?? (existsSync(analysisPython) ? analysisPython : '') })],
    server: {
      headers: ISOLATION_HEADERS,
      // The AR page can open a Cloudflare quick tunnel to this server for phones (server/phoneModePlugin.js).
      allowedHosts: ['.trycloudflare.com'],
      watch: { ignored: NOT_APP_CODE },
      // Pre-transform the entry pages while the server starts, so the first page load waits less.
      warmup: { clientFiles: PAGES },
      // The tunnel serves https on port 443 under *.trycloudflare.com; hot reload has to reconnect that way too.
      ...(isTunnel ? { port: TUNNEL_PORT, strictPort: true, allowedHosts: ['.trycloudflare.com'], hmr: { clientPort: 443 } } : {}),
      ...(isLan ? { host: true, port: TUNNEL_PORT, strictPort: true } : {}),
    },
    preview: { headers: ISOLATION_HEADERS },
    // Pages: the app, the sound review lab, the AR camera, the Voice glider game and the vision test lab.
    build: { rollupOptions: { input: PAGES, output: { codeSplitting: { groups: [
      // What the listening code (src/harmony/listeningParts.js) shares with the pages, in one file that every page with sound loads at once.
      // Also what the late parts (src/ui/parts.js) share with the camera page.
      { name: 'sound', test: /src[\\/](audio[\\/](loudness|resample|ringBuffer|fft)|harmony[\\/](state|chords|key|chordKey|theory)|score[\\/]noteCheck|ui[\\/](shareFile|whenNear))\.js$/ },
      // What Explore shares with the sound lab. Without what it imports itself, which would pull the page's own code in.
      { name: 'inspector', includeDependenciesRecursively: false,
        test: /src[\\/](components[\\/](Instruments|inspector[\\/](?!FileAnalysis|summary|overview|useSteadySummary)\w+)|sound[\\/](review|references|eval[\\/](synthetic|noteCases))|ui[\\/](BarList|i18n[\\/]params)|hooks[\\/]useMediaQuery)\.jsx?$/ },
    ] } } } },
    worker: { format: 'es', plugins: () => [visionRuntimePlugin()] },
    optimizeDeps: {
      entries: PAGES,
      // Pre-bundle these up front so Vite does not discover them mid-load and reload the page to re-optimize.
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      exclude: ['@huggingface/transformers', 'onnxruntime-web/wasm'],
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.{js,jsx}'],
      setupFiles: ['tests/setup.js'],
      coverage: {
        provider: 'v8',
        include: ['server/**', 'scripts/lib/**', 'scripts/progressions/**', 'src/genre/**', 'src/ui/**', 'src/song/**', 'src/components/**', 'src/audio/resample.js', 'src/audio/ringBuffer.js', 'src/sound/**', 'src/sound-lab/**', 'src/ar/**', 'src/learn/**', 'src/poster/**', 'src/games/**', 'src/progressions/**', 'src/visual/**', 'src/score/**',
          'src/library/**', 'src/model/library.worker.js', 'src/hooks/useLibrary.js', 'src/vision/**', 'src/vision-lab/**'],
        exclude: ['src/score/photo/photo.worker.js', 'src/vision/detector.worker.js', 'src/vision-lab/main.jsx', 'src/vision-lab/useDetector.js', 'src/vision-lab/files.js'],
        thresholds: {
          lines: 80, functions: 80, branches: 80,
          'src/progressions/**': { lines: 80, functions: 80, branches: 80 },
          'scripts/progressions/**': { lines: 80, functions: 80, branches: 80 },
        },
      },
    },
  };
});
