import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');

fs.mkdirSync(distDir, { recursive: true });

const builtAt = new Date().toISOString();

const jsBundles = [
  {
    name: 'omnidesk.js',
    banner: `/* AIChat (猎看Agent客服系统) Production Shadow DOM Widget SDK v2.2.0 | Built ${builtAt} */\n`,
    required: true,
  },
  {
    name: 'chat-page.js',
    banner: `/* AIChat (猎看Agent客服系统) Standalone High-Conversion Chat Page v1.0.0 | Built ${builtAt} */\n`,
    required: true,
  },
];

for (const item of jsBundles) {
  const srcFile = path.join(srcDir, item.name);
  if (!fs.existsSync(srcFile)) {
    if (item.required) throw new Error(`Missing widget source: ${srcFile}`);
    continue;
  }
  const code = fs.readFileSync(srcFile, 'utf8');
  fs.writeFileSync(path.join(distDir, item.name), item.banner + code, 'utf8');
  console.log(`[omnidesk-widget] Built ${path.join(distDir, item.name)} (${code.length} bytes)`);
}

const staticFiles = ['chat-page.css', 'preview.html'];
for (const name of staticFiles) {
  const srcFile = path.join(srcDir, name);
  if (!fs.existsSync(srcFile)) continue;
  const content = fs.readFileSync(srcFile, 'utf8');
  fs.writeFileSync(path.join(distDir, name), content, 'utf8');
  console.log(`[omnidesk-widget] Built ${path.join(distDir, name)} (${content.length} bytes)`);
}
