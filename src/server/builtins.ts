import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BUILTIN_THEME_IDS, type BuiltinThemeId } from '../shared/constants.js';
import type {
  EffectConfig,
  StudioSurfaceMeta,
  StudioThemeMeta,
  SurfaceFilterConfig,
  SurfaceKey,
  ThemeConfig,
} from '../shared/types.js';

export const BUILTIN_ASSET_MAP: Record<BuiltinThemeId, readonly string[]> = {
  'firefly-night': [
    'home-firefly-night.svg',
    'chat-bg.svg',
    'chat-column-fireflies.svg',
  ],
  'clear-stream': [
    'home-clear-stream.svg',
    'chat-clear-stream-bg.svg',
    'chat-clear-stream-column.svg',
  ],
};

export const DEFAULT_FILTERS: SurfaceFilterConfig = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
};

export const DEFAULT_EFFECT: EffectConfig = {
  id: 'none',
  intensity: 'medium',
  speed: 'normal',
};

export function isBuiltinThemeId(id: string): id is BuiltinThemeId {
  return (BUILTIN_THEME_IDS as readonly string[]).includes(id);
}

/**
 * Atomically writes a file by writing to a sibling temp file and renaming into place.
 */
export async function atomicWriteFile(filePath: string, data: string | Buffer): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const base = path.basename(filePath);
  const tmpName = `.${base}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

export function createDefaultSurfaceMeta(
  effect: EffectConfig = DEFAULT_EFFECT,
  extra?: Partial<StudioSurfaceMeta>,
): StudioSurfaceMeta {
  return {
    effect: { ...effect },
    filters: { ...DEFAULT_FILTERS },
    hasCustomImage: false,
    ...extra,
  };
}

export function createDefaultThemeMeta(id: string, isBuiltin = false): StudioThemeMeta {
  return {
    id,
    isBuiltin,
    updatedAt: new Date().toISOString(),
    surfaces: {},
  };
}

export function getDefaultBuiltinMeta(id: BuiltinThemeId): StudioThemeMeta {
  const now = new Date().toISOString();
  if (id === 'firefly-night') {
    return {
      id: 'firefly-night',
      isBuiltin: true,
      updatedAt: now,
      surfaces: {
        home: createDefaultSurfaceMeta(
          { id: 'fireflies', intensity: 'medium', speed: 'normal', accentColor: '#F6D365' },
          { mimeType: 'image/svg+xml' },
        ),
        chat: createDefaultSurfaceMeta(
          { id: 'fireflies', intensity: 'low', speed: 'normal', accentColor: '#F6D365' },
          { mimeType: 'image/svg+xml' },
        ),
        chatColumn: createDefaultSurfaceMeta(
          { id: 'fireflies', intensity: 'medium', speed: 'normal', accentColor: '#9EF0B8' },
          { mimeType: 'image/svg+xml' },
        ),
      },
    };
  }

  return {
    id: 'clear-stream',
    isBuiltin: true,
    updatedAt: now,
    surfaces: {
      home: createDefaultSurfaceMeta(
        { id: 'summer-breeze', intensity: 'medium', speed: 'normal', accentColor: '#38BDF8' },
        { mimeType: 'image/svg+xml' },
      ),
      chat: createDefaultSurfaceMeta(
        { id: 'summer-breeze', intensity: 'low', speed: 'normal', accentColor: '#38BDF8' },
        { mimeType: 'image/svg+xml' },
      ),
      chatColumn: createDefaultSurfaceMeta(
        { id: 'summer-breeze', intensity: 'medium', speed: 'normal', accentColor: '#0E7490' },
        { mimeType: 'image/svg+xml' },
      ),
    },
  };
}

/**
 * Restores a built-in theme JSON and its SVG assets from `${pluginRoot}/builtins/`
 * back into `${pluginRoot}/themes/` and `${pluginRoot}/assets/`.
 */
export async function restoreBuiltinTheme(
  pluginRoot: string,
  id: BuiltinThemeId,
): Promise<ThemeConfig> {
  if (!isBuiltinThemeId(id)) {
    throw new Error(`Theme "${id}" is not a built-in theme.`);
  }

  const resolvedRoot = path.resolve(pluginRoot);
  const srcThemePath = path.join(resolvedRoot, 'builtins', 'themes', `${id}.json`);
  const dstThemePath = path.join(resolvedRoot, 'themes', `${id}.json`);

  let rawThemeText: string;
  try {
    rawThemeText = await fs.readFile(srcThemePath, 'utf8');
  } catch (err) {
    throw new Error(
      `Built-in theme backup not found at ${srcThemePath}: ${(err as Error).message}`,
    );
  }

  const parsed = JSON.parse(rawThemeText) as ThemeConfig;

  // Gather built-in asset filenames from static map and theme wallpaper references
  const assetFiles = new Set<string>(BUILTIN_ASSET_MAP[id]);
  const surfaces: SurfaceKey[] = ['home', 'chat', 'chatColumn'];
  for (const surface of surfaces) {
    const src = parsed.wallpapers?.[surface]?.src;
    if (src && src.startsWith('assets/')) {
      const basename = path.posix.basename(src);
      if (basename && basename !== '.' && basename !== '..') {
        assetFiles.add(basename);
      }
    }
  }

  const srcAssetsDir = path.join(resolvedRoot, 'builtins', 'assets');
  const dstAssetsDir = path.join(resolvedRoot, 'assets');
  await fs.mkdir(dstAssetsDir, { recursive: true });

  for (const filename of assetFiles) {
    const srcAssetPath = path.join(srcAssetsDir, filename);
    const dstAssetPath = path.join(dstAssetsDir, filename);
    try {
      const data = await fs.readFile(srcAssetPath);
      await atomicWriteFile(dstAssetPath, data);
    } catch (err) {
      throw new Error(
        `Built-in asset backup missing for "${filename}" at ${srcAssetPath}: ${(err as Error).message}`,
      );
    }
  }

  await atomicWriteFile(dstThemePath, rawThemeText);
  return parsed;
}
