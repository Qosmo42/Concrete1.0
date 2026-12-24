import * as THREE from 'three';
export { createGroveDetail } from './GroveDetail.js';

/**
 * 分块 + 按距离显示（DetailTiler）
 *
 * 路网、全城实例化树群这类网格覆盖整座城（包围球半径 4km），视锥裁剪对它们无效，
 * 不管镜头看哪都整块绘制，而且主画面 / 描边法线图 / 江面倒影 / 阴影各画一遍。
 *
 * - splitMeshIntoTiles：把合并大网格按三角形重心切成 tileSize 见方的子网格（共享顶点缓冲，只拆索引）
 * - splitInstancedIntoTiles：把全城 InstancedMesh 按实例位置切块
 * - createDistanceCuller：每 0.2s 按镜头距离切换各块显隐（maxDist = Infinity 表示只做视锥裁剪）
 */

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _IDENTITY_MAT = new THREE.Matrix4();

/** 合并大网格 → 按块拆成多个共享顶点缓冲的子网格，返回新网格数组（原网格从父节点移除） */
export function splitMeshIntoTiles(mesh, tileSize = 400) {
  const g = mesh.geometry;
  const pos = g && g.attributes ? g.attributes.position : null;
  if (!pos || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences ||
      (Array.isArray(mesh.material) && g.groups.length) ||
      g.drawRange.start !== 0 || Number.isFinite(g.drawRange.count) || !(tileSize > 0)) return [mesh];
  mesh.updateWorldMatrix(true, false);
  const world = mesh.matrixWorld;

  const index = g.index ? g.index.array : null;
  const triCount = index ? (index.length / 3) | 0 : (pos.count / 3) | 0;
  if (triCount < 2000) {
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    return [mesh];
  }

  const isIdentityWorld = world.equals(_IDENTITY_MAT);
  const invTile = 1 / tileSize;
  // 紧密排列的浮点坐标直接读数组。交错、归一化和半精度属性用 Three 的解码入口。
  const direct = pos.itemSize === 3 && !pos.isInterleavedBufferAttribute && !pos.normalized && !pos.isFloat16BufferAttribute;
  const posArr = direct ? pos.array : null;
  const me = world.elements;
  const m0 = me[0], m1 = me[1], m2 = me[2];
  const m4 = me[4], m5 = me[5], m6 = me[6];
  const m8 = me[8], m9 = me[9], m10 = me[10];
  const m12 = me[12], m13 = me[13], m14 = me[14];

  // 两遍直写分桶：零字符串分配、零 Box3.expandByPoint 调用、零 JS 动态 idx 数组扩容 GC
  // 全城常用瓦片坐标均落在 [-32, 31]，按行列直取桶号，0 表示尚未分配。
  // 更小的自定义瓦片或地图外模型仍按完整坐标分桶，避免不同位置混在一起。
  const slots = new Uint32Array(64 * 64);
  const overflow = new Map();
  const bkTx = [];
  const bkTz = [];
  const bkCount = [];
  const bkMinX = [];
  const bkMinY = [];
  const bkMinZ = [];
  const bkMaxX = [];
  const bkMaxY = [];
  const bkMaxZ = [];
  const triBucket = triCount > 65535 ? new Uint32Array(triCount) : new Uint16Array(triCount);

  let ax, ay, az, bx, by, bz, cx, cy, cz;
  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const i0 = index ? index[t3] : t3;
    const i1 = index ? index[t3 + 1] : t3 + 1;
    const i2 = index ? index[t3 + 2] : t3 + 2;

    if (direct) {
      const o0 = i0 * 3, o1 = i1 * 3, o2 = i2 * 3;
      const x0 = posArr[o0], y0 = posArr[o0 + 1], z0 = posArr[o0 + 2];
      const x1 = posArr[o1], y1 = posArr[o1 + 1], z1 = posArr[o1 + 2];
      const x2 = posArr[o2], y2 = posArr[o2 + 1], z2 = posArr[o2 + 2];
      if (isIdentityWorld) {
        ax = x0; ay = y0; az = z0;
        bx = x1; by = y1; bz = z1;
        cx = x2; cy = y2; cz = z2;
      } else {
        ax = m0 * x0 + m4 * y0 + m8 * z0 + m12;
        ay = m1 * x0 + m5 * y0 + m9 * z0 + m13;
        az = m2 * x0 + m6 * y0 + m10 * z0 + m14;
        bx = m0 * x1 + m4 * y1 + m8 * z1 + m12;
        by = m1 * x1 + m5 * y1 + m9 * z1 + m13;
        bz = m2 * x1 + m6 * y1 + m10 * z1 + m14;
        cx = m0 * x2 + m4 * y2 + m8 * z2 + m12;
        cy = m1 * x2 + m5 * y2 + m9 * z2 + m13;
        cz = m2 * x2 + m6 * y2 + m10 * z2 + m14;
      }
    } else {
      const x0 = pos.getX(i0), y0 = pos.getY(i0), z0 = pos.getZ(i0);
      const x1 = pos.getX(i1), y1 = pos.getY(i1), z1 = pos.getZ(i1);
      const x2 = pos.getX(i2), y2 = pos.getY(i2), z2 = pos.getZ(i2);
      if (isIdentityWorld) {
        ax = x0; ay = y0; az = z0;
        bx = x1; by = y1; bz = z1;
        cx = x2; cy = y2; cz = z2;
      } else {
        ax = m0 * x0 + m4 * y0 + m8 * z0 + m12;
        ay = m1 * x0 + m5 * y0 + m9 * z0 + m13;
        az = m2 * x0 + m6 * y0 + m10 * z0 + m14;
        bx = m0 * x1 + m4 * y1 + m8 * z1 + m12;
        by = m1 * x1 + m5 * y1 + m9 * z1 + m13;
        bz = m2 * x1 + m6 * y1 + m10 * z1 + m14;
        cx = m0 * x2 + m4 * y2 + m8 * z2 + m12;
        cy = m1 * x2 + m5 * y2 + m9 * z2 + m13;
        cz = m2 * x2 + m6 * y2 + m10 * z2 + m14;
      }
    }

    const tx = Math.floor(((ax + bx + cx) * 0.3333333333333333) * invTile);
    const tz = Math.floor(((az + bz + cz) * 0.3333333333333333) * invTile);
    const cell = tx >= -32 && tx < 32 && tz >= -32 && tz < 32 ? (tx + 32) * 64 + tz + 32 : -1;
    let bIdx = cell >= 0 ? slots[cell] - 1 : (overflow.get(`${tx},${tz}`) ?? -1);
    if (bIdx < 0) {
      bIdx = bkTx.length;
      if (cell >= 0) slots[cell] = bIdx + 1;
      else overflow.set(`${tx},${tz}`, bIdx);
      bkTx.push(tx);
      bkTz.push(tz);
      bkCount.push(0);
      bkMinX.push(Infinity);
      bkMinY.push(Infinity);
      bkMinZ.push(Infinity);
      bkMaxX.push(-Infinity);
      bkMaxY.push(-Infinity);
      bkMaxZ.push(-Infinity);
    }
    triBucket[t] = bIdx;
    bkCount[bIdx]++;

    let minX = ax < bx ? ax : bx;
    if (cx < minX) minX = cx;
    let maxX = ax > bx ? ax : bx;
    if (cx > maxX) maxX = cx;
    let minY = ay < by ? ay : by;
    if (cy < minY) minY = cy;
    let maxY = ay > by ? ay : by;
    if (cy > maxY) maxY = cy;
    let minZ = az < bz ? az : bz;
    if (cz < minZ) minZ = cz;
    let maxZ = az > bz ? az : bz;
    if (cz > maxZ) maxZ = cz;

    if (minX < bkMinX[bIdx]) bkMinX[bIdx] = minX;
    if (maxX > bkMaxX[bIdx]) bkMaxX[bIdx] = maxX;
    if (minY < bkMinY[bIdx]) bkMinY[bIdx] = minY;
    if (maxY > bkMaxY[bIdx]) bkMaxY[bIdx] = maxY;
    if (minZ < bkMinZ[bIdx]) bkMinZ[bIdx] = minZ;
    if (maxZ > bkMaxZ[bIdx]) bkMaxZ[bIdx] = maxZ;
  }

  const bucketCount = bkTx.length;
  if (bucketCount <= 1) {
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    return [mesh];
  }

  const IndexArray = pos.count > 65535 ? Uint32Array : Uint16Array;
  const bkIndices = new Array(bucketCount);
  const bkPtr = new Int32Array(bucketCount);
  for (let b = 0; b < bucketCount; b++) {
    bkIndices[b] = new IndexArray(bkCount[b] * 3);
  }
  if (index) {
    for (let t = 0; t < triCount; t++) {
      const bIdx = triBucket[t];
      const dst = bkIndices[bIdx];
      const w = bkPtr[bIdx];
      const t3 = t * 3;
      dst[w] = index[t3];
      dst[w + 1] = index[t3 + 1];
      dst[w + 2] = index[t3 + 2];
      bkPtr[bIdx] = w + 3;
    }
  } else {
    for (let t = 0; t < triCount; t++) {
      const bIdx = triBucket[t];
      const dst = bkIndices[bIdx];
      const w = bkPtr[bIdx];
      const t3 = t * 3;
      dst[w] = t3;
      dst[w + 1] = t3 + 1;
      dst[w + 2] = t3 + 2;
      bkPtr[bIdx] = w + 3;
    }
  }

  const parent = mesh.parent;
  const out = [];
  const attrNames = Object.keys(g.attributes);
  const invWorld = isIdentityWorld ? null : new THREE.Matrix4().copy(world).invert();
  for (let b = 0; b < bucketCount; b++) {
    const sub = new THREE.BufferGeometry();
    for (let a = 0; a < attrNames.length; a++) {
      const name = attrNames[a];
      sub.setAttribute(name, g.attributes[name]);
    }
    sub.setIndex(new THREE.BufferAttribute(bkIndices[b], 1));
    const worldBox = new THREE.Box3(
      new THREE.Vector3(bkMinX[b], bkMinY[b], bkMinZ[b]),
      new THREE.Vector3(bkMaxX[b], bkMaxY[b], bkMaxZ[b])
    );
    // 包围体用本块三角形（世界坐标）换回本地坐标，保证视锥裁剪正确
    const localBox = invWorld ? worldBox.clone().applyMatrix4(invWorld) : worldBox.clone();
    sub.boundingBox = localBox;
    sub.boundingSphere = localBox.getBoundingSphere(new THREE.Sphere());
    const tile = new THREE.Mesh(sub, mesh.material);
    tile.name = `${mesh.name}_Tile_${bkTx[b]}_${bkTz[b]}`;
    tile.castShadow = mesh.castShadow;
    tile.receiveShadow = mesh.receiveShadow;
    tile.renderOrder = mesh.renderOrder;
    tile.layers.mask = mesh.layers.mask;
    tile.visible = mesh.visible;
    tile.position.copy(mesh.position);
    tile.quaternion.copy(mesh.quaternion);
    tile.scale.copy(mesh.scale);
    tile.updateMatrix();
    tile.matrixAutoUpdate = false;
    tile.userData = { ...mesh.userData, tileOf: mesh.name };
    tile.raycast = mesh.raycast;
    tile.userData.worldBox = worldBox;
    if (parent) parent.add(tile);
    out.push(tile);
  }
  if (parent) parent.remove(mesh);
  // 原几何体可能仍被其他网格共用，引用释放后由 GC 回收，不能清空其索引。
  return out;
}

/** 全城 InstancedMesh → 按块拆成多个 InstancedMesh（实例数少于 minCount 时保持单 Draw Call 不切碎） */
export function splitInstancedIntoTiles(im, tileSize = 400, minCount = 64) {
  if (!im.isInstancedMesh || im.count < minCount) {
    if (im && im.isInstancedMesh) {
      if (!im.boundingBox) im.computeBoundingBox();
      if (!im.boundingSphere) im.computeBoundingSphere();
    }
    return [im];
  }
  im.updateWorldMatrix(true, false);
  const count = im.count;
  const invTile = 1 / tileSize;
  const srcMat = im.instanceMatrix.array;
  const srcCol = im.instanceColor ? im.instanceColor.array : null;
  const isIdentityWorld = im.matrixWorld.equals(_IDENTITY_MAT);
  const me = im.matrixWorld.elements;
  const m0 = me[0], m4 = me[4], m8 = me[8], m12 = me[12];
  const m2 = me[2], m6 = me[6], m10 = me[10], m14 = me[14];

  const bucketLookup = new Map();
  const bkTx = [];
  const bkTz = [];
  const bkIds = [];

  for (let i = 0; i < count; i++) {
    const off = i * 16;
    const lx = srcMat[off + 12];
    const ly = srcMat[off + 13];
    const lz = srcMat[off + 14];
    const wx = isIdentityWorld ? lx : m0 * lx + m4 * ly + m8 * lz + m12;
    const wz = isIdentityWorld ? lz : m2 * lx + m6 * ly + m10 * lz + m14;
    const tx = Math.floor(wx * invTile);
    const tz = Math.floor(wz * invTile);
    const ikey = Math.abs(tz) < 32768 && Math.abs(tx) < 32768 ? tx * 65536 + tz : `${tx},${tz}`;
    let bIdx = bucketLookup.get(ikey);
    if (bIdx === undefined) {
      bIdx = bkTx.length;
      bucketLookup.set(ikey, bIdx);
      bkTx.push(tx);
      bkTz.push(tz);
      bkIds.push([]);
    }
    bkIds[bIdx].push(i);
  }
  if (bkTx.length <= 1) {
    if (!im.boundingBox) im.computeBoundingBox();
    if (!im.boundingSphere) im.computeBoundingSphere();
    return [im];
  }

  const parent = im.parent;
  const out = [];
  for (let b = 0; b < bkTx.length; b++) {
    const ids = bkIds[b];
    const len = ids.length;
    const t = new THREE.InstancedMesh(im.geometry, im.material, len);
    t.name = `${im.name}_Tile_${bkTx[b]}_${bkTz[b]}`;
    t.castShadow = im.castShadow;
    t.receiveShadow = im.receiveShadow;
    t.renderOrder = im.renderOrder;
    t.position.copy(im.position);
    t.quaternion.copy(im.quaternion);
    t.scale.copy(im.scale);
    t.userData = { ...im.userData, tileOf: im.name };
    t.raycast = im.raycast;
    const dstMat = t.instanceMatrix.array;
    let dstCol = null;
    if (srcCol) {
      t.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(len * 3), 3);
      dstCol = t.instanceColor.array;
    }
    for (let k = 0; k < len; k++) {
      const srcIdx = ids[k];
      const sOff = srcIdx * 16;
      const dOff = k * 16;
      for (let j = 0; j < 16; j++) dstMat[dOff + j] = srcMat[sOff + j];
      if (dstCol) {
        const scOff = srcIdx * 3;
        const dcOff = k * 3;
        dstCol[dcOff] = srcCol[scOff];
        dstCol[dcOff + 1] = srcCol[scOff + 1];
        dstCol[dcOff + 2] = srcCol[scOff + 2];
      }
    }
    t.instanceMatrix.needsUpdate = true;
    if (t.instanceColor) t.instanceColor.needsUpdate = true;
    t.computeBoundingSphere();
    t.computeBoundingBox();
    t.updateMatrix();
    t.matrixAutoUpdate = false;
    if (parent) parent.add(t);
    t.updateMatrixWorld(true);
    t.userData.worldBox = t.boundingBox.clone().applyMatrix4(t.matrixWorld);
    out.push(t);
  }
  if (parent) parent.remove(im);
  im.dispose();
  return out;
}

function resolveDistValue(spec, tier) {
  if (spec === undefined || spec === null) return Infinity;
  if (typeof spec === 'number') return spec;
  if (typeof spec === 'object') {
    if (tier === 'high' && typeof spec.high === 'number') {
      // 高画质相对 balanced 适度收敛（确保 FarLOD 与近景共享同一阈值、零接缝零重叠，同时削减 700m+ 冗余建筑/林冠三角面）
      if (typeof spec.balanced === 'number' && spec.high > spec.balanced) {
        return Math.round(spec.balanced + (spec.high - spec.balanced) * 0.25);
      }
      return spec.high;
    }
    if (typeof spec[tier] === 'number') return spec[tier];
    if (typeof spec.balanced === 'number') return spec.balanced;
    if (typeof spec.high === 'number') return spec.high;
    if (typeof spec.mobile === 'number') return spec.mobile;
  }
  return Infinity;
}

function isAlwaysInfinite(spec) {
  if (spec === undefined || spec === null) return true;
  if (typeof spec === 'number') return !Number.isFinite(spec);
  if (typeof spec === 'object') {
    for (const k of Object.keys(spec)) {
      if (Number.isFinite(spec[k])) return false;
    }
    return true;
  }
  return true;
}

function isAlwaysZero(spec) {
  if (spec === undefined || spec === null) return true;
  if (typeof spec === 'number') return !(spec > 0);
  if (typeof spec === 'object') {
    for (const k of Object.keys(spec)) {
      if (spec[k] > 0) return false;
    }
    return true;
  }
  return true;
}

const AERIAL_DETAIL_ALT_Y = 280;
const GROUND_SHADOW_ALT_Y = 260;
const STREET_SHADOW_MAX_DIST = 145;
const FAR_LOD_NAME_RE = /_FarLOD(?:$|_)/i;
const ROAD_SURFACE_NAME_RE = /(?:Carriageway|BridgeHead|Sidewalk)/i;
const BUILDING_DECOR_TRIM_RE = /_(?:Signage|ShopWindows)(?:$|_)/i;
const BUILDING_STRUCT_NEAR_RE = /^BuildingTile_\d+_\d+_(?:Primary|Secondary|Roof|Glass)(?:$|_)/i;
const TREE_TRUNK_CULL_RE = /(?:RiverTreeTrunks|ForestTrunks|trunkStandard|BoulevardTrees_Trunks)/i;
const BUILDING_DECOR_CAP = Object.freeze({ mobile: 240, balanced: 320, high: 380 });
const TREE_TRUNK_CAP = Object.freeze({ mobile: 220, balanced: 300, high: 380 });

/**
 * 按镜头距离切换显隐与地面阴影投射。
 * - maxDist / minDist / opts.aerialMaxDist / opts.aerialMinDist 均支持 number 或 { mobile, balanced, high }
 * - opts.shadowMaxDist：地面与山顶视角（camY < 260m）距离 > shadowMaxDist 暂关 castShadow，高空（camY >= 260m）自动恢复初始值
 * - 纯阴影裁剪条目（maxDist 恒为 Infinity 且 minDist 恒为 0）绝不改动 obj.visible，不与外部图层开关打架
 */
export function createDistanceCuller(initialTier = 'balanced') {
  const entries = [];
  let timer = 0;
  let curTier = initialTier || 'balanced';
  const camPos = new THREE.Vector3();
  const stats = { entries: 0, hidden: 0, shadowCulled: 0 };

  function syncEntryThresholds(e, tier) {
    if (!e.hasVisRule) return;
    let gMax = resolveDistValue(e.maxDist, tier);
    if (e.isBuildingDecorTrim) {
      const cap = BUILDING_DECOR_CAP[tier] ?? 320;
      if (cap < gMax) gMax = cap;
    } else if (e.isTreeTrunk) {
      const cap = TREE_TRUNK_CAP[tier] ?? 300;
      if (cap < gMax) gMax = cap;
    }
    if (e.angularCap < gMax) gMax = e.angularCap;
    const gMin = resolveDistValue(e.minDist, tier);
    const aMax = e.aerialMaxDist !== undefined ? resolveDistValue(e.aerialMaxDist, tier) : gMax;
    const aMin = e.aerialMinDist !== undefined ? resolveDistValue(e.aerialMinDist, tier) : gMin;
    e.gMaxSq = Number.isFinite(gMax) ? gMax * gMax : Infinity;
    e.gMinSq = gMin > 0 ? gMin * gMin : 0;
    e.aMaxSq = Number.isFinite(aMax) ? aMax * aMax : Infinity;
    e.aMinSq = aMin > 0 ? aMin * aMin : 0;
  }

  function add(obj, maxDist, minDist = 0, opts = {}) {
    if (!obj) return;
    let box = opts?.visibilityBox || obj.userData?.worldBox;
    if (!box) {
      obj.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(obj);
    }
    const aerialMaxDist = opts && opts.aerialMaxDist !== undefined ? opts.aerialMaxDist : undefined;
    const aerialMinDist = opts && opts.aerialMinDist !== undefined ? opts.aerialMinDist : undefined;
    const shadowMaxDist = opts && Number.isFinite(opts.shadowMaxDist) ? opts.shadowMaxDist : null;
    const origCastShadow = Boolean(obj.castShadow);
    const hasVisRule =
      !isAlwaysInfinite(maxDist) ||
      !isAlwaysZero(minDist) ||
      (aerialMaxDist !== undefined && !isAlwaysInfinite(aerialMaxDist)) ||
      (aerialMinDist !== undefined && !isAlwaysZero(aerialMinDist));

    if (!hasVisRule && (!origCastShadow || shadowMaxDist === null)) return;

    if (hasVisRule) {
      if (!obj.userData) obj.userData = {};
      obj.userData._detailTilerVisManaged = true;
    }

    box.getSize(_v);
    const maxDim = Math.max(_v.x, _v.y, _v.z);
    const name = typeof obj.name === 'string' ? obj.name : '';
    const ud = obj.userData || null;
    const isFarLod =
      Boolean(ud && (ud.isBuildingFarLod === true || ud.farLod === true)) ||
      FAR_LOD_NAME_RE.test(name) ||
      !isAlwaysZero(minDist);
    const isBuildingDecorTrim = !isFarLod && BUILDING_DECOR_TRIM_RE.test(name);
    const isTreeTrunk = !isFarLod && TREE_TRUNK_CULL_RE.test(name);
    const isBuildingStructNear =
      !isFarLod &&
      !isBuildingDecorTrim &&
      (BUILDING_STRUCT_NEAR_RE.test(name) || (Boolean(ud && ud.isBuildingNearDetail === true) && !BUILDING_DECOR_TRIM_RE.test(name)));
    const isRoadSurface = ROAD_SURFACE_NAME_RE.test(name);
    // 非远景 LOD / 非主建筑壳 / 非主路面的微小挂件按视角占比封顶可视距离（零旋转突变、零 FarLOD 切换缺口）
    const angularCap =
      hasVisRule && !isFarLod && !isBuildingStructNear && !isRoadSurface && maxDim > 0 && maxDim < 20
        ? Math.max(220, maxDim * 55)
        : Infinity;

    const entry = {
      obj,
      box,
      minX: box.min.x,
      minY: box.min.y,
      minZ: box.min.z,
      maxX: box.max.x,
      maxY: box.max.y,
      maxZ: box.max.z,
      maxDist,
      minDist,
      aerialMaxDist,
      aerialMinDist,
      shadowMaxDist,
      shadowMaxSq: shadowMaxDist !== null ? shadowMaxDist * shadowMaxDist : 0,
      streetShadowMaxSq:
        shadowMaxDist !== null
          ? Math.min(shadowMaxDist, STREET_SHADOW_MAX_DIST) * Math.min(shadowMaxDist, STREET_SHADOW_MAX_DIST)
          : 0,
      origCastShadow,
      hasVisRule,
      isBuildingDecorTrim,
      isTreeTrunk,
      angularCap,
      gMaxSq: Infinity,
      gMinSq: 0,
      aMaxSq: Infinity,
      aMinSq: 0,
    };
    syncEntryThresholds(entry, curTier);
    entries.push(entry);
    stats.entries = entries.length;
  }

  function setTier(tier) {
    if (tier === 'mobile' || tier === 'balanced' || tier === 'high') {
      if (tier !== curTier) {
        curTier = tier;
        for (let i = 0; i < entries.length; i++) {
          syncEntryThresholds(entries[i], curTier);
        }
      }
      timer = 0;
    }
    return curTier;
  }

  function update(arg0, arg1, arg2 = false) {
    // 兼容两种签名：update(dt, camera, force = false) 与 update(camera, force = false)
    let dt = 0;
    let camera = null;
    let force = false;
    if (
      arg0 &&
      typeof arg0 === 'object' &&
      (arg0.isCamera || typeof arg0.getWorldPosition === 'function')
    ) {
      camera = arg0;
      force = Boolean(arg1);
    } else {
      dt = Number.isFinite(arg0) ? arg0 : 0;
      camera = arg1;
      force = Boolean(arg2);
    }
    if (!camera || typeof camera.getWorldPosition !== 'function') return;
    timer -= dt;
    if (!force && timer > 0) return;
    timer = 0.2;
    if (force && typeof camera.updateMatrixWorld === 'function') {
      camera.updateMatrixWorld(true);
    }
    camera.getWorldPosition(camPos);
    const cx = camPos.x;
    const cy = camPos.y;
    const cz = camPos.z;
    // 抬高航拍阈值至 280m：避免马鞍山 178.6m 山顶观景台误判为 4km 高空航拍而把全城微小挂件设成 Infinity
    const isAerial = cy >= AERIAL_DETAIL_ALT_Y;
    const isGroundShadow = cy < GROUND_SHADOW_ALT_Y;
    const isStreetShadow = cy < 85;
    let hidden = 0;
    let shadowCulled = 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const dx = cx < e.minX ? e.minX - cx : cx > e.maxX ? cx - e.maxX : 0;
      const dy = cy < e.minY ? e.minY - cy : cy > e.maxY ? cy - e.maxY : 0;
      const dz = cz < e.minZ ? e.minZ - cz : cz > e.maxZ ? cz - e.maxZ : 0;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (e.hasVisRule) {
        const effMaxSq = isAerial ? e.aMaxSq : e.gMaxSq;
        const effMinSq = isAerial ? e.aMinSq : e.gMinSq;
        // 分界线上只显示近景，包含上界、排除下界，不重复画两份墙。
        const vis = (effMaxSq === Infinity || dSq <= effMaxSq) && (effMinSq === 0 || dSq > effMinSq);
        if (e.obj.visible !== vis) e.obj.visible = vis;
        if (!vis) hidden++;
      }

      if (e.origCastShadow && e.shadowMaxDist !== null) {
        const effShadowSq = isStreetShadow ? e.streetShadowMaxSq : e.shadowMaxSq;
        const wantShadow = !isGroundShadow || dSq <= effShadowSq;
        if (e.obj.castShadow !== wantShadow) e.obj.castShadow = wantShadow;
        if (!wantShadow) shadowCulled++;
      }
    }
    stats.hidden = hidden;
    stats.shadowCulled = shadowCulled;
  }

  function remove(targets) {
    if (!targets) return 0;
    const targetSet = targets instanceof Set ? targets : new Set(Array.isArray(targets) ? targets : [targets]);
    if (targetSet.size === 0) return 0;
    let removed = 0;
    let write = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (targetSet.has(e.obj)) {
        removed++;
        continue;
      }
      entries[write++] = e;
    }
    entries.length = write;
    stats.entries = write;
    return removed;
  }

  return { add, remove, update, setTier, getTier: () => curTier, stats };
}
