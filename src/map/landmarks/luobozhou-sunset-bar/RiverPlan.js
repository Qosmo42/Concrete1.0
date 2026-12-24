// Shared by geometry, district lookup and minimap. Does not load any renderer.
export const MOON_SPINE = Object.freeze(
  [
    [57.62, -68.04],
    [55.71, -70.88],
    [51.1, -75.39],
    [43.9, -78.5],
    [36, -79.35],
    [31.8, -79.35],
    [25.6, -79.35],
  ].map(Object.freeze)
);

export const VILLA_SPECS = Object.freeze([
  Object.freeze({
    no: '01',
    name: '紫荆水榭',
    en: 'BAUHINIA WATER VILLA',
    x: 53.5,
    z: 3.5,
    yaw: -0.42,
    branchFrom: Object.freeze([48.5, 1.5]),
    theme: '花房',
  }),
  Object.freeze({
    no: '02',
    name: '琥珀潮汐阁',
    en: 'AMBER TIDE VILLA',
    x: 63.5,
    z: -11.0,
    yaw: -0.25,
    branchFrom: Object.freeze([50.5, -13.8]),
    theme: '茶席',
  }),
  Object.freeze({
    no: '03',
    name: '珊瑚落日居',
    en: 'CORAL SUNSET CROWN',
    x: 69.5,
    z: -27.5,
    yaw: 0.0,
    branchFrom: Object.freeze([57.8, -27.0]),
    theme: '落日天台',
  }),
  Object.freeze({
    no: '04',
    name: '翡翠星澜墅',
    en: 'JADE STARLIGHT VILLA',
    x: 65.5,
    z: -45.5,
    yaw: 0.18,
    branchFrom: Object.freeze([55.0, -44.0]),
    theme: '江上琴室',
  }),
  Object.freeze({
    no: '05',
    name: '流金海湾亭',
    en: 'GOLDEN COVE VILLA',
    x: 63.8,
    z: -56.8,
    yaw: 0.0,
    branchFrom: Object.freeze([52.6, -56.5]),
    theme: '陶艺小馆',
  }),
  Object.freeze({
    no: '06',
    name: '星海灯影阁',
    en: 'STARLIGHT LANTERN VILLA',
    x: 66.0,
    z: -68.0,
    yaw: -0.15,
    branchFrom: Object.freeze([58.0, -66.5]),
    theme: '观星台',
  }),
]);

// S 型 65m 主水上栈道骨架点（从东岸登陆坡道 +37.5, -12.0 优雅蜿蜒至北礁 +58.0, -66.5）
export const MAIN_JETTY_SPINE = Object.freeze([
  Object.freeze([37.5, -12.0]),
  Object.freeze([44.0, -11.5]),
  Object.freeze([50.5, -13.8]),
  Object.freeze([55.2, -19.5]),
  Object.freeze([57.8, -27.0]),
  Object.freeze([57.6, -35.5]),
  Object.freeze([55.0, -44.0]),
  Object.freeze([52.0, -52.5]),
  Object.freeze([52.6, -56.5]),
  Object.freeze([53.2, -60.5]),
  Object.freeze([58.0, -66.5]),
]);

export const SOUTH_SPUR_SPINE = Object.freeze([
  Object.freeze([44.0, -11.5]),
  Object.freeze([46.8, -5.2]),
  Object.freeze([48.5, 1.5]),
]);

export const houseAxis = (s, d) => [s.x + d * Math.cos(s.yaw), s.z - d * Math.sin(s.yaw)];
export const OUTER_SPINE = Object.freeze(VILLA_SPECS.map((s) => Object.freeze(houseAxis(s, 9.6))));
export const RIVER_ROUTES = [
  { points: [[30, -12], ...MAIN_JETTY_SPINE], width: 3.2 },
  { points: SOUTH_SPUR_SPINE, width: 3 },
  { points: [MAIN_JETTY_SPINE[MAIN_JETTY_SPINE.length - 1], ...MOON_SPINE], width: 3.73 },
  { points: OUTER_SPINE, width: 2.98 },
  { points: [OUTER_SPINE[2], [83.75, -27.5]], width: 3.1 },
  ...VILLA_SPECS.map((s, j) => ({ points: [s.branchFrom, [s.x, s.z], OUTER_SPINE[j]], width: 2.4 })),
];

export function waterHouseAt(x, z) {
  if (x < 46 || x > 76 || z < -77 || z > 10) return null;
  for (const s of VILLA_SPECS) {
    const dx = x - s.x,
      dz = z - s.z,
      c = Math.cos(s.yaw),
      t = Math.sin(s.yaw);
    const u = dx * c - dz * t,
      v = dx * t + dz * c;
    if (Math.abs(u) < 4.26 && Math.abs(v) < 3.77) return s;
    if (
      (s.no === '03' || s.no === '06') &&
      u > -6.62 &&
      u < 4.24 &&
      Math.abs(v - (s.no === '03' ? 4.3 : -4.3)) < 1.94
    )
      return s;
  }
  return null;
}

// The atlas recognises the actual connected decks. Water on either side
// stays part of the Liujiang instead of being included in a giant box.
export function onRiverwalk(x, z) {
  if (x < 30 || x > 89 || z < -82 || z > 10) return false;
  if (waterHouseAt(x, z) || (x - 83.75) ** 2 + (z + 27.5) ** 2 < 4.55 ** 2) return true;
  for (const { points, width } of RIVER_ROUTES) {
    for (let j = 1; j < points.length; j++) {
      const [ax, az] = points[j - 1],
        u = points[j][0] - ax,
        v = points[j][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * u + (z - az) * v) / (u * u + v * v)));
      if ((x - ax - u * t) ** 2 + (z - az - v * t) ** 2 < (width / 2 + 0.76) ** 2) return true;
    }
  }
  return false;
}
