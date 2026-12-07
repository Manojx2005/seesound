import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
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
