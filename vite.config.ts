import { defineConfig } from 'vitest/config';

// Ports are assigned to this workspace; strictPort fails loudly instead of drifting onto another project's port.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5483, strictPort: true },
  preview: { host: '127.0.0.1', port: 5484, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
