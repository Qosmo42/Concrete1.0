import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

await build({
  entryPoints: [resolve(__dirname, 'src/extension.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: resolve(__dirname, 'dist/extension.js'),
  external: ['vscode'],
  alias: {
    '@mcpxray/core': resolve(__dirname, '../core/src/index.ts'),
  },
  minify: false,
});
