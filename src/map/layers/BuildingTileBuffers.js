// 可复用紧凑几何打包临时缓冲（单遍完成去重、法线/颜色量化与包围盒计算，finalizeBuildingsLayer 中彻底释放零常驻内存）
let _compactCapVerts = 0;
let _compactCapIdx = 0;
let _compactPos = null;
let _compactNorm = null;
let _compactCol = null;
let _compactUv = null;
let _compactBase = null;
let _compactIdx = null;

function ensureCompactScratch(maxVerts, idxCount, hasCol, hasUv, hasBase) {
  if (maxVerts > _compactCapVerts) {
    let next = _compactCapVerts > 0 ? _compactCapVerts : 65536;
    while (next < maxVerts) next *= 2;
    _compactCapVerts = next;
    _compactPos = new Float32Array(next * 3);
    _compactNorm = new Int8Array(next * 3);
    _compactCol = null;
    _compactUv = null;
    _compactBase = null;
  }
  if (hasCol && !_compactCol) _compactCol = new Uint8Array(_compactCapVerts * 3);
  if (hasUv && !_compactUv) _compactUv = new Float32Array(_compactCapVerts * 2);
  if (hasBase && !_compactBase) _compactBase = new Float32Array(_compactCapVerts);
  if (idxCount > _compactCapIdx) {
    let nextIdx = _compactCapIdx > 0 ? _compactCapIdx : 65536;
    while (nextIdx < idxCount) nextIdx *= 2;
    _compactCapIdx = nextIdx;
    _compactIdx = new Uint32Array(nextIdx);
  }
}

export function releaseCompactScratch() {
  _compactCapVerts = 0;
  _compactCapIdx = 0;
  _compactPos = null;
  _compactNorm = null;
  _compactCol = null;
  _compactUv = null;
  _compactBase = null;
  _compactIdx = null;
}

/**
 * 100% 无损几何紧凑打包（单遍零闭包版）：
 * - 自动检测连续三角面组成的矩形 Quad（[A,B,C, A,C,D] 或 [A,C,B, A,D,C]），4 顶点 + 6 索引共享公共边，零视觉变化、顶点直降 33%；
 * - 直接计算平直面法线并写入 WebGL2 硬件归一化 Int8BufferAttribute（3B/顶，相比 Float32 省 4× 显存与内存，无需额外 computeVertexNormals 分配）；
 * - 顶点色写入 WebGL2 硬件归一化 Uint8BufferAttribute（3B/顶，相比 Float32 省 4× 内存）；
 * - 顶点数 <= 65535 自动选用 Uint16 索引，否则使用 Uint32 索引。
 */
export function packBuildingSurface(
  posSrc,
  { colArr: colSrc = null, uvArr: uvSrc = null, baseArr: baseSrc = null } = {}
) {
  const posLen = posSrc ? posSrc.length : 0;
  const rawVerts = (posLen / 3) | 0;
  const triCount = (rawVerts / 3) | 0;
  if (triCount <= 0) return null;

  const posArr = posSrc.data || posSrc;
  const hasCol = Boolean(colSrc && colSrc.length === posLen);
  const colArr = hasCol ? colSrc.data || colSrc : null;
  const colIsU8 = Boolean(hasCol && colSrc.isUint8ColorList);
  const hasUv = Boolean(uvSrc && uvSrc.length === rawVerts * 2);
  const uvArr = hasUv ? uvSrc.data || uvSrc : null;
  const hasBase = Boolean(baseSrc && baseSrc.length === rawVerts);
  const baseArr = hasBase ? baseSrc.data || baseSrc : null;
  const idxCount = triCount * 3;

  ensureCompactScratch(rawVerts, idxCount, hasCol, hasUv, hasBase);

  const posBuf = _compactPos;
  const normBuf = _compactNorm;
  const colBuf = hasCol ? _compactCol : null;
  const uvBuf = hasUv ? _compactUv : null;
  const baseBuf = hasBase ? _compactBase : null;
  const idxBuf = _compactIdx;

  let vWrite = 0;
  let iWrite = 0;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  let t = 0;
  if (colIsU8 && !hasUv && !hasBase) {
    // 95% 建筑主几何特化快路径（Primary/Secondary/Roof/Signage/FarLOD）：零多余属性分支，Uint8 颜色直拷
    while (t < triCount) {
      const p0 = t * 9;
      const ax = posArr[p0],
        ay = posArr[p0 + 1],
        az = posArr[p0 + 2];
      const bx = posArr[p0 + 3],
        by = posArr[p0 + 4],
        bz = posArr[p0 + 5];
      const cx = posArr[p0 + 6],
        cy = posArr[p0 + 7],
        cz = posArr[p0 + 8];
      const n0x = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const n0y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const n0z = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l0Sq = n0x * n0x + n0y * n0y + n0z * n0z;
      let nxI = 0,
        nyI = 127,
        nzI = 0;
      if (l0Sq > 1e-20) {
        const invL0 = 127 / Math.sqrt(l0Sq);
        let nv = Math.round(n0x * invL0);
        nxI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
        nv = Math.round(n0y * invL0);
        nyI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
        nv = Math.round(n0z * invL0);
        nzI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
      }

      if (t + 1 < triCount) {
        const p1 = p0 + 9;
        if (posArr[p1] === ax && posArr[p1 + 1] === ay && posArr[p1 + 2] === az) {
          const ex = posArr[p1 + 3],
            ey = posArr[p1 + 4],
            ez = posArr[p1 + 5];
          const fx = posArr[p1 + 6],
            fy = posArr[p1 + 7],
            fz = posArr[p1 + 8];
          const isQuadStd = ex === cx && ey === cy && ez === cz;
          const isQuadFlip = !isQuadStd && fx === bx && fy === by && fz === bz;
          if (isQuadStd || isQuadFlip) {
            const c0r = colArr[p0],
              c0g = colArr[p0 + 1],
              c0b = colArr[p0 + 2];
            if (
              c0r === colArr[p0 + 6] &&
              c0g === colArr[p0 + 7] &&
              c0b === colArr[p0 + 8] &&
              c0r === colArr[p1] &&
              c0g === colArr[p1 + 1] &&
              c0b === colArr[p1 + 2] &&
              c0r === colArr[p0 + 3] &&
              c0g === colArr[p0 + 4] &&
              c0b === colArr[p0 + 5] &&
              c0r === colArr[p1 + 3] &&
              c0g === colArr[p1 + 4] &&
              c0b === colArr[p1 + 5] &&
              c0r === colArr[p1 + 6] &&
              c0g === colArr[p1 + 7] &&
              c0b === colArr[p1 + 8] &&
              l0Sq > 1e-20
            ) {
              const n1x = (ey - ay) * (fz - az) - (ez - az) * (fy - ay);
              const n1y = (ez - az) * (fx - ax) - (ex - ax) * (fz - az);
              const n1z = (ex - ax) * (fy - ay) - (ey - ay) * (fx - ax);
              const l1Sq = n1x * n1x + n1y * n1y + n1z * n1z;
              const dotN = n0x * n1x + n0y * n1y + n0z * n1z;
              if (dotN > 0 && l1Sq > 1e-20 && dotN * dotN > 0.998001 * l0Sq * l1Sq) {
                const k = vWrite;
                const o3 = k * 3;
                const qx = isQuadStd ? fx : ex;
                const qy = isQuadStd ? fy : ey;
                const qz = isQuadStd ? fz : ez;

                posBuf[o3] = ax;
                posBuf[o3 + 1] = ay;
                posBuf[o3 + 2] = az;
                posBuf[o3 + 3] = bx;
                posBuf[o3 + 4] = by;
                posBuf[o3 + 5] = bz;
                posBuf[o3 + 6] = cx;
                posBuf[o3 + 7] = cy;
                posBuf[o3 + 8] = cz;
                posBuf[o3 + 9] = qx;
                posBuf[o3 + 10] = qy;
                posBuf[o3 + 11] = qz;

                normBuf[o3] = nxI;
                normBuf[o3 + 1] = nyI;
                normBuf[o3 + 2] = nzI;
                normBuf[o3 + 3] = nxI;
                normBuf[o3 + 4] = nyI;
                normBuf[o3 + 5] = nzI;
                normBuf[o3 + 6] = nxI;
                normBuf[o3 + 7] = nyI;
                normBuf[o3 + 8] = nzI;
                normBuf[o3 + 9] = nxI;
                normBuf[o3 + 10] = nyI;
                normBuf[o3 + 11] = nzI;

                colBuf[o3] = c0r;
                colBuf[o3 + 1] = c0g;
                colBuf[o3 + 2] = c0b;
                colBuf[o3 + 3] = c0r;
                colBuf[o3 + 4] = c0g;
                colBuf[o3 + 5] = c0b;
                colBuf[o3 + 6] = c0r;
                colBuf[o3 + 7] = c0g;
                colBuf[o3 + 8] = c0b;
                colBuf[o3 + 9] = c0r;
                colBuf[o3 + 10] = c0g;
                colBuf[o3 + 11] = c0b;

                if (ax < minX) minX = ax;
                if (ax > maxX) maxX = ax;
                if (bx < minX) minX = bx;
                if (bx > maxX) maxX = bx;
                if (cx < minX) minX = cx;
                if (cx > maxX) maxX = cx;
                if (qx < minX) minX = qx;
                if (qx > maxX) maxX = qx;
                if (ay < minY) minY = ay;
                if (ay > maxY) maxY = ay;
                if (by < minY) minY = by;
                if (by > maxY) maxY = by;
                if (cy < minY) minY = cy;
                if (cy > maxY) maxY = cy;
                if (qy < minY) minY = qy;
                if (qy > maxY) maxY = qy;
                if (az < minZ) minZ = az;
                if (az > maxZ) maxZ = az;
                if (bz < minZ) minZ = bz;
                if (bz > maxZ) maxZ = bz;
                if (cz < minZ) minZ = cz;
                if (cz > maxZ) maxZ = cz;
                if (qz < minZ) minZ = qz;
                if (qz > maxZ) maxZ = qz;

                vWrite = k + 4;
                if (isQuadStd) {
                  idxBuf[iWrite] = k;
                  idxBuf[iWrite + 1] = k + 1;
                  idxBuf[iWrite + 2] = k + 2;
                  idxBuf[iWrite + 3] = k;
                  idxBuf[iWrite + 4] = k + 2;
                  idxBuf[iWrite + 5] = k + 3;
                } else {
                  idxBuf[iWrite] = k;
                  idxBuf[iWrite + 1] = k + 1;
                  idxBuf[iWrite + 2] = k + 2;
                  idxBuf[iWrite + 3] = k;
                  idxBuf[iWrite + 4] = k + 3;
                  idxBuf[iWrite + 5] = k + 1;
                }
                iWrite += 6;
                t += 2;
                continue;
              }
            }
          }
        }
      }

      const k = vWrite;
      const o3 = k * 3;
      posBuf[o3] = ax;
      posBuf[o3 + 1] = ay;
      posBuf[o3 + 2] = az;
      posBuf[o3 + 3] = bx;
      posBuf[o3 + 4] = by;
      posBuf[o3 + 5] = bz;
      posBuf[o3 + 6] = cx;
      posBuf[o3 + 7] = cy;
      posBuf[o3 + 8] = cz;

      normBuf[o3] = nxI;
      normBuf[o3 + 1] = nyI;
      normBuf[o3 + 2] = nzI;
      normBuf[o3 + 3] = nxI;
      normBuf[o3 + 4] = nyI;
      normBuf[o3 + 5] = nzI;
      normBuf[o3 + 6] = nxI;
      normBuf[o3 + 7] = nyI;
      normBuf[o3 + 8] = nzI;

      colBuf[o3] = colArr[p0];
      colBuf[o3 + 1] = colArr[p0 + 1];
      colBuf[o3 + 2] = colArr[p0 + 2];
      colBuf[o3 + 3] = colArr[p0 + 3];
      colBuf[o3 + 4] = colArr[p0 + 4];
      colBuf[o3 + 5] = colArr[p0 + 5];
      colBuf[o3 + 6] = colArr[p0 + 6];
      colBuf[o3 + 7] = colArr[p0 + 7];
      colBuf[o3 + 8] = colArr[p0 + 8];

      if (ax < minX) minX = ax;
      if (ax > maxX) maxX = ax;
      if (bx < minX) minX = bx;
      if (bx > maxX) maxX = bx;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (ay < minY) minY = ay;
      if (ay > maxY) maxY = ay;
      if (by < minY) minY = by;
      if (by > maxY) maxY = by;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (az < minZ) minZ = az;
      if (az > maxZ) maxZ = az;
      if (bz < minZ) minZ = bz;
      if (bz > maxZ) maxZ = bz;
      if (cz < minZ) minZ = cz;
      if (cz > maxZ) maxZ = cz;

      vWrite = k + 3;
      idxBuf[iWrite] = k;
      idxBuf[iWrite + 1] = k + 1;
      idxBuf[iWrite + 2] = k + 2;
      iWrite += 3;
      t += 1;
    }
  } else {
    while (t < triCount) {
      const p0 = t * 9;
      const ax = posArr[p0],
        ay = posArr[p0 + 1],
        az = posArr[p0 + 2];
      const bx = posArr[p0 + 3],
        by = posArr[p0 + 4],
        bz = posArr[p0 + 5];
      const cx = posArr[p0 + 6],
        cy = posArr[p0 + 7],
        cz = posArr[p0 + 8];
      const n0x = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const n0y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const n0z = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l0Sq = n0x * n0x + n0y * n0y + n0z * n0z;
      const l0 = Math.sqrt(l0Sq);
      let nxI = 0;
      let nyI = 127;
      let nzI = 0;
      if (l0 > 1e-10) {
        const invL0 = 127 / l0;
        let nv = Math.round(n0x * invL0);
        nxI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
        nv = Math.round(n0y * invL0);
        nyI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
        nv = Math.round(n0z * invL0);
        nzI = nv < -127 ? -127 : nv > 127 ? 127 : nv;
      }

      if (t + 1 < triCount) {
        const p1 = p0 + 9;
        const dx = posArr[p1],
          dy = posArr[p1 + 1],
          dz = posArr[p1 + 2];
        if (dx === ax && dy === ay && dz === az) {
          const ex = posArr[p1 + 3],
            ey = posArr[p1 + 4],
            ez = posArr[p1 + 5];
          const fx = posArr[p1 + 6],
            fy = posArr[p1 + 7],
            fz = posArr[p1 + 8];
          const isQuadStd = ex === cx && ey === cy && ez === cz;
          const isQuadFlip = !isQuadStd && fx === bx && fy === by && fz === bz;
          if (isQuadStd || isQuadFlip) {
            let sameAttr = true;
            if (hasCol) {
              const c0r = colArr[p0],
                c0g = colArr[p0 + 1],
                c0b = colArr[p0 + 2];
              sameAttr =
                c0r === colArr[p1] &&
                c0g === colArr[p1 + 1] &&
                c0b === colArr[p1 + 2] &&
                c0r === colArr[p0 + 3] &&
                c0g === colArr[p0 + 4] &&
                c0b === colArr[p0 + 5] &&
                c0r === colArr[p0 + 6] &&
                c0g === colArr[p0 + 7] &&
                c0b === colArr[p0 + 8] &&
                c0r === colArr[p1 + 3] &&
                c0g === colArr[p1 + 4] &&
                c0b === colArr[p1 + 5] &&
                c0r === colArr[p1 + 6] &&
                c0g === colArr[p1 + 7] &&
                c0b === colArr[p1 + 8];
            }
            if (sameAttr && hasBase) {
              const b0 = t * 3;
              const bv = baseArr[b0];
              sameAttr =
                baseArr[b0 + 1] === bv &&
                baseArr[b0 + 2] === bv &&
                baseArr[b0 + 3] === bv &&
                baseArr[b0 + 4] === bv &&
                baseArr[b0 + 5] === bv;
            }
            if (sameAttr && hasUv) {
              const u0 = t * 6;
              const u1 = u0 + 6;
              if (isQuadStd) {
                sameAttr =
                  uvArr[u1] === uvArr[u0] &&
                  uvArr[u1 + 1] === uvArr[u0 + 1] &&
                  uvArr[u1 + 2] === uvArr[u0 + 4] &&
                  uvArr[u1 + 3] === uvArr[u0 + 5];
              } else {
                sameAttr =
                  uvArr[u1] === uvArr[u0] &&
                  uvArr[u1 + 1] === uvArr[u0 + 1] &&
                  uvArr[u1 + 4] === uvArr[u0 + 2] &&
                  uvArr[u1 + 5] === uvArr[u0 + 3];
              }
            }
            if (sameAttr && l0 > 1e-10) {
              const n1x = (ey - dy) * (fz - dz) - (ez - dz) * (fy - dy);
              const n1y = (ez - dz) * (fx - dx) - (ex - dx) * (fz - dz);
              const n1z = (ex - dx) * (fy - dy) - (ey - dy) * (fx - dx);
              const l1Sq = n1x * n1x + n1y * n1y + n1z * n1z;
              const dotN = n0x * n1x + n0y * n1y + n0z * n1z;
              if (dotN > 0 && l1Sq > 1e-20 && dotN * dotN > 0.998001 * l0Sq * l1Sq) {
                const k = vWrite;
                const o3 = k * 3;
                const qx = isQuadStd ? fx : ex;
                const qy = isQuadStd ? fy : ey;
                const qz = isQuadStd ? fz : ez;

                posBuf[o3] = ax;
                posBuf[o3 + 1] = ay;
                posBuf[o3 + 2] = az;
                posBuf[o3 + 3] = bx;
                posBuf[o3 + 4] = by;
                posBuf[o3 + 5] = bz;
                posBuf[o3 + 6] = cx;
                posBuf[o3 + 7] = cy;
                posBuf[o3 + 8] = cz;
                posBuf[o3 + 9] = qx;
                posBuf[o3 + 10] = qy;
                posBuf[o3 + 11] = qz;

                normBuf[o3] = nxI;
                normBuf[o3 + 1] = nyI;
                normBuf[o3 + 2] = nzI;
                normBuf[o3 + 3] = nxI;
                normBuf[o3 + 4] = nyI;
                normBuf[o3 + 5] = nzI;
                normBuf[o3 + 6] = nxI;
                normBuf[o3 + 7] = nyI;
                normBuf[o3 + 8] = nzI;
                normBuf[o3 + 9] = nxI;
                normBuf[o3 + 10] = nyI;
                normBuf[o3 + 11] = nzI;

                if (colBuf) {
                  let crU, cgU, cbU;
                  if (colIsU8) {
                    crU = colArr[p0];
                    cgU = colArr[p0 + 1];
                    cbU = colArr[p0 + 2];
                  } else {
                    let cv = Math.round(colArr[p0] * 255);
                    crU = cv < 0 ? 0 : cv > 255 ? 255 : cv;
                    cv = Math.round(colArr[p0 + 1] * 255);
                    cgU = cv < 0 ? 0 : cv > 255 ? 255 : cv;
                    cv = Math.round(colArr[p0 + 2] * 255);
                    cbU = cv < 0 ? 0 : cv > 255 ? 255 : cv;
                  }
                  colBuf[o3] = crU;
                  colBuf[o3 + 1] = cgU;
                  colBuf[o3 + 2] = cbU;
                  colBuf[o3 + 3] = crU;
                  colBuf[o3 + 4] = cgU;
                  colBuf[o3 + 5] = cbU;
                  colBuf[o3 + 6] = crU;
                  colBuf[o3 + 7] = cgU;
                  colBuf[o3 + 8] = cbU;
                  colBuf[o3 + 9] = crU;
                  colBuf[o3 + 10] = cgU;
                  colBuf[o3 + 11] = cbU;
                }
                if (uvBuf) {
                  const u0 = t * 6;
                  const o2 = k * 2;
                  uvBuf[o2] = uvArr[u0];
                  uvBuf[o2 + 1] = uvArr[u0 + 1];
                  uvBuf[o2 + 2] = uvArr[u0 + 2];
                  uvBuf[o2 + 3] = uvArr[u0 + 3];
                  uvBuf[o2 + 4] = uvArr[u0 + 4];
                  uvBuf[o2 + 5] = uvArr[u0 + 5];
                  if (isQuadStd) {
                    uvBuf[o2 + 6] = uvArr[u0 + 10];
                    uvBuf[o2 + 7] = uvArr[u0 + 11];
                  } else {
                    uvBuf[o2 + 6] = uvArr[u0 + 8];
                    uvBuf[o2 + 7] = uvArr[u0 + 9];
                  }
                }
                if (baseBuf) {
                  const bv = baseArr[t * 3];
                  baseBuf[k] = bv;
                  baseBuf[k + 1] = bv;
                  baseBuf[k + 2] = bv;
                  baseBuf[k + 3] = bv;
                }

                if (ax < minX) minX = ax;
                if (ax > maxX) maxX = ax;
                if (bx < minX) minX = bx;
                if (bx > maxX) maxX = bx;
                if (cx < minX) minX = cx;
                if (cx > maxX) maxX = cx;
                if (qx < minX) minX = qx;
                if (qx > maxX) maxX = qx;
                if (ay < minY) minY = ay;
                if (ay > maxY) maxY = ay;
                if (by < minY) minY = by;
                if (by > maxY) maxY = by;
                if (cy < minY) minY = cy;
                if (cy > maxY) maxY = cy;
                if (qy < minY) minY = qy;
                if (qy > maxY) maxY = qy;
                if (az < minZ) minZ = az;
                if (az > maxZ) maxZ = az;
                if (bz < minZ) minZ = bz;
                if (bz > maxZ) maxZ = bz;
                if (cz < minZ) minZ = cz;
                if (cz > maxZ) maxZ = cz;
                if (qz < minZ) minZ = qz;
                if (qz > maxZ) maxZ = qz;

                vWrite = k + 4;
                if (isQuadStd) {
                  idxBuf[iWrite] = k;
                  idxBuf[iWrite + 1] = k + 1;
                  idxBuf[iWrite + 2] = k + 2;
                  idxBuf[iWrite + 3] = k;
                  idxBuf[iWrite + 4] = k + 2;
                  idxBuf[iWrite + 5] = k + 3;
                } else {
                  idxBuf[iWrite] = k;
                  idxBuf[iWrite + 1] = k + 1;
                  idxBuf[iWrite + 2] = k + 2;
                  idxBuf[iWrite + 3] = k;
                  idxBuf[iWrite + 4] = k + 3;
                  idxBuf[iWrite + 5] = k + 1;
                }
                iWrite += 6;
                t += 2;
                continue;
              }
            }
          }
        }
      }

      // 独立三角形
      const k = vWrite;
      const o3 = k * 3;
      posBuf[o3] = ax;
      posBuf[o3 + 1] = ay;
      posBuf[o3 + 2] = az;
      posBuf[o3 + 3] = bx;
      posBuf[o3 + 4] = by;
      posBuf[o3 + 5] = bz;
      posBuf[o3 + 6] = cx;
      posBuf[o3 + 7] = cy;
      posBuf[o3 + 8] = cz;

      normBuf[o3] = nxI;
      normBuf[o3 + 1] = nyI;
      normBuf[o3 + 2] = nzI;
      normBuf[o3 + 3] = nxI;
      normBuf[o3 + 4] = nyI;
      normBuf[o3 + 5] = nzI;
      normBuf[o3 + 6] = nxI;
      normBuf[o3 + 7] = nyI;
      normBuf[o3 + 8] = nzI;

      if (colBuf) {
        if (colIsU8) {
          colBuf[o3] = colArr[p0];
          colBuf[o3 + 1] = colArr[p0 + 1];
          colBuf[o3 + 2] = colArr[p0 + 2];
          colBuf[o3 + 3] = colArr[p0 + 3];
          colBuf[o3 + 4] = colArr[p0 + 4];
          colBuf[o3 + 5] = colArr[p0 + 5];
          colBuf[o3 + 6] = colArr[p0 + 6];
          colBuf[o3 + 7] = colArr[p0 + 7];
          colBuf[o3 + 8] = colArr[p0 + 8];
        } else {
          let cv = Math.round(colArr[p0] * 255);
          colBuf[o3] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 1] * 255);
          colBuf[o3 + 1] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 2] * 255);
          colBuf[o3 + 2] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 3] * 255);
          colBuf[o3 + 3] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 4] * 255);
          colBuf[o3 + 4] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 5] * 255);
          colBuf[o3 + 5] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 6] * 255);
          colBuf[o3 + 6] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 7] * 255);
          colBuf[o3 + 7] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
          cv = Math.round(colArr[p0 + 8] * 255);
          colBuf[o3 + 8] = cv < 0 ? 0 : cv > 255 ? 255 : cv;
        }
      }
      if (uvBuf) {
        const u0 = t * 6;
        const o2 = k * 2;
        uvBuf[o2] = uvArr[u0];
        uvBuf[o2 + 1] = uvArr[u0 + 1];
        uvBuf[o2 + 2] = uvArr[u0 + 2];
        uvBuf[o2 + 3] = uvArr[u0 + 3];
        uvBuf[o2 + 4] = uvArr[u0 + 4];
        uvBuf[o2 + 5] = uvArr[u0 + 5];
      }
      if (baseBuf) {
        const b0 = t * 3;
        baseBuf[k] = baseArr[b0];
        baseBuf[k + 1] = baseArr[b0 + 1];
        baseBuf[k + 2] = baseArr[b0 + 2];
      }

      if (ax < minX) minX = ax;
      if (ax > maxX) maxX = ax;
      if (bx < minX) minX = bx;
      if (bx > maxX) maxX = bx;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (ay < minY) minY = ay;
      if (ay > maxY) maxY = ay;
      if (by < minY) minY = by;
      if (by > maxY) maxY = by;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (az < minZ) minZ = az;
      if (az > maxZ) maxZ = az;
      if (bz < minZ) minZ = bz;
      if (bz > maxZ) maxZ = bz;
      if (cz < minZ) minZ = cz;
      if (cz > maxZ) maxZ = cz;

      vWrite = k + 3;
      idxBuf[iWrite] = k;
      idxBuf[iWrite + 1] = k + 1;
      idxBuf[iWrite + 2] = k + 2;
      iWrite += 3;
      t += 1;
    }
  }

  const posOut = posBuf.slice(0, vWrite * 3);
  const normOut = normBuf.slice(0, vWrite * 3);
  const colOut = colBuf ? colBuf.slice(0, vWrite * 3) : null;
  const uvOut = uvBuf ? uvBuf.slice(0, vWrite * 2) : null;
  const baseOut = baseBuf ? baseBuf.slice(0, vWrite) : null;
  let idxOut;
  if (vWrite <= 65535) {
    idxOut = new Uint16Array(iWrite);
    idxOut.set(idxBuf.subarray(0, iWrite));
  } else {
    idxOut = idxBuf.slice(0, iWrite);
  }

  const cxB = (minX + maxX) * 0.5;
  const cyB = (minY + maxY) * 0.5;
  const czB = (minZ + maxZ) * 0.5;
  let maxR2 = 0;
  for (let i = 0; i < posOut.length; i += 3) {
    const dx = posOut[i] - cxB;
    const dy = posOut[i + 1] - cyB;
    const dz = posOut[i + 2] - czB;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > maxR2) maxR2 = d2;
  }
  // 所有输出数组均是独立切片。通过 transferable 交给主线程后可以立即复用暂存区。
  return {
    position: posOut,
    normal: normOut,
    color: colOut,
    uv: uvOut,
    base: baseOut,
    index: idxOut,
    bounds: [minX, minY, minZ, maxX, maxY, maxZ, Math.sqrt(maxR2)],
  };
}
