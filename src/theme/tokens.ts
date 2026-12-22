/**
 * Centralized "DIE-CAST STUDIO GRAND PRIX" design tokens.
 * Shared across React UI, Three.js materials, SVG favicons, and the 1200x630 OG card.
 */
export const TOKENS = {
  // Core studio ceramic & enamel palette
  ivory: '#FAF6EE',       // Warm Ivory Chassis (primary light surface)
  sand: '#ECE5D6',        // Recessed Sand Panel (secondary UI wells / dials)
  sandDeep: '#DFD6C3',    // Recessed dial track / hairlines
  ink: '#171A21',         // Deep Graphite Ink (primary crisp typography & subtle rims)
  inkMuted: '#5A6170',    // Secondary label ink
  vermilion: '#E6392E',   // Vermilion Lacquer (brand hero accent, apex curbs, primary CTA)
  vermilionDark: '#B8271E', // Bevel shade for sculpted buttons
  cobalt: '#1E4ED8',      // Enamel Cobalt (secondary livery, telemetry accents)
  gold: '#F2B705',        // Buttercup Racing Gold (boost peak, trophy, highlight)
  tangerine: '#F26B1D',   // Tier 2 drift boost segment
  mint: '#1C9B68',        // Botanical Mint (positive sector delta, GO lights)
  mist: '#DCE9F5',        // Atmospheric Mist (soft depth tint)

  // Three.js numeric equivalents
  hex: {
    ivory: 0xfaf6ee,
    sand: 0xece5d6,
    ink: 0x171a21,
    vermilion: 0xe6392e,
    cobalt: 0x1e4ed8,
    gold: 0xf2b705,
    mint: 0x1c9b68,
    mist: 0xdce9f5,
  },

  // Lighting tokens
  sunLight: 0xfff3dc,
  hemiSky: 0xbfdfff,
  hemiGround: 0xe5c29f,

  // Radii & typography stacks
  fontDisplay: '"Space Grotesk", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  fontBody: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
} as const;

export const ENAMEL_LIVERIES = [
  {
    id: 'scuderia-vermilion',
    name: 'Scuderia Vermilion',
    body: TOKENS.vermilion,
    stripe: TOKENS.ivory,
    accent: TOKENS.gold,
    number: '01',
  },
  {
    id: 'riviera-cobalt',
    name: 'Riviera Cobalt',
    body: TOKENS.cobalt,
    stripe: TOKENS.gold,
    accent: TOKENS.ivory,
    number: '07',
  },
  {
    id: 'british-mint',
    name: 'British Racing Mint',
    body: TOKENS.mint,
    stripe: TOKENS.ivory,
    accent: TOKENS.gold,
    number: '14',
  },
  {
    id: 'solar-ochre',
    name: 'Solar Ochre',
    body: TOKENS.gold,
    stripe: TOKENS.ink,
    accent: TOKENS.vermilion,
    number: '22',
  },
  {
    id: 'ceramic-ivory',
    name: 'Ceramic Ivory',
    body: TOKENS.ivory,
    stripe: TOKENS.vermilion,
    accent: TOKENS.cobalt,
    number: '88',
  },
] as const;

export const TRACK_SWATCHES = {
  sunburst: {
    skyTop: '#6DBCEB',
    skyHorizon: '#DCE9F5',
    fog: '#DCE9F5',
    terrain: '#6AA86D',
    terrainAlt: '#7CB67D',
    water: '#2FB5C4',
    cliff: '#EFE6D5',
    road: '#343A45',
    roadLine: '#FAF6EE',
    kerbA: '#E6392E',
    kerbB: '#FAF6EE',
    gravel: '#E7D8BF',
    barrierA: '#FAF6EE',
    barrierB: '#E6392E',
    accent: '#E6392E',
    minimapBg: '#E6F2F6',
    minimapRoad: '#171A21',
  },
  tangerine: {
    skyTop: '#E59F6F',
    skyHorizon: '#F9E2C4',
    fog: '#F6DFC1',
    terrain: '#DE7A4A',
    terrainAlt: '#CF6E40',
    road: '#292D36',
    roadLine: '#FAF6EE',
    kerbA: '#E6392E',
    kerbB: '#FAF6EE',
    gravel: '#F0C08B',
    barrierA: '#FAF6EE',
    barrierB: '#DE7A4A',
    accent: '#F2B705',
    minimapBg: '#F7E9D7',
    minimapRoad: '#292D36',
  },
  alpine: {
    skyTop: '#7FBBE8',
    skyHorizon: '#E4EFF9',
    fog: '#DCE9F5',
    terrain: '#4E7D73',
    terrainAlt: '#5D8E83',
    road: '#2B323E',
    roadLine: '#F8FAFC',
    kerbA: '#E6392E',
    kerbB: '#FAF6EE',
    gravel: '#CBD2DA',
    barrierA: '#FAF6EE',
    barrierB: '#1E4ED8',
    accent: '#1E4ED8',
    minimapBg: '#E6EEF5',
    minimapRoad: '#171A21',
  },
} as const;
