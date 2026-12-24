// 滨江东路的云轨入口、人行横道和候车亭共用同一组测点，不依赖 three.js 或站台的加载顺序。
// X 轴向东，Z 轴向南。轨道不平行于路缘，电梯沿轨道法线定位，街具则沿道路切线定位。
export const BAYVIEW_STATION = Object.freeze({
  id: 'dongmen-bayview',
  center: Object.freeze([-46, 18, 410]),
  dir: Object.freeze([-0.78, 0.62]),
  elevatorLateralDist: 12.2,
  // 路面 -2.00，路缘高 0.16。前坪顶面再比基底高 4 厘米，略高于相接的人行道。
  apronBaseY: -1.86,
});

export const ENTRY_PAD_OFFSET = 1.35;
export const ELEVATOR_SHAFT_SIZE = 3.2;

const { center, dir, elevatorLateralDist, apronBaseY } = BAYVIEW_STATION;
const padDist = (elevatorLateralDist + ELEVATOR_SHAFT_SIZE / 2 + ENTRY_PAD_OFFSET) / Math.hypot(...dir);
export const BAYVIEW_GOAL = Object.freeze({
  x: center[0] - dir[1] * padDist,
  y: apronBaseY + 0.04,
  z: center[2] + dir[0] * padDist,
  name: '龙城云轨 · 东门·湾景站',
});

// 取电梯前方的滨江东路中心折点。沿道路向西为正，垂直道路向公寓为正。
const cx = -60.7375, cz = 390.475;
const len = Math.hypot(-4.21875, 2.6875);
const ux = -4.21875 / len, uz = 2.6875 / len;
const rx = -uz, rz = ux;
function roadside(along, across) {
  return Object.freeze({ x: cx + ux * along + rx * across, z: cz + uz * along + rz * across });
}
export const BAYVIEW_SHELTER = Object.freeze({
  ...roadside(6.8, 9.3),
  yaw: Math.atan2(-rx, -rz),
});
const plazaTree = roadside(9.9, 13.2);
const riverTree = roadside(5.15, -12.4);
const vergeTree = roadside(-4.9, 7.17);

// 仅移开正挡在进站路径和候车亭里的树。保留树种、朝向、随机序列和其他地区的全部种植点。
export function bayviewPlanting(x, z, verge = false) {
  if (x < -70 || x > -51 || z < 378 || z > 402) return null;
  const along = (x - cx) * ux + (z - cz) * uz;
  if (Math.abs(along) > 2.65) return null;
  const across = (x - cx) * rx + (z - cz) * rz;
  if (verge) return across > 6 && across < 8.1 ? vergeTree : null;
  if (across < -6.1 && across > -13.5) return riverTree;
  if (across > 8.1 && across < 11.4) return plazaTree;
  return null;
}

// 站前横道是路段中部的人行通道。提前写入通用横道索引，纵向车道线、护栏和自动街具均能避让。
export function addBayviewCrossing(roads, placed, footprint, paint, rect) {
  const road = roads.find(r => r.name === '滨江东路' &&
    r.pts?.some(([x, z]) => Math.abs(x - cx) < 0.01 && Math.abs(z - cz) < 0.01));
  if (!road || placed.some(c => Math.hypot(c.x - cx, c.z - cz) < 28)) return;
  const k = road.pts.findIndex(([x, z]) => Math.abs(x - cx) < 0.01 && Math.abs(z - cz) < 0.01);
  const deck = road.frames?.yDeckArr?.[k];
  if (!Number.isFinite(deck) || Math.abs(road.width - 11.4) > 0.05) return;
  const halfW = road.width * 0.5;
  // 验证两侧停止线和整幅横道仍在同一段沥青上，路网改动后不在空地上留标线。
  for (const u of [-2.8, 0, 2.8]) {
    for (const r of [0, halfW - 0.3, -halfW + 0.3]) {
      const { x, z } = roadside(u, r);
      if (!footprint.isInsideAny(x, z, 0, 1) || footprint.isInsideOther(x, z, road.id, k, 0.4, 1)) return;
    }
  }
  const stripe = (u, r, length, width) => {
    const { x, z } = roadside(u, r);
    rect(paint, x, deck + 0.032, z, ux, uz, length, rx, rz, width);
  };
  for (let i = -6; i <= 6; i++) stripe(0, i * 0.81, 3.2, 0.42);
  for (const side of [-1, 1]) stripe(side * 2.65, -side * halfW / 2, 0.34, halfW - 0.62);
  placed.push({
    x: cx, z: cz, ux, uz, rx, rz, halfW, roadWidth: road.width,
    radius: 3.65, uMin: -2.9, uMax: 2.9, isCustom: true,
  });
}
