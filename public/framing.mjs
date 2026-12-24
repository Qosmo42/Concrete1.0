import { Vector3, MathUtils } from './vendor/three/three.module.js';

// Fit the projection of each *visible* mesh box (not the world AABB of the
// whole project). This also handles a tall, narrow Codex browser pane.
export function frameFor(camera, records, rig, values, fit = {}) {
  const d = fit.direction ?? { x:1.15, y:-1.55, z:1.08 };
  const back = new Vector3(d.x, d.y, d.z).normalize();
  if (Math.hypot(back.x, back.y) < 1e-6) back.set(0, -1e-5, back.z).normalize();
  const right = new Vector3(-back.y, back.x, 0).normalize();
  const up = new Vector3().crossVectors(back, right);
  const ids = fit.partIds ? new Set(fit.partIds) : null;
  const targets = [...records].filter(([id, { group }]) => group.visible && (!ids || ids.has(id)));
  if (!targets.length) return null;
  const slope = Math.tan(MathUtils.degToRad(camera.fov / 2)) / (fit.padding ?? 1.15);
  const sx = slope * camera.aspect;
  const point = new Vector3();
  let maxX = -Infinity, minX = Infinity, maxY = -Infinity, minY = Infinity, minZ = Infinity, maxZ = -Infinity;
  function sample() {
    rig.root.updateMatrixWorld(true);
    for (const [, { mesh }] of targets) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      for (let i = 0; i < 8; i++) {
        point.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld);
        const x = point.dot(right), y = point.dot(up), z = point.dot(back);
        minX = Math.min(minX, x - z*sx); maxX = Math.max(maxX, x + z*sx);
        minY = Math.min(minY, y - z*slope); maxY = Math.max(maxY, y + z*slope);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
    }
  }
  sample();
  if (fit.poses?.length) {
    try {
      for (const pose of fit.poses) { rig.pose({ ...values, ...pose }); sample(); }
    } finally { rig.pose(values); rig.root.updateMatrixWorld(true); }
  }
  const z = (minZ + maxZ) / 2;
  const target = new Vector3().addScaledVector(right, (minX + maxX) / 2)
    .addScaledVector(up, (minY + maxY) / 2).addScaledVector(back, z);
  const distance = Math.max((maxX - minX) / (2*sx), (maxY - minY) / (2*slope), maxZ + 1) - z;
  return { target, position:target.clone().addScaledVector(back, distance) };
}
