// 柳东两处地标采用独立缩景。局部原点只用于联机同步，不代表实测地理坐标。
// 实测底座之外的空白格单独围合。保留两地之间的空隙，禁止沿虚构的路网穿越。
export const LD_X = 4200,
  LD_Z = 4200,
  LD_Y = 2;
export const LD_BOUNDS = Object.freeze({
  minBoundX: LD_X - 170,
  maxBoundX: LD_X + 170,
  minBoundZ: LD_Z - 116,
  maxBoundZ: LD_Z + 116,
});
export const EXPO_X = -51,
  EXPO_Z = 154;
export const LIB_X = 110;
export const LD_ARRIVAL = Object.freeze({ x: LD_X + EXPO_X, z: LD_Z + 93, y: LD_Y, yaw: Math.PI });
export const LD_STOP = Object.freeze({ x: LD_X + EXPO_X - 5.5, z: LD_Z + 94, y: LD_Y });
export const LD_KEYS = Object.freeze({ x: LD_X + EXPO_X, z: LD_Z + 65, y: LD_Y });
export const LD_BOOK = Object.freeze({ x: LD_X + 114.2, z: LD_Z - 28, y: LD_Y });

export function inLiudong(x, z, pad = 0) {
  return (
    z >= LD_BOUNDS.minBoundZ - pad &&
    z <= LD_BOUNDS.maxBoundZ + pad &&
    x >= LD_BOUNDS.minBoundX - pad &&
    x <= LD_BOUNDS.maxBoundX + pad
  );
}

const sat = (v) => Math.max(0, Math.min(1, v));
// 两道弧形台地，平坡面和东西侧缓坡共用渲染、行走、接地及载具采样。
export function plazaY(u, v) {
  const a = Math.abs(u - EXPO_X);
  if (a >= 94) return LD_Y;
  const r = Math.hypot(a, EXPO_Z - v);
  return LD_Y + 0.62 * (sat((r - 108) / 4) + sat((r - 139) / 4)) * sat((94 - a) / 15);
}

export function liudongPlace(x, z) {
  if (!inLiudong(x, z)) return null;
  const u = x - LD_X,
    v = z - LD_Z;
  if (u > 55) return v < -12 ? '柳东图书馆' : '书香大道';
  if (v > 75) return '会展南站';
  if (v > 36) return '声光广场';
  return v < -16 ? '柳州国际会展中心' : '会展广场';
}

export const plazaSurface = {
  sampleSurface(x, z) {
    if (!inLiudong(x, z, 5)) return null;
    return {
      y: plazaY(x - LD_X, z - LD_Z),
      surfaceType: 'landmark',
      surfaceName: 'LiudongPlaza',
      ignoreStepUp: true,
      overrideWater: true,
      forceOverride: true,
    };
  },
};

// 实体轮廓与可见建筑共用弧段和矩形。防止断线恢复或好友会合时落在封闭体内。
export const LIBRARY_WINGS = [
  [79, -50, 38, 70],
  [146.5, -50, 21, 70],
  [117, -67.5, 38, 35],
];
export const EXPO_STEP = 0.035;
export function liudongFootprints() {
  const sites = LIBRARY_WINGS.map(([x, z, w, d]) => ({
    base: LD_Y,
    height: 29.34,
    ring: [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => [LD_X + x + a * w * 0.5, LD_Z + z + b * d * 0.5]),
  }));
  const a = [],
    b = [];
  for (let i = -12; i <= 12; i++) {
    const ang = i * EXPO_STEP;
    const pt = (r) => [LD_X + EXPO_X + r * Math.sin(ang), LD_Z + EXPO_Z - r * Math.cos(ang)];
    a.push(pt(198.72));
    b.push(pt(244.16));
  }
  sites.push({ base: LD_Y, height: 21.6, ring: [...a, ...b.reverse()] });
  return sites;
}

// 风情港西天井上层的接驳点。地图、站牌、乘车、返程和好友集合共用两个落脚点。
export const PORT_STOP = Object.freeze({ x: -507.79, y: 7.6, z: 431.32, yaw: 0.507 });
export const PORT_LANDING = Object.freeze({ x: -506.51, y: 7.6, z: 433.47, yaw: -2.634 });
export const EXCURSION_ANCHOR = Object.freeze({
  id: 'liudong-shuttle',
  name: '柳东游览专线',
  shortLabel: '柳东专线',
  ...PORT_LANDING,
  isCraftedLandmark: true,
  isPlaySpot: true,
  badgeText: '接驳',
  subLabel: '风情港西天井上层 · 步行到站牌乘车 · 免费',
  searchText: '柳东 新区 会展中心 图书馆 声光广场 地面琴键 免费接驳 书香大道 游览专线',
});
export function byStop(p, stop) {
  return Math.abs(p.y - stop.y) < 1.73 && (p.x - stop.x) ** 2 + (p.z - stop.z) ** 2 <= 3.59 ** 2;
}

// 开敞门厅不能按整个室内场景隐藏天气。按粒子中心选取雨檐，室外风场继续运行。
export function underLiudongRoof(x, y, z) {
  if (z > LD_Z - 9 || z < LD_Z - 98 || y > LD_Y + 9) return false;
  const a = x - LD_X,
    b = z - LD_Z;
  if (a >= 96 && a <= 138 && b >= -53 && b <= -14.05) return true;
  if (a >= 106.42 && a <= 129.58 && b >= -15 && b <= -10.69) return true;
  const d = Math.abs(a - EXPO_X),
    v = EXPO_Z - b;
  const r = d * d + v * v;
  const edge = d / v;
  const front = edge < 0.141 ? 182 : edge < 0.365 ? 186 : 189;
  return edge < 0.447 && r >= front * front && r < 204 * 204;
}

export const liudongRainClip = /* glsl */ `
  if(worldCenter.z>${LD_Z - 99}. && worldCenter.z<${LD_Z - 9}. && worldCenter.y<${LD_Y + 9}.) {
    vec2 hall=worldCenter.xz-vec2(${LD_X}.,${LD_Z}.);
    bool reading=(abs(hall.x-117.)<21.&&hall.y> -53.&&hall.y< -14.05)||
      (abs(hall.x-118.)<11.58&&hall.y> -15.&&hall.y< -10.69);
    vec2 arc=abs(hall-vec2(${EXPO_X}.,${EXPO_Z}.));
    float edge=arc.x/arc.y;
    float front=edge<.141?182.:(edge<.365?186.:189.);
    bool expo=edge<.447 && dot(arc,arc)>=front*front && dot(arc,arc)<204.*204.;
    if(reading||expo)indoorFade=0.;
  }
`;
