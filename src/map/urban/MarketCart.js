import { streetCameraBox } from './StreetCamera.js';
import { showDuring } from '../../game/CityRhythm.js';
import { streetAtlas, signs, streetFrame, streetParts } from './StreetKit.js';
import { createLightPools } from './StreetLight.js';
import { foodIcon } from './ShopWindows.js';
import { stockCounter } from '../landmarks/fengqing-port/FengqingCartFood.js';
import { box, cylinder, rod } from '../../player/ShopTruckModel.js';
import { mergeWithVertexColors, markShared } from '../../player/ProceduralAssetUtils.js';
import { addPart } from './PromenadeMaterials.js';
import { streetMaterial } from './StreetLight.js';

export const BITES = Object.freeze([
  ['螺蛳粉', '酸笋 · 豆角 · 腐竹', 0xba382f, 0x762f25, 'bowl'],
  ['酸嘢', '青芒 · 木瓜 · 萝卜', 0x287665, 0x194541, 'fruit'],
  ['炒螺蛳', '紫苏 · 蒜蓉 · 辣椒', 0xed682a, 0x903f29, 'bowl'],
  ['糯米饭', '油条碎 · 肉末 · 酸豆角', 0x306789, 0x24344c, 'bowl'],
  ['炭火烧烤', '牛肉 · 玉米 · 韭菜', 0xb03f25, 0x392628, 'bowl'],
]);

const CREAM = 0xffecbf,
  WOOD = 0xb97741,
  BRASS = 0xfac671,
  IRON = 0x273540;
const cached = new Map();

let menuPage;
function paintedMenus() {
  if (menuPage) return menuPage;
  menuPage = streetAtlas(640, BITES.length * 224, (g) => {
    BITES.forEach(([name, ingredients, hex, base, icon], i) => {
      g.save();
      g.translate(0, 224 * i);
      g.fillStyle = '#' + base.toString(16);
      g.fillRect(0, 0, 640, 224);
      g.fillStyle = '#' + hex.toString(16);
      g.fillRect(0, 0, 640, 145);
      g.strokeStyle = '#ffd89a';
      g.lineWidth = 4;
      g.strokeRect(11, 9, 618, 124);
      foodIcon(g, icon, 98, 72, 43, '#ffedbd', g.fillStyle);
      g.fillStyle = '#fff6da';
      g.textAlign = 'center';
      g.font = '900 102px "Songti SC", serif';
      g.fillText(name, 358, 106, 364);
      for (const x of [558, 579]) for (const y of [47, 68, 89]) g.fillRect(x, y, 8, 8);
      g.font = '800 41px "PingFang SC",sans-serif';
      g.fillText(ingredients, 320, 200);
      g.restore();
    });
  });
  if (menuPage) menuPage.userData.shared = true;
  return menuPage;
}

function hotDish(parts, rice) {
  const top = 1.029,
    bamboo = 0xdba55f;
  // 木蒸笼或铁锅、斜放锅盖与公勺
  const color = rice ? bamboo : 0x37313a;
  for (let i = 0; i < (rice ? 3 : 1); i++) {
    const y = top + i * 0.124;
    cylinder(parts, color, -0.664, y + 0.072, 0.27, 0.293, 0.239, 0.144, null, 14);
    cylinder(parts, rice ? 0xa35d31 : 0xa1a5aa, -0.664, y + 0.144, 0.27, 0.3, 0.3, 0.024, null, 14);
  }
  const level = top + (rice ? 0.394 : 0.145);
  cylinder(parts, color, -0.664, level + 0.16, 0.042, 0.248, 0.294, 0.052, [-1.22, 0, 0], 12);
  cylinder(parts, IRON, -0.664, level + 0.201, -0.003, 0.047, 0.038, 0.07, [-1.22, 0, 0], 9);
  cylinder(parts, rice ? CREAM : 0x9a391a, -0.664, level, 0.27, 0.275, 0.275, 0.012, null, 14);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4,
      r = 0.054 * Math.sqrt(i);
    const x = -0.664 + r * Math.cos(a),
      z = 0.27 + r * Math.sin(a);
    const c = rice ? [0xe7c990, 0xf5e1bb, 0xfff4cc, 0x865130] : [0x2c2926, 0x774431, 0x423530, 0x5a4331];
    cylinder(parts, c[i % 4], x, level + 0.037, z, 0.031, 0.056, 0.069, [a * 0.44, a * 0.84, 0.4], 7);
    box(parts, i % 2 ? 0x6e9839 : 0xdc3420, x, level + 0.071, z, 0.027, 0.023, 0.046, 0, [a, 0.8, 0.4]);
  }
  rod(parts, 0xdfcca7, [-0.678, level + 0.05, 0.33], [-0.285, level + 0.39, 0.28], 0.019);
  for (const x of [-0.115, 0.222]) {
    cylinder(parts, 0xfff3d6, x, top + 0.074, 0.46, 0.153, 0.084, 0.136, null, 11);
    cylinder(parts, 0x31615e, x, top + 0.14, 0.46, 0.155, 0.149, 0.019, null, 11);
    cylinder(parts, rice ? CREAM : 0x6b3124, x, top + 0.151, 0.46, 0.139, 0.144, 0.009, null, 11);
    for (let i = 0; i < 5; i++)
      box(
        parts,
        i % 2 ? 0x588b23 : 0xe2983f,
        x - 0.074 + i * 0.032,
        top + 0.171,
        0.474 + Math.sin(i) * 0.054,
        0.031,
        0.031,
        0.057,
        0,
        [0.3, i, 0.7]
      );
  }
  for (let i = 0; i < 3; i++) {
    const x = 0.53 + i * 0.151;
    cylinder(parts, [0xb83923, 0xe69a36, 0x6d9343][i], x, top + 0.097, 0.391, 0.068, 0.057, 0.194, null, 9);
    cylinder(parts, CREAM, x, top + 0.106, 0.391, 0.068, 0.066, 0.06, null, 9);
    cylinder(parts, WOOD, x, top + 0.215, 0.391, 0.069, 0.069, 0.05, null, 9);
  }
}

function barbecue(parts) {
  const top = 1.043;
  box(parts, IRON, -0.573, top + 0.12, 0.217, 0.945, 0.228, 0.51);
  box(parts, 0xe54c21, -0.573, top + 0.239, 0.217, 0.837, 0.012, 0.447);
  for (let i = 0; i < 13; i++) {
    const u = -0.993 + i * 0.07;
    rod(parts, 0x857864, [u, top + 0.254, -0.066], [u, top + 0.254, 0.469], 0.011);
    if (i % 2) continue;
    rod(parts, 0xeab974, [u, top + 0.314, -0.271], [u, top + 0.314, 0.423], 0.009);
    for (let j = 0; j < 4; j++) {
      box(
        parts,
        [0xb34616, 0x87a32a, 0xf39e21][(i / 2 + j) % 3],
        u,
        top + 0.309,
        0.03 + j * 0.092,
        0.108,
        0.086,
        0.086,
        0,
        [0.13, i * 0.007, 0.28 * j]
      );
    }
  }
  for (let k = 0; k < 3; k++) {
    box(parts, CREAM, 0.493, top + 0.029 + k * 0.034, 0.178, 0.566, 0.032, 0.409);
  }
  for (const [k, tint] of [0xb3482f, 0xffc53f].entries()) {
    cylinder(parts, tint, 0.762 + k * 0.163, top + 0.167, 0.39, 0.071, 0.072, 0.311, null, 8);
    cylinder(parts, CREAM, 0.762 + k * 0.163, top + 0.362, 0.39, 0.057, 0.032, 0.098, null, 8);
  }
}

function foodGeometry(style) {
  if (!cached.has(style)) {
    const parts = [];
    if (style < 2) stockCounter(parts, style === 1, { back: -0.247, shelf: 1.029 });
    else if (style === 4) barbecue(parts);
    else hotDish(parts, style === 3);
    cached.set(style, markShared(mergeWithVertexColors(parts, { name: 'CounterFood' })));
  }
  return cached.get(style);
}

// 步行街摊车宽 2.50 m、进深 1.29 m。轮子支撑车身，挑檐高于头部，客人从 +Z 侧取餐。
// 车体与支柱合批为碰撞网格。装饰、灯、食物和印字不额外占据通行空间。
export function addMarketCarts(parent, lib, sites, name = 'StreetMarket') {
  if (!sites.length) return;
  const solid = streetParts(),
    trim = streetParts();
  const menus = signs(640, BITES.length * 224),
    atlas = paintedMenus();
  const foodMat = streetMaterial(lib, { vertex: true, day: 0.23, fill: 0.86, cycle: 'late' });
  for (const site of sites) {
    const { x, y, z, yaw, style } = site;
    const lit = streetParts(),
      pools = createLightPools(lib);
    streetCameraBox(lib, x, y, z, yaw, 2.52, 2.77, 1.79);
    const [, , paint, base] = BITES[style];
    const p = streetFrame(x, y, z, yaw);
    p.box(solid(base), 0, 0.585, 0, 2.26, 0.786, 1.14);
    p.box(solid(CREAM), 0, 0.98, 0.05, 2.43, 0.098, 1.29);
    p.box(trim(BRASS), 0, 0.931, 0.611, 2.39, 0.044, 0.034);
    for (let i = 0; i < 16; i++) {
      p.box(trim(i % 2 ? WOOD : 0xc58851), -1.063 + i * 0.142, 0.608, 0.581, 0.125, 0.596, 0.019);
    }
    for (const u of [-1, 1]) {
      for (const v of [-1, 1]) {
        p.box(solid(IRON), u * 1.112, 1.684, v * 0.513, 0.062, 1.428, 0.062);
        p.box(trim(BRASS), u * 1.112, 1.17, v * 0.513, 0.084, 0.144, 0.084);
        const axis = (d) => p(u * 0.859, 0.194, v * d);
        for (const [r, d, c] of [
          [0.191, 0.621, IRON],
          [0.132, 0.631, BRASS],
          [0.094, 0.642, base],
          [0.047, 0.65, CREAM],
        ]) {
          trim(c).pushTube(axis(0.544), axis(d), r, 12);
        }
        trim(IRON).pushTube(p(u * 1.112, 1.96, v * 0.513), p(u * 0.757, 2.323, v * 0.513), 0.028, 5);
      }
    }
    for (const v of [-1, 1]) p.box(trim(base), 0, 2.334, v * 0.51, 2.31, 0.083, 0.077);
    p.box(trim(paint), 0, 0.624, 0.613, 1.84, 0.205, 0.044);
    menus.face(p.face(0, 0.624, 0.64, 1.83, 0.204), [0, style * 224 + 146, 640, 78]);
    p.box(trim(base), 0, 2.435, 0.804, 2.28, 0.515, 0.11);
    menus.face(p.face(0, 2.435, 0.868, 2.24, 0.48), [0, style * 224, 640, 145]);
    // 九片弧顶布篷、拼缝压条及双面波浪垂边
    for (let i = 0; i < 9; i++) {
      const u = (i - 4) * 0.278,
        col = trim(i % 2 ? CREAM : paint);
      const arc = (a) => 2.417 + 0.332 * (1 - a * a);
      for (let j = 0; j < 6; j++) {
        const a = j / 3 - 1,
          b = (j + 1) / 3 - 1;
        col.pushOrientedBox(
          ...p(u, (arc(a) + arc(b)) / 2, (a + b) * 0.403),
          0.279,
          0.058,
          Math.hypot(0.269, arc(b) - arc(a)) + 0.014,
          -Math.atan2(arc(b) - arc(a), 0.269),
          yaw,
          0
        );
      }
      for (const v of [-1, 1]) {
        p.box(col, u, 2.342, v * 0.787, 0.278, 0.158, 0.043);
        col.pushTube(p(u, 2.267, v * 0.765), p(u, 2.267, v * 0.811), 0.138, 10);
      }
    }
    for (const u of [-0.83, 0, 0.83]) {
      lit(0xffdb8d).pushCylinder(...p(u, 2.049, 0.525), 0.071, 0.089, 0.153, 8);
      pools.halo(p(u, 2.1, 0.571), 0.491, 0xff9a57, 0.42);
    }
    pools.pool(p(0, 0.055, 0.944), 2.7, 2.23, 0xff954f, 0.215, yaw);
    const dish = addPart(parent, name + 'Food', foodGeometry(style), foodMat);
    dish.position.set(...p(0, 0, -0.127));
    dish.rotation.y = yaw;
    const lights = lit.finish(parent, name + 'Lamps', lib, { fill: 2.7, cycle: 'late' });
    const glow = pools.finish(parent, name + 'LightPools');
    if (Number.isFinite(site.start)) {
      // 打烊后收起餐具、落下条纹挡布，车体始终有碰撞。
      const blind = streetParts();
      p.box(blind(base), 0, 1.667, 0, 2.26, 1.294, 1.13);
      for (const side of [-1, 1]) {
        for (let k = 0; k < 10; k++) {
          p.box(blind(k % 2 ? base : paint), 0, 1.092 + k * 0.122, side * 0.577, 2.228, 0.122, 0.03);
        }
        p.box(blind(CREAM), 0, 1.103, side * 0.603, 2.23, 0.034, 0.018);
      }
      showDuring(lib, blind.finish(parent, name + 'Closed', lib, { fill: 0.113 }), site, true);
      showDuring(lib, dish, site);
      showDuring(lib, lights, site);
      showDuring(lib, glow, site);
    }
  }
  solid.finish(
    parent,
    name + 'Counter',
    lib,
    { fill: 0.34, cycle: 'late' },
    { obstacle: true, thin: true, shadow: true }
  );
  trim.finish(parent, name + 'Cloth', lib, { fill: 0.33, cycle: 'late' }, { shadow: true });
  menus.finish(parent, name + 'Menu', lib, atlas, { fill: 1.39, cycle: 'late' });
}
