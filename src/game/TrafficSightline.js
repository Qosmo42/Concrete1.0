import { isSegmentIntersectingOBB3D } from './VenueProtectionZones.js';

// 普通跟拍只给镜头与玩家之间的车让视线，不能把迎面停下的实体车也藏起来。
export function trafficOccludesView(slot, ray) {
  if (!ray.hasRay) return false;
  const { x, y, z, yaw, fx, fz, spec } = slot;
  const halfH = (spec.height || 1.7) * 0.5;
  if (!isSegmentIntersectingOBB3D(
    ray.camX, ray.camY, ray.camZ, ray.tgtX, ray.tgtY, ray.tgtZ,
    x, y + halfH, z, yaw, spec.halfW, spec.halfL, halfH, 1.45, 1.05
  )) return false;
  if (ray.hasZone) return true; // 小游戏仍使用完整的镜头保护范围。

  // 在车辆局部坐标里，从未扩大的车身最近点指向玩家。若镜头朝向这张
  // 车面或与它平行，线段到玩家就结束了，碰到的只有扩出来的安全边距。
  const dx = ray.tgtX - x;
  const dz = ray.tgtZ - z;
  const along = dx * fx + dz * fz;
  const across = dx * fz - dz * fx;
  const gapL = along - Math.max(-spec.halfL, Math.min(spec.halfL, along));
  const gapW = across - Math.max(-spec.halfW, Math.min(spec.halfW, across));
  if (gapL === 0 && gapW === 0) return true;
  const vx = ray.tgtX - ray.camX;
  const vz = ray.tgtZ - ray.camZ;
  return gapL * (vx * fx + vz * fz) + gapW * (vx * fz - vz * fx) > 1e-6;
}
