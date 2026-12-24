import { DEFAULT_LIGHT, SHAPES, type Light } from './rim-light';

/** Every number setting, with the room it may move in. The order is the order in a link, so only ever add to the end. */
export const RANGES = {
  width: [200, 1600, 2],
  height: [200, 1600, 2],
  y: [-75, 75, 0.5],
  tilt: [-180, 180, 1],
  line: [2, 60, 1],
  blur: [0, 140, 1],
  soft: [0, 360, 1],
  halo: [0, 100, 1],
  tint: [0, 100, 1],
  grain: [0, 12, 0.5],
  turn: [0, 60, 1],
  x: [-75, 75, 0.5],
} as const satisfies Partial<Record<keyof Light, readonly [number, number, number]>>;

export const COLOURS = ['top', 'bottom', 'glow', 'rim'] as const;
const NUMBERS = Object.keys(RANGES) as (keyof typeof RANGES)[];

/** What a link ends in when the light has no background. */
export const CLEAR = 'clear';

export const pack = (g: Light) =>
  [
    g.shape,
    ...COLOURS.map((key) => g[key].slice(1)),
    ...NUMBERS.map((key) => g[key]),
    ...(g.transparent ? [CLEAR] : []),
  ].join('_');

/** Reads a link's settings. Anything missing or out of range falls back, so a broken link still opens. */
export function unpack(text: string | null): Light | null {
  if (!text) return null;
  const [shape, ...parts] = text.split('_');
  const light = { ...DEFAULT_LIGHT };
  light.shape = SHAPES.find((one) => one === shape) ?? light.shape;
  COLOURS.forEach((key, i) => {
    const value = parts[i]?.toLowerCase();
    if (value && /^[0-9a-f]{6}$/.test(value)) light[key] = `#${value}`;
  });
  light.transparent = parts[COLOURS.length + NUMBERS.length] === CLEAR;
  const old = parts.length < COLOURS.length + NUMBERS.length;
  NUMBERS.forEach((key, i) => {
    const text = parts[COLOURS.length + i];
    // Links from before `x` gave `y` in thousandths of the frame's short side.
    const value = key === 'y' && old ? Number(text) / 10 : Number(text);
    const [low, high] = RANGES[key];
    if (text && Number.isFinite(value)) light[key] = Math.min(high, Math.max(low, value));
  });
  return light;
}
