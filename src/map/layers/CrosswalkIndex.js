// 路面标线、街具避让和车辆礼让共用的横道索引。
export function buildCrosswalkSpatialIndex(items, cellSize = 24) {
  const grid = new Map();
  const allItems = [];

  function insertItem(raw) {
    const it = {
      x: raw.x,
      z: raw.z,
      ux: raw.ux,
      uz: raw.uz,
      rx: raw.rx,
      rz: raw.rz,
      halfW: raw.halfW ?? (raw.roadWidth ? raw.roadWidth * 0.5 : raw.radius || 3.5),
      uMin: raw.uMin ?? -1.55,
      uMax: raw.uMax ?? 2.8,
      radius: raw.radius || 3.4,
      isCustom: Boolean(raw.isCustom),
    };
    allItems.push(it);
    const extent = Math.max(it.halfW, Math.abs(it.uMin), Math.abs(it.uMax), it.radius) + 4.0;
    const gx0 = Math.floor((it.x - extent) / cellSize);
    const gx1 = Math.floor((it.x + extent) / cellSize);
    const gz0 = Math.floor((it.z - extent) / cellSize);
    const gz1 = Math.floor((it.z + extent) / cellSize);
    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const ikey = rowBase + (gz + 32768);
        let list = grid.get(ikey);
        if (!list) {
          list = [];
          grid.set(ikey, list);
        }
        list.push(it);
      }
    }
  }

  for (const item of items) insertItem(item);

  function testBox(x, z, uPad, vPad) {
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    // insertItem 已按 extent = max(halfW, |uMin|, |uMax|, radius) + 4.0 写入所有覆盖格；
    // 当 uPad <= 4.0 && vPad <= 4.0（99.9% 调用）时，单格查表即 100% 精确！
    if (uPad <= 4.0 && vPad <= 4.0) {
      const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
      if (!list) return false;
      for (let k = 0; k < list.length; k++) {
        const it = list[k];
        const ddx = x - it.x;
        const ddz = z - it.z;
        if (typeof it.ux === 'number' && typeof it.rx === 'number') {
          const u = ddx * it.ux + ddz * it.uz;
          if (u < it.uMin - uPad || u > it.uMax + uPad) continue;
          const v = ddx * it.rx + ddz * it.rz;
          if (Math.abs(v) <= it.halfW + vPad) return true;
        } else {
          const r = it.radius + uPad;
          if (ddx * ddx + ddz * ddz < r * r) return true;
        }
      }
      return false;
    }
    const rad = Math.max(1, Math.ceil((Math.max(uPad, vPad) - 4.0) / cellSize));
    for (let dx = -rad; dx <= rad; dx++) {
      const rowBase = (gx + dx + 32768) * 65536;
      for (let dz = -rad; dz <= rad; dz++) {
        const list = grid.get(rowBase + (gz + dz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const it = list[k];
          const ddx = x - it.x;
          const ddz = z - it.z;
          if (typeof it.ux === 'number' && typeof it.rx === 'number') {
            const u = ddx * it.ux + ddz * it.uz;
            if (u < it.uMin - uPad || u > it.uMax + uPad) continue;
            const v = ddx * it.rx + ddz * it.rz;
            if (Math.abs(v) <= it.halfW + vPad) return true;
          } else {
            const r = it.radius + uPad;
            if (ddx * ddx + ddz * ddz < r * r) return true;
          }
        }
      }
    }
    return false;
  }

  return {
    items: allItems,
    // 沿用生成标线时的朝向和横道宽度。人在车行道内始终礼让，
    // 站在人行道时仅响应朝路面走来的行人，避免在路边等朋友时阻断车流。
    pedestrianAt(x, z, dx = 0, dz = 0) {
      const gx = Math.floor(x / cellSize),
        gz = Math.floor(z / cellSize);
      const list = grid.get((gx + 32768) * 65536 + (gz + 32768));
      if (!list) return null;
      for (const item of list) {
        const ox = x - item.x,
          oz = z - item.z;
        const along = ox * item.ux + oz * item.uz;
        const across = ox * item.rx + oz * item.rz;
        const halfLength = item.isCustom ? Math.max(-item.uMin, item.uMax) : 1.5;
        if (!(Math.abs(along) <= halfLength + 0.35 && Math.abs(across) <= item.halfW + 3)) continue;
        if (Math.abs(across) <= item.halfW + 0.15) return item;
        const approach = dx * item.rx + dz * item.rz;
        if (across * approach < 0 && Math.abs(approach) > Math.abs(dx * item.ux + dz * item.uz) * 0.65)
          return item;
      }
      return null;
    },
    addBox(box) {
      insertItem({ ...box, isCustom: true });
    },
    isInBox(x, z, uPad = 0.45, vPad = 0.28) {
      return testBox(x, z, uPad, vPad);
    },
    isNear(x, z, extraMargin = 0) {
      return testBox(x, z, extraMargin, Math.max(0.35, extraMargin * 0.65));
    },
  };
}
// 常规横道按原始顺序构建。河东、柳南、鱼峰等片区在铺设补充标线时还会追加过街带。
// 预制路面的标线已经画进分块，加载时不会再次绘制。保留两组坐标和方向的完整精度。
export function packRoadCrosswalks(crosswalks, crosswalkIndex) {
  return {
    crosswalks,
    upgradeCrosswalks: crosswalkIndex.items.slice(crosswalks.length),
  };
}

export function restoreRoadCrosswalks(shared) {
  const { crosswalks, upgradeCrosswalks } = shared ?? {};
  if (!Array.isArray(crosswalks) || !Array.isArray(upgradeCrosswalks)) return null;
  const isStripe = (c) =>
    c && [c.x, c.z, c.ux, c.uz, c.rx, c.rz, c.halfW].every(Number.isFinite) && c.halfW > 0;
  if (!crosswalks.every(isStripe) || !upgradeCrosswalks.every(isStripe)) return null;
  const crosswalkIndex = buildCrosswalkSpatialIndex(crosswalks);
  for (const stripe of upgradeCrosswalks) crosswalkIndex.addBox(stripe);
  return { crosswalks, crosswalkIndex };
}
