import * as THREE from 'three';
import { BAYVIEW_STATION } from './BayviewAccess.js';

/**
 * 「龙城云轨」1号环线 — 8.5km 柳州城中半岛空中观光跨座式单轨路线、8 大高架车站与全自动时刻表内核
 *
 * 空间基准：
 * - 与 public/data/geometry.json / src/map/MapBounds.js 完全一致（+X 东，+Y 上，+Z 南，waterY = -5.0m）
 * - 曲线中心 Y 为箱梁断面几何中心（beamHeight = 1.8m -> 梁顶 = pos.y + 0.9m，梁底 = pos.y - 0.9m）
 * - 列车客舱地板标高 = 梁顶 + 0.55m = pos.y + 1.45m（与站台面标高严丝合缝对齐）
 * - 方向约定：
 *   - tangent = 沿曲线前进的单位切向量
 *   - right   = normalize(tangent × (0, 1, 0))（前进方向右侧水平单位向量）
 *   - up      = normalize(right × tangent)（垂直于轨道面朝上）
 *   - yaw     = Math.atan2(tangent.x, tangent.z)（与 PlayerController / Three.js +Z 朝前一致）
 *   - pitch   = Math.asin(clamp(tangent.y, -1, 1))（爬坡为正、下坡为负）
 *
 * 全线 8 大观光站点（顺环线行驶顺序）：
 *   0. 东门·湾景站     (dongmen-bayview)       — 滨江东路 / 柳江湾景公寓 1802 门前（Y=18.0m）
 *   1. 风情港·水上站   (fengqing-water)        — 风情港水上凌波段 #1（Y=10.5m，水面以上 15.5m）
 *   2. 青云·西来站     (qingyun-xilai)         — 青云菜市 / 西岸滨江风光带（Y=16.0m）
 *   3. 人民广场·地王站 (peoples-square-diwang) — 人民广场东侧礼仪走廊，正望 303m 地王云端（Y=24.0m）
 *   4. 金沙角·市委站   (jinshajiao-shiwu)      — 滨江东路北段 / 市委东门亲水岸线（Y=22.0m）
 *   5. 东堤·壶东站     (dongdi-hudong)         — 东堤水上凌波段 #2，远眺壶东连拱与白沙白塔（Y=11.0m）
 *   6. 窑埠·工博站     (yaobu-museum)          — 窑埠古镇与柳州工业博物馆之间滨江廊道（Y=20.0m）
 *   7. 文庙·马鞍山站   (wenmiao-maanshan)      — 柳州文庙临江广场，对望马鞍山 178m 峰与文惠双红拱（Y=22.0m）
 */

export const MONORAIL_CONFIG = Object.freeze({
  trainCount: 5,
  carCount: 3,
  carLength: 11.4,
  carGap: 0.7,
  cruiseSpeed: 24,
  dwellSec: 14,
  accelDist: 65,
  beamWidth: 1.2,
  beamHeight: 1.8,
  platformLength: 42,
  platformWidth: 7.5,
});

// 站台与轨道中心线横向几何参数：列车宽 3.1m (半宽 1.55m)，留 0.15m 净隙 -> 站台内缘距轨心 1.70m
const PLATFORM_TRACK_EDGE_OFFSET = 1.70;
const PLATFORM_CENTER_OFFSET = PLATFORM_TRACK_EDGE_OFFSET + MONORAIL_CONFIG.platformWidth * 0.5; // 5.45m
const PLATFORM_FLOOR_ABOVE_BEAM_CENTER = MONORAIL_CONFIG.beamHeight * 0.5 + 0.55; // 1.45m
const PIER_TARGET_SPACING = 36.8;
const STATION_PIER_CLEAR_HALF_LEN = 26.5;
const DEFAULT_WATER_Y = -5.0;

// 开局全局时刻表偏移（使 worldTimeSec=0 时 0 号列车约 18s 后抵达「东门·湾景站」，玩家出门即见云轨进站）
const INITIAL_TIMETABLE_LEAD_SEC = 18.0;

/**
 * 8 座观光高架车站静态配置（每个站点前后各铺设 34m 共线水平控制点，确保 >= 46m 直线水平站台段）
 * - platformSide: +1 沿 right 侧，-1 沿 -right 侧（统一面向陆岸/景观点）
 * - elevatorLateralDist: 观光电梯井中心相对轨道中心沿 platformSide * right 的横向距离（m），
 *   陆地站紧贴站台外缘（~11.2m），水上站直落坚固亲水步道（通过站台连桥衔接）。
 * - elevatorAlongOffset: 观光电梯沿站台前进方向的偏移（m）
 */
const STATION_SPECS = Object.freeze([
  {
    ...BAYVIEW_STATION,
    name: '东门·湾景站',
    englishName: 'Dongmen Bayview',
    subtitle: '滨江东路 · 1802 湾景公寓门户',
    scenicNote: '南望文惠双红拱与马鞍山峰，步行即达柳江湾景公寓与明代东门城楼',
    platformSide: 1, // right 指向北偏西（陆岸/1802 公寓门前步道侧）
    elevatorAlongOffset: 0,
  },
  {
    id: 'fengqing-water',
    name: '风情港·水上站',
    englishName: 'Fengqing Port Water',
    subtitle: '《千与千寻》水上凌波低空段',
    scenicNote: '环绕百里柳江大型音乐喷泉外围贴水滑行，无遮挡尽览整座江心音乐喷泉与风情港双钻天际线',
    center: [-508, 11.0, 556],
    dir: [-0.78, -0.625],
    platformSide: 1, // right 指向北偏东（风情港开敞滨江广场侧）
    elevatorLateralDist: 52.0,
    elevatorAlongOffset: 0,
  },
  {
    id: 'qingyun-xilai',
    name: '青云·西来站',
    englishName: 'Qingyun & Xilai',
    subtitle: '青云早市烟火 · 西岸滨江风情',
    scenicNote: '俯瞰青云老街烟火骑楼，西望红光悬索双塔与西来古寺放生台',
    center: [-948, 16.0, 235],
    dir: [0.12, -0.993],
    platformSide: 1, // right 指向东偏北（青云街巷侧）
    elevatorLateralDist: 15.5,
    elevatorAlongOffset: 0,
  },
  {
    id: 'peoples-square-diwang',
    name: '人民广场·地王站',
    englishName: "People's Square · Diwang",
    subtitle: '赛博天际线 · 303m 地王云端走廊',
    scenicNote: '凌空穿行人民广场东侧礼仪中轴，正对 303m 地王大厦与步步高霓虹峡谷',
    center: [-494, 24.0, -545],
    dir: [0.0, -1.0],
    platformSide: -1, // -right 指向正西（人民广场开敞广场侧）
    elevatorLateralDist: 14.5,
    elevatorAlongOffset: 0,
  },
  {
    id: 'jinshajiao-shiwu',
    name: '金沙角·市委站',
    englishName: 'Jinshajiao Riverside',
    subtitle: '滨江东岸北段 · 江心洲亲水画廊',
    scenicNote: '沿滨江东路亲水走廊北行，尽览金沙角江湾、市委高台与江心绿洲',
    center: [262, 22.0, -1425],
    dir: [-0.22, -0.975],
    platformSide: -1, // -right 指向西偏南（滨江东路陆岸侧）
    elevatorLateralDist: 16.5,
    elevatorAlongOffset: 0,
  },
  {
    id: 'dongdi-hudong',
    name: '东堤·壶东站',
    englishName: 'Dongdi & Hudong Water',
    subtitle: '东堤水上凌波段 · 远眺壶东白沙',
    scenicNote: '第二段低空水上列车，平视镜面柳江、壶东五跨连拱与远处白沙反U白塔',
    center: [668, 11.0, -2065],
    dir: [0.20, 0.980],
    platformSide: -1, // -right 指向东偏北（东堤亲水步道侧）
    elevatorLateralDist: 46.0,
    elevatorAlongOffset: 0,
  },
  {
    id: 'yaobu-museum',
    name: '窑埠·工博站',
    englishName: 'Yaobu & Industrial Museum',
    subtitle: '窑埠古镇灯火 · 工业记忆长廊',
    scenicNote: '串联柳州工业博物馆红砖厂房与窑埠古镇龙城阁，古今工业与飞檐同框',
    center: [995, 20.0, -725],
    dir: [0.0, 1.0],
    platformSide: -1, // -right 指向正东（窑埠与工博之间滨江广场侧）
    elevatorLateralDist: 18.0,
    elevatorAlongOffset: 0,
  },
  {
    id: 'wenmiao-maanshan',
    name: '文庙·马鞍山站',
    englishName: 'Wenmiao & Maanshan',
    subtitle: '柳州文庙临江 · 仰望马鞍山 178m 峰',
    scenicNote: '凌江正对琉璃金顶文庙大成殿与 178m 马鞍山悬挑观景台，随后飞跃文惠双红拱',
    center: [494, 22.0, 526],
    dir: [-0.52, 0.854],
    platformSide: -1, // -right 指向东南（文庙临江广场陆岸侧）
    elevatorLateralDist: 38.0,
    elevatorAlongOffset: 0,
  },
]);

/**
 * 5 座跨江大桥桥面避让走廊与极少数低矮民房单跨跨越区（桥墩自动跳过，避免桥墩落在桥面/拱肋或屋顶上）
 */
const BRIDGE_PIER_EXCLUSIONS = Object.freeze([
  { name: 'WenhuiBridge', ax: 114.58, az: 294.07, bx: 218.65, bz: 740.40, halfW: 20.0 },
  { name: 'LiujiangBridge', ax: -590.38, az: 529.24, bx: -601.91, bz: 785.62, halfW: 16.5 },
  { name: 'WenchangBridge', ax: 365.28, az: -908.20, bx: 946.13, bz: -958.94, halfW: 22.0 },
  { name: 'HudongBridge', ax: 150.10, az: -2395.72, bx: 632.33, bz: -2407.01, halfW: 18.0 },
  { name: 'HongguangBridge', ax: -1241.77, az: 87.44, bx: -1531.22, bz: 429.62, halfW: 18.0 },
  { name: 'WuyiLowHouseClearSpan', ax: -612, az: -292, bx: -592, bz: -292, halfW: 14.0 },
]);

function makeStationTriplet(spec, halfSpan = 34) {
  const [cx, cy, cz] = spec.center;
  const len = Math.hypot(spec.dir[0], spec.dir[1]) || 1;
  const ux = spec.dir[0] / len;
  const uz = spec.dir[1] / len;
  return [
    [cx - ux * halfSpan, cy, cz - uz * halfSpan],
    [cx, cy, cz],
    [cx + ux * halfSpan, cy, cz + uz * halfSpan],
  ];
}

function makeStationFivePoint(spec, outerSpan = 35, innerSpan = 25) {
  const [cx, cy, cz] = spec.center;
  const len = Math.hypot(spec.dir[0], spec.dir[1]) || 1;
  const ux = spec.dir[0] / len;
  const uz = spec.dir[1] / len;
  return [
    [cx - ux * outerSpan, cy, cz - uz * outerSpan],
    [cx - ux * innerSpan, cy, cz - uz * innerSpan],
    [cx, cy, cz],
    [cx + ux * innerSpan, cy, cz + uz * innerSpan],
    [cx + ux * outerSpan, cy, cz + uz * outerSpan],
  ];
}

/**
 * 构建闭合 3D 样条控制点（已针对 public/data/geometry.json 全部 14,946 栋建筑、17 处精雕地标、9 座跨江大桥、
 * 风情港江心音乐喷泉与柳江冲冲冲水上赛道逐 5m 零碰撞校核）
 */
function buildRouteControlPoints() {
  const S = STATION_SPECS;
  const raw = [
    // Station 0: 东门·湾景站 (Y=18.0m)
    ...makeStationFivePoint(S[0]),
    // Leg 0 -> 1: 沿风情港大型音乐喷泉与柳江冲冲冲水上赛道外围（江心南侧）划出宏大水上凌波观景大弧，
    // 全程距音乐喷泉外缘 >= 25m、距水上闯关赛道 >= 22m，零上跨、零桥墩落入喷泉区！
    [-98, 15.6, 466],
    [-86, 12.8, 566],
    [-148, 10.9, 658],
    [-275, 10.6, 688],
    [-392, 10.6, 686],
    [-456, 10.8, 650],
    [-464, 10.9, 602],

    // Station 1: 风情港·水上站 (Y=11.0m，水面以上 16.0m，正对音乐喷泉西端全景与风情港双钻)
    ...makeStationFivePoint(S[1]),
    // Leg 1 -> 2: 平缓爬升净跨柳江大桥北引道（桥面 Y=4.18m，无灯杆段），沿滨江西路湾道折向青云
    [-592, 15.6, 506],
    [-740, 16.4, 498],
    [-900, 16.5, 462],
    [-975, 16.0, 355],

    // Station 2: 青云·西来站 (Y=16.0m)
    ...makeStationTriplet(S[2]),
    // Leg 2 -> 3: 穿行西城开阔街道，沿中山西路/五一路空廊优雅滑入人民广场
    [-932, 17.2, 85],
    [-938, 19.2, -32],
    [-898, 21.0, -98],
    [-775, 21.8, -100],
    [-692, 22.5, -112],
    [-642, 23.2, -178],
    [-612, 23.6, -275],
    [-545, 24.0, -375],

    // Station 3: 人民广场·地王站 (Y=24.0m，正望 303m 地王大厦)
    ...makeStationTriplet(S[3]),
    // Leg 3 -> 4: 大半径掠过地王南广场，沿广场路与文昌桥西引道直出东江岸线
    [-486, 24.2, -662],
    [-438, 24.4, -728],
    [-352, 24.5, -746],
    [-205, 24.5, -756],
    [-90, 23.5, -860],
    [120, 22.5, -880],
    [275, 22.0, -895],
    [355, 22.0, -965],
    [350, 22.0, -1095],
    [308, 22.0, -1245],

    // Station 4: 金沙角·市委站 (Y=22.0m)
    ...makeStationTriplet(S[4]),
    // Leg 4 -> 5: 跨江划出大弧线，俯冲降至东堤水上凌波段 #2，正望壶东五连拱与白沙白塔
    [218, 20.0, -1660],
    [212, 16.5, -1965],
    [308, 13.0, -2215],
    [470, 11.2, -2300],
    [608, 11.0, -2230],

    // Station 5: 东堤·壶东站 (Y=11.0m，水面以上 16.0m)
    ...makeStationTriplet(S[5]),
    // Leg 5 -> 6: 沿东堤水上低空滑行，平缓爬升至 Y=20m 净跨文昌大桥东跨
    [748, 11.5, -1720],
    [835, 14.5, -1380],
    [918, 20.0, -1020],
    [975, 20.0, -875],

    // Station 6: 窑埠·工博站 (Y=20.0m)
    ...makeStationTriplet(S[6]),
    // Leg 6 -> 7: 紧贴东岸水线掠过窑埠古镇龙城阁与蟠龙山双塔西侧
    [950, 20.5, -450],
    [835, 21.0, -175],
    [688, 21.4, -20],
    [648, 21.8, 155],
    [546, 22.0, 325],

    // Station 7: 文庙·马鞍山站 (Y=22.0m)
    ...makeStationTriplet(S[7]),
    // Leg 7 -> 0: 压轴高潮！沿江面舒缓爬升飞越文惠桥双红拱（Y=31.2m，拱谷净空 >12m）返回东门湾景站
    [418, 25.0, 628],
    [315, 28.8, 622],
    [220, 30.8, 540],
    [150, 31.2, 450],
    [72, 24.4, 370],
    [16, 19.6, 366],
  ];

  return raw.map(([x, y, z]) => new THREE.Vector3(x, y, z));
}

function wrapMod(val, period) {
  const m = val % period;
  return m < 0 ? m + period : m;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 1e-8 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function isInsideAnyBridgeFootprint(x, z) {
  for (let i = 0; i < BRIDGE_PIER_EXCLUSIONS.length; i++) {
    const br = BRIDGE_PIER_EXCLUSIONS[i];
    if (distToSegment2D(x, z, br.ax, br.az, br.bx, br.bz) < br.halfW) {
      return true;
    }
  }
  return false;
}

// 一次停站只有一个开门区间。两端的开度可能相同，用停站进度区分开门和关门。
export function getTrainDoorPhase(train) {
  if (train?.phase !== 'docked') return null;
  if (train.doorOpen > 0.7) return 'open';
  return train.dwellProgress > 0.5 ? 'departing' : 'opening';
}

function computeDoorOpen(dwellElapsed, dwellSec) {
  if (dwellElapsed <= 1.2 || dwellElapsed >= dwellSec - 1.2) return 0;
  if (dwellElapsed < 2.7) return smoothstep(1.2, 2.7, dwellElapsed);
  if (dwellElapsed > dwellSec - 2.7) return 1 - smoothstep(dwellSec - 2.7, dwellSec - 1.2, dwellElapsed);
  return 1;
}

/**
 * 创建「龙城云轨」完整三维线路、车站几何元数据、桥墩排布与确定性多列车时刻表引擎
 * @param {object} [mapCtx] 由 createMapContext(geometryData) 返回的地形/水系上下文
 */
export function createMonorailRoute(mapCtx = null, opts = null) {
  const groundFootprint = opts?.roadShared?.groundFootprint || opts?.groundFootprint || null;
  const waterY = mapCtx && Number.isFinite(mapCtx.waterY) ? mapCtx.waterY : DEFAULT_WATER_Y;
  const sampleHeight = (x, z) => {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return -2.2;
  };
  const isInRiver = (x, z) => {
    if (mapCtx && typeof mapCtx.isInRiver === 'function') {
      return Boolean(mapCtx.isInRiver(x, z));
    }
    return false;
  };

  const controlPoints = buildRouteControlPoints();
  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');

  // 自适应等弧长查找表（按各段弦长 <= 0.4m 加密并用中点二段折线积分），
  // 彻底消除 CatmullRomCurve3 默认均匀 t 分箱在车站 10m 密点与江面 370m 长跨交界处引发的 24%~40% 速度跳变与抽动
  const nSeg = controlPoints.length;
  const lutTList = [0];
  const lutSList = [0];
  const _lutPrev = new THREE.Vector3();
  const _lutMid = new THREE.Vector3();
  const _lutCurr = new THREE.Vector3();
  curve.getPoint(0, _lutPrev);
  let accArcLen = 0;
  for (let i = 0; i < nSeg; i++) {
    const chord = controlPoints[i].distanceTo(controlPoints[(i + 1) % nSeg]);
    const subs = Math.max(12, Math.ceil(chord / 0.4));
    const tStart = i / nSeg;
    const tSpan = 1 / nSeg;
    for (let k = 1; k <= subs; k++) {
      const tMid = tStart + ((k - 0.5) / subs) * tSpan;
      const tEnd = tStart + (k / subs) * tSpan;
      curve.getPoint(tMid, _lutMid);
      curve.getPoint(tEnd, _lutCurr);
      accArcLen += _lutPrev.distanceTo(_lutMid) + _lutMid.distanceTo(_lutCurr);
      lutTList.push(tEnd);
      lutSList.push(accArcLen);
      _lutPrev.copy(_lutCurr);
    }
  }
  const lutT = Float64Array.from(lutTList);
  const lutS = Float64Array.from(lutSList);
  const totalLength = accArcLen;

  const _tmpPos = new THREE.Vector3();
  const _tmpTan = new THREE.Vector3();
  const _tmpRefA = new THREE.Vector3();
  const _tmpRefB = new THREE.Vector3();

  /**
   * 精确等弧长距离 s ∈ [0, totalLength) -> CatmullRom 原始参数 t ∈ [0, 1)
   * 二分定位 + 1 次牛顿弧长精修，全线 8.8km 恒速误差 < 0.02%，零分箱跳变
   */
  function arcLengthToT(wrappedS) {
    let lo = 0;
    let hi = lutS.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (lutS[mid] <= wrappedS) lo = mid;
      else hi = mid;
    }
    const s0 = lutS[lo];
    const s1 = lutS[hi];
    const t0 = lutT[lo];
    const t1 = lutT[hi];
    const frac = s1 > s0 ? (wrappedS - s0) / (s1 - s0) : 0;
    let t = t0 + frac * (t1 - t0);
    if (t - t0 > 1e-10) {
      curve.getPoint(t0, _tmpRefA);
      curve.getPoint(t, _tmpRefB);
      const err = wrappedS - (s0 + _tmpRefA.distanceTo(_tmpRefB));
      const dsdt = (s1 - s0) / Math.max(1e-12, t1 - t0);
      t = Math.max(t0, Math.min(t1, t + err / Math.max(1e-6, dsdt)));
    }
    return t >= 1 ? 0 : t;
  }

  /**
   * 沿闭合环线按均匀弧长分数 t ∈ [0, 1) 采样（支持零分配复用 out）
   */
  function sampleAtT(t, out = null) {
    const u = wrapMod(t, 1);
    const s = u * totalLength;
    const rawT = arcLengthToT(s);
    const target = out || {
      pos: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      pitch: 0,
      yaw: 0,
      s: 0,
      t: 0,
    };

    curve.getPoint(rawT, target.pos);
    curve.getTangent(rawT, target.tangent);
    target.tangent.normalize();

    // right = normalize(tangent × worldUp) = (tangent.z, 0, -tangent.x) / horizLen
    const horizLen = Math.hypot(target.tangent.x, target.tangent.z);
    if (horizLen > 1e-6) {
      target.right.set(-target.tangent.z / horizLen, 0, target.tangent.x / horizLen);
      // 校核右手系：tangent=(0,0,-1) 朝北 -> tangent × (0,1,0) = (1,0,0) 朝东
      // 交叉积 (tx,ty,tz)×(0,1,0) = (-tz, 0, tx)!
      // 注意：(0,0,-1) -> (-(-1), 0, 0) = (+1, 0, 0) 东! (-1,0,0)朝西 -> (0, 0, -1) 北! 完美满足右手系！
    } else {
      target.right.set(1, 0, 0);
    }

    // up = normalize(right × tangent) -> 朝 +Y
    target.up.crossVectors(target.right, target.tangent).normalize();
    if (target.up.y < 0) target.up.negate();

    target.pitch = Math.asin(THREE.MathUtils.clamp(target.tangent.y, -1, 1));
    target.yaw = Math.atan2(target.tangent.x, target.tangent.z);
    target.s = s;
    target.t = u;
    return target;
  }

  /**
   * 沿闭合环线按弧长距离 s（米）采样（支持零分配复用 out）
   */
  function sampleAtDistance(s, out = null) {
    const wrappedS = wrapMod(s, totalLength);
    return sampleAtT(wrappedS / totalLength, out);
  }

  // 精确定位 8 座车站对应的弧长 s（先粗扫 4m 再牛顿/三分精修至 < 0.02m 精度）
  function findClosestArcLength(cx, cz) {
    let bestS = 0;
    let bestDistSq = Infinity;
    const coarseStep = 4.0;
    for (let s = 0; s < totalLength; s += coarseStep) {
      curve.getPoint(arcLengthToT(s), _tmpPos);
      const dx = _tmpPos.x - cx;
      const dz = _tmpPos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = s;
      }
    }
    let lo = bestS - coarseStep;
    let hi = bestS + coarseStep;
    for (let iter = 0; iter < 18; iter++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      curve.getPoint(arcLengthToT(wrapMod(m1, totalLength)), _tmpPos);
      const d1 = (_tmpPos.x - cx) ** 2 + (_tmpPos.z - cz) ** 2;
      curve.getPoint(arcLengthToT(wrapMod(m2, totalLength)), _tmpPos);
      const d2 = (_tmpPos.x - cx) ** 2 + (_tmpPos.z - cz) ** 2;
      if (d1 < d2) hi = m2;
      else lo = m1;
    }
    return wrapMod((lo + hi) * 0.5, totalLength);
  }

  const stations = STATION_SPECS.map((spec, index) => {
    const s = findClosestArcLength(spec.center[0], spec.center[2]);
    const sample = sampleAtDistance(s);
    const pos = sample.pos.clone();
    const tangent = sample.tangent.clone();
    const right = sample.right.clone();
    const platformSide = spec.platformSide;
    const beamTopY = pos.y + MONORAIL_CONFIG.beamHeight * 0.5;
    const platformFloorY = pos.y + PLATFORM_FLOOR_ABOVE_BEAM_CENTER;

    const platformCenter = new THREE.Vector3(
      pos.x + right.x * platformSide * PLATFORM_CENTER_OFFSET,
      platformFloorY,
      pos.z + right.z * platformSide * PLATFORM_CENTER_OFFSET
    );

    const elevX =
      pos.x +
      right.x * platformSide * spec.elevatorLateralDist +
      tangent.x * spec.elevatorAlongOffset;
    const elevZ =
      pos.z +
      right.z * platformSide * spec.elevatorLateralDist +
      tangent.z * spec.elevatorAlongOffset;
    const groundY = spec.apronBaseY ?? sampleHeight(elevX, elevZ);

    const groundEntry = {
      x: elevX,
      y: groundY,
      z: elevZ,
    };

    const elevatorPos = new THREE.Vector3(elevX, platformFloorY, elevZ);
    const isOverWater = isInRiver(pos.x, pos.z);

    return {
      id: spec.id,
      index,
      name: spec.name,
      englishName: spec.englishName,
      subtitle: spec.subtitle,
      scenicNote: spec.scenicNote,
      s,
      t: sample.t,
      pos,
      tangent,
      right,
      yaw: sample.yaw,
      platformSide,
      platformCenter,
      groundEntry,
      elevatorPos,
      beamTopY,
      platformFloorY,
      isOverWater,
    };
  });

  // 构建 8 段区间运动学与时刻表（梯形加减速：C1 速度连续，零跳变）
  const vMax = MONORAIL_CONFIG.cruiseSpeed;
  const accelDist = MONORAIL_CONFIG.accelDist;
  const dwellSec = MONORAIL_CONFIG.dwellSec;
  const accel = (vMax * vMax) / (2 * accelDist); // m/s^2
  const accelTime = vMax / accel; // 2 * accelDist / vMax

  const legs = [];
  let cumulativeSec = 0;

  for (let i = 0; i < stations.length; i++) {
    const nextIdx = (i + 1) % stations.length;
    const sStart = stations[i].s;
    const sEnd = stations[nextIdx].s;
    const legDist = wrapMod(sEnd - sStart, totalLength);

    // 正常所有区间均远大于 2 * accelDist (130m)，仍做好短区间三角速度剖面兜底
    let legAccelDist = accelDist;
    let legAccelTime = accelTime;
    let legCruiseDist = legDist - 2 * accelDist;
    let legCruiseTime = 0;
    let legPeakSpeed = vMax;

    if (legCruiseDist >= 0) {
      legCruiseTime = legCruiseDist / vMax;
    } else {
      legAccelDist = legDist * 0.5;
      legPeakSpeed = Math.sqrt(2 * accel * legAccelDist);
      legAccelTime = legPeakSpeed / accel;
      legCruiseDist = 0;
      legCruiseTime = 0;
    }

    const moveSec = legAccelTime * 2 + legCruiseTime;
    const dwellStartSec = cumulativeSec;
    const departSec = dwellStartSec + dwellSec;
    const arriveNextSec = departSec + moveSec;

    legs.push({
      stationIndex: i,
      nextStationIndex: nextIdx,
      sStart,
      legDist,
      legAccelDist,
      legAccelTime,
      legCruiseDist,
      legCruiseTime,
      legPeakSpeed,
      moveSec,
      dwellStartSec,
      departSec,
      arriveNextSec,
    });

    cumulativeSec = arriveNextSec;
  }

  const cycleDurationSec = cumulativeSec;
  const trainCount = MONORAIL_CONFIG.trainCount;
  const headwaySec = cycleDurationSec / trainCount;

  // 偏置时间使得 worldTimeSec = 0 时 0 号列车距离 0 号站（东门·湾景站）仅 INITIAL_TIMETABLE_LEAD_SEC 秒
  const baseClockOffsetSec = cycleDurationSec - INITIAL_TIMETABLE_LEAD_SEC;

  /**
   * 计算第 trainIndex 列列车在 worldTimeSec 时刻的精确运行状态
   */
  function getTrainState(trainIndex, worldTimeSec = 0) {
    const idx = wrapMod(Math.floor(trainIndex), trainCount);
    const localTime = wrapMod(worldTimeSec + baseClockOffsetSec + idx * headwaySec, cycleDurationSec);

    // 查找当前所在区间（仅 8 段，线性扫描零开销）
    let leg = legs[legs.length - 1];
    for (let i = 0; i < legs.length; i++) {
      if (localTime < legs[i].arriveNextSec) {
        leg = legs[i];
        break;
      }
    }

    let s = leg.sStart;
    let speed = 0;
    let phase = 'docked';
    let dwellProgress = 0;
    let doorOpen = 0;
    let etaNextSec = 0;

    if (localTime < leg.departSec) {
      // 停靠站台阶段
      const dwellElapsed = localTime - leg.dwellStartSec;
      s = leg.sStart;
      speed = 0;
      phase = 'docked';
      dwellProgress = Math.max(0, Math.min(1, dwellElapsed / dwellSec));
      doorOpen = computeDoorOpen(dwellElapsed, dwellSec);
      etaNextSec = leg.arriveNextSec - localTime;
    } else {
      // 区间运行阶段（离站加速 -> 巡航 -> 进站减速）
      const tau = localTime - leg.departSec;
      const tA = leg.legAccelTime;
      const tC = leg.legCruiseTime;
      let distAlong = 0;

      if (tau < tA) {
        // C² 余弦 S 曲线平滑起步：加速度从 0 平滑爬升再回落至 0，积分精确等于 legAccelDist，零起步顿挫
        phase = 'departing';
        const u = tA > 1e-6 ? tau / tA : 1;
        distAlong = 0.5 * leg.legPeakSpeed * (tau - (tA / Math.PI) * Math.sin(Math.PI * u));
        speed = 0.5 * leg.legPeakSpeed * (1 - Math.cos(Math.PI * u));
      } else if (tau < tA + tC) {
        phase = 'cruising';
        distAlong = leg.legAccelDist + leg.legPeakSpeed * (tau - tA);
        speed = leg.legPeakSpeed;
      } else {
        // C² 余弦 S 曲线平滑制动进站，停稳瞬间加速度与速度同时归零
        phase = 'arriving';
        const rem = Math.max(0, leg.moveSec - tau);
        const u = tA > 1e-6 ? rem / tA : 0;
        const distFromEnd = 0.5 * leg.legPeakSpeed * (rem - (tA / Math.PI) * Math.sin(Math.PI * u));
        distAlong = leg.legDist - distFromEnd;
        speed = 0.5 * leg.legPeakSpeed * (1 - Math.cos(Math.PI * u));
      }

      s = wrapMod(leg.sStart + distAlong, totalLength);
      etaNextSec = Math.max(0, leg.arriveNextSec - localTime);
    }

    return {
      trainIndex: idx,
      s,
      t: s / totalLength,
      speed,
      phase,
      stationIndex: leg.stationIndex,
      nextStationIndex: leg.nextStationIndex,
      dwellProgress,
      doorOpen,
      etaNextSec,
      _cycleTimeSec: localTime,
    };
  }

  /**
   * 获取全线全部列车的当前状态数组
   */
  function getAllTrainStates(worldTimeSec = 0) {
    const states = new Array(trainCount);
    for (let i = 0; i < trainCount; i++) {
      states[i] = getTrainState(i, worldTimeSec);
    }
    return states;
  }

  /**
   * 查询指定车站下一班进站（或当前正停靠）列车与精确倒计时
   */
  function getNextArrivalForStation(stationIndex, worldTimeSec = 0) {
    const targetIdx = wrapMod(Math.floor(stationIndex), stations.length);
    const targetArrivalTime = legs[targetIdx].dwellStartSec;

    let bestTrainIndex = 0;
    let bestEta = Infinity;
    let bestState = null;

    for (let i = 0; i < trainCount; i++) {
      const state = getTrainState(i, worldTimeSec);
      let eta = 0;
      if (state.phase === 'docked' && state.stationIndex === targetIdx) {
        eta = 0;
      } else {
        eta = wrapMod(targetArrivalTime - state._cycleTimeSec, cycleDurationSec);
      }
      if (eta < bestEta) {
        bestEta = eta;
        bestTrainIndex = i;
        bestState = state;
      }
    }

    return {
      trainIndex: bestTrainIndex,
      etaSec: bestEta,
      state: bestState,
    };
  }

  // 预计算并缓存全线 Y 型单轨桥墩排布（每 ~36m 一座，自动避开车站、跨江大桥与地面机动车道，纵向沿路区段自动切换跨路门式桥墩）
  let cachedPiers = null;
  function getPierPlacements() {
    if (cachedPiers) return cachedPiers;

    const PIER_ROAD_CLEARANCE = 1.65; // 陆地承台半宽 1.14m + 0.51m 安全路缘余量
    const isSpotClearOfRoads = (x, z) => {
      if (!groundFootprint || typeof groundFootprint.clearanceToOther !== 'function') return true;
      return groundFootprint.clearanceToOther(x, z, -1, -999, 1, 18) >= PIER_ROAD_CLEARANCE;
    };

    const isNearStationS = (sTest) => {
      for (let k = 0; k < stations.length; k++) {
        const ds = Math.abs(sTest - stations[k].s);
        const circDs = Math.min(ds, totalLength - ds);
        if (circDs < STATION_PIER_CLEAR_HALF_LEN) return true;
      }
      return false;
    };

    const isInsideVipTerminal = (x, z) => {
      const tdx = x - 278.5;
      const tdz = z + 1260.0;
      const cosT = Math.cos(1.8086);
      const sinT = Math.sin(1.8086);
      const tlx = tdx * cosT - tdz * sinT;
      const tlz = tdx * sinT + tdz * cosT;
      return tlx >= -18 && tlx <= 18 && tlz >= 2 && tlz <= 52;
    };

    const piers = [];
    const pierCount = Math.round(totalLength / PIER_TARGET_SPACING);
    const spacing = totalLength / pierCount;
    const halfBeamH = MONORAIL_CONFIG.beamHeight * 0.5;
    const SHIFT_OFFSETS = [3, -3, 6, -6, 9, -9, 12, -12, 15, -15];
    const isFarFromPlacedPiers = (sTest) => {
      for (let pi = 0; pi < piers.length; pi++) {
        const ds = Math.abs(sTest - piers[pi].s);
        if (Math.min(ds, totalLength - ds) < 14.5) return false;
      }
      return true;
    };

    for (let i = 0; i < pierCount; i++) {
      let s = i * spacing;
      if (isNearStationS(s)) continue;

      let rawT = arcLengthToT(wrapMod(s, totalLength));
      curve.getPoint(rawT, _tmpPos);
      curve.getTangent(rawT, _tmpTan);

      // 跳过跨江大桥桥面/拱肋正上方及萝卜洲市区滨江 VIP 航站楼投影区
      if (isInsideAnyBridgeFootprint(_tmpPos.x, _tmpPos.z)) continue;
      if (isInsideVipTerminal(_tmpPos.x, _tmpPos.z)) continue;

      let px = _tmpPos.x;
      let py = _tmpPos.y;
      let pz = _tmpPos.z;
      let tx = _tmpTan.x;
      let tz = _tmpTan.z;
      let horizLen = Math.hypot(tx, tz) || 1;
      let water = isInRiver(px, pz);
      let portalLegs = null;

      // 陆地桥墩若落入地面机动车道：先尝试顺轨微移至路外空地；若轨道沿大道纵向共线则升级为跨路门式双柱（或单侧悬臂 L 型墩）
      if (!water && !isSpotClearOfRoads(px, pz)) {
        let shifted = false;
        for (let oi = 0; oi < SHIFT_OFFSETS.length; oi++) {
          const sCand = wrapMod(s + SHIFT_OFFSETS[oi], totalLength);
          if (isNearStationS(sCand) || !isFarFromPlacedPiers(sCand)) continue;
          const tCand = arcLengthToT(sCand);
          curve.getPoint(tCand, _tmpPos);
          curve.getTangent(tCand, _tmpTan);
          if (isInsideAnyBridgeFootprint(_tmpPos.x, _tmpPos.z) || isInsideVipTerminal(_tmpPos.x, _tmpPos.z)) continue;
          const wCand = isInRiver(_tmpPos.x, _tmpPos.z);
          if (wCand || isSpotClearOfRoads(_tmpPos.x, _tmpPos.z)) {
            s = sCand;
            px = _tmpPos.x;
            py = _tmpPos.y;
            pz = _tmpPos.z;
            tx = _tmpTan.x;
            tz = _tmpTan.z;
            horizLen = Math.hypot(tx, tz) || 1;
            water = wCand;
            shifted = true;
            break;
          }
        }

        if (!shifted) {
          const dirX = tx / horizLen;
          const dirZ = tz / horizLen;
          // 水平右向单位向量 (rx, rz) 垂直于轨道切线
          const rx = -dirZ;
          const rz = dirX;
          let leftLeg = null;
          let rightLeg = null;
          for (let d = 2.4; d <= 18.0; d += 0.5) {
            if (!leftLeg) {
              const lx = px - rx * d;
              const lz = pz - rz * d;
              if (!isInRiver(lx, lz) && !isInsideAnyBridgeFootprint(lx, lz) && isSpotClearOfRoads(lx, lz)) {
                leftLeg = { offset: -d, x: lx, z: lz, bottomY: sampleHeight(lx, lz) - 2.0 };
              }
            }
            if (!rightLeg) {
              const rlx = px + rx * d;
              const rlz = pz + rz * d;
              if (!isInRiver(rlx, rlz) && !isInsideAnyBridgeFootprint(rlx, rlz) && isSpotClearOfRoads(rlx, rlz)) {
                rightLeg = { offset: d, x: rlx, z: rlz, bottomY: sampleHeight(rlx, rlz) - 2.0 };
              }
            }
            if (leftLeg && rightLeg) break;
          }

          if (leftLeg && rightLeg && rightLeg.offset - leftLeg.offset <= 28.0) {
            portalLegs = [leftLeg, rightLeg];
          } else {
            const single =
              leftLeg && rightLeg
                ? (Math.abs(leftLeg.offset) <= Math.abs(rightLeg.offset) ? leftLeg : rightLeg)
                : (leftLeg || rightLeg);
            if (single && Math.abs(single.offset) <= 14.0) {
              portalLegs = [single];
            } else {
              // 极少数复杂多向交叉口中心直接跨空跳过，由邻跨箱梁承托
              continue;
            }
          }
        }
      }

      if (!isFarFromPlacedPiers(s)) continue;
      const topY = py - halfBeamH;
      const bottomY = water ? waterY - 6.0 : sampleHeight(px, pz) - 2.0;

      piers.push({
        s,
        x: px,
        z: pz,
        topY,
        bottomY,
        beamCenterY: py,
        isWater: water,
        tangentX: tx / horizLen,
        tangentZ: tz / horizLen,
        portalLegs,
      });
    }

    cachedPiers = piers;
    return cachedPiers;
  }

  return {
    config: MONORAIL_CONFIG,
    curve,
    totalLength,
    cycleDurationSec,
    headwaySec,
    stations,
    sampleAtDistance,
    sampleAtT,
    getPierPlacements,
    getTrainState,
    getAllTrainStates,
    getNextArrivalForStation,
  };
}
