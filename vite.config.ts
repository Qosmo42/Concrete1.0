import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

/** Dev-only endpoint so in-app edits can be written straight back to data/*.json. */
function saveDataPlugin(): Plugin {
  const FILES = ['players', 'staff', 'games', 'media', 'questions'];
  return {
    name: 'save-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__save-data', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end('POST only'); return; }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const ds = JSON.parse(body);
            for (const f of FILES) {
              if (ds[f] === undefined) continue;
              fs.writeFileSync(path.resolve(__dirname, 'data', `${f}.json`), JSON.stringify(ds[f], null, 2) + '\n');
            }
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), saveDataPlugin()],
  base: './',
  build: { chunkSizeWarningLimit: 1500 },
});
