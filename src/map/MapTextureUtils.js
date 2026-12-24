import * as THREE from 'three';

/**
 * 地图与 NPC 程序化 CanvasTexture 统一优化工具（MapTextureUtils）
 *
 * - PC（high / PC balanced）保持 1.0 原生清晰度，零画质折损；
 * - 移动端（手机 / 微信 H5 / iPadOS 平板 / ?quality=mobile）自动 0.5 分辨率缩放（像素面积直降 75%，显存与 CPU 占用同步降 75%）；
 * - 静态 CanvasTexture 在首次 WebGL 上传（onUpdate）后自动清零源 <canvas> backing store（width = height = 0）释放 CPU 内存；
 * - 动态重绘贴图（LED 到站屏 / 广告叠加 / 证件照挂画 / 动态对白气泡等）传 { keepCanvas: true } 保留画布，仅在 dispose() 时释放。
 */

const MOBILE_UA_RE = /MicroMessenger|iPhone|iPod|Android|Mobile/i;
const IPAD_UA_RE = /iPad/i;

let _overrideScale = null;
let _overrideTier = null;

function isIPadOSDevice(ua, maxTouchPoints) {
  if (IPAD_UA_RE.test(ua)) return true;
  if (maxTouchPoints > 1 && /Macintosh/i.test(ua)) return true;
  return false;
}

function detectEnvInfo() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { tier: 'high', isMobile: false, isTablet: false };
  }
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  const maxTouchPoints = Number.isFinite(navigator.maxTouchPoints) ? navigator.maxTouchPoints : 0;
  const innerW = Number.isFinite(window.innerWidth) ? window.innerWidth : 1280;
  const innerH = Number.isFinite(window.innerHeight) ? window.innerHeight : 720;

  const isTablet = isIPadOSDevice(ua, maxTouchPoints);
  const isPhone =
    !isTablet &&
    (MOBILE_UA_RE.test(ua) || Math.min(innerW, innerH) <= 520 || (maxTouchPoints > 0 && innerW <= 900));

  let queryTier = null;
  try {
    const search = window.location && typeof window.location.search === 'string' ? window.location.search : '';
    if (search) {
      const q = (new URLSearchParams(search).get('quality') || '').trim().toLowerCase();
      if (q === 'mobile' || q === 'balanced' || q === 'high') {
        queryTier = q;
      }
    }
  } catch {
    // ignore malformed location.search
  }

  if (queryTier) {
    return { tier: queryTier, isMobile: isPhone, isTablet };
  }
  if (isPhone) return { tier: 'mobile', isMobile: true, isTablet: false };
  if (isTablet) return { tier: 'balanced', isMobile: false, isTablet: true };
  return { tier: 'high', isMobile: false, isTablet: false };
}

/**
 * 显式设置全局地图 CanvasTexture 缩放比例（供 Stage 2 / main.js 在构建地图前调用）
 * @param {number|null} scale 0.25~1.0，传 null 恢复自动探测
 */
export function setMapTextureScale(scale) {
  if (scale == null) {
    _overrideScale = null;
    return;
  }
  const n = Number(scale);
  if (Number.isFinite(n) && n > 0) {
    _overrideScale = Math.max(0.25, Math.min(1.0, n));
  }
}

/**
 * 按画质档位同步地图 CanvasTexture 缩放比例（PC high/balanced 保持 1.0，移动端/平板自动 0.5）
 * @param {'high'|'balanced'|'mobile'|null} tier
 */
export function setMapTextureQualityTier(tier) {
  if (tier == null) {
    _overrideTier = null;
    return;
  }
  const t = String(tier).trim().toLowerCase();
  if (t === 'high' || t === 'balanced' || t === 'mobile') {
    _overrideTier = t;
  }
}

/**
 * 返回当前地图 CanvasTexture 分辨率缩放系数：PC = 1.0，移动端/平板/mobile 档 = 0.5
 */
export function getMapTextureScale() {
  if (_overrideScale !== null) return _overrideScale;
  const env = detectEnvInfo();
  const tier = _overrideTier || env.tier;
  if (tier === 'high') return 1.0;
  if (tier === 'mobile') return 0.5;
  // balanced 档：平板（iPadOS）与移动触控设备降 0.5 防 OOM，PC 桌面保持 1.0 原清晰度
  return env.isMobile || env.isTablet ? 0.5 : 1.0;
}

/**
 * 按当前纹理缩放档位返回安全各向异性采样数（PC 保原值，移动端封顶 2）
 */
export function getMapTextureAnisotropy(requested = 4) {
  const req = Math.max(1, Math.floor(Number(requested) || 1));
  return getMapTextureScale() < 0.99 ? Math.min(req, 2) : req;
}

/**
 * 计算缩放后的实际像素尺寸与坐标缩放系数
 */
export function getScaledTextureDims(logicalW, logicalH, opts = {}) {
  const scale = Number.isFinite(opts.scale)
    ? Math.max(0.25, Math.min(1.0, opts.scale))
    : getMapTextureScale();
  const minSize = Number.isFinite(opts.minSize) ? Math.max(16, Math.floor(opts.minSize)) : 32;
  const maxW = Math.max(1, Math.round(logicalW));
  const maxH = Math.max(1, Math.round(logicalH));
  if (scale >= 0.999) {
    return {
      width: maxW,
      height: maxH,
      logicalWidth: maxW,
      logicalHeight: maxH,
      scaleX: 1,
      scaleY: 1,
      scale: 1,
    };
  }
  const width = Math.min(maxW, Math.max(Math.min(minSize, maxW), Math.round(maxW * scale)));
  const height = Math.min(maxH, Math.max(Math.min(minSize, maxH), Math.round(maxH * scale)));
  return {
    width,
    height,
    logicalWidth: maxW,
    logicalHeight: maxH,
    scaleX: width / maxW,
    scaleY: height / maxH,
    scale,
  };
}

/**
 * 创建按画质档位自动缩放的离屏 2D Canvas，并默认设置 ctx.scale 使调用方沿用逻辑像素坐标绘制
 */
export function createScaledCanvas2D(logicalW, logicalH, opts = {}) {
  if (typeof document === 'undefined') return null;
  try {
    const dims = getScaledTextureDims(logicalW, logicalH, opts);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }
    if (opts.applyContextScale !== false && (dims.scaleX !== 1 || dims.scaleY !== 1)) {
      ctx.scale(dims.scaleX, dims.scaleY);
    }
    return {
      canvas,
      ctx,
      width: dims.width,
      height: dims.height,
      logicalWidth: dims.logicalWidth,
      logicalHeight: dims.logicalHeight,
      scaleX: dims.scaleX,
      scaleY: dims.scaleY,
      scale: dims.scale,
    };
  } catch {
    return null;
  }
}

/**
 * 立刻释放纹理底层 Canvas 的 CPU 像素缓存
 */
export function releaseCanvasTextureBacking(tex) {
  if (!tex) return;
  const img = tex.image;
  if (
    img &&
    typeof img === 'object' &&
    typeof img.getContext === 'function' &&
    typeof img.width === 'number' &&
    typeof img.height === 'number'
  ) {
    if (img.width !== 0 || img.height !== 0) {
      img.width = 0;
      img.height = 0;
    }
  }
}

/**
 * 统一优化 CanvasTexture：
 * 1. 自动按画质档位钳制 anisotropy（PC 保原值，移动端 ≤ 2）；
 * 2. 可选关闭 mipmaps（适用于平面招牌/气泡/动态贴图）；
 * 3. keepCanvas = false（默认）：首次 WebGL 上传完成（onUpdate）后自动清零源 <canvas> backing store，
 *    同时在 dispose() 时兜底清零，彻底回收 CPU 内存；
 * 4. keepCanvas = true：保留源 <canvas> 供后续动态重绘（LED / 广告 / 证件照等），仅在 dispose() 时清零。
 */
export function optimizeStaticCanvasTexture(tex, opts = {}) {
  if (!tex || !tex.isTexture) return tex;
  const keepCanvas = Boolean(opts.keepCanvas);
  const reqAniso = opts.anisotropy !== undefined ? opts.anisotropy : tex.anisotropy;
  if (Number.isFinite(reqAniso) && reqAniso > 1) {
    tex.anisotropy = getMapTextureAnisotropy(reqAniso);
  }
  if (opts.generateMipmaps === false) {
    tex.generateMipmaps = false;
    if (tex.minFilter === THREE.LinearMipmapLinearFilter || tex.minFilter === THREE.LinearMipmapNearestFilter) {
      tex.minFilter = THREE.LinearFilter;
    }
  }
  tex.userData = tex.userData || {};
  tex.userData.keepCanvas = keepCanvas;

  // 避免重复包裹同一个纹理实例
  if (tex.userData.__lzOptimizedCanvasTex) return tex;
  tex.userData.__lzOptimizedCanvasTex = true;

  if (!keepCanvas) {
    const prevOnUpdate = tex.onUpdate;
    let released = false;
    tex.onUpdate = function onStaticCanvasUploaded(t) {
      if (typeof prevOnUpdate === 'function') {
        prevOnUpdate.call(this, t);
      }
      if (!released) {
        released = true;
        releaseCanvasTextureBacking(t || tex);
        if (tex.userData) tex.userData.__canvasBackingReleased = true;
      }
      tex.onUpdate = prevOnUpdate || null;
    };
  }

  // 无论静态还是动态纹理，在显式 dispose() 时一并清零源 Canvas backing store
  if (typeof tex.dispose === 'function' && !tex.userData.__lzWrappedDispose) {
    tex.userData.__lzWrappedDispose = true;
    const origDispose = tex.dispose.bind(tex);
    tex.dispose = function disposedWithCanvasCleanup() {
      releaseCanvasTextureBacking(tex);
      return origDispose();
    };
  }

  return tex;
}
