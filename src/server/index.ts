import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  APP_MIME_TYPE,
  APP_RESOURCE_URI,
  MAX_APP_HTML_BYTES,
  PLUGIN_DISPLAY_NAME,
  PLUGIN_NAME,
} from '../shared/constants.js';
import type {
  PortableThemeBundle,
  SaveThemeInput,
  StudioListResponse,
} from '../shared/types.js';
import { utf8ByteLength } from '../shared/validators.js';
import { ThemeStudioStorage } from './storage.js';

export interface ThemeStudioServerOptions {
  pluginRoot: string;
  dataDir: string;
  appHtmlPath?: string;
}

export interface ThemeStudioServerHandle {
  server: McpServer;
  storage: ThemeStudioStorage;
  close: () => Promise<void>;
}

const MAX_TRAJECTORY_PAYLOAD_BYTES = 768 * 1024; // Leave ample headroom under Antigravity's 1 MiB CallToolResult cap

const themeModeSchema = z.enum(['dark', 'light']);
const surfaceKeySchema = z.enum(['home', 'chat', 'chatColumn']);
const renderingSchema = z.enum(['auto', 'pixelated']);
const effectIdSchema = z.enum([
  'none',
  'fireflies',
  'summer-breeze',
  'snowfall',
  'starlight',
  'sakura',
]);
const effectIntensitySchema = z.enum(['low', 'medium', 'high']);
const effectSpeedSchema = z.enum(['slow', 'normal', 'fast']);

const effectConfigSchema = z.object({
  id: effectIdSchema,
  intensity: effectIntensitySchema,
  speed: effectSpeedSchema,
  accentColor: z.string().optional(),
});

const surfaceFilterSchema = z.object({
  brightness: z.number(),
  contrast: z.number(),
  saturation: z.number(),
});

const studioSurfaceMetaSchema = z.object({
  effect: effectConfigSchema,
  filters: surfaceFilterSchema,
  hasCustomImage: z.boolean().optional(),
  mimeType: z.string().optional(),
  byteSize: z.number().optional(),
});

const studioThemeMetaSchema = z.object({
  id: z.string(),
  isBuiltin: z.boolean().optional(),
  updatedAt: z.string(),
  surfaces: z
    .object({
      home: studioSurfaceMetaSchema.optional(),
      chat: studioSurfaceMetaSchema.optional(),
      chatColumn: studioSurfaceMetaSchema.optional(),
    })
    .default({}),
});

const themeSeedsSchema = z.object({
  background: z.string(),
  foreground: z.string(),
  primary: z.string(),
  primaryForeground: z.string().optional(),
  codeForeground: z.string().optional(),
  sidebar: z.string().optional(),
  card: z.string().optional(),
  homeGlow: z.string().optional(),
  border: z.string().optional(),
  cardBorder: z.string().optional(),
  link: z.string().optional(),
  success: z.string().optional(),
  warning: z.string().optional(),
  error: z.string().optional(),
  sidebarStrong: z.string().optional(),
  cardStrong: z.string().optional(),
  borderStrong: z.string().optional(),
  cardBorderStrong: z.string().optional(),
});

const themeSyntaxSchema = z
  .object({
    comment: z.string().optional(),
    punctuation: z.string().optional(),
    property: z.string().optional(),
    deleted: z.string().optional(),
    inserted: z.string().optional(),
    tag: z.string().optional(),
    constant: z.string().optional(),
    number: z.string().optional(),
    string: z.string().optional(),
    attrName: z.string().optional(),
    builtin: z.string().optional(),
    operator: z.string().optional(),
    variable: z.string().optional(),
    attrValue: z.string().optional(),
    keyword: z.string().optional(),
    function: z.string().optional(),
    className: z.string().optional(),
    regex: z.string().optional(),
  })
  .optional();

const wallpaperSurfaceSchema = z.object({
  src: z.string(),
  rendering: renderingSchema.optional(),
  opacity: z.number().optional(),
});

const themeWallpapersSchema = z
  .object({
    home: wallpaperSurfaceSchema.optional(),
    chat: wallpaperSurfaceSchema.optional(),
    chatColumn: wallpaperSurfaceSchema.optional(),
  })
  .optional();

const themeConfigSchema = z.object({
  id: z.string(),
  label: z.string(),
  mode: themeModeSchema,
  seeds: themeSeedsSchema,
  syntax: themeSyntaxSchema,
  wallpapers: themeWallpapersSchema,
});

const surfaceSavePayloadSchema = z.object({
  surface: surfaceKeySchema,
  action: z.enum(['keep', 'remove', 'raster', 'hybrid-svg', 'overlay-svg']),
  dataUri: z.string().optional(),
  mimeType: z.enum(['image/webp', 'image/png', 'image/jpeg', 'image/svg+xml']).optional(),
  opacity: z.number().optional(),
  rendering: renderingSchema.optional(),
  effect: effectConfigSchema.optional(),
  filters: surfaceFilterSchema.optional(),
});

const portableThemeBundleSchema = z.object({
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  theme: themeConfigSchema,
  meta: studioThemeMetaSchema.optional(),
  assets: z
    .record(
      z.string(),
      z.object({
        mimeType: z.string(),
        dataUri: z.string(),
      }),
    )
    .default({}),
});

export function parseCliArgs(argv: string[]): { pluginRoot: string; dataDir: string } {
  let pluginRootArg: string | undefined;
  let dataDirArg: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--plugin-root=')) {
      pluginRootArg = arg.slice('--plugin-root='.length);
    } else if (arg === '--plugin-root' && argv[i + 1]) {
      pluginRootArg = argv[++i];
    } else if (arg.startsWith('--data-dir=')) {
      dataDirArg = arg.slice('--data-dir='.length);
    } else if (arg.startsWith('--data_dir=')) {
      dataDirArg = arg.slice('--data_dir='.length);
    } else if ((arg === '--data-dir' || arg === '--data_dir') && argv[i + 1]) {
      dataDirArg = argv[++i];
    }
  }

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const fallbackPluginRoot = (() => {
    // When running from source (src/server/index.ts), prefer <repo>/plugin if present
    const repoPlugin = path.resolve(currentDir, '..', '..', 'plugin');
    if (fsSync.existsSync(path.join(repoPlugin, 'themes')) || fsSync.existsSync(path.join(repoPlugin, 'builtins'))) {
      return repoPlugin;
    }
    // When running from bundled plugin/dist/server.mjs, parent dir is pluginRoot
    return path.resolve(currentDir, '..');
  })();

  const pluginRoot = path.resolve(
    pluginRootArg || process.env.PLUGIN_ROOT || fallbackPluginRoot,
  );
  const dataDir = path.resolve(
    dataDirArg || process.env.PLUGIN_DATA || path.join(pluginRoot, '.studio-data'),
  );

  return { pluginRoot, dataDir };
}

async function loadAppHtml(pluginRoot: string, explicitPath?: string): Promise<string> {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const envOverride = process.env.THEME_STUDIO_APP_HTML;
  const candidates = [
    explicitPath,
    envOverride,
    path.join(pluginRoot, 'dist', 'app.html'),
    path.join(currentDir, 'app.html'),
  ].filter((p): p is string => Boolean(p && p.trim().length > 0));

  for (const candidate of candidates) {
    try {
      const html = await fs.readFile(candidate, 'utf8');
      if (html.trim().length === 0) {
        throw new Error(`UI HTML file at ${candidate} is empty.`);
      }
      const bytes = utf8ByteLength(html);
      if (bytes > MAX_APP_HTML_BYTES) {
        throw new Error(
          `UI HTML file at ${candidate} (${bytes} bytes) exceeds 10 MiB limit.`,
        );
      }
      return html;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        continue;
      }
      throw err;
    }
  }

  throw new Error(
    `Theme Studio UI HTML not found. Searched: ${candidates.join(', ')}. Run "pnpm run build" or set THEME_STUDIO_APP_HTML.`,
  );
}

function asToolError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: message }],
  };
}

function asStructuredResult<T extends object>(summary: string, data: T) {
  return {
    content: [{ type: 'text' as const, text: summary }],
    structuredContent: data as unknown as Record<string, unknown>,
  };
}

export function createThemeStudioServer(
  options: ThemeStudioServerOptions,
): ThemeStudioServerHandle {
  const storage = new ThemeStudioStorage({
    pluginRoot: options.pluginRoot,
    dataDir: options.dataDir,
  });

  const server = new McpServer({
    name: PLUGIN_NAME,
    version: '1.0.0',
  });

  // 1. Register MCP App UI HTML resource
  server.registerResource(
    'theme-studio-app',
    APP_RESOURCE_URI,
    {
      title: PLUGIN_DISPLAY_NAME,
      description:
        'Interactive Theme & Wallpaper Studio for Antigravity with WCAG AA contrast audit and pure SVG/CSS animations.',
      mimeType: APP_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async (uri) => {
      const html = await loadAppHtml(storage.pluginRoot, options.appHtmlPath);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: APP_MIME_TYPE,
            text: html,
            _meta: {
              ui: {
                prefersBorder: false,
              },
            },
          },
        ],
      };
    },
  );

  // 2. Primary Entrypoint Tool: open_theme_studio
  server.registerTool(
    'open_theme_studio',
    {
      title: PLUGIN_DISPLAY_NAME,
      description:
        'Open the Antigravity Theme & Wallpaper Studio UI to customize color palettes, wallpapers, and pure SVG/CSS effects.',
      inputSchema: {
        themeId: z
          .string()
          .optional()
          .describe('Optional initial theme ID to highlight in the Studio UI.'),
      },
      _meta: {
        ui: { resourceUri: APP_RESOURCE_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: PLUGIN_DISPLAY_NAME, hideFloatingComposer: true },
            { type: 'global', title: PLUGIN_DISPLAY_NAME },
          ],
        },
      },
    },
    async (args) => {
      try {
        let list: StudioListResponse = await storage.listThemes();
        // Keep initial trajectory result safely below the 1 MiB host cap; app can re-fetch full data URIs via studio_list_themes.
        if (utf8ByteLength(JSON.stringify(list)) > MAX_TRAJECTORY_PAYLOAD_BYTES) {
          list = await storage.listThemes({ includeDataUris: false });
        }
        const selectedHint = args?.themeId ? ` (initial theme: ${args.themeId})` : '';
        return asStructuredResult(
          `Theme Studio opened with ${list.themes.length} theme(s)${selectedHint}.`,
          list,
        );
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  // 3. App-only tools (invisible to model, callable directly by the MCP App UI)
  const appOnlyMeta = { ui: { visibility: ['app'] } };

  server.registerTool(
    'studio_list_themes',
    {
      title: 'List Themes',
      description: 'List all themes in the plugin with WCAG contrast audits, metadata, and wallpaper previews.',
      inputSchema: {},
      _meta: appOnlyMeta,
    },
    async () => {
      try {
        const list = await storage.listThemes();
        return asStructuredResult(`Loaded ${list.themes.length} theme(s).`, list);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_save_theme',
    {
      title: 'Save Theme',
      description: 'Validate and save a theme JSON, its surface wallpaper assets, and Studio metadata.',
      inputSchema: {
        theme: themeConfigSchema,
        meta: studioThemeMetaSchema.partial().optional(),
        surfaces: z.array(surfaceSavePayloadSchema).optional(),
        previousId: z.string().optional(),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.saveTheme(args as SaveThemeInput);
        return asStructuredResult(`Saved theme "${result.savedId}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_delete_theme',
    {
      title: 'Delete Theme',
      description: 'Delete a theme and garbage-collect any orphaned custom assets.',
      inputSchema: {
        id: z.string().min(1),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.deleteTheme(args.id);
        return asStructuredResult(`Deleted theme "${result.deletedId}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_duplicate_theme',
    {
      title: 'Duplicate Theme',
      description: 'Duplicate an existing theme along with its custom wallpaper assets.',
      inputSchema: {
        sourceId: z.string().min(1),
        newId: z.string().optional(),
        newLabel: z.string().optional(),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.duplicateTheme(args.sourceId, args.newId, args.newLabel);
        return asStructuredResult(`Duplicated "${args.sourceId}" to "${result.newId}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_reset_builtin',
    {
      title: 'Reset Built-in Theme',
      description: 'Restore a built-in theme (firefly-night or clear-stream) and its SVG assets to factory defaults.',
      inputSchema: {
        id: z.enum(['firefly-night', 'clear-stream']),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.resetBuiltin(args.id);
        return asStructuredResult(`Restored built-in theme "${result.resetId}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_export_theme',
    {
      title: 'Export Theme',
      description: 'Export a theme and its referenced wallpaper assets into a portable JSON bundle.',
      inputSchema: {
        id: z.string().min(1),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.exportTheme(args.id);
        return asStructuredResult(`Exported theme "${args.id}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  server.registerTool(
    'studio_import_theme',
    {
      title: 'Import Theme',
      description: 'Validate and import a portable theme JSON bundle with embedded assets.',
      inputSchema: {
        bundle: portableThemeBundleSchema,
        overrideId: z.string().optional(),
        overrideLabel: z.string().optional(),
      },
      _meta: appOnlyMeta,
    },
    async (args) => {
      try {
        const result = await storage.importTheme(
          args.bundle as PortableThemeBundle,
          args.overrideId,
          args.overrideLabel,
        );
        return asStructuredResult(`Imported theme "${result.importedId}".`, result);
      } catch (err) {
        return asToolError(err);
      }
    },
  );

  return {
    server,
    storage,
    close: async () => {
      await server.close();
    },
  };
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    const argvPath = fsSync.realpathSync(path.resolve(process.argv[1]));
    const modulePath = fsSync.realpathSync(fileURLToPath(import.meta.url));
    return argvPath.toLowerCase() === modulePath.toLowerCase();
  } catch {
    try {
      const argvPath = path.resolve(process.argv[1]);
      const modulePath = path.resolve(fileURLToPath(import.meta.url));
      return argvPath.toLowerCase() === modulePath.toLowerCase();
    } catch {
      return false;
    }
  }
}

async function main(): Promise<void> {
  const { pluginRoot, dataDir } = parseCliArgs(process.argv.slice(2));
  const { server } = createThemeStudioServer({ pluginRoot, dataDir });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (isMainModule()) {
  main().catch((err) => {
    console.error('[theme-studio] Fatal server error:', err);
    process.exit(1);
  });
}
