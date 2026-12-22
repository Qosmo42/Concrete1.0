import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { defineConfig, Plugin } from 'vite';

/**
 * Lists every file under public/models and public/textures at build time, so the game only
 * asks for art that exists. Astra pushes a file to main -> the deploy rebuilds -> the game uses it.
 */
function assetManifest(): Plugin {
  const id = 'virtual:asset-manifest';
  const walk = (dir: string, base: string): string[] =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? walk(path.join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`],
        )
      : [];
  return {
    name: 'asset-manifest',
    resolveId: (s) => (s === id ? '\0' + id : null),
    load(s) {
      if (s !== '\0' + id) return null;
      const pub = path.resolve(__dirname, 'public');
      const files = [...walk(path.join(pub, 'models'), 'models/'), ...walk(path.join(pub, 'textures'), 'textures/')];
      return `export default ${JSON.stringify(files)};`;
    },
  };
}

// Relative base so the build works on GitHub Pages under /apex-heroes/.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), assetManifest()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
