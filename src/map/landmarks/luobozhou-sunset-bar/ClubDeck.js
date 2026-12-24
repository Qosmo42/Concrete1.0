import * as THREE from 'three';
import { strip, segment, along } from './TerraceKit.js';
import { CLUB, RIVER } from './GalleryRail.js';
import { boxPart } from './LuobozhouBarKit.js';

// The upper face and its fascia use the exact same cross sections. U runs from
// river to club, V is distance along the path. The first two channel values fade
// the lanes at stair openings, the last two store the local transverse vector.
export function createClubDeck(kit, material, name) {
  const vertices = [],
    uv = [],
    channels = [],
    index = [];
  function run(rows, h, thickness, steel) {
    const a = [],
      b = [];
    for (const [i, [outside, inside, v, cold = 1, hot = 1]] of rows.entries()) {
      const n = vertices.length / 3;
      a.push(outside);
      b.push(inside);
      for (const [u, [x, z]] of [outside, inside].entries()) {
        vertices.push(x, Array.isArray(h) ? h[i] : h, z);
        uv.push(u, v);
        channels.push(cold, hot, inside[0] - outside[0], inside[1] - outside[1]);
      }
      if (!i) continue;
      const p = a[i - 1],
        q = b[i - 1];
      const forward = (outside[1] - p[1]) * (q[0] - p[0]) > (outside[0] - p[0]) * (q[1] - p[1]);
      if (forward) index.push(n - 2, n, n + 1, n - 2, n + 1, n - 1);
      else index.push(n - 2, n + 1, n, n - 2, n - 1, n + 1);
    }
    kit.plates.push(strip(a, b, h, thickness, steel, { openTop: true }));
  }
  function tread(orientation, a, b, k, count, y, width, thickness) {
    const s = segment(a, b),
      t0 = k / count,
      t1 = (k + 1) / count;
    function row(t, v) {
      const [x, z] = along(a, b, t),
        dx = (orientation * s.nx * width) / 2,
        dz = (orientation * s.nz * width) / 2;
      return [[x - dx, z - dz], [x + dx, z + dz], v];
    }
    run([row(t0, k / 6), row(t1, (k + 1) / 6)], y, thickness, 0x415576);
    const [x, z] = along(a, b, t0);
    const rot = [0, s.yaw, 0];
    kit.details.push(boxPart(width - 0.025, 0.048, 0.026, x, y - 0.037, z, 0x72849d, rot));
    // The glowing lens sits in the vertical nose, never on the tread.
    for (const side of [-1, 1]) {
      const mid = width * 0.367 * side;
      kit.glow.push(
        boxPart(
          width * 0.19,
          0.029,
          0.038,
          x + s.nx * mid,
          y - 0.04,
          z + s.nz * mid,
          side * orientation < 0 ? 0x57ecff : 0xff4e98,
          rot
        )
      );
    }
  }
  function finish() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('clubStrip', new THREE.Float32BufferAttribute(channels, 4));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.userData.obstacle = false; // collision-allow-passthrough: walkable upper faces share the venue floors and ramp provider
    mesh.userData.walkable = true;
    mesh.userData.skipAnimeOutline = true;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    kit.group.add(mesh);
  }
  function flight(skin, orientation = 1) {
    return {
      steel: 0x334661,
      tread: (...args) => tread(orientation, ...args),
      rail: (a, b, u, v, dir) => kit.rail(a, b, u, v, { skin, light: orientation * dir < 0 ? RIVER : CLUB }),
    };
  }
  return { run, flight, finish };
}
