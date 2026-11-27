import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', sourcemap: false },
  server: {
    // `npm run dev:worker` runs the API locally on 8787.
    proxy: { '/api': 'http://localhost:8787' }
  }
});
