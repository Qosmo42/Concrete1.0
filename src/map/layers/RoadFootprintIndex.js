/* ============================================================================
 * 全城机动车道胶囊空间索引（RoadFootprintIndex）
 * ============================================================================ */

export function buildRoadFootprintIndex(roads, minRank = 1, buildCompatGrid = true) {
  const cellSize = 22;
  const invCompatCell = 1 / cellSize;
  // 高频路缘采样使用更细的查询网格。外部 22 米网格和每条路的实际判定宽度不变。
  const csrCellSize = buildCompatGrid ? 8 : 14;
  const invCell = 1 / csrCellSize;
  const grid = buildCompatGrid ? new Map() : null;
  const fastGrid = new Map();
  // 直接写入查询需要的结构。粗略路面、桥面和后台结果通常根本不需要对象数组。
  let capacity = 0;
  for (const road of roads) {
    if (road.spec.rank >= minRank) capacity += Math.max(0, (road.pts || road.path).length - 1);
  }
  let segments = null;
  let segCount = 0;
  const segAx = new Float64Array(capacity);
  const segAz = new Float64Array(capacity);
  const segDx = new Float64Array(capacity);
  const segDz = new Float64Array(capacity);
  const segInvL2 = new Float64Array(capacity);
  const segHalfW = new Float64Array(capacity);
  const segAMinX = new Float64Array(capacity);
  const segAMaxX = new Float64Array(capacity);
  const segAMinZ = new Float64Array(capacity);
  const segAMaxZ = new Float64Array(capacity);
  const segRoadId = new Int32Array(capacity);
  const segSegIdx = new Int32Array(capacity);
  const segRank = new Int32Array(capacity);

  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGz = Infinity;
  let maxGz = -Infinity;

  function addCompatCell(minX, maxX, minZ, maxZ, id) {
    const x0 = Math.floor(minX * invCompatCell), x1 = Math.floor(maxX * invCompatCell);
    const z0 = Math.floor(minZ * invCompatCell), z1 = Math.floor(maxZ * invCompatCell);
    for (let x = x0; x <= x1; x++) {
      const row = (x + 32768) * 65536;
      for (let z = z0; z <= z1; z++) {
        const key = row + z + 32768;
        let list = fastGrid.get(key);
        if (!list) {
          list = [];
          fastGrid.set(key, list);
          grid.set(`${x},${z}`, list);
        }
        list.push(id);
      }
    }
  }

  for (const road of roads) {
    if (road.spec.rank < minRank) continue;
    const pts = road.pts || road.path;
    const halfW = road.width * 0.5;
    for (let i = 0; i + 1 < pts.length; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const len = Math.sqrt(l2);
      if (len < 0.05) continue;

      const aMinX = ax < bx ? ax : bx;
      const aMaxX = ax > bx ? ax : bx;
      const aMinZ = az < bz ? az : bz;
      const aMaxZ = az > bz ? az : bz;
      const segMinX = aMinX - halfW - 3;
      const segMaxX = aMaxX + halfW + 3;
      const segMinZ = aMinZ - halfW - 3;
      const segMaxZ = aMaxZ + halfW + 3;
      const gx0 = Math.floor(segMinX * invCell);
      const gx1 = Math.floor(segMaxX * invCell);
      const gz0 = Math.floor(segMinZ * invCell);
      const gz1 = Math.floor(segMaxZ * invCell);
      if (gx0 < minGx) minGx = gx0;
      if (gx1 > maxGx) maxGx = gx1;
      if (gz0 < minGz) minGz = gz0;
      if (gz1 > maxGz) maxGz = gz1;

      const id = segCount++;
      segAx[id] = ax;
      segAz[id] = az;
      segDx[id] = dx;
      segDz[id] = dz;
      segInvL2[id] = 1 / l2;
      segHalfW[id] = halfW;
      segAMinX[id] = aMinX;
      segAMaxX[id] = aMaxX;
      segAMinZ[id] = aMinZ;
      segAMaxZ[id] = aMaxZ;
      segRoadId[id] = road.id;
      segSegIdx[id] = i;
      segRank[id] = road.spec.rank;
      if (buildCompatGrid) addCompatCell(segMinX, segMaxX, segMinZ, segMaxZ, id);
    }
  }

  // 稠密区域使用连续网格，稀疏区域保留 22 米格查找。
  const hasGrid = segCount > 0 && Number.isFinite(minGx);
  const gridCols = hasGrid ? maxGx - minGx + 1 : 0;
  const gridRows = hasGrid ? maxGz - minGz + 1 : 0;
  const numCells = gridCols * gridRows;
  const useDenseCSR = hasGrid && numCells > 0 && numCells <= 960000;
  let cellStart = null;
  let cellSegs = null;
  let cellMaxRank = null;
  let cellOnlyRoadId = null;

  const CELL_EMPTY_RID = -2147483648;
  const CELL_MULTI_RID = -2147483647;

  if (useDenseCSR) {
    const counts = new Int32Array(numCells);
    cellMaxRank = new Uint8Array(numCells);
    // 严禁使用 0 / -1 哨兵：real roadId 可为 0，且外部通用查询一律传入 selfRoadId = -1 / selfRoadId2 = -1
    cellOnlyRoadId = new Int32Array(numCells);
    cellOnlyRoadId.fill(CELL_EMPTY_RID);
    for (let i = 0; i < segCount; i++) {
      const halfW = segHalfW[i];
      const rid = segRoadId[i];
      const rk = segRank[i];
      const gx0 = Math.floor((segAMinX[i] - halfW - 3) * invCell) - minGx;
      const gx1 = Math.floor((segAMaxX[i] + halfW + 3) * invCell) - minGx;
      const gz0 = Math.floor((segAMinZ[i] - halfW - 3) * invCell) - minGz;
      const gz1 = Math.floor((segAMaxZ[i] + halfW + 3) * invCell) - minGz;
      for (let gx = gx0; gx <= gx1; gx++) {
        const colBase = gx * gridRows;
        for (let gz = gz0; gz <= gz1; gz++) {
          const c = colBase + gz;
          counts[c]++;
          if (rk > cellMaxRank[c]) cellMaxRank[c] = rk;
          const prevRid = cellOnlyRoadId[c];
          if (prevRid === CELL_EMPTY_RID) cellOnlyRoadId[c] = rid;
          else if (prevRid !== rid) cellOnlyRoadId[c] = CELL_MULTI_RID;
        }
      }
    }
    cellStart = new Int32Array(numCells + 1);
    let acc = 0;
    for (let c = 0; c < numCells; c++) {
      cellStart[c] = acc;
      acc += counts[c];
    }
    cellStart[numCells] = acc;
    cellSegs = new Int32Array(acc);
    const writePos = counts;
    writePos.set(cellStart.subarray(0, numCells));
    for (let i = 0; i < segCount; i++) {
      const halfW = segHalfW[i];
      const gx0 = Math.floor((segAMinX[i] - halfW - 3) * invCell) - minGx;
      const gx1 = Math.floor((segAMaxX[i] + halfW + 3) * invCell) - minGx;
      const gz0 = Math.floor((segAMinZ[i] - halfW - 3) * invCell) - minGz;
      const gz1 = Math.floor((segAMaxZ[i] + halfW + 3) * invCell) - minGz;
      for (let gx = gx0; gx <= gx1; gx++) {
        const colBase = gx * gridRows;
        for (let gz = gz0; gz <= gz1; gz++) {
          cellSegs[writePos[colBase + gz]++] = i;
        }
      }
    }
  } else if (!buildCompatGrid) {
    for (let i = 0; i < segCount; i++) {
      const halfW = segHalfW[i];
      const gx0 = Math.floor((segAMinX[i] - halfW - 3) * invCompatCell);
      const gx1 = Math.floor((segAMaxX[i] + halfW + 3) * invCompatCell);
      const gz0 = Math.floor((segAMinZ[i] - halfW - 3) * invCompatCell);
      const gz1 = Math.floor((segAMaxZ[i] + halfW + 3) * invCompatCell);
      for (let gx = gx0; gx <= gx1; gx++) {
        const rowBase = (gx + 32768) * 65536;
        for (let gz = gz0; gz <= gz1; gz++) {
          const ikey = rowBase + (gz + 32768);
          let list = fastGrid.get(ikey);
          if (!list) {
            list = [];
            fastGrid.set(ikey, list);
          }
          list.push(i);
        }
      }
    }
  }

  // 防重复访问标记（避免跨网格多次重复计算同一段）
  const visited = new Uint32Array(segCount);
  let stamp = 1;

  function nextStamp() {
    stamp++;
    if (stamp === 0xffffffff) {
      visited.fill(0);
      stamp = 1;
    }
    return stamp;
  }

  /**
   * 计算点 (x, z) 到任意“其他机动车道”沥青边缘的有符号净空距离：
   *  - 返回值 < 0：位于其他车行道内部；
   *  - 返回值 > 0：位于其他车行道边缘之外的安全距离（米）。
   */
  function clearanceToOther(
    x,
    z,
    selfRoadId,
    selfSegIdx = -999,
    minSegRank = 1,
    searchRadius = 14,
    selfSkipSegs = 6,
    selfRoadId2 = -1
  ) {
    if (segCount === 0) return searchRadius;
    let minClr = searchRadius;

    if (useDenseCSR) {
      const cgx = Math.floor(x * invCell) - minGx;
      const cgz = Math.floor(z * invCell) - minGz;
      const skipAllSelf = selfSegIdx < -500;

      // 快速路径：每条路段已按 halfW + 3.0 写入所有覆盖格；先查中心单格（无重复 ID、免 visited 开销）
      if (cgx >= 0 && cgx < gridCols && cgz >= 0 && cgz < gridRows) {
        const cIdx = cgx * gridRows + cgz;
        if (cellMaxRank[cIdx] >= minSegRank) {
          const onlyRid = cellOnlyRoadId[cIdx];
          const skipOnly =
            onlyRid === CELL_EMPTY_RID ||
            (onlyRid >= 0 &&
              ((selfRoadId2 >= 0 && onlyRid === selfRoadId2) ||
                (skipAllSelf && selfRoadId >= 0 && onlyRid === selfRoadId)));
          if (!skipOnly) {
            const start = cellStart[cIdx];
            const end = cellStart[cIdx + 1];
            for (let p = start; p < end; p++) {
              const id = cellSegs[p];
              if (segRank[id] < minSegRank) continue;
              const rid = segRoadId[id];
              if (rid === selfRoadId2) continue;
              if (rid === selfRoadId) {
                if (skipAllSelf || Math.abs(segSegIdx[id] - selfSegIdx) <= selfSkipSegs) continue;
              }
              const hw = segHalfW[id];
              const bound = hw + minClr;
              if (bound > 0) {
                if (
                  x < segAMinX[id] - bound ||
                  x > segAMaxX[id] + bound ||
                  z < segAMinZ[id] - bound ||
                  z > segAMaxZ[id] + bound
                ) {
                  continue;
                }
              }
              const ax = segAx[id];
              const az = segAz[id];
              const dx = segDx[id];
              const dz = segDz[id];
              const invL2 = segInvL2[id];
              let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
              if (t < 0) t = 0;
              else if (t > 1) t = 1;
              const px = ax + t * dx - x;
              const pz = az + t * dz - z;
              const dSq = px * px + pz * pz;
              if (bound > 0 && dSq >= bound * bound) continue;
              const clr = Math.sqrt(dSq) - hw;
              if (clr < minClr) minClr = clr;
            }
          }
        }
      }

      // 数学定理：若 minClr <= 3.0，任何 clr < minClr 的路段距 (x,z) < halfW + 3.0，必已包含在中心单格内！
      if (minClr <= 3.0) return minClr;

      const extra = minClr - 3.0;
      let gx0 = Math.floor((x - extra) * invCell) - minGx;
      let gx1 = Math.floor((x + extra) * invCell) - minGx;
      let gz0 = Math.floor((z - extra) * invCell) - minGz;
      let gz1 = Math.floor((z + extra) * invCell) - minGz;
      if (gx0 < 0) gx0 = 0;
      if (gx1 >= gridCols) gx1 = gridCols - 1;
      if (gz0 < 0) gz0 = 0;
      if (gz1 >= gridRows) gz1 = gridRows - 1;
      if (gx0 > gx1 || gz0 > gz1) return minClr;
      if (gx0 === cgx && gx1 === cgx && gz0 === cgz && gz1 === cgz) return minClr;

      const s = nextStamp();
      for (let gx = gx0; gx <= gx1; gx++) {
        const colBase = gx * gridRows;
        for (let gz = gz0; gz <= gz1; gz++) {
          if (gx === cgx && gz === cgz) continue;
          const cIdx = colBase + gz;
          if (cellMaxRank[cIdx] < minSegRank) continue;
          const onlyRid = cellOnlyRoadId[cIdx];
          if (
            onlyRid === CELL_EMPTY_RID ||
            (onlyRid >= 0 &&
              ((selfRoadId2 >= 0 && onlyRid === selfRoadId2) ||
                (skipAllSelf && selfRoadId >= 0 && onlyRid === selfRoadId)))
          ) {
            continue;
          }
          const start = cellStart[cIdx];
          const end = cellStart[cIdx + 1];
          for (let p = start; p < end; p++) {
            const id = cellSegs[p];
            if (visited[id] === s) continue;
            visited[id] = s;
            if (segRank[id] < minSegRank) continue;
            const rid = segRoadId[id];
            if (rid === selfRoadId2) continue;
            if (rid === selfRoadId) {
              if (skipAllSelf || Math.abs(segSegIdx[id] - selfSegIdx) <= selfSkipSegs) continue;
            }
            const hw = segHalfW[id];
            const bound = hw + minClr;
            if (bound > 0) {
              if (
                x < segAMinX[id] - bound ||
                x > segAMaxX[id] + bound ||
                z < segAMinZ[id] - bound ||
                z > segAMaxZ[id] + bound
              ) {
                continue;
              }
            }
            const ax = segAx[id];
            const az = segAz[id];
            const dx = segDx[id];
            const dz = segDz[id];
            const invL2 = segInvL2[id];
            let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const px = ax + t * dx - x;
            const pz = az + t * dz - z;
            const dSq = px * px + pz * pz;
            if (bound > 0 && dSq >= bound * bound) continue;
            const clr = Math.sqrt(dSq) - hw;
            if (clr < minClr) {
              minClr = clr;
            }
          }
        }
      }
      return minClr;
    }

    const s = nextStamp();
    const gx0 = Math.floor((x - searchRadius) * invCompatCell);
    const gx1 = Math.floor((x + searchRadius) * invCompatCell);
    const gz0 = Math.floor((z - searchRadius) * invCompatCell);
    const gz1 = Math.floor((z + searchRadius) * invCompatCell);

    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = fastGrid.get(rowBase + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const id = list[k];
          if (visited[id] === s) continue;
          visited[id] = s;
          if (segRank[id] < minSegRank) continue;
          const rid = segRoadId[id];
          if (rid === selfRoadId2) continue;
          if (rid === selfRoadId) {
            if (selfSegIdx < -500 || Math.abs(segSegIdx[id] - selfSegIdx) <= selfSkipSegs) continue;
          }
          const hw = segHalfW[id];
          const bound = hw + minClr;
          if (bound > 0) {
            if (
              x < segAMinX[id] - bound ||
              x > segAMaxX[id] + bound ||
              z < segAMinZ[id] - bound ||
              z > segAMaxZ[id] + bound
            ) {
              continue;
            }
          }
          const ax = segAx[id];
          const az = segAz[id];
          const dx = segDx[id];
          const dz = segDz[id];
          const invL2 = segInvL2[id];
          let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = ax + t * dx - x;
          const pz = az + t * dz - z;
          const dSq = px * px + pz * pz;
          if (bound > 0 && dSq >= bound * bound) continue;
          const clr = Math.sqrt(dSq) - hw;
          if (clr < minClr) minClr = clr;
        }
      }
    }
    return minClr;
  }

  function hasClearanceBelow(x, z, selfRoadId, selfSegIdx, minSegRank, searchRadius, threshold) {
    if (segCount === 0) return false;

    if (useDenseCSR) {
      const skipAllSelf = selfSegIdx < -500;
      // 数学精确快速路径：当 threshold <= 3.0 时，任何满足 dist < halfW + threshold 的段必已落入单格 (cgx, cgz)！
      if (threshold <= 3.0) {
        const cgx = Math.floor(x * invCell) - minGx;
        const cgz = Math.floor(z * invCell) - minGz;
        if (cgx < 0 || cgx >= gridCols || cgz < 0 || cgz >= gridRows) return false;
        const cIdx = cgx * gridRows + cgz;
        if (cellMaxRank[cIdx] < minSegRank) return false;
        const onlyRid = cellOnlyRoadId[cIdx];
        if (onlyRid === CELL_EMPTY_RID) return false;
        if (skipAllSelf && selfRoadId >= 0 && onlyRid === selfRoadId) return false;
        const start = cellStart[cIdx];
        const end = cellStart[cIdx + 1];
        for (let p = start; p < end; p++) {
          const id = cellSegs[p];
          if (segRank[id] < minSegRank) continue;
          const hw = segHalfW[id];
          if (segRoadId[id] === selfRoadId) {
            if (skipAllSelf) continue;
            const dynSkip = Math.max(8, Math.ceil((hw + threshold + 4.0) / 1.6));
            if (Math.abs(segSegIdx[id] - selfSegIdx) <= dynSkip) continue;
          }
          const bound = hw + threshold;
          if (bound <= 0) continue;
          if (
            x < segAMinX[id] - bound ||
            x > segAMaxX[id] + bound ||
            z < segAMinZ[id] - bound ||
            z > segAMaxZ[id] + bound
          ) {
            continue;
          }
          const ax = segAx[id];
          const az = segAz[id];
          const dx = segDx[id];
          const dz = segDz[id];
          const invL2 = segInvL2[id];
          let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = ax + t * dx - x;
          const pz = az + t * dz - z;
          if (px * px + pz * pz < bound * bound) return true;
        }
        return false;
      }

      const extra = threshold - 3.0;
      let gx0 = Math.floor((x - extra) * invCell) - minGx;
      let gx1 = Math.floor((x + extra) * invCell) - minGx;
      let gz0 = Math.floor((z - extra) * invCell) - minGz;
      let gz1 = Math.floor((z + extra) * invCell) - minGz;
      if (gx0 < 0) gx0 = 0;
      if (gx1 >= gridCols) gx1 = gridCols - 1;
      if (gz0 < 0) gz0 = 0;
      if (gz1 >= gridRows) gz1 = gridRows - 1;
      if (gx0 > gx1 || gz0 > gz1) return false;

      const multiCell = gx1 > gx0 || gz1 > gz0;
      const s = multiCell ? nextStamp() : 0;
      for (let gx = gx0; gx <= gx1; gx++) {
        const colBase = gx * gridRows;
        for (let gz = gz0; gz <= gz1; gz++) {
          const cIdx = colBase + gz;
          if (cellMaxRank[cIdx] < minSegRank) continue;
          const onlyRid = cellOnlyRoadId[cIdx];
          if (onlyRid === CELL_EMPTY_RID) continue;
          if (skipAllSelf && selfRoadId >= 0 && onlyRid === selfRoadId) continue;
          const start = cellStart[cIdx];
          const end = cellStart[cIdx + 1];
          for (let p = start; p < end; p++) {
            const id = cellSegs[p];
            if (multiCell) {
              if (visited[id] === s) continue;
              visited[id] = s;
            }
            if (segRank[id] < minSegRank) continue;
            const hw = segHalfW[id];
            if (segRoadId[id] === selfRoadId) {
              if (skipAllSelf) continue;
              const dynSkip = Math.max(8, Math.ceil((hw + threshold + 4.0) / 1.6));
              if (Math.abs(segSegIdx[id] - selfSegIdx) <= dynSkip) continue;
            }
            const bound = hw + threshold;
            if (bound <= 0) continue;
            if (
              x < segAMinX[id] - bound ||
              x > segAMaxX[id] + bound ||
              z < segAMinZ[id] - bound ||
              z > segAMaxZ[id] + bound
            ) {
              continue;
            }
            const ax = segAx[id];
            const az = segAz[id];
            const dx = segDx[id];
            const dz = segDz[id];
            const invL2 = segInvL2[id];
            let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const px = ax + t * dx - x;
            const pz = az + t * dz - z;
            if (px * px + pz * pz < bound * bound) return true;
          }
        }
      }
      return false;
    }

    const s = nextStamp();
    const gx0 = Math.floor((x - searchRadius) * invCompatCell);
    const gx1 = Math.floor((x + searchRadius) * invCompatCell);
    const gz0 = Math.floor((z - searchRadius) * invCompatCell);
    const gz1 = Math.floor((z + searchRadius) * invCompatCell);

    for (let gx = gx0; gx <= gx1; gx++) {
      const rowBase = (gx + 32768) * 65536;
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = fastGrid.get(rowBase + (gz + 32768));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const id = list[k];
          if (visited[id] === s) continue;
          visited[id] = s;
          if (segRank[id] < minSegRank) continue;
          const hw = segHalfW[id];
          if (segRoadId[id] === selfRoadId) {
            const dynSkip = Math.max(8, Math.ceil((hw + threshold + 4.0) / 1.6));
            if (selfSegIdx < -500 || Math.abs(segSegIdx[id] - selfSegIdx) <= dynSkip) continue;
          }
          const bound = hw + threshold;
          if (bound <= 0) continue;
          if (
            x < segAMinX[id] - bound ||
            x > segAMaxX[id] + bound ||
            z < segAMinZ[id] - bound ||
            z > segAMaxZ[id] + bound
          ) {
            continue;
          }
          const ax = segAx[id];
          const az = segAz[id];
          const dx = segDx[id];
          const dz = segDz[id];
          const invL2 = segInvL2[id];
          let t = invL2 > 0 ? ((x - ax) * dx + (z - az) * dz) * invL2 : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const px = ax + t * dx - x;
          const pz = az + t * dz - z;
          if (px * px + pz * pz < bound * bound) return true;
        }
      }
    }
    return false;
  }

  function isInsideOther(x, z, selfRoadId, selfSegIdx = -999, margin = 0.25, minSegRank = 1) {
    return hasClearanceBelow(x, z, selfRoadId, selfSegIdx, minSegRank, 14, margin);
  }

  function isInsideAny(x, z, margin = 0.25, minSegRank = 1) {
    return hasClearanceBelow(x, z, -1, -999, minSegRank, 14, margin);
  }

  function hasAnyOtherRoadNearby(x, z, selfRoadId, radius = 20) {
    return hasClearanceBelow(x, z, selfRoadId, -999, 1, radius, radius - 1);
  }

  // 街景流式加载仍需原来的 22 米格和遍历顺序。直接读取紧凑数组，
  // 避免进城后首次摆放树木/座椅时再创建二十多万个路段对象。
  function readSegment(i, out) {
    out.ax = segAx[i];
    out.az = segAz[i];
    out.dx = segDx[i];
    out.dz = segDz[i];
    out.bx = out.dx < 0 ? segAMinX[i] : segAMaxX[i];
    out.bz = out.dz < 0 ? segAMinZ[i] : segAMaxZ[i];
    out.roadId = segRoadId[i];
    out.halfW = segHalfW[i];
    return out;
  }

  // 保留兼容接口，编辑器按需读取完整路段。
  function readSegments() {
    if (segments) return segments;
    segments = new Array(segCount);
    for (let i = 0; i < segCount; i++) {
      const ax = segAx[i], az = segAz[i], dx = segDx[i], dz = segDz[i];
      const aMinX = segAMinX[i], aMaxX = segAMaxX[i], aMinZ = segAMinZ[i], aMaxZ = segAMaxZ[i];
      const bx = dx < 0 ? aMinX : aMaxX, bz = dz < 0 ? aMinZ : aMaxZ;
      const halfW = segHalfW[i], l2 = dx * dx + dz * dz;
      segments[i] = {
        ax, az, bx, bz, dx, dz, l2, len: Math.sqrt(l2), halfW,
        roadId: segRoadId[i], segIdx: segSegIdx[i], rank: segRank[i],
        aMinX, aMaxX, aMinZ, aMaxZ,
        minX: aMinX - halfW - 3, maxX: aMaxX + halfW + 3,
        minZ: aMinZ - halfW - 3, maxZ: aMaxZ + halfW + 3,
      };
    }
    return segments;
  }

  return {
    get segments() { return readSegments(); },
    grid,
    readSegment,
    releaseFastGrid() {
      if (useDenseCSR) fastGrid.clear();
    },
    releaseBuildIndex() {
      segments = null;
      // 稀疏超大地图的查询仍依赖 fastGrid。
      if (useDenseCSR) fastGrid.clear();
    },
    fastGrid,
    cellSize,
    clearanceToOther,
    isInsideOther,
    isInsideAny,
    hasAnyOtherRoadNearby,
  };
}
