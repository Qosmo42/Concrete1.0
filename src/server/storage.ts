import fs from 'node:fs/promises';
import path from 'node:path';
import { auditThemeContrast } from '../shared/color.js';
import {
  BUILTIN_ASSETS,
  isReservedThemeLabel,
  MAX_RASTER_BYTES,
  MAX_SVG_BYTES,
  MAX_THEME_JSON_BYTES,
  MAX_THEMES_PER_PLUGIN,
  SUPPORTED_WALLPAPER_EXTS,
} from '../shared/constants.js';
import { composeWallpaperSvg } from '../shared/effects.js';
import type {
  EffectConfig,
  PortableThemeBundle,
  SaveThemeInput,
  StudioListResponse,
  StudioSurfaceMeta,
  StudioThemeMeta,
  StudioThemeRecord,
  SurfaceAssetInfo,
  SurfaceKey,
  SurfaceSavePayload,
  ThemeConfig,
  ThemeWallpapers,
} from '../shared/types.js';
import {
  sanitizeThemeId,
  utf8ByteLength,
  validateRasterBytes,
  validateSvgContent,
  validateThemeConfig,
} from '../shared/validators.js';
import {
  atomicWriteFile,
  createDefaultSurfaceMeta,
  createDefaultThemeMeta,
  DEFAULT_EFFECT,
  DEFAULT_FILTERS,
  getDefaultBuiltinMeta,
  isBuiltinThemeId,
  restoreBuiltinTheme,
} from './builtins.js';

const ALL_SURFACES: readonly SurfaceKey[] = ['home', 'chat', 'chatColumn'] as const;
const RASTER_MIME_TO_EXT: Record<string, string> = {
  'image/webp': '.webp',
  'image/png': '.png',
  'image/jpeg': '.jpg',
};
const EXT_TO_MIME: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

interface StudioStateFile {
  version: 1;
  themes: Record<string, StudioThemeMeta>;
}

export interface ThemeStudioStorageOptions {
  pluginRoot: string;
  dataDir: string;
}

export interface SaveThemeResult {
  savedId: string;
  bytesWritten: Record<string, number>;
  list: StudioListResponse;
}

export interface DeleteThemeResult {
  deletedId: string;
  list: StudioListResponse;
}

export interface DuplicateThemeResult {
  newId: string;
  list: StudioListResponse;
}

export interface ResetBuiltinResult {
  resetId: string;
  list: StudioListResponse;
}

export interface ExportThemeResult {
  bundle: PortableThemeBundle;
}

export interface ImportThemeResult {
  importedId: string;
  list: StudioListResponse;
}

function isInsideDir(baseDir: string, candidatePath: string): boolean {
  const rel = path.relative(baseDir, candidatePath);
  if (!rel || rel === '.') return false;
  if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
  return true;
}

/**
 * Resolves the canonical real path for a target that may not yet exist by finding
 * the nearest existing ancestor, resolving its realpath, and appending remaining segments.
 */
async function resolveRealPathAllowMissing(targetPath: string): Promise<string> {
  const abs = path.resolve(targetPath);
  const tail: string[] = [];
  let current = abs;

  while (true) {
    try {
      const real = await fs.realpath(current);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        throw err;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return abs;
      }
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

/**
 * Strict Path Jail: resolves `relativePath` within `baseDir`, blocking `..`,
 * absolute paths, null bytes, Windows drive letters / colons, and symlinks
 * (including dangling symlinks and intermediate directory symlinks) escaping `baseDir`.
 */
export async function resolveSafePath(baseDir: string, relativePath: string): Promise<string> {
  if (typeof relativePath !== 'string' || relativePath.trim().length === 0) {
    throw new Error('Unsafe path: path must be a non-empty string.');
  }
  if (relativePath.includes('\0')) {
    throw new Error('Unsafe path: null bytes are not allowed.');
  }
  if (
    path.isAbsolute(relativePath) ||
    relativePath.startsWith('/') ||
    relativePath.startsWith('\\') ||
    /^[a-zA-Z]:/.test(relativePath) ||
    relativePath.includes(':')
  ) {
    throw new Error(`Unsafe path: absolute paths and drive letters are forbidden ("${relativePath}").`);
  }

  const normalizedSlashes = relativePath.replace(/\\/g, '/');
  const segments = normalizedSlashes.split('/').filter((s) => s.length > 0);
  if (segments.length === 0 || segments.some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`Unsafe path: traversal segments are forbidden ("${relativePath}").`);
  }

  const absBase = path.resolve(baseDir);
  const absTarget = path.resolve(absBase, ...segments);
  if (!isInsideDir(absBase, absTarget)) {
    throw new Error(`Unsafe path: "${relativePath}" escapes base directory.`);
  }

  const realBase = await resolveRealPathAllowMissing(absBase);

  // Inspect every prefix component to catch both live and dangling symlinks
  let cursor = absBase;
  for (const seg of segments) {
    cursor = path.join(cursor, seg);
    let stat: Awaited<ReturnType<typeof fs.lstat>> | null = null;
    try {
      stat = await fs.lstat(cursor);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        break;
      }
      throw err;
    }

    if (stat.isSymbolicLink()) {
      let linkReal: string;
      try {
        linkReal = await fs.realpath(cursor);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') {
          const linkTarget = await fs.readlink(cursor);
          const resolvedLinkTarget = path.resolve(path.dirname(cursor), linkTarget);
          linkReal = await resolveRealPathAllowMissing(resolvedLinkTarget);
        } else {
          throw err;
        }
      }
      if (!isInsideDir(realBase, linkReal)) {
        throw new Error(`Unsafe path: symlink "${relativePath}" resolves outside jail.`);
      }
    }
  }

  const realTarget = await resolveRealPathAllowMissing(absTarget);
  if (!isInsideDir(realBase, realTarget)) {
    throw new Error(`Unsafe path: "${relativePath}" resolves outside base directory.`);
  }

  return absTarget;
}

export function parseDataUri(dataUri: string): { mimeType: string; buffer: Buffer } {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:')) {
    throw new Error('Invalid data URI: must start with "data:".');
  }
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URI: missing comma delimiter.');
  }
  const header = dataUri.slice(5, commaIdx);
  const payload = dataUri.slice(commaIdx + 1);

  const parts = header.split(';').map((p) => p.trim()).filter(Boolean);
  const mimeType = (parts[0] || '').toLowerCase();
  const isBase64 = parts.some((p) => p.toLowerCase() === 'base64');

  if (!mimeType) {
    throw new Error('Invalid data URI: missing MIME type.');
  }

  const buffer = isBase64
    ? Buffer.from(payload, 'base64')
    : Buffer.from(decodeURIComponent(payload), 'utf8');

  return { mimeType, buffer };
}

function getMimeTypeForPath(filePath: string): string | null {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

function isValidThemeIdRaw(id: string): boolean {
  if (typeof id !== 'string' || id.length === 0) return false;
  if (id.includes('/') || id.includes('\\') || id.includes('..') || id.includes('\0') || id.includes(':')) {
    return false;
  }
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id);
}

function normalizeRelativeAssetPath(src: string): string {
  return src.replace(/\\/g, '/').replace(/^\.\//, '');
}

function assertRelativeAssetPath(src: string): string {
  const norm = normalizeRelativeAssetPath(src);
  if (!norm.startsWith('assets/') || norm.length <= 'assets/'.length) {
    throw new Error(`Invalid wallpaper asset path "${src}": must reside inside "assets/".`);
  }
  const ext = path.posix.extname(norm).toLowerCase();
  if (!(SUPPORTED_WALLPAPER_EXTS as readonly string[]).includes(ext)) {
    throw new Error(`Unsupported wallpaper extension "${ext}" in "${src}".`);
  }
  return norm;
}

function cloneTheme(theme: ThemeConfig): ThemeConfig {
  return JSON.parse(JSON.stringify(theme)) as ThemeConfig;
}

export class ThemeStudioStorage {
  readonly pluginRoot: string;
  readonly dataDir: string;

  constructor(options: ThemeStudioStorageOptions) {
    this.pluginRoot = path.resolve(options.pluginRoot);
    this.dataDir = path.resolve(options.dataDir);
  }

  private get themesDir(): string {
    return path.join(this.pluginRoot, 'themes');
  }

  private get assetsDir(): string {
    return path.join(this.pluginRoot, 'assets');
  }

  private get stateFilePath(): string {
    return path.join(this.dataDir, 'studio-state.json');
  }

  private async readStudioState(): Promise<StudioStateFile> {
    try {
      const text = await fs.readFile(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(text) as Partial<StudioStateFile>;
      if (parsed && typeof parsed === 'object' && parsed.themes && typeof parsed.themes === 'object') {
        return { version: 1, themes: parsed.themes };
      }
    } catch {
      // File may not exist yet or be corrupted; initialize cleanly.
    }
    return { version: 1, themes: {} };
  }

  private async writeStudioState(state: StudioStateFile): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    await atomicWriteFile(this.stateFilePath, JSON.stringify(state, null, 2) + '\n');
  }

  private async listThemeFiles(): Promise<string[]> {
    try {
      const entries = await fs.readdir(this.themesDir, { withFileTypes: true });
      return entries
        .filter((e) => !e.name.startsWith('.') && e.name.endsWith('.json') && (e.isFile() || e.isSymbolicLink()))
        .map((e) => e.name)
        .sort((a, b) => a.localeCompare(b));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }
  }

  private async loadThemeById(id: string): Promise<ThemeConfig | null> {
    if (!isValidThemeIdRaw(id)) {
      throw new Error(`Invalid theme ID "${id}".`);
    }
    const themePath = await resolveSafePath(this.pluginRoot, `themes/${id}.json`);
    try {
      const text = await fs.readFile(themePath, 'utf8');
      return JSON.parse(text) as ThemeConfig;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  private async loadAllRawThemes(): Promise<ThemeConfig[]> {
    const files = await this.listThemeFiles();
    const themes: ThemeConfig[] = [];

    for (const file of files) {
      try {
        const safePath = await resolveSafePath(this.pluginRoot, `themes/${file}`);
        const text = await fs.readFile(safePath, 'utf8');
        const parsed = JSON.parse(text) as ThemeConfig;
        if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
          themes.push(parsed);
        }
      } catch (err) {
        console.error(`[theme-studio] Skipping unreadable theme file "${file}": ${(err as Error).message}`);
      }
    }

    themes.sort((a, b) => a.id.localeCompare(b.id));
    return themes.slice(0, MAX_THEMES_PER_PLUGIN);
  }

  private async buildAssetInfo(
    theme: ThemeConfig,
    includeDataUris: boolean,
  ): Promise<Partial<Record<SurfaceKey, SurfaceAssetInfo>>> {
    const assetInfo: Partial<Record<SurfaceKey, SurfaceAssetInfo>> = {};
    if (!theme.wallpapers) return assetInfo;

    for (const surface of ALL_SURFACES) {
      const cfg = theme.wallpapers[surface];
      if (!cfg?.src) continue;
      try {
        const normSrc = assertRelativeAssetPath(cfg.src);
        const absPath = await resolveSafePath(this.pluginRoot, normSrc);
        const stat = await fs.stat(absPath);
        const mimeType = getMimeTypeForPath(absPath) ?? 'application/octet-stream';
        const info: SurfaceAssetInfo = {
          src: normSrc,
          bytes: stat.size,
          mimeType,
        };
        if (includeDataUris && stat.size <= MAX_RASTER_BYTES) {
          const buf = await fs.readFile(absPath);
          info.dataUri = `data:${mimeType};base64,${buf.toString('base64')}`;
        }
        assetInfo[surface] = info;
      } catch {
        // Missing or unsafe asset reference is omitted from preview info.
      }
    }

    return assetInfo;
  }

  private buildMergedMeta(id: string, persisted?: StudioThemeMeta): StudioThemeMeta {
    const isBuiltin = isBuiltinThemeId(id);
    const defaults = isBuiltin ? getDefaultBuiltinMeta(id) : createDefaultThemeMeta(id, false);
    if (!persisted) return defaults;
    return {
      ...defaults,
      ...persisted,
      id,
      isBuiltin,
      surfaces: {
        ...defaults.surfaces,
        ...(persisted.surfaces ?? {}),
      },
    };
  }

  async listThemes(options?: { includeDataUris?: boolean }): Promise<StudioListResponse> {
    const includeDataUris = options?.includeDataUris ?? true;
    const rawThemes = await this.loadAllRawThemes();
    const state = await this.readStudioState();

    const records: StudioThemeRecord[] = [];
    for (const theme of rawThemes) {
      const isBuiltin = isBuiltinThemeId(theme.id);
      const meta = this.buildMergedMeta(theme.id, state.themes[theme.id]);
      const audit = auditThemeContrast(theme);
      const assetInfo = await this.buildAssetInfo(theme, includeDataUris);

      records.push({
        theme,
        isBuiltin,
        meta,
        audit,
        assetInfo,
      });
    }

    return {
      pluginRoot: this.pluginRoot,
      maxThemes: MAX_THEMES_PER_PLUGIN,
      themes: records,
    };
  }

  /**
   * Garbage-collects unreferenced `assets/custom-*` files.
   * NEVER deletes any file in `BUILTIN_ASSETS`.
   */
  async cleanupOrphanAssets(): Promise<string[]> {
    const themes = await this.loadAllRawThemes();
    const referenced = new Set<string>();

    for (const theme of themes) {
      if (!theme.wallpapers) continue;
      for (const surface of ALL_SURFACES) {
        const src = theme.wallpapers[surface]?.src;
        if (!src) continue;
        const norm = normalizeRelativeAssetPath(src);
        if (norm.startsWith('assets/')) {
          referenced.add(path.posix.basename(norm));
        }
      }
    }

    let entries: string[];
    try {
      entries = await fs.readdir(this.assetsDir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw err;
    }

    const deleted: string[] = [];
    for (const name of entries) {
      if (BUILTIN_ASSETS.has(name)) continue;
      if (!name.startsWith('custom-')) continue;
      if (referenced.has(name)) continue;

      try {
        const absPath = await resolveSafePath(this.pluginRoot, `assets/${name}`);
        await fs.unlink(absPath);
        deleted.push(name);
      } catch {
        // Ignore race or non-existent file
      }
    }

    return deleted;
  }

  async saveTheme(input: SaveThemeInput): Promise<SaveThemeResult> {
    if (!input || !input.theme) {
      throw new Error('saveTheme requires a theme payload.');
    }

    const theme = cloneTheme(input.theme);
    const previousId = input.previousId;

    if (!isValidThemeIdRaw(theme.id)) {
      throw new Error(
        `Invalid theme ID "${theme.id}": use lowercase letters, digits, hyphens, or underscores.`,
      );
    }
    if (previousId !== undefined && !isValidThemeIdRaw(previousId)) {
      throw new Error(`Invalid previousId "${previousId}".`);
    }

    // Keep built-in IDs stable
    if (previousId && previousId !== theme.id) {
      if (isBuiltinThemeId(previousId)) {
        throw new Error(`Cannot rename built-in theme ID "${previousId}".`);
      }
      if (isBuiltinThemeId(theme.id)) {
        throw new Error(`Cannot rename a custom theme to built-in ID "${theme.id}".`);
      }
    }

    if (isReservedThemeLabel(theme.label, theme.mode)) {
      throw new Error(
        `Theme label "${theme.label}" is reserved by Antigravity. Choose a distinct label.`,
      );
    }

    // Check 32-theme cap for new themes
    const existingThemes = await this.loadAllRawThemes();
    const existingIds = new Set(existingThemes.map((t) => t.id));
    const isReplacingExisting =
      existingIds.has(theme.id) || (previousId !== undefined && existingIds.has(previousId));
    if (!isReplacingExisting && existingIds.size >= MAX_THEMES_PER_PLUGIN) {
      throw new Error(
        `Maximum of ${MAX_THEMES_PER_PLUGIN} themes per plugin reached. Delete a theme before creating a new one.`,
      );
    }

    // Pre-validate basic theme config before processing heavy assets
    const initialValidation = validateThemeConfig(theme);
    if (!initialValidation.valid) {
      throw new Error(`Theme validation failed: ${initialValidation.errors.join('; ')}`);
    }

    const lookupId = previousId ?? theme.id;
    const existingTheme = await this.loadThemeById(lookupId);
    const state = await this.readStudioState();
    const existingMeta = this.buildMergedMeta(
      theme.id,
      state.themes[lookupId] ?? state.themes[theme.id],
    );

    const nextWallpapers: ThemeWallpapers = { ...(theme.wallpapers ?? {}) };
    const nextSurfacesMeta: Partial<Record<SurfaceKey, StudioSurfaceMeta>> = {
      ...(existingMeta.surfaces ?? {}),
      ...(input.meta?.surfaces ?? {}),
    };

    // Prepare all pending asset writes in memory FIRST so validation errors leave zero artifacts
    const pendingAssetWrites: Array<{ relPath: string; absPath: string; data: string | Buffer; bytes: number }> = [];

    const surfaces: SurfaceSavePayload[] = input.surfaces ?? [];
    for (const payload of surfaces) {
      const surface = payload.surface;
      if (!ALL_SURFACES.includes(surface)) {
        throw new Error(`Unsupported surface "${String(surface)}".`);
      }

      const prevSurfaceMeta = nextSurfacesMeta[surface] ?? createDefaultSurfaceMeta();

      if (payload.action === 'remove') {
        delete nextWallpapers[surface];
        nextSurfacesMeta[surface] = createDefaultSurfaceMeta(payload.effect ?? DEFAULT_EFFECT, {
          filters: payload.filters ? { ...payload.filters } : { ...DEFAULT_FILTERS },
          hasCustomImage: false,
          mimeType: undefined,
          byteSize: undefined,
        });
        continue;
      }

      if (payload.action === 'keep') {
        const kept = nextWallpapers[surface] ?? existingTheme?.wallpapers?.[surface];
        if (kept) {
          const normSrc = assertRelativeAssetPath(kept.src);
          await resolveSafePath(this.pluginRoot, normSrc);
          nextWallpapers[surface] = {
            ...kept,
            src: normSrc,
            opacity: payload.opacity ?? kept.opacity,
            rendering: payload.rendering ?? kept.rendering,
          };
        }
        nextSurfacesMeta[surface] = {
          ...prevSurfaceMeta,
          effect: payload.effect ? { ...payload.effect } : prevSurfaceMeta.effect,
          filters: payload.filters ? { ...payload.filters } : prevSurfaceMeta.filters,
        };
        continue;
      }

      if (payload.action === 'raster') {
        if (!payload.dataUri) {
          throw new Error(`Surface "${surface}" action "raster" requires dataUri.`);
        }
        const { mimeType: parsedMime, buffer } = parseDataUri(payload.dataUri);
        const mimeType = (payload.mimeType ?? parsedMime).toLowerCase();
        const ext = RASTER_MIME_TO_EXT[mimeType];
        if (!ext) {
          throw new Error(`Unsupported raster MIME type "${mimeType}" for surface "${surface}".`);
        }

        const rasterCheck = validateRasterBytes(buffer.byteLength, mimeType);
        if (!rasterCheck.valid) {
          throw new Error(
            `Raster validation failed for "${surface}": ${rasterCheck.errors.join('; ')}`,
          );
        }
        if (buffer.byteLength > MAX_RASTER_BYTES) {
          throw new Error(
            `Raster asset for "${surface}" exceeds ${MAX_RASTER_BYTES} bytes limit.`,
          );
        }

        const relPath = `assets/custom-${theme.id}-${surface}${ext}`;
        const absPath = await resolveSafePath(this.pluginRoot, relPath);
        pendingAssetWrites.push({ relPath, absPath, data: buffer, bytes: buffer.byteLength });

        nextWallpapers[surface] = {
          src: relPath,
          rendering: payload.rendering ?? nextWallpapers[surface]?.rendering ?? 'auto',
          opacity: payload.opacity ?? nextWallpapers[surface]?.opacity ?? 1,
        };
        nextSurfacesMeta[surface] = {
          effect: payload.effect ? { ...payload.effect } : { ...DEFAULT_EFFECT },
          filters: payload.filters ? { ...payload.filters } : { ...DEFAULT_FILTERS },
          hasCustomImage: true,
          mimeType,
          byteSize: buffer.byteLength,
        };
        continue;
      }

      if (payload.action === 'hybrid-svg' || payload.action === 'overlay-svg') {
        const effect: EffectConfig = payload.effect ?? { ...DEFAULT_EFFECT };
        if (payload.action === 'hybrid-svg' && !payload.dataUri) {
          throw new Error(`Surface "${surface}" action "hybrid-svg" requires base image dataUri.`);
        }

        const svgText = composeWallpaperSvg({
          surface,
          mode: theme.mode,
          effect,
          baseImageDataUri: payload.action === 'hybrid-svg' ? payload.dataUri : undefined,
        });

        const svgCheck = validateSvgContent(svgText);
        if (!svgCheck.valid) {
          throw new Error(
            `SVG validation failed for "${surface}": ${svgCheck.errors.join('; ')}`,
          );
        }
        const byteLength = utf8ByteLength(svgText);
        if (byteLength > MAX_SVG_BYTES) {
          throw new Error(
            `Composed SVG for "${surface}" is ${byteLength} bytes, exceeding ${MAX_SVG_BYTES} bytes limit.`,
          );
        }

        const relPath = `assets/custom-${theme.id}-${surface}.svg`;
        const absPath = await resolveSafePath(this.pluginRoot, relPath);
        pendingAssetWrites.push({ relPath, absPath, data: svgText, bytes: byteLength });

        nextWallpapers[surface] = {
          src: relPath,
          rendering: payload.rendering ?? nextWallpapers[surface]?.rendering ?? 'auto',
          opacity: payload.opacity ?? nextWallpapers[surface]?.opacity ?? 1,
        };
        nextSurfacesMeta[surface] = {
          effect: { ...effect },
          filters: payload.filters ? { ...payload.filters } : { ...DEFAULT_FILTERS },
          hasCustomImage: payload.action === 'hybrid-svg',
          mimeType: 'image/svg+xml',
          byteSize: byteLength,
        };
      }
    }

    // When renaming a theme, migrate any retained custom-<previousId>-* assets to custom-<newId>-*
    if (previousId && previousId !== theme.id) {
      const oldPrefix = `assets/custom-${previousId}-`;
      for (const surface of ALL_SURFACES) {
        const wp = nextWallpapers[surface];
        if (!wp?.src) continue;
        const normSrc = normalizeRelativeAssetPath(wp.src);
        if (normSrc.startsWith(oldPrefix)) {
          const ext = path.posix.extname(normSrc).toLowerCase();
          const newRel = `assets/custom-${theme.id}-${surface}${ext}`;
          const alreadyScheduled = pendingAssetWrites.some((w) => w.relPath === newRel);
          if (!alreadyScheduled) {
            const oldAbs = await resolveSafePath(this.pluginRoot, normSrc);
            const newAbs = await resolveSafePath(this.pluginRoot, newRel);
            try {
              const buf = await fs.readFile(oldAbs);
              pendingAssetWrites.push({ relPath: newRel, absPath: newAbs, data: buf, bytes: buf.byteLength });
              nextWallpapers[surface] = { ...wp, src: newRel };
            } catch {
              // If old asset wasn't on disk, keep original path and let validation/UI handle
            }
          }
        }
      }
    }

    // Verify all wallpaper paths on the final theme are strictly jailed inside assets/
    for (const surface of ALL_SURFACES) {
      const wp = nextWallpapers[surface];
      if (!wp) continue;
      const normSrc = assertRelativeAssetPath(wp.src);
      await resolveSafePath(this.pluginRoot, normSrc);
      nextWallpapers[surface] = { ...wp, src: normSrc };
    }

    if (Object.keys(nextWallpapers).length > 0) {
      theme.wallpapers = nextWallpapers;
    } else {
      delete theme.wallpapers;
    }

    const finalValidation = validateThemeConfig(theme);
    if (!finalValidation.valid) {
      throw new Error(`Theme validation failed: ${finalValidation.errors.join('; ')}`);
    }

    const themeJson = JSON.stringify(theme, null, 2) + '\n';
    const themeJsonBytes = utf8ByteLength(themeJson);
    if (themeJsonBytes > MAX_THEME_JSON_BYTES) {
      throw new Error(
        `Theme JSON is ${themeJsonBytes} bytes, exceeding the ${MAX_THEME_JSON_BYTES} bytes (64 KiB) limit.`,
      );
    }

    const targetThemeRel = `themes/${theme.id}.json`;
    const targetThemeAbs = await resolveSafePath(this.pluginRoot, targetThemeRel);

    // Commit writes atomically
    const bytesWritten: Record<string, number> = {};
    for (const write of pendingAssetWrites) {
      await atomicWriteFile(write.absPath, write.data);
      bytesWritten[write.relPath] = write.bytes;
    }

    await atomicWriteFile(targetThemeAbs, themeJson);
    bytesWritten[targetThemeRel] = themeJsonBytes;

    // Remove old theme JSON if renamed
    if (previousId && previousId !== theme.id) {
      const oldThemeAbs = await resolveSafePath(this.pluginRoot, `themes/${previousId}.json`);
      try {
        await fs.unlink(oldThemeAbs);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw err;
        }
      }
      delete state.themes[previousId];
    }

    // Persist studio metadata
    state.themes[theme.id] = {
      id: theme.id,
      isBuiltin: isBuiltinThemeId(theme.id),
      updatedAt: new Date().toISOString(),
      surfaces: nextSurfacesMeta,
    };
    await this.writeStudioState(state);

    // Clean up orphaned custom assets
    await this.cleanupOrphanAssets();

    return {
      savedId: theme.id,
      bytesWritten,
      list: await this.listThemes(),
    };
  }

  async deleteTheme(id: string): Promise<DeleteThemeResult> {
    if (!isValidThemeIdRaw(id)) {
      throw new Error(`Invalid theme ID "${id}".`);
    }

    const themeAbs = await resolveSafePath(this.pluginRoot, `themes/${id}.json`);
    const allThemes = await this.loadAllRawThemes();
    const exists = allThemes.some((t) => t.id === id);
    if (!exists) {
      throw new Error(`Theme "${id}" not found.`);
    }

    if (allThemes.length <= 1) {
      throw new Error('Cannot delete the last remaining theme.');
    }

    await fs.unlink(themeAbs);

    const state = await this.readStudioState();
    delete state.themes[id];
    await this.writeStudioState(state);

    await this.cleanupOrphanAssets();

    return {
      deletedId: id,
      list: await this.listThemes(),
    };
  }

  async duplicateTheme(
    sourceId: string,
    newId?: string,
    newLabel?: string,
  ): Promise<DuplicateThemeResult> {
    const source = await this.loadThemeById(sourceId);
    if (!source) {
      throw new Error(`Source theme "${sourceId}" not found.`);
    }

    const existingThemes = await this.loadAllRawThemes();
    const existingIds = new Set(existingThemes.map((t) => t.id));
    if (existingIds.size >= MAX_THEMES_PER_PLUGIN) {
      throw new Error(
        `Maximum of ${MAX_THEMES_PER_PLUGIN} themes per plugin reached. Delete a theme before duplicating.`,
      );
    }

    let targetId: string;
    if (newId !== undefined && newId.trim().length > 0) {
      targetId = sanitizeThemeId(newId);
      if (!isValidThemeIdRaw(targetId)) {
        throw new Error(`Invalid target theme ID "${newId}".`);
      }
      if (existingIds.has(targetId) || isBuiltinThemeId(targetId)) {
        throw new Error(`Theme ID "${targetId}" already exists or is reserved.`);
      }
    } else {
      const baseSlug = sanitizeThemeId(`${sourceId}-copy`) || 'theme-copy';
      targetId = baseSlug;
      let suffix = 2;
      while (existingIds.has(targetId) || isBuiltinThemeId(targetId)) {
        targetId = `${baseSlug}-${suffix}`;
        suffix += 1;
      }
    }

    let targetLabel: string;
    if (newLabel !== undefined && newLabel.trim().length > 0) {
      targetLabel = newLabel.trim();
      if (isReservedThemeLabel(targetLabel, source.mode)) {
        throw new Error(`Theme label "${targetLabel}" is reserved by Antigravity.`);
      }
    } else {
      const existingLabels = new Set(existingThemes.map((t) => t.label.trim().toLowerCase()));
      let candidate = `${source.label} Copy`;
      let suffix = 2;
      while (
        isReservedThemeLabel(candidate, source.mode) ||
        existingLabels.has(candidate.toLowerCase())
      ) {
        candidate = `${source.label} Copy ${suffix}`;
        suffix += 1;
      }
      targetLabel = candidate;
    }

    const duplicated = cloneTheme(source);
    duplicated.id = targetId;
    duplicated.label = targetLabel;

    // Copy any non-built-in (custom) assets to new filenames so future edits never collide
    if (duplicated.wallpapers) {
      for (const surface of ALL_SURFACES) {
        const wp = duplicated.wallpapers[surface];
        if (!wp?.src) continue;
        const normSrc = assertRelativeAssetPath(wp.src);
        const basename = path.posix.basename(normSrc);
        if (BUILTIN_ASSETS.has(basename)) {
          duplicated.wallpapers[surface] = { ...wp, src: normSrc };
          continue;
        }
        const srcAbs = await resolveSafePath(this.pluginRoot, normSrc);
        const ext = path.posix.extname(normSrc).toLowerCase();
        const dstRel = `assets/custom-${targetId}-${surface}${ext}`;
        const dstAbs = await resolveSafePath(this.pluginRoot, dstRel);
        try {
          const data = await fs.readFile(srcAbs);
          await atomicWriteFile(dstAbs, data);
          duplicated.wallpapers[surface] = { ...wp, src: dstRel };
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw err;
          }
        }
      }
    }

    const validation = validateThemeConfig(duplicated);
    if (!validation.valid) {
      throw new Error(`Duplicated theme validation failed: ${validation.errors.join('; ')}`);
    }

    const jsonText = JSON.stringify(duplicated, null, 2) + '\n';
    if (utf8ByteLength(jsonText) > MAX_THEME_JSON_BYTES) {
      throw new Error(`Duplicated theme JSON exceeds ${MAX_THEME_JSON_BYTES} bytes limit.`);
    }

    const dstThemeAbs = await resolveSafePath(this.pluginRoot, `themes/${targetId}.json`);
    await atomicWriteFile(dstThemeAbs, jsonText);

    const state = await this.readStudioState();
    const sourceMeta = this.buildMergedMeta(sourceId, state.themes[sourceId]);
    state.themes[targetId] = {
      ...JSON.parse(JSON.stringify(sourceMeta)),
      id: targetId,
      isBuiltin: false,
      updatedAt: new Date().toISOString(),
    };
    await this.writeStudioState(state);

    return {
      newId: targetId,
      list: await this.listThemes(),
    };
  }

  async resetBuiltin(id: string): Promise<ResetBuiltinResult> {
    if (!isBuiltinThemeId(id)) {
      throw new Error(`Theme "${id}" is not a built-in theme and cannot be reset.`);
    }

    await restoreBuiltinTheme(this.pluginRoot, id);

    const state = await this.readStudioState();
    state.themes[id] = getDefaultBuiltinMeta(id);
    await this.writeStudioState(state);

    await this.cleanupOrphanAssets();

    return {
      resetId: id,
      list: await this.listThemes(),
    };
  }

  async exportTheme(id: string): Promise<ExportThemeResult> {
    const theme = await this.loadThemeById(id);
    if (!theme) {
      throw new Error(`Theme "${id}" not found.`);
    }

    const state = await this.readStudioState();
    const meta = this.buildMergedMeta(id, state.themes[id]);

    const assets: Record<string, { mimeType: string; dataUri: string }> = {};
    if (theme.wallpapers) {
      for (const surface of ALL_SURFACES) {
        const src = theme.wallpapers[surface]?.src;
        if (!src) continue;
        const normSrc = assertRelativeAssetPath(src);
        const absPath = await resolveSafePath(this.pluginRoot, normSrc);
        const data = await fs.readFile(absPath);
        const mimeType = getMimeTypeForPath(absPath) ?? 'application/octet-stream';
        assets[normSrc] = {
          mimeType,
          dataUri: `data:${mimeType};base64,${data.toString('base64')}`,
        };
      }
    }

    const bundle: PortableThemeBundle = {
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      theme,
      meta,
      assets,
    };

    return { bundle };
  }

  async importTheme(
    bundle: PortableThemeBundle,
    overrideId?: string,
    overrideLabel?: string,
  ): Promise<ImportThemeResult> {
    if (!bundle || typeof bundle !== 'object' || bundle.formatVersion !== 1 || !bundle.theme) {
      throw new Error('Invalid portable theme bundle: expected formatVersion 1 with a theme object.');
    }

    const theme = cloneTheme(bundle.theme);

    if (overrideId !== undefined && overrideId.trim().length > 0) {
      theme.id = sanitizeThemeId(overrideId);
    } else {
      theme.id = sanitizeThemeId(theme.id);
    }
    if (!isValidThemeIdRaw(theme.id)) {
      throw new Error(`Invalid imported theme ID "${theme.id}".`);
    }

    if (overrideLabel !== undefined && overrideLabel.trim().length > 0) {
      theme.label = overrideLabel.trim();
    }

    if (isReservedThemeLabel(theme.label, theme.mode)) {
      throw new Error(
        `Imported theme label "${theme.label}" is reserved by Antigravity. Provide an overrideLabel.`,
      );
    }

    const existingThemes = await this.loadAllRawThemes();
    const existingIds = new Set(existingThemes.map((t) => t.id));
    if (!existingIds.has(theme.id) && existingIds.size >= MAX_THEMES_PER_PLUGIN) {
      throw new Error(
        `Maximum of ${MAX_THEMES_PER_PLUGIN} themes per plugin reached. Delete a theme before importing.`,
      );
    }

    // Validate EVERY asset in the bundle before writing anything
    const bundleAssets = bundle.assets && typeof bundle.assets === 'object' ? bundle.assets : {};
    const validatedAssets = new Map<string, { mimeType: string; data: string | Buffer; ext: string }>();

    for (const [rawKey, entry] of Object.entries(bundleAssets)) {
      const normKey = assertRelativeAssetPath(rawKey);
      // Verify key itself cannot escape pluginRoot
      await resolveSafePath(this.pluginRoot, normKey);

      if (!entry || typeof entry.dataUri !== 'string') {
        throw new Error(`Invalid bundle asset "${rawKey}": missing dataUri.`);
      }

      const { mimeType: parsedMime, buffer } = parseDataUri(entry.dataUri);
      const mimeType = (entry.mimeType || parsedMime).toLowerCase();
      const keyExt = path.posix.extname(normKey).toLowerCase();

      if (mimeType === 'image/svg+xml' || keyExt === '.svg') {
        const svgText = buffer.toString('utf8');
        const svgCheck = validateSvgContent(svgText);
        if (!svgCheck.valid) {
          throw new Error(`Imported SVG "${rawKey}" rejected: ${svgCheck.errors.join('; ')}`);
        }
        if (utf8ByteLength(svgText) > MAX_SVG_BYTES) {
          throw new Error(`Imported SVG "${rawKey}" exceeds ${MAX_SVG_BYTES} bytes limit.`);
        }
        validatedAssets.set(normKey, { mimeType: 'image/svg+xml', data: svgText, ext: '.svg' });
      } else {
        const rasterExt = RASTER_MIME_TO_EXT[mimeType];
        if (!rasterExt) {
          throw new Error(`Unsupported MIME type "${mimeType}" for imported asset "${rawKey}".`);
        }
        const rasterCheck = validateRasterBytes(buffer.byteLength, mimeType);
        if (!rasterCheck.valid) {
          throw new Error(`Imported raster "${rawKey}" rejected: ${rasterCheck.errors.join('; ')}`);
        }
        if (buffer.byteLength > MAX_RASTER_BYTES) {
          throw new Error(`Imported raster "${rawKey}" exceeds ${MAX_RASTER_BYTES} bytes limit.`);
        }
        validatedAssets.set(normKey, { mimeType, data: buffer, ext: rasterExt });
      }
    }

    // Map referenced surface assets to safe custom filenames so built-ins & other themes are never clobbered
    const pendingWrites: Array<{ absPath: string; data: string | Buffer }> = [];
    if (theme.wallpapers) {
      for (const surface of ALL_SURFACES) {
        const wp = theme.wallpapers[surface];
        if (!wp?.src) continue;
        const normSrc = assertRelativeAssetPath(wp.src);
        await resolveSafePath(this.pluginRoot, normSrc);

        const asset = validatedAssets.get(normSrc);
        if (asset) {
          const dstRel = `assets/custom-${theme.id}-${surface}${asset.ext}`;
          const dstAbs = await resolveSafePath(this.pluginRoot, dstRel);
          pendingWrites.push({ absPath: dstAbs, data: asset.data });
          theme.wallpapers[surface] = { ...wp, src: dstRel };
        } else {
          // If the asset wasn't embedded in the bundle, only allow existing built-in assets
          const basename = path.posix.basename(normSrc);
          if (!BUILTIN_ASSETS.has(basename)) {
            throw new Error(
              `Imported theme references "${normSrc}" for surface "${surface}", but it is missing from bundle.assets.`,
            );
          }
          theme.wallpapers[surface] = { ...wp, src: normSrc };
        }
      }
    }

    const validation = validateThemeConfig(theme);
    if (!validation.valid) {
      throw new Error(`Imported theme validation failed: ${validation.errors.join('; ')}`);
    }

    const jsonText = JSON.stringify(theme, null, 2) + '\n';
    if (utf8ByteLength(jsonText) > MAX_THEME_JSON_BYTES) {
      throw new Error(`Imported theme JSON exceeds ${MAX_THEME_JSON_BYTES} bytes limit.`);
    }

    const dstThemeAbs = await resolveSafePath(this.pluginRoot, `themes/${theme.id}.json`);

    // Commit writes
    for (const write of pendingWrites) {
      await atomicWriteFile(write.absPath, write.data);
    }
    await atomicWriteFile(dstThemeAbs, jsonText);

    const state = await this.readStudioState();
    const importedMeta = bundle.meta
      ? {
          ...JSON.parse(JSON.stringify(bundle.meta)),
          id: theme.id,
          isBuiltin: isBuiltinThemeId(theme.id),
          updatedAt: new Date().toISOString(),
        }
      : this.buildMergedMeta(theme.id);
    state.themes[theme.id] = importedMeta;
    await this.writeStudioState(state);

    await this.cleanupOrphanAssets();

    return {
      importedId: theme.id,
      list: await this.listThemes(),
    };
  }
}
