// Small construction helpers shared by the riverfront galleries and the jetty.
// All frames are in island space. Keeping surface and rail endpoints together
// lets the avatar, camera and server-side route tools use the same clearances.
import * as THREE from 'three';
import { safeDisposeInstance } from '../../../player/ProceduralAssetUtils.js';
import { boxPart, cylPart, mergePartsWithColors, createSignBoardMesh } from './LuobozhouBarKit.js';

export const PAINT = Object.freeze({
  limestone: 0xf3e4cb,
  edge: 0xfff4dc,
  travertine: 0xd9bc93,
  brass: 0xc78b4b,
  teak: 0xb67446,
  oak: 0xd69762,
  rattan: 0xf6c584,
  dark: 0x533737,
  ink: 0x1d373e,
  steel: 0x355881,
  jade: 0x14746d,
  celadon: 0x98dbbd,
  sea: 0x248d94,
  peach: 0xef896d,
  pink: 0xff6495,
  honey: 0xffc36d,
  light: 0xffefbb,
  mint: 0x56efdd,
});
const P = PAINT;
export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const along = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
export const polar = (x, z, r, t) => [x + r * Math.cos(t), z + r * Math.sin(t)];

export function segment(a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  return {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    length,
    yaw: Math.atan2(dx, dz),
    nx: dz / length,
    nz: -dx / length,
  };
}

// Closed volume between two polylines. Useful for the curved main balcony,
// stepped amphitheatre and curved parapet, without box corners at the bends.
export function strip(inner, outer, top, thickness, color, { openTop = false, outerTop = top } = {}) {
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  const points = (j) => {
    const h = typeof top === 'number' ? top : top[j];
    const other = typeof outerTop === 'number' ? outerTop : outerTop[j];
    const x = inner[j],
      y = outer[j];
    return [
      [x[0], h, x[1]],
      [y[0], other, y[1]],
      [y[0], other - thickness, y[1]],
      [x[0], h - thickness, x[1]],
    ];
  };
  let prev = points(0);
  const dx = inner[1][0] - inner[0][0],
    dz = inner[1][1] - inner[0][1];
  const forward = dz * (outer[0][0] - inner[0][0]) > dx * (outer[0][1] - inner[0][1]);
  if (!forward) prev.reverse();
  quad(prev[0], prev[1], prev[2], prev[3]);
  for (let j = 1; j < inner.length; j++) {
    const cur = points(j);
    if (!forward) cur.reverse();
    for (let k = 0; k < 4; k++) {
      // A separately finished tread replaces this face, never overlays it.
      if (openTop && k === (forward ? 0 : 2)) continue;
      const next = (k + 1) % 4;
      quad(prev[k], cur[k], cur[next], prev[next]);
    }
    prev = cur;
  }
  quad(prev[3], prev[2], prev[1], prev[0]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return { geo, color, disposeSource: true };
}

export function band(x, z, r0, r1, top, thickness, color, start = 0, end = TAU, count = 48) {
  const ring = (r) => Array.from({ length: count + 1 }, (_, j) => polar(x, z, r, mix(start, end, j / count)));
  return strip(ring(r0), ring(r1), top, thickness, color);
}

// A sleeve or a strut whose ends are buried in sockets needs only its outside wall.
export function sleeve(top, bottom, height, sides, x, y, z, color) {
  return {
    geo: new THREE.CylinderGeometry(top, bottom, height, sides, 1, true),
    pos: [x, y, z],
    color,
    disposeSource: true,
  };
}

export function beam(a, b, r, color, facets = 6, openEnded = false) {
  const direction = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = direction.length();
  const geo = new THREE.CylinderGeometry(r, r, length + 0.008, facets, 1, openEnded);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  return { geo, pos: a.map((v, j) => (v + b[j]) / 2), color, disposeSource: true };
}

export function createTerraceKit(name, mats, palette = 'mint') {
  const group = new THREE.Group();
  group.name = name;
  const walkableRects = [],
    walkableRamps = [],
    obstacleBoxes = [];
  const plates = [],
    details = [],
    solids = [],
    rails = [],
    glow = [];
  function blocker(x, z, width, depth, yMin, yMax, yaw = 0, tag = 'pier_post') {
    obstacleBoxes.push({
      id: `${name}_${obstacleBoxes.length}`,
      lx: x,
      lz: z,
      halfW: width / 2,
      halfL: depth / 2,
      yaw,
      yMin,
      yMax,
      tag,
    });
  }
  function wall(x, z, width, depth, base, top, color = P.limestone, yaw = 0, tag = 'wall') {
    solids.push(boxPart(width, top - base, depth, x, (base + top) / 2, z, color, [0, yaw, 0]));
    blocker(x, z, width, depth, base, top, yaw, tag);
  }
  function floor(x, z, width, depth, y, thickness = 0.24, color = P.limestone, yaw = 0, type = 'stone_terrace') {
    plates.push(boxPart(width, thickness, depth, x, y - thickness / 2, z, color, [0, yaw, 0]));
    registerFloor(x, z, width, depth, y, yaw, type);
  }
  function registerFloor(x, z, width, depth, y, yaw = 0, type = 'stone_terrace') {
    walkableRects.push({
      id: `${name}_floor_${walkableRects.length}`,
      lx: x,
      lz: z,
      halfW: width / 2,
      halfL: depth / 2,
      yaw,
      y,
      surfaceType: type,
    });
  }
  function ramp(a, b, start, end, width, surfaceType = 'wood_stairs') {
    const { x, z, length, yaw } = segment(a, b);
    const spec = {
      id: `${name}_ramp_${walkableRamps.length}`,
      lx: x,
      lz: z,
      yaw,
      axis: 'z',
      halfW: width / 2,
      halfL: length / 2,
      yStart: start,
      yEnd: end,
      surfaceType,
    };
    walkableRamps.push(spec);
    return spec;
  }
  function column(x, z, y0, y1, r = 0.19, stone = P.limestone) {
    solids.push(cylPart(r * 0.88, r, y1 - y0, 10, x, (y0 + y1) / 2, z, stone));
    const cool = stone === P.steel;
    for (const [top, k] of [
      [y0, 1],
      [y1, -1],
    ]) {
      details.push(
        cylPart(r * 1.48, r * 1.48, 0.18, 10, x, top + 0.09 * k, z, cool ? 0x3b537f : P.travertine),
        cylPart(r * 1.28, r * 1.28, 0.09, 10, x, top + 0.22 * k, z, cool ? 0x89b0cc : P.brass)
      );
      glow.push(cylPart(r * 1.15, r * 1.15, 0.045, 10, x, top + 0.31 * k, z, cool ? 0x7da7ff : P.honey));
    }
    blocker(x, z, 2.35 * r, 2.35 * r, y0, y1);
  }
  function rail(
    a,
    b,
    start,
    end = start,
    { gap = 1.75, light = 0x63dbff, deck = true, height = 1.08, skin = null } = {}
  ) {
    const { length, yaw } = segment(a, b);
    const N = Math.max(1, Math.ceil(length / gap));
    const A = [a[0], start, a[1]],
      B = [b[0], end, b[1]];
    // A level run needs one continuous collider. Inclines follow individual bays.
    if (start === end)
      blocker(
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        0.13,
        length,
        start - 0.025,
        start + height + 0.075,
        yaw,
        'rail'
      );
    function pipe(h, r, color, bucket = rails) {
      bucket.push(beam([a[0], start + h, a[1]], [b[0], end + h, b[1]], r, color, 7));
    }
    if (skin) skin.span(A, B, N, light);
    else {
      pipe(height, 0.058, P.steel);
      pipe(height - 0.09, 0.025, light, glow);
      pipe(0.18, 0.036, 0x556a90);
      pipe(0.53, 0.021, 0x556a90);
    }
    for (let k = 0; k <= N; k++) {
      const t = k / N,
        [x, y, z] = A.map((v, q) => mix(v, B[q], t));
      if (skin && (k < N || deck)) skin.post(x, y, z, yaw, light);
      else if (k < N || deck) {
        rails.push(cylPart(0.041, 0.055, height, 7, x, y + height / 2, z, 0x25354c));
        details.push(cylPart(0.085, 0.1, 0.14, 8, x, y + 0.07, z, 0x556a90));
        if (k % 3 === 0) glow.push(cylPart(0.068, 0.068, 0.07, 8, x, y + height + 0.048, z, light));
      }
      if (k < N && start !== end) {
        const u = (k + 0.5) / N,
          pt = along(a, b, u),
          h0 = mix(start, end, k / N),
          h1 = mix(start, end, (k + 1) / N);
        blocker(
          pt[0],
          pt[1],
          0.13,
          length / N,
          Math.min(h0, h1) - 0.025,
          Math.max(h0, h1) + height + 0.075,
          yaw,
          'rail'
        );
      }
    }
  }
  function stairs(a, b, start, end, width, finish) {
    const { length, yaw, nx, nz } = segment(a, b);
    const count = Math.ceil(Math.abs(end - start) / 0.19);
    const depth = length / count,
      rise = Math.abs(end - start) / count;
    ramp(a, b, start, end, width, 'stone_terrace');
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const y = mix(start, end, t);
      finish.tread(a, b, k, count, y, width, 0.19 + rise);
      // Align the support under each low tread. Fixed-length blocks spanning
      // several risers could otherwise poke through at the downhill end.
      if ((start < end ? t : 1 - t) < 0.6) {
        const [x, z] = along(a, b, t),
          low = Math.min(start, end) - 0.22;
        const high = y - 0.14;
        plates.push(boxPart(width - 0.12, high - low, depth, x, (high + low) / 2, z, finish.steel, [0, yaw, 0]));
      }
    }
    const base = along(a, b, start < end ? 0.425 : 0.575);
    // Stay below the ramp on approach, even with the character's swept radius.
    blocker(
      base[0],
      base[1],
      width - 0.1,
      length * 0.35,
      Math.min(start, end) - 0.16,
      Math.min(start, end) + Math.abs(end - start) * 0.115,
      yaw,
      'stair_base'
    );
    for (const dir of [-1, 1]) {
      const offset = dir * (width / 2 - 0.065);
      const u = [a[0] + nx * offset, a[1] + nz * offset],
        v = [b[0] + nx * offset, b[1] + nz * offset];
      finish.rail(u, v, start, end, dir);
      details.push(beam([u[0], start - 0.23, u[1]], [v[0], end - 0.23, v[1]], 0.14, finish.steel, 8));
    }
  }
  function sign(x, y, z, yaw, title, subtitle, width = 3.4, height = 1.03, tint = palette) {
    const board = createSignBoardMesh(
      {
        width,
        height,
        thickness: 0.12,
        doubleSided: false,
        signConfig: {
          style: 'river_' + tint,
          title,
          subtitle,
          width: 768,
          height: Math.round((height / width) * 768),
        },
      },
      mats
    );
    board.position.set(x, y, z);
    board.rotation.y = yaw;
    group.add(board);
    return board;
  }
  function finish(deckMaterial = mats.toonVertexSolid, wallMaterial = mats.toonVertexSolid) {
    function bake(parts, material, id, kind) {
      if (!parts.length) return;
      const mesh = new THREE.Mesh(mergePartsWithColors(parts, name + '_' + id), material);
      mesh.name = name + '_' + id;
      if (kind === 'wall' || kind === 'rail') {
        mesh.userData.obstacle = true;
        if (kind === 'rail') mesh.userData.isThinBarrier = true;
      } else {
        mesh.userData.obstacle = false; // collision-allow-passthrough: tread plates sampled analytically, remaining inlays mounted on solid frames
        if (kind === 'floor') mesh.userData.walkable = true;
      }
      mesh.castShadow = kind === 'wall' || kind === 'floor';
      mesh.receiveShadow = kind !== 'glow';
      if (kind === 'glow') mesh.userData.skipAnimeOutline = true;
      group.add(mesh);
    }
    bake(plates, deckMaterial, 'Decks', 'floor');
    bake(solids, wallMaterial, 'Columns', 'wall');
    bake(rails, wallMaterial, 'Handrails', 'rail');
    bake(details, wallMaterial, 'Inlays', 'trim');
    bake(glow, mats.glowVertexBasic, 'Lights', 'glow');
    return { group, walkableRects, walkableRamps, obstacleBoxes, dispose: () => safeDisposeInstance(group) };
  }
  return {
    group,
    walkableRects,
    walkableRamps,
    obstacleBoxes,
    plates,
    solids,
    rails,
    details,
    glow,
    blocker,
    wall,
    registerFloor,
    floor,
    ramp,
    column,
    rail,
    stairs,
    sign,
    finish,
  };
}
