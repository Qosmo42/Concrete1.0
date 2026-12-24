import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  APP_MIME_TYPE,
  APP_RESOURCE_URI,
  BUILTIN_ASSETS,
  MAX_THEMES_PER_PLUGIN,
} from '../src/shared/constants.js';
import type {
  PortableThemeBundle,
  StudioListResponse,
  ThemeConfig,
} from '../src/shared/types.js';
import { createThemeStudioServer } from '../src/server/index.js';
import { resolveSafePath, ThemeStudioStorage } from '../src/server/storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoPluginDir = path.resolve(__dirname, '..', 'plugin');

// Tiny valid 1x1 PNG (68 bytes)
const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeCustomTheme(id: string, label: string, mode: 'dark' | 'light' = 'dark'): ThemeConfig {
  if (mode === 'dark') {
    return {
      id,
      label,
      mode: 'dark',
      seeds: {
        background: '#0F172A',
        foreground: '#F1F5F9',
        primary: '#38BDF8',
        primaryForeground: '#082F49',
        codeForeground: '#A7F3D0',
        sidebar: '#0B1220D9',
        card: '#1E293BD9',
        border: '#94A3B833',
      },
      syntax: {
        comment: '#94A3B8',
        keyword: '#C4B5FD',
        string: '#86EFAC',
        function: '#7DD3FC',
      },
    };
  }
  return {
    id,
    label,
    mode: 'light',
    seeds: {
      background: '#F8FAFC',
      foreground: '#0F172A',
      primary: '#0369A1',
      primaryForeground: '#F8FAFC',
      codeForeground: '#0F766E',
      sidebar: '#EFF6FFD9',
      card: '#FFFFFFDE',
      border: '#64748B33',
    },
    syntax: {
      comment: '#64748B',
      keyword: '#6D28D9',
      string: '#047857',
      function: '#0369A1',
    },
  };
}

async function copyDirRecursive(src: string, dst: string): Promise<void> {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, dstPath);
    }
  }
}

describe('ThemeStudioStorage & MCP Server', () => {
  let tmpRoot: string;
  let pluginRoot: string;
  let dataDir: string;
  let outsideDir: string;
  let storage: ThemeStudioStorage;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ag-theme-studio-test-'));
    pluginRoot = path.join(tmpRoot, 'plugin');
    dataDir = path.join(tmpRoot, 'data');
    outsideDir = path.join(tmpRoot, 'outside');
    await fs.mkdir(dataDir, { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });

    // Seed isolated temp plugin dir with real built-in themes and SVG assets
    await copyDirRecursive(path.join(repoPluginDir, 'builtins'), path.join(pluginRoot, 'builtins'));
    await copyDirRecursive(path.join(repoPluginDir, 'themes'), path.join(pluginRoot, 'themes'));
    await copyDirRecursive(path.join(repoPluginDir, 'assets'), path.join(pluginRoot, 'assets'));

    storage = new ThemeStudioStorage({ pluginRoot, dataDir });
  });

  afterEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  describe('Strict Path Jail (resolveSafePath)', () => {
    it('allows valid relative paths within pluginRoot', async () => {
      const resolved = await resolveSafePath(pluginRoot, 'themes/firefly-night.json');
      expect(resolved).toBe(path.join(pluginRoot, 'themes', 'firefly-night.json'));
    });

    it('blocks ../ path traversal, absolute paths, drive letters, and null bytes', async () => {
      await expect(resolveSafePath(pluginRoot, '../outside/secret.txt')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, 'themes/../../outside/secret.txt')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, '/etc/passwd')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, '\\Windows\\System32\\cmd.exe')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, 'C:\\Windows\\win.ini')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, 'themes/foo.json\0.txt')).rejects.toThrow();
      await expect(resolveSafePath(pluginRoot, '')).rejects.toThrow();
    });

    it('blocks symlinks escaping outside the jail', async () => {
      const secretFile = path.join(outsideDir, 'secret.svg');
      await fs.writeFile(secretFile, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

      const linkPath = path.join(pluginRoot, 'assets', 'evil-link.svg');
      let symlinkCreated = false;
      try {
        await fs.symlink(secretFile, linkPath);
        symlinkCreated = true;
      } catch {
        // On Windows without Developer Mode / admin privileges, file symlinks may fail with EPERM;
        // try directory junction which works unprivileged on Windows!
        const dirLink = path.join(pluginRoot, 'assets', 'evil-dir');
        await fs.symlink(outsideDir, dirLink, 'junction');
        await expect(resolveSafePath(pluginRoot, 'assets/evil-dir/secret.svg')).rejects.toThrow(
          /outside|jail|symlink/i,
        );
      }

      if (symlinkCreated) {
        await expect(resolveSafePath(pluginRoot, 'assets/evil-link.svg')).rejects.toThrow(
          /outside|jail|symlink/i,
        );
      }
    });
  });

  describe('CRUD Lifecycle, Effects, Limits & Orphan GC', () => {
    it('lists built-in themes with contrast audit, default meta, and asset preview data URIs', async () => {
      const list = await storage.listThemes();
      expect(list.maxThemes).toBe(MAX_THEMES_PER_PLUGIN);
      expect(list.themes.map((t) => t.theme.id)).toEqual(['clear-stream', 'firefly-night']);

      const firefly = list.themes.find((t) => t.theme.id === 'firefly-night')!;
      expect(firefly.isBuiltin).toBe(true);
      expect(firefly.meta.surfaces.home?.effect.id).toBe('fireflies');
      expect(firefly.audit.items.length).toBeGreaterThan(0);
      expect(firefly.assetInfo.home?.mimeType).toBe('image/svg+xml');
      expect(firefly.assetInfo.home?.dataUri?.startsWith('data:image/svg+xml;base64,')).toBe(true);

      const clearStream = list.themes.find((t) => t.theme.id === 'clear-stream')!;
      expect(clearStream.isBuiltin).toBe(true);
      expect(clearStream.meta.surfaces.home?.effect.id).toBe('summer-breeze');
    });

    it('creates, updates, renames, duplicates, and deletes themes while cleaning orphan custom assets', async () => {
      const custom = makeCustomTheme('midnight-aurora', 'Midnight Aurora', 'dark');

      // 1. Save with raster + overlay-svg + hybrid-svg
      const saveRes = await storage.saveTheme({
        theme: custom,
        surfaces: [
          {
            surface: 'home',
            action: 'hybrid-svg',
            dataUri: TINY_PNG_DATA_URI,
            effect: { id: 'starlight', intensity: 'medium', speed: 'normal' },
            opacity: 0.9,
          },
          {
            surface: 'chat',
            action: 'raster',
            dataUri: TINY_PNG_DATA_URI,
            mimeType: 'image/png',
            opacity: 0.35,
          },
          {
            surface: 'chatColumn',
            action: 'overlay-svg',
            effect: { id: 'fireflies', intensity: 'low', speed: 'slow' },
            opacity: 0.8,
          },
        ],
      });

      expect(saveRes.savedId).toBe('midnight-aurora');
      expect(saveRes.bytesWritten['assets/custom-midnight-aurora-home.svg']).toBeGreaterThan(0);
      expect(saveRes.bytesWritten['assets/custom-midnight-aurora-chat.png']).toBeGreaterThan(0);
      expect(saveRes.bytesWritten['assets/custom-midnight-aurora-chatColumn.svg']).toBeGreaterThan(0);
      expect(saveRes.bytesWritten['themes/midnight-aurora.json']).toBeGreaterThan(0);

      // Verify persisted metadata in studio-state.json
      const stateRaw = await fs.readFile(path.join(dataDir, 'studio-state.json'), 'utf8');
      expect(stateRaw).toContain('midnight-aurora');

      // 2. Replace chat surface from PNG to remove -> old PNG should be garbage-collected
      await storage.saveTheme({
        theme: saveRes.list.themes.find((t) => t.theme.id === 'midnight-aurora')!.theme,
        surfaces: [
          { surface: 'home', action: 'keep', opacity: 0.75 },
          { surface: 'chat', action: 'remove' },
        ],
      });

      const assetsAfterRemove = await fs.readdir(path.join(pluginRoot, 'assets'));
      expect(assetsAfterRemove).not.toContain('custom-midnight-aurora-chat.png');
      expect(assetsAfterRemove).toContain('custom-midnight-aurora-home.svg');
      // Built-in assets must NEVER be deleted
      expect(assetsAfterRemove).toContain('home-firefly-night.svg');

      // 3. Rename custom theme -> old JSON & old custom-* assets cleaned up
      const renamedTheme = {
        ...saveRes.list.themes.find((t) => t.theme.id === 'midnight-aurora')!.theme,
        id: 'polar-aurora',
        label: 'Polar Aurora',
      };
      const renameRes = await storage.saveTheme({
        theme: renamedTheme,
        previousId: 'midnight-aurora',
        surfaces: [{ surface: 'home', action: 'keep' }],
      });
      expect(renameRes.savedId).toBe('polar-aurora');
      const themeFilesAfterRename = await fs.readdir(path.join(pluginRoot, 'themes'));
      expect(themeFilesAfterRename).toContain('polar-aurora.json');
      expect(themeFilesAfterRename).not.toContain('midnight-aurora.json');

      const assetsAfterRename = await fs.readdir(path.join(pluginRoot, 'assets'));
      expect(assetsAfterRename).toContain('custom-polar-aurora-home.svg');
      expect(assetsAfterRename).not.toContain('custom-midnight-aurora-home.svg');

      // 4. Duplicate theme -> copies custom assets to independent filenames
      const dupRes = await storage.duplicateTheme('polar-aurora', 'polar-aurora-v2', 'Polar Aurora V2');
      expect(dupRes.newId).toBe('polar-aurora-v2');
      const assetsAfterDup = await fs.readdir(path.join(pluginRoot, 'assets'));
      expect(assetsAfterDup).toContain('custom-polar-aurora-v2-home.svg');

      // 5. Delete polar-aurora -> its custom assets are removed, while duplicate's assets stay intact
      await storage.deleteTheme('polar-aurora');
      const assetsAfterDelete = await fs.readdir(path.join(pluginRoot, 'assets'));
      expect(assetsAfterDelete).not.toContain('custom-polar-aurora-home.svg');
      expect(assetsAfterDelete).toContain('custom-polar-aurora-v2-home.svg');

      // 6. Clean up duplicate
      await storage.deleteTheme('polar-aurora-v2');
    });

    it('rejects renaming built-in theme IDs and prevents deleting the last remaining theme', async () => {
      const list = await storage.listThemes();
      const firefly = list.themes.find((t) => t.theme.id === 'firefly-night')!.theme;

      await expect(
        storage.saveTheme({
          theme: { ...firefly, id: 'firefly-renamed' },
          previousId: 'firefly-night',
        }),
      ).rejects.toThrow(/built-in/i);

      // Delete one built-in so only 1 theme remains
      await storage.deleteTheme('clear-stream');
      await expect(storage.deleteTheme('firefly-night')).rejects.toThrow(/last remaining/i);
    });

    it('rejects reserved Antigravity theme labels', async () => {
      const badDark = makeCustomTheme('bad-dracula', 'Dracula', 'dark');
      await expect(storage.saveTheme({ theme: badDark })).rejects.toThrow(/reserved/i);

      const badBoth = makeCustomTheme('bad-catppuccin', 'Catppuccin', 'light');
      await expect(storage.saveTheme({ theme: badBoth })).rejects.toThrow(/reserved/i);

      await expect(
        storage.duplicateTheme('firefly-night', 'dup-nord', 'Nord'),
      ).rejects.toThrow(/reserved/i);
    });

    it('enforces the 32-theme hard cap across save, duplicate, and import', async () => {
      // Already have 2 built-ins; create 30 more to reach 32
      for (let i = 1; i <= MAX_THEMES_PER_PLUGIN - 2; i += 1) {
        const id = `custom-theme-${String(i).padStart(2, '0')}`;
        const t = makeCustomTheme(id, `Custom Theme ${i}`, i % 2 === 0 ? 'light' : 'dark');
        await storage.saveTheme({ theme: t });
      }

      const listAtCap = await storage.listThemes({ includeDataUris: false });
      expect(listAtCap.themes.length).toBe(MAX_THEMES_PER_PLUGIN);

      // 33rd save must fail
      await expect(
        storage.saveTheme({ theme: makeCustomTheme('theme-33', 'Theme 33', 'dark') }),
      ).rejects.toThrow(/32/);

      // Duplicate at cap must fail
      await expect(storage.duplicateTheme('firefly-night')).rejects.toThrow(/32/);

      // Import new theme at cap must fail
      const exported = await storage.exportTheme('firefly-night');
      await expect(
        storage.importTheme(exported.bundle, 'imported-33', 'Imported 33'),
      ).rejects.toThrow(/32/);

      // Updating an existing theme at cap still succeeds
      const updated = makeCustomTheme('custom-theme-01', 'Custom Theme 1 Updated', 'dark');
      const updateRes = await storage.saveTheme({ theme: updated });
      expect(updateRes.savedId).toBe('custom-theme-01');
    });

    it('enforces hybrid SVG <= 512 KiB limit and rejects oversized base images', async () => {
      // ~450 KiB binary -> ~600 KiB base64 inside SVG -> exceeds 512 KiB SVG cap!
      const hugePayload = Buffer.alloc(450 * 1024, 0x41).toString('base64');
      const hugeDataUri = `data:image/webp;base64,${hugePayload}`;

      await expect(
        storage.saveTheme({
          theme: makeCustomTheme('oversized-hybrid', 'Oversized Hybrid', 'dark'),
          surfaces: [
            {
              surface: 'home',
              action: 'hybrid-svg',
              dataUri: hugeDataUri,
              effect: { id: 'snowfall', intensity: 'medium', speed: 'normal' },
            },
          ],
        }),
      ).rejects.toThrow(/512|exceed|size|SVG/i);

      // Ensure no partial file was left behind
      const files = await fs.readdir(path.join(pluginRoot, 'themes'));
      expect(files).not.toContain('oversized-hybrid.json');
    });

    it('resets a modified built-in theme back to factory JSON & SVG assets and cleans custom assets', async () => {
      const list = await storage.listThemes();
      const firefly = list.themes.find((t) => t.theme.id === 'firefly-night')!.theme;

      // Modify built-in theme color and attach a custom wallpaper
      await storage.saveTheme({
        theme: {
          ...firefly,
          label: 'Modified Firefly',
          seeds: { ...firefly.seeds, primary: '#FF5555' },
        },
        surfaces: [
          {
            surface: 'home',
            action: 'overlay-svg',
            effect: { id: 'sakura', intensity: 'high', speed: 'fast' },
          },
        ],
      });

      // Corrupt one built-in asset file on disk to verify reset restores it from builtins/assets/
      const homeAssetPath = path.join(pluginRoot, 'assets', 'home-firefly-night.svg');
      const originalBuiltinAsset = await fs.readFile(
        path.join(pluginRoot, 'builtins', 'assets', 'home-firefly-night.svg'),
        'utf8',
      );
      await fs.writeFile(homeAssetPath, '<svg xmlns="http://www.w3.org/2000/svg"><!-- tampered --></svg>');

      const resetRes = await storage.resetBuiltin('firefly-night');
      expect(resetRes.resetId).toBe('firefly-night');

      const restored = resetRes.list.themes.find((t) => t.theme.id === 'firefly-night')!;
      expect(restored.theme.label).toBe('夏夜微光 · Firefly Night');
      expect(restored.theme.seeds.primary).toBe('#F6D365');
      expect(restored.meta.surfaces.home?.effect.id).toBe('fireflies');

      const restoredAssetText = await fs.readFile(homeAssetPath, 'utf8');
      expect(restoredAssetText).toBe(originalBuiltinAsset);

      // Orphaned custom-firefly-night-home.svg must have been cleaned up
      const assets = await fs.readdir(path.join(pluginRoot, 'assets'));
      expect(assets).not.toContain('custom-firefly-night-home.svg');
      for (const builtinAsset of BUILTIN_ASSETS) {
        if (builtinAsset !== 'logo.svg' && builtinAsset !== 'logo.png') {
          expect(assets).toContain(builtinAsset);
        }
      }
    });

    it('exports and imports a portable theme bundle round-trip and rejects unsafe SVG bundles', async () => {
      const theme = makeCustomTheme('sakura-breeze', 'Sakura Breeze', 'light');
      await storage.saveTheme({
        theme,
        surfaces: [
          {
            surface: 'home',
            action: 'hybrid-svg',
            dataUri: TINY_PNG_DATA_URI,
            effect: { id: 'sakura', intensity: 'medium', speed: 'normal' },
          },
          {
            surface: 'chat',
            action: 'raster',
            dataUri: TINY_PNG_DATA_URI,
            mimeType: 'image/png',
          },
        ],
      });

      const { bundle } = await storage.exportTheme('sakura-breeze');
      expect(bundle.formatVersion).toBe(1);
      expect(Object.keys(bundle.assets)).toContain('assets/custom-sakura-breeze-home.svg');
      expect(Object.keys(bundle.assets)).toContain('assets/custom-sakura-breeze-chat.png');

      // Import under a new ID & label
      const imported = await storage.importTheme(bundle, 'sakura-imported', 'Sakura Imported');
      expect(imported.importedId).toBe('sakura-imported');

      const importedRecord = imported.list.themes.find((t) => t.theme.id === 'sakura-imported')!;
      expect(importedRecord.theme.label).toBe('Sakura Imported');
      expect(importedRecord.theme.wallpapers?.home?.src).toBe('assets/custom-sakura-imported-home.svg');
      expect(importedRecord.theme.wallpapers?.chat?.src).toBe('assets/custom-sakura-imported-chat.png');
      expect(importedRecord.assetInfo.home?.bytes).toBeGreaterThan(0);

      // Reject bundle containing DTD (<!DOCTYPE)
      const dtdSvg = '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"></svg>';
      const maliciousDtdBundle: PortableThemeBundle = {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        theme: {
          ...makeCustomTheme('evil-dtd', 'Evil DTD', 'dark'),
          wallpapers: { home: { src: 'assets/evil.svg' } },
        },
        assets: {
          'assets/evil.svg': {
            mimeType: 'image/svg+xml',
            dataUri: `data:image/svg+xml;base64,${Buffer.from(dtdSvg, 'utf8').toString('base64')}`,
          },
        },
      };
      await expect(storage.importTheme(maliciousDtdBundle)).rejects.toThrow(/DTD|DOCTYPE|rejected/i);

      // Reject bundle containing feGaussianBlur
      const blurSvg =
        '<svg xmlns="http://www.w3.org/2000/svg"><defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter></defs></svg>';
      const maliciousBlurBundle: PortableThemeBundle = {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        theme: {
          ...makeCustomTheme('evil-blur', 'Evil Blur', 'dark'),
          wallpapers: { home: { src: 'assets/blur.svg' } },
        },
        assets: {
          'assets/blur.svg': {
            mimeType: 'image/svg+xml',
            dataUri: `data:image/svg+xml;base64,${Buffer.from(blurSvg, 'utf8').toString('base64')}`,
          },
        },
      };
      await expect(storage.importTheme(maliciousBlurBundle)).rejects.toThrow(
        /feGaussianBlur|blur|rejected/i,
      );
    });
  });

  describe('MCP Protocol Integration (createThemeStudioServer)', () => {
    it('exposes UI resource, open_theme_studio entrypoints, and all 7 app-only tools cleanly', async () => {
      const dummyHtmlPath = path.join(pluginRoot, 'dist', 'app.html');
      await fs.mkdir(path.dirname(dummyHtmlPath), { recursive: true });
      await fs.writeFile(dummyHtmlPath, '<!doctype html><html><body>Theme Studio</body></html>', 'utf8');

      const handle = createThemeStudioServer({
        pluginRoot,
        dataDir,
        appHtmlPath: dummyHtmlPath,
      });

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test-client', version: '1.0.0' });

      await Promise.all([handle.server.connect(serverTransport), client.connect(clientTransport)]);

      try {
        // 1. Check UI resource registration & read
        const resources = await client.listResources();
        const uiRes = resources.resources.find((r) => r.uri === APP_RESOURCE_URI);
        expect(uiRes).toBeDefined();
        expect(uiRes?.mimeType).toBe(APP_MIME_TYPE);

        const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
        expect(readRes.contents[0].mimeType).toBe(APP_MIME_TYPE);
        expect('text' in readRes.contents[0] ? readRes.contents[0].text : '').toContain('Theme Studio');

        // 2. Check registered tools & metadata
        const tools = await client.listTools();
        const toolNames = tools.tools.map((t) => t.name).sort();
        expect(toolNames).toEqual([
          'open_theme_studio',
          'studio_delete_theme',
          'studio_duplicate_theme',
          'studio_export_theme',
          'studio_import_theme',
          'studio_list_themes',
          'studio_reset_builtin',
          'studio_save_theme',
        ]);

        const openTool = tools.tools.find((t) => t.name === 'open_theme_studio')!;
        expect(openTool._meta).toEqual({
          ui: { resourceUri: APP_RESOURCE_URI },
          'com.google.antigravity/ui': {
            entrypoints: [
              { type: 'aux_pane', title: 'Theme Studio', hideFloatingComposer: true },
              { type: 'global', title: 'Theme Studio' },
            ],
          },
        });

        for (const appToolName of toolNames.filter((n) => n !== 'open_theme_studio')) {
          const tool = tools.tools.find((t) => t.name === appToolName)!;
          expect(tool._meta).toEqual({ ui: { visibility: ['app'] } });
        }

        // 3. Call open_theme_studio with empty {} (entrypoint launch contract)
        const openResult = await client.callTool({ name: 'open_theme_studio', arguments: {} });
        expect(openResult.isError).toBeFalsy();
        const openStructured = openResult.structuredContent as unknown as StudioListResponse;
        expect(openStructured.themes.length).toBe(2);

        // 4. Call studio_list_themes & studio_export_theme
        const listResult = await client.callTool({ name: 'studio_list_themes', arguments: {} });
        expect(listResult.isError).toBeFalsy();

        const exportResult = await client.callTool({
          name: 'studio_export_theme',
          arguments: { id: 'firefly-night' },
        });
        expect(exportResult.isError).toBeFalsy();
        const exportedBundle = (exportResult.structuredContent as { bundle: PortableThemeBundle }).bundle;
        expect(exportedBundle.theme.id).toBe('firefly-night');
      } finally {
        await client.close();
        await handle.close();
      }
    });
  });
});
