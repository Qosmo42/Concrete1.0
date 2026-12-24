import * as THREE from 'three';
import { setStaticBounds } from './StaticGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 静态零件合并（StaticMerge）
 *
 * 精雕资产（店铺、贩卖机、路灯、地标构件……）由大量独立网格组成，每个网格每帧都要单独提交一次绘制，
 * 这是场景卡顿的主因。这里在加载时把「不会动」的网格按材质（及阴影/描边等渲染属性）合并成一块，
 * 画面完全不变，绘制次数大幅下降。
 *
 * - 会动的零件由 findDynamicObjects 自动识别：先记录所有节点的世界矩阵与显隐，跑一遍动画/时段回调，
 *   变化了的节点（及其子节点）保持独立。
 * - 材质对象原样保留（共享引用），所以昼夜切换改 emissive、白膜切换改颜色都照常生效。
 * - 带负缩放（镜像）、多材质、骨骼、变形目标、InstancedMesh 的网格不合并。
 */

const _rel = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _normMat = new THREE.Matrix3();

/**
 * 单遍预统计顶点数后直写合并缓冲：彻底消除中间克隆 geos[] 数组导致的 3× 几何内存峰值。
 * 若遇到非标准交错缓冲属性（InterleavedBufferAttribute），自动回退至 mergeGeometries。
 */
function mergeBucketGeometriesDirect(items) {
  const firstGeo = items[0].mesh.geometry;
  const attrNames = Object.keys(firstGeo.attributes);
  const hasIndex = Boolean(firstGeo.index);

  let totalVerts = 0;
  let totalIndices = 0;
  let canDirect = true;

  for (let i = 0; i < items.length; i++) {
    const g = items[i].mesh.geometry;
    const posAttr = g.attributes.position;
    if (!posAttr || posAttr.isInterleavedBufferAttribute) {
      canDirect = false;
      break;
    }
    const vCount = posAttr.count;
    for (let a = 0; a < attrNames.length; a++) {
      const attr = g.attributes[attrNames[a]];
      if (!attr || attr.isInterleavedBufferAttribute || attr.count !== vCount) {
        canDirect = false;
        break;
      }
    }
    if (!canDirect) break;
    totalVerts += vCount;
    if (hasIndex) {
      if (!g.index) {
        canDirect = false;
        break;
      }
      totalIndices += g.index.count;
    }
  }

  if (!canDirect || totalVerts === 0) {
    const geos = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const src = it.mesh.geometry;
      const gc = new THREE.BufferGeometry();
      for (const name of Object.keys(src.attributes)) gc.setAttribute(name, src.attributes[name].clone());
      if (src.index) gc.setIndex(src.index.clone());
      gc.applyMatrix4(it.rel);
      geos.push(gc);
    }
    const mg = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    return mg;
  }

  const merged = new THREE.BufferGeometry();
  const dstArrays = {};
  const attrMeta = [];

  for (let a = 0; a < attrNames.length; a++) {
    const name = attrNames[a];
    const template = firstGeo.attributes[name];
    const itemSize = template.itemSize;
    const Ctor = template.array.constructor;
    const dst = new Ctor(totalVerts * itemSize);
    dstArrays[name] = dst;
    attrMeta.push({ name, itemSize, normalized: template.normalized, dst });
    merged.setAttribute(name, new THREE.BufferAttribute(dst, itemSize, template.normalized));
  }

  let dstIdx = null;
  if (hasIndex) {
    const IdxCtor = totalVerts > 65535 ? Uint32Array : Uint16Array;
    dstIdx = new IdxCtor(totalIndices);
    merged.setIndex(new THREE.BufferAttribute(dstIdx, 1));
  }

  let vertOffset = 0;
  let idxOffset = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const g = it.mesh.geometry;
    const vCount = g.attributes.position.count;
    const m = it.rel.elements;

    if (hasIndex && dstIdx) {
      const srcIdx = g.index.array;
      const idxLen = g.index.count;
      for (let k = 0; k < idxLen; k++) {
        dstIdx[idxOffset + k] = srcIdx[k] + vertOffset;
      }
      idxOffset += idxLen;
    }

    for (let a = 0; a < attrMeta.length; a++) {
      const meta = attrMeta[a];
      const name = meta.name;
      const srcAttr = g.attributes[name];
      const srcArr = srcAttr.array;
      const dstArr = meta.dst;
      const itemSize = meta.itemSize;
      const dstOff = vertOffset * itemSize;

      if (name === 'position' && itemSize === 3) {
        const m0 = m[0], m1 = m[1], m2 = m[2];
        const m4 = m[4], m5 = m[5], m6 = m[6];
        const m8 = m[8], m9 = m[9], m10 = m[10];
        const m12 = m[12], m13 = m[13], m14 = m[14];
        for (let k = 0, s = 0, d = dstOff; k < vCount; k++, s += 3, d += 3) {
          const x = srcArr[s];
          const y = srcArr[s + 1];
          const z = srcArr[s + 2];
          dstArr[d] = m0 * x + m4 * y + m8 * z + m12;
          dstArr[d + 1] = m1 * x + m5 * y + m9 * z + m13;
          dstArr[d + 2] = m2 * x + m6 * y + m10 * z + m14;
        }
      } else if (name === 'normal' && itemSize === 3) {
        _normMat.getNormalMatrix(it.rel);
        const ne = _normMat.elements;
        const n0 = ne[0], n1 = ne[1], n2 = ne[2];
        const n3 = ne[3], n4 = ne[4], n5 = ne[5];
        const n6 = ne[6], n7 = ne[7], n8 = ne[8];
        for (let k = 0, s = 0, d = dstOff; k < vCount; k++, s += 3, d += 3) {
          const x = srcArr[s];
          const y = srcArr[s + 1];
          const z = srcArr[s + 2];
          const rx = n0 * x + n3 * y + n6 * z;
          const ry = n1 * x + n4 * y + n7 * z;
          const rz = n2 * x + n5 * y + n8 * z;
          const len = Math.hypot(rx, ry, rz);
          if (len > 1e-8) {
            const invL = 1 / len;
            dstArr[d] = rx * invL;
            dstArr[d + 1] = ry * invL;
            dstArr[d + 2] = rz * invL;
          } else {
            dstArr[d] = 0;
            dstArr[d + 1] = 1;
            dstArr[d + 2] = 0;
          }
        }
      } else if (name === 'tangent' && itemSize >= 3) {
        const m0 = m[0], m1 = m[1], m2 = m[2];
        const m4 = m[4], m5 = m[5], m6 = m[6];
        const m8 = m[8], m9 = m[9], m10 = m[10];
        for (let k = 0, s = 0, d = dstOff; k < vCount; k++, s += itemSize, d += itemSize) {
          const x = srcArr[s];
          const y = srcArr[s + 1];
          const z = srcArr[s + 2];
          const rx = m0 * x + m4 * y + m8 * z;
          const ry = m1 * x + m5 * y + m9 * z;
          const rz = m2 * x + m6 * y + m10 * z;
          const len = Math.hypot(rx, ry, rz);
          const invL = len > 1e-8 ? 1 / len : 0;
          dstArr[d] = rx * invL;
          dstArr[d + 1] = ry * invL;
          dstArr[d + 2] = rz * invL;
          if (itemSize === 4) dstArr[d + 3] = srcArr[s + 3];
        }
      } else {
        const copyLen = vCount * itemSize;
        if (srcArr.length === copyLen) {
          dstArr.set(srcArr, dstOff);
        } else {
          dstArr.set(srcArr.subarray(0, copyLen), dstOff);
        }
      }
    }

    vertOffset += vCount;
  }

  return merged;
}

/** 跑一遍动画回调，返回位置或显隐会变化的节点集合 */
export function findDynamicObjects(root, runAnimations) {
  root.updateWorldMatrix(true, true);
  const snap = new Map();
  root.traverse((o) => snap.set(o, { m: o.matrixWorld.clone(), v: o.visible }));
  try {
    runAnimations();
  } catch (err) {
    console.warn('[StaticMerge] animation probe failed, merging conservatively:', err);
    // 探测失败时：所有带 userData.update / swayPivot 的子树都视为动态
    const dyn = new Set();
    root.traverse((o) => {
      if (o.userData && (typeof o.userData.update === 'function' || o.userData.swayPivot)) dyn.add(o);
    });
    return dyn;
  }
  root.updateWorldMatrix(true, true);
  const dynamic = new Set();
  root.traverse((o) => {
    const s = snap.get(o);
    if (!s) {
      dynamic.add(o);
      return;
    }
    if (s.v !== o.visible || !s.m.equals(o.matrixWorld)) dynamic.add(o);
  });
  return dynamic;
}

function attrSignature(g) {
  const names = Object.keys(g.attributes).sort();
  return names
    .map((n) => {
      const a = g.attributes[n];
      return `${n}:${a.itemSize}:${a.normalized ? 1 : 0}:${a.array.constructor.name}`;
    })
    .join(',');
}

/**
 * 合并 container 内的静态网格（直接子孙），合并结果加回 container。
 * @param {THREE.Object3D} container
 * @param {object} opts
 * @param {Set<THREE.Object3D>} [opts.dynamic]   会动的节点（其子树不合并）
 * @param {(obj:THREE.Object3D)=>boolean} [opts.isOutlineSkip] 节点是否跳过描边（合并时分组保留）
 * @param {number} [opts.minGroupSize=2]        同组少于该数量则不合并
 * @param {(mesh:THREE.Mesh)=>string} [opts.getBucketTag] 自定义分桶标签（拼入合批 key，防止不同碰撞属性网格合入同一块）
 * @param {(mergedMesh:THREE.Mesh, items:Array<{mesh:THREE.Mesh, rel:THREE.Matrix4}>)=>void} [opts.onMergedMesh] 合并后回调（可继承原始组 userData 等标记）
 * @returns {{before:number, after:number, merged:number}}
 */
export function mergeStaticMeshes(container, opts = {}) {
  const dynamic = opts.dynamic || new Set();
  const isOutlineSkip = opts.isOutlineSkip || ((o) => Boolean(o.userData && (o.userData.skipAnimeOutline || o.userData.isOutline)));
  const minGroupSize = opts.minGroupSize ?? 2;
  const getBucketTag = typeof opts.getBucketTag === 'function' ? opts.getBucketTag : null;
  const onMergedMesh = typeof opts.onMergedMesh === 'function' ? opts.onMergedMesh : null;

  container.updateWorldMatrix(true, true);
  _inv.copy(container.matrixWorld).invert();

  const buckets = new Map();
  let before = 0;

  container.traverse((o) => {
    if (!o.isMesh) return;
    before++;
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
    if (o.morphTargetInfluences && o.morphTargetInfluences.length) return;
    if (Array.isArray(o.material) || !o.material) return;
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    const g = o.geometry;
    if (!g || !g.attributes.position || g.morphAttributes?.position) return;

    let skipOutline = false;
    for (let p = o; p && p !== container; p = p.parent) {
      if (dynamic.has(p) || !p.visible || (p.userData && p.userData.noMerge)) return;
      if (isOutlineSkip(p)) skipOutline = true;
    }

    _rel.multiplyMatrices(_inv, o.matrixWorld);
    if (_rel.determinant() <= 0) return;

    const bucketTag = getBucketTag ? String(getBucketTag(o) ?? '') : '';
    const key = [
      o.material.uuid,
      attrSignature(g),
      g.index ? 'i' : 'n',
      o.castShadow ? 1 : 0,
      o.receiveShadow ? 1 : 0,
      skipOutline ? 1 : 0,
      o.renderOrder,
      bucketTag,
    ].join('|');
    let b = buckets.get(key);
    if (!b) {
      b = { material: o.material, castShadow: o.castShadow, receiveShadow: o.receiveShadow, skipOutline, renderOrder: o.renderOrder, bucketTag, items: [] };
      buckets.set(key, b);
    }
    b.items.push({ mesh: o, rel: _rel.clone() });
  });

  const geoUsersLeft = new Map();
  container.traverse((o) => {
    if (o.isMesh && o.geometry) geoUsersLeft.set(o.geometry, (geoUsersLeft.get(o.geometry) || 0) + 1);
  });

  let merged = 0;
  let removed = 0;
  for (const b of buckets.values()) {
    if (b.items.length < minGroupSize) continue;
    const mg = mergeBucketGeometriesDirect(b.items);
    if (!mg) continue;
    setStaticBounds(mg);

    const mesh = new THREE.Mesh(mg, b.material);
    mesh.name = `StaticMerged_${b.material.name || b.material.type}`;
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.userData.staticMerged = true;
    mesh.userData.mergedCount = b.items.length;
    if (b.skipOutline) mesh.userData.skipAnimeOutline = true;
    mesh.raycast = () => {};
    if (onMergedMesh) {
      onMergedMesh(mesh, b.items);
    }

    for (const it of b.items) {
      const m = it.mesh;
      if (m.parent) m.parent.remove(m);
      const g = m.geometry;
      const left = (geoUsersLeft.get(g) || 1) - 1;
      geoUsersLeft.set(g, left);
      if (left <= 0 && !g.userData?.shared) g.dispose();
      removed++;
    }
    container.add(mesh);
    merged++;
  }

  // 清理合并后变空的分组节点（只删没有子节点、也不是动态/带回调或含 dispose/disposables 资源的 Group）
  const empties = [];
  container.traverse((o) => {
    if (o === container) return;
    const ud = o.userData;
    const hasLifecycleHooks = Boolean(
      ud &&
        (ud.update ||
          ud.setTimeOfDay ||
          ud.dispose ||
          (Array.isArray(ud.disposables) && ud.disposables.length > 0))
    );
    if (!o.isMesh && o.children.length === 0 && !dynamic.has(o) && !hasLifecycleHooks) {
      if (o.type === 'Group' || o.type === 'Object3D') empties.push(o);
    }
  });
  for (const o of empties) if (o.parent) o.parent.remove(o);

  return { before, after: before - removed + merged, merged };
}
