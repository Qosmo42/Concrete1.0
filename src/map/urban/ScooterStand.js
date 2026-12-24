import * as THREE from 'three';
import { createNinebotScooter } from '../../player/NinebotScooter.js';
import { streetFrame, streetParts } from './StreetKit.js';
import { shadePatches } from './StreetGarden.js';
import { streetCameraBox } from './StreetCamera.js';

// 从车库的共享原型取不带灯效的停车姿态。每批同一车架、同款轮毂，仅漆色按实例改变。
// 车身、底盘及车轮按实物几何进障碍网格，不把空车位、车把上方和停车线封死。
export function parkScooters(parent, lib, sites, name) {
  if (!sites.length) return;
  const prototype = createNinebotScooter(lib, { isRemote: true });
  const { bodyPaintMesh, chassisMesh, frontWheel, rearWheel, forkMesh, kickstand } = prototype.parts;
  prototype.group.updateMatrixWorld(true);
  const q = new THREE.Quaternion(),
    v = new THREE.Vector3(),
    m = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0),
    scale = new THREE.Vector3(1, 1, 1);
  for (const [index, batch] of [
    [bodyPaintMesh],
    [chassisMesh],
    [frontWheel, rearWheel],
    [forkMesh],
    [kickstand],
  ].entries()) {
    const { geometry, material } = batch[0];
    const row = new THREE.InstancedMesh(geometry, material, batch.length * sites.length);
    row.userData = { obstacle: index < 4, walkable: false, noMerge: true, keepCpuGeometry: true };
    row.name = name + 'ParkedBikes' + index;
    row.castShadow = index === 0;
    row.receiveShadow = true;
    for (let i = 0; i < sites.length; i++) {
      const { x, y, z, yaw, color } = sites[i];
      for (let k = 0; k < batch.length; k++) {
        m.compose(v.set(x, y + 0.006, z), q.setFromAxisAngle(up, yaw), scale);
        row.setMatrixAt(i * batch.length + k, m.multiply(batch[k].matrixWorld));
      }
      if (index === 0) row.setColorAt(i, new THREE.Color(color));
    }
    row.computeBoundingSphere();
    parent.add(row);
  }
  prototype.dispose();
  const trim = streetParts(),
    shadows = [];
  for (const { x, y, z, yaw } of sites) {
    const p = streetFrame(x, y, z, yaw);
    p.box(trim(0xe4cc8d), 0, 0.023, -1.157, 0.864, 0.026, 0.078);
    for (const side of [-1, 1]) p.box(trim(0xded6bc), side * 0.488, 0.025, -0.077, 0.053, 0.029, 2.206);
    streetCameraBox(lib, x, y, z, yaw, 0.51, 1.19, 1.62);
    shadows.push({ x, y: y + 0.045, z, r: 0.687, depth: 1.274, alpha: 0.46, yaw });
  }
  trim.finish(parent, name + 'BikeStalls', lib, { fill: 0.26 });
  shadePatches(parent, lib, shadows, name + 'WheelShade');
}
