// Deletes built assets no page uses. Every project's demo is part of the build graph,
// so without this a draft project's demo code (and model files) would still be uploaded.
import type { AstroIntegration } from 'astro';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { findUnreferenced } from '../lib/prune.ts';

export default function pruneUnreferenced(): AstroIntegration {
  return {
    name: 'prune-unreferenced',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const pages: string[] = [];
        const walk = (d: URL) => {
          for (const entry of readdirSync(d, { withFileTypes: true })) {
            if (entry.isDirectory()) walk(new URL(`${entry.name}/`, d));
            else if (entry.name.endsWith('.html')) pages.push(readFileSync(new URL(entry.name, d), 'utf8'));
          }
        };
        walk(dir);
        const assetDir = new URL('_astro/', dir);
        if (!existsSync(assetDir)) return;
        const assets = new Map<string, string>();
        for (const name of readdirSync(assetDir)) assets.set(name, readFileSync(new URL(name, assetDir), 'latin1'));
        const unused = findUnreferenced(pages, assets);
        for (const name of unused) rmSync(new URL(name, assetDir));
        if (unused.length > 0) logger.info(`removed ${unused.length} unused asset(s): ${unused.join(', ')}`);
      },
    },
  };
}
