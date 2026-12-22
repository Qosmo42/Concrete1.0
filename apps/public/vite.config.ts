import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Distinto de `assets` (el panel) porque ambos se sirven desde el mismo origen.
  build: { assetsDir: 'alta-assets' },
  server: { port: 5174, proxy: { '/api': process.env.API_URL ?? 'http://localhost:3000' } },
});
