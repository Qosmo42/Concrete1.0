/**
 * Shared road-clearance & median/gantry siting guard for all 5 `*RoadUpgrade.js` modules.
 *
 * Uses `RoadNetworkLayer`'s O(1) `groundFootprint` spatial index (with graceful fallback to
 * `groundRoads` linear/grid scan if called standalone) so road-upgrade railings, lamps,
 * landscaped medians, hedges, bus shelters, and traffic gantries never drop into active
 * vehicular lanes or seal off crossing side streets.
 */

export function computeRoadBBox(pts) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5 };
}

// 同一个片区要按路名、方向和形状筛选多次。先筛出范围内的候选，保留原始路段顺序，
// 每次查询只读这份局部列表，建完片区即可释放，不缓存可能被编辑器修改的路径。
export function createZoneRoadLookup(groundRoads, bounds) {
  const candidates = [];
  for (const road of groundRoads) {
    if (!road?.pts || road.pts.length < 2) continue;
    const bb = computeRoadBBox(road.pts);
    if (bb.maxX < bounds.minX || bb.minX > bounds.maxX ||
        bb.maxZ < bounds.minZ || bb.minZ > bounds.maxZ) continue;
    candidates.push({ road, bb });
  }
  return (predicate) => candidates.filter(({ road, bb }) => predicate(road, bb));
}

function buildLocalCrossingIndex(groundRoads, cellSize = 28) {
  // 路口避让采用现有的折线坐标，只保存路段下标和长度。与原来的 28 米网格
  // 及更小的短线阈值完全一致，不为每段重复存一组端点、方向、包围盒和路名。
  let capacity = 0;
  for (const road of groundRoads || []) capacity += Math.max(0, (road?.pts?.length || 0) - 1);
  const street = new Uint32Array(capacity);
  const point = new Uint32Array(capacity);
  const length = new Float64Array(capacity);
  const roads = [];
  let count = 0;
  const grid = new Map();
  const invCell = 1 / cellSize;
  for (let i = 0; i < (groundRoads ? groundRoads.length : 0); i++) {
    const r = groundRoads[i];
    if (!r || !r.pts || r.pts.length < 2) continue;
    const rank = r.spec ? r.spec.rank : (r.rank ?? 1);
    if (rank < 1) continue;
    const hw = (r.width || 8) * 0.5;
    const roadIndex = roads.length;
    roads.push({ pts: r.pts, rid: r.id, hw, name: r.name || '' });
    const pts = r.pts;
    for (let k = 0; k + 1 < pts.length; k++) {
      const ax = pts[k][0];
      const az = pts[k][1];
      const bx = pts[k + 1][0];
      const bz = pts[k + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const id = count++;
      street[id] = roadIndex;
      point[id] = k;
      length[id] = len;
      const aMinX = ax < bx ? ax : bx;
      const aMaxX = ax > bx ? ax : bx;
      const aMinZ = az < bz ? az : bz;
      const aMaxZ = az > bz ? az : bz;
      const pad = hw + 3.0;
      const gx0 = Math.floor((aMinX - pad) * invCell);
      const gx1 = Math.floor((aMaxX + pad) * invCell);
      const gz0 = Math.floor((aMinZ - pad) * invCell);
      const gz1 = Math.floor((aMaxZ + pad) * invCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const key = rowBase + (gz + 32768);
          let list = grid.get(key);
          if (!list) {
            list = [];
            grid.set(key, list);
          }
          list.push(id);
        }
      }
    }
  }

  function queryMinClearance(x, z, filterFn = null, maxDist = 14) {
    let best = maxDist;
    const cgx = Math.floor(x * invCell);
    const cgz = Math.floor(z * invCell);
    // 道路边界已外扩 3 米，查询半径更小时可只读中心格。
    const radius = maxDist <= 3 ? 0 : 1;
    for (let ox = -radius; ox <= radius; ox++) {
      const rowBase = (cgx + ox + 32768) * 65536;
      for (let oz = -radius; oz <= radius; oz++) {
        const list = grid.get(rowBase + (cgz + oz + 32768));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const id = list[i], k = point[id], len = length[id];
          const road = roads[street[id]];
          const a = road.pts[k], b = road.pts[k + 1];
          const ax = a[0], az = a[1], bx = b[0], bz = b[1];
          const bound = road.hw + best;
          if (x < Math.min(ax, bx) - bound || x > Math.max(ax, bx) + bound ||
              z < Math.min(az, bz) - bound || z > Math.max(az, bz) + bound) continue;
          const dx = bx - ax, dz = bz - az;
          if (filterFn && !filterFn(road, dx / len, dz / len)) continue;
          let t = ((x - ax) * dx + (z - az) * dz) * (1 / (len * len));
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz)) - road.hw;
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  return { queryMinClearance };
}

export function createRoadUpgradeClearanceGuard(footprint, groundRoads) {
  const hasFootprint = Boolean(footprint && typeof footprint.clearanceToOther === 'function');
  const localIndex = buildLocalCrossingIndex(groundRoads, 28);

  function clearanceAll(x, z, maxDist = 14) {
    if (hasFootprint) return footprint.clearanceToOther(x, z, -1, -999, 1, maxDist);
    return localIndex.queryMinClearance(x, z, null, maxDist);
  }

  function clearanceOther(x, z, selfRoadId, maxDist = 14, selfRoadId2 = -1) {
    if (hasFootprint) return footprint.clearanceToOther(x, z, selfRoadId, -999, 1, maxDist, 6, selfRoadId2);
    return localIndex.queryMinClearance(x, z, (s) => s.rid !== selfRoadId && s.rid !== selfRoadId2, maxDist);
  }

  // 只判断是否达到间距的调用无需寻找更远的道路，完整距离接口仍保留。
  function searchBound(minClr) {
    return Math.min(14, Math.max(1, minClr + .01));
  }

  function isPointClearOfAllRoads(x, z, minClr = 0.65) {
    return clearanceAll(x, z, searchBound(minClr)) >= minClr;
  }

  function isPointClearOfOtherRoads(x, z, selfRoadId, minClr = 0.65, selfRoadId2 = -1) {
    return clearanceOther(x, z, selfRoadId, searchBound(minClr), selfRoadId2) >= minClr;
  }

  function isSpanClearOfOtherRoads(ax, az, bx, bz, selfRoadId, minClr = 0.65, selfRoadId2 = -1) {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(len / 3.5));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      if (clearanceOther(ax + (bx - ax) * f, az + (bz - az) * f, selfRoadId, searchBound(minClr), selfRoadId2) < minClr) {
        return false;
      }
    }
    return true;
  }

  /**
   * Checks whether a median point `(x, z)` oriented along `(fx, fz)` is crossed by or intrudes into
   * any non-parent vehicular road (different street name OR crossing angle `|dot| < 0.78`), OR sits
   * deeply inside even a same-name carriageway (`clr < -0.55`).
   */
  function isMedianBlockedByCrossingRoad(x, z, fx, fz, parentNames = null, minClr = 1.6) {
    const fl = Math.hypot(fx, fz) || 1;
    const ux = fx / fl;
    const uz = fz / fl;
    const nameSet = parentNames
      ? (parentNames instanceof Set ? parentNames : new Set(Array.isArray(parentNames) ? parentNames : [parentNames]))
      : null;

    const crossClr = localIndex.queryMinClearance(
      x,
      z,
      (s, dx, dz) => {
        const dot = Math.abs(dx * ux + dz * uz);
        const sameName = Boolean(nameSet && s.name && nameSet.has(s.name));
        // 只要是不同路名（含无名支路）或夹角明显交叉，即视为横向穿越道路
        return !sameName || dot < 0.78;
      },
      searchBound(minClr)
    );
    if (crossClr < minClr) return true;

    // 额外防护：即使是同路名平行双幅，也绝不能深陷某条机动车道中心（> 0.55m 侵入）
    if (nameSet && nameSet.size > 0) {
      const sameClr = localIndex.queryMinClearance(
        x,
        z,
        (s) => Boolean(s.name && nameSet.has(s.name)),
        1
      );
      if (sameClr < -0.55) return true;
    }
    return false;
  }

  /**
   * Ensures a bus shelter footprint (length along `(fx, fz)`, depth along `(rx, rz)`) clears all vehicular roads.
   */
  function isShelterFootprintClear(cx, cz, fx, fz, rx, rz, lengthM, depthM = 1.8, minClr = 0.55) {
    const hl = lengthM * 0.5;
    const hd = depthM * 0.5;
    const alongSamples = [-hl, -hl * 0.5, 0, hl * 0.5, hl];
    const acrossSamples = [-hd, hd];
    for (let i = 0; i < alongSamples.length; i++) {
      const u = alongSamples[i];
      for (let j = 0; j < acrossSamples.length; j++) {
        const v = acrossSamples[j];
        const px = cx + fx * u + rx * v;
        const pz = cz + fz * u + rz * v;
        if (clearanceAll(px, pz, searchBound(minClr)) < minClr) return false;
      }
    }
    return true;
  }

  /**
   * Resolves a double-truss traffic gantry (`cx, cz, yaw, spanW`) so BOTH steel pillar plinths sit
   * outside every vehicular road (`clearance >= minClr`). Tries symmetric/asymmetric span widening
   * first, then small along-road nudges before giving up.
   */
  function resolveDoubleTrussGantry(cx, cz, yaw, spanW, minClr = 0.75) {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    const tryAt = (bx, bz) => {
      const half0 = spanW * 0.5;
      let leftOff = -half0;
      let rightOff = half0;

      // 分别向外微调左/右立柱（最多外扩 6.5m），确保两脚完全离开车道柏油面
      let leftOk = isPointClearOfAllRoads(bx + rx * leftOff, bz + rz * leftOff, minClr);
      if (!leftOk) {
        for (let add = 0.5; add <= 6.5; add += 0.5) {
          const cand = -half0 - add;
          if (isPointClearOfAllRoads(bx + rx * cand, bz + rz * cand, minClr)) {
            leftOff = cand;
            leftOk = true;
            break;
          }
        }
      }
      if (!leftOk) return null;

      let rightOk = isPointClearOfAllRoads(bx + rx * rightOff, bz + rz * rightOff, minClr);
      if (!rightOk) {
        for (let add = 0.5; add <= 6.5; add += 0.5) {
          const cand = half0 + add;
          if (isPointClearOfAllRoads(bx + rx * cand, bz + rz * cand, minClr)) {
            rightOff = cand;
            rightOk = true;
            break;
          }
        }
      }
      if (!rightOk) return null;

      const finalSpan = rightOff - leftOff;
      if (finalSpan > 34.0) return null;
      const midOff = (leftOff + rightOff) * 0.5;
      return {
        cx: bx + rx * midOff,
        cz: bz + rz * midOff,
        spanW: finalSpan,
      };
    };

    const shifts = [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, -20];
    for (let i = 0; i < shifts.length; i++) {
      const d = shifts[i];
      const res = tryAt(cx + fx * d, cz + fz * d);
      if (res) return res;
    }
    return null;
  }

  /**
   * Resolves a cantilever gantry pillar `(x, z)` with arm `(armDirX, armDirZ)` so the pillar sits
   * cleanly outside every vehicular road while keeping the overhead sign board over the lanes.
   */
  function resolveCantileverGantry(x, z, armDirX, armDirZ, armLen, minClr = 0.75) {
    const al = Math.hypot(armDirX, armDirZ) || 1;
    const ax = armDirX / al;
    const az = armDirZ / al;
    // 沿道路切线方向 (tx, tz) 垂直于悬臂
    const tx = -az;
    const tz = ax;

    if (isPointClearOfAllRoads(x, z, minClr)) {
      return { x, z, armLen };
    }
    // 优先沿悬臂反方向退至人行道外缘并同步加长悬臂（牌面保持正对原车道！）
    for (let back = 0.5; back <= 5.5; back += 0.5) {
      const nx = x - ax * back;
      const nz = z - az * back;
      if (isPointClearOfAllRoads(nx, nz, minClr)) {
        return { x: nx, z: nz, armLen: armLen + back };
      }
    }
    // 其次沿道路前后微移 + 外退
    for (const shift of [4, -4, 8, -8, 12, -12]) {
      for (let back = 0; back <= 5.5; back += 0.75) {
        const nx = x + tx * shift - ax * back;
        const nz = z + tz * shift - az * back;
        if (isPointClearOfAllRoads(nx, nz, minClr)) {
          return { x: nx, z: nz, armLen: armLen + back };
        }
      }
    }
    return null;
  }

  return {
    clearanceAll,
    clearanceOther,
    isPointClearOfAllRoads,
    isPointClearOfOtherRoads,
    isSpanClearOfOtherRoads,
    isMedianBlockedByCrossingRoad,
    isShelterFootprintClear,
    resolveDoubleTrussGantry,
    resolveCantileverGantry,
  };
}
