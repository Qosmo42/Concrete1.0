import * as THREE from 'three';
import { BOWL } from './ClubPlan.js';

// Also anchors the soft contact shadows baked into the resin.
export const DANCE_GUESTS = Object.freeze([
  // 舞池北侧前排与中排热舞圈（面朝西侧水晶 DJ 立方）
  { lx: -5.8, ly: BOWL.floor + 0.003, lz: -40.2, yaw: -1.25, style: 0 },
  { lx: -3.4, ly: BOWL.floor + 0.003, lz: -41.4, yaw: -1.4, style: 1 },
  { lx: -0.9, ly: BOWL.floor + 0.003, lz: -41.9, yaw: -1.52, style: 2 },
  { lx: 2.1, ly: BOWL.floor + 0.003, lz: -41.2, yaw: -1.68, style: 3 },
  { lx: 4.9, ly: BOWL.floor + 0.003, lz: -40.0, yaw: -1.78, style: 4 },
  { lx: -4.6, ly: BOWL.floor + 0.003, lz: -38.9, yaw: -1.35, style: 5 },
  { lx: -1.5, ly: BOWL.floor + 0.003, lz: -39.2, yaw: -1.58, style: 0 },
  { lx: 2.8, ly: BOWL.floor + 0.003, lz: -38.8, yaw: -1.65, style: 2 },
  { lx: 6.4, ly: BOWL.floor + 0.003, lz: -37.8, yaw: -1.6, style: 1 },
  // 舞池南侧前排与中排热舞圈
  { lx: -5.6, ly: BOWL.floor + 0.003, lz: -31.8, yaw: -1.85, style: 3 },
  { lx: -3.0, ly: BOWL.floor + 0.003, lz: -30.5, yaw: -1.72, style: 4 },
  { lx: -0.4, ly: BOWL.floor + 0.003, lz: -30.2, yaw: -1.6, style: 5 },
  { lx: 2.4, ly: BOWL.floor + 0.003, lz: -30.9, yaw: -1.48, style: 0 },
  { lx: 5.1, ly: BOWL.floor + 0.003, lz: -32.2, yaw: -1.38, style: 1 },
  { lx: -4.2, ly: BOWL.floor + 0.003, lz: -33.2, yaw: -1.76, style: 2 },
  { lx: -1.1, ly: BOWL.floor + 0.003, lz: -32.9, yaw: -1.56, style: 4 },
  { lx: 3.0, ly: BOWL.floor + 0.003, lz: -33.3, yaw: -1.5, style: 5 },
  { lx: 6.8, ly: BOWL.floor + 0.003, lz: -34.6, yaw: -1.55, style: 3 },
]);

// Two separate bounds keep the pool crowd out of the dance floor draw list
// and vice versa. Poses are local to the island. Only instance matrices travel
// to the GPU, so each dancer can have an independent shoulder and elbow.
export function createDanceEnsemble({ group, specs, palettes, bodies, sleeves, wrists, sticks, cloth, glow, tag }) {
  const batches = [];
  const players = [];
  const tint = new THREE.Color();

  function section(indices) {
    const bounds = new THREE.Box3();
    for (const index of indices) {
      const { lx, ly, lz } = specs[index];
      bounds.expandByPoint(new THREE.Vector3(lx, ly + 1, lz));
    }
    bounds.expandByScalar(2.1);
    function batch(geometry, material, count) {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = 'ClubGuests_' + geometry.name;
      tag(mesh, 'club dance ensemble');
      mesh.userData.skipAnimeOutline = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.boundingBox = bounds;
      mesh.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      group.add(mesh);
      batches.push(mesh);
      return mesh;
    }
    const hands = batch(wrists, cloth, indices.length * 2);
    const lights = batch(sticks, glow, indices.length * 2);
    let handIndex = 0;
    palettes.forEach((palette, style) => {
      const roles = indices.filter((index) => specs[index].style === style);
      if (!roles.length) return;
      const bodiesBatch = batch(bodies[style], cloth, roles.length);
      const sleevesBatch = batch(sleeves[style], cloth, roles.length * 2);
      roles.forEach((index, row) => {
        const spec = specs[index];
        const root = new THREE.Object3D();
        root.position.set(spec.lx, spec.ly, spec.lz);
        root.rotation.order = 'YXZ';
        const arms = [-1, 1].map((side, col) => {
          const shoulder = new THREE.Object3D(),
            elbow = new THREE.Object3D(),
            tip = new THREE.Object3D();
          shoulder.position.set(0.205 * side, 1.181, 0.01);
          shoulder.rotation.order = 'ZXY';
          elbow.position.y = 0.276;
          tip.position.set(0, 0.262, 0.026);
          root.add(shoulder);
          shoulder.add(elbow);
          elbow.add(tip);
          const id = handIndex++;
          hands.setColorAt(id, tint.setHex(palette.skin));
          lights.setColorAt(id, tint.setHex(palette.accent));
          return { shoulder, elbow, tip, side, id, sleeve: row * 2 + col };
        });
        players.push({
          root,
          arms,
          row,
          spec,
          bodiesBatch,
          sleevesBatch,
          hands,
          lights,
          index,
          phase: index * 2.4,
          size: 0.94 + (index % 4) * 0.04,
        });
      });
    });
  }
  const indices = specs.map((_, i) => i);
  section(indices.filter((i) => specs[i].lz < 0));
  section(indices.filter((i) => specs[i].lz >= 0));

  function animate(t, phase, kick, hype, drop, night) {
    const beat = phase * 2 * Math.PI;
    const energy = drop ? 1 : Math.min(1, hype * 0.95 + kick * 0.12);
    const together = drop ? 1 : THREE.MathUtils.smoothstep(hype, 0.65, 0.92);
    cloth.emissive.setRGB(0.024 + 0.024 * kick, 0.011 + 0.013 * hype, 0.028 + 0.033 * energy).multiplyScalar(night);
    cloth.color.setScalar(1 + night * (0.68 + 0.44 * kick));
    for (const d of players) {
      const { root, spec, index: i, phase: seed, size } = d;
      const swing = Math.sin(t * (2.25 + 0.11 * (i % 4)) + seed);
      const pulse = Math.sin(beat + 0.27 * Math.sin(seed));
      const lead = Math.sin(t * 1.34 + seed);
      // Most feet stay planted between accents. Different guests take a jump
      // on different bars, joining the same downbeat during a drop.
      const leap = drop ? 1 : i % 4 === 0 ? 0.26 * energy : 0;
      root.position.y = spec.ly + leap * 0.28 * Math.sin(phase * Math.PI) ** 2;
      root.rotation.y = spec.yaw + swing * (0.16 + energy * 0.13) + lead * 0.11;
      root.rotation.z = (0.028 + 0.046 * energy) * Math.sin(t * 2.86 + seed);
      root.rotation.x = 0.012 + (0.019 + 0.024 * energy) * pulse;
      root.scale.set(size, size * (1 - (0.014 + 0.024 * energy) * kick), size);
      for (const arm of d.arms) {
        const { side, shoulder, elbow, tip } = arm;
        const lifted = 0.5 + 0.5 * Math.sin(t * (0.97 + 0.12 * (i % 3)) + seed + side * 1.43);
        const lift = THREE.MathUtils.lerp(THREE.MathUtils.smoothstep(lifted, 0.13, 0.93), 1, together);
        const wave = Math.sin(t * 5.3 + seed + side * (1 - together));
        shoulder.rotation.x = 2.3 - 2.04 * lift + (0.16 + 0.2 * energy) * wave;
        shoulder.rotation.z = -side * (0.31 + 0.14 * swing + 0.15 * pulse * lift);
        elbow.rotation.x = -0.91 + 0.78 * lift + 0.15 * wave;
        elbow.rotation.z = side * (0.17 + 0.12 * lead);
        tip.rotation.x = 0.15 + 0.23 * wave;
      }
      root.updateMatrixWorld(true);
      d.bodiesBatch.setMatrixAt(d.row, root.matrixWorld);
      for (const arm of d.arms) {
        d.sleevesBatch.setMatrixAt(arm.sleeve, arm.shoulder.matrixWorld);
        d.hands.setMatrixAt(arm.id, arm.elbow.matrixWorld);
        d.lights.setMatrixAt(arm.id, arm.tip.matrixWorld);
      }
    }
    for (const batch of batches) batch.instanceMatrix.needsUpdate = true;
  }
  animate(0, 0, 0, 0, false, 0);
  return {
    group,
    animate,
    dispose() {
      for (const batch of batches) batch.dispose();
    },
  };
}
