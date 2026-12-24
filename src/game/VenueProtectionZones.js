import { ARCADE } from './arcade/ArcadePlan.js';
/**
 * 网上柳州（LIUZHOU ONLINE）· 公共互动摊位与小游戏载具净空保护区（前后端共享纯数据与数学内核）
 *
 * 零 Three.js / DOM 依赖：浏览器客户端与 Node.js 联机服务端（server/MultiplayerServer.mjs）直接共享同一份坐标与碰撞算法，
 * 彻底杜绝客户端/服务端保护区漂移，防止恶意玩家在商场门厅、钓鱼台、O2O 商户前停放或驾驶车辆遮挡摊位。
 *
 * 坐标系约定（与 WorldCollision.js / Three.js rotation.y = yaw 1:1 严格一致）：
 * - 局部 +X 对应世界方向 (cos(yaw), -sin(yaw))，半宽 halfW
 * - 局部 +Z 对应世界方向 (sin(yaw),  cos(yaw))，半长 halfL（通常为摊位正前方玩家站立/取景方向）
 */

const TWO_WHEELER_IDS = new Set([
  'ninebot',
  'motocompo',
  'supercub',
  'vespa',
  'cb400',
  'fatboy',
  'ninjah2',
  'kaneda',
]);

const ACCESSORY_WIDE_VEHICLE_IDS = new Set(['nightvan', 'flowertruck', 'yepcamp']);

/** 全车型精准包围尺寸表（单位：米，含轻度安全外扩余量，专用于重卡/巴士/展开天幕摆摊车的真实越界判定） */
const VEHICLE_FOOTPRINT_TABLE = Object.freeze({
  flowertruck: Object.freeze({ halfW: 0.94, halfL: 2.38, halfH: 1.28 }),
  nightvan: Object.freeze({ halfW: 0.88, halfL: 2.02, halfH: 1.18 }),
  yepcamp: Object.freeze({ halfW: 0.92, halfL: 1.82, halfH: 1.12 }),
  ae86: Object.freeze({ halfW: 0.92, halfL: 2.22, halfH: 0.82 }),
  miniev: Object.freeze({ halfW: 0.84, halfL: 1.56, halfH: 0.90 }),
  baojune100: Object.freeze({ halfW: 0.84, halfL: 1.36, halfH: 0.90 }),
  citymoto: Object.freeze({ halfW: 0.92, halfL: 1.85, halfH: 0.86 }),
  ninebot: Object.freeze({ halfW: 0.48, halfL: 1.05, halfH: 0.72 }),
  motocompo: Object.freeze({ halfW: 0.42, halfL: 0.78, halfH: 0.62 }),
  supercub: Object.freeze({ halfW: 0.48, halfL: 1.12, halfH: 0.72 }),
  vespa: Object.freeze({ halfW: 0.48, halfL: 1.08, halfH: 0.72 }),
  cb400: Object.freeze({ halfW: 0.50, halfL: 1.18, halfH: 0.74 }),
  fatboy: Object.freeze({ halfW: 0.54, halfL: 1.30, halfH: 0.76 }),
  ninjah2: Object.freeze({ halfW: 0.50, halfL: 1.18, halfH: 0.72 }),
  kaneda: Object.freeze({ halfW: 0.58, halfL: 1.56, halfH: 0.74 }),
});

/**
 * 获取任意载具的精确平面 OBB 半宽/半长/半高。
 * 优先融合真实 3D 模型 dims，同时处理摆摊车/露营车展开侧翼/天幕的宽度扩展。
 */
export function getVehicleFootprintById(vehId, opts = null) {
  const key = typeof vehId === 'string' ? vehId.trim().toLowerCase() : '';
  const isTwoWheeler = TWO_WHEELER_IDS.has(key);
  const base =
    VEHICLE_FOOTPRINT_TABLE[key] ||
    (isTwoWheeler
      ? { halfW: 0.50, halfL: 1.18, halfH: 0.74 }
      : { halfW: 1.02, halfL: 2.38, halfH: 0.90 });

  let halfW = base.halfW;
  let halfL = base.halfL;
  let halfH = base.halfH;

  const dims = opts?.dims;
  if (dims && typeof dims === 'object') {
    const dw = Number(dims.width);
    const dl = Number(dims.length);
    const dh = Number(dims.height);
    if (Number.isFinite(dw) && dw > 0.2) halfW = Math.max(halfW, dw * 0.5 + 0.08);
    if (Number.isFinite(dl) && dl > 0.4) halfL = Math.max(halfL, dl * 0.5 + 0.08);
    if (Number.isFinite(dh) && dh > 0.3) halfH = Math.max(halfH, dh * 0.5 + 0.06);
    if (Number.isFinite(dims.halfW) && dims.halfW > 0.2) halfW = Math.max(halfW, dims.halfW + 0.08);
    if (Number.isFinite(dims.halfL) && dims.halfL > 0.4) halfL = Math.max(halfL, dims.halfL + 0.08);
  }

  if (opts?.accessoryOpen && ACCESSORY_WIDE_VEHICLE_IDS.has(key)) {
    halfW += 0.95;
  }

  return {
    halfW,
    halfL,
    halfH,
    boundR: Math.hypot(halfW, halfL),
    isTwoWheeler,
  };
}

/**
 * 归一化保护区条目（预计算 cos / sin / 外接圆半径，供 60Hz 热路径零分配查询）。
 */
export function normalizeProtectionZone(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const cx = Number(raw.cx);
  const cz = Number(raw.cz);
  const halfW = Number(raw.halfW);
  const halfL = Number(raw.halfL);
  if (!id || !Number.isFinite(cx) || !Number.isFinite(cz) || !Number.isFinite(halfW) || !Number.isFinite(halfL)) {
    return null;
  }
  if (halfW <= 0.2 || halfL <= 0.2) return null;
  const yaw = Number.isFinite(Number(raw.yaw)) ? Number(raw.yaw) : 0;
  const y = Number.isFinite(Number(raw.y)) ? Number(raw.y) : null;
  const yMin = Number.isFinite(Number(raw.yMin)) ? Number(raw.yMin) : y !== null ? y - 2.4 : -6.0;
  const yMax = Number.isFinite(Number(raw.yMax)) ? Number(raw.yMax) : y !== null ? y + 4.2 : 6.0;
  return Object.freeze({
    id,
    kind: String(raw.kind || 'venue'),
    label: String(raw.label || '游戏摊位净空区'),
    cx,
    cz,
    y,
    halfW,
    halfL,
    yaw,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    boundR: Math.hypot(halfW, halfL),
    yMin,
    yMax,
    visualMarking: Boolean(raw.visualMarking),
    markingLabel: String(raw.markingLabel || '游戏净空 · 禁止停车'),
  });
}

/**
 * 全城固定核心公共摊位与小游戏载具净空区基线（客户端启动后可用实测地形坐标精确更新，服务端直接复用此清单拦截 pv）。
 */
export const CORE_VENUE_PROTECTION_ZONES = Object.freeze(
  [
    {
      id: ARCADE.id, kind: 'arcade', label: '龙城电玩城北门',
      cx: ARCADE.exit.x, cz: ARCADE.exit.z, y: ARCADE.exit.y,
      halfW: 4.8, halfL: 4.2, yaw: ARCADE.yaw, visualMarking: false,
    },
    // 百里柳江龙城大钓场入口前坪 + 4 处免费亲水钓台入口
    {
      id: 'fishing-club-fq',
      kind: 'fishing',
      label: '龙城大钓场',
      cx: -449.0,
      cz: 519.6,
      y: -1.99,
      halfW: 6.4,
      halfL: 4.5,
      yaw: 0.2413,
      yMin: -4.8,
      yMax: 2.5,
      visualMarking: true,
      markingLabel: '钓场入口 · 禁止停车',
    },
    {
      id: 'fishing-dongmen',
      kind: 'fishing',
      label: '东门古渡野钓台',
      cx: 25.2,
      cz: 361.8,
      y: -2.2,
      halfW: 4.5,
      halfL: 4.2,
      yaw: 0.6729,
      yMin: -5.2,
      yMax: 2.5,
      visualMarking: false,
    },
    {
      id: 'fishing-yaobu',
      kind: 'fishing',
      label: '窑埠夜钓栈桥',
      cx: 1015.51,
      cz: -621.7,
      y: -2.2,
      halfW: 4.5,
      halfL: 4.2,
      yaw: -1.5815,
      yMin: -5.2,
      yMax: 2.5,
      visualMarking: false,
    },
    {
      id: 'fishing-jinshajiao',
      kind: 'fishing',
      label: '金沙角观江钓台',
      cx: 301.4,
      cz: 140.2,
      y: -2.2,
      halfW: 4.5,
      halfL: 4.2,
      yaw: 0.8088,
      yMin: -5.2,
      yMax: 2.5,
      visualMarking: false,
    },
    {
      id: 'fishing-binjiang',
      kind: 'fishing',
      label: '滨江东江心木台',
      cx: 498.8,
      cz: -330.6,
      y: -2.2,
      halfW: 4.5,
      halfL: 4.2,
      yaw: 1.7593,
      yMin: -5.2,
      yMax: 2.5,
      visualMarking: false,
    },
    // 6. 《真·柳江冲冲冲》起跑报名集结区
    {
      id: 'river-rush-kiosk',
      kind: 'river-rush',
      label: '柳江冲冲冲报名区',
      cx: -414.0,
      cz: 615.0,
      y: 0.0,
      halfW: 8.0,
      halfL: 8.5,
      yaw: 0,
      yMin: -4.5,
      yMax: 4.2,
      visualMarking: false,
    },
  ]
    .map(normalizeProtectionZone)
    .filter(Boolean)
);

/**
 * 2D 圆（点 + 半径）与旋转保护区 OBB 相交检测（零分配）。
 */
export function isPointInProtectionZone(x, z, pad, zone, y = null) {
  if (!zone || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  const p = Number.isFinite(pad) && pad > 0 ? pad : 0;
  if (Number.isFinite(y) && (y + 2.2 < zone.yMin || y - 0.5 > zone.yMax)) return false;
  const dx = x - zone.cx;
  const dz = z - zone.cz;
  const maxR = zone.boundR + p;
  if (dx * dx + dz * dz > maxR * maxR) return false;
  const lx = dx * zone.cos - dz * zone.sin;
  const lz = dx * zone.sin + dz * zone.cos;
  const clx = lx < -zone.halfW ? -zone.halfW : lx > zone.halfW ? zone.halfW : lx;
  const clz = lz < -zone.halfL ? -zone.halfL : lz > zone.halfL ? zone.halfL : lz;
  const ex = lx - clx;
  const ez = lz - clz;
  return ex * ex + ez * ez <= p * p;
}

/**
 * 精确 2D SAT 检测：车辆 OBB (cx, cz, halfW, halfL, yaw) 与保护区 OBB 是否相交（零分配）。
 */
export function isOBBIntersectingProtectionZone(cx, cz, halfW, halfL, yaw, zone, y = null, pad = 0) {
  if (!zone || !Number.isFinite(cx) || !Number.isFinite(cz)) return false;
  if (Number.isFinite(y) && (y + 2.4 < zone.yMin || y - 0.5 > zone.yMax)) return false;
  const p = Number.isFinite(pad) && pad > 0 ? pad : 0;
  const vw = Math.max(0.15, (Number(halfW) || 0.9) + p);
  const vl = Math.max(0.15, (Number(halfL) || 1.8) + p);
  const dx = cx - zone.cx;
  const dz = cz - zone.cz;
  const maxR = Math.hypot(vw, vl) + zone.boundR;
  if (dx * dx + dz * dz > maxR * maxR) return false;

  const vYaw = Number.isFinite(yaw) ? yaw : 0;
  const vCos = Math.cos(vYaw);
  const vSin = Math.sin(vYaw);
  const zCos = zone.cos;
  const zSin = zone.sin;

  const cRel = Math.abs(vCos * zCos + vSin * zSin);
  const sRel = Math.abs(vSin * zCos - vCos * zSin);

  // 4 条分离轴检验（保护区 X/Z 轴 + 车辆 X/Z 轴）
  if (Math.abs(dx * zCos - dz * zSin) > zone.halfW + vw * cRel + vl * sRel) return false;
  if (Math.abs(dx * zSin + dz * zCos) > zone.halfL + vw * sRel + vl * cRel) return false;
  if (Math.abs(dx * vCos - dz * vSin) > vw + zone.halfW * cRel + zone.halfL * sRel) return false;
  if (Math.abs(dx * vSin + dz * vCos) > vl + zone.halfW * sRel + zone.halfL * cRel) return false;
  return true;
}

/**
 * 精确 3D 线段 vs 旋转 OBB（Slab 测试，零分配）：
 * 用于检测任意车体（含 8.7m 巴士 / 7.6m 重卡）或玩家站姿是否切入「相机 ↔ 摊位/目标」视线段。
 */
export function isSegmentIntersectingOBB3D(
  ax,
  ay,
  az,
  bx,
  by,
  bz,
  cx,
  cy,
  cz,
  yaw,
  halfW,
  halfL,
  halfH,
  padXZ = 0.85,
  padY = 0.65
) {
  const cosY = Math.cos(yaw || 0);
  const sinY = Math.sin(yaw || 0);

  const dax = ax - cx;
  const day = ay - cy;
  const daz = az - cz;
  const dbx = bx - cx;
  const dby = by - cy;
  const dbz = bz - cz;

  // 转至 OBB 局部坐标
  const p0x = dax * cosY - daz * sinY;
  const p0y = day;
  const p0z = dax * sinY + daz * cosY;

  const p1x = dbx * cosY - dbz * sinY;
  const p1y = dby;
  const p1z = dbx * sinY + dbz * cosY;

  const dx = p1x - p0x;
  const dy = p1y - p0y;
  const dz = p1z - p0z;

  const ex = (Number(halfW) || 0.9) + padXZ;
  const ey = (Number(halfH) || 0.9) + padY;
  const ez = (Number(halfL) || 1.8) + padXZ;

  let tMin = 0;
  let tMax = 1;

  // X slab
  if (Math.abs(dx) < 1e-6) {
    if (p0x < -ex || p0x > ex) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (-ex - p0x) * inv;
    let t2 = (ex - p0x) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Y slab
  if (Math.abs(dy) < 1e-6) {
    if (p0y < -ey || p0y > ey) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (-ey - p0y) * inv;
    let t2 = (ey - p0y) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-6) {
    if (p0z < -ez || p0z > ez) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (-ez - p0z) * inv;
    let t2 = (ez - p0z) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  return tMax >= 0 && tMin <= 1;
}

/**
 * 在保护区列表中查找与指定载具 OBB 相交的第一个保护区（前后端通用）。
 */
export function findZoneBlockingVehicle(zones, cx, cz, vehId, yaw = 0, y = null, opts = null) {
  if (!Array.isArray(zones) || zones.length === 0) return null;
  const fp = getVehicleFootprintById(vehId, opts);
  const pad = Number.isFinite(opts?.pad) ? opts.pad : 0;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (isOBBIntersectingProtectionZone(cx, cz, fp.halfW, fp.halfL, yaw, z, y, pad)) {
      return z;
    }
  }
  return null;
}

/**
 * 计算将位于保护区内的载具推到保护区外最近安全边缘的目标坐标与外法线。
 */
export function computeExitSpotOutsideZone(x, z, clearanceR, zone) {
  if (!zone) return null;
  const r = Math.max(0.6, Number(clearanceR) || 1.6);
  const dx = x - zone.cx;
  const dz = z - zone.cz;
  const lx = dx * zone.cos - dz * zone.sin;
  const lz = dx * zone.sin + dz * zone.cos;
  const penX = zone.halfW - Math.abs(lx);
  const penZ = zone.halfL - Math.abs(lz);
  let outLx = lx;
  let outLz = lz;
  if (penX < penZ) {
    outLx = (lx >= 0 ? 1 : -1) * (zone.halfW + r);
  } else {
    outLz = (lz >= 0 ? 1 : -1) * (zone.halfL + r);
  }
  return {
    x: zone.cx + outLx * zone.cos + outLz * zone.sin,
    z: zone.cz - outLx * zone.sin + outLz * zone.cos,
  };
}

/**
 * 构造基于摊位/机台基准位姿的保护区规格（前向 frontPad、后向 backPad、侧向 sidePad 自动折算成标准 OBB）。
 */
export function buildStallFrontZone({
  id,
  kind = 'venue',
  label = '游戏摊位',
  x,
  y = null,
  z,
  yaw = 0,
  stallHalfW = 2.0,
  stallHalfL = 1.6,
  sidePad = 2.6,
  frontPad = 5.2,
  backPad = 0.8,
  yMin = null,
  yMax = null,
  visualMarking = false,
  markingLabel = '游戏净空 · 禁止停车',
}) {
  const halfW = stallHalfW + sidePad;
  const totalL = stallHalfL * 2 + frontPad + backPad;
  const halfL = totalL * 0.5;
  // 局部 Z 偏移 = 前伸与后伸差值的一半
  const localCenterZ = (frontPad - backPad) * 0.5;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  return normalizeProtectionZone({
    id,
    kind,
    label,
    cx: x + localCenterZ * sinY,
    cz: z + localCenterZ * cosY,
    y,
    halfW,
    halfL,
    yaw,
    yMin: Number.isFinite(yMin) ? yMin : Number.isFinite(y) ? y - 2.4 : -5.0,
    yMax: Number.isFinite(yMax) ? yMax : Number.isFinite(y) ? y + 4.4 : 5.0,
    visualMarking,
    markingLabel,
  });
}

/**
 * 客户端运行时保护区注册中心：
 * - 自动将所有保护区以 `vehicleOnly: true` 注册进 WorldCollision（仅拦车、100% 放行步行）
 * - 为 RemotePlayerManager / PlayerController / CityLivingTraffic / VenueKeepClearMarkings 提供单一实时数组视图
 */
export function createVenueProtectionRegistry({ collision = null, seedCoreZones = true } = {}) {
  const zoneMap = new Map();
  let flatList = [];
  const listeners = new Set();

  function syncCollisionForZone(zone) {
    if (!collision || typeof collision.setDynamicOBB !== 'function') return;
    collision.setDynamicOBB(`venue-keepclear-${zone.id}`, {
      cx: zone.cx,
      cz: zone.cz,
      halfW: zone.halfW,
      halfL: zone.halfL,
      yaw: zone.yaw,
      yMin: zone.yMin,
      yMax: zone.yMax,
      tag: 'venue-keepclear',
      vehicleOnly: true,
    });
  }

  function removeCollisionForId(id) {
    collision?.removeDynamicOBB?.(`venue-keepclear-${id}`);
  }

  function rebuildAndNotify() {
    flatList = Array.from(zoneMap.values());
    for (const fn of listeners) {
      try {
        fn(flatList);
      } catch (err) {
        console.warn('[VenueProtectionZones] listener error:', err);
      }
    }
  }

  function upsertZone(raw, { silent = false } = {}) {
    const z = normalizeProtectionZone(raw);
    if (!z) return null;
    zoneMap.set(z.id, z);
    syncCollisionForZone(z);
    if (!silent) rebuildAndNotify();
    return z;
  }

  function upsertMany(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    let changed = false;
    for (let i = 0; i < list.length; i++) {
      const z = normalizeProtectionZone(list[i]);
      if (!z) continue;
      zoneMap.set(z.id, z);
      syncCollisionForZone(z);
      changed = true;
    }
    if (changed) rebuildAndNotify();
  }

  function removeZone(id, { silent = false } = {}) {
    const key = String(id || '').trim();
    if (!key || !zoneMap.has(key)) return false;
    zoneMap.delete(key);
    removeCollisionForId(key);
    if (!silent) rebuildAndNotify();
    return true;
  }

  function replacePrefixedZones(prefix, list) {
    const pfx = String(prefix || '');
    const nextIds = new Set();
    let changed = false;
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        const z = normalizeProtectionZone(list[i]);
        if (!z) continue;
        nextIds.add(z.id);
        const prev = zoneMap.get(z.id);
        if (
          !prev ||
          Math.abs(prev.cx - z.cx) > 0.05 ||
          Math.abs(prev.cz - z.cz) > 0.05 ||
          Math.abs(prev.halfW - z.halfW) > 0.05 ||
          Math.abs(prev.halfL - z.halfL) > 0.05 ||
          Math.abs(prev.yaw - z.yaw) > 0.02
        ) {
          zoneMap.set(z.id, z);
          syncCollisionForZone(z);
          changed = true;
        }
      }
    }
    for (const id of Array.from(zoneMap.keys())) {
      if (id.startsWith(pfx) && !nextIds.has(id)) {
        zoneMap.delete(id);
        removeCollisionForId(id);
        changed = true;
      }
    }
    if (changed) rebuildAndNotify();
  }

  if (seedCoreZones) {
    upsertMany(CORE_VENUE_PROTECTION_ZONES);
  }

  function getZones() {
    return flatList;
  }

  function findBlockingZoneForOBB(cx, cz, halfW, halfL, yaw = 0, y = null, pad = 0) {
    for (let i = 0; i < flatList.length; i++) {
      if (isOBBIntersectingProtectionZone(cx, cz, halfW, halfL, yaw, flatList[i], y, pad)) {
        return flatList[i];
      }
    }
    return null;
  }

  function findBlockingZoneForVehicle(cx, cz, vehId, yaw = 0, y = null, opts = null) {
    return findZoneBlockingVehicle(flatList, cx, cz, vehId, yaw, y, opts);
  }

  function findBlockingZoneForPoint(x, z, pad = 0, y = null) {
    for (let i = 0; i < flatList.length; i++) {
      if (isPointInProtectionZone(x, z, pad, flatList[i], y)) {
        return flatList[i];
      }
    }
    return null;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function dispose() {
    for (const id of zoneMap.keys()) {
      removeCollisionForId(id);
    }
    zoneMap.clear();
    flatList = [];
    listeners.clear();
  }

  return {
    upsertZone,
    upsertMany,
    removeZone,
    replacePrefixedZones,
    getZones,
    findBlockingZoneForOBB,
    findBlockingZoneForVehicle,
    findBlockingZoneForPoint,
    onChange,
    dispose,
  };
}
