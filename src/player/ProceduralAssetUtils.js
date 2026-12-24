import * as THREE from 'three';
import { makePackedFlatTriangles, setStaticBounds } from '../engine/StaticGeometry.js';

/**
 * 网上柳州 · 纯代码程序化资产公共工具（ProceduralAssetUtils）
 * 依据 docs/MULTIPLAYER_ASSET_SPEC.md（铁律 1 / 2 / 3 / 5）为 StreetAvatar、EBike、AE86Car 及后续新车型提供：
 * - SEGMENTS：统一几何分段上限常量（规范 3.2）
 * - getOrCreateCached / markShared / isShared / safeDisposeInstance：模块级原型缓存池与安全释放边界
 * - buildMergedByMaterial / mergeWithVertexColors / createMergedMeshes：按材质键烘焙线性顶点色并合批
 * - applySkyBounce：人物和九号共享的夜间散射天光
 * - createBlobShadow：共享缓存柔和径向假影贴片（LOD1 / 远景 / 无阴影档位）
 * - createGroundBeamPatch：远端车辆夜间无 SpotLight 时的 AdditiveBlending 地面假光斑
 * - measureAsset：规范第 5 节合入体检指标
 *
 * 全部纹理使用 DataTexture 在内存中生成，不依赖 document / canvas，Node mock 环境同样可用。
 */

// ---------------------------------------------------------------------------
// 1. 几何分段上限常量（规范 3.2 铁律 2）
// ---------------------------------------------------------------------------
export const SEGMENTS = Object.freeze({
  // ExtrudeGeometry 倒角 bevelSegments：小件 1，大车身 2（禁止 >= 4）
  bevelSmall: 1,
  bevelLarge: 2,
  // ExtrudeGeometry / Shape 曲线 curveSegments：6 ~ 10（禁止 >= 20）
  curveMin: 6,
  curve: 8,
  curveMax: 10,
  // RoundedBoxGeometry segments：1 ~ 2（禁止 >= 4）
  roundedBoxSmall: 1,
  roundedBox: 2,
  // 汽车轮胎 radialSegments：16 ~ 18（禁止 >= 32）
  carTireMin: 16,
  carTire: 18,
  // 两轮车轮胎 radialSegments：12 ~ 16
  bikeTireMin: 12,
  bikeTire: 14,
  bikeTireMax: 16,
  // 细圆柱（手把、排气管、后视镜杆、四肢）：6 ~ 10（禁止 >= 16）
  thinCylinderMin: 6,
  thinCylinder: 8,
  thinCylinderMax: 10,
  // 球体 / 胶囊体（头部、灯珠、装饰球）：8x6 ~ 12x8（禁止 >= 24x16）
  sphereSmallW: 8,
  sphereSmallH: 6,
  sphereW: 12,
  sphereH: 8,
  capsuleCap: 4,
  capsuleRadial: 10,
  // 单零件三角面红线
  maxPartTris: 2500,
});

const SEGMENT_LIMITS = Object.freeze({
  bevel: [1, 2],
  curve: [6, 10],
  roundedBox: [1, 2],
  carTire: [16, 18],
  bikeTire: [12, 16],
  thinCylinder: [6, 10],
  sphereW: [8, 12],
  sphereH: [6, 8],
});

/**
 * 将任意分段数钳制到规范允许区间内。
 * @param {'bevel'|'curve'|'roundedBox'|'carTire'|'bikeTire'|'thinCylinder'|'sphereW'|'sphereH'} kind
 * @param {number} n
 * @returns {number}
 */
export function clampSegments(kind, n) {
  const lim = SEGMENT_LIMITS[kind];
  const v = Math.round(Number(n));
  if (!lim) return Number.isFinite(v) ? Math.max(1, v) : 1;
  if (!Number.isFinite(v)) return lim[0];
  return Math.min(lim[1], Math.max(lim[0], v));
}

// ---------------------------------------------------------------------------
// 2. 原型缓存池与共享资源释放边界（规范 3.3 铁律 3）
// ---------------------------------------------------------------------------
const SHARED_FLAG = '__lzShared';
const TEXTURE_SLOTS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'normalMap',
  'displacementMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'lightMap',
  'envMap',
  'specularMap',
  'gradientMap',
  'matcap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
  'specularIntensityMap',
  'specularColorMap',
];

function flagShared(obj) {
  if (!obj || typeof obj !== 'object') return;
  if (!obj.userData || typeof obj.userData !== 'object') obj.userData = {};
  obj.userData[SHARED_FLAG] = true;
}

/**
 * 递归标记共享资源（BufferGeometry / Material 及其贴图 / Texture / 数组 / 普通对象 / Map）。
 * 被标记的资源会被 safeDisposeInstance 跳过，绝不误释放缓存池。
 * @template T
 * @param {T} res
 * @returns {T}
 */
export function markShared(res, _seen = new Set()) {
  if (!res || typeof res !== 'object' || _seen.has(res)) return res;
  _seen.add(res);
  if (res.isBufferGeometry || res.isTexture) {
    flagShared(res);
    return res;
  }
  if (res.isMaterial) {
    flagShared(res);
    for (const slot of TEXTURE_SLOTS) {
      if (res[slot] && res[slot].isTexture) flagShared(res[slot]);
    }
    if (res.uniforms && typeof res.uniforms === 'object') {
      for (const k of Object.keys(res.uniforms)) {
        const v = res.uniforms[k] && res.uniforms[k].value;
        if (v && v.isTexture) flagShared(v);
      }
    }
    return res;
  }
  if (res.isObject3D) {
    // 共享原型节点：仅标记其几何体与材质
    res.traverse((o) => {
      if (o.geometry) markShared(o.geometry, _seen);
      if (o.material) markShared(o.material, _seen);
    });
    return res;
  }
  if (Array.isArray(res)) {
    for (const item of res) markShared(item, _seen);
    return res;
  }
  if (res instanceof Map) {
    for (const v of res.values()) markShared(v, _seen);
    return res;
  }
  if (Object.getPrototypeOf(res) === Object.prototype) {
    for (const k of Object.keys(res)) markShared(res[k], _seen);
  }
  return res;
}

/**
 * @param {any} res
 * @returns {boolean}
 */
export function isShared(res) {
  return Boolean(res && res.userData && res.userData[SHARED_FLAG]);
}

/**
 * 模块级懒加载原型缓存：首次调用执行 factory 并自动 markShared，后续直接复用。
 * @template T
 * @param {Map<string, T>} cacheMap
 * @param {string} key
 * @param {() => T} factory
 * @returns {T}
 */
export function getOrCreateCached(cacheMap, key, factory) {
  if (cacheMap.has(key)) return cacheMap.get(key);
  const value = factory();
  markShared(value);
  cacheMap.set(key, value);
  return value;
}

/**
 * 安全销毁实例：从父节点移除，仅 dispose 实例私有（未标记共享）的 Geometry / Material / Texture。
 * @param {THREE.Object3D} root
 * @param {{ removeFromParent?: boolean }} [opts]
 * @returns {{ geometries: number, materials: number, textures: number, skippedShared: number }}
 */
export function safeDisposeInstance(root, { removeFromParent = true } = {}) {
  const stats = { geometries: 0, materials: 0, textures: 0, skippedShared: 0 };
  if (!root) return stats;
  const seen = new Set();

  const disposeTexture = (tex) => {
    if (!tex || !tex.isTexture || seen.has(tex)) return;
    seen.add(tex);
    if (isShared(tex)) {
      stats.skippedShared += 1;
      return;
    }
    tex.dispose();
    stats.textures += 1;
  };

  const disposeMaterial = (mat) => {
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    if (isShared(mat)) {
      stats.skippedShared += 1;
      return;
    }
    for (const slot of TEXTURE_SLOTS) disposeTexture(mat[slot]);
    mat.dispose?.();
    stats.materials += 1;
  };

  root.traverse((o) => {
    if (o.isInstancedMesh && typeof o.dispose === 'function') {
      o.dispose();
    }
    const geo = o.geometry;
    if (geo && !seen.has(geo)) {
      seen.add(geo);
      if (isShared(geo)) stats.skippedShared += 1;
      else {
        geo.dispose?.();
        stats.geometries += 1;
      }
    }
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
      else disposeMaterial(o.material);
    }
    if (o.isLight && o.shadow && o.shadow.map) {
      o.shadow.map.dispose();
      o.shadow.map = null;
    }
  });

  if (removeFromParent && root.parent) root.parent.remove(root);
  return stats;
}

// ---------------------------------------------------------------------------
// 3. 按材质键烘焙线性顶点色并合批（规范 3.1 铁律 1）
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

function toFloat32Attr(attr, itemSize = attr.itemSize) {
  const count = attr.count;
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    const o = i * itemSize;
    out[o] = attr.getX(i);
    if (itemSize > 1) out[o + 1] = itemSize > 1 && attr.itemSize > 1 ? attr.getY(i) : 0;
    if (itemSize > 2) out[o + 2] = attr.itemSize > 2 ? attr.getZ(i) : 0;
    if (itemSize > 3) out[o + 3] = attr.itemSize > 3 ? attr.getW(i) : 1;
  }
  return new THREE.BufferAttribute(out, itemSize);
}

/**
 * 解析颜色为线性工作空间 RGB（number / string 视为 sRGB 并由 ColorManagement 自动转线性；
 * THREE.Color 与 [r, g, b] 数组视为已是线性值）。
 */
function resolveLinearColor(c, out) {
  if (c === undefined || c === null) return null;
  if (c.isColor) return out.copy(c);
  if (Array.isArray(c)) return out.setRGB(Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0);
  return out.set(c);
}

function resolveMatrix(entry, out) {
  const { matrix, pos, rot, scale } = entry;
  if (matrix) {
    if (matrix.isMatrix4) return out.copy(matrix);
    if (Array.isArray(matrix) && matrix.length === 16) return out.fromArray(matrix);
  }
  if (!pos && !rot && (scale === undefined || scale === null)) return null;

  if (pos && pos.isVector3) _pos.copy(pos);
  else if (Array.isArray(pos)) _pos.set(Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0);
  else _pos.set(0, 0, 0);

  if (rot && rot.isQuaternion) _quat.copy(rot);
  else if (rot && rot.isEuler) _quat.setFromEuler(rot);
  else if (Array.isArray(rot)) {
    _euler.set(Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0, typeof rot[3] === 'string' ? rot[3] : 'XYZ');
    _quat.setFromEuler(_euler);
  } else _quat.identity();

  if (typeof scale === 'number') _scale.setScalar(scale);
  else if (scale && scale.isVector3) _scale.copy(scale);
  else if (Array.isArray(scale)) {
    const sv = (v) => (Number.isFinite(Number(v)) ? Number(v) : 1);
    _scale.set(sv(scale[0]), sv(scale[1]), sv(scale[2]));
  } else _scale.set(1, 1, 1);

  return out.compose(_pos, _quat, _scale);
}

// 常见的原型带有法线。仅为少数缺法线的几何创建临时属性，不能写回共享原型。
function normalsFor(geo) {
  if (geo.attributes.normal) return geo.attributes.normal;
  const temp = new THREE.BufferGeometry();
  temp.setAttribute('position', toFloat32Attr(geo.attributes.position, 3));
  if (geo.index) temp.setIndex(geo.index);
  temp.computeVertexNormals();
  return temp.attributes.normal;
}

function readVector(attr, i, v) {
  // 与旧的「转 Float32 → 应用矩阵」相同，兼容归一化整数、半精度和交错属性。
  return v.set(
    Math.fround(attr.getX(i)),
    attr.itemSize > 1 ? Math.fround(attr.getY(i)) : 0,
    attr.itemSize > 2 ? Math.fround(attr.getZ(i)) : 0
  );
}

function mirroredIndex(i, count) {
  // 镜像只交换完整三角形的第二、三个角。非索引源的 UV 和顶点色也要同步交换。
  const k = i % 3;
  return k === 0 || i - k + 2 >= count ? i : i + (k === 1 ? 1 : -1);
}

function bakeColor(entry) {
  return entry.bakeVertexColor !== false && entry.color != null;
}

function mergeGroup(items, matKey, { computeBounds = true } = {}) {
  // 先数顶点、索引和通道，再直接填最终缓冲区。上万根栏杆/窗框不再各自克隆
  // BufferGeometry、位置、法线、颜色、UV 和索引，也不需要先展开再拼接。
  const indexed = items.every((entry) => entry.geo.index);
  let count = 0, indexCount = 0, needColor = false, needUv = false;
  for (const entry of items) {
    const { index, attributes } = entry.geo;
    count += !indexed && index ? index.count : attributes.position.count;
    if (indexed) indexCount += index.count;
    if (bakeColor(entry) || attributes.color) needColor = true;
    if (entry.keepUv) needUv = true;
  }

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uv = needUv ? new Float32Array(count * 2) : null;
  const colors = needColor ? new Float32Array(count * 3) : null;
  const Index = count > 65535 || items.length === 1 ? Uint32Array : Uint16Array;
  const indices = indexed ? new Index(indexCount) : null;
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let base = 0, indexOffset = 0;
  for (const entry of items) {
    const { geo } = entry;
    const { position, uv: tex, color } = geo.attributes;
    const normal = normalsFor(geo);
    const matrix = resolveMatrix(entry, _m4);
    const flip = matrix && matrix.determinant() < 0;
    if (matrix) normalMatrix.getNormalMatrix(matrix);
    const paint = bakeColor(entry) ? resolveLinearColor(entry.color, _color) : null;
    const expand = !indexed && geo.index;
    const n = expand ? geo.index.count : position.count;
    if (indices) {
      const src = geo.index.array;
      for (let i = 0; i < geo.index.count; i++) {
        indices[indexOffset++] = base + src[flip ? mirroredIndex(i, geo.index.count) : i];
      }
    }
    for (let i = 0; i < n; i++) {
      const corner = flip && !indexed ? mirroredIndex(i, n) : i;
      const src = expand ? geo.index.array[corner] : corner;
      const dst = (base + i) * 3;
      readVector(position, src, v);
      if (matrix) v.applyMatrix4(matrix);
      positions[dst] = v.x; positions[dst + 1] = v.y; positions[dst + 2] = v.z;
      readVector(normal, src, v);
      if (matrix) v.applyNormalMatrix(normalMatrix);
      normals[dst] = v.x; normals[dst + 1] = v.y; normals[dst + 2] = v.z;
      if (uv && tex) {
        uv[(base + i) * 2] = tex.getX(src);
        uv[(base + i) * 2 + 1] = tex.itemSize > 1 ? tex.getY(src) : 0;
      }
      if (colors) {
        if (paint) {
          colors[dst] = paint.r; colors[dst + 1] = paint.g; colors[dst + 2] = paint.b;
        } else if (color) {
          readVector(color, src, v);
          colors[dst] = v.x; colors[dst + 1] = v.y; colors[dst + 2] = v.z;
        } else {
          colors[dst] = colors[dst + 1] = colors[dst + 2] = 1;
        }
      }
    }
    base += n;
    if (entry.disposeSource) geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (indices) merged.setIndex(new THREE.BufferAttribute(indices, 1));
  if (computeBounds) setStaticBounds(merged);
  return markMerged(merged, matKey, items.length, indexed ? indexCount : count, needColor);
}

function markMerged(merged, matKey, parts, count, needColor) {
  merged.name = `LZMerged_${matKey}`;
  merged.userData.lzMatKey = matKey;
  merged.userData.lzMergedParts = parts;
  merged.userData.lzTris = Math.round(count / 3);
  merged.userData.lzHasVertexColors = needColor;
  return merged;
}

// 街景已经是按颜色收集的独立平面三角形，不需要为每种颜色先建一份完整几何与法线。
export function mergeColoredTriangles(byColor, name) {
  let size = 0, parts = 0, needColor = false;
  for (const [color, col] of byColor) {
    if (!col.triangleCount) continue;
    parts++;
    size += col.triangleCount * 9;
    if (color != null) needColor = true;
  }
  if (!size) return null;
  const positions = new Float32Array(size);
  const colors = needColor ? new Float32Array(size) : null;
  let offset = 0;
  for (const [color, col] of byColor) {
    if (!col.triangleCount) continue;
    const end = offset + col.triangleCount * 9;
    col.copyPositions(positions, offset);
    if (colors) {
      const tint = color == null ? _color.setRGB(1, 1, 1) : resolveLinearColor(color, _color);
      for (let i = offset; i < end; i += 3) {
        colors[i] = tint.r; colors[i + 1] = tint.g; colors[i + 2] = tint.b;
      }
    }
    offset = end;
  }
  const merged = markMerged(makePackedFlatTriangles(positions), '__all__', parts, size / 3, needColor);
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (name) merged.name = name;
  return merged;
}

function validPart(entry, i) {
  if (!entry?.geo?.isBufferGeometry) {
    console.warn(`[ProceduralAssetUtils] entry #${i} missing BufferGeometry, skipped`);
    return false;
  }
  return entry.geo.attributes.position?.count > 0;
}


/**
 * 按 matKey 分组：将顶点直接变换到目标空间、烘焙线性顶点色，每个 matKey 输出 1 个 BufferGeometry。
 * 源几何体永不被修改（可安全传入缓存原型）。
 *
 * @param {Array<{
 *   geo: THREE.BufferGeometry,
 *   matKey?: string,
 *   color?: number | string | THREE.Color | [number, number, number],
 *   matrix?: THREE.Matrix4 | number[],
 *   pos?: THREE.Vector3 | [number, number, number],
 *   rot?: THREE.Euler | THREE.Quaternion | [number, number, number, string?],
 *   scale?: number | THREE.Vector3 | [number, number, number],
 *   bakeVertexColor?: boolean,
 *   keepUv?: boolean,
 *   disposeSource?: boolean,
 * }>} entries
 * @param {{ computeBounds?: boolean }} [opts]
 * @returns {Map<string, THREE.BufferGeometry>}
 */
export function buildMergedByMaterial(entries, opts = {}) {
  const groups = new Map();
  const list = Array.isArray(entries) ? entries : [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!validPart(entry, i)) continue;
    const key = String(entry.matKey ?? 'default');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const out = new Map();
  for (const [matKey, items] of groups) {
    out.set(matKey, mergeGroup(items, matKey, opts));
  }
  return out;
}

/**
 * 忽略 matKey，将全部条目烘焙顶点色后合并为单个 BufferGeometry（无条目时返回 null）。
 * @param {Parameters<typeof buildMergedByMaterial>[0]} entries
 * @param {{ computeBounds?: boolean, name?: string }} [opts]
 * @returns {THREE.BufferGeometry | null}
 */
export function mergeWithVertexColors(entries, opts = {}) {
  const list = Array.isArray(entries) ? entries.filter(validPart) : [];
  const merged = list.length ? mergeGroup(list, '__all__', opts) : null;
  if (merged && opts.name) merged.name = opts.name;
  return merged;
}

/**
 * 便捷封装：合批并直接生成 Mesh 数组。
 * @param {Parameters<typeof buildMergedByMaterial>[0]} entries
 * @param {Record<string, THREE.Material> | Map<string, THREE.Material> | ((matKey: string) => THREE.Material)} materials
 * @param {{ namePrefix?: string, castShadow?: boolean | ((matKey: string) => boolean), receiveShadow?: boolean, computeBounds?: boolean }} [opts]
 * @returns {THREE.Mesh[]}
 */
export function createMergedMeshes(entries, materials, opts = {}) {
  const { namePrefix = 'Merged_', castShadow = false, receiveShadow = false } = opts;
  const resolveMat = (key) => {
    if (typeof materials === 'function') return materials(key);
    if (materials instanceof Map) return materials.get(key);
    return materials ? materials[key] : undefined;
  };
  const meshes = [];
  for (const [key, geo] of buildMergedByMaterial(entries, opts)) {
    const mat = resolveMat(key);
    if (!mat) {
      console.warn(`[ProceduralAssetUtils] no material for matKey "${key}", geometry disposed`);
      geo.dispose();
      continue;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${namePrefix}${key}`;
    mesh.castShadow = typeof castShadow === 'function' ? Boolean(castShadow(key)) : Boolean(castShadow);
    mesh.receiveShadow = Boolean(receiveShadow);
    meshes.push(mesh);
  }
  return meshes;
}

// ---------------------------------------------------------------------------
// 4. 假影贴片 & 地面假光斑（规范 3.5 铁律 5）——DataTexture 生成，Node 环境零依赖
// ---------------------------------------------------------------------------
const FX_CACHE = new Map();

function makeDataTexture(size, fillFn, name) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const [r, g, b, a] = fillFn(u, v);
      const o = (y * size + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.name = name;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function getBlobTexture() {
  return getOrCreateCached(FX_CACHE, 'blobTex', () =>
    makeDataTexture(
      64,
      (u, v) => {
        const d = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
        // 柔和径向衰减：中心 1 → 边缘 0（smoothstep 平滑无硬边）
        const t = 1 - d;
        const a = t * t * (3 - 2 * t);
        return [0, 0, 0, Math.round(a * 255)];
      },
      'LZBlobShadowTex'
    )
  );
}

function getBeamTexture() {
  return getOrCreateCached(FX_CACHE, 'beamTex_v2', () =>
    makeDataTexture(
      128,
      (u, v) => {
        // v: 0 = 车头近端, 1 = 远端；四边留 3% 纯零边距 + 高阶柔边，抵消线性→sRGB 伽马放大，杜绝矩形硬边
        const pad = 0.03;
        if (u <= pad || u >= 1 - pad || v <= pad || v >= 1 - pad) {
          return [255, 255, 255, 0];
        }
        const vn = (v - pad) / (1 - pad * 2);
        const halfW = 0.15 + 0.30 * Math.pow(vn, 0.78);
        const lateral = Math.min(1, Math.abs(u - 0.5) / Math.max(1e-3, halfW));
        const s = 1 - lateral * lateral;
        const side = s * s * s;
        const nt = Math.min(1, vn / 0.18);
        const nearFade = nt * nt * (3 - 2 * nt);
        const farFade = Math.pow(1 - vn, 2.2);
        const a = side * nearFade * farFade;
        const k = Math.round(Math.max(0, Math.min(1, a)) * 255);
        return [255, 255, 255, k];
      },
      'LZGroundBeamTex'
    )
  );
}

function getUnitPlaneXZ(key, originAtNearEdge) {
  return getOrCreateCached(FX_CACHE, key, () => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2); // 平铺到 XZ 平面，法线朝 +Y
    if (originAtNearEdge) {
      // 假光斑：原点位于车头近端，向 +Z 延伸 1 个单位；UV v=0 对应近端
      g.translate(0, 0, 0.5);
      const uv = g.attributes.uv;
      const pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, pos.getX(i) + 0.5, pos.getZ(i));
      }
      uv.needsUpdate = true;
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
}

// 在三渲二程序已有的昼夜混合上保留暗部色相。只用于易在夜街失去轮廓的近景材质。
export function applySkyBounce(m) {
  const compile = m.onBeforeCompile, program = m.customProgramCacheKey;
  m.customProgramCacheKey = () => program.call(m) + '_sky_bounce';
  m.onBeforeCompile = (shader) => {
    compile.call(m, shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
        float skyFacing = .5 + .5 * dot(normal, viewMatrix[1].xyz);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.125,.148,.19)
          * (.42 + .73 * skyFacing) * uNightFactor * uPbrMix;`);
  };
}

/**
 * 柔和径向渐变假影贴片（脚底 / 车底，LOD1 与无实时阴影档位接管投影）。
 * 几何体与贴图全局共享；材质默认按不透明度共享缓存（opts.sharedMaterial = false 时为实例私有，可独立调节）。
 * @param {number} rx X 方向半径（米）
 * @param {number} rz Z 方向半径（米）
 * @param {number} [opacity=0.42]
 * @param {{ y?: number, sharedMaterial?: boolean, renderOrder?: number }} [opts]
 * @returns {THREE.Mesh}
 */
export function createBlobShadow(rx = 0.5, rz = 0.5, opacity = 0.42, opts = {}) {
  const { y = 0.02, sharedMaterial = true, renderOrder = 1 } = opts;
  const op = THREE.MathUtils.clamp(Number(opacity) || 0, 0, 1);
  const makeMat = () =>
    new THREE.MeshBasicMaterial({
      map: getBlobTexture(),
      color: 0x000000,
      transparent: true,
      opacity: op,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
      fog: true,
    });
  const mat = sharedMaterial ? getOrCreateCached(FX_CACHE, `blobMat_${op.toFixed(3)}`, makeMat) : makeMat();
  const mesh = new THREE.Mesh(getUnitPlaneXZ('blobPlane', false), mat);
  mesh.name = 'BlobShadow';
  mesh.scale.set(Math.max(0.01, rx * 2), 1, Math.max(0.01, rz * 2));
  mesh.position.y = y;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = true;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.isBlobShadow = true;
  return mesh;
}

/**
 * 远端车辆夜间地面假光斑（AdditiveBlending、depthWrite: false，开销近似 0，替代 SpotLight）。
 * 原点位于车头近端，沿局部 +Z 向前延伸 length 米，宽 width 米（远端自动展宽）。
 * @param {number} [width=3.2]
 * @param {number} [length=9]
 * @param {number | string | THREE.Color} [color=0xfff1c8]
 * @param {number} [opacity=0.55]
 * @param {{ y?: number, sharedMaterial?: boolean, renderOrder?: number }} [opts]
 * @returns {THREE.Mesh}
 */
export function createGroundBeamPatch(width = 3.2, length = 9, color = 0xfff1c8, opacity = 0.55, opts = {}) {
  const { y = 0.03, sharedMaterial = true, renderOrder = 2 } = opts;
  const op = THREE.MathUtils.clamp(Number(opacity) || 0, 0, 1);
  const col = resolveLinearColor(color, new THREE.Color()) || new THREE.Color(0xfff1c8);
  const makeMat = () =>
    new THREE.MeshBasicMaterial({
      map: getBeamTexture(),
      color: col.clone(),
      transparent: true,
      opacity: op,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
      fog: true,
    });
  const mat = sharedMaterial
    ? getOrCreateCached(FX_CACHE, `beamMat_${col.getHexString()}_${op.toFixed(3)}`, makeMat)
    : makeMat();
  const mesh = new THREE.Mesh(getUnitPlaneXZ('beamPlane', true), mat);
  mesh.name = 'GroundBeamPatch';
  mesh.scale.set(Math.max(0.01, width), 1, Math.max(0.01, length));
  mesh.position.y = y;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = renderOrder;
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.isGroundBeam = true;
  mesh.userData.obstacle = false; // collision-allow-passthrough: remote vehicle headlight ground beam
  return mesh;
}

// ---------------------------------------------------------------------------
// 5. 合入体检指标（规范第 5 节）
// ---------------------------------------------------------------------------
/**
 * @param {THREE.Object3D} root
 * @returns {{ visMeshes: number, meshes: number, tris: number, maxPartTris: number, shadows: number, lights: number, activeLights: number, uniqueMats: number, uniqueGeos: number }}
 */
export function measureAsset(root) {
  const r = { visMeshes: 0, meshes: 0, tris: 0, maxPartTris: 0, shadows: 0, lights: 0, activeLights: 0, uniqueMats: 0, uniqueGeos: 0 };
  if (!root) return r;
  const mats = new Set();
  const geos = new Set();
  root.traverse((o) => {
    if (o.isMesh) {
      r.meshes += 1;
      if (o.visible) r.visMeshes += 1;
      if (o.castShadow) r.shadows += 1;
      if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
      else if (o.material) mats.add(o.material);
      if (o.geometry) {
        geos.add(o.geometry);
        const g = o.geometry;
        const t = Math.round(g.index ? g.index.count / 3 : (g.attributes?.position?.count || 0) / 3);
        const inst = o.isInstancedMesh ? Math.max(1, o.count || 0) : 1;
        r.tris += t * inst;
        if (t > r.maxPartTris) r.maxPartTris = t;
      }
    } else if (o.isLight) {
      r.lights += 1;
      if (o.visible && o.intensity > 0.01) r.activeLights += 1;
    }
  });
  r.uniqueMats = mats.size;
  r.uniqueGeos = geos.size;
  return r;
}
