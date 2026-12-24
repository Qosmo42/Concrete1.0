// 只用于可选的离线块。生成器或清单结构发生不兼容的变化时，路面与沿街建筑一起失效。
export const BAKED_WORLD_VERSION = 4;

// 预生成与运行时都已标记步行广场。检查全部道路节点、楼体轮廓、基础高程和水系，
// 捕获总数不变的调整。双 32 位校验值用于缓存一致性，不作鉴权用途。
export function worldChecksum(data) {
  if (!data) return null;
  const { bounds, waterY, terrain, waters, parks, roads, buildings, buildingExteriors } = data;
  const raw = JSON.stringify([bounds, waterY, terrain, waters, parks, roads, buildings, buildingExteriors]);
  let a = 0x811c9dc5,
    b = 0x9e3779b1;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b + c, 0x85ebca6b);
    b ^= b >>> 13;
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return hex(a) + hex(b);
}
