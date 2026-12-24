import * as THREE from 'three';
import { boxPart, cylPart } from './LuobozhouBarKit.js';
import { segment } from './TerraceKit.js';

export const RIVER = 0x42e8ff,
  CLUB = 0xff438a;

// A continuous extruded handrail, recessed diffuser and kick plate. The
// divided lights on the pedestals are lenses inside the metal, not bright
// unshaded posts silhouetted over the stage.
export function createGalleryRail(kit, glass) {
  const bars = [],
    colors = [],
    lamps = [],
    lightColors = [];
  const panes = [],
    uv = [],
    indices = [];
  const joints = [];
  const steel = 0x394968;
  function span(a, b, count, tint) {
    const { nx, nz, length } = segment([a[0], a[2]], [b[0], b[2]]);
    const warm = tint === CLUB;
    const shade = warm ? 0x7d3869 : 0x215b80;
    const shine = warm ? 0xf289ce : 0x8edcff;
    const point = (s, x, y) => [
      a[0] + (b[0] - a[0]) * s + nx * x,
      a[1] + (b[1] - a[1]) * s + y,
      a[2] + (b[2] - a[2]) * s + nz * x,
    ];
    function section(edges) {
      for (let j = 0; j < edges.length; j++) {
        const [x, y, hex, lit] = edges[j];
        const [u, v] = edges[(j + 1) % edges.length];
        const start = 0.048 / length,
          end = 1 - start;
        const p = point(start, x, y),
          q = point(start, u, v),
          r = point(end, u, v),
          s = point(end, x, y);
        (lit ? lamps : bars).push(...p, ...q, ...r, ...p, ...r, ...s);
        const col = new THREE.Color(hex);
        for (let i = 0; i < 6; i++) (lit ? lightColors : colors).push(col.r, col.g, col.b);
      }
    }
    // A satin upper face with two machined highlights and a down-facing lip.
    section([
      [-0.048, 0.968, steel],
      [0.048, 0.968, shade],
      [0.061, 0.981, tint, 1],
      [0.061, 1.012, shine],
      [0.082, 1.025, steel],
      [0.082, 1.078, 0xb4ccee],
      [0.054, 1.097, 0x607594],
      [-0.054, 1.097, 0xb4ccee],
      [-0.082, 1.078, steel],
      [-0.082, 1.025, shine],
      [-0.061, 1.012, tint, 1],
      [-0.061, 0.981, shade],
    ]);
    section([
      [-0.054, -0.018, steel],
      [0.054, -0.018, steel],
      [0.054, 0.071, tint, 1],
      [0.054, 0.087, shade],
      [0.069, 0.099, steel],
      [0.069, 0.14, shine],
      [0.046, 0.161, 0x657897],
      [-0.046, 0.161, shine],
      [-0.069, 0.14, steel],
      [-0.069, 0.099, shade],
      [-0.054, 0.087, tint, 1],
      [-0.054, 0.071, steel],
    ]);
    if (a[1] === b[1]) {
      section([
        [-0.101, -0.304, steel],
        [0.101, -0.304, shade],
        [0.101, -0.236, tint, 1],
        [0.101, -0.184, steel],
        [0.101, -0.06, 0x8097b1],
        [0.066, -0.032, steel],
        [-0.066, -0.032, 0x8097b1],
        [-0.101, -0.06, steel],
        [-0.101, -0.184, tint, 1],
        [-0.101, -0.236, shade],
      ]);
    }
    // The glazing follows the incline between each post. Both faces meet inside
    // the retaining profiles, with a full return at every end.
    const glassU = warm ? 2 : 0;
    for (let j = 0; j < count; j++) {
      const n = panes.length / 3;
      for (const x of [-0.012, 0.012]) {
        for (const t of [0, 1]) {
          const s = (j + t) / count + ((t ? -1 : 1) * 0.056) / length;
          for (const v of [0, 1]) {
            panes.push(...point(s, x, 0.151 + 0.824 * v));
            uv.push(t + glassU, v);
          }
        }
      }
      for (const [i, j, k, l] of [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [1, 3, 7, 5],
        [0, 4, 6, 2],
      ])
        indices.push(n + i, n + j, n + k, n + i, n + k, n + l);
    }
  }
  function post(x, y, z, yaw, tint) {
    // Stair heads, bends and tangent joints share one physical post.
    if (joints.some((p) => Math.abs(p[1] - y) < 0.12 && Math.hypot(x - p[0], z - p[2]) < 0.135)) return;
    joints.push([x, y, z]);
    const rot = [0, yaw + Math.PI / 8, 0];
    kit.rails.push(
      cylPart(0.11, 0.129, 0.216, 8, x, y + 0.086, z, steel, rot),
      cylPart(0.079, 0.09, 0.83, 8, x, y + 0.602, z, 0x263753, rot),
      cylPart(0.096, 0.108, 0.058, 8, x, y + 0.241, z, 0x7a8eaf, rot),
      cylPart(0.11, 0.088, 0.088, 8, x, y + 0.969, z, 0x515777, rot),
      cylPart(0.108, 0.117, 0.082, 8, x, y + 1.063, z, 0x3a5070, rot)
    );
    kit.glow.push(
      cylPart(0.104, 0.11, 0.025, 8, x, y + 0.203, z, tint, rot),
      cylPart(0.114, 0.111, 0.025, 8, x, y + 1.012, z, tint, rot)
    );
    const dx = Math.cos(yaw),
      dz = -Math.sin(yaw);
    for (const k of [-1, 1]) {
      const u = x + dx * k * 0.079,
        v = z + dz * k * 0.079;
      kit.details.push(boxPart(0.021, 0.418, 0.076, u, y + 0.562, v, 0x4c5f80, [0, yaw, 0]));
      kit.glow.push(boxPart(0.025, 0.309, 0.024, u, y + 0.598, v, tint, [0, yaw, 0]));
    }
  }
  function finish() {
    function geometry(p, attributes, itemSize, name) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute(name, new THREE.Float32BufferAttribute(attributes, itemSize));
      if (name === 'uv') g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    kit.rails.push({ geo: geometry(bars, colors, 3, 'color'), disposeSource: true });
    kit.glow.push({ geo: geometry(lamps, lightColors, 3, 'color'), disposeSource: true });
    const mesh = new THREE.Mesh(geometry(panes, uv, 2, 'uv'), glass);
    mesh.name = kit.group.name + '_Glass';
    mesh.userData.obstacle = true;
    mesh.userData.isThinBarrier = true;
    mesh.userData.skipAnimeOutline = true;
    kit.group.add(mesh);
  }
  return { span, post, finish };
}
