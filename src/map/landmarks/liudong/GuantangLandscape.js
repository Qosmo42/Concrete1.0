import * as THREE from 'three';
import { riversideWoods } from './RiversideWoods.js';
import { addPart } from '../../urban/PromenadeMaterials.js';
import { streetParts, streetFrame } from '../../urban/StreetKit.js';
import { makeRandom } from '../../urban/PromenadeMaterials.js';
import { mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { LD_X, LD_Z, LD_Y } from './LiudongPlan.js';
import { localPoint, steel, porcelain, honey } from './LiudongKit.js';

// 独立缩景外围的山带以远近三层叠合。北坡有陡峰，往南沿江压低。
// collision-allow-passthrough: 位于游园外围实体护栏及可行走边界之外的远景地形。
function ridges({ lib, group }, rand) {
  const land = streetParts(),
    n = 329;
  const peak = (a, b, w) => Math.exp(-(1 - Math.cos(a - b)) / (w * w));
  const sample = (i, j) => {
    const a = (Math.PI * 2 * i) / n;
    const twist = Math.sin(a * 7) + 0.421 * Math.sin(41 * a + j) + 0.214 * Math.sin(82 * a + j * 2);
    const h =
      1 +
      0.189 * Math.cos(a * 5 + j) +
      0.213 * Math.sin(a * 9 - j) +
      0.137 * Math.cos(a * 21 + j * 3) +
      0.116 * twist +
      0.063 * Math.sin(a * 97 + 2 * j);
    const accent =
      peak(a, 0.057, 0.22) + 0.87 * peak(a, 0.518, 0.38) + 0.497 * peak(a, -0.89, 0.22) + 0.77 * peak(a, 2.73, 0.24);
    const range = [336, 421, 561, 698, 862, 993, 1134, 1301, 1486, 1757, 2227, 2652, 4120][j];
    const size = [0, 1.3, 23, 11, 54, 96, 42, 87, 161, 51, 224, 141, 60][j];
    const r = range + (j ? twist * 34.1 + 28 * Math.sin(a * 13 + j * 3) : 0);
    const side = Math.sin(a),
      north = Math.cos(a);
    const y = Math.max(-5.1, -3 + size * h * (0.491 + 0.331 * accent));
    return localPoint(r * side, y, -r * north);
  };
  const palette = [
    0x71945a, 0x719847, 0x42705a, 0x728358, 0x37665c, 0x427169, 0x536e71, 0x517771, 0x405e76, 0x4b6c79, 0x506e85,
    0x6a8190,
  ];
  const rows = Array.from({ length: palette.length + 1 }, (_, j) => Array.from({ length: n }, (_, i) => sample(i, j)));
  for (let j = 0; j < palette.length; j++)
    for (let i = 0; i < n; i++) {
      const a = (i + 1) % n,
        row = rows[j],
        far = rows[j + 1];
      const tint = rand() > 0.87 && j > 1 && j < 9 ? palette[j - 1] : palette[j];
      land(tint).pushQuad(row[i], row[a], far[a], far[i], [0, 1, 0]);
    }
  const p = streetFrame(LD_X, LD_Y, LD_Z);
  p.box(land(0x5f8745), 0, -3.42, 0, 727, 0.523, 982);
  p.box(land(0x6d9a45), 0, -4.16, 0, 888, 0.587, 933);
  const col = land.finish(group, 'GuantangRanges', lib, { day: 0.207, fill: 0.096, tint: 0x84acd5 });
  const mat = col.material,
    base = mat.onBeforeCompile,
    cache = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => cache() + '_karst';
  mat.onBeforeCompile = (shader) => {
    base(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 outcrop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n outcrop=position-vec3(4200.,0.,4200.);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 outcrop;')
      .replace(
        '#include <opaque_fragment>',
        `
        vec2 s=outcrop.xz+outcrop.y*.47;
        float thicket=sin(dot(s,vec2(.12,-.031)))+sin(dot(s,vec2(.063,.19)))+.51*sin(.731*s.y+1.03*s.x)+.31*sin(1.41*s.y-1.68*s.x);
        float edge=1.-smoothstep(1.85,5.47,length(fwidth(s)));
        float d=length(outcrop.xz);
        vec3 lit=outgoingLight*(.94+.069*thicket*edge);
        vec3 haze=mix(vec3(.249,.422,.639),vec3(.012,.022,.051),uNightFactor);
        outgoingLight=mix(outgoingLight,mix(lit,haze,.09+.48*smoothstep(450.,2498.,d)),uPbrMix);
        #include <opaque_fragment>`
      );
  };
}

// 从南广场眺望官塘一带江湾、白色拱肋与吊索。全在可游览区域以外，无可通行路口。
function river({ lib, group, detail, light }, water) {
  const geo = new THREE.PlaneGeometry(875, 176).rotateX(-Math.PI / 2);
  const mat = (mode) => (mode === 'toon' && water?.pond ? water.pond : lib.get('waterPond'));
  const lake = addPart(group, 'GuantangReach', geo, mat(lib.mode));
  lake.position.set(...localPoint(0, -2.584, 241));
  lib.onModeChange?.((mode) => {
    lake.material = mat(mode);
  });
  const b = streetFrame(...localPoint(-265, 0, 241), -1.223);
  b.box(detail(0x8f9b9d), 0, 8.45, 0, 453, 3.18, 13.5);
  b.box(detail(steel), 0, 10.07, 0, 454, 0.19, 13.45);
  for (const side of [-1, 1]) {
    const at = (u) => b(u, 11 + 31.63 * (1 - (u * u) / 96 ** 2), side * 5.68);
    b.box(light(honey), 0, 10.66, side * 6.82, 454, 0.324, 0.17);
    for (let j = -96; j < 96; j += 6) {
      detail(porcelain).pushTube(at(j), at(j + 6), 0.896, 8);
      if (j % 12 === 0) detail(porcelain).pushTube(at(j), b(j, 9.55, 5.72 * side), 0.144, 5);
      if (j % 24 === 0)
        detail(porcelain).pushTube(at(j), b(j, 11 + 31.63 * (1 - (j * j) / 96 ** 2), -side * 5.68), 0.38, 6);
    }
    for (const d of [96, 133, 177, 215]) b.box(detail(porcelain), d * side, 0, 0, 3.14, 16.7, 11.9);
  }
}

function town(k, rand) {
  const { floor: p, detail, light, glass } = k;
  // 宽路、隔离带、商办与楼群构成两侧轮廓。梁式住宅的竖直窗列比市中心稀疏。
  for (const [u, v, w, d] of [
    [0, -142, 907, 18.5],
    [-216, -124, 20.5, 501],
    [217, -122, 19.5, 541],
    [0, 138, 993, 18.5],
    [0, -266, 912, 19.8],
  ]) {
    p.box(detail(0x566473), u, -0.849, v, w, 1.48, d);
    const len = Math.max(w, d),
      rot = w > d ? 0 : Math.PI * 0.5;
    const f = streetFrame(...localPoint(u, 0, v), rot);
    f.box(detail(0x84ad49), 0, 0.129, 0, len, 0.54, 2.25);
    for (const s of [-1, 1]) {
      f.box(detail(0xded5c5), 0, -0.053, 8.93 * s, len, 0.16, 0.25);
      for (let i = -len / 2 + 4; i < len / 2; i += 10) f.box(detail(porcelain), i, 0, 5.12 * s, 5.063, 0.08, 0.113);
    }
  }
  p.box(detail(0x80af58), 0, -1.061, -47, 405, 1.69, 378);
  const colors = [0xd4c9b7, 0xafb3b9, 0xc9c5b9, 0xd8ded5];
  for (const [u, v, count, yaw, scale] of [
    [-276, -216, 3, 0.17, 0.976],
    [-371, 7, 4, -0.26, 0.92],
    [-312, -376, 4, 0.29, 1.07],
    [-165, -316, 2, 0.11, 0.927],
    [288, -244, 4, -0.58, 1.02],
    [318, -10, 4, -0.48, 1.09],
    [339, -372, 3, -0.31, 0.75],
    [136, -386, 3, 0.192, 0.66],
    [44, 394, 6, 0.191, 0.8],
  ]) {
    for (let j = 0; j < count; j++) {
      const a = (j - (count - 1) * 0.5) * 39;
      const f = streetFrame(...localPoint(u + a * Math.cos(yaw), -2, v - a * Math.sin(yaw) + (j % 2 ? 3 : -10)), yaw);
      const h = scale * (42 + 28 * rand()),
        tone = colors[j % 4];
      f.box(detail(tone), 0, h / 2, 0, 25, h, 16);
      f.box(detail(tone), -3, h, 0, 14, 4.6, 9);
      f.box(glass(0x657890), 0, h * 0.5, 0, 25.23, h * 0.948, 16.56);
      for (const sign of [-1, 1]) {
        for (let i = -3; i <= 3; i++)
          f.box(detail(tone), i * 3.941, h / 2, 8.53 * sign, Math.abs(i) === 1 ? 2.33 : 0.769, h, 0.526);
        for (const side of [-1, 1]) f.box(detail(0x849598), side * 11.958, h / 2, sign * 7.26, 0.794, h + 0.77, 3.377);
        for (let i = 0; i < 4; i++) f.box(detail(0xd5ccc0), 12.591 * sign, h / 2, i * 4.74 - 7.011, 0.513, h, 1.55);
      }
      for (let y = 0; y < h; y += 3.83) {
        f.box(detail(tone), 0, y, 0, 25.66, 0.714, 17.54);
        for (const side of [-1, 1]) f.box(detail(0xa3aba8), side * 7.61, y, 8.78, 5.66, 0.482, 1.351);
      }
      if (j === 1) f.box(light(0xff7868), 0, h + 2.42, 0, 1, 0.5, 1);
    }
  }
}

function parkland(k, rand) {
  const trees = [];
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 46; j++) {
      const height = 1 + rand() * 0.96;
      const u = sign * (182 + rand() * 14),
        v = -127 + j * 5.64;
      trees.push({ x: LD_X + u, z: LD_Z + v, y: LD_Y - 0.33, scale: height, species: j % 3 ? 'green' : 'camphor' });
    }
  }
  for (const row of [-125, -170, 124, 149, 345]) {
    for (let j = 0; j < 64; j++) {
      const s = row === 345 ? 2 : 1;
      trees.push({
        x: LD_X + s * (j * 6.37 - 202),
        z: LD_Z + row + rand() * 4 - 2,
        y: LD_Y - (row < -151 || row > 147 ? 3.37 : 1.33),
        scale: s * (0.927 + rand() * 0.88),
        species: j % 9 ? 'banyan' : 'golden',
      });
    }
  }
  const treesMesh = mountRealisticTreeGroves(k.group, trees, {
    prefix: 'GuantangForest',
    materialLib: k.lib,
    castShadow: false,
    trunkObstacle: false,
    trunkExtraObstacle: false,
  });
  for (const mesh of [treesMesh.trunkMesh, ...treesMesh.crownMeshes]) if (mesh) mesh.frustumCulled = true;
}

export function guantangLandscape(k, water) {
  const rand = makeRandom(28494);
  ridges(k, rand);
  river(k, water);
  town(k, rand);
  parkland(k, rand);
  riversideWoods(k);
}
