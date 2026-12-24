# Shared Module Function Contracts

All parallel workers (`core-engine`, `mcp-server`, `studio-ui`) MUST adhere strictly to these exported function signatures in `src/shared/*`.

## `src/shared/color.ts`

```ts
export interface RGB { r: number; g: number; b: number; }
export interface RGBA extends RGB { a: number; }
export interface HSL { h: number; s: number; l: number; }

export function parseHexColor(hex: string): RGBA | null;
export function formatHexColor(rgba: RGBA, includeAlpha?: boolean): string;
export function rgbToHsl(rgb: RGB): HSL;
export function hslToRgb(hsl: HSL): RGB;
export function blendOver(fg: RGBA, bg: RGB): RGB;
export function relativeLuminance(rgb: RGB): number;
export function contrastRatio(fgHex: string, bgHex: string, underBgHex?: string): number;
export function auditThemeContrast(theme: ThemeConfig): ContrastAuditReport;
export function autoFixThemeContrast(theme: ThemeConfig): ThemeConfig;
export function generatePaletteFromColors(
  dominantHexes: string[],
  mode: ThemeMode,
): { seeds: ThemeSeeds; syntax: ThemeSyntax };
export function getDefaultThemeSeeds(mode: ThemeMode): ThemeSeeds;
export function getDefaultThemeSyntax(mode: ThemeMode): ThemeSyntax;
```

## `src/shared/effects.ts`

```ts
export interface ComposeSvgOptions {
  surface: SurfaceKey;
  mode: ThemeMode;
  effect: EffectConfig;
  /** Optional compressed WebP/PNG/JPEG data URI embedded underneath the effect layer */
  baseImageDataUri?: string;
  /** Optional image pixel dimensions (defaults to 1600x900) */
  width?: number;
  height?: number;
}

export interface EffectMetadata {
  id: EffectId;
  nameEn: string;
  nameZh: string;
  descriptionEn: string;
  descriptionZh: string;
  recommendedModes: ThemeMode[];
}

export const EFFECT_CATALOG: readonly EffectMetadata[];

/** Returns pure SVG+CSS markup (no XML declaration, root <svg xmlns="http://www.w3.org/2000/svg" ...>) */
export function composeWallpaperSvg(options: ComposeSvgOptions): string;

/** Returns only the transparent SVG effect layer for live preview in the browser */
export function composeEffectPreviewSvg(options: Omit<ComposeSvgOptions, 'baseImageDataUri'>): string;
```

## `src/shared/validators.ts`

```ts
export function sanitizeThemeId(raw: string): string;
export function isValidOpaqueHex(hex: string): boolean;
export function isValidHexWithOptionalAlpha(hex: string): boolean;
export function validateSvgContent(svgText: string): ValidationResult;
export function validateRasterBytes(byteLength: number, mimeType: string): ValidationResult;
export function validateThemeConfig(theme: ThemeConfig): ValidationResult;
export function utf8ByteLength(text: string): number;
```

## MCP Tool Names & Contracts (`src/server/index.ts` <-> `src/ui/`)

1. `open_theme_studio` (entrypoints: `global`, `aux_pane` with `hideFloatingComposer: true`, `resourceUri: "ui://theme-studio/app.html"`)
   - Input: `{ themeId?: string }` (all optional; accepts `{}`)
   - Output `structuredContent`: `StudioListResponse`
2. App-only tools (`meta: { ui: { visibility: ["app"] } }`):
   - `studio_list_themes`: input `{}` -> `structuredContent: StudioListResponse`
   - `studio_save_theme`: input `SaveThemeInput` -> `structuredContent: { savedId: string; bytesWritten: Record<string, number>; list: StudioListResponse }`
   - `studio_delete_theme`: input `{ id: string }` -> `structuredContent: { deletedId: string; list: StudioListResponse }`
   - `studio_duplicate_theme`: input `{ sourceId: string; newId?: string; newLabel?: string }` -> `structuredContent: { newId: string; list: StudioListResponse }`
   - `studio_reset_builtin`: input `{ id: 'firefly-night' | 'clear-stream' }` -> `structuredContent: { resetId: string; list: StudioListResponse }`
   - `studio_export_theme`: input `{ id: string }` -> `structuredContent: { bundle: PortableThemeBundle }`
   - `studio_import_theme`: input `{ bundle: PortableThemeBundle; overrideId?: string; overrideLabel?: string }` -> `structuredContent: { importedId: string; list: StudioListResponse }`
