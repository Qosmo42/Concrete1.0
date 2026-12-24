import { pointInRing } from '../MapBounds.js';
import { JIAHE } from './JiahePlan.js';
import { SHUGUANG } from './ShuguangPlan.js';

// 小街坊的地块按同一朝向生成建筑、路面退让和碰撞。原图里的楼号和基础数据均保留。
export function shophouseLots(plan) {
  return plan.map(([x, z, w, d, yaw, floors, style, source], id) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const ring = [
      [-0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
      [0.5, -0.5],
    ].map(([i, k]) => [x + c * i * w + s * k * d, z - s * i * w + c * k * d]);
    const pitch = style === 'mall' || style === 'market' ? 3.73 : 3.086;
    const height = 4.375 + pitch * (floors - 1);
    return { id, style, ring, x, z, w, d, yaw, pitch, floors, height, source };
  });
}

// 后续更新地图时保留新测绘的道路和房屋。旋转到地块局部，按矩形两轴和线段法线判交。
// 用地块外包框限制候选数量，不为少量手绘楼栋建立全城永久索引。
function occupied(lot, paths) {
  const { x, z, w, d, yaw } = lot;
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    radius = (w + d) * 0.5 + 1;
  const local = ([a, b]) => [(a - x) * c - (b - z) * s, (a - x) * s + (b - z) * c];
  for (const { line, pad, closed, minX, maxX, minZ, maxZ } of paths) {
    if (x + radius < minX || x - radius > maxX || z + radius < minZ || z - radius > maxZ) continue;
    if (closed && pointInRing(x, z, line)) return true;
    const u = w * 0.5 + pad,
      v = d * 0.5 + pad;
    let [a, b] = local(closed ? line[line.length - 1] : line[0]);
    for (let i = closed ? 0 : 1; i < line.length; i++) {
      const [h, k] = local(line[i]);
      if (
        Math.min(a, h) < u &&
        Math.max(a, h) > -u &&
        Math.min(b, k) < v &&
        Math.max(b, k) > -v &&
        Math.abs(a * k - b * h) <= u * Math.abs(k - b) + v * Math.abs(h - a)
      )
        return true;
      a = h;
      b = k;
    }
  }
  return false;
}

function candidates(geometryData, built, lots) {
  const paths = [];
  const loX = Math.min(...lots.map((p) => p.x)) - 72,
    hiX = Math.max(...lots.map((p) => p.x)) + 72;
  const loZ = Math.min(...lots.map((p) => p.z)) - 72,
    hiZ = Math.max(...lots.map((p) => p.z)) + 72;
  function include(line, pad, closed) {
    if (!line?.length) return;
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < line.length; i++) {
      const x = line[i][0],
        z = line[i][1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    if (minX > hiX || maxX < loX || minZ > hiZ || maxZ < loZ) return;
    paths.push({ line, pad, closed, minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad });
  }
  for (const road of geometryData.roads) include(road.path, (road.width || 0) * 0.5 + 0.41, false);
  for (const i of built) include(geometryData.buildings[i]?.ring, 1.56, true);
  return paths;
}

function reserve(geometryData, mapCtx, plan, facade) {
  const built = mapCtx.renderedBuildingIndices;
  const stock = geometryData.buildings;
  const blocks = [];
  const lots = shophouseLots(plan);
  const paths = candidates(geometryData, built, lots);
  for (const lot of lots) {
    if (lot.source != null && built.has(lot.source)) continue;
    if (occupied(lot, paths)) continue;
    const base = mapCtx.sampleHeight(lot.x, lot.z);
    const rim = lot.ring.map(([x, z]) => mapCtx.sampleHeight(x, z));
    const index = stock.length;
    stock.push({ ring: lot.ring, base, height: lot.height, zone: 'core', facade });
    built.add(index);
    blocks.push({ ...lot, index, base, foot: Math.min(base, ...rim) - 1.54 });
  }
  return blocks;
}

// 等基础楼宇（含可选烘焙）组装完成再登记。共用原有树位、路边设施、碰撞和导航。
export function prepareShophouses(geometryData, mapCtx) {
  if (mapCtx.jiaheBlocks || !(mapCtx.renderedBuildingIndices instanceof Set)) return;
  mapCtx.jiaheBlocks = reserve(geometryData, mapCtx, JIAHE, 'jiahe-block');
  mapCtx.shuguangBlocks = reserve(geometryData, mapCtx, SHUGUANG, 'shuguang-block');
}
