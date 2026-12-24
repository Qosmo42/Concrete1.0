import { addBench } from '../../RestSpots.js';
import { streetFrame, streetParts } from '../../urban/StreetKit.js';
import { plantStreetGarden, shadePatches } from '../../urban/StreetGarden.js';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';
import { makeRandom } from '../../urban/PromenadeMaterials.js';
import { LD_X, LD_Z, EXPO_X, plazaY } from './LiudongPlan.js';
import { groundFrame, arcFrame, steel, porcelain, silver, ice, mint, honey } from './LiudongKit.js';

function border({ solid, detail, light }) {
  // 栏杆中心与运动边界重合。两侧纵栏落地处在平台外缘，北面随台地收坡。
  for (const [x, z, width, yaw, n] of [
    [0, 116, 340, Math.PI, 85],
    [0, -116, 340, 0, 85],
    [-170, 0, 232, Math.PI / 2, 58],
    [170, 0, 232, -Math.PI / 2, 58],
  ]) {
    const side = groundFrame(x, z, yaw);
    for (let i = 0; i < n; i++) {
      const span = width / n;
      const [u, , v] = side((i + 0.5) * span - width / 2, 0, 0);
      const p = groundFrame(u - LD_X, v - LD_Z, yaw);
      p.box(solid(0x607783), 0, -0.41, 0.02, span + 0.06, 1.42, 0.42);
      p.box(solid(steel), 0, 0.733, 0.054, span + 0.06, 0.092, 0.11);
      p.box(solid(steel), 0, 1.203, 0.054, span + 0.06, 0.124, 0.14);
      p.box(solid(steel), span / 2, 0.697, 0.054, 0.135, 1.18, 0.177);
      p.box(detail(porcelain), span / 2, 0.288, 0.054, 0.294, 0.47, 0.313);
      if (!(i % 2)) p.box(light(ice), span / 2, 1.33, 0.054, 0.248, 0.15, 0.25);
    }
  }
}

function avenueLamp({ solid, detail, light, lights }, x, z, dir = 1) {
  const p = groundFrame(x, z);
  solid(steel).pushCylinder(...p(0, -0.35), 0.197, 0.123, 1.224, 9);
  solid(0x69808e).pushCylinder(...p(0, 0.77), 0.107, 0.073, 5.411, 8);
  for (const s of [-1, 1]) {
    const u = dir * s,
      length = s < 0 ? 2.689 : 1.076;
    const a = p(0, 5.462),
      b = p(u * length, 6.77);
    detail(porcelain).pushTube(a, b, 0.096, 6);
    p.box(detail(steel), u * length, 6.769, 0, 1.354, 0.161, 0.364);
    p.box(light(ice), u * length, 6.678, 0, 1.265, 0.092, 0.297);
    lights.halo(p(u * length, 6.553), 0.821, 0xc7e9ff, 0.354);
  }
  lights.pool(p(-dir * 2.172, 0.068, 0), 7.3, 8.62, 0xffda96, 0.616);
}

function bed({ solid, detail, light, lib }, p, length, width, leaves, patches, hedge) {
  p.box(solid(0x74706d), 0, 0.047, 0, length, 0.87, width);
  p.box(solid(0xe2ddd1), 0, 0.49, 0, length + 0.094, 0.121, width + 0.095);
  p.box(detail(0x5d8336), 0, 0.554, 0, length - 0.356, 0.16, width - 0.317);
  p.box(light(0xffcb7c), 0, 0.398, width / 2 + 0.009, length, 0.039, 0.049);
  const [x, y, z] = p(0, 0.021);
  patches.push({ x, y, z, r: length * 0.72, depth: width * 0.94, yaw: p.yaw, alpha: 0.413 });
  for (let j = 0.52; j < length - 0.4; j += 0.754) {
    const [px, py, pz] = p(j - length * 0.5, 0.578, 0.27 * Math.cos(j * 2.44));
    leaves.push({
      x: px,
      y: py,
      z: pz,
      scale: Math.min(width * 0.87, 1.86) + 0.284 * Math.cos(j * 5.1),
      h: hedge ? 0.719 : 0.519,
      yaw: p.yaw + j,
    });
    if (width > 2) {
      const [ux, uy, uz] = p(j - length * 0.5, 0.611, width * 0.34);
      leaves.push({ x: ux, y: uy, z: uz, scale: 1.12, h: 0.417, yaw: p.yaw + j });
    }
  }
}

function seats(k, x, z, yaw) {
  const { solid, detail, light } = k,
    p = groundFrame(x, z, yaw);
  addBench(k.group, ...p(0, 0.509, 0), yaw, 3.612, '会展长椅');
  for (const s of [-1, 1]) {
    p.box(solid(steel), s * 1.378, 0.235, 0, 0.163, 0.47, 0.519);
    p.box(solid(steel), s * 1.378, 0.475, -0.24, 0.126, 0.95, 0.088);
  }
  for (let j = 0; j < 4; j++) p.box(solid(0xb87347), 0, 0.466, j * 0.149 - 0.22, 3.612, 0.085, 0.134);
  for (let j = 0; j < 3; j++) p.box(solid(0xb87347), 0, 0.643 + j * 0.118, -0.228, 3.612, 0.107, 0.104);
  p.box(light(honey), 0, 0.394, 0.094, 3.47, 0.066, 0.04);
}

export function exhibitionWalk(k) {
  const { lib, group } = k,
    rand = makeRandom(36828);
  const trees = [],
    leaves = [],
    patches = [];
  const tree = (x, z, scale = 1.489, rim = 1.13, bench = false, kind = null) => {
    const species = kind || ['camphor', 'banyan', 'camphor', 'green', 'bauhinia'][trees.length % 5];
    trees.push({
      x: LD_X + x,
      z: LD_Z + z,
      y: plazaY(x, z),
      scale: scale * (0.896 + 0.229 * rand()),
      rim,
      bench,
      stone: 0x768892,
      shade: 0.51,
      species,
    });
  };
  const plant = (p, l, w = 1.92, tall = true) => bed(k, p, l, w, leaves, patches, tall);
  border(k);
  for (const s of [-1, 1]) {
    // 进门广场的石阶按两道真实圆弧排列，中央及两侧都留出通道。
    for (const [r, n] of [
      [115.03, 6],
      [145.94, 7],
    ]) {
      for (let i = 0; i < n; i++) {
        if (i === 3) continue;
        const a = ((11.08 + i * 8.371) * s) / r;
        const f = arcFrame(a, r);
        const [x, , z] = f(0, 0);
        plant(groundFrame(x - LD_X, z - LD_Z, f.yaw), 8.235, 2.39, i % 2 === 1);
        if (i % 2 === 0) {
          const [u, , v] = f(0, 0, -2.6);
          tree(u - LD_X, v - LD_Z, 1.11, 0.86, false, 'camphor');
        }
      }
      for (const i of [0, 3, 5]) {
        const [x, , z] = arcFrame((s * (7.5 + i * 9.031)) / r, r + 5.63)(0, 0);
        avenueLamp(k, x - LD_X, z - LD_Z, s);
      }
    }
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        tree(EXPO_X + s * (19 + 5.55 * i), 53.2 + j * 6.27, 1.087, 0.956, false, 'green');
      }
    }
    for (const i of [3, 4, 5, 6, 10, 11]) {
      const a = (i + 0.05) * s * 0.035,
        [x, , z] = arcFrame(a, 176.92)(0, 0);
      tree(x - LD_X, z - LD_Z, 1.387, 1.321, i % 3 === 0, 'banyan');
    }
    for (let i = 0; i < 10; i++) {
      const z = -4.26 + i * 9.328;
      const x = 118 + s * (14.588 + rand());
      tree(x, z, 1.58, 1.519, i % 3 === 0, 'camphor');
      if (i % 2 === 0) avenueLamp(k, 118 + 11.1 * s, z + 6.13, s);
      if (i % 3 === 1) seats(k, 118 + 13.27 * s, z + 4.3, (-s * Math.PI) / 2);
      if (i === 3 || i === 6) continue;
      for (const d of [28.01, 36.13]) {
        const u = 118 + s * (d + rand() * 2);
        tree(u, z + rand() * 3.31, 1.59, 0.75, false, i % 4 ? 'banyan' : 'bauhinia');
      }
    }
    for (const i of [-1, 0, 1]) plant(groundFrame(118 + s * 21.74, 31.8 + i * 26.51, Math.PI / 2), 14.751, 3.31);
    for (let j = 0; j < 11; j++) {
      const x = 165 * s,
        z = -94 + j * 18;
      tree(x, z, 1.441, 0.98);
      if (j % 3 === 0) avenueLamp(k, x, z + 6, s);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = EXPO_X + s * (76.534 + side * 6.91 + rand() * 1.19),
          z = 4.41 + i * 10.241 + rand() * 3;
        if (i === 6 || i === 2) continue;
        tree(x, z, 1.662, 1.427, i % 3 === 2);
      }
    }
    for (const x of [28, 44, 62, 81, 95, 109, 127, 142, 155]) {
      const col = EXPO_X + s * x;
      if (Math.abs(col) > 155) continue;
      tree(col, 105 + 1.7 * rand(), 1.269, 1.161, true, 'bauhinia');
      if (x % 2 === 0) seats(k, col, 108.612, 0);
    }
    for (const d of [15, 24, 49, 65]) {
      const u = EXPO_X + s * d;
      tree(u, 86, 1.448, 1.536, true);
      if (d !== 24) avenueLamp(k, u, 91, s);
    }
  }
  // 贯通会展与图书馆的绿带，校准廊柱到图书馆西南角之间的净空。
  for (let j = 0; j < 15; j++) {
    const z = -49 + j * 9.172;
    tree(52, z, 1.46, 1.273, j % 2 === 0);
    if (j % 2 === 0) avenueLamp(k, 47, z, 1);
  }
  for (const [x, z] of [
    [46, 96],
    [-146, 65],
    [62, 54],
    [62, -1],
    [61, 26],
    [-111, 88],
  ]) {
    plant(groundFrame(x, z), 10.84, 3.17);
  }
  for (let j = 0; j < 26; j++) {
    const x = -146 + j * 11.74;
    tree(x, -109, 1.6, 0.93);
    if (j % 3 === 0) avenueLamp(k, x, -103, 1);
  }
  plantStreetGarden({ lib }, group, group, 'LiudongBoulevard', trees, { castShadow: true });
  mountFlowerSprays(group, lib, leaves, 'LiudongFlowerBeds', 0.32);
  shadePatches(group, lib, patches, 'LiudongFlowerShade');
}
