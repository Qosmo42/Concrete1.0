/**
 * 将不会移动的矩形按覆盖范围放入网格。候选对象按输入顺序排列，
 * 调用方仍执行原有多边形、距离和高程判定，边界重叠时优先级不变。
 */
export function createStaticBoundsIndex(items, size) {
  const columns = new Map();
  const empty = Object.freeze([]);
  for (const item of items) {
    const gx0 = Math.floor(item.minX / size);
    const gx1 = Math.floor(item.maxX / size);
    const gz0 = Math.floor(item.minZ / size);
    const gz1 = Math.floor(item.maxZ / size);
    for (let gx = gx0; gx <= gx1; gx++) {
      let column = columns.get(gx);
      if (!column) columns.set(gx, (column = new Map()));
      for (let gz = gz0; gz <= gz1; gz++) {
        let bucket = column.get(gz);
        if (!bucket) column.set(gz, (bucket = []));
        bucket.push(item);
      }
    }
  }
  return (x, z) => columns.get(Math.floor(x / size))?.get(Math.floor(z / size)) || empty;
}
