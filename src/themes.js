// Isleforge city themes. Each theme sets the sky, island ground, streets,
// parks, the four building materials (one per activity type) and lighting.
// `tidewater` uses a transparent background, outlined shapes and text on
// solid chips, so it reads on GitHub light AND dark.

export const MIX_KEYS = ['commits', 'pullRequests', 'issues', 'reviews'];
export const MIX_LABELS = { commits: 'Commits', pullRequests: 'Pull requests', issues: 'Issues', reviews: 'Reviews' };
export const MATERIAL_LABELS = { glass: 'Glass', brick: 'Brick', terracotta: 'Terracotta', stone: 'Stone' };
const MATERIAL_OF = { commits: 'glass', pullRequests: 'brick', issues: 'terracotta', reviews: 'stone' };

export const THEMES = {
  dawn: {
    label: 'Dawn (light)',
    night: false,
    background: ['#f7efe3', '#dce9f3'],
    transparent: false,
    water: '#8fbfd2', waterDeep: '#6aa3bd', sand: '#e6d6b4', ground: '#cfc6b4', cliff: '#a8987f',
    asphalt: '#5d636b', lane: '#e9e4d6', sidewalk: '#cbc5ba', grass: '#8dbf6a',
    trees: ['#4f8a45', '#6aa35a', '#3f7a3c'], trunk: '#6b5040',
    materials: {
      glass: { wall: '#5f8fa8', win: '#a9d0e3', frame: '#47697c' },
      brick: { wall: '#a35d44', win: '#3e4a55', frame: '#7c4332' },
      terracotta: { wall: '#cf9466', win: '#45535e', frame: '#a8714b' },
      stone: { wall: '#dcd4c4', win: '#4d5c68', frame: '#b4ab9a' },
    },
    roof: '#8b9096', plant: '#a3a8ae', litWindow: '#ffd98a', litShare: 0.04,
    lamp: '#f2b33d', rail: '#2fa39a', aviation: '#e0453a', spire: '#c9ced4',
    text: '#2a241d', subtext: '#5d5246', chip: '#fffaf2', outline: 'none',
  },
  nightfall: {
    label: 'Nightfall (dark)',
    night: true,
    background: ['#070b1a', '#1a2350'],
    transparent: false,
    water: '#16264a', waterDeep: '#0e1a36', sand: '#3d3d55', ground: '#2a2d45', cliff: '#1d1f33',
    asphalt: '#1d2133', lane: '#5a5f78', sidewalk: '#2f3350', grass: '#24473a',
    trees: ['#1f3d30', '#2a5040', '#183327'], trunk: '#2b2230',
    materials: {
      glass: { wall: '#25415a', win: '#3a6585', frame: '#1a2e42' },
      brick: { wall: '#4f2c27', win: '#1c2230', frame: '#3a201c' },
      terracotta: { wall: '#5e4232', win: '#1d2430', frame: '#46301f' },
      stone: { wall: '#5a5870', win: '#1e2534', frame: '#44425a' },
    },
    roof: '#2c3048', plant: '#3a3f5c', litWindow: '#ffd27a', litShare: 0.55,
    lamp: '#ffd36b', rail: '#4ff0d0', aviation: '#ff4d40', spire: '#8f98c0',
    text: '#eef1ff', subtext: '#b3bbe0', chip: '#141a36', outline: 'none',
  },
  tidewater: {
    label: 'Tidewater (light + dark safe)',
    night: false,
    background: ['#00000000', '#00000000'],
    transparent: true,
    water: '#6aa3bd', waterDeep: '#4f8aa6', sand: '#d8c7a2', ground: '#b9ad97', cliff: '#8d7f6a',
    asphalt: '#59606a', lane: '#e2ddd0', sidewalk: '#b8b2a6', grass: '#7cb35d',
    trees: ['#3f8a45', '#5ea866', '#2f6f3c'], trunk: '#5e4636',
    materials: {
      glass: { wall: '#4f86a6', win: '#9ccbe2', frame: '#3b6680' },
      brick: { wall: '#a0553c', win: '#36424d', frame: '#7a3f2c' },
      terracotta: { wall: '#c88456', win: '#3c4a55', frame: '#a0663f' },
      stone: { wall: '#d2c9b6', win: '#45545f', frame: '#a99f8b' },
    },
    roof: '#7d838b', plant: '#979ca3', litWindow: '#ffd27a', litShare: 0.06,
    lamp: '#e09a12', rail: '#1f9e92', aviation: '#d8392e', spire: '#b8bec6',
    text: '#1d2733', subtext: '#334155', chip: '#f3f6f9', outline: '#1d2733',
  },
};

// Legend colours for the activity mix = the wall colour of that activity's material.
for (const t of Object.values(THEMES)) {
  t.mix = Object.fromEntries(MIX_KEYS.map((k) => [k, t.materials[MATERIAL_OF[k]].wall]));
}

export const DEFAULT_THEME = 'tidewater';

export function getTheme(name) {
  const key = String(name ?? DEFAULT_THEME);
  if (!Object.hasOwn(THEMES, key)) {
    throw new Error(`Unknown theme. Choose one of: ${Object.keys(THEMES).join(', ')}`);
  }
  return { name: key, ...THEMES[key] };
}

/** Linear blend of two #rrggbb colours. */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1, 7), 16);
  const pb = parseInt(b.slice(1, 7), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** WCAG relative-luminance contrast ratio between two #rrggbb colours. */
export function contrast(a, b) {
  const lum = (hex) => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
