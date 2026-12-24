import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5178,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://127.0.0.1:3100',
        ws: true,
      },
      '/ai-engine': {
        target: 'http://127.0.0.1:8100',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai-engine/, ''),
      },
      '^/faq($|/)': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
      '/sitemap-faq.xml': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
