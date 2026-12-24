import { PLINTH_BOUNDS } from '../map/MapBounds.js';

// 相机朝北。用实际视锥包住底座和地王塔顶，给近岸保留透视余量。
export function fitCityOverview(camera = {}) {
  const { minX, maxX, minZ, maxZ, bottomY } = PLINTH_BOUNDS;
  const halfX = (maxX - minX) / 2, halfZ = (maxZ - minZ) / 2;
  const tilt = 12 * Math.PI / 180;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const tanV = Math.tan((camera.fov || 42) * Math.PI / 360) / (camera.zoom || 1);
  const tanH = tanV * (camera.aspect || 16 / 9);
  const range = Math.max(halfX / tanH, halfZ * cos / tanV);
  const south = halfZ * halfZ * sin / range;
  const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2 + south;
  let distance = 0;
  for (const z of [minZ - centerZ, maxZ - centerZ]) {
    for (const y of [bottomY, 320]) {
      const towardEye = y * cos + z * sin;
      const projectedHeight = Math.abs(y * sin - z * cos);
      distance = Math.max(distance, towardEye + Math.max(halfX / tanH, projectedHeight / tanV) / 0.94);
    }
  }
  return {
    position: [centerX, distance * cos, centerZ + distance * sin],
    target: [centerX, 0, centerZ],
  };
}

// 保留街面天气与移动端雾距。随高度平滑拉远雾带，消除飞过 420m 时的突变。
export function cityFogRange(source, height, capNear, capFar) {
  const far = capFar != null ? Math.min(source.fogFar, capFar) : source.fogFar;
  const near = capNear != null ? Math.min(source.fogNear, capNear) : source.fogNear;
  const y = Number.isFinite(height) ? Math.max(0, height) : 0;
  const t = Math.min(1, Math.max(0, (y - 160) / 740));
  const blend = t * t * (3 - 2 * t);
  return {
    near: near + Math.max(0, y * 1.25 + 420 - near) * blend,
    far: far + Math.max(0, y * 3.7 + 1350 - far) * blend,
  };
}
