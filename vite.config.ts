import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/popup'),
  publicDir: resolve(import.meta.dirname, 'public'),
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      input: resolve(import.meta.dirname, 'src/popup/popup.html'),
    },
  },
  test: {
    root: resolve(import.meta.dirname),
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
