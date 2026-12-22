import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    target: 'esnext'
  },
  server: {
    port: 5173,
    open: false
  }
});
