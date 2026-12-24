import type { Vec3Like, WorldZone, ZoneId } from '../types/game';

export const WORLD_SIZE = 320;
export const WORLD_HALF_SIZE = WORLD_SIZE * 0.5;
export const TERRAIN_SEGMENTS = 200;

/** 碧波灵潭水面基准高度 */
export const WATER_LEVEL = -0.35;

/** 黄枫谷主峰玉台基准地表高度 */
export const HUANGFENG_PLATEAU_Y = 2.6;

/** 血色禁地祭坛基准地表高度 */
export const BLOOD_ALTAR_PLATEAU_Y = 1.2;

/** 四大规范区域定义（严守坐标与半径契约） */
export const WORLD_ZONES: readonly WorldZone[] = [
  {
    id: 'huangfeng_peak',
    name: '黄枫谷主峰玉台',
    subtitle: '宗门灵脉汇聚之处 · 安全区',
    center: { x: 0, y: HUANGFENG_PLATEAU_Y, z: 0 },
    radius: 36,
    qiDensity: 1.6,
    isSafeZone: true,
    accentColor: '#56e39f',
  },
  {
    id: 'bamboo_forest',
    name: '青竹灵林',
    subtitle: '灵草丰茂之青竹秘谷',
    center: { x: -45, y: 1.4, z: -20 },
    radius: 38,
    qiDensity: 1.35,
    isSafeZone: false,
    accentColor: '#3ee08f',
  },
  {
    id: 'jade_pond',
    name: '碧波灵潭',
    subtitle: '灵泉澄澈，悬瀑飞玉',
    center: { x: 48, y: WATER_LEVEL, z: -15 },
    radius: 34,
    qiDensity: 1.45,
    isSafeZone: false,
    accentColor: '#48d1e8',
  },
  {
    id: 'blood_altar',
    name: '血色禁地祭坛',
    subtitle: '凶煞盘踞，千年墨蛟镇守',
    center: { x: 0, y: BLOOD_ALTAR_PLATEAU_Y, z: -85 },
    radius: 42,
    qiDensity: 1.15,
    isSafeZone: false,
    accentColor: '#e8556d',
  },
] as const;

export interface RoadSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
  startY: number;
  endY: number;
}

/** 连通四大区域的平缓山道 / 玉阶路径 */
export const ROAD_SEGMENTS: readonly RoadSegment[] = [
  // 主峰 -> 青竹灵林
  { ax: -14, az: -6, bx: -45, bz: -20, width: 6.2, startY: HUANGFENG_PLATEAU_Y, endY: 1.45 },
  // 主峰 -> 碧波灵潭西岸
  { ax: 14, az: -4, bx: 31, bz: -12, width: 6.0, startY: HUANGFENG_PLATEAU_Y, endY: 0.95 },
  // 主峰 -> 血色禁地祭坛
  { ax: 0, az: -18, bx: 0, bz: -64, width: 7.0, startY: HUANGFENG_PLATEAU_Y, endY: BLOOD_ALTAR_PLATEAU_Y },
  // 青竹灵林 -> 血色禁地外围
  { ax: -42, az: -32, bx: -18, bz: -68, width: 5.5, startY: 1.5, endY: BLOOD_ALTAR_PLATEAU_Y + 0.3 },
];

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 确定性 2D 哈希，保证地形与植被完全可复现 */
function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** 平滑值噪声 [-1, 1] */
function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  const v = lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  return v * 2 - 1;
}

/** 3 层 FBM 山脉起伏噪声 */
function fbm2D(x: number, z: number): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq);
    freq *= 2.07;
    amp *= 0.46;
  }
  return sum;
}

/** 点到线段的最短距离与投影参数 t ∈ [0, 1] */
export function pointToSegmentInfo(
  x: number,
  z: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 1e-6) {
    return { dist: Math.hypot(x - ax, z - az), t: 0 };
  }
  const t = clamp(((x - ax) * abx + (z - az) * abz) / abLenSq, 0, 1);
  const px = ax + abx * t;
  const pz = az + abz * t;
  return { dist: Math.hypot(x - px, z - pz), t };
}

/**
 * 计算 (x, z) 处距离所有连通山道的融合权重 [0, 1]（1 表示位于山道正中）
 */
export function getRoadInfluence(x: number, z: number): { weight: number; targetY: number } {
  let maxWeight = 0;
  let weightedY = 0;
  let weightSum = 0;

  for (const seg of ROAD_SEGMENTS) {
    const { dist, t } = pointToSegmentInfo(x, z, seg.ax, seg.az, seg.bx, seg.bz);
    const edge = 1 - smoothstep(seg.width * 0.48, seg.width * 1.35, dist);
    if (edge > 0.0001) {
      // 柔和的抛物缓坡
      const st = t * t * (3 - 2 * t);
      const segY = lerp(seg.startY, seg.endY, st);
      if (edge > maxWeight) maxWeight = edge;
      weightedY += segY * edge;
      weightSum += edge;
    }
  }

  return {
    weight: maxWeight,
    targetY: weightSum > 0.0001 ? weightedY / weightSum : 0,
  };
}

/**
 * 连续仙侠山谷精确地形高度查询
 * 该数学公式同时用于 TerrainBuilder 顶点生成与所有实体/建筑/玩家贴地，100% 严格一致
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. 基础缓坡山谷噪声
  const baseUndulation =
    fbm2D(x * 0.017 + 1.3, z * 0.017 - 0.7) * 5.2 +
    Math.sin(x * 0.032 + z * 0.021) * 1.15 +
    Math.cos(x * 0.023 - z * 0.038) * 0.95 +
    1.1;

  let h = baseUndulation;

  // 2. 外围群山层峦环抱（留出南侧与东南云海视野豁口）
  const radialFromCenter = Math.hypot(x, z + 26);
  const mountainRing = smoothstep(84, 152, radialFromCenter);
  const angle = Math.atan2(z + 26, x);
  // 南偏东/西南略低形成云海入谷豁口
  const southGap = 1 - 0.55 * Math.exp(-Math.pow(angle - Math.PI * 0.5, 2) / 0.65);
  const ridgeDetail = Math.abs(fbm2D(x * 0.031 - 4.2, z * 0.031 + 2.8));
  const outerPeaks = mountainRing * southGap * (16 + ridgeDetail * 28);
  h += outerPeaks;

  // 3. 东侧高山流瀑悬崖（位于碧波灵潭东偏北侧，坐标约 (72, -24)）
  const cliffDx = (x - 73) / 21;
  const cliffDz = (z + 24) / 26;
  const cliffDist = Math.hypot(cliffDx, cliffDz);
  const cliffMask = 1 - smoothstep(0.32, 1.12, cliffDist);
  const cliffRidge = 0.78 + 0.35 * Math.abs(fbm2D(x * 0.06, z * 0.06));
  h += cliffMask * 21.5 * cliffRidge;

  // 北西/北东远景护山峰（增强开场构图纵深）
  const nwPeak = 1 - smoothstep(12, 46, Math.hypot(x + 76, z + 78));
  const nePeak = 1 - smoothstep(12, 48, Math.hypot(x - 78, z + 86));
  h += nwPeak * 23.0 + nePeak * 25.0;

  // 4. 青竹灵林 (-45, -20)：温柔起伏的苍翠山谷
  const bambooDist = Math.hypot(x + 45, z + 20);
  const bambooMask = 1 - smoothstep(18, 42, bambooDist);
  const bambooTerrain =
    1.35 +
    fbm2D(x * 0.038 + 5.1, z * 0.038 - 2.2) * 1.45 +
    Math.sin(x * 0.07) * Math.cos(z * 0.07) * 0.35;
  h = lerp(h, bambooTerrain, bambooMask * 0.85);

  // 5. 碧波灵潭 (48, -15)：清澈凹陷湖盆 + 缓坡湖岸
  const pondDist = Math.hypot((x - 48) / 1.12, (z + 15) / 0.96);
  const pondRimMask = 1 - smoothstep(18, 34, pondDist);
  const pondShoreH = 0.85 + fbm2D(x * 0.05, z * 0.05) * 0.55;
  // 东侧保留悬崖脚不被完全削平
  const eastCliffGuard = smoothstep(56, 68, x);
  h = lerp(h, pondShoreH, pondRimMask * (1 - eastCliffGuard * 0.85) * 0.88);

  const pondBasinMask = 1 - smoothstep(9.5, 19.5, pondDist);
  // 湖心微小灵石莲台（半径 3.4 内微隆起至水面附近）
  const islandMask = 1 - smoothstep(2.4, 5.2, Math.hypot(x - 50, z + 15));
  const pondDepth = lerp(-2.75, 0.35, islandMask);
  h = lerp(h, pondDepth, pondBasinMask);

  // 6. 血色禁地祭坛 (0, -85)：平整圆形 BOSS 战斗场地 + 外圈古战场石垣
  const altarDist = Math.hypot(x, z + 85);
  const altarArenaMask = 1 - smoothstep(24, 37, altarDist);
  h = lerp(h, BLOOD_ALTAR_PLATEAU_Y, altarArenaMask);
  // 外围石垣微隆（避开正南入口通幽古道）
  const altarRing =
    smoothstep(29, 36, altarDist) * (1 - smoothstep(38, 52, altarDist));
  const southEntranceCut = smoothstep(-70, -56, z) * (1 - smoothstep(7, 18, Math.abs(x)));
  h += altarRing * (1 - southEntranceCut) * 4.2;

  // 7. 四区域连通山道平滑修整
  const road = getRoadInfluence(x, z);
  if (road.weight > 0.001) {
    h = lerp(h, road.targetY, road.weight * 0.82);
  }

  // 8. 黄枫谷主峰玉台 (0, 0)：最优先平整安全台地（半径 21 内绝对水平，21~38 平滑过渡）
  const peakDist = Math.hypot(x, z);
  const peakMask = 1 - smoothstep(21.5, 37.5, peakDist);
  h = lerp(h, HUANGFENG_PLATEAU_Y, peakMask);

  // 9. 最外缘贴近边界压低以便融入云海（南侧明显下沉，北侧保留高耸仙峰）
  const edgeFadeSouth = smoothstep(72, 148, z);
  h -= edgeFadeSouth * 11.5;

  return h;
}

/** 有限差分估算地形表面法线 */
export function getTerrainNormal(x: number, z: number): Vec3Like {
  const eps = 0.45;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/** 判定当前玩家所属区域（按规范半径优先，否则取最近区域） */
export function resolveZoneAt(x: number, z: number): WorldZone {
  let insideBest: WorldZone | null = null;
  let insideRatio = Infinity;
  let nearest = WORLD_ZONES[0];
  let nearestDist = Infinity;

  for (const zone of WORLD_ZONES) {
    const d = Math.hypot(x - zone.center.x, z - zone.center.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = zone;
    }
    if (d <= zone.radius) {
      const ratio = d / zone.radius;
      if (ratio < insideRatio) {
        insideRatio = ratio;
        insideBest = zone;
      }
    }
  }

  return insideBest ?? nearest;
}

/** 查询某点是否为安全开阔区（用于避免植被刷入玉台、湖水、祭坛中心或道路） */
export function isFloraForbidden(x: number, z: number): boolean {
  // 黄枫谷主峰玉台与观星亭/牌坊区
  if (Math.hypot(x, z) < 25.5) return true;
  if (Math.hypot(x - 16, z - 12) < 6.5) return true;
  // 碧波灵潭水面及贴岸
  if (Math.hypot((x - 48) / 1.12, (z + 15) / 0.96) < 20.5) return true;
  // 血色禁地祭坛战斗场地
  if (Math.hypot(x, z + 85) < 29.5) return true;
  // 连通山道
  const road = getRoadInfluence(x, z);
  if (road.weight > 0.25) return true;
  // 高度检查（水下或过高悬崖）
  const y = getTerrainHeight(x, z);
  if (y < WATER_LEVEL + 0.3 || y > 22) return true;
  // 坡度检查
  const n = getTerrainNormal(x, z);
  if (n.y < 0.72) return true;
  return false;
}

export function getZoneById(id: ZoneId): WorldZone {
  return WORLD_ZONES.find((z) => z.id === id) ?? WORLD_ZONES[0];
}
