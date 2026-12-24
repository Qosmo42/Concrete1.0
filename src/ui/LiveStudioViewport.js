import * as THREE from 'three';
import { createStudioReadback, studioProgramsReady, releaseAfterCompile } from './StudioReadback.js';
import { isShared } from '../player/ProceduralAssetUtils.js';

/**
 * 网上柳州 · 通用实时 3D 展台视口（LiveStudioViewport）
 *
 * 严格遵循单 WebGLRenderer 架构与共享资产释放铁律：
 * - 复用主引擎 `engine.renderer` + 私有离屏 `THREE.WebGLRenderTarget`（0 第二个 WebGLRenderer）
 * - `try ... finally` 100% 完整保存并恢复主 renderer 状态（RT / clear / autoClear / shadowMap /
 *   toneMapping / exposure / colorSpace / xr / scissor / viewport），主场景零闪烁、零副作用
 * - 私有离屏展台仅使用 HemisphereLight + 2x DirectionalLight（0 PointLight / 0 SpotLight）
 * - 精确 Linear → sRGB 查表 + 垂直翻转写入 2D Canvas，呈现高保真卡通渲染色彩
 * - 交互式 360° 鼠标/触摸拖拽旋转 + 滚轮/双指缩放 + 预设相机平滑补间 + 自动缓慢转盘展示
 * - 亮色展厅 / 暗夜霓虹展厅双背景（适配底盘灯、灯带、特效实时预览）
 * - `isShared()` 共享几何/材质/贴图释放保护，杜绝误删全局共享 VBO 或材质库
 */

// 精确 Linear → sRGB 8-bit 查表（与 GarageThumbnailStudio / CharacterCreator 1:1 一致）
const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const lin = i / 255;
  const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

const TEXTURE_SLOTS = Object.freeze([
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
]);

const LIGHT_BG_DEFAULT = 0xe9eef5;
const DARK_BG_DEFAULT = 0x101522;
const DEFAULT_MAX_RT_W = 840;
const DEFAULT_MAX_RT_H = 640;
const DEFAULT_MIN_FRAME_MS = 28; // ~35fps 顺滑展台预览，兼顾主渲染器开销
const AUTO_SPIN_RESUME_DELAY = 2.2;

/**
 * 预设相机机位（坐标系：模型车头朝 +Z，车尾朝 -Z，+Y 向上，+X 为左侧）
 * - azimuth: 水平方位角（rad），0 为正前方(+Z)，Math.PI 为正后方(-Z)
 * - elevation: 俯仰角（rad），正值自上向下俯视
 * - distMul: 基于包围盒自动拟合距离的倍率（<1 拉近特写，>1 拉远全景）
 * - targetOffsetRatio: [rx, ry, rz]，按模型包围盒尺寸比例微调注视点
 * - pauseAutoSpin: 是否在切入该机位时暂停自动旋转（如车牌特写方便实时输入查看）
 */
export const STUDIO_CAMERA_PRESETS = Object.freeze({
  hero_34: Object.freeze({
    azimuth: 0.66,
    elevation: 0.24,
    distMul: 1.0,
    targetOffsetRatio: Object.freeze([0, -0.02, 0]),
    pauseAutoSpin: false,
  }),
  front: Object.freeze({
    azimuth: 0.0,
    elevation: 0.16,
    distMul: 0.96,
    targetOffsetRatio: Object.freeze([0, -0.02, 0]),
    pauseAutoSpin: false,
  }),
  rear_plate: Object.freeze({
    azimuth: Math.PI,
    elevation: 0.12,
    distMul: 0.56,
    targetOffsetRatio: Object.freeze([0, -0.14, -0.34]),
    pauseAutoSpin: true,
  }),
  rear_34: Object.freeze({
    azimuth: 2.52,
    elevation: 0.2,
    distMul: 1.08,
    targetOffsetRatio: Object.freeze([0, -0.04, -0.08]),
    pauseAutoSpin: false,
  }),
  underglow: Object.freeze({
    azimuth: 0.58,
    elevation: 0.1,
    distMul: 1.08,
    targetOffsetRatio: Object.freeze([0, -0.2, 0]),
    pauseAutoSpin: false,
  }),
  side_stall: Object.freeze({
    azimuth: 1.18,
    elevation: 0.22,
    distMul: 1.18,
    targetOffsetRatio: Object.freeze([0.04, 0.03, 0]),
    pauseAutoSpin: false,
  }),
  closeup: Object.freeze({
    azimuth: 0.42,
    elevation: 0.18,
    distMul: 0.72,
    targetOffsetRatio: Object.freeze([0, 0.02, 0]),
    pauseAutoSpin: false,
  }),
  top_angle: Object.freeze({
    azimuth: 0.72,
    elevation: 0.58,
    distMul: 1.16,
    targetOffsetRatio: Object.freeze([0, -0.04, 0]),
    pauseAutoSpin: false,
  }),
});

function makeGroundShadowTexture() {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const g = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.48);
  g.addColorStop(0.0, 'rgba(18, 26, 40, 0.40)');
  g.addColorStop(0.45, 'rgba(18, 26, 40, 0.22)');
  g.addColorStop(0.78, 'rgba(18, 26, 40, 0.06)');
  g.addColorStop(1.0, 'rgba(18, 26, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePedestalDiscTexture(dark = false) {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(half, half, size * 0.05, half, half, size * 0.49);
  if (dark) {
    grad.addColorStop(0.0, 'rgba(34, 45, 70, 0.92)');
    grad.addColorStop(0.76, 'rgba(22, 29, 46, 0.88)');
    grad.addColorStop(0.92, 'rgba(56, 189, 248, 0.34)');
    grad.addColorStop(0.97, 'rgba(56, 189, 248, 0.08)');
    grad.addColorStop(1.0, 'rgba(16, 21, 34, 0.0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.86)');
    grad.addColorStop(0.78, 'rgba(226, 234, 244, 0.78)');
    grad.addColorStop(0.92, 'rgba(148, 163, 184, 0.32)');
    grad.addColorStop(0.97, 'rgba(148, 163, 184, 0.08)');
    grad.addColorStop(1.0, 'rgba(233, 238, 245, 0.0)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();

  // 精细外圈刻线增强展台质感
  ctx.strokeStyle = dark ? 'rgba(125, 211, 252, 0.42)' : 'rgba(100, 116, 139, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(half, half, size * 0.445, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 跨所有 LiveStudioViewport 实例共享的展台平面几何与底座/阴影贴图（引用计数为 0 时立刻释放 GPU 资源）
const _sharedStageAssets = {
  refs: 0,
  planeGeo: null,
  shadowTex: null,
  pedestalTexLight: null,
  pedestalTexDark: null,
};

function acquireSharedStageAssets() {
  _sharedStageAssets.refs++;
  if (!_sharedStageAssets.planeGeo) {
    _sharedStageAssets.planeGeo = new THREE.PlaneGeometry(1, 1);
    _sharedStageAssets.planeGeo.userData.shared = true;
  }
  if (!_sharedStageAssets.shadowTex) {
    const tex = makeGroundShadowTexture();
    if (tex) tex.userData.shared = true;
    _sharedStageAssets.shadowTex = tex;
  }
  if (!_sharedStageAssets.pedestalTexLight) {
    const tex = makePedestalDiscTexture(false);
    if (tex) tex.userData.shared = true;
    _sharedStageAssets.pedestalTexLight = tex;
  }
  if (!_sharedStageAssets.pedestalTexDark) {
    const tex = makePedestalDiscTexture(true);
    if (tex) tex.userData.shared = true;
    _sharedStageAssets.pedestalTexDark = tex;
  }
  return _sharedStageAssets;
}

function releaseSharedStageAssets() {
  if (_sharedStageAssets.refs <= 0) return;
  _sharedStageAssets.refs--;
  if (_sharedStageAssets.refs === 0) {
    if (_sharedStageAssets.planeGeo) {
      _sharedStageAssets.planeGeo.dispose();
      _sharedStageAssets.planeGeo = null;
    }
    if (_sharedStageAssets.shadowTex) {
      _sharedStageAssets.shadowTex.dispose();
      _sharedStageAssets.shadowTex = null;
    }
    if (_sharedStageAssets.pedestalTexLight) {
      _sharedStageAssets.pedestalTexLight.dispose();
      _sharedStageAssets.pedestalTexLight = null;
    }
    if (_sharedStageAssets.pedestalTexDark) {
      _sharedStageAssets.pedestalTexDark.dispose();
      _sharedStageAssets.pedestalTexDark = null;
    }
  }
}

function collectLibraryMaterials(materials) {
  const set = new Set();
  if (!materials || typeof materials !== 'object') return set;
  for (const val of Object.values(materials)) {
    if (val && val.isMaterial) set.add(val);
  }
  if (materials.materials && typeof materials.materials === 'object') {
    for (const val of Object.values(materials.materials)) {
      if (val && val.isMaterial) set.add(val);
    }
  }
  return set;
}

function isProtectedResource(res, libMatSet) {
  if (!res) return true;
  if (isShared(res)) return true;
  if (res.userData && res.userData.shared === true) return true;
  if (libMatSet && libMatSet.has(res)) return true;
  return false;
}

/**
 * 安全销毁非共享的 3D 子树（严格保护共享几何、材质与贴图）
 */
export function disposeStudioTree(root, libMatSet = null, seen = new Set()) {
  if (!root || typeof root.traverse !== 'function') return;

  const disposeTex = (tex) => {
    if (!tex || seen.has(tex) || isProtectedResource(tex, libMatSet)) return;
    seen.add(tex);
    if (typeof tex.dispose === 'function') tex.dispose();
  };

  const disposeMat = (mat) => {
    if (!mat || seen.has(mat) || isProtectedResource(mat, libMatSet)) return;
    seen.add(mat);
    for (let i = 0; i < TEXTURE_SLOTS.length; i++) {
      const slot = mat[TEXTURE_SLOTS[i]];
      if (slot && slot.isTexture) disposeTex(slot);
    }
    if (typeof mat.dispose === 'function') mat.dispose();
  };

  root.traverse((obj) => {
    if (obj.isInstancedMesh && !seen.has(obj) && !isProtectedResource(obj, libMatSet)) {
      seen.add(obj);
      if (typeof obj.dispose === 'function') obj.dispose();
    }
    if (obj.isSkinnedMesh && obj.skeleton && !seen.has(obj.skeleton)) {
      seen.add(obj.skeleton);
      if (typeof obj.skeleton.dispose === 'function') obj.skeleton.dispose();
    }
    if (obj.geometry && !seen.has(obj.geometry) && !isProtectedResource(obj.geometry, libMatSet)) {
      seen.add(obj.geometry);
      if (typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i++) disposeMat(obj.material[i]);
      } else {
        disposeMat(obj.material);
      }
    }
    if (obj.isLight && obj.shadow && obj.shadow.map) {
      obj.shadow.map.dispose();
      obj.shadow.map = null;
    }
    if (obj.userData && !isProtectedResource(obj, libMatSet)) {
      if (Array.isArray(obj.userData.disposables) && obj.userData.disposables.length > 0) {
        const list = obj.userData.disposables;
        for (let i = 0; i < list.length; i++) {
          if (typeof list[i] === 'function') {
            try {
              list[i]();
            } catch {
              /* ignore */
            }
          }
        }
        list.length = 0;
      }
      if (typeof obj.userData.dispose === 'function' && !seen.has(obj.userData.dispose)) {
        seen.add(obj.userData.dispose);
        try {
          obj.userData.dispose();
        } catch {
          /* ignore */
        }
      }
    }
  });
}

function computeMeshBox(root, { ignoreAdditive = false } = {}) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const childBox = new THREE.Box3();
  const fallbackBox = new THREE.Box3();

  root.traverse((obj) => {
    if (!obj.visible) return;
    if (!obj.isMesh && !obj.isInstancedMesh) return;
    if (obj.userData && obj.userData.studioIgnoreBounds) return;
    const geom = obj.geometry;
    if (!geom) return;
    if (!geom.boundingBox) geom.computeBoundingBox();
    if (!geom.boundingBox || geom.boundingBox.isEmpty()) return;

    childBox.copy(geom.boundingBox).applyMatrix4(obj.matrixWorld);
    fallbackBox.union(childBox);

    if (ignoreAdditive) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isAdd = mats.some((m) => m && m.blending === THREE.AdditiveBlending);
      if (isAdd) return;
    }
    box.union(childBox);
  });

  return box.isEmpty() ? fallbackBox : box;
}

function sanitizeStudioModel(root, { keepAdditive = true } = {}) {
  const toRemove = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (obj.layers) obj.layers.set(0);
    if (obj.isLight) {
      toRemove.push(obj);
      return;
    }
    if (
      obj.userData &&
      (obj.userData.isOutline ||
        obj.userData.seatAvatar ||
        obj.userData.isLightCone ||
        obj.userData.studioExclude)
    ) {
      toRemove.push(obj);
      return;
    }
    if (!keepAdditive && obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (mats.some((m) => m && m.blending === THREE.AdditiveBlending)) {
        toRemove.push(obj);
      }
    }
  });
  for (let i = 0; i < toRemove.length; i++) {
    toRemove[i].parent?.remove(toRemove[i]);
  }
  return toRemove;
}

function shortestAngleDiff(current, target) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function resolvePresetSpec(presetOrObj) {
  if (!presetOrObj) return STUDIO_CAMERA_PRESETS.hero_34;
  if (typeof presetOrObj === 'string') {
    return STUDIO_CAMERA_PRESETS[presetOrObj] || STUDIO_CAMERA_PRESETS.hero_34;
  }
  if (typeof presetOrObj === 'object') {
    return {
      azimuth: Number.isFinite(presetOrObj.azimuth) ? presetOrObj.azimuth : STUDIO_CAMERA_PRESETS.hero_34.azimuth,
      elevation: Number.isFinite(presetOrObj.elevation) ? presetOrObj.elevation : STUDIO_CAMERA_PRESETS.hero_34.elevation,
      distMul: Number.isFinite(presetOrObj.distMul) ? presetOrObj.distMul : 1.0,
      targetOffsetRatio: Array.isArray(presetOrObj.targetOffsetRatio)
        ? presetOrObj.targetOffsetRatio
        : [0, 0, 0],
      pauseAutoSpin: Boolean(presetOrObj.pauseAutoSpin),
    };
  }
  return STUDIO_CAMERA_PRESETS.hero_34;
}

/**
 * 创建实时 3D 展台视口实例
 *
 * @param {object} options
 * @param {THREE.WebGLRenderer} [options.renderer] 主渲染器（或传 engine）
 * @param {object} [options.engine] 主游戏引擎实例（自动读取 engine.renderer）
 * @param {HTMLElement} [options.container] 挂载 2D 显示画布的容器（可选，也可自行挂载 getCanvas()）
 * @param {object} [options.materials] 共享材质库（释放模型时自动跳过保护）
 * @param {number} [options.width] 固定画布逻辑宽度（不传则自动跟随 container）
 * @param {number} [options.height] 固定画布逻辑高度（不传则自动跟随 container）
 * @param {number} [options.maxWidth=840] RT 最大像素宽度
 * @param {number} [options.maxHeight=640] RT 最大像素高度
 * @param {number} [options.maxDpr=1.25] RT 最大 DPR（兼顾清晰度与 readPixels 性能）
 * @param {number} [options.fov=28] 展台透视相机垂直视场角
 * @param {number} [options.minZoom=0.38] 最小缩放倍率
 * @param {number} [options.maxZoom=2.25] 最大缩放倍率
 * @param {boolean} [options.darkBackdrop=false] 是否启用暗夜霓虹展厅背景
 * @param {number} [options.backgroundColor=0xe9eef5] 亮色展厅背景色
 * @param {number} [options.darkBackgroundColor=0x101522] 暗夜展厅背景色
 * @param {boolean} [options.showPedestal=true] 是否显示圆形展台底座与接地柔影
 * @param {boolean} [options.autoSpin=true] 是否开启柔和自动转盘
 * @param {number} [options.autoSpinSpeed=0.28] 自动转盘角速度（rad/s）
 * @param {string|object} [options.initialPreset='hero_34'] 初始机位预设
 * @param {boolean} [options.asyncReadback=false] 动画使用异步像素读回
 * @param {number} [options.minFrameIntervalMs=28] 帧率节流间隔（ms）
 * @param {function} [options.onTick] 每帧渲染前钩子 `(dt, model, studioScene, api) => void`
 * @param {boolean} [options.autoStart=true] 挂载后是否自动启动渲染循环
 */
export function createLiveStudioViewport(options = {}) {
  const renderer = options.renderer || options.engine?.renderer || null;
  const container = options.container || null;
  const libMatSet = collectLibraryMaterials(options.materials);

  const maxRtW = Math.max(128, Math.round(options.maxWidth || DEFAULT_MAX_RT_W));
  const maxRtH = Math.max(128, Math.round(options.maxHeight || DEFAULT_MAX_RT_H));
  const maxDpr = clamp(Number(options.maxDpr) || 1.25, 0.75, 2.0);
  const minZoom = clamp(Number(options.minZoom) || 0.38, 0.2, 1.0);
  const maxZoom = clamp(Number(options.maxZoom) || 2.25, 1.1, 4.0);
  const minFrameMs = Math.max(12, Number(options.minFrameIntervalMs) || DEFAULT_MIN_FRAME_MS);

  const lightBgColor = new THREE.Color(options.backgroundColor ?? LIGHT_BG_DEFAULT);
  const darkBgColor = new THREE.Color(options.darkBackgroundColor ?? DARK_BG_DEFAULT);

  let isDark = Boolean(options.darkBackdrop);
  let showPedestal = options.showPedestal !== false;
  let autoSpinEnabled = options.autoSpin !== false;
  let autoSpinSpeed = Number.isFinite(options.autoSpinSpeed) ? options.autoSpinSpeed : 0.28;
  let onTickCb = typeof options.onTick === 'function' ? options.onTick : null;

  let disposed = false;
  let running = false;
  let visible = true;
  let rafId = 0;
  let lastFrameMs = 0;
  let forceNextFrame = true;

  // ---------- 显示用 2D Canvas ----------
  let canvas = null;
  let ctx2d = null;
  let imageData = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.className = 'lz-live-studio-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.webkitUserSelect = 'none';
    ctx2d = canvas.getContext('2d', { alpha: false });
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(canvas);
    }
  }

  // ---------- 离屏 WebGLRenderTarget（按尺寸自动重建） ----------
  let rt = null;
  let rtW = 0;
  let rtH = 0;
  let pixelBuf = null;
  const readback = options.asyncReadback ? createStudioReadback(renderer, presentFrame) : null;
  let preparePrograms = false;
  let compiling = null;

  function ensureRenderTarget(targetW, targetH) {
    const w = clamp(Math.round(targetW), 64, maxRtW);
    const h = clamp(Math.round(targetH), 64, maxRtH);
    if (rt && rtW === w && rtH === h && pixelBuf && imageData) {
      return rt;
    }
    readback?.invalidate();
    if (rt) {
      rt.dispose();
      rt = null;
    }
    rtW = w;
    rtH = h;
    rt = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 0,
    });
    pixelBuf = new Uint8Array(rtW * rtH * 4);
    if (canvas && ctx2d) {
      canvas.width = rtW;
      canvas.height = rtH;
      imageData = ctx2d.createImageData(rtW, rtH);
    }
    camera.aspect = rtW / rtH;
    camera.updateProjectionMatrix();
    return rt;
  }

  function releaseRenderTarget() {
    readback?.invalidate();
    if (rt) {
      rt.dispose();
      rt = null;
    }
    rtW = 0;
    rtH = 0;
    pixelBuf = null;
    imageData = null;
  }

  // ---------- 私有离屏展台场景（0 动态点/聚光灯） ----------
  const studioScene = new THREE.Scene();
  const currentBgColor = (isDark ? darkBgColor : lightBgColor).clone();
  const targetBgColor = currentBgColor.clone();
  studioScene.background = currentBgColor;

  const camera = new THREE.PerspectiveCamera(Number(options.fov) || 28, 4 / 3, 0.05, 180);
  camera.layers.set(0);

  // 三点式展厅柔光：仅使用 HemisphereLight + DirectionalLight
  const hemiLight = new THREE.HemisphereLight(0xf6f8ff, 0x77736d, isDark ? 0.58 : 1.35);
  const keyLight = new THREE.DirectionalLight(0xfff5e8, isDark ? 1.25 : 2.25);
  keyLight.position.set(5.5, 7.6, 6.4);
  const rimLight = new THREE.DirectionalLight(isDark ? 0x7dd3fc : 0xe4f0ff, isDark ? 1.05 : 0.62);
  rimLight.position.set(-5.6, 4.4, -6.2);
  studioScene.add(hemiLight, keyLight, rimLight);

  // 展台圆形底座 + 接地柔和阴影（按需挂载共享资源，关闭/隐藏时自动释放回 0 GPU 占用）
  const shadowMat = new THREE.MeshBasicMaterial({
    map: null,
    transparent: true,
    depthWrite: false,
    opacity: isDark ? 0.45 : 0.92,
  });
  const pedestalMat = new THREE.MeshBasicMaterial({
    map: null,
    transparent: true,
    depthWrite: false,
    opacity: 0.96,
  });
  let shadowPlane = null;
  let pedestalPlane = null;
  let hasStageAssets = false;

  function ensureStageAssetsAttached() {
    if (hasStageAssets) return;
    const assets = acquireSharedStageAssets();
    hasStageAssets = true;
    shadowMat.map = assets.shadowTex;
    shadowMat.needsUpdate = true;
    pedestalMat.map = isDark ? assets.pedestalTexDark : assets.pedestalTexLight;
    pedestalMat.needsUpdate = true;
    shadowPlane = new THREE.Mesh(assets.planeGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    shadowPlane.visible = showPedestal;
    studioScene.add(shadowPlane);

    pedestalPlane = new THREE.Mesh(assets.planeGeo, pedestalMat);
    pedestalPlane.rotation.x = -Math.PI / 2;
    pedestalPlane.position.y = -0.001;
    pedestalPlane.visible = showPedestal;
    studioScene.add(pedestalPlane);
    updatePedestalScale();
  }

  function releaseStageAssets() {
    if (!hasStageAssets) return;
    hasStageAssets = false;
    if (shadowPlane) {
      studioScene.remove(shadowPlane);
      shadowPlane = null;
    }
    if (pedestalPlane) {
      studioScene.remove(pedestalPlane);
      pedestalPlane = null;
    }
    shadowMat.map = null;
    pedestalMat.map = null;
    releaseSharedStageAssets();
  }

  const stageHolder = new THREE.Group();
  const effectsGroup = new THREE.Group();
  studioScene.add(stageHolder, effectsGroup);

  // ---------- 模型与包围盒状态 ----------
  let activeModel = null;
  let activeInstance = null;
  let activeOwnsModel = true;
  let activeRemovedNodes = [];

  const modelBox = new THREE.Box3(
    new THREE.Vector3(-1, 0, -1),
    new THREE.Vector3(1, 1.4, 1)
  );
  const modelCenter = new THREE.Vector3(0, 0.7, 0);
  const modelSize = new THREE.Vector3(2, 1.4, 2);
  let baseFitDist = 4.6;

  // ---------- 轨道相机平滑状态 ----------
  let activePresetName = typeof options.initialPreset === 'string' ? options.initialPreset : 'hero_34';
  const initSpec = resolvePresetSpec(options.initialPreset || 'hero_34');
  let presetPauseSpin = Boolean(initSpec.pauseAutoSpin);

  let curAzimuth = initSpec.azimuth;
  let targetAzimuth = initSpec.azimuth;
  let curElevation = initSpec.elevation;
  let targetElevation = initSpec.elevation;
  let curDistMul = clamp(initSpec.distMul, minZoom, maxZoom);
  let targetDistMul = curDistMul;
  const curTargetOffset = new THREE.Vector3();
  const desiredTargetOffset = new THREE.Vector3();
  let targetOffsetRatio = [...initSpec.targetOffsetRatio];

  let isDragging = false;
  let userSpinPauseTimer = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  const activePointers = new Map();

  // 复用临时向量，0 GC 抖动
  const tmpCenter = new THREE.Vector3();
  const tmpSize = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();
  const prevClearColor = new THREE.Color();
  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();

  function recomputeDesiredOffset() {
    desiredTargetOffset.set(
      (targetOffsetRatio[0] || 0) * modelSize.x,
      (targetOffsetRatio[1] || 0) * modelSize.y,
      (targetOffsetRatio[2] || 0) * modelSize.z
    );
  }

  function updatePedestalScale() {
    const footX = Math.max(0.65, modelSize.x);
    const footZ = Math.max(0.65, modelSize.z);
    if (shadowPlane) {
      shadowPlane.scale.set(footX * 1.42, footZ * 1.24, 1);
      shadowPlane.position.set(0, 0.002, 0);
    }

    if (pedestalPlane) {
      const discDia = Math.max(1.5, Math.hypot(footX, footZ) * 1.38);
      pedestalPlane.scale.set(discDia, discDia, 1);
      pedestalPlane.position.set(0, -0.001, 0);
    }
  }

  function computeFitDistance() {
    const radius = Math.max(0.35, modelSize.length() * 0.5);
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * Math.max(0.5, camera.aspect));
    const minFov = Math.min(vFovRad, hFovRad);
    const dist = (radius / Math.sin(minFov * 0.5)) * 1.06;
    baseFitDist = clamp(dist, 0.9, 95);
    camera.near = Math.max(0.02, baseFitDist * 0.012);
    camera.far = Math.max(120, baseFitDist * 14);
    camera.updateProjectionMatrix();
  }

  function applyCameraImmediate() {
    curAzimuth = targetAzimuth;
    curElevation = targetElevation;
    curDistMul = targetDistMul;
    curTargetOffset.copy(desiredTargetOffset);
    syncCameraTransform();
  }

  function syncCameraTransform() {
    const dist = Math.max(0.35, baseFitDist * curDistMul);
    const cosEl = Math.cos(curElevation);
    const sinEl = Math.sin(curElevation);
    tmpLook.copy(modelCenter).add(curTargetOffset);
    tmpCamPos.set(
      tmpLook.x + Math.sin(curAzimuth) * cosEl * dist,
      tmpLook.y + sinEl * dist,
      tmpLook.z + Math.cos(curAzimuth) * cosEl * dist
    );
    // 防止机位穿入展台地面之下
    if (tmpCamPos.y < 0.06) tmpCamPos.y = 0.06;
    camera.position.copy(tmpCamPos);
    camera.lookAt(tmpLook);
    camera.updateMatrixWorld(true);
  }

  function applyBackdropLighting(dark, immediate = false) {
    isDark = Boolean(dark);
    targetBgColor.copy(isDark ? darkBgColor : lightBgColor);
    if (immediate) {
      currentBgColor.copy(targetBgColor);
    }
    hemiLight.intensity = isDark ? 0.58 : 1.35;
    hemiLight.color.setHex(isDark ? 0x93c5fd : 0xf6f8ff);
    hemiLight.groundColor.setHex(isDark ? 0x161c2e : 0x77736d);
    keyLight.intensity = isDark ? 1.25 : 2.25;
    rimLight.intensity = isDark ? 1.05 : 0.62;
    rimLight.color.setHex(isDark ? 0x7dd3fc : 0xe4f0ff);
    shadowMat.opacity = isDark ? 0.45 : 0.92;
    if (hasStageAssets) {
      pedestalMat.map = isDark ? _sharedStageAssets.pedestalTexDark : _sharedStageAssets.pedestalTexLight;
      pedestalMat.needsUpdate = true;
    }
    forceNextFrame = true;
  }

  function clearActiveModel({ dispose = true, release } = {}) {
    const submitted = compiling;
    compiling = null;
    readback?.invalidate();
    if (activeModel) {
      stageHolder.remove(activeModel);
    }
    const shouldDispose = dispose && activeOwnsModel;
    if (shouldDispose) {
      const seen = new Set();
      const skeletons = new Set();
      if (activeModel && typeof activeModel.traverse === 'function') {
        activeModel.traverse((o) => {
          if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
        });
      }
      for (let i = 0; i < activeRemovedNodes.length; i++) {
        activeRemovedNodes[i]?.traverse?.((o) => {
          if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
        });
      }
      if (activeInstance && typeof activeInstance.dispose === 'function') {
        try {
          activeInstance.dispose();
        } catch (err) {
          console.warn('[LiveStudioViewport] instance.dispose() failed:', err);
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
      if (activeModel) {
        disposeStudioTree(activeModel, libMatSet, seen);
      }
      for (let i = 0; i < activeRemovedNodes.length; i++) {
        disposeStudioTree(activeRemovedNodes[i], libMatSet, seen);
      }
    }
    activeModel = null;
    activeInstance = null;
    activeOwnsModel = true;
    activeRemovedNodes = [];
    if (release) releaseAfterCompile(submitted, release);
  }

  function clearEffects({ dispose = true } = {}) {
    if (dispose) {
      const seen = new Set();
      for (let i = effectsGroup.children.length - 1; i >= 0; i--) {
        const child = effectsGroup.children[i];
        effectsGroup.remove(child);
        disposeStudioTree(child, libMatSet, seen);
      }
    } else {
      effectsGroup.clear();
    }
    forceNextFrame = true;
  }

  function refitModel({ groundAlign = true, immediate = false } = {}) {
    if (!activeModel) return;
    if (groundAlign) {
      activeModel.position.set(0, 0, 0);
      const rawBox = computeMeshBox(activeModel, { ignoreAdditive: true });
      if (!rawBox.isEmpty()) {
        rawBox.getCenter(tmpCenter);
        activeModel.position.set(-tmpCenter.x, -rawBox.min.y, -tmpCenter.z);
      }
    }
    const alignedBox = computeMeshBox(activeModel, { ignoreAdditive: true });
    if (!alignedBox.isEmpty()) {
      modelBox.copy(alignedBox);
      alignedBox.getCenter(modelCenter);
      alignedBox.getSize(modelSize);
    } else {
      modelBox.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1.4, 1));
      modelCenter.set(0, 0.7, 0);
      modelSize.set(2, 1.4, 2);
    }
    updatePedestalScale();
    computeFitDistance();
    recomputeDesiredOffset();
    if (immediate) applyCameraImmediate();
    forceNextFrame = true;
  }

  /**
   * 替换展台当前展示的 3D 对象
   */
  function setModel(modelOrInstance, opts = {}) {
    if (disposed) return null;
    const disposePrev = opts.disposePrevious !== false;
    clearActiveModel({ dispose: disposePrev });

    if (opts.clearEffects) {
      clearEffects({ dispose: true });
    }

    if (!modelOrInstance) {
      forceNextFrame = true;
      return null;
    }

    let obj = null;
    let inst = null;
    if (modelOrInstance.isObject3D) {
      obj = modelOrInstance;
    } else if (modelOrInstance.group && modelOrInstance.group.isObject3D) {
      inst = modelOrInstance;
      obj = modelOrInstance.group;
    }
    if (!obj) return null;

    activeModel = obj;
    preparePrograms = Boolean(readback);
    activeInstance = inst;
    activeOwnsModel = opts.ownsModel !== false;

    if (!opts.keepTransform) {
      obj.position.set(0, 0, 0);
      obj.rotation.set(0, Number(opts.yawOffset) || 0, 0);
      if (Number.isFinite(opts.scale) && opts.scale > 0) {
        obj.scale.setScalar(opts.scale);
      } else {
        obj.scale.set(1, 1, 1);
      }
    }

    if (opts.sanitize !== false) {
      activeRemovedNodes = sanitizeStudioModel(obj, {
        keepAdditive: opts.keepAdditive !== false,
      });
    } else {
      activeRemovedNodes = [];
      obj.traverse((child) => {
        if (child.layers) child.layers.set(0);
      });
    }

    stageHolder.add(obj);

    if (opts.autoFrame !== false) {
      refitModel({
        groundAlign: opts.groundAlign !== false && !opts.keepTransform,
        immediate: Boolean(opts.immediate),
      });
    } else {
      forceNextFrame = true;
    }

    if (opts.preset) {
      setCameraPreset(opts.preset, {
        immediate: Boolean(opts.immediate),
        keepAutoSpin: Boolean(opts.keepAutoSpin),
      });
    } else if (opts.immediate) {
      applyCameraImmediate();
    }

    return obj;
  }

  /**
   * 切换平滑机位预设或自定义视角
   */
  function setCameraPreset(presetNameOrObj, opts = {}) {
    if (typeof presetNameOrObj === 'string') {
      activePresetName = presetNameOrObj;
    }
    const spec = resolvePresetSpec(presetNameOrObj);
    targetAzimuth = spec.azimuth;
    targetElevation = clamp(spec.elevation, 0.04, 1.32);
    targetDistMul = clamp(spec.distMul, minZoom, maxZoom);
    targetOffsetRatio = Array.isArray(spec.targetOffsetRatio)
      ? [...spec.targetOffsetRatio]
      : [0, 0, 0];
    recomputeDesiredOffset();

    if (!opts.keepAutoSpin) {
      presetPauseSpin = Boolean(spec.pauseAutoSpin);
    }
    userSpinPauseTimer = 0;

    if (opts.immediate) {
      applyCameraImmediate();
    }
    forceNextFrame = true;
  }

  function setDarkBackdrop(dark, opts = {}) {
    applyBackdropLighting(Boolean(dark), Boolean(opts.immediate));
  }

  function setShowPedestal(flag) {
    showPedestal = Boolean(flag);
    if (shadowPlane) shadowPlane.visible = showPedestal;
    if (pedestalPlane) pedestalPlane.visible = showPedestal;
    forceNextFrame = true;
  }

  function setAutoSpin(enabled, speed) {
    autoSpinEnabled = Boolean(enabled);
    if (Number.isFinite(speed)) autoSpinSpeed = speed;
    forceNextFrame = true;
  }

  function setOnTick(fn) {
    onTickCb = typeof fn === 'function' ? fn : null;
    forceNextFrame = true;
  }

  function resolveDesiredDimensions(explicitW, explicitH) {
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, maxDpr) : 1;
    let cssW = Number(explicitW) || Number(options.width) || 0;
    let cssH = Number(explicitH) || Number(options.height) || 0;
    if ((!cssW || !cssH) && container && typeof container.getBoundingClientRect === 'function') {
      const rect = container.getBoundingClientRect();
      if (!cssW && rect.width > 0) cssW = rect.width;
      if (!cssH && rect.height > 0) cssH = rect.height;
    }
    if (!cssW) cssW = 520;
    if (!cssH) cssH = 380;
    return {
      w: clamp(Math.round(cssW * dpr), 64, maxRtW),
      h: clamp(Math.round(cssH * dpr), 64, maxRtH),
    };
  }

  function resize(explicitW, explicitH) {
    if (disposed) return;
    const { w, h } = resolveDesiredDimensions(explicitW, explicitH);
    if (visible && (running || rt)) {
      ensureRenderTarget(w, h);
    } else {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    computeFitDistance();
    syncCameraTransform();
    forceNextFrame = true;
  }

  function presentFrame() {
    if (disposed || !ctx2d || !pixelBuf || !imageData) return;
    const dst = imageData.data;
    const rowBytes = rtW * 4;
    for (let y = 0; y < rtH; y++) {
      const srcRow = (rtH - 1 - y) * rowBytes;
      const dstRow = y * rowBytes;
      for (let x = 0; x < rowBytes; x += 4) {
        dst[dstRow + x] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x]];
        dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 1]];
        dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 2]];
        dst[dstRow + x + 3] = 255;
      }
    }
    ctx2d.putImageData(imageData, 0, 0);
  }

  /**
   * 单帧渲染并回写至 2D Canvas（完整保存/恢复主 renderer 状态）
   */
  function renderFrame(dt = 0.016, animate = false) {
    if (disposed) return false;
    if (!renderer || typeof renderer.render !== 'function' || typeof renderer.readRenderTargetPixels !== 'function') {
      return false;
    }
    if (!canvas || !ctx2d) return false;

    if (animate && !studioProgramsReady(compiling)) return false;
    compiling = null;
    ensureStageAssetsAttached();

    // 检查挂载容器是否处于隐藏/零宽高状态
    if (container && !options.width && !options.height && typeof container.getBoundingClientRect === 'function') {
      const rect = container.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return false;
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, maxDpr) : 1;
      const wantW = clamp(Math.round(rect.width * dpr), 64, maxRtW);
      const wantH = clamp(Math.round(rect.height * dpr), 64, maxRtH);
      if (Math.abs(wantW - rtW) > 6 || Math.abs(wantH - rtH) > 6) {
        ensureRenderTarget(wantW, wantH);
        computeFitDistance();
      }
    } else if (!rt) {
      const { w, h } = resolveDesiredDimensions();
      ensureRenderTarget(w, h);
      computeFitDistance();
    }

    if (!rt || !pixelBuf || !imageData) return false;

    const clampedDt = clamp(Number(dt) || 0.016, 0.001, 0.08);

    // 1. 更新相机平滑与自动转盘
    if (userSpinPauseTimer > 0 && !isDragging) {
      userSpinPauseTimer = Math.max(0, userSpinPauseTimer - clampedDt);
    }
    if (autoSpinEnabled && !presetPauseSpin && !isDragging && userSpinPauseTimer <= 0) {
      targetAzimuth += autoSpinSpeed * clampedDt;
    }

    const damp = 1 - Math.exp(-clampedDt * 11);
    curAzimuth += shortestAngleDiff(curAzimuth, targetAzimuth) * damp;
    curElevation += (targetElevation - curElevation) * damp;
    curDistMul += (targetDistMul - curDistMul) * damp;
    curTargetOffset.lerp(desiredTargetOffset, damp);
    currentBgColor.lerp(targetBgColor, 1 - Math.exp(-clampedDt * 9));
    syncCameraTransform();

    // 2. 触发调用方实时动画钩子（旋翼、宠物动作、漂移彩烟、水面轻晃等）
    if (onTickCb) {
      try {
        onTickCb(clampedDt, activeModel, studioScene, api);
      } catch (err) {
        console.warn('[LiveStudioViewport] onTick error:', err);
      }
    }

    // 3. 保存主 WebGLRenderer 全部关键状态并在 finally 中 100% 还原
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
    const hasScissor = typeof renderer.getScissorTest === 'function';
    const prevScissorTest = hasScissor ? renderer.getScissorTest() : false;
    if (hasScissor && typeof renderer.getScissor === 'function') renderer.getScissor(prevScissor);
    const hasViewport = typeof renderer.getViewport === 'function';
    if (hasViewport) renderer.getViewport(prevViewport);

    let ok = false;
    try {
      if (renderer.xr) renderer.xr.enabled = false;
      if (renderer.shadowMap) {
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = false;
      }
      if (hasScissor) renderer.setScissorTest(false);
      renderer.autoClear = true;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(currentBgColor, 1);
      if (preparePrograms) {
        preparePrograms = false;
        if (animate && renderer.compile) {
          // 和打开车库的事件分帧。先批量提交新车型的着色器，等就绪后再读回预览。
          const programs = renderer.info?.programs;
          const start = programs?.length ?? 0;
          renderer.compile(studioScene, camera);
          if (programs?.length > start) compiling = programs.slice(start);
          forceNextFrame = true;
          return false;
        }
      }
      renderer.clear(true, true, false);
      renderer.render(studioScene, camera);
      if (!animate || !readback?.submit(rt, pixelBuf)) {
        readback?.invalidate();
        renderer.readRenderTargetPixels(rt, 0, 0, rtW, rtH, pixelBuf);
        presentFrame();
      }
      ok = true;
    } catch (err) {
      console.warn('[LiveStudioViewport] renderFrame failed:', err);
    } finally {
      renderer.setRenderTarget(prevRT);
      if (hasViewport) renderer.setViewport(prevViewport);
      if (hasScissor) {
        renderer.setScissor(prevScissor);
        renderer.setScissorTest(prevScissorTest);
      }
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

    forceNextFrame = false;
    return ok;
  }

  function tickLoop(now) {
    rafId = 0;
    if (disposed || !running || !visible) return;
    if (typeof document !== 'undefined' && document.hidden) {
      rafId = requestAnimationFrame(tickLoop);
      return;
    }
    if (readback?.pending || (!forceNextFrame && lastFrameMs > 0 && now - lastFrameMs < minFrameMs)) {
      rafId = requestAnimationFrame(tickLoop);
      return;
    }
    const dt = lastFrameMs > 0 ? Math.min(0.06, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;
    renderFrame(dt, true);
    if (!disposed && running && visible) {
      rafId = requestAnimationFrame(tickLoop);
    }
  }

  function start() {
    if (disposed) return;
    running = true;
    if (!visible) return;
    forceNextFrame = true;
    if (!rafId && typeof requestAnimationFrame === 'function') {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(tickLoop);
    }
  }

  function stop() {
    running = false;
    if (rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = 0;
    lastFrameMs = 0;
    releaseRenderTarget();
    releaseStageAssets();
  }

  function setVisible(flag) {
    const next = Boolean(flag);
    if (visible === next) return;
    visible = next;
    if (!visible) {
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      rafId = 0;
      lastFrameMs = 0;
      releaseRenderTarget();
      releaseStageAssets();
    } else if (running && !disposed) {
      forceNextFrame = true;
      if (!rafId && typeof requestAnimationFrame === 'function') {
        lastFrameMs = 0;
        rafId = requestAnimationFrame(tickLoop);
      }
    }
  }

  function requestRender() {
    forceNextFrame = true;
    if (!running && visible && !disposed) {
      renderFrame(0.016);
    }
  }

  // ---------- 指针拖拽旋转 + 滚轮/双指缩放交互 ----------
  function onPointerDown(e) {
    if (disposed || !canvas) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (activePointers.size === 1) {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 2) {
      isDragging = false;
      const pts = [...activePointers.values()];
      pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      pinchStartZoom = targetDistMul;
    }
    forceNextFrame = true;
  }

  function onPointerMove(e) {
    if (disposed || !activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const ratio = pinchStartDist / curDist;
      targetDistMul = clamp(pinchStartZoom * ratio, minZoom, maxZoom);
      userSpinPauseTimer = AUTO_SPIN_RESUME_DELAY;
      forceNextFrame = true;
      return;
    }

    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    targetAzimuth -= dx * 0.0085;
    targetElevation = clamp(targetElevation + dy * 0.0062, 0.04, 1.32);
    userSpinPauseTimer = AUTO_SPIN_RESUME_DELAY;
    forceNextFrame = true;
  }

  function onPointerUpOrCancel(e) {
    activePointers.delete(e.pointerId);
    try {
      canvas?.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    if (activePointers.size === 0) {
      isDragging = false;
      if (canvas) canvas.style.cursor = 'grab';
    } else if (activePointers.size === 1) {
      const [pt] = activePointers.values();
      isDragging = true;
      lastPointerX = pt.x;
      lastPointerY = pt.y;
    }
  }

  function onWheel(e) {
    if (disposed) return;
    e.preventDefault();
    const delta = clamp(e.deltaY, -160, 160);
    targetDistMul = clamp(targetDistMul * (1 + delta * 0.0011), minZoom, maxZoom);
    userSpinPauseTimer = AUTO_SPIN_RESUME_DELAY;
    forceNextFrame = true;
  }

  function onDoubleClick() {
    if (disposed) return;
    setCameraPreset(activePresetName || 'hero_34');
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUpOrCancel);
    canvas.addEventListener('pointercancel', onPointerUpOrCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDoubleClick);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && container && !options.width && !options.height) {
    resizeObserver = new ResizeObserver(() => {
      if (disposed || !visible) return;
      const rect = container.getBoundingClientRect();
      if (rect.width >= 2 && rect.height >= 2) {
        resize(rect.width, rect.height);
      }
    });
    resizeObserver.observe(container);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();

    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {
        // ignore
      }
      resizeObserver = null;
    }

    if (canvas) {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUpOrCancel);
      canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDoubleClick);
      if (canvas.parentElement === container) {
        canvas.remove();
      }
    }

    clearActiveModel({ dispose: true });
    clearEffects({ dispose: true });

    releaseRenderTarget();
    releaseStageAssets();
    shadowMat.dispose();
    pedestalMat.dispose();

    activePointers.clear();
    onTickCb = null;
    canvas = null;
    ctx2d = null;
  }

  const api = {
    setModel,
    refitModel,
    clearModel: (opts) => clearActiveModel(opts),
    setCameraPreset,
    setDarkBackdrop,
    setShowPedestal,
    setAutoSpin,
    setOnTick,
    setVisible,
    start,
    stop,
    resize,
    requestRender,
    renderFrame,
    clearEffects,
    getModel: () => activeModel,
    getInstance: () => activeInstance,
    getStudioScene: () => studioScene,
    getEffectsGroup: () => effectsGroup,
    getCamera: () => camera,
    getCanvas: () => canvas,
    getModelBounds: () => ({
      box: modelBox.clone(),
      center: modelCenter.clone(),
      size: modelSize.clone(),
    }),
    get isRunning() {
      return running && !disposed;
    },
    get isDisposed() {
      return disposed;
    },
    dispose,
  };

  if (canvas && (options.width || options.height || container)) {
    const { w, h } = resolveDesiredDimensions();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    computeFitDistance();
    recomputeDesiredOffset();
    applyCameraImmediate();
  }

  if (options.autoStart !== false && typeof requestAnimationFrame === 'function') {
    start();
  }

  return api;
}

// =========================================================================
// 通用零泄漏 3D 离屏缩略图棚拍器（captureStudioThumbnail）
// 供鱼类图鉴 / 私家船坞 / 潮牌商城 / 房产萌宠共享复用，100% 单 WebGLRenderer，
// 每次拍摄在 finally 中释放临时 RT 与非共享几何/贴图/骨骼，保证严格 +0 geo / +0 tex。
// =========================================================================

const MAX_THUMB_CAPTURE_CACHE = 180;
const THUMB_CAPTURE_CACHE = new Map();

let _capScene = null;
let _capCam = null;
let _capHemi = null;
let _capKey = null;
let _capRim = null;
let _capHolder = null;
let _capBgColor = null;
const _capCorners = Array.from({ length: 8 }, () => new THREE.Vector3());
const _capViewDir = new THREE.Vector3();
const _capCenter = new THREE.Vector3();
const _capSize = new THREE.Vector3();
const _capTarget = new THREE.Vector3();
const _capProj = new THREE.Vector3();
const _capRight = new THREE.Vector3();
const _capUp = new THREE.Vector3();
const _capPrevClear = new THREE.Color();
const _capPrevViewport = new THREE.Vector4();
const _capPrevScissor = new THREE.Vector4();

function ensureCaptureRig() {
  if (_capScene) return;
  _capBgColor = new THREE.Color(LIGHT_BG_DEFAULT);
  _capScene = new THREE.Scene();
  _capScene.background = _capBgColor;
  _capCam = new THREE.PerspectiveCamera(28, 320 / 200, 0.02, 220);
  _capCam.layers.set(0);
  // 严格三点式棚拍柔光（0 PointLight / 0 SpotLight）
  _capHemi = new THREE.HemisphereLight(0xf6f8ff, 0x77736d, 1.38);
  _capKey = new THREE.DirectionalLight(0xfff6ea, 2.25);
  _capKey.position.set(5.5, 7.4, 6.4);
  _capRim = new THREE.DirectionalLight(0xe4f0ff, 0.68);
  _capRim.position.set(-5.4, 4.2, -6.0);
  _capHolder = new THREE.Group();
  _capScene.add(_capHemi, _capKey, _capRim, _capHolder);
}

function buildVertexColorShadowDisc(bgHex, dark = false) {
  const segs = 28;
  const rings = [0.0, 0.34, 0.68, 1.0];
  const alphas = dark ? [0.34, 0.24, 0.09, 0.0] : [0.22, 0.14, 0.05, 0.0];
  const bg = new THREE.Color(bgHex);
  const shadowInk = new THREE.Color(dark ? 0x04070d : 0x1e293b);
  const ringColors = alphas.map((a) => bg.clone().lerp(shadowInk, a));

  const positions = [];
  const colors = [];
  const indices = [];

  // 中心顶点 (index 0)
  positions.push(0, 0, 0);
  colors.push(ringColors[0].r, ringColors[0].g, ringColors[0].b);

  for (let r = 1; r < rings.length; r++) {
    const rad = rings[r];
    const c = ringColors[r];
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      positions.push(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
      colors.push(c.r, c.g, c.b);
    }
  }

  // 中心扇形
  for (let s = 0; s < segs; s++) {
    const next = (s + 1) % segs;
    indices.push(0, 1 + next, 1 + s);
  }
  // 外环带
  for (let r = 1; r < rings.length - 1; r++) {
    const innerBase = 1 + (r - 1) * segs;
    const outerBase = 1 + r * segs;
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      indices.push(innerBase + s, innerBase + next, outerBase + s);
      indices.push(innerBase + next, outerBase + next, outerBase + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.obstacle = false; // collision-allow-passthrough: offscreen thumbnail shadow disc
  return mesh;
}

function fitCaptureCameraToBox(box, { azimuth, elevation, fov, aspect, fillRatio, targetOffsetRatio }) {
  box.getCenter(_capCenter);
  box.getSize(_capSize);

  const min = box.min;
  const max = box.max;
  _capCorners[0].set(min.x, min.y, min.z);
  _capCorners[1].set(min.x, min.y, max.z);
  _capCorners[2].set(min.x, max.y, min.z);
  _capCorners[3].set(min.x, max.y, max.z);
  _capCorners[4].set(max.x, min.y, min.z);
  _capCorners[5].set(max.x, min.y, max.z);
  _capCorners[6].set(max.x, max.y, min.z);
  _capCorners[7].set(max.x, max.y, max.z);

  _capViewDir.set(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation)
  ).normalize();

  _capCam.fov = fov;
  _capCam.aspect = aspect;
  const diag = Math.max(0.15, _capSize.length());
  let dist = Math.max(0.45, diag * 1.45);
  _capCam.near = Math.max(0.01, diag * 0.015);
  _capCam.far = Math.max(80, diag * 28);
  _capCam.updateProjectionMatrix();

  _capTarget.copy(_capCenter);
  if (Array.isArray(targetOffsetRatio)) {
    _capTarget.x += (Number(targetOffsetRatio[0]) || 0) * _capSize.x;
    _capTarget.y += (Number(targetOffsetRatio[1]) || 0) * _capSize.y;
    _capTarget.z += (Number(targetOffsetRatio[2]) || 0) * _capSize.z;
  }

  for (let iter = 0; iter < 6; iter++) {
    _capCam.position.copy(_capTarget).addScaledVector(_capViewDir, dist);
    _capCam.lookAt(_capTarget);
    _capCam.updateMatrixWorld(true);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      _capProj.copy(_capCorners[i]).project(_capCam);
      if (_capProj.x < minX) minX = _capProj.x;
      if (_capProj.x > maxX) maxX = _capProj.x;
      if (_capProj.y < minY) minY = _capProj.y;
      if (_capProj.y > maxY) maxY = _capProj.y;
    }

    const spanX = Math.max(0.05, maxX - minX);
    const spanY = Math.max(0.05, maxY - minY);
    const fill = Math.max(spanX, spanY);
    dist = Math.max(0.18, dist * (fill / fillRatio));

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5 - 0.02;
    const halfH = Math.tan(THREE.MathUtils.degToRad(_capCam.fov * 0.5)) * dist;
    const halfW = halfH * _capCam.aspect;
    _capRight.set(1, 0, 0).applyQuaternion(_capCam.quaternion);
    _capUp.set(0, 1, 0).applyQuaternion(_capCam.quaternion);
    _capTarget.addScaledVector(_capRight, cx * halfW * 0.52);
    _capTarget.addScaledVector(_capUp, cy * halfH * 0.52);
  }

  _capCam.near = Math.max(0.01, dist * 0.02);
  _capCam.far = Math.max(80, dist * 16);
  _capCam.updateProjectionMatrix();
  _capCam.position.copy(_capTarget).addScaledVector(_capViewDir, dist);
  _capCam.lookAt(_capTarget);
  _capCam.updateMatrixWorld(true);
}

/**
 * 读取已缓存的 3D 离屏缩略图 dataURL（命中即零 GPU 开销）
 */
export function getCachedStudioThumbnail(cacheKey) {
  if (!cacheKey) return null;
  const hit = THUMB_CAPTURE_CACHE.get(String(cacheKey));
  if (!hit) return null;
  // LRU 刷新顺序
  THUMB_CAPTURE_CACHE.delete(String(cacheKey));
  THUMB_CAPTURE_CACHE.set(String(cacheKey), hit);
  return hit;
}

/**
 * 清理 3D 缩略图内存缓存（传入前缀或精确键，不传则全清）
 */
export function clearStudioThumbnailCache(keyOrPrefix = null) {
  if (!keyOrPrefix) {
    THUMB_CAPTURE_CACHE.clear();
    return;
  }
  const needle = String(keyOrPrefix);
  if (THUMB_CAPTURE_CACHE.has(needle)) {
    THUMB_CAPTURE_CACHE.delete(needle);
    return;
  }
  for (const k of [...THUMB_CAPTURE_CACHE.keys()]) {
    if (k.startsWith(needle)) THUMB_CAPTURE_CACHE.delete(k);
  }
}

/**
 * 共享零泄漏 3D 离屏缩略图棚拍器
 *
 * @param {object} engineOrRenderer 主引擎 `{ renderer, materials }` 或直接传入 `THREE.WebGLRenderer`
 * @param {function|THREE.Object3D|object} buildSceneFn `({ materials, scene, THREE }) => Object3D | { group, dispose?, update? }`
 * @param {object} [opts]
 * @param {string} [opts.cacheKey] 缓存键（提供后重复打开弹窗直接命中缓存，0 GPU 开销）
 * @param {boolean} [opts.forceRefresh=false] 忽略缓存强制重拍
 * @param {number} [opts.width=320] 输出像素宽度（64..768）
 * @param {number} [opts.height=200] 输出像素高度（64..512）
 * @param {number|string} [opts.backgroundColor=0xeaf0f6] 棚拍背景色（暗色或水蓝皆可）
 * @param {boolean} [opts.darkBackdrop=false] 启用暗夜高反差三点布光
 * @param {number} [opts.rimColor] 自定义轮廓光色（如鱼类图鉴可用 `0x7dd3fc` 水面反光）
 * @param {number} [opts.azimuth=0.66] 水平机位角（rad）
 * @param {number} [opts.elevation=0.22] 俯仰机位角（rad）
 * @param {number} [opts.fov=28] 相机垂直 FOV
 * @param {number} [opts.distMul=1.0] 缩放倍率（<1 更近特写，>1 更远全景）
 * @param {number} [opts.yawOffset=0] 模型绕 Y 轴旋转偏移（rad）
 * @param {number[]} [opts.targetOffsetRatio] `[rx, ry, rz]` 注视点偏移比例
 * @param {boolean} [opts.groundAlign=true] 是否将模型底面贴合 y=0 并水平居中
 * @param {boolean} [opts.groundShadow=true] 是否添加零贴图顶点色柔和接地影（鱼类水下可传 `false`）
 * @param {boolean} [opts.sanitize=true] 剔除模型内自带灯光/轮廓/乘员挂点
 * @param {boolean} [opts.keepAdditive=true] 是否保留叠加光效网格
 * @param {boolean} [opts.disposeModel=true] 拍摄完成后是否释放构建出的临时模型（共享几何/材质自动受保护）
 * @param {number} [opts.tickDt] 若提供正数且模型支持 `update(dt)`，拍摄前推进一次姿态
 * @param {object} [opts.tickArgs] 透传给 `instance.update(tickDt, tickArgs)` 的参数
 * @param {function} [opts.onBeforeCapture] 拍摄前钩子 `(model, instance, { scene, camera }) => void`
 * @param {string} [opts.mimeType='image/webp'] 导出格式（自动回退 `image/jpeg`）
 * @param {number} [opts.quality=0.88] 压缩质量
 * @param {object} [opts.materials] 当首参传裸 renderer 时可选传入共享材质库以供释放保护
 * @returns {string|null} 编码后的 dataURL（失败返回 null）
 */
export function captureStudioThumbnail(engineOrRenderer, buildSceneFn, opts = {}) {
  const cacheKey = typeof opts?.cacheKey === 'string' && opts.cacheKey ? opts.cacheKey : '';
  if (cacheKey && !opts.forceRefresh) {
    const cached = getCachedStudioThumbnail(cacheKey);
    if (cached) return cached;
  }

  const renderer =
    engineOrRenderer && typeof engineOrRenderer.render === 'function'
      ? engineOrRenderer
      : engineOrRenderer?.renderer || null;
  if (!renderer || typeof renderer.render !== 'function' || typeof renderer.readRenderTargetPixels !== 'function') {
    return null;
  }
  if (typeof document === 'undefined' || !buildSceneFn) return null;

  const materials = opts.materials || engineOrRenderer?.materials || null;
  const libMatSet = collectLibraryMaterials(materials);
  if (materials && materials.materials && typeof materials.materials === 'object') {
    for (const m of Object.values(materials.materials)) {
      if (m && m.isMaterial) libMatSet.add(m);
    }
  }

  ensureCaptureRig();

  const w = clamp(Math.round(Number(opts.width) || 320), 64, 768);
  const h = clamp(Math.round(Number(opts.height) || 200), 64, 512);
  const dark = Boolean(opts.darkBackdrop);
  const bgHex = opts.backgroundColor !== undefined ? opts.backgroundColor : dark ? DARK_BG_DEFAULT : LIGHT_BG_DEFAULT;
  _capBgColor.set(bgHex);
  _capScene.background = _capBgColor;

  _capHemi.intensity = dark ? 0.68 : 1.38;
  _capHemi.color.setHex(dark ? 0x93c5fd : 0xf6f8ff);
  _capHemi.groundColor.setHex(dark ? 0x161c2e : 0x77736d);
  _capKey.intensity = dark ? 1.45 : 2.25;
  _capRim.intensity = dark ? 1.15 : 0.68;
  _capRim.color.set(opts.rimColor !== undefined ? opts.rimColor : dark ? 0x7dd3fc : 0xe4f0ff);

  let built = null;
  try {
    built = typeof buildSceneFn === 'function' ? buildSceneFn({ materials, scene: _capScene, THREE }) : buildSceneFn;
  } catch (err) {
    console.warn('[LiveStudioViewport.captureStudioThumbnail] buildSceneFn failed:', err);
    return null;
  }
  if (!built) return null;

  let model = null;
  let instance = null;
  let isCloned = false;
  const shouldDisposeModel = opts.disposeModel !== false;

  if (built.isObject3D) {
    model = shouldDisposeModel ? built : built.clone(true);
    isCloned = !shouldDisposeModel;
  } else if (built.group && built.group.isObject3D) {
    instance = shouldDisposeModel ? built : null;
    model = shouldDisposeModel ? built.group : built.group.clone(true);
    isCloned = !shouldDisposeModel;
  }
  if (!model) return null;

  if (Number.isFinite(Number(opts.tickDt)) && Number(opts.tickDt) > 0) {
    try {
      instance?.update?.(Number(opts.tickDt), opts.tickArgs || {});
    } catch {
      /* ignore */
    }
  }

  model.position.set(0, 0, 0);
  model.rotation.set(0, Number(opts.yawOffset) || 0, 0);
  if (Number.isFinite(opts.scale) && opts.scale > 0) {
    model.scale.setScalar(opts.scale);
  }

  let removedNodes = [];
  if (opts.sanitize !== false) {
    removedNodes = sanitizeStudioModel(model, { keepAdditive: opts.keepAdditive !== false });
  } else {
    model.traverse((child) => {
      if (child.layers) child.layers.set(0);
    });
  }

  _capHolder.clear();
  _capHolder.add(model);

  const rawBox = computeMeshBox(model, { ignoreAdditive: true });
  let shadowDisc = null;
  if (!rawBox.isEmpty()) {
    if (opts.groundAlign !== false) {
      rawBox.getCenter(_capCenter);
      model.position.set(-_capCenter.x, -rawBox.min.y, -_capCenter.z);
    }
    const alignedBox = computeMeshBox(model, { ignoreAdditive: true });
    alignedBox.getSize(_capSize);

    if (opts.groundShadow !== false) {
      shadowDisc = buildVertexColorShadowDisc(bgHex, dark);
      const sx = Math.max(0.42, _capSize.x * 0.72);
      const sz = Math.max(0.42, _capSize.z * 0.72);
      shadowDisc.scale.set(sx, 1, sz);
      shadowDisc.position.set(0, 0.001, 0);
      _capHolder.add(shadowDisc);
    }

    const distMul = clamp(Number(opts.distMul) || 1.0, 0.45, 2.5);
    const fillRatio = clamp((Number(opts.fillRatio) || 1.56) / distMul, 0.55, 2.2);
    fitCaptureCameraToBox(alignedBox, {
      azimuth: Number.isFinite(Number(opts.azimuth)) ? Number(opts.azimuth) : 0.66,
      elevation: Number.isFinite(Number(opts.elevation)) ? Number(opts.elevation) : 0.22,
      fov: Number.isFinite(Number(opts.fov)) ? Number(opts.fov) : 28,
      aspect: w / h,
      fillRatio,
      targetOffsetRatio: opts.targetOffsetRatio || [0, -0.02, 0],
    });
  } else {
    _capCam.aspect = w / h;
    _capCam.position.set(2.2, 1.4, 2.6);
    _capCam.lookAt(0, 0.5, 0);
    _capCam.updateProjectionMatrix();
    _capCam.updateMatrixWorld(true);
  }

  if (typeof opts.onBeforeCapture === 'function') {
    try {
      opts.onBeforeCapture(model, instance, { scene: _capScene, camera: _capCam });
    } catch {
      /* ignore */
    }
  }

  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0,
  });
  const pixelBuf = new Uint8Array(w * h * 4);

  const prevRT = renderer.getRenderTarget();
  renderer.getClearColor(_capPrevClear);
  const prevClearAlpha = renderer.getClearAlpha();
  const prevAutoClear = renderer.autoClear;
  const prevShadowAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : false;
  const prevShadowNeeds = renderer.shadowMap ? renderer.shadowMap.needsUpdate : false;
  const prevToneMapping = renderer.toneMapping;
  const prevExposure = renderer.toneMappingExposure;
  const prevColorSpace = renderer.outputColorSpace;
  const prevXrEnabled = renderer.xr ? renderer.xr.enabled : false;
  const hasScissor = typeof renderer.getScissorTest === 'function';
  const prevScissorTest = hasScissor ? renderer.getScissorTest() : false;
  if (hasScissor && typeof renderer.getScissor === 'function') renderer.getScissor(_capPrevScissor);
  const hasViewport = typeof renderer.getViewport === 'function';
  if (hasViewport) renderer.getViewport(_capPrevViewport);

  let dataUrl = null;
  try {
    if (renderer.xr) renderer.xr.enabled = false;
    if (renderer.shadowMap) {
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
    }
    if (hasScissor) renderer.setScissorTest(false);
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(_capBgColor, 1);
    renderer.clear(true, true, false);
    renderer.render(_capScene, _capCam);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixelBuf);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d', { alpha: false });
    if (outCtx) {
      const imgData = outCtx.createImageData(w, h);
      const dst = imgData.data;
      const rowBytes = w * 4;
      for (let y = 0; y < h; y++) {
        const srcRow = (h - 1 - y) * rowBytes;
        const dstRow = y * rowBytes;
        for (let x = 0; x < rowBytes; x += 4) {
          dst[dstRow + x] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x]];
          dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 1]];
          dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[pixelBuf[srcRow + x + 2]];
          dst[dstRow + x + 3] = 255;
        }
      }
      outCtx.putImageData(imgData, 0, 0);
      const mimeType = typeof opts.mimeType === 'string' && opts.mimeType ? opts.mimeType : 'image/webp';
      const quality = Number.isFinite(Number(opts.quality)) ? clamp(Number(opts.quality), 0.4, 0.98) : 0.88;
      dataUrl = outCanvas.toDataURL(mimeType, quality);
      if (!dataUrl || (mimeType === 'image/webp' && !dataUrl.startsWith('data:image/webp'))) {
        dataUrl = outCanvas.toDataURL('image/jpeg', quality);
      }
      // 立即释放离屏 2D Canvas 像素缓冲
      outCanvas.width = 0;
      outCanvas.height = 0;
    }
  } catch (err) {
    console.warn('[LiveStudioViewport.captureStudioThumbnail] render failed:', err);
  } finally {
    _capHolder.clear();
    if (shadowDisc) {
      shadowDisc.geometry?.dispose?.();
      shadowDisc.material?.dispose?.();
      shadowDisc = null;
    }
    if (shouldDisposeModel && !isCloned) {
      const seen = new Set();
      const skeletons = new Set();
      model.traverse((o) => {
        if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
      });
      for (let i = 0; i < removedNodes.length; i++) {
        removedNodes[i]?.traverse?.((o) => {
          if (o && o.isSkinnedMesh && o.skeleton) skeletons.add(o.skeleton);
        });
      }
      if (instance && typeof instance.dispose === 'function') {
        try {
          instance.dispose();
        } catch {
          /* ignore */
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
      disposeStudioTree(model, libMatSet, seen);
      for (let i = 0; i < removedNodes.length; i++) {
        disposeStudioTree(removedNodes[i], libMatSet, seen);
      }
    }
    rt.dispose();

    renderer.setRenderTarget(prevRT);
    if (hasViewport) renderer.setViewport(_capPrevViewport);
    if (hasScissor) {
      renderer.setScissor(_capPrevScissor);
      renderer.setScissorTest(prevScissorTest);
    }
    renderer.setClearColor(_capPrevClear, prevClearAlpha);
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

  if (dataUrl && cacheKey) {
    if (THUMB_CAPTURE_CACHE.has(cacheKey)) THUMB_CAPTURE_CACHE.delete(cacheKey);
    THUMB_CAPTURE_CACHE.set(cacheKey, dataUrl);
    while (THUMB_CAPTURE_CACHE.size > MAX_THUMB_CAPTURE_CACHE) {
      const oldestKey = THUMB_CAPTURE_CACHE.keys().next().value;
      if (oldestKey === undefined) break;
      THUMB_CAPTURE_CACHE.delete(oldestKey);
    }
  }

  return dataUrl;
}
