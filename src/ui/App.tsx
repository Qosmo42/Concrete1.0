import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import {
  auditThemeContrast,
  autoFixThemeContrast,
  generatePaletteFromColors,
  getDefaultThemeSeeds,
  getDefaultThemeSyntax,
} from '../shared/color.js';
import {
  isReservedThemeLabel,
  MAX_RASTER_BYTES,
  MAX_SVG_BYTES,
  MAX_THEMES_PER_PLUGIN,
} from '../shared/constants.js';
import { composeEffectPreviewSvg, composeWallpaperSvg } from '../shared/effects.js';
import type {
  EffectConfig,
  PortableThemeBundle,
  SaveThemeInput,
  StudioListResponse,
  StudioThemeRecord,
  SurfaceFilterConfig,
  SurfaceKey,
  SurfaceSavePayload,
  ThemeConfig,
  ThemeMode,
  ThemeSeeds,
  ThemeSyntax,
} from '../shared/types.js';
import {
  sanitizeThemeId,
  utf8ByteLength,
  validateThemeConfig,
} from '../shared/validators.js';
import { EffectTab } from './components/EffectTab.js';
import { LivePreview } from './components/LivePreview.js';
import { PaletteTab } from './components/PaletteTab.js';
import { PresetBar } from './components/PresetBar.js';
import { SyntaxTab } from './components/SyntaxTab.js';
import {
  type SurfaceBudgetEstimate,
  type SurfaceDraft,
  WallpaperTab,
} from './components/WallpaperTab.js';
import { detectDefaultLocale, type Locale, STRINGS } from './i18n.js';
import {
  extractDominantColorsFromImage,
  formatByteSize,
  loadImageFile,
  loadImageFromDataUri,
  processWallpaperImage,
} from './lib/imageProcessor.js';

type InspectorTab = 'wallpaper' | 'effects' | 'palette' | 'syntax';

interface ToastState {
  kind: 'success' | 'error' | 'info';
  message: string;
}

const DEFAULT_FILTERS: SurfaceFilterConfig = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
};

const DEFAULT_OPACITY: Record<SurfaceKey, number> = {
  home: 0.72,
  chat: 0.28,
  chatColumn: 0.9,
};

function defaultEffect(): EffectConfig {
  return { id: 'none', intensity: 'medium', speed: 'normal' };
}

function createEmptySurfaces(): Record<SurfaceKey, SurfaceDraft> {
  return {
    home: {
      opacity: DEFAULT_OPACITY.home,
      rendering: 'auto',
      filters: { ...DEFAULT_FILTERS },
      effect: defaultEffect(),
      imageSource: { kind: 'none' },
      assetDirty: false,
      effectDirty: false,
    },
    chat: {
      opacity: DEFAULT_OPACITY.chat,
      rendering: 'auto',
      filters: { ...DEFAULT_FILTERS },
      effect: defaultEffect(),
      imageSource: { kind: 'none' },
      assetDirty: false,
      effectDirty: false,
    },
    chatColumn: {
      opacity: DEFAULT_OPACITY.chatColumn,
      rendering: 'auto',
      filters: { ...DEFAULT_FILTERS },
      effect: defaultEffect(),
      imageSource: { kind: 'none' },
      assetDirty: false,
      effectDirty: false,
    },
  };
}

function recordToSurfaceDrafts(record: StudioThemeRecord): Record<SurfaceKey, SurfaceDraft> {
  const keys: SurfaceKey[] = ['home', 'chat', 'chatColumn'];
  const result = createEmptySurfaces();

  for (const key of keys) {
    const wp = record.theme.wallpapers?.[key];
    const metaSurf = record.meta.surfaces?.[key];
    const asset = record.assetInfo?.[key];

    const effect: EffectConfig = metaSurf?.effect
      ? { ...metaSurf.effect }
      : defaultEffect();
    const filters: SurfaceFilterConfig = metaSurf?.filters
      ? { ...metaSurf.filters }
      : { ...DEFAULT_FILTERS };

    result[key] = {
      opacity: wp?.opacity ?? DEFAULT_OPACITY[key],
      rendering: wp?.rendering ?? 'auto',
      filters,
      effect,
      imageSource: asset
        ? {
            kind: 'existing',
            src: asset.src,
            dataUri: asset.dataUri,
            mimeType: asset.mimeType,
            bytes: asset.bytes,
          }
        : wp?.src
          ? {
              kind: 'existing',
              src: wp.src,
              mimeType: wp.src.endsWith('.svg') ? 'image/svg+xml' : 'image/webp',
              bytes: metaSurf?.byteSize ?? 0,
            }
          : { kind: 'none' },
      assetDirty: false,
      effectDirty: false,
    };
  }

  return result;
}

function buildDemoThemes(): StudioThemeRecord[] {
  const now = new Date().toISOString();

  const fireflyTheme: ThemeConfig = {
    id: 'firefly-night',
    label: 'Firefly Night',
    mode: 'dark',
    seeds: getDefaultThemeSeeds('dark'),
    syntax: getDefaultThemeSyntax('dark'),
    wallpapers: {
      home: { src: 'assets/home-firefly-night.svg', opacity: 0.85, rendering: 'auto' },
      chat: { src: 'assets/chat-bg.svg', opacity: 0.3, rendering: 'auto' },
      chatColumn: {
        src: 'assets/chat-column-fireflies.svg',
        opacity: 0.92,
        rendering: 'auto',
      },
    },
  };

  const fireflyHomeSvg = composeWallpaperSvg({
    surface: 'home',
    mode: 'dark',
    effect: { id: 'fireflies', intensity: 'medium', speed: 'normal' },
  });
  const fireflyColSvg = composeWallpaperSvg({
    surface: 'chatColumn',
    mode: 'dark',
    effect: { id: 'fireflies', intensity: 'low', speed: 'slow' },
  });

  const clearStreamTheme: ThemeConfig = {
    id: 'clear-stream',
    label: 'Clear Stream',
    mode: 'light',
    seeds: getDefaultThemeSeeds('light'),
    syntax: getDefaultThemeSyntax('light'),
    wallpapers: {
      home: { src: 'assets/home-clear-stream.svg', opacity: 0.8, rendering: 'auto' },
      chat: { src: 'assets/chat-clear-stream-bg.svg', opacity: 0.24, rendering: 'auto' },
      chatColumn: {
        src: 'assets/chat-clear-stream-column.svg',
        opacity: 0.85,
        rendering: 'auto',
      },
    },
  };

  const clearHomeSvg = composeWallpaperSvg({
    surface: 'home',
    mode: 'light',
    effect: { id: 'summer-breeze', intensity: 'medium', speed: 'normal' },
  });
  const clearColSvg = composeWallpaperSvg({
    surface: 'chatColumn',
    mode: 'light',
    effect: { id: 'summer-breeze', intensity: 'low', speed: 'slow' },
  });

  return [
    {
      theme: fireflyTheme,
      isBuiltin: true,
      meta: {
        id: 'firefly-night',
        isBuiltin: true,
        updatedAt: now,
        surfaces: {
          home: {
            effect: { id: 'fireflies', intensity: 'medium', speed: 'normal' },
            filters: { ...DEFAULT_FILTERS },
          },
          chat: {
            effect: { id: 'starlight', intensity: 'low', speed: 'slow' },
            filters: { ...DEFAULT_FILTERS },
          },
          chatColumn: {
            effect: { id: 'fireflies', intensity: 'low', speed: 'slow' },
            filters: { ...DEFAULT_FILTERS },
          },
        },
      },
      audit: auditThemeContrast(fireflyTheme),
      assetInfo: {
        home: {
          src: 'assets/home-firefly-night.svg',
          bytes: utf8ByteLength(fireflyHomeSvg),
          mimeType: 'image/svg+xml',
          dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fireflyHomeSvg)}`,
        },
        chatColumn: {
          src: 'assets/chat-column-fireflies.svg',
          bytes: utf8ByteLength(fireflyColSvg),
          mimeType: 'image/svg+xml',
          dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fireflyColSvg)}`,
        },
      },
    },
    {
      theme: clearStreamTheme,
      isBuiltin: true,
      meta: {
        id: 'clear-stream',
        isBuiltin: true,
        updatedAt: now,
        surfaces: {
          home: {
            effect: { id: 'summer-breeze', intensity: 'medium', speed: 'normal' },
            filters: { ...DEFAULT_FILTERS },
          },
          chat: {
            effect: { id: 'none', intensity: 'low', speed: 'normal' },
            filters: { ...DEFAULT_FILTERS },
          },
          chatColumn: {
            effect: { id: 'summer-breeze', intensity: 'low', speed: 'slow' },
            filters: { ...DEFAULT_FILTERS },
          },
        },
      },
      audit: auditThemeContrast(clearStreamTheme),
      assetInfo: {
        home: {
          src: 'assets/home-clear-stream.svg',
          bytes: utf8ByteLength(clearHomeSvg),
          mimeType: 'image/svg+xml',
          dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clearHomeSvg)}`,
        },
        chatColumn: {
          src: 'assets/chat-clear-stream-column.svg',
          bytes: utf8ByteLength(clearColSvg),
          mimeType: 'image/svg+xml',
          dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clearColSvg)}`,
        },
      },
    },
  ];
}

function extractStructuredContent<T>(result: {
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type: string; text?: string }>;
  isError?: boolean;
}): { data?: T; errorText?: string } {
  if (result.isError) {
    const errMsg =
      result.content
        ?.map((c) => (c.type === 'text' && c.text ? c.text : ''))
        .filter(Boolean)
        .join(' ') || 'Server returned an error.';
    return { errorText: errMsg };
  }
  if (result.structuredContent) {
    return { data: result.structuredContent as unknown as T };
  }
  const textBlock = result.content?.find((c) => c.type === 'text' && c.text);
  if (textBlock?.text) {
    try {
      return { data: JSON.parse(textBlock.text) as T };
    } catch {
      return {};
    }
  }
  return {};
}

function makeUniqueLabel(base: string, existing: StudioThemeRecord[]): string {
  const used = new Set(existing.map((r) => r.theme.label.toLowerCase()));
  if (!used.has(base.toLowerCase()) && !isReservedThemeLabel(base)) {
    return base;
  }
  for (let i = 2; i < 99; i++) {
    const candidate = `${base} ${i}`;
    if (!used.has(candidate.toLowerCase()) && !isReservedThemeLabel(candidate)) {
      return candidate;
    }
  }
  return `${base} ${Date.now() % 1000}`;
}

function makeUniqueId(label: string, existing: StudioThemeRecord[]): string {
  const base = sanitizeThemeId(label) || 'studio-theme';
  const used = new Set(existing.map((r) => r.theme.id));
  if (!used.has(base)) return base;
  for (let i = 2; i < 99; i++) {
    const candidate = `${base}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now() % 10000}`;
}

export function App() {
  const initialDemo = useMemo(() => buildDemoThemes(), []);

  const [locale, setLocale] = useState<Locale>(() => detectDefaultLocale());
  const manualLocaleRef = useRef(false);

  const [themes, setThemes] = useState<StudioThemeRecord[]>(initialDemo);
  const [maxThemes, setMaxThemes] = useState<number>(MAX_THEMES_PER_PLUGIN);
  const [selectedId, setSelectedId] = useState<string>(initialDemo[0].theme.id);
  const [isNewDraft, setIsNewDraft] = useState<boolean>(false);

  const [draftTheme, setDraftTheme] = useState<ThemeConfig>(
    () => structuredClone(initialDemo[0].theme),
  );
  const [surfaces, setSurfaces] = useState<Record<SurfaceKey, SurfaceDraft>>(() =>
    recordToSurfaceDrafts(initialDemo[0]),
  );
  const [dominantColors, setDominantColors] = useState<string[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<InspectorTab>('wallpaper');
  const [activeSurface, setActiveSurface] = useState<SurfaceKey>('home');
  const [reducedMotionPreview, setReducedMotionPreview] = useState<boolean>(false);

  const [budget, setBudget] = useState<SurfaceBudgetEstimate>({
    mode: 'empty',
    bytes: 0,
    maxBytes: MAX_SVG_BYTES,
    calculating: false,
  });

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const receivedHostListRef = useRef<boolean>(false);
  const needsFullAssetRefreshRef = useRef<boolean>(false);
  const requestedThemeIdRef = useRef<string | undefined>(undefined);
  const selectedIdRef = useRef<string>(selectedId);
  selectedIdRef.current = selectedId;

  const t = STRINGS[locale];

  const showToast = useCallback((kind: ToastState['kind'], message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5200);
  }, []);

  const loadRecordIntoEditor = useCallback((record: StudioThemeRecord) => {
    setSelectedId(record.theme.id);
    setIsNewDraft(false);
    setDraftTheme(structuredClone(record.theme));
    setSurfaces(recordToSurfaceDrafts(record));
    setDominantColors([]);
    setIsDirty(false);
  }, []);

  const applyHostList = useCallback(
    (list: StudioListResponse, preferredId?: string) => {
      if (!list || !Array.isArray(list.themes)) return;
      receivedHostListRef.current = true;
      setThemes(list.themes);
      if (typeof list.maxThemes === 'number' && list.maxThemes > 0) {
        setMaxThemes(list.maxThemes);
      }
      if (list.themes.length === 0) return;

      const targetId = preferredId || requestedThemeIdRef.current;
      const found =
        (targetId && list.themes.find((r) => r.theme.id === targetId)) ||
        list.themes[0];
      requestedThemeIdRef.current = undefined;
      loadRecordIntoEditor(found);
    },
    [loadRecordIntoEditor],
  );

  const { app, isConnected } = useApp({
    appInfo: { name: 'antigravity-theme-studio', version: '1.0.0' },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolinput = (params) => {
        const args = params.arguments as { themeId?: string } | undefined;
        if (args?.themeId) {
          requestedThemeIdRef.current = args.themeId;
        }
      };

      createdApp.ontoolresult = (result) => {
        const { data } = extractStructuredContent<StudioListResponse>(
          result as unknown as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
            isError?: boolean;
          },
        );
        if (data && Array.isArray(data.themes)) {
          const hasMissingDataUri = data.themes.some((rec) =>
            Object.values(rec.assetInfo || {}).some(
              (info) => info && info.bytes > 0 && !info.dataUri,
            ),
          );
          needsFullAssetRefreshRef.current = hasMissingDataUri;
          applyHostList(data, requestedThemeIdRef.current);
        }
      };

      createdApp.onhostcontextchanged = (ctx) => {
        if (!manualLocaleRef.current && ctx.locale) {
          setLocale(detectDefaultLocale(ctx.locale));
        }
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  // Fallback: fetch theme list once connected if ontoolresult did not deliver it
  useEffect(() => {
    if (!isConnected || !app) return;

    const hostCtx = app.getHostContext();
    if (!manualLocaleRef.current && hostCtx?.locale) {
      setLocale(detectDefaultLocale(hostCtx.locale));
    }

    const timer = window.setTimeout(async () => {
      if (receivedHostListRef.current && !needsFullAssetRefreshRef.current) return;
      try {
        const res = await app.callServerTool({
          name: 'studio_list_themes',
          arguments: {},
        });
        const { data } = extractStructuredContent<StudioListResponse>(
          res as unknown as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
            isError?: boolean;
          },
        );
        if (data && Array.isArray(data.themes)) {
          const keepId = requestedThemeIdRef.current || (needsFullAssetRefreshRef.current ? selectedIdRef.current : undefined);
          needsFullAssetRefreshRef.current = false;
          applyHostList(data, keepId);
        }
      } catch {
        // Keep current fallback demo list if server call fails
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [isConnected, app, applyHostList]);

  // Live WCAG Contrast Audit
  const audit = useMemo(() => auditThemeContrast(draftTheme), [draftTheme]);

  const currentRecord = useMemo(
    () => themes.find((r) => r.theme.id === selectedId) ?? null,
    [themes, selectedId],
  );
  const isBuiltin = !isNewDraft && Boolean(currentRecord?.isBuiltin);

  // Live Size Budget Estimation for activeSurface
  const activeDraft = surfaces[activeSurface];
  useEffect(() => {
    let cancelled = false;

    const estimate = async () => {
      const s = activeDraft;
      const hasEffect = s.effect.id !== 'none';

      if (s.imageSource.kind === 'uploaded') {
        setBudget((prev) => ({ ...prev, calculating: true }));
        try {
          if (hasEffect) {
            const previewSvg = composeEffectPreviewSvg({
              surface: activeSurface,
              mode: draftTheme.mode,
              effect: s.effect,
            });
            const overhead = utf8ByteLength(previewSvg) + 2048;
            const processed = await processWallpaperImage(
              s.imageSource.img,
              s.filters,
              'hybrid-svg',
              overhead,
            );
            if (!cancelled) {
              setBudget({
                mode: 'hybrid-svg',
                bytes: processed.bytes + overhead,
                maxBytes: MAX_SVG_BYTES,
                calculating: false,
              });
            }
          } else {
            const processed = await processWallpaperImage(
              s.imageSource.img,
              s.filters,
              'raster',
            );
            if (!cancelled) {
              setBudget({
                mode: 'raster',
                bytes: processed.bytes,
                maxBytes: MAX_RASTER_BYTES,
                calculating: false,
              });
            }
          }
        } catch {
          if (!cancelled) {
            setBudget({
              mode: hasEffect ? 'hybrid-svg' : 'raster',
              bytes: s.imageSource.file.size,
              maxBytes: hasEffect ? MAX_SVG_BYTES : MAX_RASTER_BYTES,
              calculating: false,
            });
          }
        }
        return;
      }

      if (s.imageSource.kind === 'existing') {
        const isSvg = s.imageSource.mimeType === 'image/svg+xml';
        if (isSvg) {
          if (!s.effectDirty) {
            setBudget({
              mode: 'overlay-svg',
              bytes: s.imageSource.bytes,
              maxBytes: MAX_SVG_BYTES,
              calculating: false,
            });
          } else if (hasEffect) {
            const svg = composeWallpaperSvg({
              surface: activeSurface,
              mode: draftTheme.mode,
              effect: s.effect,
            });
            setBudget({
              mode: 'overlay-svg',
              bytes: utf8ByteLength(svg),
              maxBytes: MAX_SVG_BYTES,
              calculating: false,
            });
          } else {
            setBudget({
              mode: 'empty',
              bytes: 0,
              maxBytes: MAX_SVG_BYTES,
              calculating: false,
            });
          }
          return;
        }

        // Existing raster asset
        if (!s.assetDirty) {
          setBudget({
            mode: 'raster',
            bytes: s.imageSource.bytes,
            maxBytes: MAX_RASTER_BYTES,
            calculating: false,
          });
          return;
        }

        if (s.imageSource.dataUri) {
          setBudget((prev) => ({ ...prev, calculating: true }));
          try {
            const img = await loadImageFromDataUri(s.imageSource.dataUri);
            const overhead = hasEffect
              ? utf8ByteLength(
                  composeEffectPreviewSvg({
                    surface: activeSurface,
                    mode: draftTheme.mode,
                    effect: s.effect,
                  }),
                ) + 2048
              : 0;
            const processed = await processWallpaperImage(
              img,
              s.filters,
              hasEffect ? 'hybrid-svg' : 'raster',
              overhead,
            );
            if (!cancelled) {
              setBudget({
                mode: hasEffect ? 'hybrid-svg' : 'raster',
                bytes: processed.bytes + overhead,
                maxBytes: hasEffect ? MAX_SVG_BYTES : MAX_RASTER_BYTES,
                calculating: false,
              });
            }
          } catch {
            if (!cancelled) {
              setBudget({
                mode: hasEffect ? 'hybrid-svg' : 'raster',
                bytes: s.imageSource.bytes,
                maxBytes: hasEffect ? MAX_SVG_BYTES : MAX_RASTER_BYTES,
                calculating: false,
              });
            }
          }
        }
        return;
      }

      // No image source
      if (hasEffect) {
        const svg = composeWallpaperSvg({
          surface: activeSurface,
          mode: draftTheme.mode,
          effect: s.effect,
        });
        setBudget({
          mode: 'overlay-svg',
          bytes: utf8ByteLength(svg),
          maxBytes: MAX_SVG_BYTES,
          calculating: false,
        });
      } else {
        setBudget({
          mode: 'empty',
          bytes: 0,
          maxBytes: MAX_SVG_BYTES,
          calculating: false,
        });
      }
    };

    const timer = window.setTimeout(estimate, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeSurface, activeDraft, draftTheme.mode]);

  // Handlers
  const handleSelectTheme = (id: string) => {
    const rec = themes.find((r) => r.theme.id === id);
    if (rec) {
      loadRecordIntoEditor(rec);
    }
  };

  const handleLabelChange = (nextLabel: string) => {
    setDraftTheme((prev) => ({
      ...prev,
      label: nextLabel,
      id: isNewDraft ? makeUniqueId(nextLabel || 'studio-theme', themes) : prev.id,
    }));
    setIsDirty(true);
  };

  const handleModeChange = (nextMode: ThemeMode) => {
    if (nextMode === draftTheme.mode) return;
    setDraftTheme((prev) => {
      const palette =
        dominantColors.length > 0
          ? generatePaletteFromColors(dominantColors, nextMode)
          : {
              seeds: getDefaultThemeSeeds(nextMode),
              syntax: getDefaultThemeSyntax(nextMode),
            };
      return {
        ...prev,
        mode: nextMode,
        seeds: palette.seeds,
        syntax: palette.syntax,
      };
    });
    setIsDirty(true);
  };

  const handleNewTheme = () => {
    const nextLabel = makeUniqueLabel('Studio Theme', themes);
    const nextId = makeUniqueId(nextLabel, themes);
    const mode: ThemeMode = draftTheme.mode;
    const fresh: ThemeConfig = {
      id: nextId,
      label: nextLabel,
      mode,
      seeds: getDefaultThemeSeeds(mode),
      syntax: getDefaultThemeSyntax(mode),
      wallpapers: {},
    };
    setSelectedId(nextId);
    setIsNewDraft(true);
    setDraftTheme(fresh);
    setSurfaces(createEmptySurfaces());
    setDominantColors([]);
    setIsDirty(true);
  };

  const handleDuplicate = async () => {
    if (isNewDraft || !isConnected || !app) {
      const copyLabel = makeUniqueLabel(`${draftTheme.label} Copy`, themes);
      const copyId = makeUniqueId(copyLabel, themes);
      const copied: ThemeConfig = {
        ...structuredClone(draftTheme),
        id: copyId,
        label: copyLabel,
      };
      if (!isConnected || !app) {
        const rec: StudioThemeRecord = {
          theme: copied,
          isBuiltin: false,
          meta: {
            id: copyId,
            isBuiltin: false,
            updatedAt: new Date().toISOString(),
            surfaces: {},
          },
          audit: auditThemeContrast(copied),
          assetInfo: currentRecord?.assetInfo ? structuredClone(currentRecord.assetInfo) : {},
        };
        setThemes((prev) => [...prev, rec]);
        loadRecordIntoEditor(rec);
        showToast('success', t.toastDuplicated(copyLabel));
      } else {
        setSelectedId(copyId);
        setIsNewDraft(true);
        setDraftTheme(copied);
        setIsDirty(true);
      }
      return;
    }

    try {
      const copyLabel = makeUniqueLabel(`${draftTheme.label} Copy`, themes);
      const copyId = makeUniqueId(copyLabel, themes);
      const res = await app.callServerTool({
        name: 'studio_duplicate_theme',
        arguments: {
          sourceId: selectedId,
          newId: copyId,
          newLabel: copyLabel,
        },
      });
      const { data, errorText } = extractStructuredContent<{
        newId: string;
        list: StudioListResponse;
      }>(
        res as unknown as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
          isError?: boolean;
        },
      );
      if (errorText || !data) {
        showToast('error', errorText || 'Duplicate failed.');
        return;
      }
      applyHostList(data.list, data.newId);
      showToast('success', t.toastDuplicated(copyLabel));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async () => {
    const labelToDelete = draftTheme.label;
    if (!isConnected || !app) {
      const remaining = themes.filter((r) => r.theme.id !== selectedId);
      setThemes(remaining);
      if (remaining[0]) loadRecordIntoEditor(remaining[0]);
      showToast('success', t.toastDeleted(labelToDelete));
      return;
    }

    try {
      const res = await app.callServerTool({
        name: 'studio_delete_theme',
        arguments: { id: selectedId },
      });
      const { data, errorText } = extractStructuredContent<{
        deletedId: string;
        list: StudioListResponse;
      }>(
        res as unknown as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
          isError?: boolean;
        },
      );
      if (errorText || !data) {
        showToast('error', errorText || 'Delete failed.');
        return;
      }
      applyHostList(data.list);
      showToast('success', t.toastDeleted(labelToDelete));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetBuiltin = async () => {
    const targetId = selectedId as 'firefly-night' | 'clear-stream';
    if (!isConnected || !app) {
      const freshDemo = buildDemoThemes().find((r) => r.theme.id === targetId);
      if (freshDemo) {
        setThemes((prev) =>
          prev.map((r) => (r.theme.id === targetId ? freshDemo : r)),
        );
        loadRecordIntoEditor(freshDemo);
        showToast('success', t.toastReset(freshDemo.theme.label));
      }
      return;
    }

    try {
      const res = await app.callServerTool({
        name: 'studio_reset_builtin',
        arguments: { id: targetId },
      });
      const { data, errorText } = extractStructuredContent<{
        resetId: string;
        list: StudioListResponse;
      }>(
        res as unknown as {
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
          isError?: boolean;
        },
      );
      if (errorText || !data) {
        showToast('error', errorText || 'Reset failed.');
        return;
      }
      applyHostList(data.list, data.resetId);
      showToast('success', t.toastReset(draftTheme.label));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleUploadImage = async (surface: SurfaceKey, file: File) => {
    try {
      const img = await loadImageFile(file);
      const readerDataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const currentFilters = surfaces[surface].filters;
      const extracted = extractDominantColorsFromImage(img, currentFilters, 5);
      setDominantColors(extracted);

      setSurfaces((prev) => ({
        ...prev,
        [surface]: {
          ...prev[surface],
          imageSource: {
            kind: 'uploaded',
            file,
            img,
            originalDataUri: readerDataUri,
            filename: file.name,
            width: img.naturalWidth,
            height: img.naturalHeight,
          },
          assetDirty: true,
        },
      }));
      setIsDirty(true);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : t.invalidImageError,
      );
    }
  };

  const handleClearImage = (surface: SurfaceKey) => {
    setSurfaces((prev) => ({
      ...prev,
      [surface]: {
        ...prev[surface],
        imageSource: { kind: 'none' },
        assetDirty: true,
        effectDirty: true,
      },
    }));
    setIsDirty(true);
  };

  const handleUpdateSurface = (
    surface: SurfaceKey,
    patch: Partial<SurfaceDraft>,
  ) => {
    setSurfaces((prev) => ({
      ...prev,
      [surface]: {
        ...prev[surface],
        ...patch,
      },
    }));
    setIsDirty(true);
  };

  const handleUpdateFilters = (
    surface: SurfaceKey,
    filters: SurfaceFilterConfig,
  ) => {
    setSurfaces((prev) => ({
      ...prev,
      [surface]: {
        ...prev[surface],
        filters,
        assetDirty: true,
      },
    }));
    setIsDirty(true);
  };

  const handleChangeEffect = (effect: EffectConfig) => {
    setSurfaces((prev) => ({
      ...prev,
      [activeSurface]: {
        ...prev[activeSurface],
        effect,
        assetDirty: true,
        effectDirty: true,
      },
    }));
    setIsDirty(true);
  };

  const handleUpdateSeeds = (patch: Partial<ThemeSeeds>) => {
    setDraftTheme((prev) => ({
      ...prev,
      seeds: {
        ...prev.seeds,
        ...patch,
      },
    }));
    setIsDirty(true);
  };

  const handleUpdateSyntax = (patch: Partial<ThemeSyntax>) => {
    setDraftTheme((prev) => ({
      ...prev,
      syntax: {
        ...getDefaultThemeSyntax(prev.mode),
        ...(prev.syntax ?? {}),
        ...patch,
      },
    }));
    setIsDirty(true);
  };

  const handleExtractPalette = async () => {
    let colors = dominantColors;

    if (colors.length === 0) {
      const order: SurfaceKey[] = [
        activeSurface,
        ...(['home', 'chat', 'chatColumn'] as SurfaceKey[]).filter(
          (k) => k !== activeSurface,
        ),
      ];
      for (const key of order) {
        const s = surfaces[key];
        if (s.imageSource.kind === 'uploaded') {
          colors = extractDominantColorsFromImage(s.imageSource.img, s.filters, 5);
          break;
        }
        if (
          s.imageSource.kind === 'existing' &&
          s.imageSource.dataUri &&
          s.imageSource.mimeType !== 'image/svg+xml'
        ) {
          try {
            const img = await loadImageFromDataUri(s.imageSource.dataUri);
            colors = extractDominantColorsFromImage(img, s.filters, 5);
            break;
          } catch {
            // Try next surface
          }
        }
      }
    }

    const inputHexes =
      colors.length > 0
        ? colors
        : [draftTheme.seeds.primary, draftTheme.seeds.background];

    setDominantColors(inputHexes);
    const generated = generatePaletteFromColors(inputHexes, draftTheme.mode);
    setDraftTheme((prev) => ({
      ...prev,
      seeds: generated.seeds,
      syntax: generated.syntax,
    }));
    setIsDirty(true);
    showToast('success', t.toastPaletteExtracted);
  };

  const handleAutoFixContrast = () => {
    setDraftTheme((prev) => autoFixThemeContrast(prev));
    setIsDirty(true);
    showToast('success', t.toastContrastFixed);
  };

  const handleResetModeDefaults = () => {
    setDraftTheme((prev) => ({
      ...prev,
      seeds: getDefaultThemeSeeds(prev.mode),
      syntax: getDefaultThemeSyntax(prev.mode),
    }));
    setIsDirty(true);
  };

  const handleResetSyntax = () => {
    setDraftTheme((prev) => ({
      ...prev,
      syntax: getDefaultThemeSyntax(prev.mode),
    }));
    setIsDirty(true);
  };

  const handleSave = async () => {
    const trimmedLabel = draftTheme.label.trim();
    if (!trimmedLabel || isReservedThemeLabel(trimmedLabel, draftTheme.mode)) {
      showToast('error', t.reservedLabelWarning);
      return;
    }

    const themeToSave: ThemeConfig = {
      ...structuredClone(draftTheme),
      label: trimmedLabel,
      id: sanitizeThemeId(draftTheme.id || trimmedLabel) || 'studio-theme',
    };

    const validation = validateThemeConfig(themeToSave);
    if (!validation.valid) {
      showToast('error', t.toastValidationFailed(validation.errors[0] || 'Invalid theme'));
      return;
    }

    setIsSaving(true);
    try {
      const surfaceKeys: SurfaceKey[] = ['home', 'chat', 'chatColumn'];
      const surfacePayloads: SurfaceSavePayload[] = [];
      const demoAssetInfo: StudioThemeRecord['assetInfo'] = {};
      const demoBytesWritten: Record<string, number> = {
        [`${themeToSave.id}.json`]: utf8ByteLength(JSON.stringify(themeToSave, null, 2)),
      };

      for (const key of surfaceKeys) {
        const s = surfaces[key];
        const hasEffect = s.effect.id !== 'none';

        if (s.imageSource.kind === 'uploaded') {
          if (hasEffect) {
            const previewSvg = composeEffectPreviewSvg({
              surface: key,
              mode: themeToSave.mode,
              effect: s.effect,
            });
            const overhead = utf8ByteLength(previewSvg) + 2048;
            const processed = await processWallpaperImage(
              s.imageSource.img,
              s.filters,
              'hybrid-svg',
              overhead,
            );
            surfacePayloads.push({
              surface: key,
              action: 'hybrid-svg',
              dataUri: processed.dataUri,
              mimeType: processed.mimeType,
              opacity: s.opacity,
              rendering: s.rendering,
              effect: s.effect,
              filters: s.filters,
            });
            const composed = composeWallpaperSvg({
              surface: key,
              mode: themeToSave.mode,
              effect: s.effect,
              baseImageDataUri: processed.dataUri,
              width: processed.width,
              height: processed.height,
            });
            const svgBytes = utf8ByteLength(composed);
            demoBytesWritten[`${key}.svg`] = svgBytes;
            demoAssetInfo[key] = {
              src: `assets/${key}-${themeToSave.id}.svg`,
              bytes: svgBytes,
              mimeType: 'image/svg+xml',
              dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(composed)}`,
            };
          } else {
            const processed = await processWallpaperImage(
              s.imageSource.img,
              s.filters,
              'raster',
            );
            surfacePayloads.push({
              surface: key,
              action: 'raster',
              dataUri: processed.dataUri,
              mimeType: processed.mimeType,
              opacity: s.opacity,
              rendering: s.rendering,
              effect: s.effect,
              filters: s.filters,
            });
            demoBytesWritten[`${key}.webp`] = processed.bytes;
            demoAssetInfo[key] = {
              src: `assets/${key}-${themeToSave.id}.webp`,
              bytes: processed.bytes,
              mimeType: processed.mimeType,
              dataUri: processed.dataUri,
            };
          }
        } else if (s.imageSource.kind === 'existing') {
          const isSvg = s.imageSource.mimeType === 'image/svg+xml';
          if (isSvg) {
            if (!s.effectDirty) {
              surfacePayloads.push({
                surface: key,
                action: 'keep',
                opacity: s.opacity,
                rendering: s.rendering,
                effect: s.effect,
                filters: s.filters,
              });
              demoAssetInfo[key] = {
                src: s.imageSource.src,
                bytes: s.imageSource.bytes,
                mimeType: s.imageSource.mimeType,
                dataUri: s.imageSource.dataUri,
              };
            } else if (hasEffect) {
              surfacePayloads.push({
                surface: key,
                action: 'overlay-svg',
                opacity: s.opacity,
                rendering: s.rendering,
                effect: s.effect,
                filters: s.filters,
              });
              const svg = composeWallpaperSvg({
                surface: key,
                mode: themeToSave.mode,
                effect: s.effect,
              });
              const svgBytes = utf8ByteLength(svg);
              demoBytesWritten[`${key}.svg`] = svgBytes;
              demoAssetInfo[key] = {
                src: `assets/${key}-${themeToSave.id}.svg`,
                bytes: svgBytes,
                mimeType: 'image/svg+xml',
                dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
              };
            } else {
              surfacePayloads.push({
                surface: key,
                action: 'remove',
              });
            }
          } else {
            // Existing raster image
            if (s.assetDirty && s.imageSource.dataUri) {
              const img = await loadImageFromDataUri(s.imageSource.dataUri);
              if (hasEffect) {
                const overhead =
                  utf8ByteLength(
                    composeEffectPreviewSvg({
                      surface: key,
                      mode: themeToSave.mode,
                      effect: s.effect,
                    }),
                  ) + 2048;
                const processed = await processWallpaperImage(
                  img,
                  s.filters,
                  'hybrid-svg',
                  overhead,
                );
                surfacePayloads.push({
                  surface: key,
                  action: 'hybrid-svg',
                  dataUri: processed.dataUri,
                  mimeType: processed.mimeType,
                  opacity: s.opacity,
                  rendering: s.rendering,
                  effect: s.effect,
                  filters: s.filters,
                });
              } else {
                const processed = await processWallpaperImage(
                  img,
                  s.filters,
                  'raster',
                );
                surfacePayloads.push({
                  surface: key,
                  action: 'raster',
                  dataUri: processed.dataUri,
                  mimeType: processed.mimeType,
                  opacity: s.opacity,
                  rendering: s.rendering,
                  effect: s.effect,
                  filters: s.filters,
                });
              }
            } else {
              surfacePayloads.push({
                surface: key,
                action: 'keep',
                opacity: s.opacity,
                rendering: s.rendering,
                effect: s.effect,
                filters: s.filters,
              });
            }
            demoAssetInfo[key] = {
              src: s.imageSource.src,
              bytes: s.imageSource.bytes,
              mimeType: s.imageSource.mimeType,
              dataUri: s.imageSource.dataUri,
            };
          }
        } else {
          // imageSource.kind === 'none'
          if (hasEffect) {
            surfacePayloads.push({
              surface: key,
              action: 'overlay-svg',
              opacity: s.opacity,
              rendering: s.rendering,
              effect: s.effect,
              filters: s.filters,
            });
            const svg = composeWallpaperSvg({
              surface: key,
              mode: themeToSave.mode,
              effect: s.effect,
            });
            const svgBytes = utf8ByteLength(svg);
            demoBytesWritten[`${key}.svg`] = svgBytes;
            demoAssetInfo[key] = {
              src: `assets/${key}-${themeToSave.id}.svg`,
              bytes: svgBytes,
              mimeType: 'image/svg+xml',
              dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
            };
          } else {
            surfacePayloads.push({
              surface: key,
              action: 'remove',
            });
          }
        }
      }

      const payload: SaveThemeInput = {
        theme: themeToSave,
        meta: {
          id: themeToSave.id,
          isBuiltin,
          updatedAt: new Date().toISOString(),
          surfaces: {
            home: {
              effect: surfaces.home.effect,
              filters: surfaces.home.filters,
              hasCustomImage: surfaces.home.imageSource.kind === 'uploaded',
            },
            chat: {
              effect: surfaces.chat.effect,
              filters: surfaces.chat.filters,
              hasCustomImage: surfaces.chat.imageSource.kind === 'uploaded',
            },
            chatColumn: {
              effect: surfaces.chatColumn.effect,
              filters: surfaces.chatColumn.filters,
              hasCustomImage: surfaces.chatColumn.imageSource.kind === 'uploaded',
            },
          },
        },
        surfaces: surfacePayloads,
        previousId: isNewDraft ? undefined : selectedId,
      };

      if (isConnected && app) {
        const res = await app.callServerTool({
          name: 'studio_save_theme',
          arguments: payload as unknown as Record<string, unknown>,
        });
        const { data, errorText } = extractStructuredContent<{
          savedId: string;
          bytesWritten: Record<string, number>;
          list: StudioListResponse;
        }>(
          res as unknown as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
            isError?: boolean;
          },
        );
        if (errorText || !data) {
          showToast('error', t.toastSaveError(errorText || 'Unknown error'));
          return;
        }
        applyHostList(data.list, data.savedId);
        const bytesSummary = Object.entries(data.bytesWritten || {})
          .map(([name, bytes]) => `${name.split('/').pop()} ${formatByteSize(bytes)}`)
          .join(', ');
        showToast('success', t.toastSaved(themeToSave.label, bytesSummary));
      } else {
        // Standalone Preview Mode local state save
        const updatedRecord: StudioThemeRecord = {
          theme: themeToSave,
          isBuiltin,
          meta: {
            id: themeToSave.id,
            isBuiltin,
            updatedAt: new Date().toISOString(),
            surfaces: payload.meta?.surfaces ?? {},
          },
          audit: auditThemeContrast(themeToSave),
          assetInfo: demoAssetInfo,
        };
        setThemes((prev) => {
          const exists = prev.some((r) => r.theme.id === themeToSave.id);
          if (exists) {
            return prev.map((r) =>
              r.theme.id === themeToSave.id ? updatedRecord : r,
            );
          }
          return [...prev, updatedRecord];
        });
        loadRecordIntoEditor(updatedRecord);
        const bytesSummary = Object.entries(demoBytesWritten)
          .map(([name, bytes]) => `${name} ${formatByteSize(bytes)}`)
          .join(', ');
        showToast('success', t.toastSaved(themeToSave.label, bytesSummary));
      }
    } catch (err) {
      showToast(
        'error',
        t.toastSaveError(err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      let bundle: PortableThemeBundle;
      if (isConnected && app) {
        const res = await app.callServerTool({
          name: 'studio_export_theme',
          arguments: { id: selectedId },
        });
        const { data, errorText } = extractStructuredContent<{
          bundle: PortableThemeBundle;
        }>(
          res as unknown as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
            isError?: boolean;
          },
        );
        if (errorText || !data?.bundle) {
          showToast('error', errorText || 'Export failed.');
          return;
        }
        bundle = data.bundle;
      } else {
        const assets: PortableThemeBundle['assets'] = {};
        if (currentRecord) {
          for (const key of ['home', 'chat', 'chatColumn'] as SurfaceKey[]) {
            const info = currentRecord.assetInfo[key];
            if (info?.dataUri) {
              assets[info.src] = {
                mimeType: info.mimeType,
                dataUri: info.dataUri,
              };
            }
          }
        }
        bundle = {
          formatVersion: 1,
          exportedAt: new Date().toISOString(),
          theme: draftTheme,
          meta: currentRecord?.meta,
          assets,
        };
      }

      const filename = `theme-${bundle.theme.id}.json`;
      const jsonText = JSON.stringify(bundle, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('success', t.toastExported(filename));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PortableThemeBundle;
      if (!parsed || parsed.formatVersion !== 1 || !parsed.theme) {
        showToast('error', t.toastImportError('Invalid theme bundle format.'));
        return;
      }

      if (isConnected && app) {
        const res = await app.callServerTool({
          name: 'studio_import_theme',
          arguments: { bundle: parsed },
        });
        const { data, errorText } = extractStructuredContent<{
          importedId: string;
          list: StudioListResponse;
        }>(
          res as unknown as {
            structuredContent?: Record<string, unknown>;
            content?: Array<{ type: string; text?: string }>;
            isError?: boolean;
          },
        );
        if (errorText || !data) {
          showToast('error', t.toastImportError(errorText || 'Import error'));
          return;
        }
        applyHostList(data.list, data.importedId);
        showToast('success', t.toastImported(parsed.theme.label));
      } else {
        const importLabel = makeUniqueLabel(parsed.theme.label || 'Imported Theme', themes);
        const importId = makeUniqueId(importLabel, themes);
        const importedTheme: ThemeConfig = {
          ...parsed.theme,
          id: importId,
          label: importLabel,
        };
        const rec: StudioThemeRecord = {
          theme: importedTheme,
          isBuiltin: false,
          meta: {
            id: importId,
            isBuiltin: false,
            updatedAt: new Date().toISOString(),
            surfaces: parsed.meta?.surfaces ?? {},
          },
          audit: auditThemeContrast(importedTheme),
          assetInfo: {},
        };
        setThemes((prev) => [...prev, rec]);
        loadRecordIntoEditor(rec);
        showToast('success', t.toastImported(importLabel));
      }
    } catch (err) {
      showToast(
        'error',
        t.toastImportError(err instanceof Error ? err.message : String(err)),
      );
    }
  };

  const hasWallpaperImage =
    surfaces.home.imageSource.kind === 'uploaded' ||
    surfaces.chat.imageSource.kind === 'uploaded' ||
    surfaces.chatColumn.imageSource.kind === 'uploaded' ||
    (surfaces.home.imageSource.kind === 'existing' &&
      surfaces.home.imageSource.mimeType !== 'image/svg+xml') ||
    (surfaces.chat.imageSource.kind === 'existing' &&
      surfaces.chat.imageSource.mimeType !== 'image/svg+xml');

  return (
    <div className="studio-shell">
      <PresetBar
        t={t}
        locale={locale}
        onLocaleChange={(next) => {
          manualLocaleRef.current = true;
          setLocale(next);
        }}
        themes={themes}
        maxThemes={maxThemes}
        selectedId={selectedId}
        isNewDraft={isNewDraft}
        isBuiltin={isBuiltin}
        label={draftTheme.label}
        mode={draftTheme.mode}
        isDirty={isDirty}
        isSaving={isSaving}
        isConnected={isConnected}
        onSelectTheme={handleSelectTheme}
        onLabelChange={handleLabelChange}
        onModeChange={handleModeChange}
        onNew={handleNewTheme}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onResetBuiltin={handleResetBuiltin}
        onExport={handleExport}
        onImportFile={handleImportFile}
        onSave={handleSave}
      />

      <main className="studio-main">
        <div className="preview-column">
          <LivePreview
            t={t}
            theme={draftTheme}
            surfaces={surfaces}
            reducedMotionPreview={reducedMotionPreview}
          />
        </div>

        <section className="inspector-card" aria-label="Theme Inspector">
          <nav className="tab-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'wallpaper'}
              className={`tab-btn ${activeTab === 'wallpaper' ? 'active' : ''}`}
              onClick={() => setActiveTab('wallpaper')}
            >
              {t.tabWallpaper}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'effects'}
              className={`tab-btn ${activeTab === 'effects' ? 'active' : ''}`}
              onClick={() => setActiveTab('effects')}
            >
              {t.tabEffects}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'palette'}
              className={`tab-btn ${activeTab === 'palette' ? 'active' : ''}`}
              onClick={() => setActiveTab('palette')}
            >
              {t.tabPalette}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'syntax'}
              className={`tab-btn ${activeTab === 'syntax' ? 'active' : ''}`}
              onClick={() => setActiveTab('syntax')}
            >
              {t.tabSyntax}
            </button>
          </nav>

          <div className="tab-body">
            {activeTab === 'wallpaper' && (
              <WallpaperTab
                t={t}
                activeSurface={activeSurface}
                onSelectSurface={setActiveSurface}
                surfaces={surfaces}
                budget={budget}
                onUploadImage={handleUploadImage}
                onClearImage={handleClearImage}
                onUpdateSurface={handleUpdateSurface}
                onUpdateFilters={handleUpdateFilters}
              />
            )}

            {activeTab === 'effects' && (
              <EffectTab
                t={t}
                locale={locale}
                activeSurface={activeSurface}
                onSelectSurface={setActiveSurface}
                effect={surfaces[activeSurface].effect}
                onChangeEffect={handleChangeEffect}
                reducedMotionPreview={reducedMotionPreview}
                onToggleReducedMotion={setReducedMotionPreview}
              />
            )}

            {activeTab === 'palette' && (
              <PaletteTab
                t={t}
                theme={draftTheme}
                audit={audit}
                dominantColors={dominantColors}
                hasWallpaperImage={hasWallpaperImage}
                onUpdateSeeds={handleUpdateSeeds}
                onExtractPalette={handleExtractPalette}
                onAutoFixContrast={handleAutoFixContrast}
                onResetModeDefaults={handleResetModeDefaults}
              />
            )}

            {activeTab === 'syntax' && (
              <SyntaxTab
                t={t}
                theme={draftTheme}
                onUpdateSyntax={handleUpdateSyntax}
                onResetSyntax={handleResetSyntax}
              />
            )}
          </div>
        </section>
      </main>

      {toast && (
        <div
          className={`toast-banner ${toast.kind}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Close"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
