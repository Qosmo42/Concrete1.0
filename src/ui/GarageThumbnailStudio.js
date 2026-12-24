import * as THREE from 'three';
import { versionedDataUrl } from '../engine/BootSettings.js';
import { isTwoWheelerVehicle } from '../player/VehicleRegistry.js';
import { createNinebotScooter } from '../player/NinebotScooter.js';
import { classicMotoFactories } from '../player/MotorcyclesClassic.js';
import { performanceMotoFactories } from '../player/MotorcyclesPerformance.js';
import { isShared } from '../player/ProceduralAssetUtils.js';

const STUDIO_MOTO_FACTORIES = {
  ninebot: (materials, opts) => createNinebotScooter(materials, { isRemote: false, mods: opts?.mods }),
  ...classicMotoFactories,
  ...performanceMotoFactories,
};

const TEXTURE_SLOTS = [
  'map',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'lightMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
];

export function isDefaultNinebotMods(mods) {
  if (!mods || typeof mods !== 'object') return true;
  const paint = mods.paint || 'cloud_white';
  const glow = mods.underglow || 'none';
  return paint === 'cloud_white' && glow === 'none' && !mods.windscreen && !mods.spoiler;
}

export function getStaticGarageThumbnailUrl(vehicleId, opts = null) {
  if (!vehicleId) return null;
  if (vehicleId === 'ninebot' && opts?.mods && !isDefaultNinebotMods(opts.mods)) {
    return null;
  }
  return versionedDataUrl(`/public/textures/garage/${encodeURIComponent(vehicleId)}.webp`);
}

/**
 * 柳州车库 3D 离屏棚拍缩略图工作台（GarageThumbnailStudio）
 *
 * 设计原则：
 * - 优先读取预烘焙静态棚拍图（`/public/textures/garage/<id>.webp`，按内容更新缓存，兼容 COS CDN），
 *   仅在九号改装态或静态文件缺失时降级为离屏 WebGL 棚拍；
 * - 严禁创建第二个 WebGLRenderer（零额外 WebGL 上下文占用），复用主引擎 renderer 渲染至内部 640×360 WebGLRenderTarget；
 * - 独立微型棚拍场景：黄金左前 3/4 机位（方位角 38° +X 偏左前、俯仰 13°）+ 6 次迭代 8 顶点 NDC 包围盒自动居中拟合；
 * - 渲染完毕在 finally 中彻底调用 instance.dispose() 并释放所有非共享几何体、材质与 CanvasTexture，杜绝 VRAM 泄漏。
 */

const THUMB_W = 640;
const THUMB_H = 360;
const STUDIO_BG_HEX = 0xe2e4e3;
const AZIMUTH_RAD = THREE.MathUtils.degToRad(38); // +X 偏左前 3/4，完美展示车头与左舵驾驶侧
const ELEVATION_RAD = THREE.MathUtils.degToRad(13);

// 预计算 Linear(0..255) → sRGB(0..255) 查找表（Three.js 0.174 渲染至普通 RT 为线性空间）
const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

function makeGroundShadowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.06)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const MOUNT_NAME_RE = /(seatmount|ridermount|pillionmount|streetavatar)/i;

/**
 * 过滤掉灯光、光锥/光晕叠加片与乘员挂点内容，确保棚拍模型纯净且强制 Layer 0 可见；
 * 返回被移除节点列表以便 finally 阶段一并释放其非共享 GPU 资源。
 */
function sanitizeStudioModel(root) {
  const toRemove = [];
  root.traverse((o) => {
    if (o === root) return;
    if (o.isLight || o.isSprite) {
      toRemove.push(o);
      return;
    }
    if (o.userData && (o.userData.keepWorldLayer || o.userData.isOutline)) {
      toRemove.push(o);
      return;
    }
    if (typeof o.name === 'string' && MOUNT_NAME_RE.test(o.name)) {
      // 清空座位挂点里的乘员，但保留空组本身
      if (o.name.toLowerCase().includes('avatar')) {
        toRemove.push(o);
      } else {
        for (const ch of [...o.children]) toRemove.push(ch);
      }
      return;
    }
    if (o.isMesh && o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some((m) => m && m.blending === THREE.AdditiveBlending)) {
        toRemove.push(o);
        return;
      }
      o.frustumCulled = false;
      o.layers.set(0);
    } else {
      o.layers.set(0);
    }
  });
  for (const node of toRemove) {
    if (node.parent) node.parent.remove(node);
  }
  return toRemove;
}

/**
 * 计算纯净可见网格的精确包围盒
 */
function computeMeshBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (!o.geometry.boundingBox) return;
    tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    box.union(tmp);
  });
  return box;
}

function collectLibraryMaterials(materials) {
  const set = new Set();
  if (materials && materials.materials && typeof materials.materials === 'object') {
    for (const m of Object.values(materials.materials)) {
      if (m) set.add(m);
    }
  }
  return set;
}

function isProtectedResource(res, libMatSet) {
  if (!res) return true;
  if (libMatSet && libMatSet.has(res)) return true;
  if (isShared(res)) return true;
  if (res.userData && res.userData.shared === true) return true;
  return false;
}

function disposeNonSharedTree(root, libMatSet, seen = new Set()) {
  if (!root || typeof root.traverse !== 'function') return;
  const disposeTex = (tex) => {
    if (!tex || !tex.isTexture || seen.has(tex)) return;
    seen.add(tex);
    if (isProtectedResource(tex, libMatSet)) return;
    if (typeof tex.dispose === 'function') tex.dispose();
  };
  const disposeMat = (mat) => {
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    if (isProtectedResource(mat, libMatSet)) return;
    for (let i = 0; i < TEXTURE_SLOTS.length; i++) {
      disposeTex(mat[TEXTURE_SLOTS[i]]);
    }
    if (typeof mat.dispose === 'function') mat.dispose();
  };
  root.traverse((o) => {
    if (o.isInstancedMesh && typeof o.dispose === 'function' && !seen.has(o)) {
      seen.add(o);
      o.dispose();
    }
    const geo = o.geometry;
    if (geo && !seen.has(geo)) {
      seen.add(geo);
      if (!isProtectedResource(geo, libMatSet) && typeof geo.dispose === 'function') {
        geo.dispose();
      }
    }
    if (o.material) {
      if (Array.isArray(o.material)) {
        for (let i = 0; i < o.material.length; i++) disposeMat(o.material[i]);
      } else {
        disposeMat(o.material);
      }
    }
    if (o.isLight && o.shadow && o.shadow.map) {
      o.shadow.map.dispose();
      o.shadow.map = null;
    }
  });
}

export function createGarageThumbnailStudio({ renderer, materials, samples = 0 } = {}) {
  const cache = new Map();
  const failedStaticIds = new Set();
  const pendingLoads = new Map();
  const libMatSet = collectLibraryMaterials(materials);
  let disposed = false;

  // 离屏 RenderTarget（按需懒创建，全部使用预烘焙静态图时零 RT VRAM 占用）
  let rt = null;
  let pixelBuf = null;
  function ensureRT() {
    if (rt) return rt;
    rt = new THREE.WebGLRenderTarget(THUMB_W, THUMB_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      // Offline baking requests MSAA. Live fallback thumbnails keep their normal budget.
      samples: Math.min(samples, renderer.capabilities.maxSamples || 0),
    });
    pixelBuf = new Uint8Array(THUMB_W * THUMB_H * 4);
    return rt;
  }

  // 独立微型棚拍场景与黄金左前 3/4 相机
  const studioScene = new THREE.Scene();
  studioScene.background = new THREE.Color(STUDIO_BG_HEX);

  const camera = new THREE.PerspectiveCamera(26, THUMB_W / THUMB_H, 0.05, 100);
  camera.layers.set(0);

  // 棚拍三点式柔和光（半球柔光 + 同侧主方向光 + 轻背光轮廓）
  const hemiLight = new THREE.HemisphereLight(0xf6f8ff, 0x77736d, 1.35);
  const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.3);
  keyLight.position.set(5.5, 7.2, 6.4);
  const rimLight = new THREE.DirectionalLight(0xe6f0ff, 0.55);
  rimLight.position.set(-5.2, 4.0, -5.8);
  studioScene.add(hemiLight, keyLight, rimLight);

  // 车底 64×64 径向渐变柔和椭圆接地影（按需懒创建，拍摄完毕即释，0 静默显存残留）
  let shadowTex = null;
  let shadowGeo = null;
  let shadowMat = null;
  let shadowPlane = null;

  function ensureShadowStage() {
    if (shadowPlane) return shadowPlane;
    shadowTex = makeGroundShadowTexture();
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
    });
    shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    studioScene.add(shadowPlane);
    return shadowPlane;
  }

  function releaseScratchGpu() {
    if (rt) {
      rt.dispose();
      rt = null;
    }
    pixelBuf = null;
    if (shadowPlane) {
      studioScene.remove(shadowPlane);
      shadowPlane = null;
    }
    if (shadowGeo) {
      shadowGeo.dispose();
      shadowGeo = null;
    }
    if (shadowMat) {
      shadowMat.dispose();
      shadowMat = null;
    }
    if (shadowTex) {
      shadowTex.dispose();
      shadowTex = null;
    }
    if (outCanvas) {
      outCanvas.width = 0;
      outCanvas.height = 0;
      outCanvas = null;
    }
    outCtx = null;
    outImageData = null;
  }

  const stageHolder = new THREE.Group();
  studioScene.add(stageHolder);

  // 复用的 2D Canvas（零重复分配）
  let outCanvas = null;
  let outCtx = null;
  let outImageData = null;

  const ensureCanvas = () => {
    if (outCanvas || typeof document === 'undefined') return outCanvas;
    outCanvas = document.createElement('canvas');
    outCanvas.width = THUMB_W;
    outCanvas.height = THUMB_H;
    outCtx = outCanvas.getContext('2d');
    outImageData = outCtx.createImageData(THUMB_W, THUMB_H);
    return outCanvas;
  };

  // 方向向量（黄金左前 3/4：方位 38° +X 偏左前，俯仰 13°）
  const viewDir = new THREE.Vector3(
    Math.sin(AZIMUTH_RAD) * Math.cos(ELEVATION_RAD),
    Math.sin(ELEVATION_RAD),
    Math.cos(AZIMUTH_RAD) * Math.cos(ELEVATION_RAD)
  ).normalize();

  const corners = Array.from({ length: 8 }, () => new THREE.Vector3());
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();
  const tmpSize = new THREE.Vector3();
  const prevClearColor = new THREE.Color();

  /**
   * 6 次迭代 8 顶点 NDC 投影自动居中缩放拟合
   */
  function fitCameraToBox(box) {
    box.getCenter(tmpCenter);
    box.getSize(tmpSize);

    const min = box.min;
    const max = box.max;
    corners[0].set(min.x, min.y, min.z);
    corners[1].set(min.x, min.y, max.z);
    corners[2].set(min.x, max.y, min.z);
    corners[3].set(min.x, max.y, max.z);
    corners[4].set(max.x, min.y, min.z);
    corners[5].set(max.x, min.y, max.z);
    corners[6].set(max.x, max.y, min.z);
    corners[7].set(max.x, max.y, max.z);

    const target = tmpCenter.clone();
    let dist = Math.max(2.2, tmpSize.length() * 1.45);
    const proj = new THREE.Vector3();

    for (let iter = 0; iter < 6; iter++) {
      camera.position.copy(target).addScaledVector(viewDir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < 8; i++) {
        proj.copy(corners[i]).project(camera);
        if (proj.x < minX) minX = proj.x;
        if (proj.x > maxX) maxX = proj.x;
        if (proj.y < minY) minY = proj.y;
        if (proj.y > maxY) maxY = proj.y;
      }

      const spanX = Math.max(0.05, maxX - minX);
      const spanY = Math.max(0.05, maxY - minY);
      const fill = Math.max(spanX, spanY);
      dist *= fill / 1.56;

      // 微调观察中心使投影居中并给车底接地影留出极轻微呼吸空间
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5 - 0.03;
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
      const halfW = halfH * camera.aspect;
      tmpRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      target.addScaledVector(tmpRight, cx * halfW * 0.55);
      target.addScaledVector(tmpUp, cy * halfH * 0.55);
    }

    camera.position.copy(target).addScaledVector(viewDir, dist);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  /**
   * 解析外部传入的 factory 函数或 live 3D 对象，产出互不干扰的纯净棚拍根节点
   */
  function resolvePreviewModel(vehicleId, sourceObj, opts = null) {
    // 优先使用自带完整 instance.dispose() 的两轮车工厂（确保共享原型 VBO 剥离后再安全销毁）
    const effectiveSource = STUDIO_MOTO_FACTORIES[vehicleId] || sourceObj || null;
    if (!effectiveSource) return null;
    let produced = null;
    let instance = null;
    let isCloned = false;

    if (typeof effectiveSource === 'function') {
      const res = effectiveSource(materials, opts);
      if (!res) return null;
      if (res.isObject3D) {
        produced = res;
      } else if (res.group && res.group.isObject3D) {
        instance = res;
        produced = res.group;
      }
    } else if (effectiveSource.isObject3D) {
      produced = effectiveSource.clone(true);
      isCloned = true;
    } else if (effectiveSource.group && effectiveSource.group.isObject3D) {
      produced = effectiveSource.group.clone(true);
      isCloned = true;
    }

    if (!produced) return null;

    if (instance && opts?.mods && typeof instance.applyMods === 'function') {
      instance.applyMods(opts.mods);
    }

    // 针对独立工厂创建的 AE86 或两轮电驴/摩托，设置优雅帅气的棚拍定妆姿态
    if (instance && vehicleId === 'ae86') {
      if (typeof instance.setHeadlights === 'function') instance.setHeadlights(true);
      if (typeof instance.update === 'function') {
        for (let i = 0; i < 24; i++) {
          instance.update(0.025, { headlightsOn: true, speed: 0, steer: 0.24, isNight: false });
        }
      }
    } else if (
      instance &&
      (vehicleId === 'ninebot' || instance.isMotorcycle || isTwoWheelerVehicle(vehicleId))
    ) {
      if (instance.parts?.kickstand) instance.parts.kickstand.visible = true;
      if (instance.parts?.lean) instance.parts.lean.rotation.z = 0.06;
      if (instance.parts?.frontFork) instance.parts.frontFork.rotation.y = 0.16;
      if (typeof instance.setHeadlights === 'function') instance.setHeadlights(true);
      if (typeof instance.updateLights === 'function') {
        instance.updateLights(0.016, { headlightsOn: true, braking: false, hazardsOn: false, isNight: false });
      } else if (typeof instance.update === 'function') {
        instance.update(0.016, { headlightsOn: true, braking: false, hazardsOn: false, speed: 0, steer: 0.16, isNight: false });
      }
    }

    // 重置根变换，过滤灯光/光锥/乘员，确保全网格位于 Layer 0
    produced.position.set(0, 0, 0);
    produced.rotation.set(0, vehicleId === 'nightvan' ? Math.PI : 0, 0);
    produced.scale.set(1, 1, 1);
    const removedNodes = sanitizeStudioModel(produced);
    return { model: produced, instance, isCloned, removedNodes };
  }

  function disposeResolvedModel(resolved) {
    stageHolder.clear();
    if (!resolved || resolved.isCloned) return;
    const seen = new Set();
    const skeletons = new Set();
    if (resolved.model && typeof resolved.model.traverse === 'function') {
      resolved.model.traverse((o) => {
        if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
      });
    }
    if (Array.isArray(resolved.removedNodes)) {
      for (let i = 0; i < resolved.removedNodes.length; i++) {
        resolved.removedNodes[i]?.traverse?.((o) => {
          if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
        });
      }
    }
    if (resolved.instance && typeof resolved.instance.dispose === 'function') {
      try {
        resolved.instance.dispose();
      } catch (err) {
        console.warn('[GarageThumbnailStudio] instance.dispose() failed:', err);
      }
    }
    for (const skel of skeletons) {
      if (!seen.has(skel)) {
        seen.add(skel);
        try {
          skel.dispose?.();
        } catch {
          /* ignore */
        }
      }
    }
    if (resolved.model) {
      disposeNonSharedTree(resolved.model, libMatSet, seen);
    }
    if (Array.isArray(resolved.removedNodes)) {
      for (let i = 0; i < resolved.removedNodes.length; i++) {
        disposeNonSharedTree(resolved.removedNodes[i], libMatSet, seen);
      }
    }
  }

  function getCached(vehicleId) {
    return cache.get(vehicleId) || null;
  }

  function invalidate(vehicleId) {
    if (vehicleId) {
      cache.delete(vehicleId);
      pendingLoads.delete(vehicleId);
    } else {
      cache.clear();
      pendingLoads.clear();
    }
  }

  function renderThumbnail(vehicleId, sourceObj, opts = null) {
    if (disposed || !vehicleId) return null;
    const forceLive = Boolean(opts && opts.forceLive);
    if (!forceLive && cache.has(vehicleId)) return cache.get(vehicleId);
    if (!renderer || typeof renderer.render !== 'function' || typeof renderer.readRenderTargetPixels !== 'function') {
      return null;
    }
    if (!ensureCanvas()) return null;

    const resolved = resolvePreviewModel(vehicleId, sourceObj, opts);
    if (!resolved || !resolved.model) return null;
    const model = resolved.model;

    stageHolder.clear();
    stageHolder.add(model);

    // 将模型底面精确贴合 y = 0、水平中心对齐 (0, 0)
    const rawBox = computeMeshBox(model);
    if (rawBox.isEmpty()) {
      disposeResolvedModel(resolved);
      return null;
    }
    rawBox.getCenter(tmpCenter);
    model.position.set(-tmpCenter.x, -rawBox.min.y, -tmpCenter.z);

    const alignedBox = computeMeshBox(model);
    alignedBox.getSize(tmpSize);

    // 适配车底柔和椭圆接地影尺寸
    const activeShadowPlane = ensureShadowStage();
    activeShadowPlane.scale.set(
      Math.max(0.65, tmpSize.x * 1.42),
      Math.max(0.85, tmpSize.z * 1.24),
      1
    );
    activeShadowPlane.position.set(0, 0.002, 0);

    // 6 次迭代包围盒 NDC 居中拟合
    fitCameraToBox(alignedBox);

    const targetRT = ensureRT();

    // 完整保存并恢复主 renderer 状态（保证主场景 0 闪烁、0 副作用）
    const prevRT = renderer.getRenderTarget();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : false;
    const prevShadowNeeds = renderer.shadowMap ? renderer.shadowMap.needsUpdate : false;
    const prevToneMapping = renderer.toneMapping;
    const prevExposure = renderer.toneMappingExposure;
    const prevColorSpace = renderer.outputColorSpace;
    const prevXrEnabled = renderer.xr ? renderer.xr.enabled : false;

    const mimeType = (opts && typeof opts.mimeType === 'string' && opts.mimeType) || 'image/jpeg';
    const quality = opts && Number.isFinite(opts.quality) ? opts.quality : 0.90;

    let dataUrl = null;
    try {
      if (renderer.xr) renderer.xr.enabled = false;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
      }
      renderer.autoClear = true;
      renderer.setRenderTarget(targetRT);
      renderer.setClearColor(STUDIO_BG_HEX, 1);
      renderer.clear(true, true, false);
      renderer.render(studioScene, camera);
      renderer.readRenderTargetPixels(targetRT, 0, 0, THUMB_W, THUMB_H, pixelBuf);

      // 垂直翻转（WebGL 原点左下 → Canvas 原点左上）+ 精确 Linear→sRGB 编码
      const dst = outImageData.data;
      const rowBytes = THUMB_W * 4;
      for (let y = 0; y < THUMB_H; y++) {
        const srcRow = (THUMB_H - 1 - y) * rowBytes;
        const dstRow = y * rowBytes;
        for (let x = 0; x < rowBytes; x += 4) {
          dst[dstRow + x] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x]];
          dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 1]];
          dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 2]];
          dst[dstRow + x + 3] = 255;
        }
      }
      outCtx.putImageData(outImageData, 0, 0);
      dataUrl = outCanvas.toDataURL(mimeType, quality);
      cache.set(vehicleId, dataUrl);
    } catch (err) {
      console.warn('[GarageThumbnailStudio] Thumbnail render failed for', vehicleId, err);
    } finally {
      disposeResolvedModel(resolved);
      releaseScratchGpu();
      renderer.setRenderTarget(prevRT);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
      renderer.toneMapping = prevToneMapping;
      renderer.toneMappingExposure = prevExposure;
      renderer.outputColorSpace = prevColorSpace;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = prevShadowAuto;
        renderer.shadowMap.needsUpdate = prevShadowNeeds;
      }
      if (renderer.xr) renderer.xr.enabled = prevXrEnabled;
    }

    return dataUrl;
  }

  /**
   * 异步获取缩略图：优先复用预烘焙静态图（/public/textures/garage/<id>.webp），
   * 仅当静态图缺失或九号处于自定义涂装/改装态时降级为离屏棚拍渲染。
   */
  function loadThumbnail(vehicleId, sourceObj, opts = null) {
    if (disposed || !vehicleId) return Promise.resolve(null);
    const forceLive = Boolean(opts && opts.forceLive);
    if (!forceLive && cache.has(vehicleId)) {
      return Promise.resolve(cache.get(vehicleId));
    }
    if (!forceLive && pendingLoads.has(vehicleId)) {
      return pendingLoads.get(vehicleId);
    }

    const staticUrl = !forceLive && !failedStaticIds.has(vehicleId)
      ? getStaticGarageThumbnailUrl(vehicleId, opts)
      : null;

    const task = new Promise((resolve) => {
      const renderLiveAsync = () => {
        const run = () => {
          if (disposed) {
            resolve(null);
            return;
          }
          const url = renderThumbnail(vehicleId, sourceObj, { ...(opts || {}), forceLive: true });
          resolve(url);
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(run);
        } else {
          setTimeout(run, 0);
        }
      };

      if (staticUrl && typeof Image !== 'undefined') {
        // 静态 .webp 直接使用 URL，不经 FileReader 转 base64 膨胀内存
        const img = new Image();
        img.decoding = 'async';
        const cleanup = () => {
          img.onload = null;
          img.onerror = null;
        };
        img.onload = () => {
          cleanup();
          if (disposed) {
            resolve(null);
            return;
          }
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            cache.set(vehicleId, staticUrl);
            resolve(staticUrl);
          } else {
            failedStaticIds.add(vehicleId);
            renderLiveAsync();
          }
        };
        img.onerror = () => {
          cleanup();
          if (disposed) {
            resolve(null);
            return;
          }
          failedStaticIds.add(vehicleId);
          renderLiveAsync();
        };
        img.src = staticUrl;
      } else {
        renderLiveAsync();
      }
    }).finally(() => {
      pendingLoads.delete(vehicleId);
    });

    pendingLoads.set(vehicleId, task);
    return task;
  }

  function dispose() {
    disposed = true;
    cache.clear();
    pendingLoads.clear();
    failedStaticIds.clear();
    stageHolder.clear();
    releaseScratchGpu();
  }

  return {
    renderThumbnail,
    loadThumbnail,
    getStaticUrl: getStaticGarageThumbnailUrl,
    markStaticFailed(id) {
      if (id) failedStaticIds.add(id);
    },
    isStaticFailed(id) {
      return Boolean(id && failedStaticIds.has(id));
    },
    getCached,
    invalidate,
    dispose,
  };
}
