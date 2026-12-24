import { mergeWithVertexColors } from '../../../player/ProceduralAssetUtils.js';
import { box } from '../../../player/ShopTruckModel.js';
import { addPart, makeRandom, promenadeMaterial } from '../../urban/PromenadeMaterials.js';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';

const TAU = 2 * Math.PI;

export function addFlowerBeds(group, lib, { deckY, plantedRims, beds }) {
  const random = makeRandom(654);
  const placements = [], lamps = [], bezels = [], diffusers = [];
  const put = (x, y, z, scale, yaw, h = 1) => placements.push({ x, y, z, scale, yaw, h });
  let run = 0, nextLamp = 1.55, nextPlant = .14;
  for (const { x, z, dx, dz, len, outX, outZ } of plantedRims) {
    const yaw = Math.atan2(outX, outZ);
    for (; nextPlant < run + len; nextPlant += .26 + .13 * random()) {
      const t = (nextPlant - run) / len, offset = .73 + (random() - .5) * .18;
      put(x + dx * t - outX * offset, deckY + .26, z + dz * t - outZ * offset,
        .77 + random() * .26, yaw + random() * TAU, .79 + .18 * Math.sin(nextPlant * 1.51) + random() * .24);
    }
    // 有的弧段超过两个灯距，在每个段内消耗完全部候选点。接缝两侧留出半个框的净宽。
    for (; nextLamp < run + len; nextLamp += 4.65) {
      if (nextLamp < run + .21 || nextLamp > run + len - .21) continue;
      const t = (nextLamp - run) / len;
      const bx = x + t * dx - outX * 1.25, bz = z + t * dz - outZ * 1.25;
      const by = deckY + .134;
      box(bezels, 0x4b514d, bx, by, bz, .38, .133, .046, 0, [0, yaw, 0]);
      box(bezels, 0xbe9152, bx - outX * .019, by, bz - outZ * .019, .33, .094, .022, 0, [0, yaw, 0]);
      box(diffusers, 0xffdc95, bx - outX * .028, by, bz - outZ * .028, .28, .052, .024, 0, [0, yaw, 0]);
      lamps.push({ x: bx - outX * .33, z: bz - outZ * .33 });
    }
    run += len;
  }
  // 在九座现有修剪绿篱的台面和斜肩各压一圈花叶，旋转、坡度沿用相应椭圆。
  for (const { cx, cz, rx, rz, ang, top, nearGlass } of beds) {
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const sx = nearGlass ? .62 : .56, sz = nearGlass ? .58 : .52;
    function plant(a, xRatio, zRatio, y, scale) {
      const u = Math.cos(a) * rx * xRatio, v = Math.sin(a) * rz * zRatio;
      put(cx + cos * u - sin * v, y, cz + sin * u + cos * v, scale, random() * TAU, .76 + random() * .21);
    }
    const count = Math.ceil(Math.PI * (rx * .73 + rz * .68) / .58);
    for (let i = 0; i < count; i++) {
      const a = TAU * (i + random() * .23) / count;
      plant(a, sx + .088, sz + .089, top - .43, 1.18 + random() * .56);
    }
    const n = Math.ceil(Math.PI * rx * sx * rz * sz / .39);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt((i + .25) / n) * .947;
      plant(i * 2.4, sx * r, sz * r, top - .025, 1.1 + random() * .66);
    }
  }

  mountFlowerSprays(group, lib, placements, 'FengqingRimFlowers');
  // 嵌件只贴现有花槽压顶内沿，无新增贴地挡板或碰撞面。
  addPart(group, 'FengqingInsetTrim', mergeWithVertexColors(bezels), promenadeMaterial(lib, { vertex: true }));
  addPart(group, 'FengqingInsetLenses', mergeWithVertexColors(diffusers), promenadeMaterial(lib, {
    vertex: true, emissive: 0xffb45c, emissiveIntensity: .02, nightEmissiveIntensity: 2.4,
  }));
  return lamps;
}
