import * as THREE from 'three';
import { createBlobShadow } from './ProceduralAssetUtils.js';

// Only the local player's near model needs this. The chassis and tyre
// footprints share the existing radial texture, material and a single draw.
const patches = new WeakMap();

function makePatch(vehicle, dims, bike) {
  const mesh = createBlobShadow(0.5, 0.5, 0.56);
  const rear = (bike ? vehicle.parts?.rearWheel : vehicle.parts?.rearLeftWheel)?.position;
  const track = bike ? 0 : Math.abs(rear?.x ?? dims.track * 0.5);
  const rearZ = rear?.z ?? -dims.wheelBase * 0.5;
  const positions = [];
  const uv = [];
  const indices = [];
  function add(x, z, rx, rz) {
    const i = positions.length / 3;
    positions.push(x - rx, 0, z - rz, x - rx, 0, z + rz, x + rx, 0, z + rz, x + rx, 0, z - rz);
    uv.push(0, 0, 0, 1, 1, 1, 1, 0);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  add(0, 0, dims.width * (bike ? 0.74 : 0.82), dims.length * 0.74);
  for (const z of [rearZ, rearZ + dims.wheelBase]) {
    if (bike) add(0, z, 0.235, 0.36);
    else {
      add(-track, z, 0.4, 0.48);
      add(track, z, 0.4, 0.48);
    }
  }

  // Leave the shared plane untouched. This small index buffer belongs to
  // the vehicle, so lifting the front wheel cannot affect another bike.
  mesh.geometry = new THREE.BufferGeometry();
  mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.geometry.setIndex(indices);
  mesh.name = 'VehicleGroundContact';
  mesh.userData.keepWorldLayer = true;
  mesh.raycast = () => {};
  vehicle.group.add(mesh);
  patches.set(vehicle, mesh);
  return mesh;
}

export function syncVehicleGroundContact(vehicle, dims, motion, bike) {
  let mesh = patches.get(vehicle);
  if (!motion.grounded || motion.tippedOver || vehicle.getLod?.() > 0 || !vehicle.group.visible) {
    if (mesh) mesh.visible = false;
    return;
  }
  if (!mesh) mesh = makePatch(vehicle, dims, bike);
  mesh.visible = true;
  if (bike) {
    // The last quad lies below the front tyre.
    mesh.geometry.setDrawRange(0, motion.wheelie > 0.08 ? 12 : 18);
  } else {
    // Match the road's crossfall, excluding the sprung body's roll.
    mesh.rotation.z = vehicle.parts?.bodyPivot ? 0 : -(motion.bodyRoll || 0);
  }
}
