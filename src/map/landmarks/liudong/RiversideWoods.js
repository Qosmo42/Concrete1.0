import * as THREE from 'three';
import { streetAtlas } from '../../urban/StreetKit.js';
import { makeRandom, addPart } from '../../urban/PromenadeMaterials.js';
import { streetMaterial } from '../../urban/StreetLight.js';
import { LD_X, LD_Z } from './LiudongPlan.js';

// 跨路远景林带。多个树冠和侧枝画在一张透光图集上。每束仅两个交叉面，不在远处重复近景树干和花簇。
function canopyAtlas() {
  const rand = makeRandom(8341);
  return streetAtlas(512, 256, (g) => {
    const sprig = (x, y, w, h, tone) => {
      g.beginPath();
      g.ellipse(x, y, w, h, rand() * 0.84 - 0.42, 0, 7);
      g.fillStyle = tone;
      g.fill();
    };
    for (let col = 0; col < 2; col++) {
      const root = 128 + 256 * col;
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 9; i++) {
          const x = root + i * 22.7 - 90.8,
            y = 99 + row * 65 + 32 * rand() + (24 * Math.abs(i - 4)) / 4;
          const r = 21 + 16 * rand();
          g.strokeStyle = '#393835';
          g.lineWidth = 3.1;
          g.beginPath();
          g.moveTo(x + 3, 256);
          g.lineTo(x, y);
          g.stroke();
          const shades = col
            ? ['#1c4e4a', '#2a6356', '#497944', '#5e9c51', '#94b651']
            : ['#234449', '#36624e', '#346f51', '#52864b', '#75a75c'];
          for (let j = 0; j < 32; j++) {
            const l = (rand() - 0.5) * r * 1.54;
            const t = rand();
            const h = y + t * 1.49 * r - 1.55 * r + Math.abs(l) * 0.34;
            sprig(x + l, h, 7 + rand() * 6, 7 + rand() * 10, shades[Math.floor((1 - t) * 2 + rand() * 1.88)]);
          }
          for (let j = 0; j < 32; j++) {
            const l = (rand() - 0.5) * r * 1.87;
            const h = y - r * (1.45 + rand() * 0.35) + Math.abs(l) * 0.91;
            sprig(x + l, h, 1 + rand() * 5, 1 + rand() * 3, shades[2 + Math.floor(rand() * 3)]);
          }
        }
      }
    }
  });
}

export function riversideWoods({ lib, group }) {
  const tex = canopyAtlas(),
    rand = makeRandom(49209);
  if (!tex) return;
  const pos = [],
    uv = [],
    ids = [],
    rgb = [];
  const patch = (u, v, height, width, yaw, base, shift) => {
    const x = LD_X + u,
      z = LD_Z + v,
      shade = 0.73 + 0.39 * rand();
    for (const w of [0, 1]) {
      const a = yaw + w * 1.464,
        cos = Math.cos(a),
        sin = Math.sin(a);
      const i = pos.length / 3;
      for (const [k, t] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ]) {
        const d = width * k * 0.5;
        pos.push(x + d * cos, base + t * height, z - d * sin);
        uv.push(0.25 + shift + 0.237 * k, 0.01 + 0.978 * t);
        const c = shade * (t ? 1.108 : 0.348);
        rgb.push(c * 0.89, c, c * 0.91);
      }
      ids.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  };
  for (let i = 0; i < 950; i++) {
    const u = rand() * 963 - 488,
      v = rand() * 295 - 455;
    if (Math.abs(Math.abs(u) - 216) < 24 || Math.abs(v + 266) < 15) continue;
    const s = 0.751 + 0.18 * Math.sin(u * 0.04) + rand() * 0.82;
    patch(u, v, 13 * s, 26 * s, rand() * 0.94, -2.64, rand() > 0.71 ? 0.5 : 0);
  }
  for (let i = 0; i < 456; i++) {
    const u = (225 + rand() * 170) * (i % 2 ? 1 : -1),
      v = -106 + rand() * 215;
    patch(u, v, 10 + rand() * 11, 16 + rand() * 11, rand() * 3, -2.01, i % 3 ? 0.5 : 0);
  }
  for (let i = 0; i < 298; i++) {
    const u = rand() * 924 - 462,
      v = 339 + rand() * 103;
    patch(u, v, 11 + rand() * 13, 23 + rand() * 8, rand() * 2, -3, rand() > 0.46 ? 0.5 : 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  const mat = streetMaterial(lib, {
    map: tex,
    vertex: true,
    day: 0.43,
    fill: 0.13,
    tint: 0xd3edff,
    side: THREE.DoubleSide,
  });
  mat.alphaTest = 0.45;
  // collision-allow-passthrough: 园外不可达的山脚、河岸和快速路外缘剪影。
  const mesh = addPart(group, 'GuantangOutlyingWoods', geo, mat);
  mesh.userData.skipShelterProbe = true;
}
