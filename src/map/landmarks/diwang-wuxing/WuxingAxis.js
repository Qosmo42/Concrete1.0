// 游戏路网中山东路、培新路与五星街的共同路口，+s 向巷内，+u 向东侧。
export const FOOD_CROSSING = [-296.6, 124.8];
const length = Math.hypot(10.5, 45.0);
export const cos = 45.0 / length,
  sin = 10.5 / length;
export const yaw = Math.atan2(sin, cos);
export function foodEntrancePoint(u, s, h = 0) {
  return [FOOD_CROSSING[0] + cos * u - sin * s, h, FOOD_CROSSING[1] - sin * u - cos * s];
}

export const FOOD_STALLS = [
  [6, 2],
  [9, 23],
  [16, 2],
  [6, 16],
].map(([start, end], style) => {
  const sign = style >= 2 ? 1 : -1,
    station = style % 2 ? 21.8 : 14.08;
  const [x, , z] = foodEntrancePoint(sign * 3.13, station);
  const [vendorX, , vendorZ] = foodEntrancePoint(sign * 4.16, style === 0 ? station - 0.18 : station);
  return { x, z, vendorX, vendorZ, start, end, style, station, yaw: yaw - (sign * Math.PI) / 2 };
});
