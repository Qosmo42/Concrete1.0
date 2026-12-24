import { Box3, Ray, Vector3 } from 'three';

// 摊位顶篷、商铺及檐口按造型尺寸登记。缩短肩后镜头，不修改地面碰撞和移动。
// 采样范围在肩部到镜头之间，沿袭车站镜头的贴墙规则。区域按材料库分开，便于重建世界。
const sets = new WeakMap();
function sightlines(lib) {
  if (!sets.has(lib)) sets.set(lib, []);
  return sets.get(lib);
}

export function streetCameraBox(lib, x, y, z, yaw, width, height, depth) {
  const w = width / 2 + 0.19,
    d = depth / 2 + 0.19;
  sightlines(lib).push({
    x,
    z,
    c: Math.cos(yaw),
    s: Math.sin(yaw),
    r: Math.hypot(w, d),
    box: new Box3(new Vector3(-w, y - 0.12, -d), new Vector3(w, y + height + 0.19, d)),
  });
}

export function streetCamera(lib) {
  const boxes = sightlines(lib),
    ray = new Ray(),
    hit = new Vector3();
  return {
    limitCameraDistance(x, y, z, dx, dy, dz, limit) {
      for (const { x: cx, z: cz, c, s, box, r } of boxes) {
        const a = x - cx,
          b = z - cz;
        if (a * a + b * b > (limit + r) ** 2 || y > box.max.y + limit || y < box.min.y - limit) continue;
        const o = ray.origin.set(c * a - s * b, y, s * a + c * b);
        const v = ray.direction.set(c * dx - s * dz, dy, s * dx + c * dz);
        if (box.containsPoint(o)) {
          if (o.x * v.x + o.z * v.z < 0) limit = Math.min(limit, 0.49);
        } else if (ray.intersectBox(box, hit)) {
          limit = Math.min(limit, Math.max(0.49, hit.distanceTo(o)));
        }
      }
      return limit;
    },
  };
}
