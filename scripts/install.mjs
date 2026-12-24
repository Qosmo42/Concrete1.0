#!/usr/bin/env node
/**
 * Cross-platform installer for Antigravity Theme Studio.
 *
 * Installs into ~/.gemini/config/plugins/theme-studio by default using safe
 * upgrade semantics: updates manifests, server/UI bundles, builtins, and logo,
 * while preserving user-created custom themes and custom wallpapers.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_NODE_MAJOR = 18;
const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
if (Number.isNaN(nodeMajor) || nodeMajor < MIN_NODE_MAJOR) {
  console.error(
    `[theme-studio] Node.js >= ${MIN_NODE_MAJOR} is required (detected v${process.versions.node}).`,
  );
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const pluginSourceDir = path.join(repoRoot, 'plugin');
const defaultTargetDir = path.join(
  os.homedir(),
  '.gemini',
  'config',
  'plugins',
  'theme-studio',
);

function printHelp() {
  console.log(`
Antigravity Theme Studio Installer

Usage:
  node scripts/install.mjs [options]

Options:
  --build             Build plugin UI and MCP server before installing
  --force             Overwrite existing built-in themes (custom themes/assets are still preserved)
  --target=<dir>      Install into a custom directory (default: ${defaultTargetDir})
  --uninstall         Remove the installed plugin directory
  -h, --help          Show this help message

Examples:
  node scripts/install.mjs
  node scripts/install.mjs --build
  node scripts/install.mjs --force
  node scripts/install.mjs --target=/path/to/plugins/theme-studio
  node scripts/install.mjs --uninstall
`.trim());
}

function expandHome(inputPath) {
  if (inputPath === '~') return os.homedir();
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function parseArgs(argv) {
  const opts = {
    build: false,
    force: false,
    uninstall: false,
    help: false,
    targetDir: defaultTargetDir,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--build') {
      opts.build = true;
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--uninstall') {
      opts.uninstall = true;
    } else if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg.startsWith('--target=')) {
      const value = arg.slice('--target='.length).trim();
      if (!value) {
        throw new Error('Option --target=<dir> requires a non-empty directory path.');
      }
      opts.targetDir = path.resolve(expandHome(value));
    } else if (arg === '--target') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Option --target requires a directory path.');
      }
      opts.targetDir = path.resolve(expandHome(next));
      i += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function copyDirRecursive(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

function runBuild() {
  console.log('[theme-studio] Building UI and MCP server...');
  const isWin = process.platform === 'win32';
  const candidates = isWin
    ? [
        { cmd: 'pnpm.cmd', args: ['run', 'build'] },
        { cmd: 'npm.cmd', args: ['run', 'build'] },
      ]
    : [
        { cmd: 'pnpm', args: ['run', 'build'] },
        { cmd: 'npm', args: ['run', 'build'] },
      ];

  for (const candidate of candidates) {
    const res = spawnSync(candidate.cmd, candidate.args, {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: isWin,
    });
    if (res.error && res.error.code === 'ENOENT') {
      continue;
    }
    if (res.status !== 0) {
      throw new Error(
        `Build failed with exit code ${res.status ?? 1} (${candidate.cmd} ${candidate.args.join(' ')}).`,
      );
    }
    return;
  }

  throw new Error('Neither pnpm nor npm was found in PATH to run the build.');
}

async function uninstallPlugin(targetDir) {
  if (!(await pathExists(targetDir))) {
    console.log(`[theme-studio] Nothing to uninstall; directory does not exist:\n  ${targetDir}`);
    return;
  }

  await fs.rm(targetDir, { recursive: true, force: true });
  console.log(`[theme-studio] Uninstalled Theme Studio from:\n  ${targetDir}`);
  console.log('');
  console.log('Note: If Theme Studio was running in Antigravity, refresh MCP Servers');
  console.log('in Settings > MCP Servers to stop any active server instance.');
}

async function installPlugin(opts) {
  if (opts.build) {
    runBuild();
  }

  const requiredFiles = [
    path.join(pluginSourceDir, 'plugin.json'),
    path.join(pluginSourceDir, 'mcp_config.json'),
    path.join(pluginSourceDir, 'dist', 'server.mjs'),
    path.join(pluginSourceDir, 'dist', 'app.html'),
  ];

  const missing = [];
  for (const filePath of requiredFiles) {
    if (!(await pathExists(filePath))) {
      missing.push(path.relative(repoRoot, filePath));
    }
  }

  if (missing.length > 0) {
    console.error('[theme-studio] Missing required plugin build artifacts:');
    for (const rel of missing) {
      console.error(`  - ${rel}`);
    }
    console.error('');
    console.error('Please build the project first:');
    console.error('  pnpm install && pnpm build');
    console.error('Or run the installer with --build:');
    console.error('  node scripts/install.mjs --build');
    process.exit(1);
  }

  const targetDir = opts.targetDir;
  const isUpgrade = await pathExists(path.join(targetDir, 'plugin.json'));

  const targetDistDir = path.join(targetDir, 'dist');
  const targetBuiltinsDir = path.join(targetDir, 'builtins');
  const targetAssetsDir = path.join(targetDir, 'assets');
  const targetThemesDir = path.join(targetDir, 'themes');

  await fs.mkdir(targetDir, { recursive: true });
  await fs.mkdir(targetAssetsDir, { recursive: true });
  await fs.mkdir(targetThemesDir, { recursive: true });

  // 1. Always update manifest and MCP config
  await fs.copyFile(
    path.join(pluginSourceDir, 'plugin.json'),
    path.join(targetDir, 'plugin.json'),
  );
  await fs.copyFile(
    path.join(pluginSourceDir, 'mcp_config.json'),
    path.join(targetDir, 'mcp_config.json'),
  );

  // 2. Cleanly replace dist/ bundle (server.mjs + app.html)
  await fs.rm(targetDistDir, { recursive: true, force: true });
  await fs.mkdir(targetDistDir, { recursive: true });
  const distEntries = await fs.readdir(path.join(pluginSourceDir, 'dist'), {
    withFileTypes: true,
  });
  for (const entry of distEntries) {
    if (!entry.isFile()) continue;
    // Avoid copying stray index.html if app.html is already present
    if (entry.name === 'index.html') continue;
    await fs.copyFile(
      path.join(pluginSourceDir, 'dist', entry.name),
      path.join(targetDistDir, entry.name),
    );
  }

  // 3. Cleanly replace builtins/ snapshot for Reset Built-in recovery
  const srcBuiltinsDir = path.join(pluginSourceDir, 'builtins');
  if (await pathExists(srcBuiltinsDir)) {
    await fs.rm(targetBuiltinsDir, { recursive: true, force: true });
    await copyDirRecursive(srcBuiltinsDir, targetBuiltinsDir);
  }

  // 4. Copy logo.svg + built-in assets while preserving user custom assets
  const srcAssetsDir = path.join(pluginSourceDir, 'assets');
  const copiedBuiltinAssets = [];
  const builtinAssetNames = new Set();
  if (await pathExists(srcAssetsDir)) {
    const assetEntries = await fs.readdir(srcAssetsDir, { withFileTypes: true });
    for (const entry of assetEntries) {
      if (!entry.isFile()) continue;
      // Never copy dev/scratch custom-* assets from source tree
      if (entry.name.startsWith('custom-')) continue;
      builtinAssetNames.add(entry.name);
      await fs.copyFile(
        path.join(srcAssetsDir, entry.name),
        path.join(targetAssetsDir, entry.name),
      );
      copiedBuiltinAssets.push(entry.name);
    }
  }

  // Count preserved custom assets already present in target
  const targetAssetEntries = await fs.readdir(targetAssetsDir, { withFileTypes: true });
  const preservedCustomAssets = targetAssetEntries
    .filter((entry) => entry.isFile() && !builtinAssetNames.has(entry.name))
    .map((entry) => entry.name);

  // 5. Copy built-in themes if missing (or when --force is passed); preserve user themes
  const srcBuiltinThemesDir = (await pathExists(path.join(srcBuiltinsDir, 'themes')))
    ? path.join(srcBuiltinsDir, 'themes')
    : path.join(pluginSourceDir, 'themes');

  const builtinThemeNames = new Set();
  const copiedThemes = [];
  const skippedExistingThemes = [];

  if (await pathExists(srcBuiltinThemesDir)) {
    const themeEntries = await fs.readdir(srcBuiltinThemesDir, { withFileTypes: true });
    for (const entry of themeEntries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      builtinThemeNames.add(entry.name);
      const destThemePath = path.join(targetThemesDir, entry.name);
      const exists = await pathExists(destThemePath);
      if (!exists || opts.force) {
        await fs.copyFile(path.join(srcBuiltinThemesDir, entry.name), destThemePath);
        copiedThemes.push(entry.name);
      } else {
        skippedExistingThemes.push(entry.name);
      }
    }
  }

  // Count preserved user-created custom themes already present in target
  const targetThemeEntries = await fs.readdir(targetThemesDir, { withFileTypes: true });
  const preservedCustomThemes = targetThemeEntries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.json') &&
        !builtinThemeNames.has(entry.name),
    )
    .map((entry) => entry.name);

  // 6. Print clear installation summary and next steps
  console.log('');
  console.log(
    `[theme-studio] ${isUpgrade ? 'Upgraded' : 'Installed'} Antigravity Theme Studio successfully!`,
  );
  console.log(`  Location: ${targetDir}`);
  console.log(`  Built-in assets synced: ${copiedBuiltinAssets.length}`);
  if (copiedThemes.length > 0) {
    console.log(`  Built-in themes written: ${copiedThemes.join(', ')}`);
  }
  if (skippedExistingThemes.length > 0) {
    console.log(
      `  Existing built-in themes preserved: ${skippedExistingThemes.join(', ')} (use --force to overwrite)`,
    );
  }
  if (preservedCustomThemes.length > 0 || preservedCustomAssets.length > 0) {
    console.log(
      `  User customizations preserved: ${preservedCustomThemes.length} custom theme(s), ${preservedCustomAssets.length} custom asset(s)`,
    );
  }

  console.log('');
  console.log('Next steps in Antigravity:');
  console.log('  1. Open "Theme Studio" from the left Sidebar (full-page view)');
  console.log('     or from the "+" menu in the side pane.');
  console.log('  2. Customize your wallpapers, light effects, and eye-care palette, then click Save.');
  console.log('  3. Go to Settings > Appearance > Preset and click Apply once to activate.');
  console.log('     (Subsequent edits saved in Theme Studio hot-reload automatically!)');
  if (isUpgrade) {
    console.log(
      '  4. Because this was an upgrade, click Refresh in Settings > MCP Servers',
    );
    console.log('     if Theme Studio was already running.');
  }
  console.log('');
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[theme-studio] ${err instanceof Error ? err.message : String(err)}`);
    console.error('Run with --help to see supported options.');
    process.exit(1);
  }

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.uninstall) {
    await uninstallPlugin(opts.targetDir);
    return;
  }

  await installPlugin(opts);
}

main().catch((err) => {
  console.error(`[theme-studio] Installation failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
