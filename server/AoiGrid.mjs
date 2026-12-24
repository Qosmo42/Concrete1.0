/**
 * 网上柳州（LIUZHOU ONLINE）· 2D 空间网格 AOI（Area of Interest）索引
 *
 * - 覆盖 6.4km × 4.8km 柳州城中半岛及周边区域，默认格子尺寸 cellSize = 150m
 * - 查询 3×3 邻域（450m × 450m）内按平方距离排序的最近 maxCount 个邻居（默认 40）
 * - 支持迟滞防抖（Hysteresis）：对已在可见集合内的邻居施加 0.38× 平方距离加权，彻底消除第 40 名边界 join/leave 抖动
 * - 复用内部定长选优缓冲，200 人同屏查询零临时对象分配
 */

const CELL_OFFSET = 32768;
const CELL_STRIDE = 65536;
const HYSTERESIS_DIST_SQ_FACTOR = 0.38;

export class AoiGrid {
  constructor({ cellSize = 150 } = {}) {
    const parsedSize = Number(cellSize);
    this.cellSize = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 150;
    this._invCellSize = 1 / this.cellSize;
    this._entities = new Map();
    this._cells = new Map();
    this._topIds = [];
    this._topScores = [];
    this._lastCandidateCount = 0;
  }

  _cellKey(cx, cz) {
    return (cx + CELL_OFFSET) * CELL_STRIDE + (cz + CELL_OFFSET);
  }

  upsert(id, x, z) {
    if (id === undefined || id === null || id === '') return false;
    const nx = Number(x);
    const nz = Number(z);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) return false;

    const cx = Math.floor(nx * this._invCellSize);
    const cz = Math.floor(nz * this._invCellSize);
    const cellKey = this._cellKey(cx, cz);

    const existing = this._entities.get(id);
    if (existing) {
      existing.x = nx;
      existing.z = nz;
      if (existing.cellKey !== cellKey) {
        const oldCell = this._cells.get(existing.cellKey);
        if (oldCell) {
          oldCell.delete(existing);
          if (oldCell.size === 0) {
            this._cells.delete(existing.cellKey);
          }
        }
        let nextCell = this._cells.get(cellKey);
        if (!nextCell) {
          nextCell = new Set();
          this._cells.set(cellKey, nextCell);
        }
        nextCell.add(existing);
        existing.cx = cx;
        existing.cz = cz;
        existing.cellKey = cellKey;
      }
      return true;
    }

    const entry = { id, x: nx, z: nz, cx, cz, cellKey };
    this._entities.set(id, entry);
    let cell = this._cells.get(cellKey);
    if (!cell) {
      cell = new Set();
      this._cells.set(cellKey, cell);
    }
    cell.add(entry);
    return true;
  }

  remove(id) {
    const existing = this._entities.get(id);
    if (!existing) return false;
    this._entities.delete(id);
    const cell = this._cells.get(existing.cellKey);
    if (cell) {
      cell.delete(existing);
      if (cell.size === 0) {
        this._cells.delete(existing.cellKey);
      }
    }
    return true;
  }

  has(id) {
    return this._entities.has(id);
  }

  queryNearby(id, x, z, maxCount = 40, existingVisibleSet = null) {
    const limit = Math.max(0, Math.floor(Number(maxCount) || 0));
    this._lastCandidateCount = 0;
    if (limit === 0) return [];

    let qx = Number(x);
    let qz = Number(z);
    if (!Number.isFinite(qx) || !Number.isFinite(qz)) {
      const self = this._entities.get(id);
      if (!self) return [];
      qx = self.x;
      qz = self.z;
    }

    const cx = Math.floor(qx * this._invCellSize);
    const cz = Math.floor(qz * this._invCellSize);
    const useHysteresis = Boolean(
      existingVisibleSet &&
      typeof existingVisibleSet.has === 'function' &&
      existingVisibleSet.size > 0
    );

    const topIds = this._topIds;
    const topScores = this._topScores;
    let topCount = 0;
    let totalCandidates = 0;
    let worstScore = Infinity;
    let worstId = '';

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = this._cells.get(this._cellKey(cx + dx, cz + dz));
        if (!cell) continue;
        for (const entry of cell) {
          const eid = entry.id;
          if (eid === id) continue;
          totalCandidates++;

          const ddx = entry.x - qx;
          const ddz = entry.z - qz;
          const distSq = ddx * ddx + ddz * ddz;
          const score = useHysteresis && existingVisibleSet.has(eid)
            ? distSq * HYSTERESIS_DIST_SQ_FACTOR
            : distSq;

          if (topCount === limit) {
            if (score > worstScore || (score === worstScore && eid >= worstId)) {
              continue;
            }
          }

          // Binary search insertion position in sorted topScores/topIds [0..topCount)
          let lo = 0;
          let hi = topCount;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            const ms = topScores[mid];
            if (ms < score || (ms === score && topIds[mid] < eid)) {
              lo = mid + 1;
            } else {
              hi = mid;
            }
          }

          if (topCount < limit) {
            for (let k = topCount; k > lo; k--) {
              topIds[k] = topIds[k - 1];
              topScores[k] = topScores[k - 1];
            }
            topIds[lo] = eid;
            topScores[lo] = score;
            topCount++;
            if (topCount === limit) {
              worstScore = topScores[limit - 1];
              worstId = topIds[limit - 1];
            }
          } else {
            for (let k = limit - 1; k > lo; k--) {
              topIds[k] = topIds[k - 1];
              topScores[k] = topScores[k - 1];
            }
            topIds[lo] = eid;
            topScores[lo] = score;
            worstScore = topScores[limit - 1];
            worstId = topIds[limit - 1];
          }
        }
      }
    }

    this._lastCandidateCount = totalCandidates;
    if (topCount === 0) return [];

    const result = new Array(topCount);
    for (let i = 0; i < topCount; i++) {
      result[i] = topIds[i];
      topIds[i] = '';
    }
    return result;
  }

  get lastCandidateCount() {
    return this._lastCandidateCount;
  }

  queryWithinRadius(x, z, radius = 450, excludeId = null) {
    const qx = Number(x);
    const qz = Number(z);
    const r = Number(radius);
    if (!Number.isFinite(qx) || !Number.isFinite(qz) || !Number.isFinite(r) || r <= 0) {
      return [];
    }
    const rSq = r * r;
    const cellSpan = Math.max(1, Math.min(8, Math.ceil(r * this._invCellSize)));
    const cx = Math.floor(qx * this._invCellSize);
    const cz = Math.floor(qz * this._invCellSize);
    const out = [];
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dz = -cellSpan; dz <= cellSpan; dz++) {
        const cell = this._cells.get(this._cellKey(cx + dx, cz + dz));
        if (!cell) continue;
        for (const entry of cell) {
          if (excludeId !== null && entry.id === excludeId) continue;
          const ddx = entry.x - qx;
          const ddz = entry.z - qz;
          if (ddx * ddx + ddz * ddz <= rSq) {
            out.push(entry.id);
          }
        }
      }
    }
    return out;
  }

  clear() {
    this._entities.clear();
    this._cells.clear();
  }

  get cellCount() {
    return this._cells.size;
  }

  get entityCount() {
    return this._entities.size;
  }

  getStats() {
    return {
      cellCount: this._cells.size,
      entityCount: this._entities.size,
      cellSize: this.cellSize,
    };
  }
}

export default AoiGrid;
