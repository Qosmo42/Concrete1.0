import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE || './',
  worker: {
    format: 'es',
  },
  server: {
    port: 5174,
    strictPort: true,
  },
  preview: {
    port: 4174,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    target: 'esnext',
    assetsInlineLimit: 0,
  },
});
