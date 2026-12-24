import { LOOKS } from '@/light/looks';
import type { Light, Shape } from '@/light/rim-light';

/** Every board is 12 columns by 9 rows in a 4:3 frame, so a cell is square. */
export const COLUMNS = 12;
export const ROWS = 9;

/** What a tile says. `size` is in hundredths of the board's width, so words scale with their board. */
export type Words = {
  text?: string;
  size?: number;
  note?: string;
  button?: string;
  icon?: 'play' | 'voice' | 'mark';
  /** In the middle of the light, or down in the corner like a caption. */
  place?: 'middle' | 'corner';
  /** How far below the middle, in hundredths of the board's width. Less than 0 is above it. */
  drop?: number;
};

export type Tile = {
  /** Column, row, columns wide, rows high, counted from 0. */
  at: [number, number, number, number];
  light: Light;
  words?: Words;
  /** Which way the soft side travels. */
  spin: 1 | -1;
  /** Grows from one shape into the next, through the ones with room for words. */
  morph?: boolean;
};

export type Board = {
  id: string;
  name: string;
  tiles: Tile[];
  /** One light behind the whole board, and the tiles are windows onto it. */
  whole?: Light;
};

type Ink = Pick<Light, 'top' | 'bottom' | 'glow' | 'rim' | 'tint'>;

const inkOf = (name: string): Ink => {
  const { top, bottom, glow, rim, tint } = LOOKS.find((look) => look.name === name)!.light;
  return { top, bottom, glow, rim, tint };
};
/** The same light over other ground. */
const over = (ink: Ink, top: string, bottom: string): Ink => ({ ...ink, top, bottom });
const flip = (ink: Ink): Ink => ({ ...ink, top: ink.bottom, bottom: ink.top });

const PLUM = inkOf('Plum');
const ARCTIC = inkOf('Arctic');
const EMBER = inkOf('Ember');
const DUSK = inkOf('Dusk');
const CORAL = inkOf('Coral');
const AMBER = inkOf('Amber');
const MINT = inkOf('Mint');
const GRAPHITE = inkOf('Graphite');

// The greys sit quietly beside a deeper ground in the light's own colour.
const EMBER_DEEP = over(EMBER, '#170402', '#5a1405');
const CORAL_DEEP = over(CORAL, '#1c0807', '#5c211d');
const AMBER_DEEP = over(AMBER, '#170d02', '#573506');
const MINT_DEEP = over(MINT, '#03130b', '#0d4a2d');
const BLACK = over(GRAPHITE, '#000000', '#131314');

let turnNext: 1 | -1 = 1;
/** Neighbours turn opposite ways. */
const tile = (
  at: Tile['at'],
  shape: Shape,
  ink: Ink,
  { words, morph, ...light }: Partial<Light> & Pick<Tile, 'words' | 'morph'>,
): Tile => {
  turnNext = turnNext === 1 ? -1 : 1;
  return {
    at,
    spin: turnNext,
    words,
    morph,
    light: {
      ...{ shape, width: 640, height: 640, x: 0, y: 0, tilt: 0, line: 12, blur: 52, soft: 180, halo: 80, grain: 7 },
      ...ink,
      ...light,
      turn: 0,
      transparent: false,
    },
  };
};

const said = (text: string, size: number): Words => ({ text, size });
const label = (text: string): Words => ({ text, size: 1.5, place: 'corner' });

export const BOARDS: Board[] = [
  {
    id: 'shapes',
    name: 'Eight shapes',
    tiles: [
      tile([0, 0, 5, 2], 'pill', CORAL_DEEP, { width: 1600, height: 560, line: 22, blur: 78, soft: 120 }),
      tile([0, 2, 5, 4], 'ring', PLUM, { width: 760, height: 640, line: 18, blur: 54, soft: 190 }),
      tile([0, 6, 3, 3], 'triangle', AMBER_DEEP, { width: 640, height: 570, y: 2, line: 14, blur: 46, soft: 320 }),
      tile([3, 6, 3, 3], 'hexagon', GRAPHITE, { width: 680, height: 610, line: 11, blur: 54, soft: 150 }),
      tile([5, 0, 4, 3], 'squircle', ARCTIC, { width: 700, height: 660, line: 13, blur: 60, soft: 225 }),
      tile([5, 3, 4, 3], 'ring', CORAL, {
        ...{ width: 940, height: 640, line: 11, blur: 44, soft: 180, morph: true },
        words: said('Rim Light', 4.1),
      }),
      tile([6, 6, 3, 3], 'flower', DUSK, { width: 680, height: 680, line: 14, blur: 50, soft: 205 }),
      tile([9, 0, 3, 4], 'diamond', EMBER_DEEP, { width: 680, height: 900, line: 13, blur: 56, soft: 40 }),
      tile([9, 4, 3, 5], 'blob', MINT_DEEP, { width: 720, height: 860, line: 13, blur: 62, soft: 90 }),
    ],
  },
  {
    id: 'ring',
    name: 'Ring',
    tiles: [
      tile([0, 0, 7, 6], 'ring', PLUM, {
        ...{ width: 860, height: 700, tilt: 2, line: 17, blur: 56, soft: 180 },
        words: said('Ring', 9),
      }),
      tile([7, 0, 5, 3], 'ring', over(PLUM, '#0c0204', '#2a0815'), {
        ...{ width: 1600, height: 1300, y: 62, line: 11, blur: 88, soft: 25, tint: 40 },
      }),
      tile([7, 3, 2, 3], 'ring', over(PLUM, '#120306', '#120306'), {
        ...{ width: 560, height: 1000, line: 16, blur: 62, soft: 90 },
      }),
      tile([9, 3, 3, 3], 'ring', flip(PLUM), {
        ...{ width: 1350, height: 1350, x: 50, y: 50, line: 20, blur: 86, soft: 290 },
      }),
      tile([0, 6, 3, 3], 'ring', BLACK, { width: 640, height: 640, line: 8, blur: 50, soft: 215 }),
      tile([3, 6, 4, 3], 'ring', PLUM, { width: 920, height: 520, tilt: -18, line: 9, blur: 105, soft: 150, tint: 34 }),
      tile([7, 6, 5, 3], 'ring', over(PLUM, '#12040a', '#6d1a40'), {
        ...{ width: 1500, height: 420, tilt: -13, line: 13, blur: 64, soft: 88, tint: 30 },
      }),
    ],
  },
  {
    id: 'squircle',
    name: 'Squircle',
    tiles: [
      tile([0, 0, 4, 4], 'squircle', ARCTIC, { width: 640, height: 640, tilt: 45, line: 12, blur: 62, soft: 180 }),
      tile([0, 4, 4, 5], 'squircle', over(ARCTIC, '#01060d', '#06233b'), {
        ...{ width: 1500, height: 1500, x: -50, y: 50, line: 14, blur: 96, soft: 80 },
      }),
      tile([4, 0, 5, 5], 'squircle', ARCTIC, {
        ...{ width: 740, height: 740, line: 14, blur: 58, soft: 225 },
        words: said('Squircle', 6),
      }),
      tile([9, 0, 3, 3], 'squircle', flip(ARCTIC), {
        width: 560,
        height: 560,
        tilt: -12,
        line: 34,
        blur: 46,
        soft: 300,
      }),
      tile([9, 3, 3, 2], 'squircle', BLACK, { width: 1000, height: 560, line: 11, blur: 64, soft: 100 }),
      tile([4, 5, 3, 4], 'squircle', over(ARCTIC, '#020a16', '#020a16'), {
        ...{ width: 560, height: 860, line: 9, blur: 70, soft: 20 },
      }),
      tile([7, 5, 5, 4], 'squircle', over(ARCTIC, '#04172b', '#0f5486'), {
        ...{ width: 1600, height: 1100, y: -50, line: 14, blur: 92, soft: 150, tint: 34 },
      }),
    ],
  },
  {
    id: 'pill',
    name: 'Pill',
    tiles: [
      tile([0, 0, 8, 4], 'pill', CORAL_DEEP, {
        ...{ width: 1440, height: 620, line: 15, blur: 62, soft: 130 },
        words: said('Pill', 9),
      }),
      tile([8, 0, 4, 2], 'pill', CORAL, { width: 1400, height: 520, line: 18, blur: 74, soft: 260 }),
      tile([8, 2, 4, 2], 'pill', over(CORAL, '#40140f', '#170605'), {
        ...{ width: 1500, height: 900, x: 50, line: 16, blur: 90, soft: 200 },
      }),
      tile([0, 4, 4, 5], 'pill', over(CORAL, '#120504', '#2e0f0c'), {
        ...{ width: 420, height: 960, tilt: 24, line: 12, blur: 60, soft: 200 },
      }),
      tile([4, 4, 5, 2], 'pill', over(CORAL, '#0d0403', '#2e0f0c'), {
        ...{ width: 1600, height: 460, line: 14, blur: 78, soft: 82 },
      }),
      tile([9, 4, 3, 2], 'pill', CORAL, {
        width: 1300,
        height: 620,
        x: -28,
        y: 30,
        tilt: -38,
        line: 26,
        blur: 70,
        soft: 30,
      }),
      tile([4, 6, 4, 3], 'pill', BLACK, { width: 960, height: 380, tilt: -28, line: 10, blur: 58, soft: 210 }),
      tile([8, 6, 4, 3], 'pill', CORAL_DEEP, { width: 1500, height: 780, y: 50, line: 12, blur: 84, soft: 330 }),
    ],
  },
  {
    id: 'triangle',
    name: 'Triangle',
    tiles: [
      tile([0, 0, 5, 5], 'triangle', AMBER_DEEP, {
        ...{ width: 860, height: 760, y: -1, line: 14, blur: 48, soft: 320 },
        words: { ...said('Triangle', 4), drop: 4.6 },
      }),
      tile([5, 0, 3, 3], 'triangle', AMBER, { width: 620, height: 540, tilt: 60, line: 12, blur: 48, soft: 200 }),
      tile([8, 0, 4, 3], 'triangle', over(AMBER, '#0e0801', '#2c1a03'), {
        ...{ width: 1500, height: 1300, y: 58, line: 13, blur: 84, soft: 55 },
      }),
      tile([5, 3, 7, 3], 'triangle', over(AMBER, '#5a3806', '#160c02'), {
        ...{ width: 1600, height: 1000, y: 14, line: 12, blur: 96, soft: 265 },
      }),
      tile([0, 5, 3, 4], 'triangle', BLACK, { width: 660, height: 980, line: 10, blur: 58, soft: 135 }),
      tile([3, 5, 2, 4], 'triangle', over(AMBER, '#120a01', '#120a01'), {
        ...{ width: 1300, height: 1140, x: 50, tilt: -90, line: 20, blur: 88, soft: 300 },
      }),
      tile([5, 6, 4, 3], 'triangle', AMBER_DEEP, { width: 700, height: 600, tilt: 28, line: 30, blur: 44, soft: 90 }),
      tile([9, 6, 3, 3], 'triangle', AMBER, { width: 600, height: 520, tilt: -14, line: 6, blur: 66, soft: 225 }),
    ],
  },
  {
    id: 'diamond',
    name: 'Diamond',
    tiles: [
      tile([0, 0, 3, 4], 'diamond', EMBER_DEEP, { width: 620, height: 960, line: 12, blur: 54, soft: 230 }),
      tile([3, 0, 6, 6], 'diamond', over(EMBER, '#1a0502', '#6b1a06'), {
        ...{ width: 860, height: 860, line: 12, blur: 54, soft: 145, tint: 48 },
        words: said('Diamond', 5.4),
      }),
      tile([9, 0, 3, 4], 'diamond', over(EMBER, '#0c0201', '#2b0a03'), {
        ...{ width: 1500, height: 1500, x: 50, line: 14, blur: 94, soft: 300 },
      }),
      tile([0, 4, 3, 5], 'diamond', over(EMBER, '#0c0201', '#2b0a03'), {
        ...{ width: 1350, height: 1600, x: -50, y: 26, line: 14, blur: 92, soft: 45 },
      }),
      tile([9, 4, 3, 5], 'diamond', EMBER_DEEP, { width: 640, height: 640, tilt: 45, line: 24, blur: 50, soft: 180 }),
      tile([3, 6, 3, 3], 'diamond', BLACK, { width: 600, height: 720, line: 9, blur: 54, soft: 320 }),
      tile([6, 6, 3, 3], 'diamond', over(EMBER, '#6b1a06', '#1a0502'), {
        ...{ width: 860, height: 500, line: 13, blur: 56, soft: 100 },
      }),
    ],
  },
  {
    id: 'hexagon',
    name: 'Hexagon',
    tiles: [
      tile([0, 0, 4, 3], 'hexagon', over(GRAPHITE, '#0a0a0a', '#1d1d1f'), {
        ...{ width: 700, height: 620, tilt: 30, line: 26, blur: 46, soft: 40 },
      }),
      tile([4, 0, 4, 3], 'hexagon', BLACK, { width: 1400, height: 1250, y: 60, line: 9, blur: 92, soft: 330 }),
      tile([8, 0, 4, 6], 'hexagon', over(GRAPHITE, '#2f2f32', '#0b0b0c'), {
        ...{ width: 1300, height: 1200, x: 50, line: 15, blur: 86, soft: 225 },
      }),
      tile([0, 3, 5, 6], 'hexagon', GRAPHITE, {
        ...{ width: 800, height: 740, line: 11, blur: 58, soft: 165 },
        words: said('Hexagon', 5),
      }),
      tile([5, 3, 3, 3], 'hexagon', BLACK, { width: 620, height: 560, line: 4, blur: 34, soft: 90 }),
      tile([5, 6, 3, 3], 'hexagon', over(GRAPHITE, '#3a3a3d', '#161617'), {
        ...{ width: 640, height: 590, tilt: -10, line: 14, blur: 96, soft: 280 },
      }),
      tile([8, 6, 4, 3], 'hexagon', GRAPHITE, { width: 1200, height: 520, line: 12, blur: 60, soft: 110 }),
    ],
  },
  {
    id: 'flower',
    name: 'Flower',
    tiles: [
      tile([0, 0, 5, 3], 'flower', over(DUSK, '#0b0a1f', '#241536'), {
        ...{ width: 1600, height: 1600, y: 66, line: 12, blur: 88, soft: 35 },
      }),
      tile([5, 0, 7, 6], 'flower', DUSK, {
        ...{ width: 840, height: 840, line: 14, blur: 52, soft: 205 },
        words: said('Flower', 6.6),
      }),
      tile([0, 3, 2, 3], 'flower', over(DUSK, '#0b0a1f', '#0b0a1f'), {
        ...{ width: 1150, height: 1150, x: -50, line: 22, blur: 80, soft: 110 },
      }),
      tile([2, 3, 3, 3], 'flower', flip(DUSK), { width: 640, height: 640, tilt: 36, line: 13, blur: 56, soft: 20 }),
      tile([0, 6, 4, 3], 'flower', DUSK, { width: 660, height: 660, tilt: 14, line: 32, blur: 48, soft: 250 }),
      tile([4, 6, 4, 3], 'flower', BLACK, { width: 660, height: 660, line: 7, blur: 60, soft: 160 }),
      tile([8, 6, 4, 3], 'flower', over(DUSK, '#1a1233', '#6a3a62'), {
        ...{ width: 1400, height: 1400, x: 38, y: 50, line: 13, blur: 92, soft: 325 },
      }),
    ],
  },
  {
    id: 'blob',
    name: 'Blob',
    tiles: [
      tile([0, 0, 3, 5], 'blob', MINT_DEEP, { width: 700, height: 1060, line: 13, blur: 60, soft: 200 }),
      tile([3, 0, 5, 4], 'blob', over(MINT, '#020c07', '#082a1a'), {
        ...{ width: 1600, height: 1400, y: -58, line: 13, blur: 96, soft: 160 },
      }),
      tile([8, 0, 4, 4], 'blob', MINT, { width: 700, height: 640, tilt: 40, line: 12, blur: 60, soft: 300 }),
      tile([0, 5, 3, 4], 'blob', BLACK, { width: 640, height: 600, tilt: -30, line: 9, blur: 56, soft: 140 }),
      tile([3, 4, 6, 5], 'blob', MINT_DEEP, {
        ...{ width: 900, height: 760, line: 14, blur: 58, soft: 95 },
        words: said('Blob', 7.6),
      }),
      tile([9, 4, 3, 3], 'blob', over(MINT, '#0f5232', '#04160d'), {
        ...{ width: 620, height: 580, tilt: 90, line: 28, blur: 52, soft: 235 },
      }),
      tile([9, 7, 3, 2], 'blob', over(MINT, '#020c07', '#0a3320'), {
        ...{ width: 1500, height: 1300, x: 34, y: 62, line: 15, blur: 86, soft: 330 },
      }),
    ],
  },
  {
    id: 'rims',
    name: 'Rims',
    tiles: [
      tile([0, 0, 6, 6], 'squircle', CORAL, {
        ...{ width: 760, height: 700, line: 14, blur: 56, soft: 135 },
        words: said('Rims', 8),
      }),
      ...(
        [
          [[6, 0, 3, 3], 'Line 2', { line: 2, blur: 24, halo: 60 }],
          [[9, 0, 3, 3], 'Line 60', { line: 60, blur: 40, halo: 80 }],
          [[6, 3, 3, 3], 'Blur 0', { line: 12, blur: 0, halo: 80 }],
          [[9, 3, 3, 3], 'Blur 80', { line: 12, blur: 80, halo: 80 }],
          [[0, 6, 3, 3], 'Halo 0', { line: 12, blur: 50, halo: 0, tint: 0 }],
          [[3, 6, 3, 3], 'Halo 100', { line: 12, blur: 50, halo: 100 }],
          [[6, 6, 3, 3], 'Tint 100', { line: 14, blur: 56, halo: 60, tint: 100 }],
          [[9, 6, 3, 3], 'Grain 12', { line: 14, blur: 56, halo: 90, grain: 12 }],
        ] as [Tile['at'], string, Partial<Light>][]
      ).map(([at, text, light]) =>
        tile(at, 'squircle', CORAL, { width: 580, height: 580, y: -5, soft: 135, ...light, words: label(text) }),
      ),
    ],
  },
  {
    id: 'soft-side',
    name: 'Soft side',
    tiles: [
      ...(
        [
          [0, 0],
          [3, 0],
          [6, 0],
          [9, 0],
          [9, 3],
          [9, 6],
          [6, 6],
          [3, 6],
          [0, 6],
          [0, 3],
        ] as const
      ).map(([x, y], i) => ({
        ...tile([x, y, 3, 3], 'ring', over(GRAPHITE, '#050505', '#19191b'), {
          ...{ width: 560, height: 560, line: 9, blur: 62, soft: (306 + i * 36) % 360, halo: 45 },
        }),
        spin: 1 as const,
      })),
      tile([3, 3, 6, 3], 'ring', GRAPHITE, {
        ...{ width: 1300, height: 700, line: 10, blur: 58, soft: 180, halo: 45 },
        words: said('Soft side', 5),
      }),
    ],
  },
  {
    id: 'horizons',
    name: 'Horizons',
    tiles: [
      tile([0, 0, 5, 3], 'ring', EMBER, { width: 1600, height: 1200, y: 60, line: 9, blur: 90, soft: 0 }),
      tile([5, 0, 3, 5], 'ring', PLUM, {
        width: 1600,
        height: 1600,
        x: 50,
        y: -12,
        line: 14,
        blur: 92,
        soft: 245,
        tint: 40,
      }),
      tile([8, 0, 4, 3], 'ring', ARCTIC, {
        width: 1600,
        height: 1250,
        y: -62,
        line: 11,
        blur: 88,
        soft: 150,
        tint: 40,
      }),
      tile([0, 3, 5, 3], 'ring', MINT_DEEP, { width: 1600, height: 1600, x: -50, line: 12, blur: 92, soft: 60 }),
      tile([8, 3, 4, 3], 'ring', AMBER_DEEP, {
        width: 1500,
        height: 1500,
        x: 50,
        y: 50,
        line: 12,
        blur: 90,
        soft: 340,
      }),
      tile([5, 5, 3, 4], 'ring', BLACK, { width: 1600, height: 1500, y: 58, line: 9, blur: 84, soft: 325 }),
      tile([0, 6, 5, 3], 'ring', DUSK, { width: 1600, height: 1300, y: -60, line: 12, blur: 92, soft: 215 }),
      tile([8, 6, 4, 3], 'ring', CORAL_DEEP, { width: 1600, height: 1250, y: 62, line: 11, blur: 88, soft: 30 }),
    ],
  },
  ...(
    [
      {
        id: 'one-ring',
        name: 'One ring, nine windows',
        whole: {
          shape: 'ring',
          width: 1080,
          height: 840,
          tilt: -8,
          line: 15,
          blur: 62,
          soft: 165,
          ...EMBER_DEEP,
          tint: 50,
        },
        cells: [[0, 0, 4, 2], [4, 0, 5, 3], [9, 0, 3, 4], [0, 2, 4, 4], [4, 3, 5, 3], [0, 6, 3, 3], [3, 6, 4, 3], [7, 6, 2, 3], [9, 4, 3, 5]], // prettier-ignore
      },
      {
        id: 'one-flower',
        name: 'One flower, nine windows',
        whole: { shape: 'flower', width: 860, height: 860, tilt: 12, line: 15, blur: 54, soft: 225, ...DUSK, tint: 46 },
        cells: [[0, 0, 3, 5], [3, 0, 6, 2], [9, 0, 3, 3], [3, 2, 3, 4], [6, 2, 3, 5], [9, 3, 3, 6], [0, 5, 3, 4], [3, 6, 3, 3], [6, 7, 3, 2]], // prettier-ignore
      },
    ] as { id: string; name: string; whole: Partial<Light>; cells: Tile['at'][] }[]
  ).map(({ id, name, whole, cells }) => {
    const { light } = tile([0, 0, COLUMNS, ROWS], whole.shape!, GRAPHITE, whole);
    return { id, name, whole: light, tiles: cells.map((at) => ({ at, light, spin: 1 as const })) };
  }),
  {
    id: 'in-use',
    name: 'In use',
    tiles: [
      tile([0, 0, 7, 5], 'ring', CORAL, {
        ...{ width: 1600, height: 1050, y: 71, line: 9, blur: 70, soft: 40 },
        words: {
          text: 'Built for the night shift',
          size: 3.6,
          note: 'Your agents work. You sleep.',
          button: 'Start free',
          drop: -5,
        },
      }),
      tile([7, 0, 5, 3], 'pill', ARCTIC, {
        ...{ width: 1300, height: 540, line: 13, blur: 50, soft: 100 },
        words: { icon: 'voice', text: 'Listening', size: 2 },
      }),
      tile([7, 3, 2, 2], 'squircle', over(GRAPHITE, '#000000', '#000000'), {
        ...{ width: 560, height: 560, line: 16, blur: 58, soft: 160, halo: 50 },
        words: { icon: 'mark' },
      }),
      tile([9, 3, 3, 6], 'ring', over(PLUM, '#0f0306', '#5a1534'), {
        ...{ width: 1600, height: 1500, y: 57, line: 12, blur: 90, soft: 330, tint: 34 },
        words: { text: '9:41', size: 6, note: 'Monday 21 December', drop: -13 },
      }),
      tile([0, 5, 3, 4], 'ring', MINT, {
        ...{ width: 740, height: 740, line: 14, blur: 50, soft: 215 },
        words: { text: '24:10', size: 3, note: 'Focus' },
      }),
      tile([3, 5, 4, 4], 'hexagon', DUSK, {
        ...{ width: 900, height: 840, line: 11, blur: 50, soft: 200 },
        words: { text: 'Welcome back', size: 2.2, button: 'Continue' },
      }),
      tile([7, 5, 2, 4], 'triangle', AMBER_DEEP, {
        ...{ width: 640, height: 560, tilt: 90, x: 2, line: 20, blur: 60, soft: 300 },
        words: { icon: 'play' },
      }),
    ],
  },
];

/** Shapes with room for words inside. */
const ROOMY: Shape[] = ['ring', 'squircle', 'hexagon', 'pill'];

/** The shape a growing tile shows at this moment, the one before it, and how far it has come. */
export function grown(seconds: number) {
  const HOLD = 3;
  const GROW = 1.1;
  const at = Math.floor(seconds / HOLD);
  const into = seconds - at * HOLD;
  return {
    shape: ROOMY[at % ROOMY.length],
    from: ROOMY[(at + ROOMY.length - 1) % ROOMY.length],
    part: seconds < HOLD ? 1 : Math.min(1, into / GROW),
  };
}
