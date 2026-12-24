import * as THREE from 'three';
import {
  getShopSignMaterial,
  getVerticalSignMaterial,
  getRooftopSignMaterial,
} from '../map/layers/ShopSignAtlas.js';
import { getShopWindowMaterial } from '../map/layers/ShopWindowMaterial.js';
import { getUpperWindowInteriorMaterial } from '../map/layers/WindowInteriorMaterial.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 离线预烘焙零拷贝二进制区块格式（LZG1）
 *
 * 二进制布局（小端，4 字节对齐）：
 *   [0..3]                 ASCII Magic: 'LZG1'
 *   [4..7]                 uint32 LE: headerByteLen（已填充空格至 4 字节整数倍）
 *   [8..8+headerByteLen-1] UTF-8 JSON Header: { version, meta, meshes }
 *   [8+headerByteLen..]    4 字节对齐的原始 TypedArray 负载（f32 / i8 / u8 / i16 / u16 / u32）
 *
 * 特点：
 * - 浏览器端直接绑定 live materialLib / ShopSignAtlas / ShopWindowMaterial / WindowInteriorMaterial 实例，
 *   100% 保持 B 键纯白模/日漫三渲二实时切换、6 天气、昼夜自发光与现有全部着色器零变动；
 * - 零拷贝 ArrayBuffer 视图构建 BufferGeometry，无需运行时重算包围盒/包围球或法线；
 * - 完整支持 Mesh、LineSegments 与 InstancedMesh（含 instanceMatrix / instanceColor）。
 */

export const LZG_MAGIC = 'LZG1';
export const LZG_VERSION = 1;

const NOOP_RAYCAST = () => {};

const TYPED_ARRAY_CTORS = Object.freeze({
  f32: Float32Array,
  i8: Int8Array,
  u8: Uint8Array,
  i16: Int16Array,
  u16: Uint16Array,
  u32: Uint32Array,
});

function detectArrayTypeTag(arr) {
  if (arr instanceof Float32Array) return 'f32';
  if (arr instanceof Int8Array) return 'i8';
  if (arr instanceof Uint8Array || arr instanceof Uint8ClampedArray) return 'u8';
  if (arr instanceof Int16Array) return 'i16';
  if (arr instanceof Uint16Array) return 'u16';
  if (arr instanceof Uint32Array) return 'u32';
  return 'f32';
}

function align4(n) {
  return (n + 3) & ~3;
}

const SKIP_USERDATA_KEYS = new Set([
  'worldBox',
  'bakeMatKey',
  '_detailTilerVisManaged',
  '__lzCpuReleased',
  '__lzCpuReleaseArmed',
]);

function extractSerializableUserData(ud) {
  if (!ud || typeof ud !== 'object') return null;
  let out = null;
  for (const key of Object.keys(ud)) {
    if (!key || key.startsWith('_') || SKIP_USERDATA_KEYS.has(key)) continue;
    const val = ud[key];
    if (val === undefined || typeof val === 'function' || typeof val === 'symbol') continue;
    const t = typeof val;
    if (val === null || t === 'boolean' || t === 'string' || (t === 'number' && Number.isFinite(val))) {
      if (!out) out = {};
      out[key] = val;
    } else if (Array.isArray(val) && val.length <= 16) {
      let ok = true;
      for (let i = 0; i < val.length; i++) {
        const el = val[i];
        const et = typeof el;
        if (el !== null && et !== 'boolean' && et !== 'string' && !(et === 'number' && Number.isFinite(el))) {
          ok = false;
          break;
        }
      }
      if (ok) {
        if (!out) out = {};
        out[key] = val.slice();
      }
    }
  }
  return out;
}

/**
 * 为离线烘焙器一次性标注全部 materialLib 与建筑专项单例材质的 bakeMatKey，并返回 Map<Material, string>
 */
export function tagMaterialsForBake(materialLib = null) {
  const matToKey = new Map();
  if (materialLib && materialLib.materials && typeof materialLib.materials === 'object') {
    for (const [key, mat] of Object.entries(materialLib.materials)) {
      if (!mat) continue;
      if (!mat.userData) mat.userData = {};
      mat.userData.bakeMatKey = key;
      matToKey.set(mat, key);
    }
  }

  const specials = [
    ['shopSign', getShopSignMaterial],
    ['verticalSign', getVerticalSignMaterial],
    ['rooftopSign', getRooftopSignMaterial],
    ['shopWindow', getShopWindowMaterial],
    ['upperWindow', getUpperWindowInteriorMaterial],
  ];
  for (let i = 0; i < specials.length; i++) {
    const [key, getter] = specials[i];
    try {
      const m = getter();
      if (m) {
        if (!m.userData) m.userData = {};
        m.userData.bakeMatKey = key;
        matToKey.set(m, key);
      }
    } catch {
      // ignore if unavailable in restricted context
    }
  }
  return matToKey;
}

let _sharedInvisibleMat = null;
function getInvisibleMaterial() {
  if (!_sharedInvisibleMat) {
    _sharedInvisibleMat = new THREE.MeshBasicMaterial({ visible: false });
    _sharedInvisibleMat.name = 'BakedInvisible';
  }
  return _sharedInvisibleMat;
}

/**
 * 构建运行时材质解析器，直接映射到当前场景活体 materialLib 与建筑专项材质单例
 */
export function createBakeMaterialResolver(materialLib = null) {
  const cache = new Map();
  return function resolveMaterial(matKey) {
    if (!matKey) {
      return materialLib?.get?.('buildingPrimaryVC') || materialLib?.get?.('buildingPrimary') || getInvisibleMaterial();
    }
    const hit = cache.get(matKey);
    if (hit) return hit;

    let mat = null;
    switch (matKey) {
      case 'shopSign':
        mat = getShopSignMaterial();
        break;
      case 'verticalSign':
        mat = getVerticalSignMaterial();
        break;
      case 'rooftopSign':
        mat = getRooftopSignMaterial();
        break;
      case 'shopWindow':
        mat = getShopWindowMaterial();
        break;
      case 'upperWindow':
        mat = getUpperWindowInteriorMaterial(materialLib);
        break;
      case 'buildingOutline':
        mat = materialLib?.get?.('outlineSoft') || null;
        break;
      case 'invisible':
        mat = getInvisibleMaterial();
        break;
      default:
        if (materialLib && materialLib.materials && materialLib.materials[matKey]) {
          mat = materialLib.materials[matKey];
        } else if (materialLib && typeof materialLib.get === 'function') {
          try {
            mat = materialLib.get(matKey);
          } catch {
            // VC 回退基础材质键
            if (matKey.endsWith('VC')) {
              const baseKey = matKey.slice(0, -2);
              if (materialLib.materials && materialLib.materials[baseKey]) {
                mat = materialLib.materials[baseKey];
              }
            }
          }
        }
        break;
    }
    if (!mat) {
      throw new Error(`[BakedChunkFormat] Unresolved material key: ${matKey}`);
    }
    cache.set(matKey, mat);
    return mat;
  };
}

function resolveMaterialKeyForEncode(mat, obj, matToKey, customResolver) {
  if (typeof customResolver === 'function') {
    const k = customResolver(mat, obj);
    if (k) return k;
  }
  if (mat?.userData?.bakeMatKey) return mat.userData.bakeMatKey;
  if (mat && matToKey && matToKey.has(mat)) return matToKey.get(mat);
  if (mat && mat.visible === false) return 'invisible';
  if (mat?.name === 'ShopSignText') return 'shopSign';
  if (mat?.name === 'VerticalNeonSigns') return 'verticalSign';
  if (mat?.name === 'RooftopGiantSigns') return 'rooftopSign';
  if (mat?.name === 'ShopWindowInterior') return 'shopWindow';
  if (mat?.name === 'UpperWindowInterior') return 'upperWindow';
  throw new Error(
    `[BakedChunkFormat] Cannot resolve bakeMatKey for object "${obj?.name || ''}" (material="${mat?.name || mat?.type || 'null'}")`
  );
}

function collectObjectsForEncode(input, outList, parentPath = '') {
  if (!input) return;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      collectObjectsForEncode(input[i], outList, parentPath);
    }
    return;
  }
  if (input.isMesh || input.isLineSegments) {
    outList.push({ obj: input, parentPath });
    return;
  }
  if (Array.isArray(input.children) && input.children.length > 0) {
    const nextPath = parentPath ? (input.name ? `${parentPath}/${input.name}` : parentPath) : (input.name || '');
    for (let i = 0; i < input.children.length; i++) {
      collectObjectsForEncode(input.children[i], outList, nextPath);
    }
  }
}

/**
 * 将一组 Three.js Mesh / LineSegments / InstancedMesh（或容器 Group）编码为 LZG1 Uint8Array
 */
export function encodeLzgMeshes(meshesOrRoot, meta = {}, opts = {}) {
  const matToKey = opts.materialKeyMap || (opts.materialLib ? tagMaterialsForBake(opts.materialLib) : null);
  const customResolver = opts.resolveMatKey || null;
  const preserveParentPath = Boolean(opts.preserveParentPath);
  const quantizePosition = Boolean(opts.quantizePosition);
  const sharedQuantizeBounds = opts.quantizeBounds || null;

  const items = [];
  if (Array.isArray(meshesOrRoot)) {
    for (let i = 0; i < meshesOrRoot.length; i++) {
      const entry = meshesOrRoot[i];
      if (!entry) continue;
      if (entry.obj && (entry.obj.isMesh || entry.obj.isLineSegments)) {
        items.push({ obj: entry.obj, parentPath: entry.parentPath || '' });
      } else {
        collectObjectsForEncode(entry, items, '');
      }
    }
  } else if (meshesOrRoot) {
    if (meshesOrRoot.isMesh || meshesOrRoot.isLineSegments) {
      items.push({ obj: meshesOrRoot, parentPath: '' });
    } else if (Array.isArray(meshesOrRoot.children)) {
      for (let i = 0; i < meshesOrRoot.children.length; i++) {
        collectObjectsForEncode(meshesOrRoot.children[i], items, '');
      }
    }
  }

  const chunks = [];
  let payloadCursor = 0;

  function appendTypedArray(arr) {
    let view = arr;
    let tag = detectArrayTypeTag(arr);
    if (!ArrayBuffer.isView(arr)) {
      view = new Float32Array(arr);
      tag = 'f32';
    } else if (arr instanceof Uint8ClampedArray) {
      view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      tag = 'u8';
    } else if (arr instanceof Float64Array) {
      view = new Float32Array(arr);
      tag = 'f32';
    } else if (arr instanceof Int32Array) {
      view = new Uint32Array(arr);
      tag = 'u32';
    }
    payloadCursor = align4(payloadCursor);
    const byteOffset = payloadCursor;
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    chunks.push({ byteOffset, bytes });
    payloadCursor = byteOffset + bytes.byteLength;
    return { type: tag, byteOffset, count: view.length };
  }

  const meshDescs = [];
  for (let i = 0; i < items.length; i++) {
    const { obj, parentPath } = items[i];
    const geo = obj.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) continue;

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matKey = resolveMaterialKeyForEncode(mat, obj, matToKey, customResolver);
    const objType = obj.isInstancedMesh ? 'InstancedMesh' : obj.isLineSegments ? 'LineSegments' : 'Mesh';

    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingSphere) geo.computeBoundingSphere();

    const isIdentityTransform =
      (!obj.position || (obj.position.x === 0 && obj.position.y === 0 && obj.position.z === 0)) &&
      (!obj.rotation || (obj.rotation.x === 0 && obj.rotation.y === 0 && obj.rotation.z === 0)) &&
      (!obj.scale || (obj.scale.x === 1 && obj.scale.y === 1 && obj.scale.z === 1));

    let qMinX = 0, qMinY = 0, qMinZ = 0, qSpan = 0;
    let useQuantizedPos = false;
    if (
      quantizePosition &&
      objType === 'Mesh' &&
      isIdentityTransform &&
      !geo.attributes.uv &&
      !geo.attributes.aBase &&
      geo.boundingBox &&
      !geo.boundingBox.isEmpty() &&
      geo.attributes.position?.array instanceof Float32Array
    ) {
      const b = geo.boundingBox;
      if (
        sharedQuantizeBounds &&
        Number.isFinite(sharedQuantizeBounds.minX) &&
        Number.isFinite(sharedQuantizeBounds.minY) &&
        Number.isFinite(sharedQuantizeBounds.minZ) &&
        Number.isFinite(sharedQuantizeBounds.span) &&
        sharedQuantizeBounds.span > 0.01 &&
        sharedQuantizeBounds.span <= 2000 &&
        b.min.x >= sharedQuantizeBounds.minX - 0.01 &&
        b.min.y >= sharedQuantizeBounds.minY - 0.01 &&
        b.min.z >= sharedQuantizeBounds.minZ - 0.01 &&
        b.max.x <= sharedQuantizeBounds.minX + sharedQuantizeBounds.span + 0.01 &&
        b.max.y <= sharedQuantizeBounds.minY + sharedQuantizeBounds.span + 0.01 &&
        b.max.z <= sharedQuantizeBounds.minZ + sharedQuantizeBounds.span + 0.01
      ) {
        qMinX = sharedQuantizeBounds.minX;
        qMinY = sharedQuantizeBounds.minY;
        qMinZ = sharedQuantizeBounds.minZ;
        qSpan = sharedQuantizeBounds.span;
        useQuantizedPos = true;
      } else {
        const span = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
        if (span > 0.01 && span <= 2000) {
          qMinX = b.min.x;
          qMinY = b.min.y;
          qMinZ = b.min.z;
          qSpan = span;
          useQuantizedPos = true;
        }
      }
    }

    const attrsDesc = {};
    for (const attrName of Object.keys(geo.attributes)) {
      const attr = geo.attributes[attrName];
      if (!attr || !attr.array || attr.count <= 0) continue;
      if (attrName === 'position' && useQuantizedPos) {
        const src = attr.array;
        const len = src.length;
        const u16 = new Uint16Array(len);
        const inv = 65535 / qSpan;
        for (let k = 0; k < len; k += 3) {
          let qx = Math.round((src[k] - qMinX) * inv);
          let qy = Math.round((src[k + 1] - qMinY) * inv);
          let qz = Math.round((src[k + 2] - qMinZ) * inv);
          u16[k] = qx < 0 ? 0 : qx > 65535 ? 65535 : qx;
          u16[k + 1] = qy < 0 ? 0 : qy > 65535 ? 65535 : qy;
          u16[k + 2] = qz < 0 ? 0 : qz > 65535 ? 65535 : qz;
        }
        const ref = appendTypedArray(u16);
        attrsDesc.position = {
          type: 'u16',
          itemSize: 3,
          normalized: true,
          byteOffset: ref.byteOffset,
          count: ref.count,
        };
        continue;
      }
      let srcArr = attr.array;
      if (attr.isInterleavedBufferAttribute) {
        const flat = new Float32Array(attr.count * attr.itemSize);
        for (let vi = 0; vi < attr.count; vi++) {
          const base = vi * attr.itemSize;
          flat[base] = attr.getX(vi);
          if (attr.itemSize >= 2) flat[base + 1] = attr.getY(vi);
          if (attr.itemSize >= 3) flat[base + 2] = attr.getZ(vi);
          if (attr.itemSize >= 4) flat[base + 3] = attr.getW(vi);
        }
        srcArr = flat;
      }
      const ref = appendTypedArray(srcArr);
      attrsDesc[attrName] = {
        type: ref.type,
        itemSize: attr.itemSize,
        normalized: Boolean(attr.normalized),
        byteOffset: ref.byteOffset,
        count: ref.count,
      };
    }

    let indexDesc = null;
    if (geo.index && geo.index.array && geo.index.count > 0) {
      let idxArr = geo.index.array;
      if (!(idxArr instanceof Uint16Array) && !(idxArr instanceof Uint32Array)) {
        idxArr = geo.attributes.position.count > 65535 ? new Uint32Array(idxArr) : new Uint16Array(idxArr);
      }
      indexDesc = appendTypedArray(idxArr);
    }

    const desc = {
      name: obj.name || '',
      type: objType,
      matKey,
      castShadow: Boolean(obj.castShadow),
      receiveShadow: Boolean(obj.receiveShadow),
    };
    if (preserveParentPath && parentPath) desc.parentPath = parentPath;
    if (obj.visible === false) desc.visible = false;
    if (obj.frustumCulled === false) desc.frustumCulled = false;
    if (obj.renderOrder) desc.renderOrder = obj.renderOrder;
    if (
      obj.raycast &&
      obj.raycast !== THREE.Mesh.prototype.raycast &&
      obj.raycast !== THREE.LineSegments.prototype.raycast &&
      obj.raycast !== THREE.InstancedMesh.prototype.raycast
    ) {
      desc.raycastNoop = true;
    }

    if (useQuantizedPos) {
      const b = geo.boundingBox;
      const invSpan = 1 / qSpan;
      const sx = (b.max.x - qMinX) * invSpan;
      const sy = (b.max.y - qMinY) * invSpan;
      const sz = (b.max.z - qMinZ) * invSpan;
      desc.pos = [qMinX, qMinY, qMinZ];
      desc.scl = [qSpan, qSpan, qSpan];
      desc.bbox = [0, 0, 0, sx, sy, sz];
      const cx = sx * 0.5;
      const cy = sy * 0.5;
      const cz = sz * 0.5;
      desc.bsphere = [cx, cy, cz, Math.hypot(cx, cy, cz)];
    } else {
      if (obj.position && (obj.position.x !== 0 || obj.position.y !== 0 || obj.position.z !== 0)) {
        desc.pos = [obj.position.x, obj.position.y, obj.position.z];
      }
      if (obj.rotation && (obj.rotation.x !== 0 || obj.rotation.y !== 0 || obj.rotation.z !== 0)) {
        desc.rot = [obj.rotation.x, obj.rotation.y, obj.rotation.z, obj.rotation.order || 'XYZ'];
      }
      if (obj.scale && (obj.scale.x !== 1 || obj.scale.y !== 1 || obj.scale.z !== 1)) {
        desc.scl = [obj.scale.x, obj.scale.y, obj.scale.z];
      }
      if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
        const b = geo.boundingBox;
        desc.bbox = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
      }
      if (geo.boundingSphere && Number.isFinite(geo.boundingSphere.radius)) {
        const s = geo.boundingSphere;
        desc.bsphere = [s.center.x, s.center.y, s.center.z, s.radius];
      }
    }

    desc.attrs = attrsDesc;
    if (indexDesc) desc.index = indexDesc;

    if (obj.isInstancedMesh) {
      const instCount = obj.count || 0;
      desc.instanceCount = instCount;
      const matSlice =
        obj.instanceMatrix.array.length === instCount * 16
          ? obj.instanceMatrix.array
          : obj.instanceMatrix.array.subarray(0, instCount * 16);
      desc.instanceMatrix = appendTypedArray(matSlice);
      if (obj.instanceColor && obj.instanceColor.array) {
        const colSlice =
          obj.instanceColor.array.length === instCount * 3
            ? obj.instanceColor.array
            : obj.instanceColor.array.subarray(0, instCount * 3);
        desc.instanceColor = appendTypedArray(colSlice);
      }
      if (!obj.boundingBox && typeof obj.computeBoundingBox === 'function') obj.computeBoundingBox();
      if (!obj.boundingSphere && typeof obj.computeBoundingSphere === 'function') obj.computeBoundingSphere();
      if (obj.boundingBox && !obj.boundingBox.isEmpty()) {
        const ib = obj.boundingBox;
        desc.instBbox = [ib.min.x, ib.min.y, ib.min.z, ib.max.x, ib.max.y, ib.max.z];
      }
      if (obj.boundingSphere && Number.isFinite(obj.boundingSphere.radius)) {
        const is = obj.boundingSphere;
        desc.instBsphere = [is.center.x, is.center.y, is.center.z, is.radius];
      }
    }

    const ud = extractSerializableUserData(obj.userData);
    if (ud) desc.userData = ud;

    meshDescs.push(desc);
  }

  const headerObj = {
    version: LZG_VERSION,
    meta: meta || {},
    meshes: meshDescs,
  };
  const encoder = new TextEncoder();
  const rawHeaderBytes = encoder.encode(JSON.stringify(headerObj));
  const paddedHeaderLen = align4(rawHeaderBytes.byteLength);
  const totalPayloadLen = align4(payloadCursor);
  const totalBytes = 8 + paddedHeaderLen + totalPayloadLen;

  const out = new Uint8Array(totalBytes);
  // Magic 'LZG1'
  out[0] = 0x4c;
  out[1] = 0x5a;
  out[2] = 0x47;
  out[3] = 0x31;
  const dv = new DataView(out.buffer, out.byteOffset, 8);
  dv.setUint32(4, paddedHeaderLen, true);
  out.set(rawHeaderBytes, 8);
  for (let p = rawHeaderBytes.byteLength; p < paddedHeaderLen; p++) {
    out[8 + p] = 0x20; // space padding
  }

  const payloadBase = 8 + paddedHeaderLen;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i].bytes, payloadBase + chunks[i].byteOffset);
  }
  return out;
}

function isGzipBytes(u8) {
  return u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
}

/**
 * 零拷贝解码原始 LZG1 ArrayBuffer（要求已解压，浏览器收到 Content-Encoding: gzip 后默认即已解压）
 */
export function decodeLzgBuffer(arrayBuffer) {
  let ab;
  let baseOffset = 0;
  let byteLength = 0;
  if (arrayBuffer instanceof ArrayBuffer) {
    ab = arrayBuffer;
    byteLength = ab.byteLength;
  } else if (ArrayBuffer.isView(arrayBuffer)) {
    ab = arrayBuffer.buffer;
    baseOffset = arrayBuffer.byteOffset;
    byteLength = arrayBuffer.byteLength;
  } else {
    throw new Error('[BakedChunkFormat] Invalid LZG1 buffer');
  }

  if (byteLength < 8) {
    throw new Error(`[BakedChunkFormat] LZG1 buffer too small (${byteLength}B)`);
  }
  const u8 = new Uint8Array(ab, baseOffset, byteLength);
  if (u8[0] !== 0x4c || u8[1] !== 0x5a || u8[2] !== 0x47 || u8[3] !== 0x31) {
    throw new Error('[BakedChunkFormat] Invalid LZG1 magic header');
  }
  const dv = new DataView(ab, baseOffset, 8);
  const headerByteLen = dv.getUint32(4, true);
  if (8 + headerByteLen > byteLength) {
    throw new Error('[BakedChunkFormat] Corrupted LZG1 header length');
  }

  const decoder = new TextDecoder();
  const headerText = decoder.decode(new Uint8Array(ab, baseOffset + 8, headerByteLen));
  const header = JSON.parse(headerText);
  if (header.version !== LZG_VERSION) {
    throw new Error(`[BakedChunkFormat] Unsupported LZG version: ${header.version}`);
  }

  const payloadOffset = baseOffset + 8 + headerByteLen;
  return {
    version: header.version,
    meta: header.meta || {},
    meshes: Array.isArray(header.meshes) ? header.meshes : [],
    buffer: ab,
    payloadOffset,
    byteLength,
  };
}

/**
 * 异步安全解码：若底层静态托管未设置 Content-Encoding: gzip 导致收到原始 gzip 字节，自动通过 DecompressionStream 解压
 */
export async function decodeLzgBufferAsync(arrayBuffer) {
  const u8 = arrayBuffer instanceof ArrayBuffer
    ? new Uint8Array(arrayBuffer)
    : ArrayBuffer.isView(arrayBuffer)
      ? new Uint8Array(arrayBuffer.buffer, arrayBuffer.byteOffset, arrayBuffer.byteLength)
      : null;
  if (!u8) throw new Error('[BakedChunkFormat] Invalid LZG1 buffer');

  if (isGzipBytes(u8)) {
    if (typeof DecompressionStream === 'function') {
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([u8]).stream().pipeThrough(ds);
      const decompressed = await new Response(stream).arrayBuffer();
      return decodeLzgBuffer(decompressed);
    }
    throw new Error('[BakedChunkFormat] Received raw gzip bytes without DecompressionStream support');
  }
  return decodeLzgBuffer(arrayBuffer);
}

/**
 * 拉取并零拷贝解码 .lzg.gz 区块
 */
export async function fetchAndDecodeLzg(url, opts = {}) {
  const res = await fetch(url, opts.signal ? { signal: opts.signal } : undefined);
  if (!res.ok) {
    throw new Error(`[BakedChunkFormat] HTTP ${res.status} fetching ${url}`);
  }
  const ab = await res.arrayBuffer();
  const decoded = await decodeLzgBufferAsync(ab);
  return { decoded, byteLength: ab.byteLength };
}

function makeTypedView(ab, absByteOffset, typeTag, count) {
  const Ctor = TYPED_ARRAY_CTORS[typeTag];
  if (!Ctor) throw new Error(`[BakedChunkFormat] Unknown typed array tag: ${typeTag}`);
  const bpe = Ctor.BYTES_PER_ELEMENT;
  if (bpe > 1 && (absByteOffset % bpe) !== 0) {
    const slice = ab.slice(absByteOffset, absByteOffset + count * bpe);
    return new Ctor(slice);
  }
  return new Ctor(ab, absByteOffset, count);
}

/**
 * 将已解码的 LZG1 数据零拷贝实例化为 Three.js Mesh / LineSegments / InstancedMesh 列表
 */
export function instantiateLzgMeshes(decoded, resolveMaterial) {
  const { buffer, payloadOffset, meshes } = decoded;
  const out = [];

  for (let i = 0; i < meshes.length; i++) {
    const d = meshes[i];
    const geo = new THREE.BufferGeometry();

    if (d.attrs) {
      for (const attrName of Object.keys(d.attrs)) {
        const a = d.attrs[attrName];
        const view = makeTypedView(buffer, payloadOffset + a.byteOffset, a.type, a.count);
        geo.setAttribute(attrName, new THREE.BufferAttribute(view, a.itemSize, Boolean(a.normalized)));
      }
    }

    if (d.index) {
      const idxView = makeTypedView(buffer, payloadOffset + d.index.byteOffset, d.index.type, d.index.count);
      geo.setIndex(new THREE.BufferAttribute(idxView, 1));
    }

    if (Array.isArray(d.bbox) && d.bbox.length === 6) {
      geo.boundingBox = new THREE.Box3(
        new THREE.Vector3(d.bbox[0], d.bbox[1], d.bbox[2]),
        new THREE.Vector3(d.bbox[3], d.bbox[4], d.bbox[5])
      );
    }
    if (Array.isArray(d.bsphere) && d.bsphere.length === 4) {
      geo.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(d.bsphere[0], d.bsphere[1], d.bsphere[2]),
        d.bsphere[3]
      );
    }

    const mat = typeof resolveMaterial === 'function' ? resolveMaterial(d.matKey, d) : resolveMaterial;
    let obj;
    if (d.type === 'InstancedMesh') {
      const count = d.instanceCount || 0;
      obj = new THREE.InstancedMesh(geo, mat, count);
      if (d.instanceMatrix) {
        const matView = makeTypedView(buffer, payloadOffset + d.instanceMatrix.byteOffset, 'f32', d.instanceMatrix.count);
        obj.instanceMatrix.array.set(matView);
        obj.instanceMatrix.needsUpdate = true;
      }
      if (d.instanceColor) {
        const colView = makeTypedView(buffer, payloadOffset + d.instanceColor.byteOffset, 'f32', d.instanceColor.count);
        obj.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(colView), 3);
        obj.instanceColor.needsUpdate = true;
      }
      if (Array.isArray(d.instBbox) && d.instBbox.length === 6) {
        obj.boundingBox = new THREE.Box3(
          new THREE.Vector3(d.instBbox[0], d.instBbox[1], d.instBbox[2]),
          new THREE.Vector3(d.instBbox[3], d.instBbox[4], d.instBbox[5])
        );
      }
      if (Array.isArray(d.instBsphere) && d.instBsphere.length === 4) {
        obj.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(d.instBsphere[0], d.instBsphere[1], d.instBsphere[2]),
          d.instBsphere[3]
        );
      }
    } else if (d.type === 'LineSegments') {
      obj = new THREE.LineSegments(geo, mat);
    } else {
      obj = new THREE.Mesh(geo, mat);
    }

    obj.name = d.name || '';
    obj.castShadow = Boolean(d.castShadow);
    obj.receiveShadow = Boolean(d.receiveShadow);
    if (d.visible === false) obj.visible = false;
    if (d.frustumCulled === false) obj.frustumCulled = false;
    if (d.renderOrder) obj.renderOrder = d.renderOrder;
    if (d.raycastNoop) obj.raycast = NOOP_RAYCAST;

    if (Array.isArray(d.pos) && d.pos.length === 3) {
      obj.position.set(d.pos[0], d.pos[1], d.pos[2]);
    }
    if (Array.isArray(d.rot) && d.rot.length >= 3) {
      obj.rotation.set(d.rot[0], d.rot[1], d.rot[2], d.rot[3] || 'XYZ');
    }
    if (Array.isArray(d.scl) && d.scl.length === 3) {
      obj.scale.set(d.scl[0], d.scl[1], d.scl[2]);
    }
    if (d.pos || d.rot || d.scl) {
      obj.updateMatrix();
    }
    if (d.userData && typeof d.userData === 'object') {
      Object.assign(obj.userData, d.userData);
    }
    if (d.parentPath) {
      obj.userData.__lzgParentPath = d.parentPath;
    }

    out.push(obj);
  }
  return out;
}

/**
 * 将已解码的 LZG1 网格挂载至目标 Group（自动按 parentPath 恢复命名子组结构）
 */
export function instantiateLzgIntoGroup(decoded, resolveMaterial, targetGroup) {
  const objects = instantiateLzgMeshes(decoded, resolveMaterial);
  const subGroups = new Map();

  function getParentForPath(pathStr) {
    if (!pathStr) return targetGroup;
    const hit = subGroups.get(pathStr);
    if (hit) return hit;
    const parts = pathStr.split('/');
    let cur = targetGroup;
    let built = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      built = built ? `${built}/${part}` : part;
      let next = subGroups.get(built);
      if (!next) {
        next = cur.getObjectByName(part);
        if (!next || next.parent !== cur) {
          next = new THREE.Group();
          next.name = part;
          cur.add(next);
        }
        subGroups.set(built, next);
      }
      cur = next;
    }
    return cur;
  }

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const p = obj.userData?.__lzgParentPath || '';
    if (p) delete obj.userData.__lzgParentPath;
    getParentForPath(p).add(obj);
  }
  return objects;
}
