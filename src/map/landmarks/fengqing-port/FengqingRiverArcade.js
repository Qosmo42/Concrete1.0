import * as THREE from 'three';
import { measureAsset, mergeWithVertexColors } from '../../../player/ProceduralAssetUtils.js';
import { box, cylinder, decal } from '../../../player/ShopTruckModel.js';
import { addPart, promenadeMaterial } from '../../urban/PromenadeMaterials.js';
import { riverAtlas } from './FengqingRiverPrints.js';

const BRASS = 0xd39c51, JADE = 0x20564c, TEAK = 0x834e36, IVORY = 0xffe1ab;
const block = new THREE.BoxGeometry(1, 1, 1);

function rail(parts, color, x, y, z, w, h, d, yaw = 0) {
  parts.push({ geo: block, color, pos: [x, y, z], rot: [0, yaw, 0], scale: [w, h, d] });
}

// 复用餐车上的贴花工具，图稿都嵌在实体的正面；原工具的参考尺寸为 1024 × 512。
function print(parts, [u, v, w, h], x, y, z, width, height, yaw) {
  decal(parts, [u / 1.5, v / 2, w / 1.5, h / 2], x, y, z, width, height, yaw);
}

function exhibit({ brass, paint, lights }, { a, b, bottom, top }, index) {
  // a、b 是当前实心玻璃外表面的两个端点。展框仍内收在原窗梃、石墙裙与壁柱之间。
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (span < 3.2 || top - bottom < 1.6) return;
  const yaw = Math.atan2(a[1] - b[1], b[0] - a[0]);
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = (top + bottom) / 2;
  const width = span - .23, height = Math.min(top - bottom - .38, width * .344);
  const face = (d) => [x + Math.sin(yaw) * d, z + Math.cos(yaw) * d];
  const [cx, cz] = face(.022);
  rail(brass, TEAK, cx, y, cz, width + .082, height + .085, .048, yaw);
  const [px, pz] = face(.051);
  const image = index % 6;
  print(paint, [(image % 2) * 768, Math.floor(image / 2) * 272, 768, 272], px, y, pz, width, height, yaw);
  for (const s of [-1, 1]) {
    rail(brass, BRASS, px, y + s * (height / 2 + .018), pz, width + .074, .044, .024, yaw);
  }
  // 上沿藏灯，底部保留玻璃反光和原有金属框。
  rail(lights, IVORY, px, y + height / 2 + .048, pz, width * .91, .018, .033, yaw);
}

function entry({ brass, paint, lights }, { x, y, z }) {
  // 四根支架落在现有门楣上方，门洞的宽度与净高不变。牌的背面与顶面均为实心。
  for (const dx of [-2.57, -1.26, 1.26, 2.57]) {
    rail(brass, JADE, x + dx, y + .22, z, .115, .44, .154);
    rail(brass, BRASS, x + dx, y + .041, z, .29, .082, .29);
  }
  const cy = y + .91;
  box(brass, JADE, x, cy, z, 6.69, 1.424, .242, .23);
  box(brass, BRASS, x, cy, z + .054, 6.48, 1.31, .184, .26);
  print(paint, [0, 816, 1024, 208], x, cy, z + .153, 6.27, 1.244, 0);
  for (const sign of [-1, 1]) {
    // 两排嵌灯下沿高于入口横梁下沿。
    for (const dz of [451.5, 454.5]) {
      rail(brass, JADE, x + sign * 3.5, y - .148, dz, 1.82, .066, .31);
      rail(lights, IVORY, x + sign * 3.5, y - .184, dz, 1.66, .032, .20);
    }
    const dx = x + sign * 3.22;
    for (const dy of [-.49, .49]) {
      cylinder(brass, JADE, dx, cy + dy, z + .15, .039, .052, .045, [Math.PI / 2, 0, 0], 8);
    }
    rail(brass, JADE, x + sign * 4.87, y - .127, z + .266, 2.92, .208, .064);
    rail(lights, IVORY, x + sign * 4.87, y - .127, z + .304, 2.72, .085, .024);
  }
}

function turningSign({ brass, paint, lights }, { x, z, bottom }) {
  // 从东侧沿柳江路向西看，楼梯口在右。向东看则在左。用斑马线旁原有横梁吊装。
  const y = bottom - 2.59;
  for (const side of [-1, 1]) {
    const near = z + side * 1.36;
    rail(brass, JADE, x, bottom - 1.1, near, .103, 2.21, .094);
    rail(brass, BRASS, x, bottom - .09, near, .242, .18, .23);
    rail(brass, BRASS, x, y + .552, near, .216, .102, .166);
    const rect = [1024, side === 1 ? 816 : 920, 512, 104];
    print(paint, rect, x + side * .118, y, z, 3.91, .844, side * Math.PI / 2);
  }
  box(brass, JADE, x, y, z, .188, 1.06, 4.14, .19);
  box(brass, BRASS, x, y, z, .223, .918, 3.987, .14);
  rail(lights, IVORY, x, y - .54, z, .11, .033, 3.74);
}

function beam({ brass, lights }, { x, z, bottom, half, extent }) {
  // 灯座齐平贴在横梁两侧，避开纵梁，最下缘始终高于原梁底。
  const length = Math.min(2.76, extent - .38);
  if (length < 1) return;
  for (const side of [-1, 1]) {
    for (const dz of [-1, 1]) {
      const mid = z + dz * length * .59;
      rail(brass, JADE, x + side * (half + .023), bottom + .126, mid, .05, .177, length);
      rail(lights, IVORY, x + side * (half + .055), bottom + .126, mid, .026, .094, length - .132);
    }
  }
}

export function addRiverArcade(parent, lib, { windows, beams, portal }) {
  const group = new THREE.Group();
  group.name = portal ? 'FengqingRiverArcade' : 'FengqingRiverArcadeEast';
  group.userData.noMerge = true;
  const parts = { brass: [], lights: [], paint: [] };
  for (const [i, pane] of windows.entries()) {
    if (i % 4 !== 2) exhibit(parts, pane, windows.length - 1 - i);
  }
  for (const frame of beams) beam(parts, frame);
  if (portal) {
    entry(parts, portal);
    const crossing = beams.find(frame => frame.x === -523.5);
    if (crossing) turningSign(parts, crossing);
  }
  const art = riverAtlas();
  const materials = {
    brass: promenadeMaterial(lib, { vertex: true, fill: .29 }),
    lights: promenadeMaterial(lib, { vertex: true, emissive: 0xffce86, emissiveIntensity: .56, nightEmissiveIntensity: 1.2 }),
    paint: promenadeMaterial(lib, { map: art, emissiveMap: art, emissive: 0xfff2d9, emissiveIntensity: .53, nightEmissiveIntensity: .76 }),
  };
  for (const [key, entries] of Object.entries(parts)) {
    addPart(group, group.name + '_' + key, mergeWithVertexColors(entries), materials[key]);
  }
  group.userData.budget = measureAsset(group);
  parent.add(group);
}
