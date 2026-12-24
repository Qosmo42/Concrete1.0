import { streetFrame } from './StreetKit.js';
import { drying, condenser } from './BalconyLife.js';

const CREAM = 0xf6ead3,
  STONE = 0xe2d6c4,
  IRON = 0x44585c;
const RAILS = [0x82796a, 0x678785, 0xb78569, 0x657982, 0xae6751];

// 街坊们在栏杆外加的花槽。只在有实体支撑、没有晾衣架的位置种花。
function flowerBox(state, q, x, y, seed, r) {
  const { trim, blooms } = state;
  const u = x + (seed % 2 ? 1 : -1) * r;
  q.box(trim(seed % 3 ? 0xaf593b : 0x976347), u, y + 0.93, 1.154, 1.97, 0.363, 0.344);
  q.box(trim(0xc77f59), u, y + 1.126, 1.161, 2.036, 0.064, 0.386);
  q.box(trim(0x4c4431), u, y + 1.164, 1.16, 1.927, 0.032, 0.331);
  for (const j of [-1, 0, 1]) {
    const [x1, v, z] = q(u + j * 0.683, y + 1.157, 1.158);
    blooms.push({ x: x1, y: v, z, yaw: q.yaw + j * 0.914, scale: 1.124 + 0.17 * Math.sin(j * 2.4 + seed), h: 0.91 });
  }
}

// 沿江的是通长露台，旧街有铁栏、彩钢遮雨檐和后来封上的阳台。
// 立柱与实体花槽放中景，细杆、晾衣和花枝在近景装配。
export function addBalcony(state, lot, q, unit, x, y, side, k, m, seed, shade) {
  const { trim, cloth, baseTrim, river } = state;
  const { id, style } = lot;
  const room = seed + k * 17 + m * 11;
  const bay = river && style === 'balcony';
  const old = river && (style === 'awning' || style === 'brick');
  const iron = old || (river && (id + side + m) % 3 === 2);
  const width = unit * (bay ? 0.819 : old ? 0.617 : 0.71);
  const main = river ? RAILS[(id + side) % RAILS.length] : id % 2 === 0 ? 0x798791 : 0xa69984;
  const shadeBox = river && style !== 'balcony' && (room % 5 === 1 || (id + side + m * 3) % 9 === 0);
  const hang = (m + k * 3 + id) % 5 === 1;
  const pot = !hang && room % 4 === 1;
  const c = baseTrim(shade),
    bar = baseTrim(main);
  q.box(c, x, y, 0.47, width, 0.201, 1.192);
  if (iron) {
    q.box(bar, x, y + 0.211, 0.965, width, 0.28, 0.19);
    q.box(c, x, y + 0.933, 0.966, width, 0.095, 0.112);
    const rail = trim(IRON);
    const segments = Math.max(5, Math.ceil(width / 0.698));
    for (let i = 0; i <= segments; i++)
      q.box(rail, x + (i / segments - 0.5) * (width - 0.066), y + 0.596, 0.962, 0.046, 0.641, 0.055);
    q.box(rail, x, y + 0.655, 0.955, width, 0.047, 0.06);
  } else {
    q.box(bar, x, y + 0.59, 0.963, width, 0.71, 0.172);
    if (bay) q.box(c, x, y + 0.629, 1.052, width - 0.165, 0.079, 0.084);
  }
  q.box(trim(CREAM), x, y + 1.016, 0.968, width + 0.074, 0.09, 0.187);
  for (const e of [-1, 1]) {
    const u = x + e * width * 0.49;
    if (bay) {
      q.box(c, u, y + 1.53, 0.824, 0.239, 3.041, 0.458);
      q.box(trim(main), u, y + 1.591, 1.054, 0.118, 2.796, 0.073);
    } else q.box(trim(shade), u, y + 0.599, 0.527, 0.132, 0.832, 1.07);
  }
  if (hang) drying(trim, cloth, streetFrame(...q(x, y + 0.088, 0.176), q.yaw), seed + k + m);
  if (pot) flowerBox(state, q, x, y, room, width * 0.183);
  if (shadeBox && !hang) {
    const folded = baseTrim(room % 3 ? 0x336d79 : 0xbc6341);
    const h = y + 2.613;
    folded.pushQuad(
      q(x - width * 0.5, h + 0.19, 0.131),
      q(x - width * 0.5, h, 1.4),
      q(x + width * 0.5, h, 1.4),
      q(x + width * 0.5, h + 0.19, 0.131),
      [0, 1, 0]
    );
    q.box(folded, x, h - 0.084, 1.396, width, 0.189, 0.106);
    for (let i = -2; i <= 2; i++) q.box(trim(STONE), x + i * width * 0.201, h - 0.084, 1.451, 0.077, 0.197, 0.028);
    for (const end of [-1, 1])
      trim(IRON).pushTube(
        q(x + width * end * 0.479, h - 0.458, 0.168),
        q(x + width * end * 0.479, h - 0.056, 1.376),
        0.035,
        5
      );
  }
  if ((k + side + 2 * m) % 4 === 0) {
    const mount = bay ? q(x - width * 0.336, y + 1.328, 0.119) : q(x - unit * 0.435, y + 0.62, 0.152);
    condenser(trim, streetFrame(...mount, q.yaw));
  }
}
