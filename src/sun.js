// Time of day → sun position and lighting levels. Pure maths, no three.js,
// so it is unit-tested and shared by the 3D page and the CI renderer.

export const GOLDEN_HOUR = 17.25;
export const NIGHT = 22.5;
const MAX_ELEVATION = 62; // degrees at solar noon (a mid-latitude summer-ish sun)

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Wrap any hour into [0, 24). */
export function wrapHour(h) {
  const n = Number(h);
  if (!Number.isFinite(n)) return GOLDEN_HOUR;
  return ((n % 24) + 24) % 24;
}

/**
 * Sun for an hour of the day. Sunrise 06:00, noon 12:00, sunset 18:00.
 * Returns elevation/azimuth in degrees, a unit direction (y up; the sun rises
 * in +x… sets in −x, passing south of the city at −z), and lighting factors.
 */
export function sunAt(hour) {
  const h = wrapHour(hour);
  const dayPhase = (h - 6) / 12; // 0 at sunrise, 1 at sunset
  const elevation = MAX_ELEVATION * Math.sin(Math.PI * dayPhase); // negative at night
  const azimuth = 90 - 180 * dayPhase; // 90° (east) → −90° (west)
  const el = (elevation * Math.PI) / 180; const az = (azimuth * Math.PI) / 180;
  const dir = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az) * 0.6 - 0.4 * Math.cos(el)];
  const len = Math.hypot(...dir);
  const night = smoothstep(4, -6, elevation); // 0 in daylight, 1 at night
  const golden = smoothstep(25, 6, elevation) * (1 - night); // warm light near the horizon
  return {
    hour: h,
    elevation,
    azimuth,
    dir: dir.map((v) => v / len),
    night,
    golden,
    sunIntensity: 3.2 * Math.max(0, Math.sin(el)) ** 0.55 * (1 - night),
  };
}
