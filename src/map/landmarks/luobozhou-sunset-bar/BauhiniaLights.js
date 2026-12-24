import * as THREE from 'three';
import { createGroveBase, cylPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { beam, strip } from './TerraceKit.js';

// Five folded blades echo the bauhinia flower on the stage. Model the lip
// and light from the same cross sections; both faces are seen from above
// the pool and from the river. Keep an opening between adjacent petals.
const profile = [
  // reach, half-span, elevation, fold
  [0.25, 0.115, 0.1, 0.02],
  [1.0, 0.33, 0.23, 0.085],
  [1.92, 0.84, 0.62, 0.21],
  [2.65, 1.02, 1.14, 0.26],
  [3.05, 0.75, 1.44, 0.155],
  [3.23, 0.21, 1.53, 0.06],
];

function petal(parts, lamps, panels, [x, y, z], angle, scale, color) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const point = (r, w) => [x + (c * r - s * w) * scale, z + (s * r + c * w) * scale];
  const vein = profile.map(([r]) => point(r, 0));
  const ridge = profile.map(([, , h]) => y + h * scale);
  for (const sign of [-1, 1]) {
    const rim = profile.map(([r, w]) => point(r, sign * w));
    const heights = profile.map(([, , h, f]) => y + (h - f) * scale);
    const panel = strip(vein, rim, ridge, 0.089, color, { outerTop: heights });
    // Each station of the profile has a ridge and two edges. Store the
    // distance along the fold and the side of the ridge in local UVs so
    // the etched lines follow the petals after batching into world space.
    const pos = panel.geo.attributes.position;
    const uv = new Float32Array(2 * pos.count);
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) - x,
        v = pos.getZ(i) - z;
      uv[2 * i] = (c * u + s * v) / (3.23 * scale);
      uv[2 * i + 1] = Math.abs(-s * u + c * v) < 0.01 ? 0 : sign;
    }
    panel.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    panel.keepUv = true;
    panels.push(panel);
  }
  const [u, v] = point(0.53, 0);
  parts.push(beam([x, y, z], [u, y + 0.91, v], 0.032, 0x7897ba, 5));
  lamps.push(cylPart(0.075, 0.075, 0.126, 6, u, y + 0.93, v, 0xebe8ff));
}

// Original planting pockets hold the feet of a single branching luminaire.
// Vertical sockets are solid to head height; every brace bends above 3.2 m.
export function createBauhiniaLights(options) {
  const { mats, seed, baseHeight, spread } = options;
  const { group, obstacleCircles: feet, anchors } = createGroveBase(options);
  group.name = 'BauhiniaLights_' + seed;
  const structure = [],
    lamps = [],
    panels = [];
  const color = seed % 3 === 1 ? 0xc758ad : seed % 3 === 2 ? 0x7177db : 0x458fca;
  const height = baseHeight * (0.63 + 0.104 * Math.sin(seed * 1.83));
  const { lx: x, lz: z } = feet[0];
  for (const [i, { lx, lz }] of feet.entries()) {
    const central = i === 0;
    const radius = central ? 0.246 : 0.158;
    // Socket, brushed sleeve, inset service ring and tapered shaft.
    structure.push(
      cylPart(0.302, 0.362, 0.65, 8, lx, 0.295, lz, 0x283957),
      cylPart(0.286, 0.328, 0.147, 8, lx, 0.684, lz, 0x587694),
      cylPart(radius * 0.68, radius, 2.563, 8, lx, 2.021, lz, 0x374e70)
    );
    lamps.push(cylPart(0.299, 0.303, 0.054, 8, lx, 0.781, lz, color));
    const a = [lx, 3.228, lz];
    const b = [lx + (x - lx) * 0.29, 3.228 + (height - 3.228) * 0.54, lz + (z - lz) * 0.29];
    const hub = [x, height - (central ? 0 : 0.37), z];
    structure.push(beam(a, b, radius * 0.726, 0x354a72, 8), beam(b, hub, radius * 0.765, 0x435985, 8));
    if (!central) {
      structure.push(cylPart(radius * 0.86, radius * 0.86, 0.177, 8, b[0], b[1], b[2], 0x5b7b9f));
      lamps.push(cylPart(radius * 0.9, radius * 0.9, 0.051, 8, b[0], b[1], b[2], color));
    }
  }
  structure.push(
    cylPart(0.431, 0.235, 0.659, 10, x, height - 0.298, z, 0x334a70),
    cylPart(0.465, 0.462, 0.119, 10, x, height + 0.071, z, 0x52648e)
  );
  lamps.push(cylPart(0.411, 0.388, 0.107, 10, x, height - 0.096, z, color));
  const phase = anchors[0].leanDir;
  for (let j = 0; j < 5; j++) {
    const span = (0.72 + 0.105 * spread) * (1 + 0.1 * Math.sin(phase + j * 5.3));
    petal(structure, lamps, panels, [x, height, z], phase + (2 * Math.PI * j) / 5, span, color);
  }
  const frame = new THREE.Mesh(mergePartsWithColors(structure, 'BauhiniaFrame'), mats.club.metal);
  frame.name = 'BauhiniaFrame';
  frame.userData.obstacle = true;
  frame.userData.skipAnimeOutline = true;
  const light = new THREE.Mesh(mergePartsWithColors(lamps, 'BauhiniaRim'), mats.glowVertexBasic);
  light.name = 'BauhiniaRim';
  light.userData.obstacle = false; // collision-allow-passthrough: flush lenses and narrow illuminated trim above the metal feet
  light.userData.skipAnimeOutline = true;
  const petals = new THREE.Mesh(mergePartsWithColors(panels, 'BauhiniaPetals'), mats.club.bloom);
  petals.name = 'BauhiniaPetals';
  petals.userData.obstacle = false; // collision-allow-passthrough: folded crown above the garden at least 4.7 m overhead
  petals.userData.skipAnimeOutline = true;
  group.add(frame, light, petals);
  return { group, obstacleCircles: feet };
}
