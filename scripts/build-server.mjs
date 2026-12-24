import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'plugin', 'dist');

await fs.mkdir(distDir, { recursive: true });

// Ensure Vite's singlefile output (index.html) is also saved as app.html
const indexHtmlPath = path.join(distDir, 'index.html');
const appHtmlPath = path.join(distDir, 'app.html');
try {
  await fs.access(indexHtmlPath);
  await fs.rename(indexHtmlPath, appHtmlPath);
} catch {
  // index.html may already have been renamed to app.html
}

await build({
  entryPoints: [path.join(rootDir, 'src', 'server', 'index.ts')],
  outfile: path.join(distDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  minify: false,
  sourcemap: false,
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

const serverStat = await fs.stat(path.join(distDir, 'server.mjs'));
console.log(`[build-server] Built plugin/dist/server.mjs (${(serverStat.size / 1024).toFixed(1)} KiB)`);

try {
  const htmlStat = await fs.stat(appHtmlPath);
  console.log(`[build-server] Verified plugin/dist/app.html (${(htmlStat.size / 1024).toFixed(1)} KiB)`);
} catch {
  console.warn('[build-server] Warning: plugin/dist/app.html not found yet (run build:ui first).');
}
