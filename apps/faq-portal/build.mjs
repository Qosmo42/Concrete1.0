import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFaqThemeDir } from '@omnidesk/faq-engine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const themesRoot = path.join(__dirname, 'themes');
const distRoot = path.join(__dirname, 'dist', 'themes');

function copyRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

const themeDirs = fs
  .readdirSync(themesRoot, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
  .map((e) => e.name);

if (themeDirs.length === 0) {
  console.error('[faq-portal] No themes found in apps/faq-portal/themes/');
  process.exit(1);
}

fs.rmSync(distRoot, { recursive: true, force: true });

for (const themeKey of themeDirs) {
  const srcDir = path.join(themesRoot, themeKey);
  const validation = validateFaqThemeDir(srcDir, themeKey);
  if (!validation.ok) {
    console.error(`[faq-portal] Theme "${themeKey}" validation failed:`);
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  for (const warn of validation.warnings) {
    console.warn(`[faq-portal] Warning (${themeKey}): ${warn}`);
  }
  const outDir = path.join(distRoot, themeKey);
  copyRecursive(srcDir, outDir);
  console.log(
    `[faq-portal] Built & smoke-tested theme "${themeKey}" (${validation.checkedPages.join(', ')}) -> ${outDir}`,
  );
}
