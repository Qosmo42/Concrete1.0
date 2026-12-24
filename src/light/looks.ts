import { DEFAULT_LIGHT, SHAPES, type Light } from './rim-light';

export type Look = { name: string; light: Light };

const look = (name: string, light: Partial<Light>): Look => ({ name, light: { ...DEFAULT_LIGHT, tilt: 0, ...light } });

export const LOOKS: Look[] = [
  { name: 'Plum', light: DEFAULT_LIGHT },
  look('Arctic', {
    ...{ shape: 'squircle', width: 620, height: 620, line: 12, blur: 62, soft: 225, halo: 80, tint: 22 },
    ...{ top: '#020a16', bottom: '#0b3a5e', glow: '#1f8fe0', rim: '#f0faff' },
  }),
  look('Ember', {
    ...{ width: 1500, height: 1100, y: 48, line: 8, blur: 84, soft: 0, halo: 90, tint: 58, grain: 8 },
    ...{ top: '#140403', bottom: '#050101', glow: '#f0480e', rim: '#fff0dc' },
  }),
  look('Dusk', {
    ...{ shape: 'flower', width: 700, height: 700, line: 14, blur: 50, soft: 205, halo: 85, tint: 40 },
    ...{ top: '#0b0a1f', bottom: '#4b2a5e', glow: '#ff7a59', rim: '#fff1e6' },
  }),
  // Agent Parts' greys and its three accents.
  look('Coral', {
    ...{ shape: 'pill', width: 880, height: 380, line: 12, blur: 56, soft: 160, halo: 80, tint: 72 },
    ...{ top: '#121212', bottom: '#1b1b1b', glow: '#ff8a7e', rim: '#f2f2f2' },
  }),
  look('Amber', {
    ...{ shape: 'triangle', width: 660, height: 580, line: 14, blur: 46, soft: 320, halo: 75, tint: 72 },
    ...{ top: '#1b1b1b', bottom: '#121212', glow: '#f5b544', rim: '#f2f2f2' },
  }),
  look('Mint', {
    ...{ shape: 'blob', width: 700, height: 640, line: 12, blur: 60, soft: 90, halo: 70, tint: 72 },
    ...{ top: '#121212', bottom: '#1b1b1b', glow: '#6ee7a0', rim: '#f2f2f2' },
  }),
  look('Graphite', {
    ...{ shape: 'hexagon', width: 700, height: 640, line: 10, blur: 58, soft: 160, halo: 40, tint: 20, grain: 9 },
    ...{ top: '#0c0c0c', bottom: '#2c2c2e', glow: '#8d8f98', rim: '#ffffff' },
  }),
];

const between = (low: number, high: number) => Math.round(low + Math.random() * (high - low));

const hsl = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const part = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
};

/** Height over width, from flattest to tallest, that still looks right. */
const BUILD: Record<Light['shape'], [number, number]> = {
  ring: [0.65, 1.2],
  squircle: [0.7, 1.15],
  pill: [0.4, 0.62],
  triangle: [0.82, 0.96],
  diamond: [0.85, 1.25],
  hexagon: [0.8, 1],
  flower: [0.95, 1.05],
  blob: [0.8, 1.1],
};

/** Another shape at this width, its height kept where it suits that shape. A pill as tall as it is wide is only a circle. */
export function reshape(from: Light, shape: Light['shape']): Partial<Light> {
  const [flat, tall] = BUILD[shape];
  const height = Math.min(from.width * tall, Math.max(from.width * flat, from.height));
  return { shape, height: Math.round(height / 2) * 2 };
}

/** Places on the frame's border, and which way the part that shows faces, in CSS degrees. */
const BORDERS = [
  { x: 0, y: 50, faces: 0 },
  { x: 0, y: -50, faces: 180 },
  { x: 50, y: 0, faces: 270 },
  { x: -50, y: 0, faces: 90 },
  { x: 50, y: 50, faces: 315 },
  { x: -50, y: 50, faces: 45 },
];

/** A new light that still looks right: another shape, one hue for the ground, a neighbour for the halo, a near-white line. */
export function shuffle(from: Light): Light {
  const others = SHAPES.filter((shape) => shape !== from.shape);
  const shape = others[Math.floor(Math.random() * others.length)];
  const [flat, tall] = BUILD[shape];
  const place = Math.random() < 0.4 ? BORDERS[Math.floor(Math.random() * BORDERS.length)] : null;
  // On a border only a part of it shows, so it is bigger there.
  const scale = place ? 1.7 : 1;
  const width = Math.round((shape === 'pill' ? between(700, 960) : between(560, 800)) * scale);
  const hue = between(0, 359);
  const lit = (hue + between(-32, 32) + 360) % 360;
  const flip = Math.random() < 0.3;
  const dark = hsl(hue, 0.7, between(3, 6) / 100);
  const deep = hsl((hue + between(-14, 14) + 360) % 360, between(45, 70) / 100, between(12, 23) / 100);
  return {
    shape,
    width,
    height: Math.min(780 * scale, Math.round(width * (flat + Math.random() * (tall - flat)))),
    x: place?.x ?? 0,
    y: place?.y ?? 0,
    tilt: between(-24, 24),
    line: between(8, 26),
    blur: between(38, 80),
    // The part that shows runs from crisp to soft.
    soft: place ? (place.faces + (Math.random() < 0.5 ? -1 : 1) * between(35, 85) + 360) % 360 : between(0, 359),
    halo: between(55, 95),
    tint: between(12, 75),
    grain: between(5, 10),
    top: flip ? deep : dark,
    bottom: flip ? dark : deep,
    glow: hsl(lit, between(72, 92) / 100, between(50, 62) / 100),
    rim: hsl(lit, 1, 0.97),
    turn: from.turn,
    transparent: from.transparent,
  };
}

const mixHex = (a: string, b: string, t: number) =>
  `#${[1, 3, 5]
    .map((i) => {
      const from = parseInt(a.slice(i, i + 2), 16);
      return Math.round(from + (parseInt(b.slice(i, i + 2), 16) - from) * t)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;

/** From one angle to another the short way round, in degrees. */
const shortWay = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/** Part of the way from one light to another. The shape itself is left to the component, which grows one out of the other. */
export function blend(a: Light, b: Light, t: number): Light {
  const mix = { ...b };
  for (const key of ['width', 'height', 'x', 'y', 'line', 'blur', 'halo', 'tint', 'grain'] as const)
    mix[key] = a[key] + (b[key] - a[key]) * t;
  for (const key of ['top', 'bottom', 'glow', 'rim'] as const) mix[key] = mixHex(a[key], b[key], t);
  for (const key of ['tilt', 'soft'] as const) mix[key] = a[key] + shortWay(a[key], b[key]) * t;
  return mix;
}
