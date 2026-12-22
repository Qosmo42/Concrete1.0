import fs from 'fs';
let c = fs.readFileSync('vite.config.ts', 'utf-8');

c = c.replace("import {defineConfig} from 'vite';", "import {defineConfig} from 'vite';\nimport { viteStaticCopy } from 'vite-plugin-static-copy';");
c = c.replace("plugins: [react(), tailwindcss()],", "plugins: [react(), tailwindcss(), viteStaticCopy({ targets: [{ src: 'node_modules/onnxruntime-web/dist/*.wasm', dest: '.' }] })],");

fs.writeFileSync('vite.config.ts', c);
