import { PLINTH_BOUNDS } from '../MapBounds.js';

// 屋顶是城市的第五个立面。选择与航拍对照时位于近景的街坊，
// 只读建筑生成器已经校正过的底座和轮廓，不在被剔除的房子上留下浮空屋棚。
export const ROWS = [
  ['Feie', -955, 1234, 185, 101],
  ['Wuxing', -474, 86, 207, 164],
  ['Yao', 1256, -338, 176, 259],
  ['Bayside', -119, 328, 162, 128],
];

export const ROOF_SETS = new WeakMap();

// 楼顶灯带颜色与晾晒点沿用既有的 800 米街坊顺序，避免改切片大小后全城重新排色。
export const BLOCK_SIZE = 800;
const blockX = (v) => Math.floor((v.cx - PLINTH_BOUNDS.minX) / BLOCK_SIZE);
const blockZ = (v) => Math.floor((v.cz - PLINTH_BOUNDS.minZ) / BLOCK_SIZE);
export function blockOrder(a, b) {
  return blockX(a) - blockX(b) || blockZ(a) - blockZ(b) || a.id - b.id;
}

export function finishBalconies(ctx) {
  for (const homes of ROOF_SETS.get(ctx)?.values() || []) {
    homes.sort((a, b) => blockOrder(a.owner, b.owner));
    homes.length = Math.min(homes.length, 72);
    for (let i = 0; i < homes.length; i++) {
      const { owner, ...slot } = homes[i];
      homes[i] = slot;
    }
  }
}

// 在建模阶段记录有挑板的实际阳台，移动端缺层和远处简模不额外放东西。
export function balconyHome(ctx, bx, by, bz, nx, nz, w, seed, owner) {
  if (!ctx || w < 3.26 || bx < -1140 || bx > 1432 || bz > 1336 || bz < -597) return;
  const row = ROWS.find(([, x, z, a, b]) => Math.abs(x - bx) < a && Math.abs(z - bz) < b);
  if (!row) return;
  let set = ROOF_SETS.get(ctx);
  if (!set) ROOF_SETS.set(ctx, (set = new Map()));
  if (!set.has(row[0])) set.set(row[0], []);
  const homes = set.get(row[0]);
  homes.push({ owner, x: bx, y: by, z: bz, yaw: Math.atan2(nx, nz), seed });
}
