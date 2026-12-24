import { Mesh } from 'three';
import { markShared } from '../../player/ProceduralAssetUtils.js';
import { streetParts } from './StreetKit.js';

export function foldHull(paper) {
  const body = paper(0xfff1c4),
    edge = paper(0xffb846),
    blue = paper(0x17988e);
  for (const s of [-1, 1]) {
    const bow = [s * 0.568, 0.276, 0];
    body.pushTri([0, 0, 0.131], [s * 0.33, 0, 0], [0, 0.16, 0.186]);
    edge.pushTri([s * 0.33, 0, 0], bow, [0, 0.16, 0.186]);
    body.pushTri([0, 0, -0.131], [s * 0.33, 0, 0], [0, 0.16, -0.186]);
    edge.pushTri([s * 0.33, 0, 0], bow, [0, 0.16, -0.186]);
    const a = [0, 0.124, -0.158 * s],
      b = [0, 0.124, 0.158 * s],
      c = [s * 0.412, 0.145, 0],
      top = [0, 0.483, 0];
    for (const p of [a, b]) {
      blue.pushTri(c, p, top);
      paper(0xe1fff2).pushTri(c, p, [s * 0.097, 0.22, p[2] * 0.66]);
    }
    for (const d of [-0.186, 0.186]) body.pushTube([0, 0.16, d], bow, 0.012, 6);
  }
  // 三角帆顶的朱印和跳色绳结。
  paper(0x913f28).pushCylinder(0, 0.429, 0, 0.012, 0.011, 0.225, 6);
  paper(0xff6748).pushQuad([0, 0.624, 0], [0.18, 0.65, 0], [0.171, 0.544, 0], [0, 0.51, 0]);
  paper(0xffe8a3).pushTube([0.087, 0.59, -0.006], [0.087, 0.59, 0.006], 0.035, 8);
}

let keepsakeGeometry;
function mountedBoat() {
  if (keepsakeGeometry) return keepsakeGeometry;
  const p = streetParts(),
    wood = p(0x6d3629),
    brass = p(0xe99d36),
    water = p(0x246368);
  foldHull(p);
  // 胡桃底座上的柳江水纹与九颗黄铜星，和路上捡到的小船用同一种折法。
  wood.pushBox(0, -0.115, 0, 1.36, 0.118, 0.507);
  brass.pushBox(0, -0.063, 0, 1.327, 0.032, 0.496);
  water.pushBox(0, -0.025, 0, 1.248, 0.05, 0.442);
  for (let i = -4; i <= 4; i++) {
    brass.pushTube([i * 0.13, -0.125, 0.25], [i * 0.13, -0.125, 0.265], 0.027, 6);
    for (const sign of [-1, 1]) {
      const x = i * 0.119,
        z = (0.157 + 0.026 * Math.sin(i * 3.92)) * sign;
      p(0x8fe7ce).pushTube([x - 0.033, 0.002, z], [x + 0.041, 0.002, z], 0.006, 5);
    }
  }
  keepsakeGeometry = markShared(p.geometry('NineLetters'));
  return keepsakeGeometry;
}

// 不依赖购买奖杯柜。普通公寓放在已有玄关柜，其他住宅固定在住户牌的上沿。
// 完成收集或来访时才生成实物。切换展示不增删室内阻挡物。
export function placeKeepsake(parent, material, { x, y, z, yaw = 0, scale = 0.37 }) {
  let model = null;
  return (earned) => {
    if (!model && earned === true) {
      model = new Mesh(mountedBoat(), material);
      model.name = 'NineLetters';
      model.position.set(x, y + 0.174 * scale, z);
      model.rotation.y = yaw;
      model.scale.setScalar(scale);
      model.userData.obstacle = false; // collision-allow-passthrough: 微型藏品在柜体内部投影或门牌上沿
      model.userData.skipAnimeOutline = true;
      model.userData.noMerge = true;
      parent.add(model);
    }
    if (model) model.visible = earned === true;
  };
}
