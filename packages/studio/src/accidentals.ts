// Filled paths on a small integer grid keep exported SVG independent of system fonts.
const flatOutline = (x: number) =>
  `M${x} 0h1.3v8.2c5-4 8 1.2-1.3 7.8z M${x+1.3} 10v3.5q5-5.6 0-3.5z`
export const ACCIDENTAL_GLYPHS: Record<string, { id: string; viewBox: string; d: string; size: number }> = {
  '#': {
    id: 'sf-sharp', viewBox: '0 0 10 16', size: 14,
    d: 'M2 2h1.3v14H2z M6.7 0H8v14H6.7z M0 6l10-3v2L0 8z M0 11l10-3v2L0 13z',
  },
  b: { id: 'sf-flat', viewBox: '0 0 6 16', size: 14, d: flatOutline(0) },
  natural: {
    id: 'sf-natural', viewBox: '0 0 7 16', size: 14,
    d: 'M0 0h1.4v5L7 3v13H5.6v-5L0 13z M1.4 7v3.5l4.2-1.5V5.5z',
  },
  '##': {
    id: 'sf-double-sharp', viewBox: '0 0 10 10', size: 9,
    d: 'M0 0h3v2l2 2 2-2V0h3v3H8L6 5l2 2h2v3H7V8L5 6 3 8v2H0V7h2l2-2-2-2H0z',
  },
  bb: { id: 'sf-double-flat', viewBox: '0 0 12 16', size: 14, d: flatOutline(0) + flatOutline(6) },
}
