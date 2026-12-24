// 保留实测中线、道路 ID 和连通性。广场内无名的尽端服务路接入步行道，
// 避免车流、导航、铺装各自使用不同分类。按端点识别以兼容测绘数据重新排序。
export function markPlazaAccess(roads) {
  const apron = roads.find(
    (r) =>
      !r.name &&
      r.kind === 'service' &&
      r.path?.length === 2 &&
      r.path[0][0] === -335 &&
      r.path[0][1] === 141.2 &&
      r.path[1][0] === -348.4 &&
      r.path[1][1] === 85.2
  );
  if (apron) apron.kind = 'footway';
}

// 流式布景分区装配前一次性清障。保留交通信号、道路本体、原有骑楼里的餐桌及楼梯。
// 以路网实际折线为准。主巷的两排柱廊在 ±5.14 m，侧廊及店面延伸至 ±8.75 m。
export function clearArcadePaths(roads, roadside, municipal) {
  const path = roads?.find((r) => r.kind === 'footway' && r.name === '五星街')?.path;
  if (!path?.length) return;
  const keep = ({ x, z }) => {
    if (x > -614.6 && x < -579.8 && z > -154 && z < -103.8) return false;
    if ((x + 542.83) ** 2 + (z - 188.42) ** 2 < 5.8 ** 2) return false;
    if (z > -294 && z < 187 && Math.abs(Math.abs(x + 566.273 + 0.0461 * z) - 15) < 2.8) return false;
    if (x < -439 || x > -281 || z < 2 || z > 124) return true;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1],
        [c, d] = path[i];
      const u = c - a,
        v = d - b;
      const t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1)));
      if ((x - a - t * u) ** 2 + (z - b - t * v) ** 2 < 9.16 ** 2) return false;
    }
    return true;
  };
  const filter = (buckets, keys) => {
    for (const bucket of buckets.values())
      for (const key of keys) {
        const items = bucket[key];
        if (!items?.length) continue;
        let n = 0;
        for (const p of items) if (keep(p)) items[n++] = p;
        items.length = n;
      }
  };
  filter(roadside, ['bauhiniaTrees', 'greenTrees', 'trashBins', 'lamps', 'props', 'plaza']);
  filter(municipal, [
    'parkedScooterRow',
    'parkedMiniEV',
    'vendingMachine',
    'shopAboard',
    'streetKiosk',
    'plazaFlowerbed',
  ]);
}
