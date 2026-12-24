import * as THREE from 'three';
import { measureAsset } from '../../../player/ProceduralAssetUtils.js';
import { addCanopyUplight, mountRealisticTreeGroves } from '../../urban/RealisticFoliageHelper.js';
import { addTreeLighting } from './FengqingTreeLighting.js';
import { addPromenadeFloor } from './FengqingPaving.js';
import { addSnackCarts, CARTS } from './FengqingSnackCarts.js';
import { addFlowerBeds } from './FengqingFlowerBeds.js';

// 上层平台南侧。东西保留两片主要空地，包括西侧下楼口和东侧 8.5 m 升空区。
// [x, z, 冠幅倍率, 树高倍率, 树种, 现有花台高度]
const SHADE = [
  [-551.2, 439.3, 1.28, 1.03, 'bauhinia', 1.05],
  [-539.8, 442.6, 1.37, 1.14, 'banyan'],
  [-535.5, 442.9, 1.34, 1.12, 'bauhinia'],
  [-501.7, 446.8, 1.26, 1.05, 'bauhinia'],
  [-494.4, 443.2, 1.49, 1.12, 'banyan'],
  [-488.2, 440.6, 1.42, 1.13, 'bauhinia'],
  [-481.8, 439.96, 1.21, 1, 'bauhinia', .44],
  [-473.4, 439.96, 1.41, 1.13, 'banyan', .44],
  [-465.9, 439.96, 1.68, 1.18, 'bauhinia', .44],
  [-458.1, 439.96, 1.46, 1.06, 'bauhinia', .44],
  [-445.75, 445.25, 1.37, 1.07, 'bauhinia'],
  [-437.6, 438.4, 1.16, 1.04, 'banyan'],
  [-421.4, 439, 1.57, 1.19, 'bauhinia'],
  [-414.3, 441.1, 1.22, 1.04, 'banyan'],
  [-405.4, 441.8, 1.39, 1.13, 'bauhinia'],
];

// 东侧坡面是带天窗洞口的非均匀三角网。按实际顶盖重心插值，避免只按理论坡度放置。
function deckSampler(floor, firstAccent) {
  const p = floor.getAttribute('position');
  const triangles = [];
  for (let i = 0; i < firstAccent; i += 3) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const u = p.getX(i + 1) - x, v = p.getZ(i + 1) - z;
    const s = p.getX(i + 2) - x, t = p.getZ(i + 2) - z;
    const det = u * t - v * s;
    if (Math.abs(det) < 1e-10) continue;
    triangles.push({
      x, z, y, ax: t / det, az: -s / det, bx: -v / det, bz: u / det,
      dyA: p.getY(i + 1) - y, dyB: p.getY(i + 2) - y,
    });
  }
  return (x, z) => {
    for (const tri of triangles) {
      const dx = x - tri.x, dz = z - tri.z;
      const a = tri.ax * dx + tri.az * dz, b = tri.bx * dx + tri.bz * dz;
      if (a >= -1e-6 && b >= -1e-6 && a + b <= 1.000001) return tri.y + a * tri.dyA + b * tri.dyB;
    }
    throw new Error(`风情港配景不在平台上 (${x}, ${z})`);
  };
}

export function addPromenade(parent, lib, { deckY, floor, firstAccent, plantedRims, beds }) {
  const surfaceY = deckSampler(floor, firstAccent);
  const group = new THREE.Group();
  group.name = 'FengqingPromenade';
  const trees = SHADE.map(([x, z, sx, sy, species, lift = 0]) => ({
    x, y: surfaceY(x, z) + lift, z, sx, sy, sz: sx, species, lift,
  }));
  const grove = mountRealisticTreeGroves(group, trees, {
    prefix: 'FengqingAvenue', materialLib: lib, trunkObstacle: true, trunkExtraObstacle: false,
  });
  addCanopyUplight(grove, lib);
  const detail = new THREE.Group();
  detail.name = 'FengqingPromenadeDetails';
  detail.userData.noMerge = true;
  addTreeLighting(detail, lib, trees, surfaceY);
  const lamps = addFlowerBeds(detail, lib, { deckY, plantedRims, beds });
  group.add(detail);
  addSnackCarts(group, lib, deckY);
  addPromenadeFloor(group, lib, floor, { firstAccent, trees, carts: CARTS, lamps, plantedRims });
  group.userData.budget = measureAsset(group);
  parent.add(group);
}
