/**
 * Builds the standalone Antigravity plugin bundle into plugin-dist/antigravity-pixel-office/
 * Pass --install to copy directly into ~/.gemini/config/plugins/antigravity-pixel-office/
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIST = path.join(ROOT, 'plugin-dist', 'antigravity-pixel-office');
const SIDECAR = path.join(DIST, 'sidecars', 'office_pane');

async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  for (const ent of await fs.readdir(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) await copyDir(s, d);
    else await fs.copyFile(s, d);
  }
}

await fs.rm(DIST, { recursive: true, force: true });
await fs.mkdir(path.join(DIST, 'assets'), { recursive: true });
await fs.mkdir(SIDECAR, { recursive: true });

// 1. plugin.json
await fs.writeFile(path.join(DIST, 'plugin.json'), JSON.stringify({
  name: 'antigravity-pixel-office',
  displayName: 'Pixel Office',
  description: '2.5D Kairosoft-style pixel company visualizing Antigravity Orchestrator, Subagents, and Swarm teamwork, real slacking animations & fun Easter eggs in real time (0 extra tokens).',
  version: '1.1.0',
  logo: 'assets/logo.png',
  suggestedPrompts: [
    'Open Pixel Office in the side pane to watch our agents work',
    'Start a multi-agent research & coding task so I can watch the office',
    'Customize my Pixel Office theme or character roster'
  ]
}, null, 2));

await fs.copyFile(path.join(ROOT, 'assets', 'logo.png'), path.join(DIST, 'assets', 'logo.png'));

// 2. sidecar.json + main.mjs + bundled core/web/themes
await fs.writeFile(path.join(SIDECAR, 'sidecar.json'), JSON.stringify({
  command: 'node',
  args: ['main.mjs'],
  restart_policy: 'always',
  display_name: 'Pixel Office',
  description: 'Live 2.5D isometric Kairosoft pixel company view for Orchestrator, Subagents, and Swarm collaboration.',
  has_web_ui: true,
  agent_permissions: { allows_user_interactions: false },
  ui_config: {
    display_name: 'Pixel Office',
    views: [
      {
        path: '/',
        entrypoint: 'SIDECAR_UI_ENTRYPOINT_AUX_PANE',
        title: 'Pixel Office'
      }
    ]
  }
}, null, 2));

await fs.writeFile(path.join(SIDECAR, 'package.json'), JSON.stringify({
  name: 'office_pane',
  version: '1.1.0',
  type: 'module',
  description: 'Antigravity Pixel Office 2.5D Sidecar UI',
}, null, 2));

// 3. Bundle the 7 modular ES web files into a single classic zero-import IIFE `/bundle.js`
// (Antigravity Sidecar webviews run under `plugin://` / `SafeContentFrame blob:` where `<script type="module">` CORS is blocked!)
const WEB_MODULES_ORDER = [
  'engine/iso.mjs',
  'engine/astar.mjs',
  'engine/map-kairosoft.mjs',
  'engine/furniture-draw.mjs',
  'engine/social-director.mjs',
  'engine/renderer.mjs',
  'app.mjs',
];

function stripModuleSyntax(code) {
  // Strip single-line and multi-line static `import ... from '...';` statements
  let out = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '');
  // Strip leading `export ` from declarations
  out = out.replace(/^export\s+(?=(?:async\s+)?(?:const|let|var|function|class)\b)/gm, '');
  return out;
}

await fs.copyFile(path.join(ROOT, 'packages', 'plugin', 'sidecar-main.mjs'), path.join(SIDECAR, 'main.mjs'));
await copyDir(path.join(ROOT, 'packages', 'core'), path.join(SIDECAR, 'core'));
await copyDir(path.join(ROOT, 'packages', 'widget'), path.join(SIDECAR, 'widget'));
await fs.mkdir(path.join(SIDECAR, 'web'), { recursive: true });
await fs.copyFile(path.join(ROOT, 'packages', 'web', 'styles.css'), path.join(SIDECAR, 'web', 'styles.css'));
await fs.copyFile(path.join(ROOT, 'assets', 'logo.png'), path.join(SIDECAR, 'web', 'logo.png'));

const bundleParts = [];
for (const rel of WEB_MODULES_ORDER) {
  const src = await fs.readFile(path.join(ROOT, 'packages', 'web', rel), 'utf8');
  bundleParts.push(`// === ${rel} ===\n${stripModuleSyntax(src).trim()}\n`);
}
const bundleSource = `(function () {\n'use strict';\n\n${bundleParts.join('\n')}\n})();\n`;
await fs.writeFile(path.join(SIDECAR, 'web', 'bundle.js'), bundleSource, 'utf8');

const rawHtml = await fs.readFile(path.join(ROOT, 'packages', 'web', 'index.html'), 'utf8');
const sidecarHtml = rawHtml.replace(
  /<script\s+type="module"\s+src="[^"]+"><\/script>/i,
  '<script src="/bundle.js"></script>'
);
if (sidecarHtml === rawHtml) {
  throw new Error('Failed to rewrite module script tag to /bundle.js in sidecar index.html');
}
await fs.writeFile(path.join(SIDECAR, 'web', 'index.html'), sidecarHtml, 'utf8');

await copyDir(path.join(ROOT, 'themes', 'kairosoft-retro'), path.join(SIDECAR, 'themes', 'kairosoft-retro'));

console.log(`Built Antigravity plugin bundle at: ${DIST}`);

if (process.argv.includes('--install')) {
  const target = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-pixel-office');
  // Overwrite in place so Windows doesn't throw EBUSY when the running sidecar holds cwd on sidecars/office_pane
  await copyDir(DIST, target);
  await fs.rm(path.join(target, 'sidecars', 'office_pane', 'web', 'engine'), { recursive: true, force: true }).catch(() => {});
  await fs.rm(path.join(target, 'sidecars', 'office_pane', 'web', 'app.mjs'), { force: true }).catch(() => {});
  await fs.rm(path.join(target, 'sidecars', 'office_pane', 'core', 'mock-director.mjs'), { force: true }).catch(() => {});
  await fs.rm(path.join(target, 'assets', 'logo.svg'), { force: true }).catch(() => {});
  console.log(`Installed plugin to: ${target}`);
}
