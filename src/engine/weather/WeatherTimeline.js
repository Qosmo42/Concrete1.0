// DOM/Three-free. The server, game, and director evaluate the same continuous timeline.
// One unit of cover is the most the surface can reflect. The order is also the GLSL vec4 order.
export const SNOW_SURFACES = Object.freeze(['road', 'roof', 'crown', 'grass']);
export const TRANSITION_MS = 6000;
const defs = [
  // id, label, normal rotation weight, rain, cloud, wetness, valley mist, rainbow, snow, wind m/s
  ['clear', '晴朗', 44, 0, 0.08, 0, 0, 0, 0, 0],
  ['cloudy', '多云', 16, 0, 0.58, 0.08, 0, 0, 0, 0],
  ['morning_mist', '柳江晨雾', 12, 0, 0.26, 0.22, 1, 0, 0, 0],
  ['light_rain', '小雨', 11, 0.58, 0.8, 0.85, 0, 0, 0, 0],
  ['heavy_rain', '阵雨', 7, 1, 0.96, 1, 0, 0, 0, 0],
  ['rainbow', '雨后彩虹', 10, 0, 0.34, 0.72, 0, 1, 0, 0],
  ['light_snow', '小雪', 0, 0, 0.57, 0, 0, 0, 0.32, 0.78],
  ['heavy_snow', '大雪', 0, 0, 0.84, 0, 0, 0, 0.82, 1.95],
  ['snowstorm', '风雪', 0, 0, 0.96, 0, 0, 0, 1, 4.95],
];
export const WEATHER_PRESETS = Object.freeze(
  Object.fromEntries(
    defs.map(
      ([
        id,
        label,
        weight,
        rainIntensity,
        cloudCover,
        wetness,
        mistIntensity,
        rainbowIntensity,
        snowIntensity,
        windSpeed,
      ]) => [
        id,
        Object.freeze({
          id,
          label,
          weight,
          rainIntensity,
          cloudCover,
          wetness,
          mistIntensity,
          rainbowIntensity,
          snowIntensity,
          windSpeed,
          taxiSurgeMultiplier: rainIntensity > 0 ? 1.5 : 1,
        }),
      ]
    )
  )
);
export const WEATHER_ORDER = Object.freeze(Object.keys(WEATHER_PRESETS));
export const NATURAL_WEATHER = Object.freeze(WEATHER_ORDER.filter((id) => WEATHER_PRESETS[id].weight > 0));
export const isSnow = (id) => WEATHER_ORDER.includes(id) && WEATHER_PRESETS[id].snowIntensity > 0;
const amounts = {
  light_snow: [0.085, 0.35, 0.22, 0.41],
  heavy_snow: [0.28, 0.76, 0.53, 0.86],
  snowstorm: [0.34, 0.83, 0.59, 0.91],
};
const rise = [310, 284, 218, 252];
const melt = [120, 300, 222, 360];
const delay = [28, 10, 5, 4];
const skyKeys = ['rainIntensity', 'cloudCover', 'wetness', 'mistIntensity', 'rainbowIntensity', 'snowIntensity'];
const saturate = (x) => Math.min(1, Math.max(0, x));
const ease = (t) => t * t * (3 - 2 * t);
export const blankWeather = () => ({
  snowCover: [0, 0, 0, 0],
  thawWetness: 0,
  windX: 0,
  windZ: 0,
  driftX: 0,
  driftZ: 0,
});

export function isWeatherLine(line) {
  const vector = (v, n, max = 1) =>
    Array.isArray(v) && v.length === n && v.every((t) => Number.isFinite(t) && t >= 0 && t <= max);
  return (
    !!line &&
    line.v === 1 &&
    WEATHER_ORDER.includes(line.id) &&
    Number.isSafeInteger(line.rev) &&
    line.rev >= 0 &&
    Number.isSafeInteger(line.at) &&
    line.at >= 0 &&
    Number.isInteger(line.ms) &&
    line.ms >= 0 &&
    line.ms <= 60000 &&
    Number.isInteger(line.seed) &&
    line.seed >= 0 &&
    line.seed <= 0xffffffff &&
    vector(line.from, 6) &&
    vector(line.cover, 4) &&
    typeof line.clearSnow === 'boolean' &&
    Number.isFinite(line.wet) &&
    line.wet >= 0 &&
    line.wet <= 1 &&
    Number.isFinite(line.speed) &&
    line.speed >= 0 &&
    line.speed <= 8 &&
    Number.isFinite(line.deg) &&
    line.deg >= 0 &&
    line.deg < 360 &&
    Number.isFinite(line.meltRate) &&
    line.meltRate >= 0.25 &&
    line.meltRate <= 6 &&
    [line.wx, line.wz, line.dx, line.dz].every((v) => Number.isFinite(v) && Math.abs(v) < 1e7)
  );
}

// Capture the preceding segment exactly once. A time change / heartbeat must not restart it.
export function beginWeather(previous, id, at, options = {}) {
  if (!WEATHER_ORDER.includes(id)) throw new RangeError('无效天气');
  at = Math.max(0, Math.floor(at));
  const preset = WEATHER_PRESETS[id];
  const old = previous ? sampleWeather(previous, at) : { ...blankWeather(), ...preset };
  const seed = (options.seed ?? previous?.seed ?? 49719) >>> 0;
  const deg = options.deg ?? previous?.deg ?? 65 + (seed % 42);
  const speed = isSnow(id) ? (options.speed ?? preset.windSpeed) : 0;
  return {
    v: 1,
    rev: options.rev ?? (previous?.rev ?? 0) + 1,
    id,
    at,
    seed,
    deg,
    speed,
    ms: !previous || options.immediate ? 0 : TRANSITION_MS,
    from: skyKeys.map((k) => old[k]),
    cover: old.snowCover.slice(),
    wet: old.thawWetness,
    // Wind direction describes the direction of travel, clockwise from map north (-Z).
    wx: old.baseWindX || 0,
    wz: old.baseWindZ || 0,
    dx: old.driftX % 4096,
    dz: old.driftZ % 4096,
    clearSnow: !!options.clearSnow,
    meltRate: preset.rainIntensity
      ? 2.9
      : (id === 'clear' || id === 'rainbow' ? 1 : 0.83) * (options.night ? 0.67 : 1),
  };
}

export function sampleWeather(line, now, out = blankWeather()) {
  const preset = WEATHER_PRESETS[line.id];
  const age = Math.max(0, (now - line.at) / 1000);
  const transition = line.ms / 1000;
  const u = transition > 0 ? saturate(age / transition) : 1;
  const blend = ease(u);
  for (let i = 0; i < skyKeys.length; i++) {
    const k = skyKeys[i];
    out[k] = blend === 1 ? preset[k] : line.from[i] + (preset[k] - line.from[i]) * blend;
  }
  out.id = line.id;
  out.age = age;
  out.seed = line.seed;
  out.transition = blend;
  const targets = amounts[line.id];
  // Clearing is independent of the old rain wetness and of the driver's grip.
  let water = 0,
    residue = 0;
  for (let i = 0; i < 4; i++) {
    const base = line.cover[i];
    let x = 0;
    if (targets) {
      // A change to lighter snow slows deposition without bleaching away last night's snow.
      const seconds = rise[i] * (0.82 / preset.snowIntensity);
      const p = saturate((age - (base > 0 ? 0 : delay[i])) / seconds);
      const add = targets[i] * p * (1.58 - 0.58 * p);
      x = Math.max(base, Math.min(targets[i], base + add));
    } else if (base > 0) {
      const duration = line.clearSnow
        ? 4
        : (melt[i] * Math.max(0.2, base / amounts.heavy_snow[i])) / line.meltRate;
      const t = saturate(age / duration);
      x = base * (1 - ease(t));
      if (i === 0 && !line.clearSnow) {
        water = base * 1.9 * ease(saturate(t * 2.2)) * (1 - ease(saturate((age - duration) / 80)));
      }
    }
    out.snowCover[i] = x;
    residue = Math.max(residue, x);
  }
  out.thawWetness = Math.max(water, line.wet * (1 - ease(saturate(age / (line.clearSnow ? 4 : 80)))));
  out.residue = residue;
  out.active = out.snowIntensity > 0 || residue > 0 || out.thawWetness > 0;

  // Integrate smoothstep velocity analytically. Changing wind never multiplies a new
  // heading by the entire age of the storm, even after reconnect or tab suspension.
  const rad = (line.deg * Math.PI) / 180,
    vx = Math.sin(rad) * line.speed,
    vz = -Math.cos(rad) * line.speed;
  const dt = transition * u * u * u * (1 - 0.5 * u) + Math.max(0, age - transition);
  out.baseWindX = line.wx + (vx - line.wx) * blend;
  out.baseWindZ = line.wz + (vz - line.wz) * blend;
  out.driftX = line.dx + line.wx * age + (vx - line.wx) * dt;
  out.driftZ = line.dz + line.wz * age + (vz - line.wz) * dt;
  const bx = out.baseWindX,
    bz = out.baseWindZ;
  if (!bx && !bz) {
    out.windSpeed = out.windX = out.windZ = out.waveX = out.waveZ = 0;
    return out;
  }
  const phase = now * 0.001 + (line.seed % 379);
  // Bound the sum of the along-wind and cross-wind terms to 8 m/s even with manual wind.
  const storm = saturate((out.snowIntensity - 0.62) / 0.38);
  const speed = Math.hypot(bx, bz);
  const room = Math.max(0, (8 - speed) / speed);
  const gust = Math.min(0.32 + 0.34 * storm, 0.83 * room);
  const lateral = Math.min(1, 1.4 * room);
  const cross = lateral * (0.22 * Math.cos(phase * 0.37) + 0.14 * Math.cos(phase * 0.81));
  const slope = gust * (0.68 * Math.cos(phase * 0.59) + 0.32 * Math.cos(phase * 1.19));
  const side = lateral * ((0.22 / 0.37) * Math.sin(phase * 0.37) + (0.14 / 0.81) * Math.sin(phase * 0.81));
  const along = gust * ((0.68 / 0.59) * Math.sin(phase * 0.59) + (0.32 / 1.19) * Math.sin(phase * 1.19));
  out.windX = bx * (1 + slope) - bz * cross;
  out.windZ = bz * (1 + slope) + bx * cross;
  out.waveX = bx * along - bz * side;
  out.waveZ = bz * along + bx * side;
  out.windSpeed = Math.hypot(out.windX, out.windZ);
  return out;
}
