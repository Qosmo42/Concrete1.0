import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);

/** Reads a built page. route '' is the homepage. */
export function readPage(outDir: 'dist' | 'dist-drafts', route: string): string {
  const path = route === '' ? `${outDir}/index.html` : `${outDir}/${route}/index.html`;
  return readFileSync(new URL(path, root), 'utf8');
}

export function exists(path: string): boolean {
  try {
    readFileSync(new URL(path, root));
    return true;
  } catch {
    return false;
  }
}
