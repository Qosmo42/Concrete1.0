import * as THREE from 'three';
import { Relief } from '../../player/VehicleDetails.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  buildCutoutAnimeFoliageClusterGeo,
  getAnimeTreeMaterials,
} from './AnimeCityFurniture.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../MapTextureUtils.js';

/**
 * 柳州精雕日式三渲二街角示范资产库（LiuzhouDioramaAssets.js）
 * 1:1 对标纯正日式动画微缩街景建模工艺（严禁方盒圆球凑数！）：
 * - 全部使用 materials.createAnimeToonMaterial / createAnimeMetalMaterial /
 *   createAnimeGlassMaterial / createAnimeBlossomMaterial（未挂载时自动本地 fwidth 赛璐璐回退）
 * - 玻璃/贴花/花簇均标记 userData.skipAnimeOutline = true（玻璃另标 isAnimeGlass = true）与 AnimeOutlinePass 完美协作
 * - 所有资产局部坐标脚底精准贴地 y = 0（方便 StreetChunkStreamer 直接落于实测地形或风情港 Y = 7.62m 台面）
 *
 * 导出 7 大精雕构建器：
 *   1. createLiuzhouCornerShop(variant, materials)       // 'mart' | 'luosifen' | 'tongshui'
 *   2. createDetailedVendingMachine(variant, materials)  // 'drink' | 'tea' | 'coffee'
 *   3. createDetailedBicycleRack(count, materials)       // 3–4 辆多部件辐条通勤单车 + 轮架标线
 *   4. createDetailedStreetFurniture(kind, materials)    // trash_bins | notice_board | ac_units | flower_pots | street_lamp | traffic_signal | guardrail | street_sign | drain_grate
 *   5. createUtilityPolePair(pA, pB, materials)          // 双混凝土电线杆 + 瓷瓶变压器 + 4 根精准悬链架空线
 *   6. createSculptedBauhiniaTree(seed, scale, materials)// 有机曲干分支 + 数十团 2 阶洋紫荆花簇 + 树池落瓣
 *   7. createCrosswalkAndTactilePatch(width, length, materials) // 斑马线 + 黄色盲道砖带 + 磨损沥青贴片
 */

// ============================================================================
// 0. 确定性伪随机、材质工厂适配层与高分程序化 CanvasTexture 缓存
// ============================================================================

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _texCache = new Map();
const _fallbackGradCache = new Map();

function getFallbackGradient(style = 'crisp3') {
  if (_fallbackGradCache.has(style)) return _fallbackGradCache.get(style);
  const stops = style === 'brightSakura' ? [145, 225, 255] : [85, 195, 255];
  const data = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    data[i * 4] = stops[i];
    data[i * 4 + 1] = stops[i];
    data[i * 4 + 2] = stops[i];
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  _fallbackGradCache.set(style, tex);
  return tex;
}

function makeCanvasTex(key, w, h, drawFn, repeat = null) {
  if (_texCache.has(key)) return _texCache.get(key);
  const surf = createScaledCanvas2D(w, h);
  if (!surf) return null;
  const { canvas: c, ctx } = surf;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  optimizeStaticCanvasTexture(tex, { keepCanvas: false, anisotropy: 8 });
  _texCache.set(key, tex);
  return tex;
}

function makeMatAdapters(materials) {
  const hasToon = materials && typeof materials.createAnimeToonMaterial === 'function';
  const hasMetal = materials && typeof materials.createAnimeMetalMaterial === 'function';
  const hasGlass = materials && typeof materials.createAnimeGlassMaterial === 'function';
  const hasBlossom = materials && typeof materials.createAnimeBlossomMaterial === 'function';
  const localCache = new Map();
  const disposables = [];

  function canCache(opts) {
    if (!opts) return true;
    return !opts.map && !opts.emissiveMap && !opts.bumpMap && !opts.emissive && !opts.emissiveIntensity;
  }

  function cacheKey(prefix, color, opts) {
    const hex = typeof color === 'number' ? color : new THREE.Color(color).getHex();
    const g = opts?.gradient || '';
    const r = opts?.roughness ?? '';
    const m = opts?.metalness ?? '';
    const s = opts?.side ?? '';
    const t = opts?.transparent ? 1 : 0;
    const o = opts?.opacity ?? 1;
    const at = opts?.alphaTest ?? 0;
    const ol = opts?.skipAnimeOutline ? 1 : 0;
    const p = opts?.polygonOffset ? `${opts.polygonOffsetFactor || 0}_${opts.polygonOffsetUnits || 0}` : '';
    return `${prefix}_${hex}_${g}_${r}_${m}_${s}_${t}_${o}_${at}_${ol}_${p}`;
  }

  function toon(color, opts = {}) {
    if (canCache(opts)) {
      const k = cacheKey('t', color, opts);
      if (localCache.has(k)) return localCache.get(k);
      const mat = hasToon
        ? materials.createAnimeToonMaterial(color, opts)
        : new THREE.MeshToonMaterial({
            color,
            gradientMap: getFallbackGradient(opts.gradient || 'crisp3'),
            transparent: opts.transparent ?? false,
            opacity: opts.opacity ?? 1.0,
            alphaTest: opts.alphaTest ?? 0,
            side: opts.side ?? THREE.FrontSide,
            polygonOffset: opts.polygonOffset ?? false,
            polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
            polygonOffsetUnits: opts.polygonOffsetUnits ?? 0,
            depthWrite: opts.depthWrite ?? true,
          });
      if (opts.alphaTest > 0) mat.alphaTest = opts.alphaTest;
      if (opts.skipAnimeOutline) {
        mat.userData.skipAnimeOutline = true;
        mat.userData.noOutline = true;
      }
      localCache.set(k, mat);
      return mat;
    }
    if (hasToon) {
      const mat = materials.createAnimeToonMaterial(color, opts);
      if (opts.alphaTest > 0) mat.alphaTest = opts.alphaTest;
      if (opts.skipAnimeOutline) {
        mat.userData.skipAnimeOutline = true;
        mat.userData.noOutline = true;
      }
      return mat;
    }
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: getFallbackGradient(opts.gradient || 'crisp3'),
      map: opts.map ?? null,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      emissiveMap: opts.emissiveMap ?? null,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1.0,
      alphaTest: opts.alphaTest ?? 0,
      side: opts.side ?? THREE.FrontSide,
      polygonOffset: opts.polygonOffset ?? false,
      polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
      polygonOffsetUnits: opts.polygonOffsetUnits ?? 0,
      depthWrite: opts.depthWrite ?? true,
    });
    if (opts.skipAnimeOutline) {
      mat.userData.skipAnimeOutline = true;
      mat.userData.noOutline = true;
    }
    return mat;
  }

  function metal(color, opts = {}) {
    if (canCache(opts)) {
      const k = cacheKey('m', color, opts);
      if (localCache.has(k)) return localCache.get(k);
      const mat = hasMetal
        ? materials.createAnimeMetalMaterial(color, opts)
        : new THREE.MeshToonMaterial({
            color,
            gradientMap: getFallbackGradient('crisp3'),
            side: opts.side ?? THREE.FrontSide,
          });
      localCache.set(k, mat);
      return mat;
    }
    if (hasMetal) return materials.createAnimeMetalMaterial(color, opts);
    return new THREE.MeshToonMaterial({
      color,
      gradientMap: getFallbackGradient('crisp3'),
      map: opts.map ?? null,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      side: opts.side ?? THREE.FrontSide,
    });
  }

  function glass(opts = {}) {
    const k = cacheKey('g', opts.color ?? 0xdff4ff, opts);
    if (localCache.has(k)) return localCache.get(k);
    if (hasGlass) {
      const m = materials.createAnimeGlassMaterial(opts);
      m.userData.isAnimeGlass = true;
      localCache.set(k, m);
      return m;
    }
    const m = new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xdff4ff,
      transparent: true,
      opacity: opts.opacity ?? 0.22,
      roughness: opts.roughness ?? 0.06,
      metalness: opts.metalness ?? 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
      side: opts.side ?? THREE.DoubleSide,
    });
    m.userData.isAnimeGlass = true;
    localCache.set(k, m);
    return m;
  }

  function blossom(color, opts = {}) {
    const k = cacheKey('b', color, opts);
    if (localCache.has(k)) return localCache.get(k);
    const mat = hasBlossom
      ? materials.createAnimeBlossomMaterial(color, opts)
      : new THREE.MeshToonMaterial({
          color,
          gradientMap: getFallbackGradient('brightSakura'),
          emissive: new THREE.Color(color).multiplyScalar(0.14),
          emissiveIntensity: 0.42,
          side: THREE.DoubleSide,
          transparent: opts.transparent ?? false,
          opacity: opts.opacity ?? 1.0,
          alphaTest: opts.alphaTest ?? 0,
        });
    if (opts.alphaTest > 0) mat.alphaTest = opts.alphaTest;
    if (opts.skipAnimeOutline || opts.alphaTest > 0) {
      mat.userData.skipAnimeOutline = true;
      mat.userData.noOutline = true;
    }
    localCache.set(k, mat);
    return mat;
  }

  function registerClaySync(mat, toonState, clayHex = 0xedeae2) {
    if (!materials || typeof materials.onModeChange !== 'function') return mat;
    const clayColor = new THREE.Color(clayHex);
    const apply = (mode) => {
      if (mode === 'clay') {
        mat.color.copy(clayColor);
        if ('map' in mat) mat.map = null;
        if ('bumpMap' in mat) mat.bumpMap = null;
        if ('emissiveMap' in mat) mat.emissiveMap = null;
        if ('emissiveIntensity' in mat) mat.emissiveIntensity = 0;
        if ('metalness' in mat) mat.metalness = 0.04;
        if ('roughness' in mat) mat.roughness = 0.86;
        if ('clearcoat' in mat) mat.clearcoat = 0;
        mat.needsUpdate = true;
      } else {
        mat.color.copy(toonState.color);
        if ('map' in mat) mat.map = toonState.map ?? null;
        if ('bumpMap' in mat) mat.bumpMap = toonState.bumpMap ?? null;
        if ('emissiveMap' in mat) mat.emissiveMap = toonState.emissiveMap ?? null;
        if ('emissiveIntensity' in mat) mat.emissiveIntensity = mat.userData._targetEmissive ?? toonState.emissiveIntensity ?? 0;
        if ('metalness' in mat && toonState.metalness !== undefined) mat.metalness = toonState.metalness;
        if ('roughness' in mat && toonState.roughness !== undefined) mat.roughness = toonState.roughness;
        if ('clearcoat' in mat && toonState.clearcoat !== undefined) mat.clearcoat = toonState.clearcoat;
        mat.needsUpdate = true;
      }
    };
    const unsub = materials.onModeChange(apply);
    if (typeof unsub === 'function') {
      let unsubbed = false;
      const safeUnsub = () => {
        if (unsubbed) return;
        unsubbed = true;
        try {
          unsub();
        } catch {
          // ignore unsubscribe error
        }
      };
      disposables.push(safeUnsub);
      const origDispose = typeof mat.dispose === 'function' ? mat.dispose.bind(mat) : null;
      mat.dispose = () => {
        safeUnsub();
        if (origDispose) origDispose();
      };
    }
    if (materials.mode === 'clay') apply('clay');
    return mat;
  }

  function glossy(color, opts = {}) {
    const col = new THREE.Color(color);
    const mat = new THREE.MeshPhysicalMaterial({
      color: col.clone(),
      map: opts.map ?? null,
      bumpMap: opts.bumpMap ?? null,
      bumpScale: opts.bumpScale ?? 0.015,
      roughness: opts.roughness ?? 0.28,
      metalness: opts.metalness ?? 0.08,
      clearcoat: opts.clearcoat ?? 0.85,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.16,
      side: opts.side ?? THREE.FrontSide,
    });
    return registerClaySync(
      mat,
      {
        color: col,
        map: opts.map ?? null,
        bumpMap: opts.bumpMap ?? null,
        roughness: mat.roughness,
        metalness: mat.metalness,
        clearcoat: mat.clearcoat,
      },
      opts.clayHex ?? 0xedeae2
    );
  }

  function emissiveSurface(opts = {}) {
    const col = new THREE.Color(opts.color ?? 0xffffff);
    const em = new THREE.Color(opts.emissive ?? 0xfff4d8);
    const baseEm = opts.emissiveIntensity ?? 0.35;
    const mat = new THREE.MeshStandardMaterial({
      color: col.clone(),
      map: opts.map ?? null,
      emissive: em,
      emissiveMap: opts.emissiveMap ?? null,
      emissiveIntensity: baseEm,
      roughness: opts.roughness ?? 0.32,
      metalness: opts.metalness ?? 0.05,
      side: opts.side ?? THREE.FrontSide,
    });
    mat.userData._targetEmissive = baseEm;
    mat.userData.setTargetEmissive = (val) => {
      mat.userData._targetEmissive = val;
      if (!materials || materials.mode !== 'clay') {
        mat.emissiveIntensity = val;
      }
    };
    return registerClaySync(
      mat,
      {
        color: col,
        map: opts.map ?? null,
        emissiveMap: opts.emissiveMap ?? null,
        emissiveIntensity: baseEm,
        roughness: mat.roughness,
        metalness: mat.metalness,
      },
      opts.clayHex ?? 0xebe7de
    );
  }

  function poster(tex, opts = {}) {
    const col = new THREE.Color(opts.color ?? 0xffffff);
    const mat = new THREE.MeshStandardMaterial({
      color: col.clone(),
      map: tex ?? null,
      roughness: opts.roughness ?? 0.55,
      metalness: 0.02,
      side: opts.side ?? THREE.FrontSide,
    });
    return registerClaySync(
      mat,
      { color: col, map: tex ?? null, roughness: mat.roughness, metalness: 0.02 },
      opts.clayHex ?? 0xf0ede6
    );
  }

  function attachDisposables(group) {
    if (!group || disposables.length === 0) return group;
    if (!Array.isArray(group.userData.disposables)) {
      group.userData.disposables = [];
    }
    for (let i = 0; i < disposables.length; i++) {
      group.userData.disposables.push(disposables[i]);
    }
    const prevDispose = typeof group.userData.dispose === 'function' ? group.userData.dispose : null;
    const ownList = disposables.slice();
    group.userData.dispose = () => {
      for (let i = 0; i < ownList.length; i++) ownList[i]();
      if (prevDispose) prevDispose();
    };
    return group;
  }

  return { toon, metal, glass, blossom, glossy, emissiveSurface, poster, disposables, attachDisposables };
}

/**
 * 按（材质 + 阴影 + 描边标记）将单个资产内的静态小网格合批，
 * 100% 保留全部几何细节、材质、阴影与跳过描边属性，同时将单块 drawCalls 降低 ~85%。
 */
function batchStaticMeshesByMaterial(root, skipSet = null) {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const buckets = new Map();
  const matIds = new Map();
  let nextMatId = 1;

  function visit(node) {
    if (skipSet && skipSet.has(node)) return;
    if (node.isMesh && !node.isInstancedMesh && !Array.isArray(node.material) && node.material && node.geometry?.attributes?.position) {
      let mid = matIds.get(node.material);
      if (!mid) {
        mid = nextMatId++;
        matIds.set(node.material, mid);
      }
      const skipOL = node.userData?.skipAnimeOutline ? 1 : 0;
      const castS = node.castShadow ? 1 : 0;
      const recvS = node.receiveShadow ? 1 : 0;
      const obsTag = node.userData?.obstacle === true ? 1 : node.userData?.obstacle === false ? 0 : -1;
      const key = `${mid}_${skipOL}_${castS}_${recvS}_${obsTag}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(node);
    }
    const children = node.children;
    for (let i = 0; i < children.length; i++) visit(children[i]);
  }
  visit(root);

  const relMat = new THREE.Matrix4();
  const oldGeosToDispose = new Set();
  const mergedGeosUsed = new Set();

  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    let anyHasUv = false;
    for (let i = 0; i < list.length; i++) {
      if (list[i].geometry.attributes.uv) {
        anyHasUv = true;
        break;
      }
    }

    const prepared = [];
    for (let i = 0; i < list.length; i++) {
      const mesh = list[i];
      const src = mesh.geometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      g.applyMatrix4(relMat);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (anyHasUv && !g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && !(anyHasUv && attrName === 'uv')) {
          g.deleteAttribute(attrName);
        }
      }
      prepared.push(g);
    }

    const merged = mergeGeometries(prepared, false);
    for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
    if (!merged) continue;

    const sample = list[0];
    const batched = new THREE.Mesh(merged, sample.material);
    batched.castShadow = sample.castShadow;
    batched.receiveShadow = sample.receiveShadow;
    if (sample.userData?.skipAnimeOutline) skipOutline(batched);
    if (sample.userData?.noCastShadow) batched.userData.noCastShadow = true;
    if (sample.userData?.obstacle !== undefined) batched.userData.obstacle = sample.userData.obstacle;
    if (sample.userData?.walkable !== undefined) batched.userData.walkable = sample.userData.walkable;
    root.add(batched);
    mergedGeosUsed.add(merged);

    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m.parent) m.parent.remove(m);
      oldGeosToDispose.add(m.geometry);
    }
  }

  // 仅释放不再被根下任何残留网格引用的源几何体
  const stillUsed = new Set(mergedGeosUsed);
  root.traverse((o) => {
    if (o.geometry) stillUsed.add(o.geometry);
  });
  for (const g of oldGeosToDispose) {
    if (g && !stillUsed.has(g)) g.dispose();
  }
}

function enableShadows(root, cast = true, receive = true) {
  root.traverse((obj) => {
    if (obj.isMesh || obj.isInstancedMesh) {
      if (!obj.userData.noCastShadow) obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

function skipOutline(mesh) {
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.noOutline = true;
  return mesh;
}

function normalizeNightFactor(tod) {
  if (typeof tod === 'number' && Number.isFinite(tod)) return THREE.MathUtils.clamp(tod, 0, 1);
  const s = typeof tod === 'string' ? tod.trim().toLowerCase() : 'day';
  if (s === 'night') return 1.0;
  if (s === 'sunset' || s === 'dusk') return 0.5;
  return 0.0;
}

// ============================================================================
// 程序化 512×512+ 高清日式动漫街角纹理集（石膏/木纹/瓷砖/地坪/店招/菜单/海报）
// ============================================================================

function getConcreteTex(hex = '#f2ece0', rx = 3, ry = 2) {
  return makeCanvasTex(`lz_conc_hq_${hex}_${rx}_${ry}`, 512, 512, (ctx, w, h) => {
    const rand = mulberry32(303 + hex.charCodeAt(1));
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    // 细腻灰泥底层肌理
    for (let i = 0; i < 64; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(95,90,82,0.055)' : 'rgba(255,252,244,0.08)';
      ctx.fillRect(rand() * w, rand() * h, 24 + rand() * 88, 18 + rand() * 72);
    }
    // 微颗粒砂岩质感
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(82,76,68,0.08)' : 'rgba(255,255,250,0.10)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    // 柔和建筑分缝与自然垂流痕迹
    ctx.strokeStyle = 'rgba(110,104,94,0.12)';
    ctx.lineWidth = 1.5;
    for (let y = 128; y < h; y += 128) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let i = 0; i < 16; i++) {
      const gx = rand() * w;
      const gr = ctx.createLinearGradient(gx, 0, gx, 140 + rand() * 140);
      gr.addColorStop(0, 'rgba(90,86,78,0.11)');
      gr.addColorStop(1, 'rgba(90,86,78,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(gx, 0, 5 + rand() * 9, 280);
    }
  }, [rx, ry]);
}

function getWoodGrainTex(baseHex = '#b98354', rx = 2, ry = 2) {
  return makeCanvasTex(`lz_wood_hq_${baseHex}_${rx}_${ry}`, 512, 512, (ctx, w, h) => {
    const rand = mulberry32(517 + baseHex.charCodeAt(2));
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    // 拼接原木板条底色微差
    const planks = 6;
    const pw = w / planks;
    for (let p = 0; p < planks; p++) {
      ctx.fillStyle = p % 2 === 0 ? 'rgba(255,244,220,0.06)' : 'rgba(65,38,18,0.06)';
      ctx.fillRect(p * pw, 0, pw, h);
      // 柔和年轮木纹纤维
      for (let f = 0; f < 42; f++) {
        const fx = p * pw + rand() * pw;
        ctx.strokeStyle = rand() > 0.45 ? 'rgba(72,40,18,0.13)' : 'rgba(255,236,204,0.10)';
        ctx.lineWidth = 1 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(fx, 0);
        const drift = (rand() - 0.5) * 14;
        ctx.bezierCurveTo(fx + drift, h * 0.33, fx - drift, h * 0.66, fx + drift * 0.4, h);
        ctx.stroke();
      }
      // 细腻木结
      if (rand() > 0.45) {
        const kx = p * pw + pw * (0.28 + rand() * 0.44);
        const ky = 60 + rand() * (h - 120);
        ctx.strokeStyle = 'rgba(62,34,16,0.22)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 5 + rand() * 5, 14 + rand() * 12, 0.08, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 板间倒角暗缝
      ctx.fillStyle = 'rgba(48,26,12,0.24)';
      ctx.fillRect(p * pw, 0, 2, h);
      ctx.fillStyle = 'rgba(255,245,226,0.14)';
      ctx.fillRect(p * pw + 2, 0, 1.5, h);
    }
  }, [rx, ry]);
}

function getTileWainscotTex(variant = 'tongshui', rx = 4, ry = 2) {
  return makeCanvasTex(`lz_tile_hq_${variant}_${rx}_${ry}`, 512, 512, (ctx, w, h) => {
    const rand = mulberry32(619 + variant.charCodeAt(0));
    const palettes = {
      tongshui: ['#8fb9a8', '#99c2b2', '#84b09f', '#a2cab9'],
      luosifen: ['#c89874', '#d1a380', '#be8d68', '#d7ab89'],
      mart: ['#d8c4ac', '#e0cdb6', '#ceb9a0', '#e5d4be'],
    };
    const pal = palettes[variant] || palettes.tongshui;
    const rows = 8;
    const cols = 4;
    const th = h / rows;
    const tw = w / cols;
    ctx.fillStyle = '#ede7dc';
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (tw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * tw + offset;
        const y = r * th;
        ctx.fillStyle = pal[Math.floor(rand() * pal.length)];
        ctx.fillRect(x + 3, y + 3, tw - 6, th - 6);
        // 釉面顶部高光 + 底部微阴影
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x + 5, y + 5, tw - 10, 5);
        ctx.fillStyle = 'rgba(28,40,36,0.10)';
        ctx.fillRect(x + 5, y + th - 8, tw - 10, 4);
      }
    }
  }, [rx, ry]);
}

function getStoreFloorTex(variant = 'mart') {
  return makeCanvasTex(`lz_floor_hq_${variant}`, 512, 512, (ctx, w, h) => {
    const rand = mulberry32(723 + variant.charCodeAt(0));
    const c1 = variant === 'luosifen' ? '#f6ebd9' : variant === 'tongshui' ? '#f3f7f0' : '#faf4e8';
    const c2 = variant === 'luosifen' ? '#ebd9be' : variant === 'tongshui' ? '#dfece4' : '#efe6d4';
    const n = 8;
    const s = w / n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? c1 : c2;
        ctx.fillRect(c * s, r * s, s, s);
        // 细微水磨石碎粒
        for (let k = 0; k < 12; k++) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(130,122,110,0.14)' : 'rgba(255,255,255,0.28)';
          ctx.fillRect(c * s + 4 + rand() * (s - 8), r * s + 4 + rand() * (s - 8), 3, 2);
        }
      }
    }
    ctx.strokeStyle = 'rgba(155,146,132,0.46)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(w, i * s); ctx.stroke();
    }
  }, [4, 2.5]);
}

function getMenuBoardTex(variant = 'tongshui') {
  return makeCanvasTex(`lz_menu_hq_${variant}`, 512, 512, (ctx, w, h) => {
    const isLuo = variant === 'luosifen';
    const isMart = variant === 'mart';
    ctx.fillStyle = isLuo ? '#261b18' : isMart ? '#1a2824' : '#1b312b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = isLuo ? '#e8a848' : '#d8f0d8';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // 顶栏招牌头
    ctx.fillStyle = isLuo ? '#c93a2b' : isMart ? '#2b8a62' : '#2d7d68';
    ctx.fillRect(24, 24, w - 48, 86);
    ctx.fillStyle = '#fff9ec';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(isLuo ? '老柳州招牌粉单' : isMart ? '24H 鲜食热饮单' : '今日手工糖水单', w / 2, 68);

    const items = isLuo
      ? [
          ['招牌原味螺蛳粉', '¥12'],
          ['虎皮鸭脚炸蛋粉', '¥18'],
          ['现炒干捞螺蛳粉', '¥16'],
          ['手工木薯糖水', '¥8'],
          ['冰镇岭南凉茶', '¥6'],
        ]
      : isMart
        ? [
            ['现磨冰美式 / 拿铁', '¥9'],
            ['日式关东煮四拼', '¥10'],
            ['柳州冰渣豆花杯', '¥8'],
            ['鲜奶厚蛋三明治', '¥11'],
            ['季节限定紫荆苏打', '¥7'],
          ]
        : [
            ['招牌桂花冰渣豆花', '¥8'],
            ['黑糖珍珠嫩豆花', '¥10'],
            ['鲜奶芋圆红豆冰', '¥12'],
            ['柳州鲜果酸嘢拼盘', '¥14'],
            ['手打紫荆花柠檬茶', '¥9'],
          ];

    ctx.textAlign = 'left';
    items.forEach(([name, price], i) => {
      const y = 152 + i * 64;
      ctx.fillStyle = i % 2 === 0 ? '#f9f5eb' : '#ffe4f0';
      ctx.font = '700 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(`• ${name}`, 44, y);
      ctx.fillStyle = '#ffd978';
      ctx.textAlign = 'right';
      ctx.font = '900 28px "Avenir Next", sans-serif';
      ctx.fillText(price, w - 44, y);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(44, y + 28);
      ctx.lineTo(w - 44, y + 28);
      ctx.stroke();
    });

    ctx.fillStyle = 'rgba(245,250,242,0.72)';
    ctx.textAlign = 'center';
    ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText('每日现磨 · 滨江东路沿江花街总店', w / 2, h - 38);
  });
}

function getVendingBrandTex(variant = 'drink') {
  return makeCanvasTex(`lz_vend_hq_${variant}`, 512, 256, (ctx, w, h) => {
    const isTea = variant === 'tea' || variant === 'tongshui';
    const isCoffee = variant === 'coffee' || variant === 'luosifen';
    const accent = isTea ? '#2d8a68' : isCoffee ? '#2e5a92' : '#d94d44';
    const subCol = isTea ? '#f29ab8' : '#f4b840';

    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = subCol;
    ctx.fillRect(0, 54, w, 12);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(isTea ? '柳江鲜萃冷热饮机' : isCoffee ? '龙城 24H 咖啡饮品' : '柳州元气自动贩卖机', w / 2, 28);

    // 左侧饮品小插画
    ctx.fillStyle = accent;
    ctx.fillRect(36, 94, 48, 92);
    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(42, 118, 36, 36);
    ctx.fillStyle = subCol;
    ctx.beginPath();
    ctx.arc(118, 146, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px "Avenir Next", sans-serif';
    ctx.fillText('ICE', 118, 148);

    // 右侧文字与扫码标识
    ctx.fillStyle = '#243038';
    ctx.textAlign = 'left';
    ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('24H COLD & HOT', 176, 124);
    ctx.fillStyle = accent;
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.fillText('扫码即取 · 桂花茶 / 冰豆花 / 气泡水', 176, 168);

    ctx.fillStyle = 'rgba(36,48,56,0.58)';
    ctx.font = '600 18px "Avenir Next", sans-serif';
    ctx.fillText('LIUZHOU BINJIANG SMART VENDING', 176, 206);
  });
}

function getBarkTex() {
  return makeCanvasTex('lz_bauhinia_bark', 256, 512, (ctx, w, h) => {
    const rand = mulberry32(404);
    ctx.fillStyle = '#6c514a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const y = rand() * h;
      const x = rand() * w;
      const len = 14 + rand() * 42;
      ctx.fillStyle = rand() > 0.4 ? 'rgba(155,118,104,0.52)' : 'rgba(58,38,34,0.48)';
      ctx.fillRect(x, y, len, 2 + rand() * 2.5);
    }
    ctx.strokeStyle = 'rgba(52,34,32,0.34)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 20; i++) {
      const x = rand() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 8, h * 0.3, x - 8, h * 0.7, x + 4, h);
      ctx.stroke();
    }
  }, [2, 3]);
}

function getShopFasciaTex(variant = 'mart') {
  return makeCanvasTex(`lz_fascia_hq_${variant}`, 1024, 256, (ctx, w, h) => {
    const cfgs = {
      mart: {
        bg: '#fffdf8', s1: '#e64b3c', s2: '#2d9c6b', s3: '#4a98dc',
        badgeStroke: '#2d9c6b', titleColor: '#1f4438', subColor: '#e25442',
        title: '美宜佳 MEIYIJIA', sub: '24H 便民便利店 · 鲜食冷饮 · 柳州风情港店',
      },
      luosifen: {
        bg: '#fff8ec', s1: '#b83228', s2: '#e89a3c', s3: '#7a3b28',
        badgeStroke: '#b83228', titleColor: '#8f241c', subColor: '#c95c24',
        title: '老柳州螺蛳粉', sub: '石螺骨汤现煮 · 虎皮鸭脚炸蛋 · 地道老牌粉馆',
      },
      tongshui: {
        bg: '#f8fcf9', s1: '#236e5c', s2: '#f29ec0', s3: '#5ca992',
        badgeStroke: '#236e5c', titleColor: '#194f42', subColor: '#c24d7a',
        title: '柳江冰渣豆花', sub: '手工石磨豆花 · 桂花红糖冰渣 · 鲜果酸嘢糖水铺',
      },
    };
    const cfg = cfgs[variant] || cfgs.mart;

    ctx.fillStyle = cfg.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = cfg.s1;
    ctx.fillRect(0, 12, w, 36);
    ctx.fillStyle = cfg.s2;
    ctx.fillRect(0, 56, w, 32);
    ctx.fillStyle = cfg.s3;
    ctx.fillRect(0, 208, w, 32);

    // 金色细描边装饰线
    ctx.fillStyle = '#f2d388';
    ctx.fillRect(0, 48, w, 4);
    ctx.fillRect(0, 202, w, 4);

    // 居中精致圆角徽标牌（双层金线框）
    ctx.fillStyle = cfg.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(w * 0.19, 26, w * 0.62, 166, 24);
    else ctx.rect(w * 0.19, 26, w * 0.62, 166);
    ctx.fill();
    ctx.strokeStyle = cfg.badgeStroke;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(242, 211, 136, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(w * 0.20, 36, w * 0.60, 146, 18);
    else ctx.rect(w * 0.20, 36, w * 0.60, 146);
    ctx.stroke();

    // 左侧紫荆花精绘徽记
    const cx = w * 0.268;
    const cy = 109;
    ctx.fillStyle = '#f598be';
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 14, 9, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd562';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cfg.titleColor;
    ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.title, w * 0.322, 92, w * 0.46);

    ctx.fillStyle = cfg.subColor;
    ctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(cfg.sub, w * 0.322, 148, w * 0.46);
  });
}

function getPosterTex(variant = 0) {
  return makeCanvasTex(`lz_poster_hq_${variant}`, 512, 720, (ctx, w, h) => {
    const styles = [
      { bg: '#fff2f7', top: '#e46296', title: '柳州紫荆花季', sub: '百里柳江 · 满城芬芳', footer: 'BINJIANG SPRING FESTIVAL', accent: '#ffd66b', kind: 'flower' },
      { bg: '#fff7e8', top: '#c43426', title: '正宗柳州螺蛳粉', sub: '加炸蛋 · 虎皮鸭脚 · 现煮', footer: 'AUTHENTIC LIUZHOU LUOSIFEN', accent: '#f4a238', kind: 'bowl' },
      { bg: '#eefaf5', top: '#248268', title: '冰渣豆花上新', sub: '桂花红糖 · 鲜奶芋圆', footer: 'HANDMADE STONE-MILL DOUHUA', accent: '#f598be', kind: 'cup' },
      { bg: '#edf5ff', top: '#2965b8', title: '文明骑行漫游', sub: '滨江花街 · 沿江慢生活', footer: 'LIUZHOU GREENWAY RIDE', accent: '#58c092', kind: 'bike' },
    ];
    const st = styles[variant % styles.length];
    ctx.fillStyle = st.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(40,46,56,0.12)';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = st.top;
    ctx.fillRect(14, 14, w - 28, 168);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 56px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(st.title, w / 2, 100, w - 56);

    // 精致日漫圆徽主视觉
    ctx.fillStyle = st.accent;
    ctx.beginPath();
    ctx.arc(w / 2, 372, 128, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.stroke();

    if (st.kind === 'flower') {
      ctx.fillStyle = '#ff9bc3';
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.ellipse(w / 2 + Math.cos(a) * 48, 372 + Math.sin(a) * 48, 36, 22, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      ctx.arc(w / 2, 372, 20, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.kind === 'bowl') {
      ctx.fillStyle = '#fff9f0';
      ctx.beginPath();
      ctx.arc(w / 2, 376, 78, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#d94426';
      ctx.beginPath();
      ctx.ellipse(w / 2, 376, 74, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c4e28';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(w / 2 - 60, 326); ctx.lineTo(w / 2 + 86, 366); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w / 2 - 52, 310); ctx.lineTo(w / 2 + 90, 352); ctx.stroke();
    } else {
      ctx.fillStyle = st.top;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(w / 2 + 28, 392, 82, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 48px "PingFang SC", sans-serif';
      ctx.fillText(st.kind === 'cup' ? '豆花' : '骑行', w / 2, 374);
    }

    ctx.fillStyle = '#252d36';
    ctx.font = '800 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(st.sub, w / 2, 578, w - 56);
    ctx.fillStyle = st.top;
    ctx.font = '700 20px "Avenir Next", sans-serif';
    ctx.fillText(st.footer, w / 2, 646, w - 60);
  });
}

function getTrashLabelTex(kind) {
  return makeCanvasTex(`lz_trash_hq_${kind}`, 512, 256, (ctx, w, h) => {
    const map = {
      other: { bg: '#df6252', title: '其他垃圾', sub: 'OTHER WASTE', sym: '✕' },
      recycle: { bg: '#3e8ecc', title: '可回收物', sub: 'RECYCLABLE', sym: '♻' },
      bottle: { bg: '#45a26b', title: '瓶罐专用', sub: 'PET & CANS', sym: '◎' },
    };
    const c = map[kind] || map.other;
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = c.bg;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = c.bg;
    ctx.fillRect(16, 16, w - 32, 128);

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 62px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${c.sym} ${c.title}`, w / 2, 82);
    ctx.fillStyle = c.bg;
    ctx.font = '800 34px "Avenir Next", sans-serif';
    ctx.fillText(c.sub, w / 2, 194);
  });
}

function getSignTex(kind) {
  return makeCanvasTex(`lz_sign_${kind}`, 256, 256, (ctx, w, h) => {
    if (kind === 'stop') {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#d9383a';
      ctx.beginPath();
      ctx.moveTo(16, 22);
      ctx.lineTo(w - 16, 22);
      ctx.lineTo(w / 2, h - 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('停', w / 2, 98);
      ctx.font = '800 30px "Avenir Next", sans-serif';
      ctx.fillText('STOP', w / 2, 152);
    } else {
      ctx.fillStyle = '#2468b8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 12;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      // 白色三角形人行横道图标
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(w / 2, 36);
      ctx.lineTo(w - 36, h - 42);
      ctx.lineTo(36, h - 42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2468b8';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(66 + i * 34, h - 72, 20, 22);
      }
      ctx.beginPath();
      ctx.arc(w / 2, 108, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(w / 2 - 12, 128, 24, 42);
    }
  });
}

function getAsphaltCrosswalkTex() {
  return makeCanvasTex('lz_asphalt_patch', 256, 256, (ctx, w, h) => {
    const rand = mulberry32(101);
    ctx.fillStyle = '#5c6069';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(122,128,140,0.14)' : 'rgba(52,55,62,0.16)';
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 14 + rand() * 34, 10 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 2400; i++) {
      const v = Math.floor(68 + rand() * 52);
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.42)`;
      ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
    }
  }, [2, 2]);
}

function getTactileYellowTex() {
  return makeCanvasTex('lz_tactile_yellow', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f2c94c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4a62a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = '#ffe078';
    for (let x = 16; x < w; x += 28) {
      ctx.fillRect(x, 8, 12, h - 16);
    }
  }, [1, 14]);
}

// ============================================================================
// 1. 柳州精雕街角透视商铺（美宜佳 24H / 老柳州螺蛳粉 / 柳江冰渣豆花）
//    尺寸：W = 8.4m, D = 5.2m, H = 3.70m，底座 y = 0，主入口朝 +Z、侧转角落地窗朝 +X
// ============================================================================

export function createLiuzhouCornerShop(variant = 'mart', materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = `LiuzhouCornerShop_${variant}`;

  const W = 8.4;
  const D = 5.2;
  const H = 3.70;
  const wallT = 0.22;
  const halfW = W / 2; // 4.2
  const halfD = D / 2; // 2.6

  const wallHex = variant === 'luosifen' ? 0xf6ebd9 : variant === 'tongshui' ? 0xf3f7f1 : 0xf5efe3;
  const brickHex = variant === 'luosifen' ? 0xc99c7a : variant === 'tongshui' ? 0x8fb9a8 : 0xd8c3aa;
  const wallMat = M.toon(wallHex, { map: getConcreteTex('#f2ece0', 3, 2), gradient: 'soft4' });
  const plinthMat = M.toon(0xbab3a8, { map: getConcreteTex('#b8b1a6', 3, 1), gradient: 'crisp3' });
  const tileMat = M.glossy(0xffffff, { map: getTileWainscotTex(variant, 3, 2), roughness: 0.24, clearcoat: 0.72, clayHex: 0xe6e1d8 });
  const trimStoneMat = M.toon(0xeae3d6, { gradient: 'crisp3' });
  const roofMat = M.toon(0xaba9a4, { map: getConcreteTex('#a7a5a0', 3, 2), gradient: 'soft4' });
  const mullionMat = M.metal(0x525b66, { roughness: 0.30, metalness: 0.78 });
  const chromeMat = M.metal(0xdce4ec, { roughness: 0.18, metalness: 0.88 });
  const darkMetalMat = M.metal(0x3a414a, { roughness: 0.42, metalness: 0.74 });
  const brassMat = M.metal(0xd4ad5a, { roughness: 0.28, metalness: 0.82 });
  const glassMat = M.glass({ color: 0xdcf3ff, opacity: 0.20, roughness: 0.04, metalness: 0.06 });
  const woodMat = M.glossy(0xffffff, { map: getWoodGrainTex('#b98354', 2, 2), roughness: 0.36, clearcoat: 0.42, clayHex: 0xe6e0d4 });
  const woodDarkMat = M.glossy(0xffffff, { map: getWoodGrainTex('#8b5c38', 2, 2), roughness: 0.40, clearcoat: 0.35, clayHex: 0xdcd6ca });
  const floorMat = M.toon(0xffffff, { map: getStoreFloorTex(variant), gradient: 'soft4' });
  const ceilingMat = M.toon(0xfaf6ec, { gradient: 'soft4' });

  const fasciaTex = getShopFasciaTex(variant);
  const fasciaMat = M.emissiveSurface({
    color: 0xffffff,
    map: fasciaTex,
    emissive: 0xfff4d8,
    emissiveMap: fasciaTex,
    emissiveIntensity: 0.24,
    roughness: 0.30,
  });
  const menuTex = getMenuBoardTex(variant);
  const menuMat = M.emissiveSurface({
    color: 0xffffff,
    map: menuTex,
    emissive: 0xfff4dc,
    emissiveMap: menuTex,
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  const warmGlowMat = M.emissiveSurface({
    color: 0xfff8e6,
    emissive: 0xffe0a0,
    emissiveIntensity: 0.95,
    roughness: 0.20,
  });
  const coolerBackMat = M.emissiveSurface({
    color: 0xf4fbff,
    emissive: 0xdcf4ff,
    emissiveIntensity: 0.75,
    roughness: 0.28,
  });
  const lanternGlowMat = M.emissiveSurface({
    color: 0xfff3dc,
    emissive: 0xffcf7a,
    emissiveIntensity: 0.65,
    roughness: 0.26,
  });

  // 1.1 阶梯倒角石材台基 + 实心后墙(-Z)/西侧墙(-X) + 棋盘水磨石地坪 + 建筑转角线脚
  const baseSlab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.14, 0.08, D + 0.14), plinthMat);
  baseSlab.name = 'ShopBasePlinth';
  baseSlab.position.set(0, 0.04, 0);
  group.add(baseSlab);
  const baseBevel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.04, D + 0.06), trimStoneMat);
  baseBevel.name = 'ShopBaseMolding';
  baseBevel.position.set(0, 0.10, 0);
  group.add(baseBevel);

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 0.04, D - 0.14), floorMat);
  floorMesh.name = 'ShopTerrazzoFloor';
  floorMesh.position.set(0, 0.095, 0);
  skipOutline(floorMesh);
  group.add(floorMesh);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, wallT), wallMat);
  backWall.name = 'ShopBackWall';
  backWall.position.set(0, H / 2, -halfD + wallT / 2);
  group.add(backWall);

  const westWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, D), wallMat);
  westWall.name = 'ShopWestWall';
  westWall.position.set(-halfW + wallT / 2, H / 2, 0);
  group.add(westWall);

  // 外墙底部陶瓷护墙砖带 + 石材压条
  const westTile = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.96, D - 0.08), tileMat);
  westTile.position.set(-halfW - 0.015, 0.56, 0);
  group.add(westTile);
  const westTileCap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, D + 0.04), trimStoneMat);
  westTileCap.position.set(-halfW - 0.015, 1.06, 0);
  group.add(westTileCap);

  // 西墙外电表箱与镀锌线管
  const meterBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.32), M.toon(0xd8d5ce));
  meterBox.position.set(-halfW - 0.08, 1.55, -0.6);
  group.add(meterBox);
  const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.4, 10), darkMetalMat);
  conduit.position.set(-halfW - 0.04, 2.45, -0.6);
  group.add(conduit);

  // 1.2 前墙(+Z)左端釉面饰砖柱 + 顶部过梁 + 精雕倒角转角柱
  const leftPierW = 1.65;
  const frontLeftPier = new THREE.Mesh(new THREE.BoxGeometry(leftPierW, H, wallT), wallMat);
  frontLeftPier.position.set(-halfW + leftPierW / 2, H / 2, halfD - wallT / 2);
  group.add(frontLeftPier);

  const brickPanel = new THREE.Mesh(new THREE.BoxGeometry(leftPierW - 0.08, 2.52, 0.045), tileMat);
  brickPanel.name = 'FrontLeftTileWainscot';
  brickPanel.position.set(-halfW + leftPierW / 2, 1.32, halfD + 0.012);
  skipOutline(brickPanel);
  group.add(brickPanel);
  const leftPierCap = new THREE.Mesh(new THREE.BoxGeometry(leftPierW + 0.04, 0.06, 0.08), trimStoneMat);
  leftPierCap.position.set(-halfW + leftPierW / 2, 2.60, halfD + 0.02);
  group.add(leftPierCap);

  const lintelH = 0.82;
  const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(W, lintelH, wallT), wallMat);
  frontLintel.position.set(0, H - lintelH / 2, halfD - wallT / 2);
  group.add(frontLintel);

  const eastLintel = new THREE.Mesh(new THREE.BoxGeometry(wallT, lintelH, D), wallMat);
  eastLintel.position.set(halfW - wallT / 2, H - lintelH / 2, 0);
  group.add(eastLintel);

  const seCornerPier = new THREE.Mesh(new THREE.BoxGeometry(0.28, H, 0.28), trimStoneMat);
  seCornerPier.position.set(halfW - 0.13, H / 2, halfD - 0.13);
  group.add(seCornerPier);
  const swCornerPilaster = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 0.14), trimStoneMat);
  swCornerPilaster.position.set(-halfW + 0.04, H / 2, halfD - 0.04);
  group.add(swCornerPilaster);

  const neSolidPier = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, 1.45), wallMat);
  neSolidPier.position.set(halfW - wallT / 2, H / 2, -halfD + 0.725);
  group.add(neSolidPier);
  const neTile = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.52, 1.36), tileMat);
  neTile.position.set(halfW + 0.014, 1.32, -halfD + 0.725);
  skipOutline(neTile);
  group.add(neTile);

  // 1.3 落地玻璃幕墙段构建器（釉面砖台 + 倒角石材窗台板 + 铝合金竖挺/横挺 + 高透 AnimeGlass）
  const glassSheens = [];
  function addGlassBay(x1, z1, x2, z2, sillH, topH, mullionCount) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(-dz, dx);
    const bay = new THREE.Group();
    bay.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    bay.rotation.y = angle;

    const knee = new THREE.Mesh(new THREE.BoxGeometry(len, sillH, 0.18), tileMat);
    knee.position.y = sillH / 2;
    bay.add(knee);

    const sillCap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.06, 0.24), trimStoneMat);
    sillCap.position.y = sillH + 0.03;
    bay.add(sillCap);

    const glassH = topH - sillH;
    const glassMidY = sillH + glassH / 2;

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.065, 0.105), mullionMat);
    topRail.position.y = topH - 0.032;
    bay.add(topRail);

    const transom = new THREE.Mesh(new THREE.BoxGeometry(len, 0.048, 0.075), mullionMat);
    transom.position.y = topH - 0.46;
    bay.add(transom);

    for (let i = 0; i <= mullionCount; i++) {
      const mx = -len / 2 + (len / mullionCount) * i;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, glassH, 0.095), mullionMat);
      mullion.position.set(mx, glassMidY, 0);
      bay.add(mullion);
    }

    const pane = new THREE.Mesh(new THREE.BoxGeometry(len - 0.04, glassH - 0.06, 0.024), glassMat);
    pane.position.y = glassMidY;
    pane.userData.noCastShadow = true;
    skipOutline(pane);
    bay.add(pane);

    const sheen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, glassH * 0.9),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })
    );
    sheen.position.set(-len * 0.18, glassMidY, 0.024);
    sheen.rotation.z = -0.18;
    sheen.userData.noCastShadow = true;
    skipOutline(sheen);
    bay.add(sheen);
    glassSheens.push({ mesh: sheen, baseX: -len * 0.15, span: len * 0.25, phase: x1 + z1 });
    group.add(bay);
  }

  // 正面左落地窗 + 正面右落地窗 + 东侧全景落地窗
  addGlassBay(-2.55, halfD - 0.10, -0.55, halfD - 0.10, 0.42, 2.88, 2);
  addGlassBay(1.55, halfD - 0.10, 4.04, halfD - 0.10, 0.42, 2.88, 2);
  addGlassBay(halfW - 0.10, halfD - 0.24, halfW - 0.10, -halfD + 1.45, 0.42, 2.88, 3);

  // 1.4 自动感应双开玻璃推拉门（带拉丝不锈钢圆柱双面推拉把手与支座 + 防撞条 + 门口绿地垫）
  const doorGroup = new THREE.Group();
  doorGroup.name = 'ShopSlidingGlassDoor';
  doorGroup.position.set(0.5, 0, halfD - 0.10);

  const portalHeader = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.18, 0.18), mullionMat);
  portalHeader.position.set(0, 2.80, 0);
  doorGroup.add(portalHeader);

  const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.075, 0.095), darkMetalMat);
  sensor.position.set(0, 2.79, 0.11);
  doorGroup.add(sensor);

  const stripe1Mat = M.toon(variant === 'luosifen' ? 0xd9483b : 0x4ca682);
  const stripe2Mat = M.toon(variant === 'tongshui' ? 0xf29ab8 : 0xf28b66);
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.position.set(s * 0.54, 0, s * 0.018);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.065, 0.048), chromeMat);
    topBar.position.y = 2.30;
    leaf.add(topBar);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.048), chromeMat);
    botBar.position.y = 0.08;
    leaf.add(botBar);
    for (const sx of [-0.46, 0.46]) {
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.054, 2.33, 0.048), chromeMat);
      stile.position.set(sx, 1.165, 0);
      leaf.add(stile);
    }
    const leafGlass = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.12, 0.022), glassMat);
    leafGlass.position.y = 1.20;
    leafGlass.userData.noCastShadow = true;
    skipOutline(leafGlass);
    leaf.add(leafGlass);

    // 精雕立式双面门把手（内外侧圆管拉手 + 上下黄铜/不锈钢固定支座）
    const hx = -s * 0.36;
    for (const zSide of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.54, 12), brassMat);
      grip.position.set(hx, 1.15, zSide * 0.065);
      leaf.add(grip);
      for (const hy of [0.94, 1.36]) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), brassMat);
        cap.position.set(hx, hy + (hy > 1.15 ? 0.06 : -0.06), zSide * 0.065);
        leaf.add(cap);
        const standoff = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.055, 8), chromeMat);
        standoff.rotation.x = Math.PI / 2;
        standoff.position.set(hx, hy, zSide * 0.036);
        leaf.add(standoff);
      }
    }

    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.044, 0.026), stripe1Mat);
    s1.position.y = 1.14;
    skipOutline(s1);
    leaf.add(s1);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.022, 0.026), stripe2Mat);
    s2.position.y = 1.08;
    skipOutline(s2);
    leaf.add(s2);
    doorGroup.add(leaf);
  }
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.02, 0.20), chromeMat);
  threshold.position.set(0, 0.01, 0);
  skipOutline(threshold);
  doorGroup.add(threshold);
  group.add(doorGroup);

  // 门口防滑绿地垫
  const matGroup = new THREE.Group();
  matGroup.position.set(0.5, 0.012, halfD + 0.52);
  const matBorder = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.018, 0.92), M.toon(0x3a4048));
  matGroup.add(matBorder);
  const matCarpet = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.024, 0.78), M.toon(0x4b7765));
  matCarpet.position.y = 0.004;
  skipOutline(matCarpet);
  matGroup.add(matCarpet);
  group.add(matGroup);

  // 1.5 三色发光招牌灯箱（正面+东面环绕 + 金色包边框）+ 扇贝荷叶边雨棚 + 雕花斜撑托架 + 暖光吊灯笼
  const signH = 0.74;
  const signY = H - 0.34;

  const frontSignBox = new THREE.Mesh(new THREE.BoxGeometry(W + 0.20, signH, 0.22), wallMat);
  frontSignBox.position.set(0, signY, halfD + 0.10);
  group.add(frontSignBox);
  const frontSignTrimTop = new THREE.Mesh(new THREE.BoxGeometry(W + 0.26, 0.045, 0.26), brassMat);
  frontSignTrimTop.position.set(0, signY + signH / 2 + 0.02, halfD + 0.11);
  group.add(frontSignTrimTop);
  const frontSignFace = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.12, signH - 0.04), fasciaMat);
  frontSignFace.position.set(0, signY, halfD + 0.214);
  skipOutline(frontSignFace);
  group.add(frontSignFace);

  const eastSignBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, signH, D + 0.20), wallMat);
  eastSignBox.position.set(halfW + 0.10, signY, 0);
  group.add(eastSignBox);
  const eastSignTrimTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, D + 0.26), brassMat);
  eastSignTrimTop.position.set(halfW + 0.11, signY + signH / 2 + 0.02, 0);
  group.add(eastSignTrimTop);
  const eastSignFace = new THREE.Mesh(new THREE.PlaneGeometry(D + 0.12, signH - 0.04), fasciaMat);
  eastSignFace.position.set(halfW + 0.214, signY, 0);
  eastSignFace.rotation.y = Math.PI / 2;
  skipOutline(eastSignFace);
  group.add(eastSignFace);

  // 入口悬挑雨棚 + 扇贝波浪荷叶檐口 + 精雕金属斜撑托架 + 筒灯
  const canopyD = 1.14;
  const canopyY = 2.88;
  const canopyFrame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.22, 0.085, canopyD), mullionMat);
  canopyFrame.position.set(0, canopyY, halfD + canopyD / 2);
  canopyFrame.rotation.x = 0.07;
  group.add(canopyFrame);

  const awningPanel = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.10, 0.032, canopyD - 0.14),
    M.glass({ color: 0xcbe9ff, opacity: 0.42, roughness: 0.12 })
  );
  awningPanel.position.set(0, canopyY + 0.032, halfD + canopyD / 2);
  awningPanel.rotation.x = 0.07;
  awningPanel.userData.noCastShadow = true;
  skipOutline(awningPanel);
  group.add(awningPanel);

  // 16 片交错扇贝波浪荷叶边檐帘（独立建模，日式糖水铺标志浪漫细节）
  const scallopA = M.toon(variant === 'luosifen' ? 0xc93f2e : variant === 'tongshui' ? 0x3a8c76 : 0x35966e);
  const scallopB = M.toon(variant === 'tongshui' ? 0xf7b9cf : 0xf9f3e6);
  const scallopCount = 16;
  const scallopStep = (W + 0.12) / scallopCount;
  const scallopShape = new THREE.Shape();
  const sw = scallopStep * 0.49;
  scallopShape.moveTo(-sw, 0.14);
  scallopShape.lineTo(sw, 0.14);
  scallopShape.lineTo(sw, 0.0);
  scallopShape.absarc(0, 0.0, sw, 0, Math.PI, true);
  scallopShape.closePath();
  const scallopGeo = new THREE.ExtrudeGeometry(scallopShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 10,
  });
  for (let i = 0; i < scallopCount; i++) {
    const sx = -(W + 0.12) / 2 + (i + 0.5) * scallopStep;
    const tab = new THREE.Mesh(scallopGeo, i % 2 === 0 ? scallopA : scallopB);
    tab.name = `AwningScallop_${i}`;
    tab.position.set(sx, canopyY - 0.20, halfD + canopyD - 0.03);
    group.add(tab);
  }

  // 4 组精雕三角墙面斜撑托架 + 顶部拉杆 + 暖光筒灯
  for (const rx of [-3.3, -1.1, 1.1, 3.3]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.98, 8), darkMetalMat);
    rod.position.set(rx, canopyY + 0.34, halfD + canopyD * 0.45);
    rod.rotation.x = 0.82;
    group.add(rod);

    // 底部斜撑弯弧托架
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.86), darkMetalMat);
    brace.position.set(rx, canopyY - 0.24, halfD + 0.38);
    brace.rotation.x = -0.46;
    group.add(brace);
    const wallPlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.035), darkMetalMat);
    wallPlate.position.set(rx, canopyY - 0.22, halfD + 0.02);
    group.add(wallPlate);

    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.035, 12), darkMetalMat);
    lampHousing.position.set(rx, canopyY - 0.04, halfD + 0.46);
    group.add(lampHousing);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 12), warmGlowMat);
    lamp.position.set(rx, canopyY - 0.06, halfD + 0.46);
    skipOutline(lamp);
    group.add(lamp);
  }

  // 门廊两侧一对温暖日式发光灯笼
  for (const lx of [-0.72, 1.72]) {
    const lg = new THREE.Group();
    lg.name = lx < 0 ? 'EntranceLanternLeft' : 'EntranceLanternRight';
    lg.position.set(lx, canopyY - 0.08, halfD + 0.78);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), darkMetalMat);
    cord.position.y = -0.12;
    lg.add(cord);
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.04, 14), darkMetalMat);
    capT.position.y = -0.25;
    lg.add(capT);
    const body = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), lanternGlowMat));
    body.scale.set(0.95, 1.25, 0.95);
    body.position.y = -0.42;
    lg.add(body);
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.065, 0.035, 14), darkMetalMat);
    capB.position.y = -0.60;
    lg.add(capB);
    group.add(lg);
  }

  // 1.6 屋顶女儿墙 + 阶梯檐口线脚 + 金属压顶 + 空调外机/排风管/风帽/检修口
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(W, 0.18, D), roofMat);
  roofSlab.position.set(0, H - 0.09, 0);
  group.add(roofSlab);

  const pH = 0.36;
  const pT = 0.22;
  const copingMat = M.metal(0xc4c9cf, { roughness: 0.32, metalness: 0.68 });
  const pF = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, pH, pT), wallMat);
  pF.position.set(0, H + pH / 2, halfD - pT / 2);
  group.add(pF);
  const pB = pF.clone();
  pB.position.z = -halfD + pT / 2;
  group.add(pB);
  const pL = new THREE.Mesh(new THREE.BoxGeometry(pT, pH, D - pT * 2), wallMat);
  pL.position.set(-halfW + pT / 2, H + pH / 2, 0);
  group.add(pL);
  const pR = pL.clone();
  pR.position.x = halfW - pT / 2;
  group.add(pR);

  const capF = new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.05, pT + 0.08), copingMat);
  capF.position.set(0, H + pH + 0.025, halfD - pT / 2);
  group.add(capF);
  const capB = capF.clone();
  capB.position.z = -halfD + pT / 2;
  group.add(capB);
  const capL = new THREE.Mesh(new THREE.BoxGeometry(pT + 0.08, 0.05, D + 0.12), copingMat);
  capL.position.set(-halfW + pT / 2, H + pH + 0.025, 0);
  group.add(capL);
  const capR = capL.clone();
  capR.position.x = halfW - pT / 2;
  group.add(capR);

  // 屋顶设备（HVAC 机组 + 排风管 + 雨帽 + 检修门）
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.68, 1.05), M.toon(0xd5d9de));
  hvac.position.set(-2.2, H + 0.34, -0.9);
  group.add(hvac);
  const hvacFan = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16), darkMetalMat);
  hvacFan.position.set(-2.2, H + 0.70, -0.9);
  group.add(hvacFan);
  const duct = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 0.34), copingMat);
  duct.position.set(-0.5, H + 0.20, -1.1);
  group.add(duct);
  const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.62, 12), copingMat);
  exPipe.position.set(0.6, H + 0.31, -1.1);
  group.add(exPipe);
  const exHat = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.15, 12), copingMat);
  exHat.position.set(0.6, H + 0.68, -1.1);
  group.add(exHat);
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.20, 0.88), M.toon(0xc8ccd0));
  hatch.position.set(2.4, H + 0.10, -1.0);
  group.add(hatch);

  // =========================================================================
  // 1.7 透过双面大面积落地窗完整可见的暖光精雕室内（背光菜单板 + 原木格栅吧台 + 热气瓷碗）
  // =========================================================================
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 0.04, D - 0.3), ceilingMat);
  ceiling.position.set(0, 3.18, 0);
  group.add(ceiling);
  for (const lz of [-1.2, 0.1, 1.3]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.04, 0.16), warmGlowMat);
    strip.position.set(0, 3.14, lz);
    skipOutline(strip);
    group.add(strip);
  }

  // 后墙实木框背光菜单板（512×512 高清菜牌，透过门窗清晰可读）
  const menuGroup = new THREE.Group();
  menuGroup.name = 'InteriorMenuBoard';
  menuGroup.position.set(-2.35, 2.24, -halfD + 0.28);
  const menuFrame = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.12, 0.06), woodDarkMat);
  menuGroup.add(menuFrame);
  const menuFace = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(1.56, 1.00), menuMat));
  menuFace.position.z = 0.034;
  menuGroup.add(menuFace);
  group.add(menuGroup);

  // 后墙四门发光玻璃饮料冷柜（满排精雕曲线瓶罐！）
  const cooler = new THREE.Group();
  cooler.name = 'InteriorBeverageCooler';
  cooler.position.set(1.15, 0.11, -halfD + 0.56);
  const cW = 3.2;
  const cH = 2.15;
  const cD = 0.62;
  const cFrameMat = M.toon(0xeef1f5);
  const cBack = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, 0.07), coolerBackMat);
  cBack.position.set(0, cH / 2, -cD / 2 + 0.04);
  skipOutline(cBack);
  cooler.add(cBack);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.07, cH, cD), cFrameMat);
    side.position.set(s * (cW / 2 - 0.035), cH / 2, 0);
    cooler.add(side);
  }
  const cTop = new THREE.Mesh(new THREE.BoxGeometry(cW, 0.14, cD), cFrameMat);
  cTop.position.set(0, cH - 0.07, 0);
  cooler.add(cTop);
  const drinkColors = [0x4ca662, 0x52a8e3, 0xe35448, 0xf4a83a, 0xf59ab4, 0xfff3c8, 0x8cc768, 0x9c6dc9];
  const drinkMats = drinkColors.map((hex) => M.glossy(hex, { roughness: 0.18, clearcoat: 0.9 }));
  const bottleLathePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.032, 0.0),
    new THREE.Vector2(0.034, 0.025),
    new THREE.Vector2(0.033, 0.115),
    new THREE.Vector2(0.017, 0.155),
    new THREE.Vector2(0.016, 0.185),
    new THREE.Vector2(0.0, 0.185),
  ];
  const bottleGeo = new THREE.LatheGeometry(bottleLathePts, 10);
  for (let tier = 0; tier < 4; tier++) {
    const ty = 0.34 + tier * 0.42;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(cW - 0.16, 0.025, cD - 0.12), chromeMat);
    shelf.position.set(0, ty, 0);
    skipOutline(shelf);
    cooler.add(shelf);
    for (let bx = -1.35; bx <= 1.35; bx += 0.24) {
      const dm = drinkMats[Math.abs(Math.round(bx * 10) + tier * 3) % drinkMats.length];
      const b = new THREE.Mesh(bottleGeo, dm);
      b.position.set(bx, ty + 0.012, 0.04);
      skipOutline(b);
      cooler.add(b);
    }
  }
  for (let d = 0; d < 4; d++) {
    const dx = -cW / 2 + 0.4 + d * 0.8;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.48, 0.04), chromeMat);
    handle.position.set(dx + 0.30, 1.18, cD / 2 + 0.02);
    skipOutline(handle);
    cooler.add(handle);
  }
  const cGlass = new THREE.Mesh(new THREE.BoxGeometry(cW - 0.14, cH - 0.24, 0.02), glassMat);
  cGlass.position.set(0, cH / 2, cD / 2 - 0.01);
  cGlass.userData.noCastShadow = true;
  skipOutline(cGlass);
  cooler.add(cGlass);
  group.add(cooler);

  // L 形原木格栅收银吧台（双 POS 机 + 玻璃甜品/热食柜 + 装饰木格栅）
  const counter = new THREE.Group();
  counter.name = 'InteriorWoodCounter';
  counter.position.set(-2.35, 0.11, -0.85);
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.92, 0.72), woodMat);
  cBody.position.set(0, 0.46, 0);
  counter.add(cBody);
  // 吧台正面 12 道竖向原木饰条
  for (let s = -5; s <= 5; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.84, 0.025), woodDarkMat);
    slat.position.set(s * 0.20, 0.46, 0.37);
    counter.add(slat);
  }
  const cTopSlab = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.065, 0.84), M.glossy(0xfaf5eb, { roughness: 0.22, clearcoat: 0.6 }));
  cTopSlab.position.set(0, 0.955, 0);
  counter.add(cTopSlab);
  const cReturn = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 1.35), woodMat);
  cReturn.position.set(-0.92, 0.46, 0.82);
  counter.add(cReturn);

  for (const px of [-0.55, 0.18]) {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), darkMetalMat);
    stand.position.set(px, 1.09, 0);
    counter.add(stand);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.04), darkMetalMat);
    screen.position.set(px, 1.25, 0);
    screen.rotation.x = -0.22;
    counter.add(screen);
  }
  const hotCase = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.44, 0.46), glassMat);
  hotCase.position.set(0.85, 1.20, 0.02);
  hotCase.userData.noCastShadow = true;
  skipOutline(hotCase);
  counter.add(hotCase);
  const hotTray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.38), warmGlowMat);
  hotTray.position.set(0.85, 1.02, 0.02);
  skipOutline(hotTray);
  counter.add(hotTray);
  group.add(counter);

  // 中岛室内陈设（便利店为双排满载商品货架；粉馆/糖水铺为精雕原木餐桌+方凳+旋削陶瓷豆花碗与袅袅热气！）
  const steamWisps = [];
  if (variant === 'mart') {
    const shelfMat = M.toon(0xf4f0e8);
    const pkgPalette = [0xee6858, 0xf4c446, 0x52a878, 0x589ce0, 0xf296b4, 0x9b74c8];
    const pkgMats = pkgPalette.map((c) => M.toon(c));
    for (const sx of [-0.15, 1.85]) {
      const gondola = new THREE.Group();
      gondola.position.set(sx, 0.11, 0.65);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.48, 0.08), shelfMat);
      spine.position.y = 0.74;
      gondola.add(spine);
      for (let t = 0; t < 4; t++) {
        const ty = 0.18 + t * 0.36;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.03, 0.62), shelfMat);
        deck.position.y = ty;
        gondola.add(deck);
        for (let bx = -0.62; bx <= 0.62; bx += 0.25) {
          for (const bz of [-0.16, 0.16]) {
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(0.18, 0.18 + ((t + Math.round(bx * 4)) % 2) * 0.05, 0.16),
              pkgMats[Math.abs(Math.round(bx * 10) + t * 2) % pkgMats.length]
            );
            box.position.set(bx, ty + 0.11, bz);
            skipOutline(box);
            gondola.add(box);
          }
        }
      }
      group.add(gondola);
    }
    const magRack = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.36), woodMat);
    magRack.position.set(2.85, 0.64, halfD - 0.42);
    group.add(magRack);
  } else {
    // 旋削高脚陶瓷碗（LatheGeometry 20 边曲线碗身，绝非柱体凑数）+ 料碟 + 木勺 + 袅袅热气
    const ceramicMat = M.glossy(0xfffaf2, { roughness: 0.14, clearcoat: 0.95, clayHex: 0xf4f1ea });
    const brothMat = M.glossy(variant === 'luosifen' ? 0xd94426 : 0xf7ecd4, { roughness: 0.18, clearcoat: 0.85, clayHex: 0xe6e0d6 });
    const toppingAMat = M.toon(variant === 'luosifen' ? 0xeaa238 : 0x9b5a34); // 炸腐竹 / 红糖桂花
    const toppingBMat = M.toon(variant === 'luosifen' ? 0x5aa656 : 0xf2a4be); // 青菜 / 芋圆桃胶
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const bowlProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.062, 0.0),
      new THREE.Vector2(0.066, 0.014),
      new THREE.Vector2(0.095, 0.044),
      new THREE.Vector2(0.118, 0.088),
      new THREE.Vector2(0.122, 0.096),
      new THREE.Vector2(0.110, 0.096),
      new THREE.Vector2(0.086, 0.048),
      new THREE.Vector2(0.052, 0.018),
      new THREE.Vector2(0.0, 0.018),
    ];
    const bowlGeo = new THREE.LatheGeometry(bowlProfile, 20);
    const wispGeo = new THREE.PlaneGeometry(0.09, 0.24);

    for (const [tx, tz] of [[-0.25, 0.85], [1.95, 0.85], [2.45, -0.55]]) {
      const tbl = new THREE.Group();
      tbl.name = 'InteriorDiningTable';
      tbl.position.set(tx, 0.11, tz);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.055, 0.80), woodMat);
      top.position.y = 0.74;
      tbl.add(top);
      const apron = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.68), woodDarkMat);
      apron.position.y = 0.685;
      tbl.add(apron);
      for (const lx of [-0.48, 0.48]) {
        for (const lz of [-0.30, 0.30]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.020, 0.72, 10), darkMetalMat);
          leg.position.set(lx, 0.36, lz);
          tbl.add(leg);
        }
      }
      for (const sz of [-0.56, 0.56]) {
        for (const sx of [-0.28, 0.28]) {
          const stoolSeat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.34), woodMat);
          stoolSeat.position.set(sx, 0.44, sz);
          tbl.add(stoolSeat);
          for (const slx of [-0.12, 0.12]) {
            for (const slz of [-0.12, 0.12]) {
              const sLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.43, 8), woodDarkMat);
              sLeg.position.set(sx + slx, 0.215, sz + slz);
              tbl.add(sLeg);
            }
          }
        }
      }
      // 桌面上 2 碗热腾腾精雕豆花/螺蛳粉 + 小瓷勺/木筷 + 升腾热气
      for (const bx of [-0.26, 0.26]) {
        const bowl = new THREE.Mesh(bowlGeo, ceramicMat);
        bowl.position.set(bx, 0.768, 0);
        skipOutline(bowl);
        tbl.add(bowl);
        const soup = new THREE.Mesh(new THREE.CircleGeometry(0.104, 16), brothMat);
        soup.rotation.x = -Math.PI / 2;
        soup.position.set(bx, 0.842, 0);
        skipOutline(soup);
        tbl.add(soup);
        // 豆花配料颗粒（红糖桂花/芋圆或腐竹青菜）
        for (let t = 0; t < 4; t++) {
          const ta = (t * Math.PI) / 2 + 0.4;
          const topBall = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), t % 2 === 0 ? toppingAMat : toppingBMat));
          topBall.scale.set(1.2, 0.55, 1.0);
          topBall.position.set(bx + Math.cos(ta) * 0.042, 0.848, Math.sin(ta) * 0.042);
          tbl.add(topBall);
        }
        // 斜搭碗沿的小木勺/筷子
        const spoon = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 0.18, 6), woodDarkMat));
        spoon.position.set(bx + 0.07, 0.86, 0.03);
        spoon.rotation.z = -1.05;
        tbl.add(spoon);
        // 柔和上升蒸汽丝
        const wisp = skipOutline(new THREE.Mesh(wispGeo, steamMat));
        wisp.position.set(bx, 0.99, 0);
        wisp.userData.noCastShadow = true;
        tbl.add(wisp);
        steamWisps.push({ mesh: wisp, baseY: 0.98, phase: tx * 1.7 + bx * 5.2 + tz });
      }
      group.add(tbl);
    }
  }

  // 春日海报警示灯箱（室内靠西墙，512×720 高清海报，B键自动纯白）
  const posterBox = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 1.08),
    M.poster(getPosterTex(variant === 'luosifen' ? 1 : variant === 'tongshui' ? 2 : 0))
  );
  posterBox.position.set(-halfW + 0.26, 1.72, 0.9);
  posterBox.rotation.y = Math.PI / 2;
  skipOutline(posterBox);
  group.add(posterBox);

  // 室内柔暖 PointLight（日落/夜晚增亮，晴昼微亮勾出透视暖意）
  // 不再挂真实 PointLight（会触发全城着色器重编译且被夜间月光重塑扭曲），改为城市灯光场锚点：
  // 由 CityLightField 统一选取最近灯源注入着色器，光从玻璃橱窗向外洒到广场上。
  const interiorLight = { position: new THREE.Vector3(0.2, 2.75, 0.2), radius: 12.5, color: 0xffd9a0, intensity: 0.35 };
  group.userData.lightAnchors = [interiorLight];

  function setTimeOfDay(tod) {
    const nf = normalizeNightFactor(tod);
    fasciaMat.userData.setTargetEmissive?.(0.24 + nf * 1.05);
    menuMat.userData.setTargetEmissive?.(0.42 + nf * 0.95);
    warmGlowMat.userData.setTargetEmissive?.(0.85 + nf * 1.15);
    coolerBackMat.userData.setTargetEmissive?.(0.65 + nf * 0.75);
    lanternGlowMat.userData.setTargetEmissive?.(0.55 + nf * 1.35);
    interiorLight.intensity = 0.35 + nf * 1.15;
  }

  function update(dt, elapsed = 0) {
    for (let i = 0; i < glassSheens.length; i++) {
      const s = glassSheens[i];
      s.mesh.position.x = s.baseX + Math.sin(elapsed * 0.45 + s.phase) * s.span * 0.35;
    }
    for (let i = 0; i < steamWisps.length; i++) {
      const sw = steamWisps[i];
      const cyc = ((elapsed * 0.48 + sw.phase) % 1 + 1) % 1;
      sw.mesh.position.y = sw.baseY + cyc * 0.16;
      sw.mesh.rotation.y = elapsed * 0.6 + sw.phase;
    }
  }

  enableShadows(group, true, true);
  // 严格禁止对街角主力商铺做粗暴网格合并：保留全部独立建筑构件与精细材质！
  group.userData.setTimeOfDay = setTimeOfDay;
  group.userData.update = update;
  group.userData.footprint = { width: W, depth: D, height: H };
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 2. 精雕透视自动贩卖机（3 层 × 8 独立建模瓶罐 + 高透玻璃门 + 发光按键 + 投币/取货口）
//    正面朝 +Z，脚底 y = 0
// ============================================================================

export function createDetailedVendingMachine(variant = 'drink', materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = `DetailedVendingMachine_${variant}`;

  const W = 1.18;
  const H = 1.88;
  const D = 0.72;

  const accentHex =
    variant === 'tea' || variant === 'tongshui'
      ? 0x4ca67a
      : variant === 'coffee' || variant === 'luosifen'
        ? 0x3b649c
        : 0xe35d52;
  const bodyWhiteMat = M.glossy(0xf7f5f0, { roughness: 0.22, clearcoat: 0.88, clayHex: 0xf0ede6 });
  const bodyAccentMat = M.glossy(accentHex, { roughness: 0.22, clearcoat: 0.92, clayHex: 0xe3dfd6 });
  const darkMetalMat = M.metal(0x3a4048, { roughness: 0.40, metalness: 0.78 });
  const silverMat = M.metal(0xdce4ec, { roughness: 0.20, metalness: 0.88 });
  const glassMat = M.glass({ color: 0xe6f7ff, opacity: 0.16, roughness: 0.04, metalness: 0.08 });
  const showcaseBackMat = M.emissiveSurface({
    color: 0xf4f9ff,
    emissive: 0xdff2ff,
    emissiveIntensity: 0.48,
    roughness: 0.30,
  });
  const coldBlueMat = M.toon(0x3894e0);
  const hotRedMat = M.toon(0xe34c44);
  const btnGlowMat = M.emissiveSurface({
    color: 0xffffff,
    emissive: 0xc2ecff,
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });
  const ledScreenMat = M.emissiveSurface({
    color: 0x16241b,
    emissive: 0x4cff88,
    emissiveIntensity: 1.0,
    roughness: 0.20,
  });
  const brandPlaqueMat = M.poster(getVendingBrandTex(variant), { roughness: 0.30 });

  // 4 只调节脚垫
  for (const fx of [-W / 2 + 0.10, W / 2 - 0.10]) {
    for (const fz of [-D / 2 + 0.10, D / 2 - 0.10]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.05, 8), darkMetalMat);
      foot.position.set(fx, 0.025, fz);
      group.add(foot);
    }
  }

  // 后箱体 + 下部撞色裙板 + 金属踢脚线
  const backCabinet = new THREE.Mesh(new THREE.BoxGeometry(W, H - 0.05, D - 0.24), bodyWhiteMat);
  backCabinet.position.set(0, 0.05 + (H - 0.05) / 2, -0.12);
  group.add(backCabinet);

  const lowerFront = new THREE.Mesh(new THREE.BoxGeometry(W, 0.85, 0.24), bodyAccentMat);
  lowerFront.position.set(0, 0.475, D / 2 - 0.12);
  group.add(lowerFront);

  const kickplate = new THREE.Mesh(new THREE.BoxGeometry(W + 0.01, 0.11, 0.25), darkMetalMat);
  kickplate.position.set(0, 0.105, D / 2 - 0.12);
  group.add(kickplate);

  // 上部展示橱窗侧框与顶帽
  const bayBot = 0.90;
  const bayTop = 1.78;
  const bayH = bayTop - bayBot;
  const bayMid = (bayBot + bayTop) / 2;

  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.07, H - bayBot, 0.24), bodyAccentMat);
    cheek.position.set(s * (W / 2 - 0.035), bayBot + (H - bayBot) / 2, D / 2 - 0.12);
    group.add(cheek);
  }
  const topHeader = new THREE.Mesh(new THREE.BoxGeometry(W, H - bayTop, 0.24), bodyAccentMat);
  topHeader.position.set(0, bayTop + (H - bayTop) / 2, D / 2 - 0.12);
  group.add(topHeader);

  const bayBack = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, bayH, 0.025), showcaseBackMat);
  bayBack.position.set(0, bayMid, D / 2 - 0.23);
  skipOutline(bayBack);
  group.add(bayBack);

  // 3 层满排 24 瓶独立建模饮料（听装咖啡/PET 茶饮/果汁）+ 红热蓝冷价签 + 发光选品键
  const tierYs = [0.97, 1.24, 1.51];
  const catalog = [
    [
      { kind: 'can', color: 0x5c3e30, label: 0xe6c896, hot: true },
      { kind: 'can', color: 0x3b6cb5, label: 0xffffff, hot: true },
      { kind: 'can', color: 0xd99f3c, label: 0xfff3c4, hot: true },
      { kind: 'can', color: 0xc95248, label: 0xffe4df, hot: true },
      { kind: 'can', color: 0x4b9963, label: 0xe8faed, hot: false },
      { kind: 'can', color: 0x54a2de, label: 0xe6f5ff, hot: false },
      { kind: 'can', color: 0xef8fa8, label: 0xfff0f5, hot: false },
      { kind: 'can', color: 0xe8943e, label: 0xfff2e0, hot: false },
    ],
    [
      { kind: 'pet', color: 0x4ca662, label: 0x266335, hot: false },
      { kind: 'pet', color: 0x4ca662, label: 0x266335, hot: false },
      { kind: 'pet', color: 0x52a8e3, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0xd93f3b, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0xf4a238, label: 0xfff0c8, hot: false },
      { kind: 'pet', color: 0xf59ab4, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0x8cc768, label: 0x3a6e28, hot: false },
      { kind: 'pet', color: 0xd8a86e, label: 0x5e3818, hot: false },
    ],
    [
      { kind: 'pet', color: 0x62b4e8, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0x62b4e8, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0x52a65c, label: 0xe6f8e2, hot: false },
      { kind: 'pet', color: 0x9c6dc9, label: 0xf6ebff, hot: false },
      { kind: 'pet', color: 0xf5c845, label: 0x6b4510, hot: false },
      { kind: 'pet', color: 0xeb6452, label: 0xffffff, hot: false },
      { kind: 'pet', color: 0xf293b0, label: 0xffeef4, hot: false },
      { kind: 'pet', color: 0x4c95cf, label: 0xdff2ff, hot: false },
    ],
  ];

  const capWhiteMat = M.glossy(0xf8f8f6, { roughness: 0.22, clearcoat: 0.8 });
  const canGeo = new THREE.CylinderGeometry(0.031, 0.031, 0.132, 12);
  const canLblGeo = new THREE.CylinderGeometry(0.0325, 0.0325, 0.058, 12);
  const petProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.032, 0.0),
    new THREE.Vector2(0.034, 0.018),
    new THREE.Vector2(0.033, 0.118),
    new THREE.Vector2(0.022, 0.152),
    new THREE.Vector2(0.015, 0.172),
    new THREE.Vector2(0.015, 0.190),
    new THREE.Vector2(0.0, 0.190),
  ];
  const petGeo = new THREE.LatheGeometry(petProfile, 12);
  const petLblGeo = new THREE.CylinderGeometry(0.0348, 0.0348, 0.068, 12);
  const petCapGeo = new THREE.CylinderGeometry(0.0165, 0.0165, 0.022, 10);

  tierYs.forEach((ty, tIdx) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 0.018, 0.17), silverMat);
    shelf.position.set(0, ty, D / 2 - 0.145);
    skipOutline(shelf);
    group.add(shelf);

    const row = catalog[tIdx];
    const startX = -(W - 0.28) / 2;
    const stepX = (W - 0.28) / (row.length - 1);
    const itemZ = D / 2 - 0.145;
    const barZ = D / 2 - 0.072;

    row.forEach((item, cIdx) => {
      const dx = startX + cIdx * stepX;
      const bMat = M.glossy(item.color, { roughness: 0.16, clearcoat: 0.95 });
      const lMat = M.toon(item.label);

      if (item.kind === 'can') {
        const can = new THREE.Mesh(canGeo, bMat);
        can.position.set(dx, ty + 0.068, itemZ);
        skipOutline(can);
        group.add(can);
        const band = new THREE.Mesh(canLblGeo, lMat);
        band.position.set(dx, ty + 0.068, itemZ);
        skipOutline(band);
        group.add(band);
      } else {
        const bottle = new THREE.Mesh(petGeo, bMat);
        bottle.position.set(dx, ty + 0.008, itemZ);
        skipOutline(bottle);
        group.add(bottle);
        const band = new THREE.Mesh(petLblGeo, lMat);
        band.position.set(dx, ty + 0.082, itemZ);
        skipOutline(band);
        group.add(band);
        const cap = new THREE.Mesh(petCapGeo, capWhiteMat);
        cap.position.set(dx, ty + 0.198, itemZ);
        skipOutline(cap);
        group.add(cap);
      }

      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.012), item.hot ? hotRedMat : coldBlueMat);
      tag.position.set(dx, ty - 0.015, barZ);
      skipOutline(tag);
      group.add(tag);

      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.018), btnGlowMat);
      btn.position.set(dx, ty - 0.042, barZ + 0.004);
      skipOutline(btn);
      group.add(btn);
    });
  });

  // 高透玻璃展示门 + 拉丝铝框
  const doorZ = D / 2 - 0.015;
  const fT = 0.032;
  const gW = W - 0.14;
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(gW + 0.02, fT, 0.034), silverMat);
  fTop.position.set(0, bayTop - fT / 2, doorZ);
  group.add(fTop);
  const fBot = fTop.clone();
  fBot.position.y = bayBot + fT / 2;
  group.add(fBot);
  for (const s of [-1, 1]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(fT, bayH, 0.034), silverMat);
    st.position.set(s * (gW / 2 - fT / 2 + 0.01), bayMid, doorZ);
    group.add(st);
  }
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(gW - fT * 2 + 0.02, bayH - fT * 2 + 0.02, 0.014), glassMat);
  frontGlass.position.set(0, bayMid, doorZ);
  frontGlass.userData.noCastShadow = true;
  skipOutline(frontGlass);
  group.add(frontGlass);

  // 投币/纸币/LED 价显模块 + 512×256 品牌面板 + 倒角取货口
  const payPanel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.032), darkMetalMat);
  payPanel.position.set(0.34, 0.68, D / 2 + 0.012);
  group.add(payPanel);
  const ledScreen = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.046, 0.012), ledScreenMat);
  ledScreen.position.set(0.38, 0.78, D / 2 + 0.03);
  skipOutline(ledScreen);
  group.add(ledScreen);
  const coinSlot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 12), silverMat);
  coinSlot.rotation.x = Math.PI / 2;
  coinSlot.position.set(0.26, 0.77, D / 2 + 0.028);
  skipOutline(coinSlot);
  group.add(coinSlot);
  const billSlot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.048, 0.02), silverMat);
  billSlot.position.set(0.35, 0.67, D / 2 + 0.028);
  skipOutline(billSlot);
  group.add(billSlot);
  const coinCup = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.025), silverMat);
  coinCup.position.set(0.28, 0.56, D / 2 + 0.024);
  skipOutline(coinCup);
  group.add(coinCup);

  const brandPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.27, 0.018), bodyWhiteMat);
  brandPlaque.position.set(-0.20, 0.68, D / 2 + 0.008);
  group.add(brandPlaque);
  const brandFace = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.25), brandPlaqueMat));
  brandFace.position.set(-0.20, 0.68, D / 2 + 0.019);
  group.add(brandFace);

  // 顶冠发光横条 + 侧边圆角装饰柱
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.045, D + 0.02), silverMat);
  topTrim.position.set(0, H + 0.022, 0);
  group.add(topTrim);

  const chuteFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.24, 0.06), darkMetalMat);
  chuteFrame.position.set(0, 0.30, D / 2 - 0.01);
  group.add(chuteFrame);
  const chuteFlap = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.17, 0.016),
    M.glass({ color: 0x3b424c, opacity: 0.48 })
  );
  chuteFlap.position.set(0, 0.30, D / 2 + 0.015);
  chuteFlap.rotation.x = -0.08;
  chuteFlap.userData.noCastShadow = true;
  skipOutline(chuteFlap);
  group.add(chuteFlap);
  const chuteLip = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.024, 0.026), silverMat);
  chuteLip.position.set(0, 0.22, D / 2 + 0.024);
  group.add(chuteLip);

  group.userData.setTimeOfDay = (tod) => {
    const nf = normalizeNightFactor(tod);
    showcaseBackMat.userData.setTargetEmissive?.(0.45 + nf * 1.15);
    btnGlowMat.userData.setTargetEmissive?.(0.50 + nf * 1.05);
    ledScreenMat.userData.setTargetEmissive?.(0.95 + nf * 0.85);
  };
  enableShadows(group, true, true);
  // 禁止粗暴合并，保留全部 24 瓶独立饮品与透明展示结构！
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 3. 高精度多部件辐条通勤单车 + 金属轮架停放区（3–4 辆多色涂装）
// ============================================================================

function buildDetailedBicycle(M, frameColor = 0x5ca996, kickstandTilt = 0.07) {
  const group = new THREE.Group();
  const bike = new THREE.Group();
  bike.rotation.x = kickstandTilt;
  group.add(bike);

  const frameMat = M.toon(frameColor, { gradient: 'crisp3' });
  const tireMat = M.toon(0x30343a, { gradient: 'crisp3' });
  const chromeMat = M.metal(0xdbe2ea, { roughness: 0.2, metalness: 0.88 });
  const saddleMat = M.toon(0x82563a, { gradient: 'crisp3' });
  const basketMat = M.metal(0x454b54, { roughness: 0.4, metalness: 0.68 });
  const reflMat = M.toon(0xda3632, { gradient: 'crisp3' });

  const wheelR = 0.33;
  const frontX = 0.56;
  const rearX = -0.54;

  function buildWheel(wx, isFront) {
    const wg = new THREE.Group();
    wg.position.set(wx, wheelR, 0);
    wg.add(new THREE.Mesh(new THREE.TorusGeometry(wheelR - 0.025, 0.026, 4, 12), tireMat));
    wg.add(skipOutline(new THREE.Mesh(new THREE.TorusGeometry(wheelR - 0.048, 0.011, 3, 12), chromeMat)));
    const hub = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 4, 1, true), chromeMat));
    hub.rotation.x = Math.PI / 2;
    wg.add(hub);
    for (let i = 0; i < 6; i++) {
      const sp = skipOutline(
        new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, (wheelR - 0.05) * 2, 3, 1, true), chromeMat),
      );
      sp.rotation.z = (i * Math.PI) / 6;
      wg.add(sp);
    }
    const fender = new THREE.Mesh(new THREE.TorusGeometry(wheelR + 0.015, 0.022, 3, 7, Math.PI * 0.85), frameMat);
    fender.rotation.z = isFront ? Math.PI * 0.14 : Math.PI * 0.02;
    wg.add(fender);
    bike.add(wg);
  }
  buildWheel(frontX, true);
  buildWheel(rearX, false);

  function addTube(p1, p2, r, mat) {
    const v1 = new THREE.Vector3(...p1);
    const v2 = new THREE.Vector3(...p2);
    const dir = new THREE.Vector3().subVectors(v2, v1);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 4, 1, true), mat);
    cyl.position.copy(v1).add(v2).multiplyScalar(0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    bike.add(cyl);
  }

  const bb = [-0.08, 0.29, 0];
  const seatTop = [-0.20, 0.72, 0];
  const headBot = [0.38, 0.64, 0];
  const headTop = [0.34, 0.80, 0];
  addTube(bb, seatTop, 0.018, frameMat);
  addTube(headBot, headTop, 0.021, frameMat);
  addTube(bb, headBot, 0.018, frameMat);
  addTube([-0.14, 0.48, 0], [0.36, 0.72, 0], 0.014, frameMat);
  for (const s of [-0.055, 0.055]) {
    addTube([rearX, wheelR, s], bb, 0.012, frameMat);
    addTube([rearX, wheelR, s], [-0.19, 0.68, s * 0.4], 0.011, frameMat);
    addTube([frontX, wheelR, s], headBot, 0.013, frameMat);
  }

  // 全包链条盒 + 踏板
  const chainGuard = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.13, 0.045), frameMat);
  chainGuard.position.set(-0.30, 0.31, 0.055);
  bike.add(chainGuard);
  const crank = new Relief();
  crank.turn(
    3,
    bb[0],
    bb[1],
    0.077,
    [
      [0.077, 0, 0x393c41],
      [0.064, 0.006, 0x454e55],
      [0.046, 0.007, 0x40464e],
      [0, 0.007, 0x545f66],
    ],
    8,
  );
  const shield = skipOutline(new THREE.Mesh(crank.geometry(), chromeMat));
  bike.add(shield);
  addTube([rearX, 0.344, 0.082], [-0.16, 0.326, 0.082], 0.006, chromeMat);
  for (const s of [-1, 1]) {
    addTube([bb[0], bb[1], s * 0.07], [bb[0] + s * 0.08, bb[1] + s * 0.10, s * 0.08], 0.008, chromeMat);
    const pedal = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.055), tireMat));
    pedal.position.set(bb[0] + s * 0.08, bb[1] + s * 0.10, s * 0.12);
    bike.add(pedal);
  }

  // 棕色舒适车座 + 弯曲车把 + 车铃
  addTube(seatTop, [-0.23, 0.88, 0], 0.016, basketMat);
  const seatShape = new THREE.Shape();
  seatShape.moveTo(-0.106, -0.084);
  seatShape.lineTo(-0.038, -0.081);
  seatShape.lineTo(0.058, -0.036);
  seatShape.lineTo(0.125, -0.022);
  seatShape.lineTo(0.125, 0.022);
  seatShape.lineTo(0.058, 0.036);
  seatShape.lineTo(-0.038, 0.081);
  seatShape.lineTo(-0.106, 0.084);
  seatShape.lineTo(-0.131, 0.058);
  seatShape.lineTo(-0.131, -0.058);
  seatShape.closePath();
  const seatGeo = new THREE.ExtrudeGeometry(seatShape, { depth: 0.047, bevelEnabled: false });
  seatGeo.rotateX(-Math.PI / 2).translate(0, -0.023, 0);
  const saddle = new THREE.Mesh(seatGeo, saddleMat);
  saddle.position.set(-0.24, 0.88, 0);
  bike.add(saddle);

  addTube(headTop, [0.3, 0.96, 0], 0.016, basketMat);
  for (const s of [-1, 1]) {
    addTube([0.3, 0.96, 0], [0.26, 0.98, s * 0.22], 0.013, basketMat);
    addTube([0.26, 0.98, s * 0.22], [0.16, 0.97, s * 0.26], 0.014, saddleMat);
  }
  const bell = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.032), chromeMat));
  bell.position.set(0.26, 1.00, 0.14);
  bike.add(bell);

  // 前金属网篮 + 支架 + 复古车灯（轻量化轮廓保留全部网栏特征）
  const basket = new THREE.Group();
  basket.position.set(0.52, 0.78, 0);
  const bW = 0.26, bH = 0.22, bD = 0.34;
  const bFloor = new THREE.Mesh(new THREE.BoxGeometry(bW - 0.04, 0.015, bD - 0.04), basketMat);
  bFloor.position.y = -bH / 2;
  basket.add(bFloor);
  for (const y of [bH / 2]) {
    const rF = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, bD), basketMat));
    rF.position.set(bW / 2, y, 0);
    basket.add(rF);
    const rB = rF.clone();
    rB.position.x = -bW / 2;
    basket.add(rB);
    for (const s of [-1, 1]) {
      const sb = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(bW, 0.014, 0.014), basketMat));
      sb.position.set(0, y, s * (bD / 2));
      basket.add(sb);
    }
  }
  for (const bx of [-bW / 2, bW / 2]) {
    for (const bz of [-bD / 2, bD / 2]) {
      const post = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.012, bH, 0.012), basketMat));
      post.position.set(bx, 0, bz);
      basket.add(post);
    }
  }
  for (let i = -1; i <= 1; i++) {
    const z = 0.086 * i;
    addTube([0.628, 0.674, z * 0.81], [0.65, 0.884, z], 0.004, basketMat);
  }
  for (const s of [-1, 1]) {
    addTube([0.4, 0.782, s * 0.168], [0.647, 0.782, s * 0.168], 0.005, basketMat);
    addTube([0.495, 0.679, s * 0.15], [0.495, 0.881, s * 0.165], 0.004, basketMat);
    addTube([0.421, 0.673, s * 0.086], [0.346, 0.737, s * 0.03], 0.007, frameMat);
  }
  bike.add(basket);
  addTube([0.48, 0.67, 0], [frontX, wheelR + 0.05, 0], 0.008, chromeMat);

  const headlamp = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.06, 5), chromeMat);
  headlamp.rotation.z = Math.PI / 2;
  headlamp.position.set(0.50, 0.62, 0.06);
  bike.add(headlamp);

  // 后货架 + 红色尾反光片 + 支脚
  const rack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.16), chromeMat);
  rack.position.set(rearX - 0.02, 0.72, 0);
  bike.add(rack);
  for (const s of [-0.07, 0.07]) addTube([rearX, wheelR, s], [rearX - 0.18, 0.72, s], 0.008, chromeMat);
  const tailRefl = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.04, 0.04), reflMat));
  tailRefl.position.set(rearX - 0.24, 0.71, 0);
  bike.add(tailRefl);
  addTube([rearX + 0.02, wheelR - 0.02, 0.07], [rearX - 0.08, 0.02, 0.18], 0.009, chromeMat);

  return group;
}

export function createDetailedBicycleRack(count = 4, materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = 'DetailedBicycleRack';

  const n = THREE.MathUtils.clamp(Math.round(count || 4), 1, 6);
  const slotStep = 0.62;
  const rackLen = Math.max(1.8, n * slotStep + 0.35);

  const chromeMat = M.metal(0xcbd3dc, { roughness: 0.28, metalness: 0.82 });
  const darkMetalMat = M.metal(0x4c545e, { roughness: 0.4, metalness: 0.72 });
  const whiteLineMat = M.toon(0xf7f5ee, { gradient: 'crisp3', polygonOffset: true, polygonOffsetFactor: -1 });

  // 白色地面停放框线
  const boxW = rackLen + 0.36;
  const boxD = 1.56;
  const bT = 0.06;
  for (const sz of [-boxD / 2, boxD / 2]) {
    const ln = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(boxW, 0.008, bT), whiteLineMat));
    ln.position.set(0, 0.012, sz);
    group.add(ln);
  }
  for (const sx of [-boxW / 2, boxW / 2]) {
    const ln = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(bT, 0.008, boxD), whiteLineMat));
    ln.position.set(sx, 0.012, 0);
    group.add(ln);
  }

  // 镀锌地轨 + 弧形夹轮环
  const floorRail = new THREE.Mesh(new THREE.BoxGeometry(rackLen, 0.035, 0.10), darkMetalMat);
  floorRail.position.set(0, 0.018, -0.52);
  group.add(floorRail);

  const palette = [0xf4e8c8, 0x5ca996, 0xee857e, 0x4b6a96, 0xf2c968, 0xe89ab4];
  const startX = -((n - 1) * slotStep) / 2;
  for (let i = 0; i < n; i++) {
    const sx = startX + i * slotStep;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 4, 6, Math.PI), chromeMat);
    loop.rotation.y = Math.PI / 2;
    loop.position.set(sx, 0.03, -0.52);
    group.add(loop);

    for (const dx of [-0.055, 0.055]) {
      const guide = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.32), chromeMat));
      guide.position.set(sx + dx, 0.025, -0.36);
      group.add(guide);
    }

    const bike = buildDetailedBicycle(M, palette[i % palette.length], i % 2 === 0 ? 0.05 : -0.05);
    bike.position.set(sx, 0, 0.08);
    bike.rotation.y = Math.PI / 2 + (i % 2 === 0 ? 0.05 : -0.04);
    group.add(bike);
  }

  enableShadows(group, true, true);
  // 保留车架、辐条与车篮几何，按材质与描边合批静态零件。
  batchStaticMeshesByMaterial(group);
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 4. 9 类精细街角微道具工厂（垃圾桶/公告栏/空调外机/花盆/复古路灯/红绿灯/护栏/凸面镜路牌/排水箅子）
// ============================================================================

export function createDetailedStreetFurniture(kind = 'trash_bins', materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = `StreetFurniture_${kind}`;

  if (kind === 'trash_bins') {
    const bodyMat = M.glossy(0xeeeae0, { roughness: 0.34, clearcoat: 0.55, clayHex: 0xedeae2 });
    const baseMat = M.metal(0x454c56, { roughness: 0.45, metalness: 0.65 });
    const holeMat = M.toon(0x20242a);
    const trimMat = M.metal(0xc2cad4, { roughness: 0.25, metalness: 0.85 });

    // 底部一体化金属连接底座
    const plinthBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.045, 0.44), baseMat);
    plinthBar.name = 'TrashBinBasePlinth';
    plinthBar.position.y = 0.0225;
    group.add(plinthBar);

    const bins = [
      { type: 'other', hoodColor: 0xe36656, slot: 'rect', ox: -0.49 },
      { type: 'recycle', hoodColor: 0x4594cc, slot: 'circle', ox: 0.0 },
      { type: 'bottle', hoodColor: 0x4ea872, slot: 'double', ox: 0.49 },
    ];
    for (const cfg of bins) {
      const bin = new THREE.Group();
      bin.name = `TrashBin_${cfg.type}`;
      bin.position.x = cfg.ox;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.40), baseMat);
      foot.position.y = 0.065;
      bin.add(foot);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.42), bodyMat);
      body.position.y = 0.40;
      bin.add(body);
      // 桶身正面检修门浮雕边框 + 不锈钢拉手与门锁
      const doorInset = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.54, 0.015), bodyMat);
      doorInset.position.set(0, 0.40, 0.212);
      bin.add(doorInset);
      const hoodMat = M.glossy(cfg.hoodColor, { roughness: 0.24, clearcoat: 0.85, clayHex: 0xe2ddd4 });
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.23, 0.44), hoodMat);
      hood.position.y = 0.825;
      bin.add(hood);
      // 圆润斜顶雨檐 + 不锈钢压条
      const roofSlope = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.045, 0.46), hoodMat);
      roofSlope.position.set(0, 0.955, 0.01);
      roofSlope.rotation.x = 0.14;
      bin.add(roofSlope);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.09), hoodMat);
      visor.position.set(0, 0.93, 0.23);
      visor.rotation.x = -0.25;
      bin.add(visor);
      const collarTrim = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.024, 0.45), trimMat);
      collarTrim.position.y = 0.715;
      bin.add(collarTrim);

      const holeZ = 0.224;
      if (cfg.slot === 'rect') {
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.155, 0.024), trimMat);
        bezel.position.set(0, 0.82, holeZ - 0.004);
        bin.add(bezel);
        const sl = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.115, 0.028), holeMat));
        sl.position.set(0, 0.82, holeZ);
        bin.add(sl);
      } else if (cfg.slot === 'circle') {
        const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.012, 8, 18), trimMat);
        bezel.position.set(0, 0.82, holeZ + 0.008);
        bin.add(bezel);
        const sl = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 16), holeMat));
        sl.rotation.x = Math.PI / 2;
        sl.position.set(0, 0.82, holeZ);
        bin.add(sl);
      } else {
        for (const hx of [-0.095, 0.095]) {
          const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.010, 8, 16), trimMat);
          bezel.position.set(hx, 0.82, holeZ + 0.008);
          bin.add(bezel);
          const sl = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.025, 14), holeMat));
          sl.rotation.x = Math.PI / 2;
          sl.position.set(hx, 0.82, holeZ);
          bin.add(sl);
        }
      }
      const lbl = skipOutline(new THREE.Mesh(
        new THREE.PlaneGeometry(0.35, 0.175),
        M.poster(getTrashLabelTex(cfg.type))
      ));
      lbl.position.set(0, 0.44, 0.222);
      bin.add(lbl);
      const latch = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.065, 0.02), trimMat));
      latch.position.set(0, 0.64, 0.224);
      bin.add(latch);
      group.add(bin);
    }
  } else if (kind === 'notice_board') {
    const woodMat = M.glossy(0xffffff, { map: getWoodGrainTex('#9a6d48', 2, 2), roughness: 0.38, clearcoat: 0.35, clayHex: 0xe6e0d4 });
    const woodTrimMat = M.glossy(0xffffff, { map: getWoodGrainTex('#764f30', 2, 2), roughness: 0.42, clearcoat: 0.30, clayHex: 0xdad4c8 });
    const feltMat = M.toon(0x436652, { gradient: 'soft4' });
    const roofMat = M.metal(0x4c6260, { roughness: 0.36, metalness: 0.62 });
    const metalMat = M.metal(0x4f5862, { roughness: 0.35, metalness: 0.78 });
    const brassMat = M.metal(0xd4ad5a, { roughness: 0.28, metalness: 0.82 });
    const caseGlassMat = M.glass({ color: 0xe4f5ff, opacity: 0.16, roughness: 0.05 });

    const bW = 1.28, bH = 0.88, pH = 1.92, bY = 1.28;
    for (const s of [-1, 1]) {
      const px = s * (bW / 2 + 0.05);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.088, pH, 0.088), woodMat);
      post.position.set(px, pH / 2, 0);
      group.add(post);
      // 带螺栓的镀锌底座铁靴
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.15, 0.125), metalMat);
      shoe.position.set(px, 0.075, 0);
      group.add(shoe);
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.18), metalMat);
      basePlate.position.set(px, 0.011, 0);
      group.add(basePlate);
      // 屋檐斜撑木托架
      const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.06), woodTrimMat);
      corbel.position.set(px - s * 0.055, pH - 0.12, 0);
      corbel.rotation.z = s * 0.55;
      group.add(corbel);
    }

    // 精雕实木四边框 + 内凹毛毡背板 + 双面钢化玻璃橱窗门 + 黄铜合页锁扣
    const barT = 0.062;
    const frameDepth = 0.10;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(bW + barT * 2, barT, frameDepth), woodTrimMat);
    topRail.position.set(0, bY + bH / 2 + barT / 2, 0);
    group.add(topRail);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(bW + barT * 2, barT, frameDepth), woodTrimMat);
    botRail.position.set(0, bY - bH / 2 - barT / 2, 0);
    group.add(botRail);
    for (const s of [-1, 1]) {
      const sideStile = new THREE.Mesh(new THREE.BoxGeometry(barT, bH, frameDepth), woodTrimMat);
      sideStile.position.set(s * (bW / 2 + barT / 2), bY, 0);
      group.add(sideStile);
    }
    const felt = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(bW, bH, 0.036), feltMat));
    felt.position.y = bY;
    group.add(felt);

    // 站缝金属坡屋顶 + 木檐椽 + 屋脊压盖
    for (const s of [-1, 1]) {
      const roofSide = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.34, 0.04, 0.38), roofMat);
      roofSide.position.set(0, pH + 0.05, s * 0.155);
      roofSide.rotation.x = s * 0.36;
      group.add(roofSide);
      // 5 道立体站缝压肋
      for (let r = -2; r <= 2; r++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.025, 0.38), metalMat);
        rib.position.set(r * 0.36, pH + 0.072, s * 0.155);
        rib.rotation.x = s * 0.36;
        group.add(rib);
      }
    }
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.36, 0.055, 0.08), metalMat);
    ridge.position.set(0, pH + 0.125, 0);
    group.add(ridge);

    const flyers = [
      { x: -0.36, y: bY + 0.05, w: 0.36, h: 0.50, rz: 0.04, v: 0 },
      { x: 0.03, y: bY + 0.07, w: 0.32, h: 0.44, rz: -0.04, v: 1 },
      { x: 0.39, y: bY - 0.01, w: 0.34, h: 0.48, rz: 0.03, v: 2 },
      { x: -0.06, y: bY - 0.25, w: 0.28, h: 0.22, rz: -0.02, v: 3 },
    ];
    const pins = [0xe85a50, 0xf2c848, 0x52a4e0, 0x62b878].map((c) => M.glossy(c, { roughness: 0.2, clearcoat: 0.9 }));
    for (const side of [-1, 1]) {
      flyers.forEach((f, idx) => {
        const poster = skipOutline(new THREE.Mesh(
          new THREE.PlaneGeometry(f.w, f.h),
          M.poster(getPosterTex(f.v))
        ));
        poster.position.set(f.x * side, f.y, side * (0.022 + idx * 0.002));
        if (side < 0) poster.rotation.y = Math.PI;
        poster.rotation.z = f.rz;
        group.add(poster);
        const pin = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), pins[idx % pins.length]));
        pin.position.set(f.x * side, f.y + f.h / 2 - 0.03, side * (0.028 + idx * 0.002));
        group.add(pin);
      });
      // 防雨透明玻璃门板 + 黄铜小锁
      const glassPane = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(bW - 0.02, bH - 0.02, 0.012), caseGlassMat));
      glassPane.position.set(0, bY, side * 0.046);
      glassPane.userData.noCastShadow = true;
      group.add(glassPane);
      const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), brassMat);
      lock.rotation.x = Math.PI / 2;
      lock.position.set(side * (bW / 2 - 0.04), bY, side * 0.056);
      group.add(lock);
    }
  } else if (kind === 'ac_units') {
    const bodyMat = M.toon(0xe6e2d8);
    const lidMat = M.toon(0xd5d0c4, { gradient: 'soft4' });
    const darkMat = M.metal(0x40464e, { roughness: 0.45, metalness: 0.72 });
    const pipeMat = M.toon(0xdcd6c8, { gradient: 'soft4' });
    const concMat = M.toon(0xbeb8ae);
    const bladeMat = M.toon(0x525a64);
    const fanRotors = [];

    for (const fx of [-0.40, 0.40]) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.42), concMat);
      block.position.set(fx, 0.05, 0);
      group.add(block);
      for (const fz of [-0.15, 0.15]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.56, 0.04), darkMat);
        post.position.set(fx, 0.78, fz);
        group.add(post);
      }
    }
    for (const ry of [0.12, 0.88]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.36), darkMat);
      rail.position.y = ry;
      group.add(rail);
    }

    for (const yOff of [0.14, 0.90]) {
      const unit = new THREE.Group();
      unit.position.y = yOff;
      const W = 0.82, H = 0.60, D = 0.34;
      const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), bodyMat);
      box.position.y = H / 2;
      unit.add(box);
      const top = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.035, D + 0.02), lidMat);
      top.position.y = H + 0.015;
      unit.add(top);
      const cav = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16), darkMat));
      cav.rotation.x = Math.PI / 2;
      cav.position.set(-0.14, H * 0.52, D / 2 - 0.01);
      unit.add(cav);

      const rotorMount = new THREE.Group();
      rotorMount.position.set(-0.14, H * 0.52, D / 2 + 0.008);
      rotorMount.rotation.y = Math.PI / 2;
      const rotor = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const a = (b * Math.PI * 2) / 3;
        const bl = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, 0.075), bladeMat));
        bl.position.set(0, Math.cos(a) * 0.10, Math.sin(a) * 0.10);
        bl.rotation.x = a;
        rotor.add(bl);
      }
      rotorMount.add(rotor);
      unit.add(rotorMount);
      fanRotors.push(rotor);

      for (const gr of [0.09, 0.15, 0.205]) {
        const ring = skipOutline(new THREE.Mesh(new THREE.TorusGeometry(gr, 0.006, 5, 16), darkMat));
        ring.position.set(-0.14, H * 0.52, D / 2 + 0.018);
        unit.add(ring);
      }
      for (let s = -3; s <= 3; s++) {
        const sl = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.008, 0.01), darkMat));
        sl.position.set(-0.14, H * 0.52 + s * 0.06, D / 2 + 0.02);
        unit.add(sl);
      }
      group.add(unit);
    }

    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.42, 0.34, -0.04),
      new THREE.Vector3(0.52, 0.42, -0.14),
      new THREE.Vector3(0.52, 1.55, -0.16),
      new THREE.Vector3(0.46, 1.68, -0.26),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 14, 0.026, 7, false), pipeMat));
    group.userData.fanRotors = fanRotors;
    group.userData.update = (dt) => {
      for (const r of fanRotors) r.rotation.x += (dt || 0.016) * 5.5;
    };
  } else if (kind === 'flower_pots') {
    const soilMat = M.toon(0x523c30, { gradient: 'soft4' });
    const stemMat = M.toon(0x467e48, { gradient: 'soft4' });
    const lDark = M.toon(0x458b4e, { gradient: 'soft4', side: THREE.DoubleSide });
    const lLight = M.toon(0x6eb664, { gradient: 'soft4', side: THREE.DoubleSide });
    const cMat = M.toon(0xf7cc46);

    // 真实拱弧尖叶几何（非十二面体/圆球凑数！）
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.034, 0.035, 0.038, 0.11, 0, 0.165);
    leafShape.bezierCurveTo(-0.038, 0.11, -0.034, 0.035, 0, 0);
    const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
    const lPos = leafGeo.attributes.position;
    for (let i = 0; i < lPos.count; i++) {
      const lx = lPos.getX(i);
      const ly = lPos.getY(i);
      // 自然外弯拱弧 + 叶脉微折痕
      const arch = -0.38 * ly * ly + Math.abs(lx) * 0.18;
      lPos.setZ(i, arch);
    }
    leafGeo.computeVertexNormals();

    // 单片精雕花瓣几何（5 瓣组合出真实立体花朵）
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.bezierCurveTo(0.015, 0.012, 0.018, 0.036, 0, 0.046);
    petalShape.bezierCurveTo(-0.018, 0.036, -0.015, 0.012, 0, 0);
    const petalGeo = new THREE.ShapeGeometry(petalShape, 6);
    const pPos = petalGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const py = pPos.getY(i);
      pPos.setZ(i, -0.25 * py * py);
    }
    petalGeo.computeVertexNormals();
    const stemGeo = new THREE.CylinderGeometry(0.004, 0.0055, 1.0, 6);
    stemGeo.translate(0, 0.5, 0);
    const stamenGeo = new THREE.SphereGeometry(0.011, 8, 6);

    function addBotanicalCluster(parent, cx, topY, cz, radius, fColors, seed = 17) {
      const rand = mulberry32(seed);
      const fMats = fColors.map((c) => M.blossom(c, { side: THREE.DoubleSide }));
      // 18 片舒展外翻真叶片（分内外两层呈莲座辐射）
      const leafCount = 18;
      for (let i = 0; i < leafCount; i++) {
        const isInner = i < 7;
        const a = i * 2.39996 + rand() * 0.25;
        const rOff = (isInner ? 0.16 : 0.42) * radius + rand() * radius * 0.22;
        const leaf = skipOutline(new THREE.Mesh(leafGeo, i % 2 === 0 ? lDark : lLight));
        const sc = (isInner ? 0.82 : 1.08) * (0.88 + rand() * 0.26);
        leaf.scale.set(sc, sc, sc);
        leaf.position.set(cx + Math.cos(a) * rOff, topY + 0.015, cz + Math.sin(a) * rOff);
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
        leaf.rotation.x = (isInner ? 0.42 : 0.78) + rand() * 0.22;
        parent.add(leaf);
      }
      // 7 朵真实五瓣立体花（细绿花茎 + 5 瓣花冠 + 金色花蕊）
      const flowerCount = 7;
      for (let i = 0; i < flowerCount; i++) {
        const a = i * 2.39996 + 0.8;
        const rOff = Math.sqrt((i + 0.35) / flowerCount) * radius * 0.72;
        const stemH = 0.14 + (1 - rOff / Math.max(0.08, radius)) * 0.09 + rand() * 0.04;
        const tilt = 0.12 + (rOff / Math.max(0.08, radius)) * 0.28;

        const fg = new THREE.Group();
        fg.position.set(cx + Math.cos(a) * rOff, topY + 0.01, cz + Math.sin(a) * rOff);
        fg.rotation.order = 'YXZ';
        fg.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
        fg.rotation.x = tilt;

        const stem = skipOutline(new THREE.Mesh(stemGeo, stemMat));
        stem.scale.y = stemH;
        fg.add(stem);

        const head = new THREE.Group();
        head.position.y = stemH;
        const fMat = fMats[i % fMats.length];
        for (let p = 0; p < 5; p++) {
          const pa = (p * Math.PI * 2) / 5;
          const pet = skipOutline(new THREE.Mesh(petalGeo, fMat));
          pet.rotation.order = 'YXZ';
          pet.rotation.y = pa;
          pet.rotation.x = 1.18;
          head.add(pet);
        }
        const co = skipOutline(new THREE.Mesh(stamenGeo, cMat));
        co.position.y = 0.008;
        head.add(co);
        fg.add(head);
        parent.add(fg);
      }
    }

    // 1 座浮雕素烧长方花箱（带接水底盘、线脚收口、侧浮雕板与双簇真叶五瓣花）
    const boxPot = new THREE.Group();
    boxPot.name = 'TerracottaPlanterBox';
    const pMat1 = M.glossy(0xc97b57, { roughness: 0.52, clearcoat: 0.25, clayHex: 0xe2dcd2 });
    const trayMat = M.toon(0xa66242);
    const bTray = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.028, 0.36), trayMat);
    bTray.position.y = 0.014;
    boxPot.add(bTray);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.27, 0.28), pMat1);
    b1.position.y = 0.16;
    boxPot.add(b1);
    // 两侧精致竖向浮雕饰线
    for (const fx of [-0.20, 0, 0.20]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.295), pMat1);
      panel.position.set(fx, 0.16, 0);
      boxPot.add(panel);
    }
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.052, 0.34), pMat1);
    r1.position.y = 0.292;
    boxPot.add(r1);
    const s1 = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.025, 0.24), soilMat));
    s1.position.y = 0.295;
    boxPot.add(s1);
    addBotanicalCluster(boxPot, -0.16, 0.305, 0, 0.15, [0xf7a4bc, 0xf7dc6f, 0xffffff], 101);
    addBotanicalCluster(boxPot, 0.16, 0.305, 0, 0.15, [0xf599b3, 0xffd166, 0xffffff], 202);
    group.add(boxPot);

    // 2 只旋削曲线陶瓷圆花盆（LatheGeometry 24 边卷唇弧肚盆 + 配套接水碟）
    const potProfile = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.135, 0.02),
      new THREE.Vector2(0.165, 0.10),
      new THREE.Vector2(0.205, 0.24),
      new THREE.Vector2(0.225, 0.285),
      new THREE.Vector2(0.220, 0.325),
      new THREE.Vector2(0.192, 0.325),
      new THREE.Vector2(0.185, 0.285),
    ];
    const roundPotGeo = new THREE.LatheGeometry(potProfile, 24);
    const saucerGeo = new THREE.CylinderGeometry(0.175, 0.145, 0.028, 22);

    for (const [px, pz, pHex, fls, sd] of [
      [-0.58, 0.06, 0x7aa89e, [0xfff4d6, 0x89c2ef, 0xffffff], 303],
      [0.58, 0.04, 0xc87450, [0xf7a6be, 0xffd66b, 0xffe4f0], 404],
    ]) {
      const rp = new THREE.Group();
      rp.name = px < 0 ? 'CeladonCeramicPot' : 'TerracottaRoundPot';
      rp.position.set(px, 0, pz);
      const pm = M.glossy(pHex, { roughness: 0.26, clearcoat: 0.78, clayHex: 0xe6e1d8 });
      const saucer = new THREE.Mesh(saucerGeo, pm);
      saucer.position.y = 0.014;
      rp.add(saucer);
      const bd = new THREE.Mesh(roundPotGeo, pm);
      rp.add(bd);
      const sl = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.184, 0.184, 0.024, 18), soilMat));
      sl.position.y = 0.295;
      rp.add(sl);
      addBotanicalCluster(rp, 0, 0.305, 0, 0.175, fls, sd);
      group.add(rp);
    }
  } else if (kind === 'street_lamp') {
    const poleMat = M.metal(0x3f544e, { roughness: 0.42, metalness: 0.65 });
    const shadeMat = M.toon(0x3b4f4a);
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.20, 0.24, 12), poleMat);
    b1.position.y = 0.12;
    group.add(b1);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.14, 0.44, 12), poleMat);
    b2.position.y = 0.46;
    group.add(b2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.023, 7, 12), poleMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.68;
    group.add(ring);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.074, 4.85, 10), poleMat);
    shaft.position.y = 2.65;
    group.add(shaft);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 5.02, 0),
      new THREE.Vector3(0, 5.50, 0.21),
      new THREE.Vector3(0, 5.63, 0.63),
      new THREE.Vector3(0, 5.45, 0.99),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(armCurve, 14, 0.036, 7, false), poleMat));
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 4.66, 0.04),
      new THREE.Vector3(0, 4.98, 0.31),
      new THREE.Vector3(0, 5.44, 0.52),
    ]);
    group.add(skipOutline(new THREE.Mesh(new THREE.TubeGeometry(scrollCurve, 9, 0.016, 5, false), poleMat)));
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.314, 0.16, 14), shadeMat);
    shade.position.set(0, 5.40, 0.99);
    group.add(shade);
    const glowMat = M.emissiveSurface({
      color: 0xfff8e2,
      emissive: 0xffdf99,
      emissiveIntensity: 0.45,
      roughness: 0.22,
    });
    const globe = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.158, 14, 12), glowMat));
    globe.position.set(0, 5.26, 0.99);
    group.add(globe);
    group.userData.lampGlowMat = glowMat;
    // 城市灯光场锚点：灯罩下方（亮度由灯光场按时段统一控制）
    group.userData.lightAnchors = [
      { position: new THREE.Vector3(0, 5.12, 0.99), radius: 15.5, color: 0xffc98a, intensity: 1.0, kind: 'lamp' },
    ];
    group.userData.setTimeOfDay = (tod) => {
      const nf = normalizeNightFactor(tod);
      glowMat.userData.setTargetEmissive?.(0.35 + nf * 2.1);
    };
  } else if (kind === 'traffic_signal') {
    const poleMat = M.metal(0xcbd1d8, { roughness: 0.36, metalness: 0.68 });
    const housingMat = M.toon(0x525a64);
    const darkHoodMat = M.toon(0x343a42);
    const mastH = 5.05;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, mastH, 10), poleMat);
    mast.position.y = mastH / 2;
    group.add(mast);
    const ctrlBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.56, 0.22), M.toon(0xdfe3e8));
    ctrlBox.position.set(0, 1.35, 0.18);
    group.add(ctrlBox);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 1.95, 8), poleMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, 4.68, 0.975);
    group.add(arm);

    const head = new THREE.Group();
    head.position.set(0, 4.68, 1.32);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 1.06), housingMat));
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x267856, emissive: new THREE.Color(0x38f09c), emissiveIntensity: 1.1 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0x805e1a, emissive: new THREE.Color(0xffc038), emissiveIntensity: 0.08 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0x7c2020, emissive: new THREE.Color(0xff4040), emissiveIntensity: 0.08 });
    for (const [lz, lm] of [[-0.32, greenMat], [0, amberMat], [0.32, redMat]]) {
      for (const dir of [-1, 1]) {
        const lens = skipOutline(new THREE.Mesh(new THREE.CircleGeometry(0.115, 14), lm));
        lens.position.set(dir * 0.145, 0, lz);
        lens.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        head.add(lens);
        const hood = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.18, 12, 1, true, -Math.PI / 2, Math.PI), darkHoodMat));
        hood.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        hood.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        hood.position.set(dir * 0.22, 0.01, lz);
        head.add(hood);
      }
    }
    group.add(head);

    const pedBox = new THREE.Group();
    pedBox.position.set(-0.24, 3.05, 0.08);
    pedBox.add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.64, 0.24), housingMat));
    const pedRedMat = new THREE.MeshStandardMaterial({ color: 0x7a2222, emissive: new THREE.Color(0xff4444), emissiveIntensity: 0.1 });
    const pedGreenMat = new THREE.MeshStandardMaterial({ color: 0x24785a, emissive: new THREE.Color(0x3ef0a0), emissiveIntensity: 1.0 });
    const pTop = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.22), pedRedMat));
    pTop.position.set(0, 0.15, 0.124);
    pedBox.add(pTop);
    const pBot = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.22), pedGreenMat));
    pBot.position.set(0, -0.15, 0.124);
    pedBox.add(pBot);
    group.add(pedBox);

    group.userData.signalMats = {
      green: greenMat,
      amber: amberMat,
      red: redMat,
      pedGreen: pedGreenMat,
      pedRed: pedRedMat,
    };
    group.userData.update = (dt, elapsed = 0) => {
      const cyc = (elapsed || 0) % 14;
      const g = cyc < 7 ? 1.15 : 0.08;
      const a = cyc >= 7 && cyc < 9 ? 1.15 : 0.08;
      const r = cyc >= 9 ? 1.15 : 0.08;
      greenMat.emissiveIntensity = g;
      amberMat.emissiveIntensity = a;
      redMat.emissiveIntensity = r;
      pedGreenMat.emissiveIntensity = cyc < 7 ? 1.1 : 0.08;
      pedRedMat.emissiveIntensity = cyc >= 7 ? 1.1 : 0.08;
    };
  } else if (kind === 'guardrail') {
    const whiteMat = M.toon(0xf5f3ec);
    const redMat = M.toon(0xe04844);
    const len = 2.8, H = 0.78, r = 0.028;
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, H, 10), whiteMat);
      post.position.set(s * (len / 2), H / 2, 0);
      group.add(post);
      const cap = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), whiteMat));
      cap.position.set(s * (len / 2), H, 0);
      group.add(cap);
      const tape = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(r + 0.003, r + 0.003, 0.08, 10), redMat));
      tape.position.set(s * (len / 2), H - 0.12, 0);
      group.add(tape);
    }
    const mid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.85, H, 8), whiteMat);
    mid.position.y = H / 2;
    group.add(mid);
    for (const ry of [H - 0.04, H * 0.48]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, len, 10), whiteMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = ry;
      group.add(bar);
    }
    for (let i = 1; i < 8; i++) {
      const picket = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, H * 0.44, 6), whiteMat));
      picket.position.set(-len / 2 + (len / 8) * i, H * 0.72, 0);
      group.add(picket);
    }
  } else if (kind === 'street_sign') {
    // 街角广角凸面安全镜 + 人行横道指示牌组合
    const poleMat = M.metal(0xc8cfd6, { roughness: 0.35, metalness: 0.72 });
    const orangeMat = M.toon(0xf08c3a);
    const yellowMat = M.toon(0xf5cc42);
    const mirrorMat = M.metal(0xeef6ff, { roughness: 0.05, metalness: 0.96 });

    const mPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 3.15, 10), yellowMat);
    mPole.position.y = 1.575;
    group.add(mPole);
    const hoodBack = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.09, 18), orangeMat);
    hoodBack.rotation.x = Math.PI / 2;
    hoodBack.position.set(0, 2.95, 0.08);
    group.add(hoodBack);
    const disc = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.32), mirrorMat));
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, 2.95, -0.14);
    group.add(disc);
    const subPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.02), yellowMat);
    subPlate.position.set(0, 2.38, 0.05);
    group.add(subPlate);

    // 附带蓝底人行横道标志牌（位于旁侧 0.65m）
    const signSub = new THREE.Group();
    signSub.position.set(0.68, 0, -0.15);
    const sPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 2.75, 10), poleMat);
    sPole.position.y = 1.375;
    signSub.add(sPole);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.025), M.toon(0x2468b8));
    board.position.set(0, 2.50, 0.045);
    signSub.add(board);
    const face = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), M.poster(getSignTex('crosswalk'))));
    face.position.set(0, 2.50, 0.06);
    signSub.add(face);
    group.add(signSub);
  } else if (kind === 'drain_grate') {
    const ironMat = M.metal(0x4b525a, { roughness: 0.52, metalness: 0.72 });
    const pitMat = M.toon(0x1f2329);
    const pit = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.014, 0.42), pitMat));
    pit.position.y = 0.008;
    group.add(pit);
    for (const sz of [-0.21, 0.21]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.022, 0.04), ironMat);
      f.position.set(0, 0.014, sz);
      group.add(f);
    }
    for (let x = -0.36; x <= 0.361; x += 0.08) {
      const bar = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.020, 0.40), ironMat));
      bar.position.set(x, 0.016, 0);
      group.add(bar);
    }
  }

  enableShadows(group, kind !== 'drain_grate', true);
  // 禁止对街角主力道具做粗暴合并，保留全部独立构件！
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 5. 双混凝土电线杆 + 瓷瓶绝缘子 + 柱上变压器 + 4 根精准垂挂悬链线架空电线
// ============================================================================

function toVec3(p) {
  if (Array.isArray(p)) return new THREE.Vector3(p[0] || 0, p[1] || 0, p[2] || 0);
  if (p && typeof p === 'object') return new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0);
  return new THREE.Vector3();
}

export function createUtilityPolePair(pA, pB, materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = 'UtilityPolePair';

  const vA = toVec3(pA);
  const vB = toVec3(pB);
  const spanDir = new THREE.Vector3(vB.x - vA.x, 0, vB.z - vA.z);
  const spanLen = Math.max(1.0, spanDir.length());
  spanDir.normalize();
  // 横担沿跨距垂向展开，使电线平顺穿过两侧绝缘子
  const yaw = Math.atan2(spanDir.z, spanDir.x);

  const height = 7.4;
  const concMat = M.toon(0xcbc6bd, { map: getConcreteTex('#c5c0b6', 1, 5), gradient: 'soft4' });
  const metalMat = M.metal(0x6e7680, { roughness: 0.42, metalness: 0.72 });
  const darkMetalMat = M.metal(0x454c54, { roughness: 0.48, metalness: 0.72 });
  const insMat = M.toon(0xf7f5ef);
  const yellowMat = M.toon(0xf2c942);
  const blackMat = M.toon(0x2c3038);
  const transMat = M.toon(0x9da5ae);
  const plaqueMat = M.toon(0x3a76b8);
  const wireMat = M.toon(0x282630);

  function buildPole(pos, hasTransformer) {
    const pole = new THREE.Group();
    pole.position.copy(pos);
    pole.rotation.y = -yaw;

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, height, 12), concMat);
    shaft.position.y = height / 2;
    pole.add(shaft);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 12), concMat);
    collar.position.y = 0.07;
    pole.add(collar);

    // 底部黄黑反光防撞套环
    for (let i = 0; i < 6; i++) {
      const band = skipOutline(new THREE.Mesh(
        new THREE.CylinderGeometry(0.183 - i * 0.002, 0.185 - i * 0.002, 0.16, 12),
        i % 2 === 0 ? yellowMat : blackMat
      ));
      band.position.y = 0.72 + i * 0.16;
      pole.add(band);
    }

    // 蓝色街牌铭牌
    const plaque = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.12), plaqueMat));
    plaque.position.set(0, 2.35, 0.175);
    pole.add(plaque);

    // 交替攀登脚钉
    for (let y = 2.6; y < height - 1.2; y += 0.44) {
      const side = Math.round(y * 10) % 2 === 0 ? 1 : -1;
      const step = skipOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 5), metalMat));
      step.rotation.x = Math.PI / 2;
      step.position.set(0, y, side * 0.16);
      pole.add(step);
    }

    // 4 处精准锚点（上横担 3 枚瓷瓶绝缘子 + 下部通信线夹 1 处）
    const localAnchors = [];
    const upperY = height - 0.45;
    const armW = 1.56;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, armW), metalMat);
    arm.position.y = upperY;
    pole.add(arm);
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.14, 10), darkMetalMat);
    clamp.position.y = upperY;
    pole.add(clamp);
    for (const s of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, armW * 0.46), metalMat);
      brace.position.set(0, upperY - 0.24, s * armW * 0.20);
      brace.rotation.x = s * 0.72;
      pole.add(brace);
    }
    for (const iz of [-0.66, 0.0, 0.66]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.055, 0.13, 8), insMat);
      ins.position.set(0, upperY + 0.10, iz);
      pole.add(ins);
      const cap = skipOutline(new THREE.Mesh(new THREE.SphereGeometry(0.042, 7, 5), insMat));
      cap.position.set(0, upperY + 0.16, iz);
      pole.add(cap);
      localAnchors.push(new THREE.Vector3(0, upperY + 0.165, iz));
    }

    // 通信线夹
    const commY = height - 1.75;
    const commClamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.34), darkMetalMat);
    commClamp.position.set(0, commY, 0.16);
    pole.add(commClamp);
    localAnchors.push(new THREE.Vector3(0, commY, 0.28));

    // 柱上圆柱变压器（仅 Pole A）
    if (hasTransformer) {
      const tx = new THREE.Group();
      tx.position.set(0.32, height - 2.15, -0.18);
      tx.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.78, 12), transMat));
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12), darkMetalMat);
      lid.position.y = 0.41;
      tx.add(lid);
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.10, 0.12), darkMetalMat);
      mount.position.set(-0.22, 0.12, 0.10);
      tx.add(mount);
      for (const bz of [-0.09, 0.09]) {
        const bush = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.14, 7), insMat);
        bush.position.set(0, 0.48, bz);
        tx.add(bush);
      }
      pole.add(tx);
    }

    pole.updateMatrix();
    const worldAnchors = localAnchors.map((la) => la.clone().applyMatrix4(pole.matrix));
    group.add(pole);
    return worldAnchors;
  }

  const anchorsA = buildPole(vA, true);
  const anchorsB = buildPole(vB, false);

  // 4 根精准悬链线架空电线（两端 0.000m 锚定绝缘子顶）
  for (let i = 0; i < 4; i++) {
    const start = anchorsA[i];
    const end = anchorsB[i];
    const isComm = i === 3;
    const sag = Math.min(1.35, spanLen * (isComm ? 0.042 : 0.030));
    const radius = isComm ? 0.022 : 0.014;
    const pts = [];
    const segs = 20;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= 4 * sag * t * (1 - t);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = skipOutline(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, radius, 5, false), wireMat));
    wire.userData.noCastShadow = true;
    group.add(wire);
  }

  enableShadows(group, true, true);
  // 禁止粗暴合批：保留全部独立车架、辐条与花篮部件
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 6. 立体 2 阶赛璐璐盛放洋紫荆花树（1:1 复刻 CherryTree.js 工艺 + 树池与落瓣）
// ============================================================================

function createTaperedBranch(points, rStart, rEnd, tubularSegs, radialSegs, mat) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, c);
    const r = rStart * (1 - t) + rEnd * t;
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

function applyPainterlyCrownNormals(geo, centerX, centerY, centerZ, localWeight = 0.22, upBias = 0.34) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const wRadial = 1.0 - localWeight;
  for (let i = 0; i < pos.count; i++) {
    const rx = pos.getX(i) - centerX;
    const ry = (pos.getY(i) - centerY) * 1.18 + upBias;
    const rz = pos.getZ(i) - centerZ;
    const rLen = Math.hypot(rx, ry, rz) || 1.0;
    const nx = (rx / rLen) * wRadial + norm.getX(i) * localWeight;
    const ny = (ry / rLen) * wRadial + norm.getY(i) * localWeight;
    const nz = (rz / rLen) * wRadial + norm.getZ(i) * localWeight;
    const nLen = Math.hypot(nx, ny, nz) || 1.0;
    norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen);
  }
  norm.needsUpdate = true;
  return geo;
}

export function createSculptedBauhiniaTree(seed = 42, scale = 1.0, materials = null) {
  const M = makeMatAdapters(materials);
  const rand = mulberry32(seed || 42);
  const group = new THREE.Group();
  group.name = `SculptedBauhiniaTree_${seed}`;

  const barkMat = M.toon(0x8a645a, { map: getBarkTex(), gradient: 'soft4' });
  const curbMat = M.toon(0xe6dfd2, { gradient: 'crisp3' });
  const soilMat = M.toon(0x5d4638, { gradient: 'soft4' });

  // 柳州洋紫荆柔和粉白樱云色板（珍珠高光 #fff0f6 × 柔粉珠光 #ffd2e6 × 轻樱柔粉 #f8aed0 × 淡桃樱 #ffe4f0）
  const palette = [0xfff0f6, 0xffd2e6, 0xf8aed0, 0xffe4f0];
  const blossomMats = palette.map((c) => M.blossom(c));

  // 6.1 石材树池围边 + 土壤 + 树下堆积散落粉花瓣
  const curbOuter = 1.48 * Math.min(1.15, Math.max(0.85, scale));
  const curbH = 0.16;
  const curbT = 0.14;
  for (const s of [-1, 1]) {
    const barZ = new THREE.Mesh(new THREE.BoxGeometry(curbOuter, curbH, curbT), curbMat);
    barZ.position.set(0, curbH / 2, s * (curbOuter / 2 - curbT / 2));
    barZ.userData.obstacle = false;
    group.add(barZ);
    const barX = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, curbOuter - curbT * 2), curbMat);
    barX.position.set(s * (curbOuter / 2 - curbT / 2), curbH / 2, 0);
    barX.userData.obstacle = false;
    group.add(barX);
  }
  const soilBed = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(curbOuter - curbT * 2, 0.10, curbOuter - curbT * 2), soilMat));
  soilBed.position.y = 0.05;
  soilBed.userData.obstacle = false;
  group.add(soilBed);

  // 地面散落洋紫荆落瓣 InstancedMesh（树池内外 20 片，极致轻量）
  const fallenGeo = new THREE.CircleGeometry(0.072 * scale, 4);
  fallenGeo.rotateX(-Math.PI / 2);
  const fallenInst = skipOutline(new THREE.InstancedMesh(fallenGeo, blossomMats[1], 20));
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 20; i++) {
    const a = rand() * Math.PI * 2;
    const rad = (0.35 + rand() * 1.65) * scale;
    const inBed = Math.abs(Math.cos(a) * rad) < curbOuter * 0.42 && Math.abs(Math.sin(a) * rad) < curbOuter * 0.42;
    dummy.position.set(Math.cos(a) * rad, inBed ? 0.115 : 0.022, Math.sin(a) * rad);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.70 + rand() * 0.72);
    dummy.updateMatrix();
    fallenInst.setMatrixAt(i, dummy.matrix);
  }
  fallenInst.instanceMatrix.needsUpdate = true;
  fallenInst.userData.noCastShadow = true;
  fallenInst.userData.obstacle = false;
  group.add(fallenInst);

  // 6.2 有机曲折深褐树干 + 4 道抓地根棱（舒展林荫树干 3.45m，保障 >=2.75m 骑行净空）
  const leanX = (rand() - 0.5) * 0.38 * scale;
  const leanZ = (rand() - 0.5) * 0.38 * scale;
  const trunkH = 3.45 * scale;
  const trunkPts = [
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(leanX * 0.3 + (rand() - 0.5) * 0.14, trunkH * 0.36, leanZ * 0.3 + (rand() - 0.5) * 0.14),
    new THREE.Vector3(leanX * 0.7 + (rand() - 0.5) * 0.16, trunkH * 0.72, leanZ * 0.7 + (rand() - 0.5) * 0.16),
    new THREE.Vector3(leanX, trunkH, leanZ),
  ];
  const trunkMesh = createTaperedBranch(trunkPts, 0.30 * scale, 0.17 * scale, 6, 6, barkMat);
  trunkMesh.userData.obstacle = true;
  trunkMesh.userData.walkable = false;
  group.add(trunkMesh);

  for (let r = 0; r < 4; r++) {
    const a = (r * Math.PI) / 2 + rand() * 0.55;
    const rootMesh = createTaperedBranch(
      [
        new THREE.Vector3(0, 0.38 * scale, 0),
        new THREE.Vector3(Math.cos(a) * 0.28 * scale, 0.15 * scale, Math.sin(a) * 0.28 * scale),
        new THREE.Vector3(Math.cos(a) * 0.50 * scale, 0.02, Math.sin(a) * 0.50 * scale),
      ],
      0.115 * scale,
      0.034 * scale,
      3,
      5,
      barkMat
    );
    rootMesh.userData.obstacle = true;
    rootMesh.userData.walkable = false;
    group.add(rootMesh);
  }

  // 6.3 5 根主枝 + 2 根侧叉 + 顶枝 + 空气感 Alpha-Cutout 曲面日漫洋紫荆花冠（告别塑料圆球气球树）
  const swayPivot = new THREE.Group();
  swayPivot.position.copy(trunkPts[3]);
  group.add(swayPivot);

  const clusterTips = [];
  for (let b = 0; b < 5; b++) {
    const baseA = (b * Math.PI * 2) / 5 + (rand() - 0.5) * 0.40;
    const spread = (1.72 + rand() * 0.58) * scale;
    const rise = (1.42 + rand() * 0.56) * scale;
    const p0 = new THREE.Vector3(0, -0.16 * scale, 0);
    const p1 = new THREE.Vector3(Math.cos(baseA) * spread * 0.48, rise * 0.54, Math.sin(baseA) * spread * 0.48);
    const p2 = new THREE.Vector3(Math.cos(baseA) * spread, rise, Math.sin(baseA) * spread);
    const branchMesh = createTaperedBranch([p0, p1, p2], 0.13 * scale, 0.048 * scale, 3, 5, barkMat);
    branchMesh.userData.obstacle = false;
    swayPivot.add(branchMesh);
    clusterTips.push({ pos: p2.clone(), radius: (1.16 + rand() * 0.24) * scale, count: 3 });

    if (b === 0 || b === 2) {
      const subA = baseA + 0.62 + (rand() - 0.5) * 0.22;
      const subSp = (0.96 + rand() * 0.36) * scale;
      const subR = (0.54 + rand() * 0.38) * scale;
      const s0 = p1.clone().lerp(p2, 0.55);
      const s2 = s0.clone().add(new THREE.Vector3(Math.cos(subA) * subSp, subR, Math.sin(subA) * subSp));
      const subBranch = createTaperedBranch([s0, s2], 0.058 * scale, 0.024 * scale, 2, 5, barkMat);
      subBranch.userData.obstacle = false;
      swayPivot.add(subBranch);
      clusterTips.push({ pos: s2.clone(), radius: (1.02 + rand() * 0.22) * scale, count: 2 });
    }
  }
  const crownEnd = new THREE.Vector3((rand() - 0.5) * 0.30 * scale, 2.25 * scale, (rand() - 0.5) * 0.30 * scale);
  const topBranch = createTaperedBranch([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.06 * scale, 1.12 * scale, -0.05 * scale), crownEnd], 0.11 * scale, 0.036 * scale, 3, 5, barkMat);
  topBranch.userData.obstacle = false;
  swayPivot.add(topBranch);
  clusterTips.push({ pos: crownEnd.clone(), radius: 1.35 * scale, count: 4 });

  const crownCenterY = 1.48 * scale;
  const cardSpecs = [];
  const petalOffsets = [];
  for (const tip of clusterTips) {
    const nCards = tip.count || 2;
    for (let p = 0; p < nCards; p++) {
      const a = (p / nCards) * Math.PI * 2 + rand() * 0.9;
      const dist = (0.16 + rand() * 0.44) * tip.radius;
      const dy = (p === 0 ? 0.18 : p === 1 ? -0.10 : 0.04) * tip.radius + (rand() - 0.5) * 0.18 * scale;
      const px = tip.pos.x + Math.cos(a) * dist;
      const py = tip.pos.y + dy;
      const pz = tip.pos.z + Math.sin(a) * dist;
      const cardW = (1.72 + rand() * 0.56) * tip.radius;
      const cardH = (1.46 + rand() * 0.46) * tip.radius;
      const tiltPitch = py > 1.85 * scale ? 0.48 + (rand() - 0.5) * 0.28 : (rand() - 0.45) * 0.52;
      const rollAng = rand() * Math.PI * 2;
      const curveDepth = 0.24 * tip.radius;
      cardSpecs.push([px, py, pz, cardW, cardH, tiltPitch, rollAng, curveDepth]);

      const fa = rand() * Math.PI * 2;
      const fr = tip.radius * (0.86 + rand() * 0.28);
      petalOffsets.push({
        pos: new THREE.Vector3(px + Math.cos(fa) * fr, py + (rand() - 0.5) * tip.radius * 0.65, pz + Math.sin(fa) * fr),
        rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
        scale: 0.78 + rand() * 0.62,
      });
    }
  }
  // 树冠内心 2 片交错填充叶簇，仰视饱满透天不空心
  for (let i = 0; i < 2; i++) {
    const ang = i * Math.PI * 0.5 + 0.45;
    cardSpecs.push([
      Math.cos(ang) * 0.34 * scale,
      (1.18 + i * 0.46) * scale,
      Math.sin(ang) * 0.34 * scale,
      2.35 * scale,
      2.10 * scale,
      0.72,
      ang,
      0.24 * scale,
    ]);
  }

  const animeTreeMats = getAnimeTreeMaterials(materials);
  const crownGeo = buildCutoutAnimeFoliageClusterGeo(
    `SculptedBauhiniaCutoutCrown_${seed || 42}`,
    cardSpecs,
    crownCenterY,
    [0xfff8fb, 0xffe4f0, 0xefc2db],
    ((seed || 42) % 97) * 0.17
  );
  // 每株独立带 seed 几何随区块安全回收，共享材质保持 shared=true
  crownGeo.userData.shared = false;
  const crownMesh = new THREE.Mesh(crownGeo, animeTreeMats.treeBauhiniaCrownMat);
  crownMesh.name = 'SculptedBauhiniaCutoutCrown';
  crownMesh.userData.obstacle = false;
  crownMesh.userData.walkable = false;
  swayPivot.add(crownMesh);

  const outerPetalGeo = new THREE.CircleGeometry(0.088 * scale, 4);
  const outerInst = skipOutline(new THREE.InstancedMesh(outerPetalGeo, blossomMats[0], Math.max(1, petalOffsets.length)));
  petalOffsets.forEach((po, idx) => {
    dummy.position.copy(po.pos);
    dummy.rotation.copy(po.rot);
    dummy.scale.setScalar(po.scale);
    dummy.updateMatrix();
    outerInst.setMatrixAt(idx, dummy.matrix);
  });
  outerInst.instanceMatrix.needsUpdate = true;
  outerInst.userData.noCastShadow = true;
  outerInst.userData.obstacle = false;
  swayPivot.add(outerInst);

  const phase = (seed || 42) * 0.73;
  group.userData.swayPivot = swayPivot;
  group.userData.swayPhase = phase;
  group.userData.update = (dt, elapsed = 0) => {
    swayPivot.rotation.z = Math.sin(elapsed * 1.15 + phase) * 0.022;
    swayPivot.rotation.x = Math.cos(elapsed * 0.85 + phase) * 0.015;
  };

  enableShadows(group, true, true);
  batchStaticMeshesByMaterial(swayPivot);
  batchStaticMeshesByMaterial(group, new Set([swayPivot]));
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 7. 斑马线 + 黄色盲道砖带 + 微磨损沥青路口贴片（紧贴地表 +0.03m 零 Z-fighting）
// ============================================================================

export function createCrosswalkAndTactilePatch(width = 6.0, length = 12.0, materials = null) {
  const M = makeMatAdapters(materials);
  const group = new THREE.Group();
  group.name = 'CrosswalkAndTactilePatch';

  const w = Math.max(2.5, width || 6.0);
  const l = Math.max(4.0, length || 12.0);

  const asphaltMat = M.toon(0xffffff, {
    map: getAsphaltCrosswalkTex(),
    gradient: 'soft4',
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whiteMat = M.toon(0xfaf8f2, {
    gradient: 'crisp3',
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const tactileMat = M.toon(0xffffff, {
    map: getTactileYellowTex(),
    gradient: 'crisp3',
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -3,
  });

  // 微磨损日式沥青底贴片（+0.030m）
  const basePatch = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(l, w), asphaltMat));
  basePatch.rotation.x = -Math.PI / 2;
  basePatch.position.y = 0.030;
  basePatch.userData.noCastShadow = true;
  group.add(basePatch);

  // 高清白色斑马线（沿 X 跨过宽度方向或沿 Z 排列）
  const stripeLen = Math.min(3.6, l * 0.36);
  const stripeW = 0.42;
  const stripeGap = 0.44;
  const count = Math.max(4, Math.floor((w - 0.6) / (stripeW + stripeGap)));
  const startZ = -((count - 1) * (stripeW + stripeGap)) / 2;

  for (let i = 0; i < count; i++) {
    const bar = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(stripeLen, stripeW), whiteMat));
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(0, 0.036, startZ + i * (stripeW + stripeGap));
    bar.userData.noCastShadow = true;
    group.add(bar);
  }

  // 两侧白色停止线
  for (const sx of [-stripeLen * 0.72, stripeLen * 0.72]) {
    const stopLn = skipOutline(new THREE.Mesh(new THREE.PlaneGeometry(0.32, w - 0.5), whiteMat));
    stopLn.rotation.x = -Math.PI / 2;
    stopLn.position.set(sx, 0.036, 0);
    stopLn.userData.noCastShadow = true;
    group.add(stopLn);
  }

  // 路口两端黄色盲道砖带（带微微立体高度 +0.015m）
  for (const sz of [-w / 2 - 0.24, w / 2 + 0.24]) {
    const strip = skipOutline(new THREE.Mesh(new THREE.BoxGeometry(l, 0.016, 0.38), tactileMat));
    strip.position.set(0, 0.036, sz);
    strip.userData.noCastShadow = true;
    group.add(strip);
  }

  enableShadows(group, false, true);
  batchStaticMeshesByMaterial(group);
  M.attachDisposables(group);
  return group;
}

// ============================================================================
// 8. 全城 6.4km 马路动态流式专用 · 超轻量 InstancedMesh 共享原型工厂
//    - 100% 共享几何与材质（全部标记 userData.shared = true，防止区块卸载时误销毁）
//    - 1) 路沿水泥排水道 + 金属铁箅子 (~72 tris/实例，紧贴 +0.025m 零 Z-fighting)
//    - 2) 马路边三分类垃圾桶组合（红/蓝/绿三连，~180 tris/实例，仅 2 drawCalls）
//    - 3) 减面立体三渲二行道树（洋紫荆粉花树 & 南国翠绿树 + 石材树池，~2,100 tris/实例）
//    - 4) 复古弯臂街角路灯（~120 tris/实例，夜间暖金自发光）
// ============================================================================

const _roadsideProtoCache = new WeakMap();
let _roadsideProtoNullCache = null;

function prepareMergedPart(geo, matrix = null, colorHex = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      g.deleteAttribute(attrName);
    }
  }
  if (colorHex !== null) {
    const c = new THREE.Color(colorHex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3 + 0] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  } else if (g.attributes.color) {
    g.deleteAttribute('color');
  }
  geo.dispose();
  return g;
}

function mergeSharedParts(parts, skipOutlineHint = false) {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (!merged) throw new Error('LiuzhouDioramaAssets: failed to merge roadside prototype geometry');
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  merged.userData = merged.userData || {};
  merged.userData.shared = true;
  if (skipOutlineHint) {
    merged.userData.skipAnimeOutline = true;
    merged.userData.noOutline = true;
  }
  return merged;
}

function buildTaperedBranchGeometry(points, rStart, rEnd, tubularSegs, radialSegs) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, c);
    const r = rStart * (1 - t) + rEnd * t;
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildRoadsideCrownGeometry(seed, colors, spreadScale = 1.0, heightOffset = 3.45, opts = {}) {
  const yScale = opts.yScale ?? 1.0;
  const puffScale = opts.puffScale ?? 1.0;
  const weepingSkirt = Boolean(opts.weepingSkirt);
  const rand = mulberry32(seed);
  const radiusX = 2.08 * spreadScale;
  const radiusZ = 2.04 * spreadScale;
  const baseY = heightOffset + 0.12 * yScale;
  const topY = heightOffset + 2.65 * yScale;
  const midY = (baseY + topY) * 0.5;
  const spanY = Math.max(0.8, topY - baseY);
  const cardScale = 1.02 * Math.max(0.75, spreadScale * 0.55 + 0.45) * puffScale;
  const cardSpecs = [];

  // Tier 1: 下层舒展裙摆叶丛（9 片曲面 Alpha-Cutout 叶卡）
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const r = 0.78 + rand() * 0.26;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = baseY + spanY * (0.14 + rand() * 0.20);
    const w = (1.92 + rand() * 0.52) * cardScale;
    const h = (1.62 + rand() * 0.44) * cardScale;
    cardSpecs.push([cx, cy, cz, w, h, -0.26 + (rand() - 0.5) * 0.24, rand() * Math.PI * 2, 0.26 * cardScale]);
  }
  // Tier 2: 中层饱满主冠（9 片交错仰角叶卡）
  for (let i = 0; i < 9; i++) {
    const ang = ((i + 0.5) / 9) * Math.PI * 2 + (rand() - 0.5) * 0.30;
    const r = 0.54 + rand() * 0.32;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = midY + spanY * (-0.06 + rand() * 0.24);
    const w = (2.10 + rand() * 0.52) * cardScale;
    const h = (1.78 + rand() * 0.44) * cardScale;
    cardSpecs.push([cx, cy, cz, w, h, 0.14 + (rand() - 0.5) * 0.28, rand() * Math.PI * 2, 0.28 * cardScale]);
  }
  // Tier 3: 顶层向阳云冠（5 片承接日光）
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.4 + (rand() - 0.5) * 0.34;
    const r = 0.18 + rand() * 0.32;
    const cx = Math.cos(ang) * radiusX * r;
    const cz = Math.sin(ang) * radiusZ * r;
    const cy = topY - spanY * (0.04 + rand() * 0.16);
    const w = (2.02 + rand() * 0.46) * cardScale;
    const h = (1.72 + rand() * 0.40) * cardScale;
    cardSpecs.push([cx, cy, cz, w, h, 0.60 + (rand() - 0.5) * 0.24, rand() * Math.PI * 2, 0.25 * cardScale]);
  }
  // Tier 4: 内心 2 片横斜填充叶卡
  for (let i = 0; i < 2; i++) {
    const ang = i * Math.PI * 0.5 + 0.5;
    cardSpecs.push([
      Math.cos(ang) * 0.24 * radiusX,
      baseY + spanY * (0.38 + i * 0.18),
      Math.sin(ang) * 0.24 * radiusZ,
      2.30 * cardScale,
      2.08 * cardScale,
      0.76,
      ang,
      0.22 * cardScale,
    ]);
  }
  // 垂柳专属：外圈 16 片纤长下垂 Alpha-Cutout 柳帘叶卡（下沿离地 >= 2.25m 不挡行人）
  if (weepingSkirt) {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const r = 0.86 + rand() * 0.28;
      const cx = Math.cos(ang) * radiusX * r;
      const cz = Math.sin(ang) * radiusZ * r;
      const h = (2.05 + rand() * 0.65) * cardScale;
      const w = (0.92 + rand() * 0.34) * cardScale;
      const cy = Math.max(2.35 + h * 0.5, baseY + 0.15 + (rand() - 0.5) * 0.35);
      cardSpecs.push([cx, cy, cz, w, h, -0.06 + (rand() - 0.5) * 0.14, (rand() - 0.5) * 0.26, 0.16 * cardScale]);
    }
  }

  const palette3 =
    colors && colors.length >= 3
      ? [colors[0], colors[1], colors[2]]
      : [0xb6e682, 0x6cb86e, 0x3e7e60];
  const domeCenterY = heightOffset + 1.25 * yScale;
  return buildCutoutAnimeFoliageClusterGeo(
    `RoadsideCutoutCrown_${seed}`,
    cardSpecs,
    domeCenterY,
    palette3,
    (seed % 97) * 0.13
  );
}

export function getRoadsideInstancedPrototypes(materials = null) {
  if (materials && _roadsideProtoCache.has(materials)) {
    return _roadsideProtoCache.get(materials);
  }
  if (!materials && _roadsideProtoNullCache) {
    return _roadsideProtoNullCache;
  }

  const M = makeMatAdapters(materials);
  const m4 = new THREE.Matrix4();

  // --------------------------------------------------------------------------
  // 1) 路沿水泥排水道 + 金属排水铁箅子（对齐 StreetTerrain.js，~72 tris，贴地 +0.025m）
  //    长度沿 X 轴 (1.10m 顺路向)，宽度沿 Z 轴 (0.40m 垂直路牙)
  // --------------------------------------------------------------------------
  const chParts = [
    // 浅灰水泥排水槽底边
    prepareMergedPart(
      new THREE.BoxGeometry(1.12, 0.018, 0.40),
      m4.makeTranslation(0, 0.018, 0),
      0xd5cfc4
    ),
    // 深色排水槽内暗槽
    prepareMergedPart(
      new THREE.BoxGeometry(1.02, 0.008, 0.26),
      m4.makeTranslation(0, 0.026, 0),
      0x30343c
    ),
  ];
  const drainChannelGeo = mergeSharedParts(chParts, true);

  const grParts = [];
  // 铸铁纵边框 (2 条)
  for (const sz of [-0.125, 0.125]) {
    grParts.push(prepareMergedPart(new THREE.BoxGeometry(0.96, 0.014, 0.028), m4.makeTranslation(0, 0.030, sz)));
  }
  // 铸铁横向排水格栅条 (4 条，合共 6 个 Box = 72 tris 内含槽体仅 ~60–72 tris)
  for (let i = 0; i < 4; i++) {
    const gx = -0.33 + i * 0.22;
    grParts.push(prepareMergedPart(new THREE.BoxGeometry(0.042, 0.016, 0.24), m4.makeTranslation(gx, 0.031, 0)));
  }
  const drainGrateGeo = mergeSharedParts(grParts, true);

  const drainChannelMat = M.toon(0xffffff, {
    gradient: 'crisp3',
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  drainChannelMat.vertexColors = true;
  drainChannelMat.userData.shared = true;
  drainChannelMat.userData.skipAnimeOutline = true;

  const drainGrateMat = M.metal(0x525862, { roughness: 0.48, metalness: 0.72 });
  drainGrateMat.polygonOffset = true;
  drainGrateMat.polygonOffsetFactor = -2;
  drainGrateMat.polygonOffsetUnits = -3;
  drainGrateMat.userData.shared = true;
  drainGrateMat.userData.skipAnimeOutline = true;

  // --------------------------------------------------------------------------
  // 2) 马路边三分类垃圾桶组合（红/蓝/绿三连，~180 tris/实例，仅 2 drawCalls）
  //    正面朝 +Z，脚底 Y = 0
  // --------------------------------------------------------------------------
  const trashBodyParts = [];
  const trashAccentParts = [];
  const binConfigs = [
    { x: -0.44, accent: 0x3b82d6 }, // 蓝：可回收
    { x: 0.0, accent: 0xe0584d },   // 红/珊瑚：其他/有害
    { x: 0.44, accent: 0x49a868 },  // 绿：厨余
  ];
  for (let i = 0; i < binConfigs.length; i++) {
    const cfg = binConfigs[i];
    // 底部防潮底座
    trashBodyParts.push(
      prepareMergedPart(new THREE.BoxGeometry(0.36, 0.08, 0.36), m4.makeTranslation(cfg.x, 0.04, 0), 0x49505a)
    );
    // 奶油白桶身
    trashBodyParts.push(
      prepareMergedPart(new THREE.BoxGeometry(0.38, 0.62, 0.38), m4.makeTranslation(cfg.x, 0.39, 0), 0xede9e0)
    );
    // 黑色投口暗槽
    trashBodyParts.push(
      prepareMergedPart(new THREE.BoxGeometry(0.24, 0.11, 0.04), m4.makeTranslation(cfg.x, 0.78, 0.175), 0x22262c)
    );
    // 彩色斜顶盖帽（红/蓝/绿通过顶点色单 Pass 呈现！）
    trashAccentParts.push(
      prepareMergedPart(new THREE.BoxGeometry(0.40, 0.22, 0.40), m4.makeTranslation(cfg.x, 0.81, 0), cfg.accent)
    );
    // 前面分类标识色带
    trashAccentParts.push(
      prepareMergedPart(new THREE.BoxGeometry(0.32, 0.15, 0.02), m4.makeTranslation(cfg.x, 0.46, 0.196), cfg.accent)
    );
  }
  const trashBodyGeo = mergeSharedParts(trashBodyParts, false);
  const trashAccentGeo = mergeSharedParts(trashAccentParts, false);

  const trashBodyMat = M.toon(0xffffff, { gradient: 'crisp3' });
  trashBodyMat.vertexColors = true;
  trashBodyMat.userData.shared = true;

  const trashAccentMat = M.toon(0xffffff, { gradient: 'crisp3' });
  trashAccentMat.vertexColors = true;
  trashAccentMat.userData.shared = true;

  // --------------------------------------------------------------------------
  // 3) 减面立体三渲二行道树（洋紫荆粉花树 & 南国翠绿行道树 + 石材树池，~2,100 tris）
  //    脚底精准贴地 Y = 0
  // --------------------------------------------------------------------------
  // 3.1 方形石材树池 + 内部沃土（1 drawCall）
  const curbOuter = 1.44;
  const curbH = 0.15;
  const curbT = 0.13;
  const curbParts = [
    prepareMergedPart(new THREE.BoxGeometry(curbOuter, curbH, curbT), m4.makeTranslation(0, curbH / 2, curbOuter / 2 - curbT / 2), 0xe6dfd2),
    prepareMergedPart(new THREE.BoxGeometry(curbOuter, curbH, curbT), m4.makeTranslation(0, curbH / 2, -(curbOuter / 2 - curbT / 2)), 0xe6dfd2),
    prepareMergedPart(new THREE.BoxGeometry(curbT, curbH, curbOuter - curbT * 2), m4.makeTranslation(curbOuter / 2 - curbT / 2, curbH / 2, 0), 0xe6dfd2),
    prepareMergedPart(new THREE.BoxGeometry(curbT, curbH, curbOuter - curbT * 2), m4.makeTranslation(-(curbOuter / 2 - curbT / 2), curbH / 2, 0), 0xe6dfd2),
    prepareMergedPart(new THREE.BoxGeometry(curbOuter - curbT * 2, 0.09, curbOuter - curbT * 2), m4.makeTranslation(0, 0.045, 0), 0x5d4638),
  ];
  const treeCurbGeo = mergeSharedParts(curbParts, false);
  const treeCurbMat = M.toon(0xffffff, { gradient: 'crisp3' });
  treeCurbMat.vertexColors = true;
  treeCurbMat.userData.shared = true;

  // 3.2 有机曲干（3.45m 舒展主干）+ 4 根棱 + 4 主枝 + 顶枝（~280 tris）
  const trunkParts = [
    prepareMergedPart(
      buildTaperedBranchGeometry(
        [
          new THREE.Vector3(0, 0.0, 0),
          new THREE.Vector3(0.06, 1.20, -0.04),
          new THREE.Vector3(-0.04, 2.38, 0.06),
          new THREE.Vector3(0.02, 3.45, 0.0),
        ],
        0.28,
        0.16,
        5,
        6
      )
    ),
  ];
  for (let r = 0; r < 4; r++) {
    const a = (r * Math.PI) / 2 + 0.35;
    trunkParts.push(
      prepareMergedPart(
        buildTaperedBranchGeometry(
          [
            new THREE.Vector3(0, 0.36, 0),
            new THREE.Vector3(Math.cos(a) * 0.46, 0.02, Math.sin(a) * 0.46),
          ],
          0.11,
          0.034,
          2,
          5
        )
      )
    );
  }
  const boughDirs = [
    [1.56, 4.65, 0.24],
    [-1.54, 4.60, -0.20],
    [0.20, 4.68, 1.54],
    [-0.18, 4.62, -1.52],
    [0.02, 5.55, 0.02],
  ];
  for (let b = 0; b < boughDirs.length; b++) {
    const [bx, by, bz] = boughDirs[b];
    trunkParts.push(
      prepareMergedPart(
        buildTaperedBranchGeometry(
          [
            new THREE.Vector3(0.02, 3.30, 0.0),
            new THREE.Vector3(bx * 0.52, (3.30 + by) * 0.52, bz * 0.52),
            new THREE.Vector3(bx, by, bz),
          ],
          0.12,
          0.042,
          3,
          5
        )
      )
    );
  }
  const treeTrunkGeo = mergeSharedParts(trunkParts, false);
  const treeTrunkMat = M.toon(0x886258, { map: getBarkTex(), gradient: 'soft4' });
  treeTrunkMat.userData.shared = true;

  const animeTreeMats = getAnimeTreeMaterials(materials);

  // 3.3 洋紫荆粉花冠（Alpha-Cutout 曲面日漫花簇 + GPU 微风摇曳 + clay 自动同步）
  const treeBauhiniaCrownGeo = buildRoadsideCrownGeometry(4201, [0xfff8fb, 0xffe4f0, 0xefc2db], 1.0, 3.42);
  const treeBauhiniaCrownMat = animeTreeMats.treeBauhiniaCrownMat;

  // 3.4 南国翠绿行道树冠（Alpha-Cutout 曲面日漫阔叶簇）
  const treeGreenCrownGeo = buildRoadsideCrownGeometry(7309, [0xb6e682, 0x6cb86e, 0x3e7e60], 1.04, 3.48);
  const treeGreenCrownMat = animeTreeMats.treeGreenCrownMat;

  // 3.5 更多行道树种：小叶榕（宽而扁、柔深绿）、香樟（高圆、暖春绿）、黄花风铃木（柔金花冠）、垂柳（镂空柳帘冠）
  const treeBanyanCrownGeo = buildRoadsideCrownGeometry(5521, [0x98d26e, 0x4c9054, 0x2c6444], 1.32, 3.25, { yScale: 0.76, puffScale: 1.08 });
  const treeCamphorCrownGeo = buildRoadsideCrownGeometry(8813, [0xa6de76, 0x5ca660, 0x387452], 0.94, 3.55, { yScale: 1.24, puffScale: 1.04 });
  const treeGoldenCrownGeo = buildRoadsideCrownGeometry(2207, [0xfff27e, 0xf5c842, 0xd49226], 0.98, 3.42, { yScale: 1.0 });
  const treeWillowCrownGeo = buildRoadsideCrownGeometry(3301, [0xbcd98e, 0x8cc074, 0x588e62], 1.12, 3.35, { yScale: 0.80, weepingSkirt: true });
  const treeWillowCrownMat = animeTreeMats.treeGreenCrownMat;
  const treeBanyanCrownMat = animeTreeMats.treeBanyanCrownMat;
  const treeCamphorCrownMat = animeTreeMats.treeCamphorCrownMat;
  const treeGoldenCrownMat = animeTreeMats.treeGoldenCrownMat;

  // 3.6 大王椰 / 棕榈（滨江、广场点缀）：微弯细高树干 + 11 片下垂羽状叶
  const palmTrunkGeo = mergeSharedParts(
    [
      prepareMergedPart(
        buildTaperedBranchGeometry(
          [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, 2.6, 0.04), new THREE.Vector3(0.38, 5.2, 0.12), new THREE.Vector3(0.62, 7.6, 0.2)],
          0.26,
          0.16,
          10,
          7
        ),
        null,
        0xd2b893
      ),
      prepareMergedPart(new THREE.SphereGeometry(0.3, 8, 6), m4.makeTranslation(0.62, 7.55, 0.2), 0x8e7a52),
    ],
    false
  );
  const palmTrunkMat = M.toon(0xffffff, { gradient: 'soft4' });
  palmTrunkMat.vertexColors = true;
  palmTrunkMat.userData.shared = true;
  const frondParts = [];
  {
    const rnd = mulberry32(9127);
    const top = new THREE.Vector3(0.62, 7.62, 0.2);
    const N = 11;
    for (let f = 0; f < N; f++) {
      const a = (f / N) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
      const len = 3.0 + rnd() * 0.8;
      const lift = 0.5 + rnd() * 0.6;
      const droop = 1.6 + rnd() * 0.8;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const segs = 9;
      const pos = [];
      const spine = [];
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const p = top.clone().addScaledVector(dir, len * t);
        p.y += lift * t * 2.0 - (lift * 2.0 + droop) * t * t;
        spine.push(p);
      }
      for (let k = 0; k < segs; k++) {
        const t0 = k / segs;
        const t1 = (k + 1) / segs;
        const w0 = 0.62 * Math.sin(Math.PI * Math.min(1, t0 * 1.1)) * (k % 2 === 0 ? 1.0 : 0.72);
        const w1 = 0.62 * Math.sin(Math.PI * Math.min(1, t1 * 1.1)) * ((k + 1) % 2 === 0 ? 1.0 : 0.72);
        const a0 = spine[k];
        const a1 = spine[k + 1];
        for (const sgn of [1, -1]) {
          const e0 = a0.clone().addScaledVector(side, sgn * w0);
          e0.y -= w0 * 0.28;
          const e1 = a1.clone().addScaledVector(side, sgn * w1);
          e1.y -= w1 * 0.28;
          if (sgn > 0) pos.push(a0.x, a0.y, a0.z, e0.x, e0.y, e0.z, e1.x, e1.y, e1.z, a0.x, a0.y, a0.z, e1.x, e1.y, e1.z, a1.x, a1.y, a1.z);
          else pos.push(a0.x, a0.y, a0.z, e1.x, e1.y, e1.z, e0.x, e0.y, e0.z, a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, e1.x, e1.y, e1.z);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      frondParts.push(prepareMergedPart(g, null, f % 3 === 0 ? 0x62a260 : f % 3 === 1 ? 0x7eba6c : 0x98ce7e));
    }
  }
  const palmFrondGeo = mergeSharedParts(frondParts, false);
  const palmFrondMat = M.toon(0xffffff, { gradient: 'soft4', side: THREE.DoubleSide });
  palmFrondMat.vertexColors = true;
  palmFrondMat.userData.shared = true;

  // --------------------------------------------------------------------------
  // 4) 复古弯臂街角路灯（~5.65m 城市林荫高度，~120 tris/实例，夜间 lampGlowMat 暖金自发光）
  //    灯臂朝 +Z（向路中央探出），脚底 Y = 0
  // --------------------------------------------------------------------------
  const lampPoleParts = [
    prepareMergedPart(new THREE.CylinderGeometry(0.14, 0.19, 0.24, 6), m4.makeTranslation(0, 0.12, 0)),
    prepareMergedPart(new THREE.CylinderGeometry(0.092, 0.135, 0.44, 6), m4.makeTranslation(0, 0.46, 0)),
    prepareMergedPart(new THREE.CylinderGeometry(0.046, 0.072, 4.85, 6, 1, true), m4.makeTranslation(0, 2.65, 0)),
    prepareMergedPart(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 5.02, 0),
          new THREE.Vector3(0, 5.50, 0.22),
          new THREE.Vector3(0, 5.63, 0.63),
          new THREE.Vector3(0, 5.45, 0.96),
        ]),
        6,
        0.034,
        5,
        false
      )
    ),
    prepareMergedPart(new THREE.ConeGeometry(0.292, 0.15, 8), m4.makeTranslation(0, 5.40, 0.96)),
  ];
  const lampPoleGeo = mergeSharedParts(lampPoleParts, false);
  const lampPoleMat = M.metal(0x3f544e, { roughness: 0.42, metalness: 0.65 });
  lampPoleMat.userData.shared = true;

  const lampGlowGeo = mergeSharedParts(
    [prepareMergedPart(new THREE.SphereGeometry(0.152, 8, 6), m4.makeTranslation(0, 5.26, 0.96))],
    true
  );
  const lampGlowMat = M.toon(0xfff6dd, {
    emissive: 0xffdf94,
    emissiveIntensity: 0.35,
    nightEmissiveIntensity: 2.2,
  });
  lampGlowMat.userData.shared = true;

  function setTimeOfDay(tod) {
    const nf = normalizeNightFactor(tod);
    if (lampGlowMat && 'emissiveIntensity' in lampGlowMat) {
      lampGlowMat.emissiveIntensity = 0.30 + nf * 2.1;
    }
  }

  const bundle = {
    // 1. 路沿排水道 + 金属铁箅子
    drainChannelGeo,
    drainGrateGeo,
    drainChannelMat,
    drainGrateMat,
    // 2. 三分类垃圾桶组合
    trashBodyGeo,
    trashAccentGeo,
    trashBodyMat,
    trashAccentMat,
    // 3. 立体三渲二行道树（洋紫荆 + 南国翠绿 + 石材树池）
    treeCurbGeo,
    treeTrunkGeo,
    treeBauhiniaCrownGeo,
    treeGreenCrownGeo,
    treeCurbMat,
    treeTrunkMat,
    treeBauhiniaCrownMat,
    treeGreenCrownMat,
    treeWillowCrownGeo,
    treeWillowCrownMat,
    treeBanyanCrownGeo,
    treeCamphorCrownGeo,
    treeGoldenCrownGeo,
    treeBanyanCrownMat,
    treeCamphorCrownMat,
    treeGoldenCrownMat,
    palmTrunkGeo,
    palmTrunkMat,
    palmFrondGeo,
    palmFrondMat,
    // 4. 复古弯臂街角路灯
    lampPoleGeo,
    lampGlowGeo,
    lampPoleMat,
    lampGlowMat,
    // 时段联动辅助
    setTimeOfDay,
  };

  if (materials) _roadsideProtoCache.set(materials, bundle);
  else _roadsideProtoNullCache = bundle;
  return bundle;
}
