import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Cross-origin isolation lets the model run on several CPU threads (SharedArrayBuffer).
// "credentialless" keeps Google Fonts and the Hugging Face model downloads working.
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  plugins: [react()],
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: ISOLATION_HEADERS },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx}'],
    coverage: {
      provider: 'v8',
      include: ['scripts/lib/**', 'src/genre/**', 'src/ui/**', 'src/components/**', 'src/audio/resample.js', 'src/audio/ringBuffer.js'],
      thresholds: { lines: 80, functions: 80, branches: 80 },
    },
  },
});
