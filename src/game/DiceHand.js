import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeWithVertexColors } from '../player/ProceduralAssetUtils.js';

// Same palette and scale as the walking sleeves. The wrist is on the outside of
// the player's own cup. Nothing is drawn over the five dice or the other hands.
export function createDiceHand(add, look = {}) {
  const skin = look.skin ?? 0xe8ae87;
  const fabric = (look.gender === 'female' ? look.vest : null) ?? look.hoodie ?? 0xe5eded;
  const trim = look.hoodieTrim ?? 0x1f2d3a;
  function part(x, y, z, w, h, d, color, ry = 0, rx = 0) {
    return {
      geo: new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.31),
      pos: [x, y, z],
      rot: [rx, ry, 0],
      color,
      disposeSource: true,
    };
  }
  function piece(name, parts) {
    const mesh = add(mergeWithVertexColors(parts, { name }));
    mesh.visible = false;
    return mesh;
  }
  // Four fingers wrap around the far side. Thumb rests against the near rim.
  const palm = [
    part(0.106, 0.125, 0.016, 0.041, 0.085, 0.113, skin, 0.15, -0.05),
    part(0.119, 0.118, 0.068, 0.058, 0.069, 0.071, skin, 0.42),
    part(0.072, 0.158, 0.075, 0.086, 0.031, 0.037, skin, 0.56),
    part(0.037, 0.156, 0.092, 0.044, 0.028, 0.029, skin, 0.19),
  ];
  for (let i = 0; i < 4; i++) {
    const y = 0.159 - 0.021 * i;
    palm.push(
      part(0.09, y, -0.048, 0.029, 0.021, 0.056, skin, 0.56),
      part(0.061 + 0.005 * i, y, -0.078, 0.023, 0.02, 0.044 - 0.005 * i, skin, 1.02)
    );
  }
  const hand = piece('CupGrip', palm);
  const sleeve = piece('CupSleeve', [
    part(0, 0, 0.027, 0.091, 0.085, 0.056, trim),
    part(0, 0, 0.184, 0.105, 0.103, 0.301, fabric),
  ]);
  const upper = piece('CupUpperArm', [part(0, 0, 0.158, 0.127, 0.124, 0.366, fabric)]);
  const wrist = new THREE.Vector3(),
    elbow = new THREE.Vector3(),
    shoulder = new THREE.Vector3(0.235, 1.255, 1.238);
  const axis = new THREE.Vector3(),
    pole = new THREE.Vector3(),
    forward = new THREE.Vector3(0, 0, 1);
  function segment(mesh, a, b) {
    mesh.position.copy(a);
    mesh.scale.z = axis.subVectors(b, a).length() / 0.319;
    mesh.quaternion.setFromUnitVectors(forward, axis.normalize());
  }
  let progress = 0;
  function update(cup, grab, dt) {
    progress = THREE.MathUtils.clamp(progress + ((grab ? 1 : -1) * dt) / 0.153, 0, 1);
    hand.visible = sleeve.visible = upper.visible = progress > 0;
    if (!hand.visible) return;
    const out = 1 - progress * progress * (3 - 2 * progress);
    hand.quaternion.copy(cup.quaternion);
    hand.position.copy(cup.position);
    hand.position.x += 0.21 * out;
    hand.position.z += 0.58 * out;
    hand.position.y += 0.096 * Math.sin(out * Math.PI) - 0.091 * out;
    wrist.set(0.126, 0.118, 0.087).applyQuaternion(hand.quaternion).add(hand.position);
    // Two linked sleeves, elbow bent outwards and clear of the table edge.
    axis.subVectors(shoulder, wrist);
    const reach = axis.length();
    axis.normalize();
    pole.set(0.73, -0.62, 0.02);
    pole.addScaledVector(axis, -axis.dot(pole)).normalize();
    elbow
      .lerpVectors(wrist, shoulder, 0.5)
      .addScaledVector(pole, Math.sqrt(Math.max(0.002, 0.343 ** 2 - (reach * 0.5) ** 2)));
    elbow.y = Math.max(0.935, elbow.y);
    segment(sleeve, wrist, elbow);
    segment(upper, elbow, shoulder);
  }
  return {
    update,
    dispose() {
      for (const m of [hand, sleeve, upper]) m.geometry.dispose();
    },
  };
}
