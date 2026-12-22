/**
 * Cross-platform relative-path build script for itch.io and embedded ZIP portals.
 * Works identically on Windows, macOS, and Linux without Unix `VAR=val` shell syntax.
 */
import { build } from 'vite';

process.env.VITE_BASE_PATH = './';

await build({
  base: './',
});

console.log('[build:itch] Relative-path bundle ready in dist/ (ready to ZIP with index.html at root).');
