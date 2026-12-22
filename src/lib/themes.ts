export type ThemeSurfaceMode = 'light' | 'dark';

export interface ThemeSettings {
  festiveMode: boolean;
  themeSurfaceMode: ThemeSurfaceMode;
  themePreset: string;
  themeAccent: string;
  themeBg: string;
  themeSurface: string;
  themeInk: string;
  snowEnabled: boolean;
  lightsEnabled: boolean;
  ornamentsEnabled: boolean;
}

export interface ThemePresetDefinition extends ThemeSettings {
  id: string;
  label: string;
  description: string;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  // Minimalist presets
  {
    id: 'minimal-graphite',
    label: 'Графіт',
    description: 'Світлий мінімалізм із графітовим акцентом',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-graphite',
    themeAccent: '#111827',
    themeBg: '#F7F7F5',
    themeSurface: '#FFFFFF',
    themeInk: '#111827',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-crimson',
    label: 'Рубін',
    description: 'Світла основа з насиченим червоним',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-crimson',
    themeAccent: '#B91C1C',
    themeBg: '#F8F7F6',
    themeSurface: '#FFFFFF',
    themeInk: '#111827',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-emerald',
    label: 'Смарагд',
    description: 'Чистий фон із бірюзовим акцентом',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-emerald',
    themeAccent: '#0F766E',
    themeBg: '#F4F7F6',
    themeSurface: '#FFFFFF',
    themeInk: '#111827',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-navy',
    label: 'Сапфір',
    description: 'Холодний мінімалізм із синім акцентом',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-navy',
    themeAccent: '#1D4ED8',
    themeBg: '#F4F6FA',
    themeSurface: '#FFFFFF',
    themeInk: '#0F172A',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-violet',
    label: 'Аметист',
    description: 'Світлий інтерфейс із фіолетовим акцентом',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-violet',
    themeAccent: '#6D28D9',
    themeBg: '#F6F5F9',
    themeSurface: '#FFFFFF',
    themeInk: '#1E1B2E',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-amber',
    label: 'Бронза',
    description: 'Теплий нейтральний стиль із золотистим акцентом',
    festiveMode: false,
    themeSurfaceMode: 'light',
    themePreset: 'minimal-amber',
    themeAccent: '#B45309',
    themeBg: '#F8F6F2',
    themeSurface: '#FFFFFF',
    themeInk: '#1C1917',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },
  {
    id: 'minimal-dark',
    label: 'Нічний',
    description: 'Темний мінімалізм із золотим акцентом',
    festiveMode: false,
    themeSurfaceMode: 'dark',
    themePreset: 'minimal-dark',
    themeAccent: '#E2BD5D',
    themeBg: '#0E1116',
    themeSurface: '#161B22',
    themeInk: '#F3F4F6',
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  },

  // Festive Christmas presets
  {
    id: 'christmas-pine',
    label: 'Різдвяна ялинка',
    description: 'Глибокий хвойний вечір із теплим золотом',
    festiveMode: true,
    themeSurfaceMode: 'dark',
    themePreset: 'christmas-pine',
    themeAccent: '#E2BD5D',
    themeBg: '#0A1713',
    themeSurface: '#11241E',
    themeInk: '#F6F3EB',
    snowEnabled: true,
    lightsEnabled: true,
    ornamentsEnabled: true,
  },
  {
    id: 'christmas-crimson',
    label: 'Різдвяний рубін',
    description: 'Оксамитова ніч із червоним та золотом',
    festiveMode: true,
    themeSurfaceMode: 'dark',
    themePreset: 'christmas-crimson',
    themeAccent: '#E11D48',
    themeBg: '#160B0E',
    themeSurface: '#231217',
    themeInk: '#FAF5F0',
    snowEnabled: true,
    lightsEnabled: true,
    ornamentsEnabled: true,
  },
  {
    id: 'christmas-midnight',
    label: 'Зимова ніч',
    description: 'Темно-синя святкова сцена зі сріблом',
    festiveMode: true,
    themeSurfaceMode: 'dark',
    themePreset: 'christmas-midnight',
    themeAccent: '#60A5FA',
    themeBg: '#0B1324',
    themeSurface: '#13203A',
    themeInk: '#F1F5F9',
    snowEnabled: true,
    lightsEnabled: true,
    ornamentsEnabled: true,
  },
  {
    id: 'christmas-frost',
    label: 'Світла зима',
    description: 'Сніжний світлий фон із різдвяним червоним',
    festiveMode: true,
    themeSurfaceMode: 'light',
    themePreset: 'christmas-frost',
    themeAccent: '#B91C1C',
    themeBg: '#F4F7FA',
    themeSurface: '#FFFFFF',
    themeInk: '#0F221C',
    snowEnabled: true,
    lightsEnabled: true,
    ornamentsEnabled: true,
  },
  {
    id: 'christmas-emerald-light',
    label: 'Хвойний ранок',
    description: 'Світла тема зі смарагдово-зеленим декором',
    festiveMode: true,
    themeSurfaceMode: 'light',
    themePreset: 'christmas-emerald-light',
    themeAccent: '#047857',
    themeBg: '#F2F7F5',
    themeSurface: '#FFFFFF',
    themeInk: '#0D211B',
    snowEnabled: true,
    lightsEnabled: true,
    ornamentsEnabled: true,
  },
];

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  festiveMode: false,
  themeSurfaceMode: 'light',
  themePreset: 'minimal-crimson',
  themeAccent: '#B91C1C',
  themeBg: '#F7F7F5',
  themeSurface: '#FFFFFF',
  themeInk: '#111827',
  snowEnabled: true,
  lightsEnabled: true,
  ornamentsEnabled: true,
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeHex(raw: string | undefined, fallback: string): string {
  const val = String(raw || '').trim();
  return HEX_RE.test(val) ? val.toUpperCase() : fallback.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#111827').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(a: string, b: string, weightB: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(ar + (br - ar) * w, ag + (bg - ag) * w, ab + (bb - ab) * w);
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isColorDark(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.5;
}

export function getContrastInk(bgHex: string): string {
  return isColorDark(bgHex) ? '#FFFFFF' : '#111827';
}

export function applyThemeToDocument(settings: ThemeSettings): void {
  const root = document.documentElement;
  const bg = normalizeHex(settings.themeBg, DEFAULT_THEME_SETTINGS.themeBg);
  const surface = normalizeHex(settings.themeSurface, DEFAULT_THEME_SETTINGS.themeSurface);
  const ink = normalizeHex(settings.themeInk, DEFAULT_THEME_SETTINGS.themeInk);
  const accent = normalizeHex(settings.themeAccent, DEFAULT_THEME_SETTINGS.themeAccent);
  const dark = settings.themeSurfaceMode === 'dark' || isColorDark(bg);

  const surfaceMuted = dark ? mixHex(surface, '#FFFFFF', 0.06) : mixHex(bg, ink, 0.045);
  const surfaceHover = dark ? mixHex(surface, '#FFFFFF', 0.09) : mixHex(bg, ink, 0.035);
  const border = dark ? rgba('#FFFFFF', 0.11) : rgba(ink, 0.1);
  const borderStrong = dark ? rgba('#FFFFFF', 0.2) : rgba(ink, 0.18);
  const inkSecondary = dark ? mixHex(ink, bg, 0.24) : mixHex(ink, bg, 0.34);
  const inkMuted = dark ? mixHex(ink, bg, 0.42) : mixHex(ink, bg, 0.52);

  const accentInk = getContrastInk(accent);
  const accentHover = isColorDark(accent)
    ? mixHex(accent, '#FFFFFF', 0.12)
    : mixHex(accent, '#000000', 0.12);

  const danger = dark ? '#F87171' : '#B91C1C';
  const dangerBg = dark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2';
  const dangerBorder = dark ? 'rgba(248, 113, 113, 0.35)' : '#FECACA';
  const ok = dark ? '#34D399' : '#0F766E';
  const warn = dark ? '#FBBF24' : '#B45309';

  root.classList.toggle('dark', dark);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-festive', settings.festiveMode ? 'true' : 'false');

  root.style.setProperty('--bg', bg);
  root.style.setProperty('--surface', surface);
  root.style.setProperty('--surface-muted', surfaceMuted);
  root.style.setProperty('--surface-hover', surfaceHover);
  root.style.setProperty('--header-bg', rgba(surface, dark ? 0.9 : 0.94));
  root.style.setProperty('--ink', ink);
  root.style.setProperty('--ink-secondary', inkSecondary);
  root.style.setProperty('--ink-muted', inkMuted);
  root.style.setProperty('--border', border);
  root.style.setProperty('--border-strong', borderStrong);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-hover', accentHover);
  root.style.setProperty('--accent-ink', accentInk);
  root.style.setProperty('--accent-soft', rgba(accent, dark ? 0.18 : 0.1));
  root.style.setProperty('--focus-ring', rgba(accent, dark ? 0.35 : 0.18));
  root.style.setProperty('--btn-primary-bg', accent);
  root.style.setProperty('--btn-primary-hover', accentHover);
  root.style.setProperty('--btn-primary-ink', accentInk);
  root.style.setProperty('--danger', danger);
  root.style.setProperty('--danger-bg', dangerBg);
  root.style.setProperty('--danger-border', dangerBorder);
  root.style.setProperty('--ok', ok);
  root.style.setProperty('--warn', warn);
  root.style.setProperty('--gold', settings.festiveMode ? '#E2BD5D' : accent);
}

const LOCAL_THEME_KEY = 'sv09_local_theme';

export function loadLocalThemeOverride(): Partial<ThemeSettings> | null {
  try {
    const raw = localStorage.getItem(LOCAL_THEME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalThemeOverride(next: ThemeSettings | null): void {
  try {
    if (!next) {
      localStorage.removeItem(LOCAL_THEME_KEY);
    } else {
      localStorage.setItem(LOCAL_THEME_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function findPresetForFestiveToggle(nextFestive: boolean): ThemeSettings {
  if (nextFestive) {
    const target = THEME_PRESETS.find((p) => p.id === 'christmas-pine')!;
    return {
      festiveMode: true,
      themeSurfaceMode: target.themeSurfaceMode,
      themePreset: target.themePreset,
      themeAccent: target.themeAccent,
      themeBg: target.themeBg,
      themeSurface: target.themeSurface,
      themeInk: target.themeInk,
      snowEnabled: true,
      lightsEnabled: true,
      ornamentsEnabled: true,
    };
  }
  const normal = THEME_PRESETS.find((p) => p.id === 'minimal-crimson')!;
  return {
    festiveMode: false,
    themeSurfaceMode: normal.themeSurfaceMode,
    themePreset: normal.themePreset,
    themeAccent: normal.themeAccent,
    themeBg: normal.themeBg,
    themeSurface: normal.themeSurface,
    themeInk: normal.themeInk,
    snowEnabled: false,
    lightsEnabled: false,
    ornamentsEnabled: false,
  };
}
