import * as THREE from 'three';
import { boxPart, cylPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { beam } from './TerraceKit.js';

// Folded fins on the outside of the existing rope rails. Below head height
// they stay inside the pier rail boxes (x -7.35 / -.65, half-width .22).
export function addPierLighting(group, mats, deck) {
  const structure = [],
    light = [];
  for (const side of [-1, 1]) {
    const frame = 0x63839e,
      trim = 0xb6d0da,
      accent = side < 0 ? 0xff438c : 0x4fe6ff;
    for (let i = 0; i < 5; i++) {
      const gap = 3.16;
      const z = 117.52 - i * gap;
      const x = -4 + side * 3.41;
      const base = [x, deck + 0.46, z];
      const rise = i === 4 ? 1.61 : i === 3 ? 0.76 : 0;
      const elbow = [x, deck + 2.75 + rise * 0.7, z];
      const crest = [x - side * (i === 4 ? 0.37 : 0.82), deck + 3.79 + rise, z - 0.21];
      const tip = [x - side * (i === 4 ? 1.21 : 1.48 + 0.19 * Math.sin(i * 0.92)), deck + 4.23 + rise, z - 0.69];
      const points = [base, elbow, crest, tip];
      structure.push(
        cylPart(0.148, 0.151, 0.28, 10, x, deck + 0.14, z, frame),
        cylPart(0.126, 0.149, 0.31, 10, x, deck + 0.395, z, trim),
        boxPart(0.18, 0.36, 0.255, x, deck + 2.61, z, 0x335678)
      );
      for (let j = 0; j < 3; j++) {
        const a = points[j],
          b = points[j + 1];
        const edge = ([px, py, pz]) => [px - 0.069 * side, py - 0.026, pz + 0.084];
        structure.push(beam(a, b, 0.111, frame, 8));
        light.push(beam(edge(a), edge(b), 0.044, accent, 7));
      }
      const extra = [x + side * 0.38, deck + 3.42 + rise * 0.74, z - 0.37];
      structure.push(beam(elbow, extra, 0.066, trim), beam(extra, crest, 0.068, frame));
      light.push(beam(extra, tip, 0.027, accent));
      for (const y of [0.57, 0.72, 2.56, 2.69]) {
        light.push(cylPart(0.123, 0.123, 0.039, 9, x, deck + y, z, accent));
      }
      // A recessed runner joins the lights on the five ribs.
      if (i < 4) {
        structure.push(beam([x, deck + 2.55, z], [x, deck + 2.55, z - gap], 0.044, frame));
        light.push(beam([x, deck + 2.49, z - 0.08], [x, deck + 2.49, z - gap + 0.08], 0.021, accent));
      }
    }
  }
  function add(parts, mat, name) {
    const mesh = new THREE.Mesh(mergePartsWithColors(parts, name), mat);
    mesh.name = name;
    mesh.userData.obstacle = false; // collision-allow-passthrough: lighting in existing rail envelopes and overhead above 2.49 m
    mesh.userData.skipAnimeOutline = true;
    group.add(mesh);
  }
  add(structure, mats.club.metal, 'ArrivalFins');
  add(light, mats.glowVertexBasic, 'ArrivalLines');
}
