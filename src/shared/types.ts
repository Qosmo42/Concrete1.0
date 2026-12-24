export type ThemeMode = 'dark' | 'light';
export type SurfaceKey = 'home' | 'chat' | 'chatColumn';
export type WallpaperRendering = 'auto' | 'pixelated';

export type EffectId =
  | 'none'
  | 'fireflies'
  | 'summer-breeze'
  | 'snowfall'
  | 'starlight'
  | 'sakura';

export type EffectIntensity = 'low' | 'medium' | 'high';
export type EffectSpeed = 'slow' | 'normal' | 'fast';

export interface ThemeSeeds {
  // Core opaque seeds (#rgb or #rrggbb)
  background: string;
  foreground: string;
  primary: string;
  primaryForeground?: string;
  codeForeground?: string;
  // Extra seeds (#rgb, #rrggbb, or #rrggbbaa)
  sidebar?: string;
  card?: string;
  homeGlow?: string;
  border?: string;
  cardBorder?: string;
  link?: string;
  success?: string;
  warning?: string;
  error?: string;
  sidebarStrong?: string;
  cardStrong?: string;
  borderStrong?: string;
  cardBorderStrong?: string;
}

export interface ThemeSyntax {
  comment?: string;
  punctuation?: string;
  property?: string;
  deleted?: string;
  inserted?: string;
  tag?: string;
  constant?: string;
  number?: string;
  string?: string;
  attrName?: string;
  builtin?: string;
  operator?: string;
  variable?: string;
  attrValue?: string;
  keyword?: string;
  function?: string;
  className?: string;
  regex?: string;
}

export interface WallpaperSurfaceConfig {
  src: string;
  rendering?: WallpaperRendering;
  opacity?: number;
}

export type ThemeWallpapers = Partial<Record<SurfaceKey, WallpaperSurfaceConfig>>;

export interface ThemeConfig {
  id: string;
  label: string;
  mode: ThemeMode;
  seeds: ThemeSeeds;
  syntax?: ThemeSyntax;
  wallpapers?: ThemeWallpapers;
}

export interface SurfaceFilterConfig {
  brightness: number; // 0.3 - 1.8, default 1.0
  contrast: number; // 0.6 - 1.6, default 1.0
  saturation: number; // 0.0 - 1.8, default 1.0
}

export interface EffectConfig {
  id: EffectId;
  intensity: EffectIntensity;
  speed: EffectSpeed;
  accentColor?: string;
}

export interface StudioSurfaceMeta {
  effect: EffectConfig;
  filters: SurfaceFilterConfig;
  hasCustomImage?: boolean;
  mimeType?: string;
  byteSize?: number;
}

export interface StudioThemeMeta {
  id: string;
  isBuiltin?: boolean;
  updatedAt: string;
  surfaces: Partial<Record<SurfaceKey, StudioSurfaceMeta>>;
}

export interface ContrastCheckItem {
  id: string;
  label: string;
  fg: string;
  bg: string;
  ratio: number;
  threshold: number;
  pass: boolean;
}

export interface ContrastAuditReport {
  passed: boolean;
  items: ContrastCheckItem[];
}

export interface SurfaceAssetInfo {
  src: string;
  bytes: number;
  mimeType: string;
  dataUri?: string;
}

export interface StudioThemeRecord {
  theme: ThemeConfig;
  isBuiltin: boolean;
  meta: StudioThemeMeta;
  audit: ContrastAuditReport;
  assetInfo: Partial<Record<SurfaceKey, SurfaceAssetInfo>>;
}

export interface SurfaceSavePayload {
  surface: SurfaceKey;
  action: 'keep' | 'remove' | 'raster' | 'hybrid-svg' | 'overlay-svg';
  /** Base64 data URI (e.g. data:image/webp;base64,... or data:image/svg+xml;base64,...) */
  dataUri?: string;
  mimeType?: 'image/webp' | 'image/png' | 'image/jpeg' | 'image/svg+xml';
  opacity?: number;
  rendering?: WallpaperRendering;
  effect?: EffectConfig;
  filters?: SurfaceFilterConfig;
}

export interface SaveThemeInput {
  theme: ThemeConfig;
  meta?: Partial<StudioThemeMeta>;
  surfaces?: SurfaceSavePayload[];
  previousId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PortableThemeBundle {
  formatVersion: 1;
  exportedAt: string;
  theme: ThemeConfig;
  meta?: StudioThemeMeta;
  /** Keyed by relative asset path e.g. "assets/home-foo.svg" */
  assets: Record<string, { mimeType: string; dataUri: string }>;
}

export interface StudioListResponse {
  pluginRoot: string;
  maxThemes: number;
  themes: StudioThemeRecord[];
}
