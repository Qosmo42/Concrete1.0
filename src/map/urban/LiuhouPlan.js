// 全景里从博物馆一直延伸到广场北侧的是连续树冠。沿用公园规划器里实际退让后的
// 门楼中心及避让建筑、园路、岸线的落树点，渲染时才按玩家距离细分。
const sites = new WeakMap();

export function planLiuhou(park, mapCtx) {
  if (park.id !== 'park_005' || park.name !== '柳侯公园') return null;
  const plan = { gates: [], canopy: [] };
  sites.set(mapCtx, plan);
  return plan;
}

export const getLiuhou = (mapCtx) => sites.get(mapCtx);

export function keepLawn(x, z) {
  // 留出桥头两岸步道、晨练空地、门楼内侧的活动空间。
  return (
    (x > -95 && x < -38 && z > -321 && z < -311) ||
    (x > -158 && x < -126 && z > -497 && z < -464) ||
    (x > -161 && x < -118 && z > -272 && z < -249)
  );
}

export function oldGrove(plan, x, y, z, species, rot) {
  const age = 0.5 + 0.5 * Math.sin(rot * 4.5 + x);
  const tree = species === 'palm' ? 'green' : species === 'bauhinia' && age > 0.38 ? 'banyan' : species;
  const width = (tree === 'bauhinia' ? 1.59 : 2.25) + 0.83 * age;
  plan.canopy.push({
    x,
    y,
    z,
    species: tree,
    sx: width,
    sz: width * (0.91 + 0.08 * Math.cos(rot)),
    sy: (tree === 'bauhinia' ? 1.43 : 1.78) + 0.89 * age,
  });
}
