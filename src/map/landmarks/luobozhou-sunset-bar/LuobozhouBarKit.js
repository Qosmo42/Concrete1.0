import { createSignalMist } from './NorthLights.js';
import { createClubSurfaces } from './ClubSurfaces.js';
import { createIslandSignAtlas } from './IslandSignAtlas.js';
import { rememberFronds } from './PalmBatches.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getAnimeToonGradient } from '../../../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
} from '../../../player/ProceduralAssetUtils.js';

/**
 * 萝卜洲 · 巴厘海岛落日酒吧（LUOBOZHOU BALI SUNSET ISLAND CLUB）
 * 共享现代奢华巴厘岛海滩俱乐部（Finns Beach Club × Alila Villas Uluwatu × Savaya Bali）建筑材质库、
 * 曲面浪翼竹构屋顶、Alila 悬挑木格栅鸟笼凉亭、手绘 Alpha-Cutout 热带植被（含鸡蛋花/紫荆）、暖光串灯与酒水道具套件
 *
 * 严格遵循全部永久铁律：
 * - 100% MeshToonMaterial(getAnimeToonGradient('crisp3')) + MeshBasicMaterial（自发光灯珠/暖光带/招牌）+ GLSL ShaderMaterial
 * - 0 裸写 MeshStandardMaterial / 0 动态 PointLight / SpotLight / 0 系统 Emoji
 * - 0 球体泥球树（零 IcosahedronGeometry / 零 SphereGeometry），100% 高清手绘 Alpha-Cutout 热带叶卡
 * - 完整支持 setNightMix(0..1) 昼→黄金日落→星夜暖光渐变 与 setClayMode(isClay) 白膜素模同步
 * - 模块级几何与纹理缓存（getOrCreateCached + markShared），严控 Draw Calls 与 GPU 内存
 */

// ---------------------------------------------------------------------------
// 0. 萝卜洲海岛共享局部坐标系（与 #47 / CityVenueMasterPlan.js 1:1 对齐）
// ---------------------------------------------------------------------------
export { ISLAND_FRAME } from './IslandFrame.js';

// ---------------------------------------------------------------------------
// 0b. 统一现代奢华巴厘岛日光色板（纯白洞石/大理石 × 浅蜜漂白橡木竹构 × 纯白帆布亚麻 × Tiffany 青蓝泳池）
// ---------------------------------------------------------------------------
export const LUOBOZHOU_PALETTE = Object.freeze({
  teak: 0xe4cca2,
  teakLight: 0xeddab8,
  teakWarm: 0xebd7b5,
  bambooHoney: 0xd9b882,
  cedar: 0xc8a472,
  cedarDeep: 0xae895a,
  driftwood: 0xdccbb4,
  whiteMarble: 0xfaf8f5,
  stucco: 0xf9f7f2,
  stuccoWarm: 0xf3eee5,
  stoneLight: 0xf7f4ee,
  travertine: 0xf5f1e8,
  thatchGold: 0xead8b0,
  thatchLight: 0xf2e4c4,
  thatchDeep: 0xd8c393,
  rattan: 0xe6cfa8,
  coralSand: 0xf6edd9,
  limestone: 0xf1ece3,
  turquoise: 0x38d2cf,
  turquoiseBright: 0x7ef5f2,
  poolWater: 0x38d2cf,
  brass: 0xe4bc6a,
  copper: 0xd89668,
  iron: 0x454e56,
  linen: 0xffffff,
  edison: 0xffd788,
  amberGlow: 0xffc66e,
  frangipaniWhite: 0xfffef8,
  frangipaniGold: 0xffd24c,
  bauhinia: 0xf484a6,
  bauhiniaSoft: 0xffc4d6,
  coral: 0xff926b,
  lighthouseRed: 0xd95a4a,
  lighthouseWhite: 0xfbf9f4,
  palmGreen: 0x52a14f,
  palmDeep: 0x337640,
  clayWhite: 0xf0ece4,
  clayMid: 0xdcd6cb,
});

const KIT_TEX_CACHE = new Map();
const KIT_GEO_CACHE = new Map();

function seededRand(seed) {
  let s = (Math.floor(seed * 9301) + 49297) % 233280;
  if (s < 0) s += 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function makeCanvasTexture(cacheKey, width, height, drawFn, { repeatX = 1, repeatY = 1, alpha = false } = {}) {
  return getOrCreateCached(KIT_TEX_CACHE, cacheKey, () => {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (alpha) ctx.clearRect(0, 0, width, height);
    drawFn(ctx, width, height);
    const tex = new THREE.CanvasTexture(canvas);
    // 明确标出一次性绘制的实体纹理。文字屏、透明贴片和动态纹理仍需独立渲染。
    if (!alpha && cacheKey.startsWith('lbz_tex_')) tex.userData.staticIslandSurface = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (repeatX !== 1 || repeatY !== 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    } else if (!alpha) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

// ---------------------------------------------------------------------------
// 1. 高精度程序化手绘 2D 纹理集（1.6m 人眼贴脸清晰细腻，零糊斑）
// ---------------------------------------------------------------------------
function getTeakPlankTexture() {
  return makeCanvasTexture('lbz_tex_teak_plank_bali_v2', 512, 512, (ctx, w, h) => {
    // 巴厘岛日光漂白浅橡木甲板（明快透亮、柔和暖灰缝隙与香槟金船钉）
    ctx.fillStyle = '#e7d0a7';
    ctx.fillRect(0, 0, w, h);
    const plankCount = 8;
    const ph = h / plankCount;
    const rnd = seededRand(11);
    for (let i = 0; i < plankCount; i++) {
      const y = i * ph;
      const toneShift = Math.round((rnd() - 0.5) * 14);
      ctx.fillStyle = `rgb(${232 + toneShift}, ${210 + Math.round(toneShift * 0.85)}, ${170 + Math.round(toneShift * 0.7)})`;
      ctx.fillRect(0, y, w, ph);
      // 柔和日光漂白木纹
      ctx.strokeStyle = 'rgba(176, 146, 106, 0.16)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 6; g++) {
        const gy = y + 6 + (g / 6) * (ph - 12);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.33, gy + (rnd() - 0.5) * 4, w * 0.66, gy + (rnd() - 0.5) * 4, w, gy);
        ctx.stroke();
      }
      // 错缝端接与香槟金细钉
      const jointX = ((i * 193 + 84) % (w - 60)) + 30;
      ctx.fillStyle = 'rgba(148, 122, 92, 0.36)';
      ctx.fillRect(jointX, y, 2, ph);
      ctx.fillStyle = 'rgba(228, 188, 106, 0.58)';
      for (const dy of [ph * 0.28, ph * 0.72]) {
        ctx.beginPath();
        ctx.arc(jointX - 9, y + dy, 2.0, 0, Math.PI * 2);
        ctx.arc(jointX + 11, y + dy, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 细腻拼缝线与日光高光沿
      ctx.fillStyle = 'rgba(146, 120, 90, 0.38)';
      ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(255, 250, 238, 0.36)';
      ctx.fillRect(0, y + 2, w, 1.5);
    }
  });
}

function getCedarGrainTexture() {
  return makeCanvasTexture('lbz_tex_bamboo_honey_bali_v2', 256, 256, (ctx, w, h) => {
    // 巴厘岛浅蜜金层压竹构与白橡木纹（告别暗沉泥棕！）
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e3c898');
    grad.addColorStop(0.5, '#d7b680');
    grad.addColorStop(1, '#cba66d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const rnd = seededRand(23);
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * h;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(164, 126, 74, 0.20)' : 'rgba(255, 244, 218, 0.24)';
      ctx.lineWidth = 1.4 + rnd() * 1.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 5, w * 0.7, y + (rnd() - 0.5) * 5, w, y);
      ctx.stroke();
    }
    // 柔和天然竹节横纹
    for (let k = 1; k < 4; k++) {
      const nx = (k / 4) * w;
      ctx.fillStyle = 'rgba(154, 118, 68, 0.22)';
      ctx.fillRect(nx, 0, 2.5, h);
      ctx.fillStyle = 'rgba(255, 246, 224, 0.26)';
      ctx.fillRect(nx + 2.5, 0, 2, h);
    }
  });
}

function getBaliThatchTexture() {
  return makeCanvasTexture('lbz_tex_bali_thatch_sunlit_v2', 512, 512, (ctx, w, h) => {
    // 日光漂白浅奶油金巴厘岛轻盈茅草/竹编肌理（明亮通透，0 泥棕压抑感！）
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#f4e8ca');
    grad.addColorStop(0.5, '#ead8b0');
    grad.addColorStop(1, '#dcc798');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const rnd = seededRand(37);
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      const rowGrad = ctx.createLinearGradient(0, y0, 0, y0 + rh);
      rowGrad.addColorStop(0, 'rgba(255, 250, 232, 0.34)');
      rowGrad.addColorStop(0.75, 'rgba(214, 188, 134, 0.08)');
      rowGrad.addColorStop(1, 'rgba(168, 140, 92, 0.24)');
      ctx.fillStyle = rowGrad;
      ctx.fillRect(0, y0, w, rh);

      // 细密浅金日光草纤维
      for (let s = 0; s < 140; s++) {
        const sx = rnd() * w;
        const lean = (rnd() - 0.5) * 4.5;
        ctx.strokeStyle =
          s % 3 === 0
            ? 'rgba(255, 252, 240, 0.48)'
            : s % 3 === 1
              ? 'rgba(182, 154, 104, 0.26)'
              : 'rgba(224, 200, 146, 0.34)';
        ctx.lineWidth = 1.4 + rnd() * 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, y0 - 2);
        ctx.lineTo(sx + lean, y0 + rh + 4);
        ctx.stroke();
      }
      // 轻盈天然藤线
      ctx.fillStyle = 'rgba(176, 146, 98, 0.22)';
      ctx.fillRect(0, y0 + rh * 0.24, w, 1.8);
    }
  });
}

function getRattanWeaveTexture() {
  return makeCanvasTexture('lbz_tex_rattan_weave_bali_v2', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e5cfa6';
    ctx.fillRect(0, 0, w, h);
    const step = 16;
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const alt = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = alt ? '#f2e2c2' : '#d8bc8e';
        ctx.fillRect(x + 1.5, y + 1.5, step - 3, step - 3);
        ctx.strokeStyle = 'rgba(154, 122, 80, 0.26)';
        ctx.lineWidth = 1.1;
        if (alt) {
          ctx.beginPath();
          ctx.moveTo(x + 2, y + step * 0.5);
          ctx.lineTo(x + step - 2, y + step * 0.5);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(x + step * 0.5, y + 2);
          ctx.lineTo(x + step * 0.5, y + step - 2);
          ctx.stroke();
        }
      }
    }
  });
}

function getCoralSandTexture() {
  return makeCanvasTexture('lbz_tex_coral_sand_bali_v2', 512, 512, (ctx, w, h) => {
    // 巴厘岛漂白奶油白珊瑚细沙
    ctx.fillStyle = '#f8f0df';
    ctx.fillRect(0, 0, w, h);
    const rnd = seededRand(53);
    for (let y = 0; y < h; y += 20) {
      ctx.strokeStyle = 'rgba(232, 212, 180, 0.30)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 32) {
        const wy = y + Math.sin((x / w) * Math.PI * 4 + y * 0.05) * 4;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const px = rnd() * w;
      const py = rnd() * h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,252,0.68)' : 'rgba(216,194,158,0.24)';
      ctx.fillRect(px, py, 2.2, 2.2);
    }
  });
}

function getStuccoTexture() {
  return makeCanvasTexture('lbz_tex_stucco_bali_v2', 256, 256, (ctx, w, h) => {
    // 纯净巴厘岛日光暖白灰泥墙面
    ctx.fillStyle = '#faf8f3';
    ctx.fillRect(0, 0, w, h);
    const rnd = seededRand(71);
    for (let i = 0; i < 220; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 8 + rnd() * 24;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(240, 234, 224, 0.16)' : 'rgba(255, 255, 255, 0.24)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** 高清 512×512 巴厘奢华白大理石细金纹贴图（主吧台、VIP台面、泳池边沿专属） */
function getWhiteMarbleTexture() {
  return makeCanvasTexture('lbz_tex_white_marble_bali_v2', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(0, 0, w, h);
    const rnd = seededRand(89);
    // 柔雅浅灰香槟天然石脉
    for (let i = 0; i < 16; i++) {
      const y0 = rnd() * h;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(218, 198, 166, 0.22)' : 'rgba(196, 196, 194, 0.18)';
      ctx.lineWidth = 1.2 + rnd() * 2.8;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(
        w * 0.33,
        y0 + (rnd() - 0.5) * 90,
        w * 0.66,
        y0 + (rnd() - 0.5) * 90,
        w,
        y0 + (rnd() - 0.5) * 50
      );
      ctx.stroke();
    }
    // 大板奢华拼缝微线
    ctx.strokeStyle = 'rgba(210, 204, 194, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  });
}

function getPalmBarkTexture() {
  return makeCanvasTexture('lbz_tex_palm_bark_v1', 256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#9e8264';
    ctx.fillRect(0, 0, w, h);
    const rings = 22;
    const rh = h / rings;
    const rnd = seededRand(97);
    for (let i = 0; i < rings; i++) {
      const y = i * rh;
      const g = ctx.createLinearGradient(0, y, 0, y + rh);
      g.addColorStop(0, '#785e44');
      g.addColorStop(0.28, '#ab8f70');
      g.addColorStop(0.85, '#92765a');
      g.addColorStop(1, '#685038');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, rh);
      ctx.strokeStyle = 'rgba(62, 44, 28, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y + 2);
      ctx.bezierCurveTo(w * 0.35, y + (rnd() - 0.5) * 4, w * 0.7, y + (rnd() - 0.5) * 4, w, y + 2);
      ctx.stroke();
    }
  });
}

/** 高清 512×512 手绘羽状椰子树叶 Alpha-Cutout 贴图（36 片锋利舒展小羽片 + 中心金绿叶脉） */
function getPalmFrondAlphaTexture() {
  return makeCanvasTexture(
    'lbz_tex_palm_frond_alpha_v1',
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;

      // 两侧 18 对羽状小叶（从叶柄底部延展至梢端，自然渐收且微弯）
      const pairs = 19;
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1); // 0 = base (bottom), 1 = tip (top)
        const baseY = h * 0.94 - t * (h * 0.86);
        const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94 + 0.14);
        const leafLen = (68 + envelope * 158) * (1 - t * 0.14);
        const leafW = 11 + envelope * 10;

        for (const side of [-1, 1]) {
          const tipX = cx + side * leafLen;
          const tipY = baseY - (28 + t * 52) + (1 - envelope) * 14;
          const ctrlX = cx + side * leafLen * 0.54;
          const ctrlY = baseY - (24 + envelope * 26);

          const grad = ctx.createLinearGradient(cx, baseY, tipX, tipY);
          grad.addColorStop(0, '#376f3b');
          grad.addColorStop(0.45, '#58a34d');
          grad.addColorStop(0.82, '#82c557');
          grad.addColorStop(1, '#a9da68');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(cx, baseY - leafW * 0.32);
          ctx.quadraticCurveTo(ctrlX, ctrlY - leafW * 0.65, tipX, tipY);
          ctx.quadraticCurveTo(ctrlX, ctrlY + leafW * 0.55, cx, baseY + leafW * 0.36);
          ctx.closePath();
          ctx.fill();

          // 每片小羽叶清晰明暗叶脉高光
          ctx.strokeStyle = 'rgba(220, 246, 160, 0.34)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, baseY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();
        }
      }

      // 顶部中央主羽叶
      ctx.fillStyle = '#7ec054';
      ctx.beginPath();
      ctx.moveTo(cx - 10, h * 0.14);
      ctx.quadraticCurveTo(cx - 4, h * 0.05, cx, h * 0.015);
      ctx.quadraticCurveTo(cx + 4, h * 0.05, cx + 10, h * 0.14);
      ctx.closePath();
      ctx.fill();

      // 中央主叶柄（黄绿暖光中肋）
      const ribGrad = ctx.createLinearGradient(0, h, 0, 0);
      ribGrad.addColorStop(0, '#809b42');
      ribGrad.addColorStop(0.5, '#a8c754');
      ribGrad.addColorStop(1, '#cde06c');
      ctx.strokeStyle = ribGrad;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.99);
      ctx.lineTo(cx, h * 0.06);
      ctx.stroke();
    },
    { alpha: true }
  );
}

/** 高清 512×512 龟背竹 / 天堂鸟热带阔叶 Alpha-Cutout 贴图（供热带花池与装饰盆栽使用） */
function getTropicalBroadleafAlphaTexture() {
  return makeCanvasTexture(
    'lbz_tex_tropical_broadleaf_alpha_v1',
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);

      const drawMonstera = (bx, by, len, wid, angle, hueTint = 0) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angle);

        // 叶柄
        ctx.strokeStyle = '#477f42';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -len * 0.35);
        ctx.stroke();

        // 龟背竹心形阔叶主轮廓
        const g = ctx.createLinearGradient(-wid * 0.5, -len, wid * 0.5, -len * 0.2);
        g.addColorStop(0, hueTint ? '#69b355' : '#539e4c');
        g.addColorStop(0.55, hueTint ? '#488d42' : '#3d8241');
        g.addColorStop(1, '#265b32');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.24);
        ctx.bezierCurveTo(-wid * 0.68, -len * 0.26, -wid * 0.72, -len * 0.74, 0, -len);
        ctx.bezierCurveTo(wid * 0.72, -len * 0.74, wid * 0.68, -len * 0.26, 0, -len * 0.24);
        ctx.closePath();
        ctx.fill();

        // 镂空裂叶切口（erase 出自然龟背竹叶裂！）
        ctx.globalCompositeOperation = 'destination-out';
        for (const side of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            const ky = -len * (0.44 + k * 0.16);
            ctx.beginPath();
            ctx.moveTo(side * wid * 0.62, ky - 5);
            ctx.quadraticCurveTo(side * wid * 0.22, ky, side * wid * 0.16, ky + 4);
            ctx.quadraticCurveTo(side * wid * 0.22, ky + 10, side * wid * 0.64, ky + 12);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.globalCompositeOperation = 'source-over';

        // 主叶脉高光
        ctx.strokeStyle = 'rgba(196, 238, 148, 0.42)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.24);
        ctx.lineTo(0, -len * 0.94);
        ctx.stroke();
        ctx.restore();
      };

      drawMonstera(w * 0.5, h * 0.96, 370, 230, 0.0, 0);
      drawMonstera(w * 0.42, h * 0.94, 310, 195, -0.46, 1);
      drawMonstera(w * 0.58, h * 0.94, 315, 195, 0.48, 1);
      drawMonstera(w * 0.46, h * 0.95, 250, 165, -0.82, 0);
      drawMonstera(w * 0.54, h * 0.95, 250, 165, 0.84, 0);
    },
    { alpha: true }
  );
}

/** 高清 512×512 巴厘鸡蛋花（白瓣金蕊）+ 柳州洋紫荆粉花繁叶 Alpha-Cutout 贴图 */
function getBauhiniaBlossomAlphaTexture() {
  return makeCanvasTexture(
    'lbz_tex_frangipani_bauhinia_alpha_v2',
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const rnd = seededRand(131);

      // 底层青翠热带叶簇
      for (let i = 0; i < 20; i++) {
        const lx = 74 + rnd() * (w - 148);
        const ly = 72 + rnd() * (h - 144);
        const rad = 26 + rnd() * 22;
        const rot = rnd() * Math.PI * 2;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle = i % 2 === 0 ? '#509e4e' : '#3a8443';
        ctx.beginPath();
        ctx.arc(-rad * 0.34, 0, rad * 0.55, 0, Math.PI * 2);
        ctx.arc(rad * 0.34, 0, rad * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 巴厘岛标志五瓣鸡蛋花（纯白花瓣 + 暖金花蕊）与少量柔粉紫荆点缀
      const drawBlossom = (bx, by, size, rot, isFrangipani) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(rot);
        for (let p = 0; p < 5; p++) {
          ctx.save();
          ctx.rotate((p / 5) * Math.PI * 2);
          const pg = ctx.createLinearGradient(0, 0, 0, -size);
          if (isFrangipani) {
            pg.addColorStop(0, '#ffd449');
            pg.addColorStop(0.36, '#fff4bf');
            pg.addColorStop(0.72, '#fffef8');
            pg.addColorStop(1, '#ffffff');
          } else {
            pg.addColorStop(0, p === 0 ? '#ea5c90' : '#f480a8');
            pg.addColorStop(0.58, '#ffb6ce');
            pg.addColorStop(1, '#fff6fa');
          }
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.moveTo(0, -size * 0.08);
          ctx.bezierCurveTo(-size * 0.42, -size * 0.34, -size * 0.36, -size * 0.94, 0, -size);
          ctx.bezierCurveTo(size * 0.36, -size * 0.94, size * 0.42, -size * 0.34, 0, -size * 0.08);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = isFrangipani ? '#ffbe26' : '#ffe588';
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      const clusters = [
        [256, 230, 58, true],
        [156, 178, 50, true],
        [358, 192, 52, false],
        [176, 326, 48, false],
        [334, 336, 50, true],
        [262, 118, 44, true],
        [102, 260, 42, true],
        [412, 272, 44, true],
        [252, 396, 46, false],
      ];
      for (let i = 0; i < clusters.length; i++) {
        const [bx, by, sz, isF] = clusters[i];
        drawBlossom(bx, by, sz, i * 0.72, isF);
      }
    },
    { alpha: true }
  );
}

/** 高清 512×512 巴厘岛日光洁白洞石大板拼花纹理（无边泳池甲板、迎宾广场、悬崖台地通用） */
function getTravertineTileTexture() {
  return makeCanvasTexture('lbz_tex_travertine_tile_bali_v2', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f7f4ec';
    ctx.fillRect(0, 0, w, h);
    const cols = 4;
    const rows = 4;
    const cw = w / cols;
    const rh = h / rows;
    const rnd = seededRand(157);
    for (let r = 0; r < rows; r++) {
      const xOff = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + xOff;
        const y = r * rh;
        const shift = Math.round((rnd() - 0.5) * 10);
        ctx.fillStyle = `rgb(${248 + shift}, ${245 + shift}, ${237 + Math.round(shift * 0.85)})`;
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
        // 细腻浅暖白洞石水平矿纹
        ctx.strokeStyle = 'rgba(206, 196, 178, 0.22)';
        ctx.lineWidth = 1.8;
        for (let s = 0; s < 4; s++) {
          const sy = y + 14 + s * (rh * 0.22);
          ctx.beginPath();
          ctx.moveTo(x + 6, sy);
          ctx.lineTo(x + cw - 6, sy + (rnd() - 0.5) * 4);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(196, 186, 170, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, cw - 2, rh - 2);
      }
    }
  });
}

/** 高清 512×512 热带芭蕉阔叶 + 天堂鸟橙花 + 紫红三角梅浓密灌木树篱 Alpha-Cutout 贴图（0 球体！） */
function getTropicalHedgeAlphaTexture() {
  return makeCanvasTexture(
    'lbz_tex_tropical_hedge_alpha_v1',
    512,
    512,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const rnd = seededRand(173);

      // 底层浓密芭蕉阔叶与旅人蕉大叶片（宽阔扇形展开，完全覆盖视线无光秃缝隙）
      for (let i = 0; i < 11; i++) {
        const bx = 56 + (i / 10) * (w - 112);
        const by = h * 0.98;
        const len = 250 + (i % 3) * 72 + rnd() * 34;
        const wid = 68 + (i % 2) * 24;
        const ang = (i - 5) * 0.14 + (rnd() - 0.5) * 0.16;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ang);
        const g = ctx.createLinearGradient(0, 0, 0, -len);
        g.addColorStop(0, '#22522d');
        g.addColorStop(0.45, '#3b823f');
        g.addColorStop(0.85, '#64b24e');
        g.addColorStop(1, '#8fd160');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-wid * 0.72, -len * 0.28, -wid * 0.62, -len * 0.80, 0, -len);
        ctx.bezierCurveTo(wid * 0.62, -len * 0.80, wid * 0.72, -len * 0.28, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(205, 240, 145, 0.36)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(0, -len * 0.94);
        ctx.stroke();
        ctx.restore();
      }

      // 中景亮橙热带天堂鸟花箭（Bird-of-Paradise）
      for (const [fx, fy, rot] of [
        [130, 198, -0.32],
        [262, 142, 0.08],
        [388, 190, 0.36],
      ]) {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(rot);
        ctx.strokeStyle = '#38743a';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(0, 140);
        ctx.lineTo(0, 0);
        ctx.stroke();
        // 橙红花瓣冠
        for (let k = -1; k <= 1; k++) {
          ctx.fillStyle = k === 0 ? '#ff6b35' : '#ff9f43';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(k * 26 - 14, -46, k * 34 + 12, -62);
          ctx.quadraticCurveTo(k * 16 + 22, -26, 0, 0);
          ctx.fill();
        }
        ctx.fillStyle = '#3a86ff';
        ctx.beginPath();
        ctx.moveTo(0, -4);
        ctx.lineTo(28, -26);
        ctx.lineTo(8, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 前景巴厘岛洁白金蕊鸡蛋花 + 绯粉三角梅点缀
      for (let i = 0; i < 18; i++) {
        const px = 68 + rnd() * (w - 136);
        const py = 128 + rnd() * (h - 240);
        const r = 16 + rnd() * 14;
        const isFrangipani = i % 3 !== 0;
        const petals = isFrangipani ? 5 : 4;
        for (let p = 0; p < petals; p++) {
          const a = (p / petals) * Math.PI * 2 + i * 0.5;
          ctx.fillStyle = isFrangipani
            ? (p % 2 === 0 ? '#fffef8' : '#fff8de')
            : (p % 2 === 0 ? '#f472b6' : '#f9a8d4');
          ctx.beginPath();
          ctx.ellipse(px + Math.cos(a) * r * 0.54, py + Math.sin(a) * r * 0.54, r * 0.56, r * 0.38, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isFrangipani ? '#ffd24c' : '#fff5d6';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { alpha: true }
  );
}

/** 高清 256×256 暖金灯珠软光晕贴图（AdditiveBlending，0 动态光源呈现电影级星夜灯串光晕） */
function getWarmGlowSpriteTexture() {
  return makeCanvasTexture(
    'lbz_tex_warm_glow_halo_v1',
    128,
    128,
    (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
      g.addColorStop(0.0, 'rgba(255, 245, 204, 0.95)');
      g.addColorStop(0.26, 'rgba(255, 206, 112, 0.58)');
      g.addColorStop(0.62, 'rgba(255, 160, 72, 0.18)');
      g.addColorStop(1.0, 'rgba(255, 140, 52, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { alpha: true }
  );
}

// ---------------------------------------------------------------------------
// 2. 共享吉卜力热带材质库工厂（100% MeshToonMaterial(crisp3) + MeshBasicMaterial）
// ---------------------------------------------------------------------------
function attachVertexColorEmissiveMod(mat, keyTag) {
  mat.customProgramCacheKey = () => keyTag;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif'
    );
  };
  return mat;
}

/**
 * 创建萝卜洲落日海岛酒吧完整材质库，支持 setNightMix(0..1) 与 setClayMode(boolean) 全局联动。
 */
export function createLuobozhouBarMaterials() {
  const grad3 = getAnimeToonGradient('crisp3');
  const toonRegistry = [];
  const glowRegistry = [];
  const haloRegistry = [];

  const mkToon = (hex, opts = {}) => {
    const baseHex = hex;
    const clayHex = opts.clayColor ?? LUOBOZHOU_PALETTE.clayWhite;
    const dayEmissive = opts.dayEmissive ?? 0.04;
    const nightEmissive = opts.nightEmissive ?? 0.24;
    const emissiveHex = opts.emissiveHex ?? 0xffe2b0;
    const mat = new THREE.MeshToonMaterial({
      color: baseHex,
      gradientMap: grad3,
      map: opts.map ?? null,
      vertexColors: Boolean(opts.vertexColors),
      transparent: Boolean(opts.transparent),
      opacity: opts.opacity ?? 1.0,
      alphaTest: opts.alphaTest ?? 0,
      side: opts.side ?? THREE.FrontSide,
      depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : !opts.transparent,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity: dayEmissive,
      polygonOffset: Boolean(opts.polygonOffset),
      polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
      polygonOffsetUnits: opts.polygonOffsetUnits ?? 0,
    });
    if (opts.vertexColors) {
      attachVertexColorEmissiveMod(mat, opts.shaderKey || 'lbz_vcol_toon_v1');
    }
    if (opts.isAnimeGlass) mat.userData.isAnimeGlass = true;
    if (opts.skipAnimeOutline) mat.userData.skipAnimeOutline = true;
    if (opts.skipPlanarReflection) mat.userData.skipPlanarReflection = true;

    toonRegistry.push({
      mat,
      baseHex,
      clayHex,
      map: opts.map ?? null,
      emissiveHex,
      nightEmissiveHex: opts.nightEmissiveHex ?? emissiveHex,
      dayEmissive,
      nightEmissive,
      dayOpacity: opts.opacity ?? 1.0,
      nightOpacity: opts.nightOpacity ?? opts.opacity ?? 1.0,
      isGlass: Boolean(opts.isAnimeGlass),
      isFoliage: Boolean(opts.isFoliage),
    });
    return mat;
  };

  const mkGlow = (dayHex, nightHex = dayHex, opts = {}) => {
    const mat = new THREE.MeshBasicMaterial({
      color: dayHex,
      vertexColors: Boolean(opts.vertexColors),
      transparent: Boolean(opts.transparent),
      opacity: opts.dayOpacity ?? opts.opacity ?? 1.0,
      depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : !opts.transparent,
      side: opts.side ?? THREE.FrontSide,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      forceSinglePass: Boolean(opts.isHalo && opts.additive), // 交叉光片叠加与前后顺序无关。
      map: opts.map ?? null,
    });
    mat.userData.skipAnimeOutline = true;
    if (opts.skipPlanarReflection) mat.userData.skipPlanarReflection = true;
    const entry = {
      mat,
      dayColor: new THREE.Color(dayHex),
      nightColor: new THREE.Color(nightHex),
      dayOpacity: opts.dayOpacity ?? opts.opacity ?? 1.0,
      nightOpacity: opts.nightOpacity ?? opts.opacity ?? 1.0,
      isHalo: Boolean(opts.isHalo),
    };
    if (opts.isHalo) haloRegistry.push(entry);
    else glowRegistry.push(entry);
    return mat;
  };

  const teakTex = getTeakPlankTexture();
  const cedarTex = getCedarGrainTexture();
  const thatchTex = getBaliThatchTexture();
  const rattanTex = getRattanWeaveTexture();
  const sandTex = getCoralSandTexture();
  const stuccoTex = getStuccoTexture();
  const whiteMarbleTex = getWhiteMarbleTexture();
  const travertineTex = getTravertineTileTexture();
  const palmBarkTex = getPalmBarkTexture();
  const palmFrondTex = getPalmFrondAlphaTexture();
  const broadleafTex = getTropicalBroadleafAlphaTexture();
  const bauhiniaTex = getBauhiniaBlossomAlphaTexture();
  const tropicalHedgeTex = getTropicalHedgeAlphaTexture();
  const glowHaloTex = getWarmGlowSpriteTexture();

  const mats = {
    // 现代奢华巴厘岛日光建筑材质（白大理石/日光白灰泥/洞石/浅蜜竹构/白橡木/纯白帆布）
    teak: mkToon(0xffffff, {
      map: teakTex,
      dayEmissive: 0.08,
      nightEmissive: 0.24,
      emissiveHex: 0xffe0b2,
      clayColor: 0xece6dc,
    }),
    teakSolid: mkToon(LUOBOZHOU_PALETTE.teak, {
      dayEmissive: 0.08,
      nightEmissive: 0.24,
      emissiveHex: 0xffe0b2,
      clayColor: 0xece6dc,
    }),
    bambooHoney: mkToon(0xffffff, {
      map: cedarTex,
      side: THREE.DoubleSide,
      dayEmissive: 0.09,
      nightEmissive: 0.28,
      emissiveHex: 0xffd996,
      clayColor: 0xe4dcd0,
    }),
    cedar: mkToon(0xffffff, {
      map: cedarTex,
      dayEmissive: 0.07,
      nightEmissive: 0.24,
      emissiveHex: 0xffd494,
      clayColor: 0xdcd4c8,
    }),
    cedarDeep: mkToon(LUOBOZHOU_PALETTE.cedarDeep, {
      dayEmissive: 0.06,
      nightEmissive: 0.20,
      emissiveHex: 0xffca84,
      clayColor: 0xcfc7ba,
    }),
    driftwood: mkToon(LUOBOZHOU_PALETTE.driftwood, {
      dayEmissive: 0.07,
      nightEmissive: 0.18,
      clayColor: 0xe4ded4,
    }),
    stucco: mkToon(0xffffff, {
      map: stuccoTex,
      dayEmissive: 0.10,
      nightEmissive: 0.26,
      emissiveHex: 0xffe9c8,
      clayColor: 0xf4f1eb,
    }),
    whiteMarble: mkToon(0xffffff, {
      map: whiteMarbleTex,
      dayEmissive: 0.12,
      nightEmissive: 0.28,
      emissiveHex: 0xfff0d4,
      clayColor: 0xf7f5f0,
    }),
    whiteCanvas: mkToon(0xffffff, {
      side: THREE.DoubleSide,
      dayEmissive: 0.14,
      nightEmissive: 0.30,
      emissiveHex: 0xffecd0,
      clayColor: 0xf6f3ee,
    }),
    thatchGold: mkToon(0xffffff, {
      map: thatchTex,
      side: THREE.DoubleSide,
      dayEmissive: 0.09,
      nightEmissive: 0.24,
      emissiveHex: 0xffdc9c,
      clayColor: 0xeae2d2,
    }),
    thatchDeep: mkToon(LUOBOZHOU_PALETTE.thatchDeep, {
      side: THREE.DoubleSide,
      dayEmissive: 0.07,
      nightEmissive: 0.20,
      emissiveHex: 0xffcf88,
      clayColor: 0xe0d6c4,
    }),
    rattan: mkToon(0xffffff, {
      map: rattanTex,
      side: THREE.DoubleSide,
      dayEmissive: 0.06,
      nightEmissive: 0.28,
      emissiveHex: 0xffcc7e,
      clayColor: 0xe2d9ca,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    coralSand: mkToon(0xffffff, {
      map: sandTex,
      dayEmissive: 0.06,
      nightEmissive: 0.10,
      emissiveHex: 0xffe4bc,
      clayColor: 0xebe6dc,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    limestone: mkToon(LUOBOZHOU_PALETTE.limestone, {
      dayEmissive: 0.05,
      nightEmissive: 0.15,
      emissiveHex: 0xffe2bc,
      clayColor: 0xe5e0d8,
    }),
    linen: mkToon(LUOBOZHOU_PALETTE.linen, {
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.90,
      depthWrite: true,
      dayEmissive: 0.08,
      nightEmissive: 0.26,
      emissiveHex: 0xffe4b8,
      clayColor: 0xf4f1eb,
    }),
    linenSheer: mkToon(LUOBOZHOU_PALETTE.linen, {
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      dayEmissive: 0.10,
      nightEmissive: 0.30,
      emissiveHex: 0xffdfad,
      skipAnimeOutline: true,
      clayColor: 0xf0ece6,
    }),
    cushionCoral: mkToon(LUOBOZHOU_PALETTE.coral, {
      dayEmissive: 0.06,
      nightEmissive: 0.20,
      emissiveHex: 0xffb085,
      clayColor: 0xded6cc,
    }),
    cushionTurquoise: mkToon(LUOBOZHOU_PALETTE.turquoise, {
      dayEmissive: 0.06,
      nightEmissive: 0.18,
      emissiveHex: 0x8be4d8,
      clayColor: 0xd6dedd,
    }),
    cushionBauhinia: mkToon(LUOBOZHOU_PALETTE.bauhinia, {
      dayEmissive: 0.06,
      nightEmissive: 0.22,
      emissiveHex: 0xffb3c9,
      clayColor: 0xe2d7db,
    }),
    brass: mkToon(LUOBOZHOU_PALETTE.brass, {
      dayEmissive: 0.10,
      nightEmissive: 0.32,
      emissiveHex: 0xffd27a,
      clayColor: 0xd5cec2,
    }),
    copper: mkToon(LUOBOZHOU_PALETTE.copper, {
      dayEmissive: 0.08,
      nightEmissive: 0.28,
      emissiveHex: 0xffae6d,
      clayColor: 0xd1c8bc,
    }),
    iron: mkToon(LUOBOZHOU_PALETTE.iron, {
      dayEmissive: 0.02,
      nightEmissive: 0.06,
      clayColor: 0x99958e,
    }),
    lighthouseRed: mkToon(LUOBOZHOU_PALETTE.lighthouseRed, {
      dayEmissive: 0.06,
      nightEmissive: 0.20,
      emissiveHex: 0xff9b7d,
      clayColor: 0xd4cbc2,
    }),
    lighthouseWhite: mkToon(LUOBOZHOU_PALETTE.lighthouseWhite, {
      dayEmissive: 0.06,
      nightEmissive: 0.22,
      emissiveHex: 0xffe4bc,
      clayColor: 0xf2eee7,
    }),
    turquoiseWater: mkToon(LUOBOZHOU_PALETTE.turquoise, {
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      dayEmissive: 0.12,
      nightEmissive: 0.22,
      emissiveHex: 0x5ed4c4,
      skipAnimeOutline: true,
      clayColor: 0xd7e4e2,
    }),

    // 通透建筑玻璃（低透明空心质感，夜晚透出温润琥珀灯影）
    glassClear: mkToon(0xdff4ff, {
      transparent: true,
      opacity: 0.24,
      nightOpacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
      dayEmissive: 0.08,
      nightEmissive: 0.34,
      emissiveHex: 0xffe2b0,
      nightEmissiveHex: 0xffcb78,
      isAnimeGlass: true,
      skipAnimeOutline: true,
      clayColor: 0xd8e2e8,
    }),

    // 琉璃色半透明酒瓶群（在灯带背光下呈现红/绿/琥珀/金/松石晶莹质感）
    bottleAmber: mkToon(0xe58e26, {
      transparent: true,
      opacity: 0.80,
      dayEmissive: 0.18,
      nightEmissive: 0.56,
      emissiveHex: 0xffb84d,
      skipAnimeOutline: true,
      clayColor: 0xdbd5ca,
    }),
    bottleEmerald: mkToon(0x1f9d6c, {
      transparent: true,
      opacity: 0.80,
      dayEmissive: 0.16,
      nightEmissive: 0.52,
      emissiveHex: 0x4de0a6,
      skipAnimeOutline: true,
      clayColor: 0xd7ded9,
    }),
    bottleRuby: mkToon(0xc83a54, {
      transparent: true,
      opacity: 0.82,
      dayEmissive: 0.18,
      nightEmissive: 0.54,
      emissiveHex: 0xff6e8a,
      skipAnimeOutline: true,
      clayColor: 0xdfd4d7,
    }),
    bottleTurquoise: mkToon(0x28b5b5, {
      transparent: true,
      opacity: 0.78,
      dayEmissive: 0.18,
      nightEmissive: 0.54,
      emissiveHex: 0x6ceae6,
      skipAnimeOutline: true,
      clayColor: 0xd6dfdf,
    }),
    bottleGold: mkToon(0xf2c94c, {
      transparent: true,
      opacity: 0.84,
      dayEmissive: 0.22,
      nightEmissive: 0.62,
      emissiveHex: 0xffe184,
      skipAnimeOutline: true,
      clayColor: 0xe3decb,
    }),

    // 合批顶点色卡通材质（多色精致道具单 DrawCall 合批）
    toonVertexSolid: mkToon(0xffffff, {
      vertexColors: true,
      dayEmissive: 0.06,
      nightEmissive: 0.24,
      emissiveHex: 0xffdfad,
      shaderKey: 'lbz_vcol_solid_v1',
      clayColor: 0xeae5dc,
    }),
    toonVertexBright: mkToon(0xffffff, {
      vertexColors: true,
      dayEmissive: 0.16,
      nightEmissive: 0.42,
      emissiveHex: 0xffe8be,
      shaderKey: 'lbz_vcol_bright_v1',
      clayColor: 0xeee9e0,
    }),

    // 手绘 Alpha-Cutout 热带植被材质（0 球体树冠！）
    palmBark: mkToon(0xffffff, {
      map: palmBarkTex,
      dayEmissive: 0.04,
      nightEmissive: 0.12,
      emissiveHex: 0xffd5a2,
      clayColor: 0xd4cbc0,
    }),
    palmFrond: mkToon(0xffffff, {
      map: palmFrondTex,
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      dayEmissive: 0.10,
      nightEmissive: 0.18,
      emissiveHex: 0x9cd876,
      skipAnimeOutline: true,
      isFoliage: true,
      clayColor: 0xdce2d6,
    }),
    tropicalBroadleaf: mkToon(0xffffff, {
      map: broadleafTex,
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      dayEmissive: 0.08,
      nightEmissive: 0.16,
      emissiveHex: 0x86c872,
      skipAnimeOutline: true,
      isFoliage: true,
      clayColor: 0xd9e0d4,
    }),
    bauhiniaVine: mkToon(0xffffff, {
      map: bauhiniaTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      dayEmissive: 0.16,
      nightEmissive: 0.30,
      emissiveHex: 0xffb8cf,
      skipAnimeOutline: true,
      isFoliage: true,
      clayColor: 0xe6dfe2,
    }),
    tropicalHedge: mkToon(0xffffff, {
      map: tropicalHedgeTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      dayEmissive: 0.09,
      nightEmissive: 0.20,
      emissiveHex: 0x9cd884,
      skipAnimeOutline: true,
      isFoliage: true,
      clayColor: 0xd8dfd3,
    }),
    travertine: mkToon(0xffffff, {
      map: travertineTex,
      dayEmissive: 0.06,
      nightEmissive: 0.20,
      emissiveHex: 0xffe4bc,
      clayColor: 0xebe6dc,
    }),

    // 自发光暖光灯串、灯笼芯、吧台琥珀灯带与夜间软光晕（0 动态光源！）
    wireDark: mkGlow(0x282d33, 0x1e2228),
    edisonBulb: mkGlow(0xffdf9e, 0xffe8a8),
    lanternCore: mkGlow(0xffe19c, 0xffefba),
    barGlowStrip: mkGlow(0xffcf82, 0xffc462),
    coralNeon: mkGlow(0xff9b78, 0xff7e58),
    bauhiniaGlow: mkGlow(0xf896b3, 0xff7da6),
    turquoiseGlow: mkGlow(0x64ddd0, 0x4ee8d8),
    glowVertexBasic: mkGlow(0xffffff, 0xffffff, { vertexColors: true }),
    signalMist: createSignalMist(mkGlow),
    warmGlowHalo: mkGlow(0xffc970, 0xffd27a, {
      map: glowHaloTex,
      transparent: true,
      additive: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      dayOpacity: 0.16,
      nightOpacity: 0.72,
      isHalo: true,
      skipPlanarReflection: true,
    }),
  };

  mats.club = createClubSurfaces(mkToon, makeCanvasTexture, mats);
  let curNightMix = 0;
  let curClayMode = false;

  function applyVisualState() {
    const nm = THREE.MathUtils.clamp(curNightMix, 0, 1);
    mats.club.setNight(curClayMode ? 0 : nm, curClayMode);
    for (let i = 0; i < toonRegistry.length; i++) {
      const e = toonRegistry[i];
      if (curClayMode) {
        e.mat.color.setHex(e.clayHex);
        if (!e.isFoliage) e.mat.map = null;
        e.mat.emissive.setHex(0x000000);
        e.mat.emissiveIntensity = 0;
        e.mat.needsUpdate = true;
      } else {
        e.mat.color.setHex(e.baseHex);
        if (e.mat.map !== e.map) {
          e.mat.map = e.map;
          e.mat.needsUpdate = true;
        }
        e.mat.emissive.setHex(nm > 0.35 ? e.nightEmissiveHex : e.emissiveHex);
        e.mat.emissiveIntensity = THREE.MathUtils.lerp(e.dayEmissive, e.nightEmissive, nm);
        if (e.isGlass) {
          e.mat.opacity = THREE.MathUtils.lerp(e.dayOpacity, e.nightOpacity, nm);
        }
      }
    }
    for (let i = 0; i < glowRegistry.length; i++) {
      const g = glowRegistry[i];
      if (curClayMode) {
        g.mat.color.setHex(LUOBOZHOU_PALETTE.clayMid);
      } else {
        g.mat.color.lerpColors(g.dayColor, g.nightColor, nm);
      }
    }
    for (let i = 0; i < haloRegistry.length; i++) {
      const h = haloRegistry[i];
      h.mat.opacity = curClayMode ? 0 : THREE.MathUtils.lerp(h.dayOpacity, h.nightOpacity, nm);
    }
  }

  mats.signAtlas = createIslandSignAtlas();
  mats.setNightMix = (nightMix = 0) => {
    curNightMix = THREE.MathUtils.clamp(Number(nightMix) || 0, 0, 1);
    applyVisualState();
  };

  mats.setClayMode = (isClay = false) => {
    const next = Boolean(isClay);
    if (next === curClayMode) return;
    curClayMode = next;
    mats.signAtlas?.setClayMode(next);
    applyVisualState();
  };

  mats.dispose = () => {
    mats.signAtlas?.dispose();
    for (const e of toonRegistry) e.mat.dispose();
    for (const g of glowRegistry) g.mat.dispose();
    for (const h of haloRegistry) h.mat.dispose();
  };

  applyVisualState();
  return mats;
}

// ---------------------------------------------------------------------------
// 3. 轻量实心几何体拼装助手（供主酒吧与海岛各分区共用）
// ---------------------------------------------------------------------------
export function boxPart(w, h, d, x, y, z, color, rot = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

export function cylPart(rt, rb, h, segs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

export function lathePart(pointsXY, segs, x, y, z, color, rot = null) {
  const pts = pointsXY.map(([px, py]) => new THREE.Vector2(Math.max(0.001, px), py));
  return {
    geo: new THREE.LatheGeometry(pts, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

export function torusPart(r, tube, rSegs, tSegs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.TorusGeometry(r, tube, rSegs, tSegs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

export function octaPart(r, x, y, z, color, scale = null, rot = null) {
  return {
    geo: new THREE.OctahedronGeometry(r, 0),
    pos: [x, y, z],
    scale,
    rot,
    color,
    disposeSource: true,
  };
}

export function mergePartsWithColors(parts, name = 'LuobozhouMerged') {
  return mergeWithVertexColors(parts, { name });
}

const _tmpMat4 = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpScale = new THREE.Vector3();

/** 将多份相同材质的静态几何体（含 position/normal/uv）合并为单一 DrawCall，大幅提速 60 FPS */
function mergePlacedGeometries(items, placementSink = null) {
  if (!items || items.length === 0) return null;
  const clones = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    // 只保留统一的 position/normal/uv，防止 color 等可选属性不一致
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
        g.deleteAttribute(attr);
      }
    }
    _tmpPos.set(it.x || 0, it.y || 0, it.z || 0);
    _tmpEuler.set(it.rx || 0, it.ry || 0, it.rz || 0, it.order || 'YXZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpScale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScale);
    if (placementSink) placementSink.push(_tmpMat4.clone());
    g.applyMatrix4(_tmpMat4);
    clones.push(g);
  }
  const merged = mergeGeometries(clones, false);
  for (let i = 0; i < clones.length; i++) clones[i].dispose();
  return merged;
}

// ---------------------------------------------------------------------------
// 4. 现代奢华巴厘岛建筑屋顶套件：
//    A) createBaliWaveRoof — Finns Beach Club 同款曲面浪翼层压竹构 / 白帆波浪顶（0 叠层金字塔！）
//    B) createAlilaSlattedCabana — Alila Villas Uluwatu 同款纯白×浅橡木悬挑格栅鸟笼凉亭
//    C) createSweepingThatchRoof — 轻盈浅奶油低坡巴厘单坡微弧亭顶（向后兼容旧调用，彻底去除尖角重檐塔感）
// ---------------------------------------------------------------------------
/**
 * 构建 Finns Beach Club Bali 同款雕塑级曲面浪翼屋顶（连续双壁实心波浪壳 + 底部浅蜜金弯竹肋梁 + 暖金暗槽灯带）。
 * 彻底告别厚重棕黑叠层金字塔，呈献轻盈舒展的现代巴厘岛海滨天际线。
 */
export function createBaliWaveRoof({
  width = 18.0,
  depth = 14.0,
  archHeight = 3.8,
  waveCount = 1,
  wingLift = 0.85,
  thickness = 0.22,
  style = 'bamboo_wave', // 'bamboo_wave' | 'white_sail' | 'butterfly'
  mats,
  addRibs = true,
  addGlowRibs = true,
  nightClub = false,
} = {}) {
  const roofGroup = new THREE.Group();
  roofGroup.name = `BaliWaveRoof_${style}`;

  const wCount = Math.max(1, Math.round(waveCount));
  const segsX = Math.max(24, wCount * 16);
  const segsZ = 16;
  const hw = width * 0.5;
  const hd = depth * 0.5;

  const evalSurf = (u, v) => {
    const xRaw = (u - 0.5) * width;
    const zRaw = (v - 0.5) * depth;
    const az = Math.abs(v * 2 - 1);
    const ax = Math.abs(u * 2 - 1);
    // 檐口微向外舒展展翼
    const x = xRaw * (1.0 + 0.035 * az * az);
    const z = zRaw * (1.0 + 0.025 * ax * ax);

    let y = 0;
    if (style === 'butterfly') {
      y = archHeight * 0.16 + Math.pow(ax, 1.38) * archHeight + Math.pow(az, 2.2) * wingLift * 0.45;
    } else {
      // 多跨 Finns 海浪拱券：每跨中央优雅拱起，南北檐口如海浪翼梢轻盈微翘
      const bayArch = Math.pow(Math.abs(Math.sin(u * wCount * Math.PI)), 0.78);
      const zCenter = Math.sin(v * Math.PI);
      const eaveWaveLift = Math.pow(az, 2.3) * wingLift;
      const sideWingLift = Math.pow(ax, 3.0) * wingLift * 0.42;
      const crestBase = archHeight * (0.28 + 0.72 * zCenter);
      y = bayArch * crestBase + eaveWaveLift + sideWingLift;
    }
    return [x, y, z];
  };

  const positions = [];
  const uvs = [];
  const indices = [];
  const stride = segsX + 1;

  // 顶壳（+Y 法线向上）
  const topBase = 0;
  for (let zi = 0; zi <= segsZ; zi++) {
    const v = zi / segsZ;
    for (let xi = 0; xi <= segsX; xi++) {
      const u = xi / segsX;
      const [px, py, pz] = evalSurf(u, v);
      positions.push(px, py, pz);
      uvs.push(u * Math.max(3, Math.round(width / 3.2)), v * Math.max(3, Math.round(depth / 3.2)));
    }
  }
  for (let zi = 0; zi < segsZ; zi++) {
    for (let xi = 0; xi < segsX; xi++) {
      const a = topBase + zi * stride + xi;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // 底壳（-Y 法线向下，闭合双壁杜绝背面剔除）
  const botBase = positions.length / 3;
  for (let zi = 0; zi <= segsZ; zi++) {
    const v = zi / segsZ;
    for (let xi = 0; xi <= segsX; xi++) {
      const u = xi / segsX;
      const [px, py, pz] = evalSurf(u, v);
      positions.push(px, py - thickness, pz);
      uvs.push(u * Math.max(3, Math.round(width / 3.2)), v * Math.max(3, Math.round(depth / 3.2)));
    }
  }
  for (let zi = 0; zi < segsZ; zi++) {
    for (let xi = 0; xi < segsX; xi++) {
      const a = botBase + zi * stride + xi;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // 四周厚实收口檐边（严格外法线封边）
  const stitchEdge = (samples, getTopBot, flip) => {
    const eBase = positions.length / 3;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const [tx, ty, tz] = getTopBot(t);
      positions.push(tx, ty, tz, tx, ty - thickness, tz);
      uvs.push(t * 8, 0, t * 8, 0.3);
    }
    for (let i = 0; i < samples; i++) {
      const i0 = eBase + i * 2;
      if (!flip) {
        indices.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
      } else {
        indices.push(i0, i0 + 2, i0 + 1, i0 + 2, i0 + 3, i0 + 1);
      }
    }
  };
  stitchEdge(segsX, (t) => evalSurf(t, 1), false); // 南缘 (+Z)
  stitchEdge(segsX, (t) => evalSurf(t, 0), true);  // 北缘 (-Z)
  stitchEdge(segsZ, (t) => evalSurf(1, t), true);  // 东缘 (+X)
  stitchEdge(segsZ, (t) => evalSurf(0, t), false); // 西缘 (-X)

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shellGeo.setIndex(indices);
  shellGeo.computeVertexNormals();

  const natural =
    style === 'white_sail'
      ? (mats.whiteCanvas || mats.linen)
      : style === 'butterfly'
        ? (mats.stucco || mats.whiteMarble)
        : (mats.bambooHoney || mats.thatchGold);
  const shellMat = nightClub ? mats.club.sail : natural;

  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.name = `BaliWaveShell_${style}`;
  shellMesh.userData.obstacle = false; // collision-allow-passthrough: overhead modern Bali wave roof shell
  roofGroup.add(shellMesh);

  // 底部弯曲层压浅蜜金竹肋拱骨 + 檐口洁白/香槟金流线压边（严格贴合壳底内侧，0 穿刺屋顶！）
  if (addRibs) {
    const ribGeos = [];
    const trimGeos = [];
    const glowGeos = [];

    // 1) 横向连续波浪拱肋（贯穿东西各跨）
    const ribRows = Math.max(4, Math.min(8, Math.round(depth / 3.4)));
    for (let r = 0; r < ribRows; r++) {
      const v = ribRows === 1 ? 0.5 : THREE.MathUtils.lerp(0.04, 0.96, r / (ribRows - 1));
      const pts = [];
      const steps = Math.max(18, wCount * 10);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const [px, py, pz] = evalSurf(u, v);
        pts.push(new THREE.Vector3(px, py - thickness - 0.06, pz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      ribGeos.push({ geo: new THREE.TubeGeometry(curve, steps, 0.065, 6, false) });
    }

    // 2) 纵向主脊与谷梁（每跨拱顶与拱谷各一根，构成真正 Finns 编织竹穹感）
    const spineUs = [];
    for (let k = 0; k <= wCount; k++) spineUs.push(k / wCount);
    for (let k = 0; k < wCount; k++) spineUs.push((k + 0.5) / wCount);
    for (let si = 0; si < spineUs.length; si++) {
      const u = spineUs[si];
      const isCrest = si >= wCount + 1;
      const pts = [];
      const glowPts = [];
      for (let j = 0; j <= 14; j++) {
        const v = j / 14;
        const [px, py, pz] = evalSurf(u, v);
        pts.push(new THREE.Vector3(px, py - thickness - 0.085, pz));
        if (isCrest && addGlowRibs && j >= 1 && j <= 13) {
          glowPts.push(new THREE.Vector3(px, py - thickness - 0.145, pz));
        }
      }
      ribGeos.push({
        geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, isCrest ? 0.082 : 0.095, 6, false),
      });
      if (glowPts.length >= 2) {
        glowGeos.push({
          geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(glowPts), 12, 0.030, 5, false),
        });
      }
    }

    // 3) 南北波浪流线型纯白/香槟金飞檐收边
    for (const vEdge of [0, 1]) {
      const pts = [];
      const steps = Math.max(20, wCount * 10);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const [px, py, pz] = evalSurf(u, vEdge);
        pts.push(new THREE.Vector3(px, py - thickness * 0.52, pz));
      }
      trimGeos.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, 0.068, 6, false) });
    }

    const mergedRibs = mergePlacedGeometries(ribGeos);
    for (const r of ribGeos) r.geo.dispose();
    if (mergedRibs) {
      const rm = new THREE.Mesh(mergedRibs, nightClub ? mats.club.frame : (mats.bambooHoney || mats.teakSolid));
      rm.name = nightClub ? 'RiverTruss' : 'BaliWaveBambooRibs';
      rm.userData.obstacle = false; // collision-allow-passthrough: overhead curved bamboo ribs
      roofGroup.add(rm);
    }

    const mergedTrims = mergePlacedGeometries(trimGeos);
    for (const t of trimGeos) t.geo.dispose();
    if (mergedTrims) {
      const tm = new THREE.Mesh(mergedTrims, nightClub ? mats.club.frame : (mats.whiteMarble || mats.stucco));
      tm.name = 'BaliWaveEaveFascia';
      tm.userData.obstacle = false; // collision-allow-passthrough: overhead curved eave fascia
      roofGroup.add(tm);
    }

    const mergedGlow = mergePlacedGeometries(glowGeos);
    for (const g of glowGeos) g.geo.dispose();
    if (mergedGlow) {
      const gm = new THREE.Mesh(mergedGlow, nightClub ? mats.turquoiseGlow : mats.barGlowStrip);
      gm.name = 'BaliWaveWarmGlowRibs';
      gm.userData.obstacle = false; // collision-allow-passthrough: overhead warm recessed bamboo arch LEDs
      gm.userData.skipAnimeOutline = true;
      roofGroup.add(gm);
    }
  }

  roofGroup.userData.getUndersideY = (localX, localZ) => {
    const u = THREE.MathUtils.clamp(localX / Math.max(0.001, width) + 0.5, 0, 1);
    const v = THREE.MathUtils.clamp(localZ / Math.max(0.001, depth) + 0.5, 0, 1);
    const [, py] = evalSurf(u, v);
    return py - thickness;
  };

  return roofGroup;
}

/**
 * 构建 Alila Villas Uluwatu Bali 同款现代奢华悬挑白框×浅橡木格栅“鸟笼”凉亭/水畔轩廊。
 * 标志特征：大尺度纯净白色悬挑平屋檐框架 + 韵律感浅蜜金橡木格栅天窗与局部屏风 + 暖光暗槽 + 飘逸纯白纱幔。
 */
export function createAlilaSlattedCabana({
  width = 10.0,
  depth = 8.0,
  height = 3.6,
  cantilever = 1.4,
  slatSpacing = 0.34,
  mats,
  withLinen = true,
  withColumns = true,
  slatWalls = 'corners', // 'corners' | 'back' | 'none'
} = {}) {
  const group = new THREE.Group();
  group.name = 'AlilaSlattedCabana';

  const outerW = width + cantilever * 2;
  const outerD = depth + cantilever * 2;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const ohw = outerW * 0.5;
  const ohd = outerD * 0.5;

  // 1) 顶部纯白悬挑框架与香槟金细沿 + 透光浅蜜金橡木格栅天幕（全部 obstacle=false 高悬顶构）
  const roofParts = [
    // 四周纯净白色雕塑感悬浮挑檐圈梁
    boxPart(outerW, 0.28, 0.34, 0, height, ohd - 0.17, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(outerW, 0.28, 0.34, 0, height, -ohd + 0.17, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.28, outerD - 0.68, -ohw + 0.17, height, 0, LUOBOZHOU_PALETTE.whiteMarble),
    boxPart(0.34, 0.28, outerD - 0.68, ohw - 0.17, height, 0, LUOBOZHOU_PALETTE.whiteMarble),
    // 上下双层香槟拉丝铜细线收边
    boxPart(outerW + 0.08, 0.045, 0.045, 0, height + 0.15, ohd, LUOBOZHOU_PALETTE.brass),
    boxPart(outerW + 0.08, 0.045, 0.045, 0, height + 0.15, -ohd, LUOBOZHOU_PALETTE.brass),
    boxPart(0.045, 0.045, outerD + 0.08, -ohw, height + 0.15, 0, LUOBOZHOU_PALETTE.brass),
    boxPart(0.045, 0.045, outerD + 0.08, ohw, height + 0.15, 0, LUOBOZHOU_PALETTE.brass),
    // 内圈浅蜜金橡木次梁
    boxPart(width, 0.16, 0.16, 0, height - 0.10, hd - 0.08, LUOBOZHOU_PALETTE.bambooHoney),
    boxPart(width, 0.16, 0.16, 0, height - 0.10, -hd + 0.08, LUOBOZHOU_PALETTE.bambooHoney),
    boxPart(0.16, 0.16, depth, -hw + 0.08, height - 0.10, 0, LUOBOZHOU_PALETTE.bambooHoney),
    boxPart(0.16, 0.16, depth, hw - 0.08, height - 0.10, 0, LUOBOZHOU_PALETTE.bambooHoney),
  ];

  // 顶部韵律感浅蜜金橡木格栅百叶（透出巴厘阳光光影！）
  const innerSpanX = outerW - 0.72;
  const slatCount = Math.max(8, Math.round(innerSpanX / Math.max(0.24, slatSpacing)));
  for (let i = 0; i < slatCount; i++) {
    const sx = THREE.MathUtils.lerp(-innerSpanX * 0.48, innerSpanX * 0.48, i / Math.max(1, slatCount - 1));
    roofParts.push(
      boxPart(
        0.065,
        0.14,
        outerD - 0.56,
        sx,
        height + 0.03,
        0,
        i % 2 === 0 ? LUOBOZHOU_PALETTE.teakWarm : LUOBOZHOU_PALETTE.bambooHoney
      )
    );
  }
  // 垂直纵穿拉杆（构成 Alila 招牌编织格栅鸟笼感）
  const crossBars = Math.max(3, Math.round(depth / 2.2));
  for (let j = 0; j < crossBars; j++) {
    const sz = THREE.MathUtils.lerp(-hd + 0.4, hd - 0.4, j / Math.max(1, crossBars - 1));
    roofParts.push(boxPart(outerW - 0.64, 0.07, 0.07, 0, height - 0.04, sz, LUOBOZHOU_PALETTE.whiteMarble));
  }

  const roofMesh = new THREE.Mesh(mergePartsWithColors(roofParts, 'AlilaCabanaRoof'), mats.toonVertexSolid);
  roofMesh.name = 'AlilaSlattedRoof';
  roofMesh.userData.obstacle = false; // collision-allow-passthrough: overhead Alila slatted pergola roof
  group.add(roofMesh);

  // 2) 顶框内侧一圈隐藏式琥珀暖光暗槽（0 动态光源！）
  const glowParts = [
    boxPart(width - 0.4, 0.045, 0.045, 0, height - 0.16, hd - 0.22, LUOBOZHOU_PALETTE.amberGlow),
    boxPart(width - 0.4, 0.045, 0.045, 0, height - 0.16, -hd + 0.22, LUOBOZHOU_PALETTE.amberGlow),
    boxPart(0.045, 0.045, depth - 0.4, -hw + 0.22, height - 0.16, 0, LUOBOZHOU_PALETTE.amberGlow),
    boxPart(0.045, 0.045, depth - 0.4, hw - 0.22, height - 0.16, 0, LUOBOZHOU_PALETTE.amberGlow),
  ];
  const glowMesh = new THREE.Mesh(mergePartsWithColors(glowParts, 'AlilaCoveGlow'), mats.barGlowStrip);
  glowMesh.userData.obstacle = false; // collision-allow-passthrough: overhead Alila recessed cove LED strip
  glowMesh.userData.skipAnimeOutline = true;
  group.add(glowMesh);

  // 3) 可选细长纯白建筑立柱 + 标志性转角浅橡木格栅“鸟笼”屏风（严格标记 obstacle=true）
  if (withColumns) {
    const colParts = [];
    const corners = [
      [-hw + 0.18, -hd + 0.18],
      [hw - 0.18, -hd + 0.18],
      [-hw + 0.18, hd - 0.18],
      [hw - 0.18, hd - 0.18],
    ];
    for (const [cx, cz] of corners) {
      colParts.push(
        boxPart(0.24, height - 0.12, 0.24, cx, (height - 0.12) * 0.5, cz, LUOBOZHOU_PALETTE.whiteMarble),
        boxPart(0.32, 0.10, 0.32, cx, 0.05, cz, LUOBOZHOU_PALETTE.travertine),
        boxPart(0.28, 0.06, 0.28, cx, height - 0.20, cz, LUOBOZHOU_PALETTE.brass)
      );
    }
    // 转角半透竖向浅蜜金木格栅鸟笼翼片（不阻塞中央动线，纯景框雕塑感）
    if (slatWalls === 'corners') {
      const wingLen = Math.min(1.65, width * 0.20);
      const wingSlats = Math.max(4, Math.round(wingLen / 0.26));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (let k = 1; k <= wingSlats; k++) {
            const offset = k * (wingLen / wingSlats);
            colParts.push(
              boxPart(
                0.055,
                height - 0.22,
                0.085,
                sx * (hw - 0.18 - offset),
                (height - 0.22) * 0.5,
                sz * (hd - 0.18),
                LUOBOZHOU_PALETTE.bambooHoney
              )
            );
          }
        }
      }
    } else if (slatWalls === 'back') {
      const backSlats = Math.max(8, Math.round((width - 0.8) / 0.28));
      for (let k = 0; k < backSlats; k++) {
        const sx = THREE.MathUtils.lerp(-hw + 0.42, hw - 0.42, k / Math.max(1, backSlats - 1));
        colParts.push(
          boxPart(0.055, height - 0.22, 0.085, sx, (height - 0.22) * 0.5, -hd + 0.18, LUOBOZHOU_PALETTE.bambooHoney)
        );
      }
    }

    const colMesh = new THREE.Mesh(mergePartsWithColors(colParts, 'AlilaColumnsAndSlats'), mats.toonVertexSolid);
    colMesh.name = 'AlilaBirdcageColumns';
    colMesh.userData.obstacle = true;
    colMesh.userData.extraObstacle = true;
    colMesh.userData.isThinBarrier = true;
    group.add(colMesh);
  }

  // 4) 四角飘逸纯白亚麻垂幔（0 碰撞阻碍，纯度假质感）
  if (withLinen) {
    const drapeGeos = [];
    const cornerSigns = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sz] of cornerSigns) {
      const cx = sx * (hw - 0.36);
      const cz = sz * (hd - 0.36);
      // 微束腰纯白亚麻柱帘
      const pts = [
        new THREE.Vector2(0.28, 0.08),
        new THREE.Vector2(0.16, height * 0.36),
        new THREE.Vector2(0.24, height * 0.68),
        new THREE.Vector2(0.32, height - 0.18),
      ];
      const lathe = new THREE.LatheGeometry(pts, 8, 0, Math.PI * 1.15);
      drapeGeos.push({
        geo: lathe,
        x: cx,
        y: 0,
        z: cz,
        ry: Math.atan2(-sx, -sz) - 0.55,
      });
    }
    const mergedDrapes = mergePlacedGeometries(drapeGeos);
    for (const d of drapeGeos) d.geo.dispose();
    if (mergedDrapes) {
      const dm = new THREE.Mesh(mergedDrapes, mats.linenSheer);
      dm.name = 'AlilaPureWhiteDrapes';
      dm.userData.obstacle = false; // collision-allow-passthrough: flowing sheer white Bali resort drapes
      dm.userData.skipAnimeOutline = true;
      group.add(dm);
    }
  }

  return group;
}

/**
 * 构建轻盈明亮的现代巴厘岛浅奶油单坡微弧海岸凉亭顶（已去除暗棕沉重重檐与尖角寺庙感，100% 兼容既有调用）。
 */
export function createSweepingThatchRoof({
  width = 16.0,
  depth = 12.0,
  ridgeWidth = 6.2,
  ridgeDepth = 2.6,
  height = 3.2,
  eaveFlare = 0.65,
  concavity = 0.42,
  thickness = 0.24,
  mats,
  addRafters = true,
  addFringe = true,
  cupola = null,
} = {}) {
  const roofGroup = new THREE.Group();
  roofGroup.name = 'SweepingBaliCoastalRoof';

  // 压低屋脊坡度，呈现舒展低伏的现代巴厘海滨亭顶比例，绝不出现尖耸金字塔寺庙轮廓！
  const effHeight = Math.min(height, Math.max(1.30, Math.min(width, depth) * 0.25));
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const rhw = Math.min(hw * 0.85, Math.max(ridgeWidth * 0.5, hw * 0.48));
  const rhd = Math.min(hd * 0.85, Math.max(ridgeDepth * 0.5, hd * 0.34));
  const steps = 6;

  const positions = [];
  const uvs = [];
  const indices = [];

  const ringPoint = (u, s, yOff) => {
    const t = Math.pow(s, 1.0 + Math.min(0.32, concavity));
    const flare = s * s * eaveFlare;
    const xHalf = THREE.MathUtils.lerp(rhw, hw + flare, s);
    const zHalf = THREE.MathUtils.lerp(rhd, hd + flare, s);
    const cornerRatio = Math.abs(Math.sin(u * Math.PI * 2));
    const cornerLift = s * s * (1 - cornerRatio) * 0.22;
    const y = effHeight * (1 - t) + cornerLift + yOff;

    const seg = u * 4;
    let x = 0;
    let z = 0;
    if (seg < 1) {
      x = THREE.MathUtils.lerp(-xHalf, xHalf, seg);
      z = zHalf;
    } else if (seg < 2) {
      x = xHalf;
      z = THREE.MathUtils.lerp(zHalf, -zHalf, seg - 1);
    } else if (seg < 3) {
      x = THREE.MathUtils.lerp(xHalf, -xHalf, seg - 2);
      z = -zHalf;
    } else {
      x = -xHalf;
      z = THREE.MathUtils.lerp(-zHalf, zHalf, seg - 3);
    }
    return [x, y, z];
  };

  const perimSamples = 48;
  const addShell = (yOff, flip) => {
    const baseVert = positions.length / 3;
    for (let si = 0; si <= steps; si++) {
      const s = si / steps;
      for (let pi = 0; pi <= perimSamples; pi++) {
        const u = pi / perimSamples;
        const [px, py, pz] = ringPoint(u, s, yOff);
        positions.push(px, py, pz);
        uvs.push(u * Math.max(4, Math.round((width + depth) / 2.2)), s * Math.max(2, effHeight * 0.95));
      }
    }
    const stride = perimSamples + 1;
    for (let si = 0; si < steps; si++) {
      for (let pi = 0; pi < perimSamples; pi++) {
        const a = baseVert + si * stride + pi;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (!flip) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  };

  addShell(0, false);
  addShell(-thickness, true);

  const edgeBase = positions.length / 3;
  for (let pi = 0; pi <= perimSamples; pi++) {
    const u = pi / perimSamples;
    const [tx, ty, tz] = ringPoint(u, 1, 0);
    const [bx, by, bz] = ringPoint(u, 1, -thickness);
    positions.push(tx, ty, tz, bx, by, bz);
    uvs.push(u * 12, 0, u * 12, 0.4);
  }
  for (let pi = 0; pi < perimSamples; pi++) {
    const i0 = edgeBase + pi * 2;
    indices.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
  }

  const topBase = positions.length / 3;
  positions.push(-rhw, effHeight, rhd, rhw, effHeight, rhd, rhw, effHeight, -rhd, -rhw, effHeight, -rhd);
  uvs.push(0, 0, 2, 0, 2, 1, 0, 1);
  indices.push(topBase, topBase + 1, topBase + 2, topBase, topBase + 2, topBase + 3);

  const thatchGeo = new THREE.BufferGeometry();
  thatchGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  thatchGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  thatchGeo.setIndex(indices);
  thatchGeo.computeVertexNormals();

  const thatchMesh = new THREE.Mesh(thatchGeo, mats.thatchGold);
  thatchMesh.name = 'ThatchShell';
  thatchMesh.userData.obstacle = false; // collision-allow-passthrough: overhead light Bali coastal roof shell
  roofGroup.add(thatchMesh);

  // 轻盈日光浅奶油檐口流苏 + 极简浅竹平压脊（彻底移除尖刺寺庙屋角！）
  if (addFringe) {
    const fringeParts = [];
    const xh = hw + eaveFlare;
    const zh = hd + eaveFlare;
    const yBase = -thickness * 0.65;
    const segsX = Math.max(8, Math.round(xh * 2.0));
    for (let i = 0; i < segsX; i++) {
      const fx = THREE.MathUtils.lerp(-xh + 0.25, xh - 0.25, (i + 0.5) / segsX);
      const hVar = 0.22 * (0.86 + ((i * 7) % 4) * 0.08);
      for (const sz of [-1, 1]) {
        fringeParts.push(
          boxPart(
            (xh * 2) / segsX * 0.90,
            hVar,
            0.07,
            fx,
            yBase - hVar * 0.32,
            sz * zh,
            i % 2 === 0 ? LUOBOZHOU_PALETTE.thatchLight : LUOBOZHOU_PALETTE.thatchGold,
            [sz * 0.18, 0, 0]
          )
        );
      }
    }
    const segsZ = Math.max(6, Math.round(zh * 2.0));
    for (let i = 0; i < segsZ; i++) {
      const fz = THREE.MathUtils.lerp(-zh + 0.25, zh - 0.25, (i + 0.5) / segsZ);
      const hVar = 0.22 * (0.86 + ((i * 11) % 4) * 0.08);
      for (const sx of [-1, 1]) {
        fringeParts.push(
          boxPart(
            0.07,
            hVar,
            (zh * 2) / segsZ * 0.90,
            sx * xh,
            yBase - hVar * 0.32,
            fz,
            i % 2 === 0 ? LUOBOZHOU_PALETTE.thatchLight : LUOBOZHOU_PALETTE.thatchGold,
            [0, 0, -sx * 0.18]
          )
        );
      }
    }
    // 极简柔和浅蜜金竹脊压条（0 寺庙尖角！）
    fringeParts.push(
      cylPart(0.08, 0.08, rhw * 2 + 0.2, 8, 0, effHeight + 0.04, 0, LUOBOZHOU_PALETTE.bambooHoney, [0, 0, Math.PI * 0.5])
    );
    const fringeMesh = new THREE.Mesh(mergePartsWithColors(fringeParts, 'ThatchFringe'), mats.toonVertexSolid);
    fringeMesh.name = 'ThatchFringeAndRidge';
    fringeMesh.userData.obstacle = false; // collision-allow-passthrough: overhead light coastal thatch fringe
    roofGroup.add(fringeMesh);
  }

  // 内部外露浅蜜金竹木椽条（明亮现代巴厘天花，绝无黑棕压抑感！）
  if (addRafters) {
    const rafterParts = [];
    const eaveX = hw + eaveFlare * 0.88;
    const eaveZ = hd + eaveFlare * 0.88;
    const yBottom = -thickness - 0.04;
    const yTop = effHeight - thickness - 0.08;

    rafterParts.push(boxPart(width + 0.2, 0.18, 0.16, 0, yBottom - 0.06, hd - 0.1, LUOBOZHOU_PALETTE.whiteMarble));
    rafterParts.push(boxPart(width + 0.2, 0.18, 0.16, 0, yBottom - 0.06, -hd + 0.1, LUOBOZHOU_PALETTE.whiteMarble));
    rafterParts.push(boxPart(0.16, 0.18, depth + 0.2, -hw + 0.1, yBottom - 0.06, 0, LUOBOZHOU_PALETTE.whiteMarble));
    rafterParts.push(boxPart(0.16, 0.18, depth + 0.2, hw - 0.1, yBottom - 0.06, 0, LUOBOZHOU_PALETTE.whiteMarble));

    const countX = Math.max(5, Math.round(width / 1.45));
    const slopeLenZ = Math.hypot(eaveZ - rhd, yTop - yBottom);
    const pitchZ = Math.atan2(yTop - yBottom, eaveZ - rhd);
    for (let i = 0; i < countX; i++) {
      const rx = THREE.MathUtils.lerp(-rhw - 1.0, rhw + 1.0, i / Math.max(1, countX - 1));
      if (Math.abs(rx) > hw - 0.3) continue;
      for (const sz of [-1, 1]) {
        const midZ = sz * (rhd + eaveZ) * 0.5;
        const midY = (yTop + yBottom) * 0.5;
        rafterParts.push(
          boxPart(0.08, 0.10, slopeLenZ, rx, midY, midZ, LUOBOZHOU_PALETTE.bambooHoney, [sz * pitchZ, 0, 0])
        );
      }
    }
    const countZ = Math.max(4, Math.round(depth / 1.55));
    const slopeLenX = Math.hypot(eaveX - rhw, yTop - yBottom);
    const pitchX = Math.atan2(yTop - yBottom, eaveX - rhw);
    for (let i = 0; i < countZ; i++) {
      const rz = THREE.MathUtils.lerp(-rhd - 0.8, rhd + 0.8, i / Math.max(1, countZ - 1));
      if (Math.abs(rz) > hd - 0.3) continue;
      for (const sx of [-1, 1]) {
        const midX = sx * (rhw + eaveX) * 0.5;
        const midY = (yTop + yBottom) * 0.5;
        rafterParts.push(
          boxPart(slopeLenX, 0.10, 0.08, midX, midY, rz, LUOBOZHOU_PALETTE.bambooHoney, [0, 0, -sx * pitchX])
        );
      }
    }
    rafterParts.push(boxPart(rhw * 2 + 1.2, 0.16, 0.18, 0, yTop - 0.08, 0, LUOBOZHOU_PALETTE.teakWarm));

    const rafterMesh = new THREE.Mesh(mergePartsWithColors(rafterParts, 'ThatchRafters'), mats.toonVertexSolid);
    rafterMesh.name = 'ThatchTimberRafters';
    rafterMesh.userData.obstacle = false; // collision-allow-passthrough: overhead ceiling pale bamboo rafters
    roofGroup.add(rafterMesh);
  }

  // 若调用方要求 cupola，改为极简 Alila 白色平檐采光格栅天窗（绝不再叠第二层尖塔屋顶！）
  if (cupola) {
    const cw = cupola.width ?? rhw * 1.75;
    const cd = cupola.depth ?? Math.max(2.0, rhd * 1.75);
    const ch = Math.min(0.68, cupola.height ?? 0.62);
    const cupGroup = new THREE.Group();
    cupGroup.name = 'ModernBaliSkylightClerestory';
    cupGroup.position.set(0, effHeight - 0.04, 0);

    const glowBox = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.88, ch * 0.68, cd * 0.88), mats.barGlowStrip);
    glowBox.position.y = ch * 0.42;
    glowBox.userData.obstacle = false; // collision-allow-passthrough: modern skylight warm clerestory glow
    glowBox.userData.skipAnimeOutline = true;
    cupGroup.add(glowBox);

    const skyParts = [
      boxPart(cw + 0.9, 0.16, cd + 0.9, 0, ch + 0.08, 0, LUOBOZHOU_PALETTE.whiteMarble),
      boxPart(cw + 0.96, 0.04, cd + 0.96, 0, ch + 0.17, 0, LUOBOZHOU_PALETTE.brass),
    ];
    const postCountX = Math.max(4, Math.round(cw / 0.9));
    for (let i = 0; i <= postCountX; i++) {
      const lx = THREE.MathUtils.lerp(-cw * 0.45, cw * 0.45, i / postCountX);
      for (const sz of [-1, 1]) {
        skyParts.push(boxPart(0.06, ch, 0.06, lx, ch * 0.5, sz * cd * 0.45, LUOBOZHOU_PALETTE.bambooHoney));
      }
    }
    const skyMesh = new THREE.Mesh(mergePartsWithColors(skyParts, 'ModernSkylightFrame'), mats.toonVertexSolid);
    skyMesh.userData.obstacle = false; // collision-allow-passthrough: modern flat skylight clerestory frame
    cupGroup.add(skyMesh);
    roofGroup.add(cupGroup);
  }

  return roofGroup;
}

// ---------------------------------------------------------------------------
// 5. 手绘 Alpha-Cutout 弯曲椰子树与热带花池套件（0 球体泥球树！）
// ---------------------------------------------------------------------------
function getArchedPalmFrondGeometry() {
  return getOrCreateCached(KIT_GEO_CACHE, 'lbz_arched_palm_frond_geo_v2', () => {
    // 6 段饱满宽展的 3D 羽状棕榈叶面（航拍与 1.6m 仰视均浓密大气，绝不显干瘦！）
    const segsL = 6;
    const width = 1.76;
    const length = 3.72;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segsL; i++) {
      const t = i / segsL;
      const z = t * length;
      // 先优雅昂扬展开，随后柔和弧垂形成度假海岛饱满树冠
      const y = Math.sin(t * Math.PI * 0.78) * 0.68 - t * t * 1.08;
      const vLift = 0.11 * Math.sin(t * Math.PI);
      const wScale = 0.76 + Math.sin(t * Math.PI) * 0.38;
      const hw = width * 0.5 * wScale;
      positions.push(-hw, y - vLift, z, 0, y + 0.05, z, hw, y - vLift, z);
      const vCoord = 1 - t;
      uvs.push(0, 1 - vCoord, 0.5, 1 - vCoord, 1, 1 - vCoord);
    }
    for (let i = 0; i < segsL; i++) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return markShared(geo);
  });
}

function getCurvedFoliageCardGeometry() {
  return getOrCreateCached(KIT_GEO_CACHE, 'lbz_curved_foliage_card_v1', () => {
    const segs = 4;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = t * 1.0;
      const z = Math.sin(t * Math.PI * 0.75) * 0.18 + t * t * 0.22;
      const arch = Math.sin(t * Math.PI) * 0.08;
      positions.push(-0.5, y, z - arch, 0, y, z + arch * 0.5, 0.5, y, z - arch);
      uvs.push(0, t, 0.5, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return markShared(geo);
  });
}

function getCoconutClusterGeometry() {
  return getOrCreateCached(KIT_GEO_CACHE, 'lbz_coconut_cluster_geo_v1', () => {
    // 6 颗车削卵形椰果（LatheGeometry，零 SphereGeometry！）
    const nutProfile = [
      [0.01, -0.14],
      [0.09, -0.11],
      [0.125, -0.02],
      [0.115, 0.08],
      [0.065, 0.14],
      [0.01, 0.16],
    ];
    const parts = [];
    const offsets = [
      [0.18, -0.18, 0.10, 0x5c7f34],
      [-0.17, -0.20, 0.12, 0x7b5a36],
      [0.04, -0.24, -0.18, 0x628638],
      [-0.15, -0.16, -0.14, 0x86613a],
      [0.19, -0.25, -0.09, 0x52752e],
      [-0.02, -0.28, 0.19, 0x6d8e3e],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy, oz, col] = offsets[i];
      parts.push(lathePart(nutProfile, 8, ox, oy, oz, col, [0.22 * (i % 2 ? 1 : -1), i * 1.1, 0.18]));
    }
    return markShared(mergePartsWithColors(parts, 'CoconutCluster'));
  });
}

/**
 * 构建一棵自然弧弯、羽状阔叶摇曳的吉卜力热带椰子树（0 球体，100% Alpha-Cutout 羽状叶卡 + 车削椰果）。
 * 下段主干自动标记 `userData.obstacle = true`，树冠明确 `obstacle = false`。
 */
export function createCoconutPalm({
  height = 7.8,
  leanAngle = 0.24,
  leanDir = 0,
  seed = 1,
  mats,
  hasCoconuts = true,
  frondScale = 1.0,
} = {}) {
  const rnd = seededRand(seed * 17 + 3);
  const group = new THREE.Group();
  group.name = `CoconutPalm_${seed}`;

  // 7 段自然弯曲变径带环纹椰树干（沿 leanDir 优雅弧弯）
  const segs = 7;
  const radialSegs = 8;
  const cosD = Math.cos(leanDir);
  const sinD = Math.sin(leanDir);
  const spine = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const bend = Math.pow(t, 1.55) * height * Math.sin(leanAngle);
    const y = t * height * Math.cos(leanAngle * 0.45);
    // 顶部略微回正昂起，宛如宫崎骏海岸椰林剪影
    const x = cosD * bend;
    const z = sinD * bend;
    const rad = THREE.MathUtils.lerp(0.28, 0.125, Math.pow(t, 0.72)) * (i === 0 ? 1.38 : 1.0);
    spine.push({ pos: new THREE.Vector3(x, y, z), rad, t });
  }

  const buildTrunkSlice = (startIdx, endIdx) => {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = startIdx; i <= endIdx; i++) {
      const pt = spine[i];
      const prev = spine[Math.max(0, i - 1)].pos;
      const next = spine[Math.min(segs, i + 1)].pos;
      const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
      const upRef = Math.abs(tangent.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const right = new THREE.Vector3().crossVectors(tangent, upRef).normalize();
      const fwd = new THREE.Vector3().crossVectors(right, tangent).normalize();

      for (let j = 0; j <= radialSegs; j++) {
        const a = (j / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const vx = pt.pos.x + (right.x * ca + fwd.x * sa) * pt.rad;
        const vy = pt.pos.y + (right.y * ca + fwd.y * sa) * pt.rad;
        const vz = pt.pos.z + (right.z * ca + fwd.z * sa) * pt.rad;
        positions.push(vx, vy, vz);
        uvs.push(j / radialSegs, pt.t * (height * 0.42));
      }
    }
    const ringStride = radialSegs + 1;
    const ringCount = endIdx - startIdx;
    for (let i = 0; i < ringCount; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * ringStride + j;
        const b = a + 1;
        const c = a + ringStride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // 下段主干（obstacle = true, extraObstacle = true）与上段高空弯曲树干拆分，既确保人无法穿树干又不形成高空空气墙
  const splitIdx = 3;
  const lowerTrunkMesh = new THREE.Mesh(buildTrunkSlice(0, splitIdx), mats.palmBark);
  lowerTrunkMesh.name = 'PalmTrunkLower';
  lowerTrunkMesh.userData.obstacle = true;
  lowerTrunkMesh.userData.extraObstacle = true;
  lowerTrunkMesh.userData.skipAnimeOutline = true;
  group.add(lowerTrunkMesh);

  const upperTrunkMesh = new THREE.Mesh(buildTrunkSlice(splitIdx, segs), mats.palmBark);
  upperTrunkMesh.name = 'PalmTrunkUpper';
  upperTrunkMesh.userData.obstacle = false; // collision-allow-passthrough: elevated curved palm trunk above 3.2m
  upperTrunkMesh.userData.skipAnimeOutline = true;
  group.add(upperTrunkMesh);

  // 顶部羽状椰叶树冠（3 层共 13 片优雅弧垂 Alpha-Cutout 叶卡）
  const topPos = spine[segs].pos;
  const crownGroup = new THREE.Group();
  crownGroup.name = 'PalmCrown';
  crownGroup.position.copy(topPos);
  crownGroup.userData.obstacle = false; // collision-allow-passthrough: elevated tropical palm frond canopy

  const frondGeo = getArchedPalmFrondGeometry();
  const tiers = [
    { count: 5, pitch: -0.50, sc: 0.84 * frondScale, yOff: 0.16 },
    { count: 6, pitch: -0.14, sc: 1.12 * frondScale, yOff: 0.04 },
    { count: 5, pitch: 0.24, sc: 1.04 * frondScale, yOff: -0.06 },
  ];
  const frondInstances = [];
  for (let ti = 0; ti < tiers.length; ti++) {
    const tier = tiers[ti];
    for (let k = 0; k < tier.count; k++) {
      const yaw = (k / tier.count) * Math.PI * 2 + ti * 0.62 + (rnd() - 0.5) * 0.25;
      frondInstances.push({
        geo: frondGeo,
        y: tier.yOff,
        ry: yaw,
        rx: tier.pitch + (rnd() - 0.5) * 0.14,
        rz: (rnd() - 0.5) * 0.18,
        s: tier.sc * (0.92 + rnd() * 0.16),
        order: 'YXZ',
      });
    }
  }
  const frondMatrices = [];
  const mergedFrondsGeo = mergePlacedGeometries(frondInstances, frondMatrices);
  if (mergedFrondsGeo) {
    const fMesh = new THREE.Mesh(mergedFrondsGeo, mats.palmFrond);
    fMesh.name = 'PalmFrondsMerged';
    rememberFronds(fMesh, frondGeo, frondMatrices);
    fMesh.userData.obstacle = false; // collision-allow-passthrough: elevated palm frond leaf cards
    fMesh.userData.skipAnimeOutline = true;
    crownGroup.add(fMesh);
  }

  if (hasCoconuts) {
    const nuts = new THREE.Mesh(getCoconutClusterGeometry(), mats.toonVertexSolid);
    nuts.name = 'PalmCoconuts';
    nuts.position.y = -0.04;
    nuts.userData.obstacle = false; // collision-allow-passthrough: high overhead coconut cluster
    crownGroup.add(nuts);
  }

  group.add(crownGroup);
  return {
    group,
    trunkMesh: lowerTrunkMesh,
    crownGroup,
    topPos: topPos.clone(),
    obstacleRadius: 0.34,
    swayPhase: rnd() * Math.PI * 2,
  };
}

/**
 * 构建热带石砌/雪松花池（实心花槽 obstacle=true + 多层手绘龟背竹与洋紫荆 Alpha-Cutout 叶簇 obstacle=false）。
 */
export function createTropicalPlanter({
  width = 2.2,
  depth = 0.95,
  height = 0.52,
  style = 'limestone',
  mats,
  includeBauhinia = true,
  seed = 1,
} = {}) {
  const rnd = seededRand(seed * 29 + 5);
  const group = new THREE.Group();
  group.name = `TropicalPlanter_${seed}`;

  const bodyCol = style === 'cedar' ? LUOBOZHOU_PALETTE.cedar : LUOBOZHOU_PALETTE.limestone;
  const trimCol = style === 'cedar' ? LUOBOZHOU_PALETTE.brass : LUOBOZHOU_PALETTE.teakWarm;
  const boxParts = [
    boxPart(width, height * 0.84, depth, 0, height * 0.42, 0, bodyCol),
    boxPart(width + 0.10, height * 0.16, depth + 0.10, 0, height * 0.92, 0, trimCol),
    boxPart(width - 0.18, 0.08, depth - 0.18, 0, height * 0.86, 0, 0x4b3828),
  ];
  // 侧面竖条纹理装饰
  if (style === 'cedar') {
    const slatN = Math.max(4, Math.round(width / 0.24));
    for (let i = 0; i < slatN; i++) {
      const sx = THREE.MathUtils.lerp(-width * 0.45, width * 0.45, i / Math.max(1, slatN - 1));
      for (const sz of [-1, 1]) {
        boxParts.push(boxPart(0.05, height * 0.72, 0.04, sx, height * 0.42, sz * (depth * 0.5 + 0.01), LUOBOZHOU_PALETTE.cedarDeep));
      }
    }
  }
  const planterBox = new THREE.Mesh(mergePartsWithColors(boxParts, 'PlanterBox'), mats.toonVertexSolid);
  planterBox.name = 'PlanterSolidBox';
  planterBox.userData.obstacle = true;
  planterBox.userData.isThinBarrier = true;
  group.add(planterBox);

  // 多层交错舒展的热带阔叶与洋紫荆花簇叶卡（0 球体！）
  const cardGeo = getCurvedFoliageCardGeometry();
  const foliageGroup = new THREE.Group();
  foliageGroup.name = 'PlanterFoliage';
  foliageGroup.userData.obstacle = false; // collision-allow-passthrough: airy botanical planter leaf cards

  const count = Math.max(6, Math.round((width * depth) * 4.5));
  const broadleafCards = [];
  const bauhiniaCards = [];
  for (let i = 0; i < count; i++) {
    const fx = (rnd() - 0.5) * (width - 0.34);
    const fz = (rnd() - 0.5) * (depth - 0.28);
    const isBlossom = includeBauhinia && i % 3 === 0;
    const sc = (isBlossom ? 0.88 : 1.05) + rnd() * 0.42;
    const entry = {
      geo: cardGeo,
      x: fx,
      y: height * 0.84,
      z: fz,
      ry: (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.6,
      rx: 0.16 + rnd() * 0.34,
      sx: sc * 0.92,
      sy: sc,
      sz: sc,
      order: 'YXZ',
    };
    if (isBlossom) bauhiniaCards.push(entry);
    else broadleafCards.push(entry);
  }
  const broadGeo = mergePlacedGeometries(broadleafCards);
  if (broadGeo) {
    const m = new THREE.Mesh(broadGeo, mats.tropicalBroadleaf);
    m.userData.obstacle = false; // collision-allow-passthrough: planter tropical broadleaf cards
    m.userData.skipAnimeOutline = true;
    foliageGroup.add(m);
  }
  const blosGeo = mergePlacedGeometries(bauhiniaCards);
  if (blosGeo) {
    const m = new THREE.Mesh(blosGeo, mats.bauhiniaVine);
    m.userData.obstacle = false; // collision-allow-passthrough: planter bauhinia blossom cards
    m.userData.skipAnimeOutline = true;
    foliageGroup.add(m);
  }
  group.add(foliageGroup);
  return { group, solidMesh: planterBox, foliageGroup };
}

/**
 * 垂挂洋紫荆花藤链（用于二层露台廊架、海岛欢迎拱门与吧台檐下，100% Alpha-Cutout 花簇叶卡）。
 */
export function createBauhiniaVineGarland(p0, p1, { sag = 0.45, clusterCount = 7, scale = 0.82, mats } = {}) {
  const v0 = Array.isArray(p0) ? new THREE.Vector3(...p0) : p0.clone();
  const v1 = Array.isArray(p1) ? new THREE.Vector3(...p1) : p1.clone();
  const group = new THREE.Group();
  group.name = 'BauhiniaVineGarland';
  group.userData.obstacle = false; // collision-allow-passthrough: overhead floral vine garland

  const cardGeo = getCurvedFoliageCardGeometry();
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const p = new THREE.Vector3().lerpVectors(v0, v1, t);
    p.y -= 4 * sag * t * (1 - t);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const vineMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.018, 4, false), mats.cedarDeep);
  vineMesh.userData.obstacle = false; // collision-allow-passthrough: overhead vine stem
  vineMesh.userData.skipAnimeOutline = true;
  group.add(vineMesh);

  const vineCards = [];
  for (let i = 0; i < clusterCount; i++) {
    const t = (i + 0.5) / clusterCount;
    const p = curve.getPoint(t);
    for (let k = 0; k < 2; k++) {
      vineCards.push({
        geo: cardGeo,
        x: p.x,
        y: p.y - 0.10,
        z: p.z,
        ry: i * 1.3 + k * Math.PI * 0.5,
        rx: Math.PI * 0.78,
        s: scale * (0.85 + (i % 3) * 0.12),
        order: 'YXZ',
      });
    }
  }
  const mergedVineCards = mergePlacedGeometries(vineCards);
  if (mergedVineCards) {
    const c = new THREE.Mesh(mergedVineCards, mats.bauhiniaVine);
    c.userData.obstacle = false; // collision-allow-passthrough: overhead bauhinia blossom clusters
    c.userData.skipAnimeOutline = true;
    group.add(c);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 6. 暖光爱迪生串灯悬链（真实悬链线 + 车削钨丝灯泡 + 夜间软光晕，0 动态光源！）
// ---------------------------------------------------------------------------
function getEdisonBulbGeometry() {
  return getOrCreateCached(KIT_GEO_CACHE, 'lbz_edison_bulb_geo_v1', () => {
    const prof = [
      [0.01, -0.075],
      [0.036, -0.055],
      [0.044, -0.018],
      [0.030, 0.028],
      [0.018, 0.055],
      [0.006, 0.062],
    ];
    const pts = prof.map(([x, y]) => new THREE.Vector2(x, y));
    return markShared(new THREE.LatheGeometry(pts, 7));
  });
}

function getHaloCrossGeometry() {
  return getOrCreateCached(KIT_GEO_CACHE, 'lbz_halo_cross_geo_v1', () => {
    const p1 = new THREE.PlaneGeometry(0.46, 0.46);
    const p2 = new THREE.PlaneGeometry(0.46, 0.46);
    p2.rotateY(Math.PI * 0.5);
    return markShared(
      mergeWithVertexColors(
        [
          { geo: p1, color: 0xffffff, disposeSource: true },
          { geo: p2, color: 0xffffff, disposeSource: true },
        ],
        { name: 'WarmGlowCross' }
      )
    );
  });
}

/**
 * 构建一条挂在两点之间的真实悬链暖光爱迪生灯泡串灯（日落与夜晚流光溢彩，0 动态光源）。
 */
export function createStringLightGarland(
  p0,
  p1,
  { sag = 0.55, bulbCount = 9, bulbScale = 1.0, mats } = {}
) {
  const v0 = Array.isArray(p0) ? new THREE.Vector3(...p0) : p0.clone();
  const v1 = Array.isArray(p1) ? new THREE.Vector3(...p1) : p1.clone();
  const group = new THREE.Group();
  group.name = 'StringLightGarland';
  group.userData.obstacle = false; // collision-allow-passthrough: overhead decorative fairy string lights

  const segs = Math.max(10, bulbCount * 2);
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pt = new THREE.Vector3().lerpVectors(v0, v1, t);
    pt.y -= 4 * sag * t * (1 - t);
    pts.push(pt);
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.011, 4, false), mats.wireDark);
  wireMesh.userData.obstacle = false; // collision-allow-passthrough: overhead string light cable
  wireMesh.userData.skipAnimeOutline = true;
  group.add(wireMesh);

  const bulbGeo = getEdisonBulbGeometry();
  const haloGeo = getHaloCrossGeometry();
  const socketParts = [];
  const bulbItems = [];
  const haloItems = [];

  for (let i = 0; i < bulbCount; i++) {
    const t = (i + 0.5) / bulbCount;
    const pt = curve.getPoint(t);
    socketParts.push(cylPart(0.018, 0.020, 0.05, 6, pt.x, pt.y - 0.025, pt.z, LUOBOZHOU_PALETTE.brass));
    bulbItems.push({ geo: bulbGeo, x: pt.x, y: pt.y - 0.09 * bulbScale, z: pt.z, s: bulbScale });
    haloItems.push({ geo: haloGeo, x: pt.x, y: pt.y - 0.10 * bulbScale, z: pt.z, s: bulbScale * 0.92 });
  }

  const mergedBulbs = mergePlacedGeometries(bulbItems);
  if (mergedBulbs) {
    const bulbsMesh = new THREE.Mesh(mergedBulbs, mats.edisonBulb);
    bulbsMesh.userData.obstacle = false; // collision-allow-passthrough: overhead string light bulbs
    bulbsMesh.userData.skipAnimeOutline = true;
    group.add(bulbsMesh);
  }
  const mergedHalos = mergePlacedGeometries(haloItems);
  if (mergedHalos) {
    const halosMesh = new THREE.Mesh(mergedHalos, mats.warmGlowHalo);
    halosMesh.userData.obstacle = false; // collision-allow-passthrough: overhead string light glow halos
    halosMesh.userData.skipAnimeOutline = true;
    halosMesh.userData.skipPlanarReflection = true;
    group.add(halosMesh);
  }

  if (socketParts.length > 0) {
    const socketsMesh = new THREE.Mesh(mergePartsWithColors(socketParts, 'BulbSockets'), mats.toonVertexSolid);
    socketsMesh.userData.obstacle = false; // collision-allow-passthrough: overhead bulb brass sockets
    socketsMesh.userData.skipAnimeOutline = true;
    group.add(socketsMesh);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 7. 手绘高分辨率 Canvas 2D 热带木牌 / 黑板菜单 / 铜牌（0 系统 Emoji！）
// ---------------------------------------------------------------------------
/**
 * 绘制高 DPI 复古热带手绘招牌/黑板酒单纹理，返回带 markShared 保护的 CanvasTexture。
 */
export function createTropicalSignTexture({
  cacheKey,
  width = 1024,
  height = 384,
  style = 'driftwood', // 'driftwood' | 'chalkboard' | 'brass_plaque' | 'coaster'
  kicker = 'LUOBOZHOU ISLAND · LIUZHOU',
  title = '萝卜洲 · 紫荆海岛落日酒吧',
  subtitle = 'SUNSET BEACH CLUB · CRAFT COCKTAILS & LIVE MUSIC',
  lines = null,
} = {}) {
  const key = cacheKey || `lbz_sign_${style}_${title}_${subtitle}_${(lines || []).join('|')}`;
  return makeCanvasTexture(
    key,
    width,
    height,
    (ctx, w, h) => {
      if (style === 'chalkboard') {
        // 深炭板岩手写粉笔特调酒单
        ctx.fillStyle = '#232a30';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#d8a64e';
        ctx.lineWidth = Math.max(6, Math.round(w * 0.012));
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.strokeStyle = 'rgba(245, 237, 224, 0.36)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(26, 26, w - 52, h - 52);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffcf77';
        ctx.font = `700 ${Math.round(h * 0.068)}px "Georgia", "PingFang SC", serif`;
        ctx.fillText(kicker, w * 0.5, h * 0.13);

        ctx.fillStyle = '#faf5ec';
        ctx.font = `900 ${Math.round(h * 0.125)}px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif`;
        ctx.fillText(title, w * 0.5, h * 0.25);

        // 手绘装饰分界线
        ctx.strokeStyle = '#ff8b66';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(w * 0.14, h * 0.34);
        ctx.lineTo(w * 0.86, h * 0.34);
        ctx.stroke();

        const menuLines = Array.isArray(lines) && lines.length > 0
          ? lines
          : [
              '紫荆金菲士  BAUHINIA GIN FIZZ ········ ¥68',
              '柳江日落莫吉托  SUNSET MOJITO ········ ¥58',
              '桂花威士忌酸  OSMANTHUS SOUR ········· ¥78',
              '阿德里亚海风特调  ADRIANO SPRITZ ····· ¥88',
            ];
        ctx.textAlign = 'left';
        const rowH = (h * 0.54) / Math.max(1, menuLines.length);
        for (let i = 0; i < menuLines.length; i++) {
          const ry = h * 0.43 + i * rowH;
          ctx.fillStyle = i % 2 === 0 ? '#faf5ec' : '#ffd8a8';
          ctx.font = `700 ${Math.round(Math.min(rowH * 0.44, w * 0.044))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
          ctx.fillText(menuLines[i], w * 0.10, ry, w * 0.80);
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = '#5ed4c4';
        ctx.font = `700 ${Math.round(h * 0.056)}px "Georgia", "PingFang SC", serif`;
        ctx.fillText(subtitle, w * 0.5, h * 0.91);
      } else if (style === 'brass_plaque') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#c8943c');
        g.addColorStop(0.5, '#f0cf84');
        g.addColorStop(1, '#b6802d');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#472d14';
        ctx.lineWidth = 8;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#2d1c0c';
        ctx.font = `900 ${Math.round(h * 0.34)}px "PingFang SC", "Noto Sans SC", serif`;
        ctx.fillText(title, w * 0.5, h * 0.44, w * 0.88);
        ctx.font = `700 ${Math.round(h * 0.17)}px "Georgia", serif`;
        ctx.fillText(subtitle, w * 0.5, h * 0.74, w * 0.88);
      } else if (style === 'coaster') {
        ctx.fillStyle = '#faf5ec';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ff8b66';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#2b3238';
        ctx.font = `900 ${Math.round(h * 0.16)}px "PingFang SC", sans-serif`;
        ctx.fillText(title, w * 0.5, h * 0.44, w * 0.76);
        ctx.fillStyle = '#42b4a6';
        ctx.font = `700 ${Math.round(h * 0.11)}px "Georgia", serif`;
        ctx.fillText(subtitle, w * 0.5, h * 0.65, w * 0.76);
      } else {
        // 默认 'driftwood'：现代奢华巴厘岛日光白大理石 × 香槟金拉丝边框（Alila / Finns 精品海滩俱乐部标牌！）
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#fbfaf6');
        g.addColorStop(0.5, '#f6f2e8');
        g.addColorStop(1, '#fbf9f4');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        // 细腻大理石淡香槟石脉
        ctx.strokeStyle = 'rgba(216, 198, 166, 0.24)';
        ctx.lineWidth = 2.5;
        for (let py = h * 0.24; py < h; py += h * 0.26) {
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.bezierCurveTo(w * 0.35, py - 12, w * 0.65, py + 12, w, py - 4);
          ctx.stroke();
        }

        // 双层拉丝香槟金极简边框
        ctx.strokeStyle = '#d9b15f';
        ctx.lineWidth = 10;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.strokeStyle = 'rgba(56, 210, 207, 0.45)';
        ctx.lineWidth = 3;
        ctx.strokeRect(28, 28, w - 56, h - 56);

        // 四角小香槟金铆钉
        ctx.fillStyle = '#e4bc6a';
        for (const [rx, ry] of [
          [42, 42],
          [w - 42, 42],
          [42, h - 42],
          [w - 42, h - 42],
        ]) {
          ctx.beginPath();
          ctx.arc(rx, ry, 7, 0, Math.PI * 2);
          ctx.fill();
        }

        // 巴厘岛落日海浪极简矢量小徽章（0 Emoji）
        ctx.strokeStyle = '#38d2cf';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.22, h * 0.062, Math.PI, 0);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1b9e9c';
        ctx.font = `800 ${Math.round(h * 0.088)}px "Georgia", "PingFang SC", serif`;
        ctx.fillText(kicker, w * 0.5, h * 0.24, w * 0.84);

        ctx.fillStyle = '#252e36';
        ctx.font = `900 ${Math.round(h * 0.24)}px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif`;
        ctx.fillText(title, w * 0.5, h * 0.54, w * 0.88);

        ctx.fillStyle = '#a87d38';
        ctx.font = `700 ${Math.round(h * 0.085)}px "Georgia", "PingFang SC", sans-serif`;
        ctx.fillText(subtitle, w * 0.5, h * 0.80, w * 0.86);
      }
    },
    { alpha: false }
  );
}

/**
 * 构建带浅蜜金橡木×香槟金铜框的双面/单面巴厘岛精品招牌组件。
 */
export function createSignBoardMesh(
  {
    width = 3.6,
    height = 1.25,
    thickness = 0.10,
    doubleSided = true,
    signConfig = {},
  } = {},
  mats
) {
  const group = new THREE.Group();
  group.name = 'TropicalSignBoard';

  const signal=signConfig.style?.startsWith('river_');
  const bezel=signal ? 0x27334b : LUOBOZHOU_PALETTE.bambooHoney;
  const lip=signal ? 0x536984 : LUOBOZHOU_PALETTE.brass;
  const frameParts = [
    boxPart(width + 0.14, height + 0.14, thickness, 0, 0, 0, bezel),
    boxPart(width + 0.20, 0.07, thickness + 0.04, 0, height * 0.5 + 0.06, 0, lip),
    boxPart(width + 0.20, 0.07, thickness + 0.04, 0, -height * 0.5 - 0.06, 0, lip),
  ];
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'SignFrame'), mats.toonVertexSolid);
  frameMesh.userData.obstacle = false; // collision-allow-passthrough: sign frame mounted on arch or wall
  group.add(frameMesh);

  const face = () => {
    if (signConfig.style?.startsWith('river_') && mats.signAtlas) {
      return mats.signAtlas.face(width,height,signConfig);
    }
    const tex = createTropicalSignTexture(signConfig);
    const faceMat = markShared(new THREE.MeshBasicMaterial({color: 0xffffff, map: tex}));
    faceMat.userData.skipAnimeOutline = true;
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  };
  const front = face();
  front.position.z = thickness * 0.5 + 0.008;
  front.userData.obstacle = false; // collision-allow-passthrough: painted sign face
  front.userData.skipAnimeOutline = true;
  group.add(front);

  if (doubleSided) {
    const back = new THREE.Mesh(front.geometry, front.material);
    back.position.z = -thickness * 0.5 - 0.008;
    back.rotation.y = Math.PI;
    back.userData.obstacle = false; // collision-allow-passthrough: painted sign back face
    back.userData.skipAnimeOutline = true;
    group.add(back);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 8. 1.6m 近景精致酒水与藤编灯笼道具库（吧台/露台/卡座通用）
// ---------------------------------------------------------------------------
/**
 * 吊挂式镂空藤编暖光灯笼（含麻绳吊线、竹骨肋条、暖黄玻璃灯芯与夜间软光晕，0 动态光源）。
 */
export function createRattanLantern({
  radius = 0.25,
  height = 0.36,
  cordLength = 0.78,
  style = 'teardrop', // 'teardrop' | 'dome' | 'cylinder'
  mats,
} = {}) {
  const group = new THREE.Group();
  group.name = `RattanLantern_${style}`;
  group.userData.obstacle = false; // collision-allow-passthrough: overhead hanging rattan pendant lamp

  // 吊绳与顶座铜盖
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, cordLength, 5),
    mats.wireDark
  );
  cord.position.y = cordLength * 0.5 + height * 0.5;
  cord.userData.obstacle = false; // collision-allow-passthrough: overhead lamp cord
  cord.userData.skipAnimeOutline = true;
  group.add(cord);

  // 编织藤罩外轮廓（LatheGeometry 镂空开放底口）
  let profile;
  if (style === 'dome') {
    profile = [
      [radius * 0.26, height * 0.5],
      [radius * 0.72, height * 0.34],
      [radius * 1.0, 0.0],
      [radius * 0.94, -height * 0.42],
      [radius * 0.88, -height * 0.48],
    ];
  } else if (style === 'cylinder') {
    profile = [
      [radius * 0.36, height * 0.5],
      [radius * 0.82, height * 0.36],
      [radius * 0.88, 0.0],
      [radius * 0.82, -height * 0.38],
      [radius * 0.56, -height * 0.5],
    ];
  } else {
    profile = [
      [radius * 0.24, height * 0.52],
      [radius * 0.62, height * 0.28],
      [radius * 1.02, -0.04],
      [radius * 0.84, -height * 0.36],
      [radius * 0.48, -height * 0.50],
    ];
  }
  const pts = profile.map(([x, y]) => new THREE.Vector2(Math.max(0.01, x), y));
  const shadeMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), mats.rattan);
  shadeMesh.userData.obstacle = false; // collision-allow-passthrough: overhead rattan lamp shade
  group.add(shadeMesh);

  // 上下深木束圈与垂直竹肋
  const ribParts = [
    torusPart(radius * 0.30, 0.016, 5, 12, 0, height * 0.48, 0, LUOBOZHOU_PALETTE.cedarDeep, [Math.PI * 0.5, 0, 0]),
    torusPart(radius * (style === 'dome' ? 0.91 : 0.52), 0.018, 5, 14, 0, -height * 0.46, 0, LUOBOZHOU_PALETTE.cedarDeep, [Math.PI * 0.5, 0, 0]),
    cylPart(0.045, 0.055, 0.05, 8, 0, cordLength + height * 0.5, 0, LUOBOZHOU_PALETTE.brass),
  ];
  const ribsMesh = new THREE.Mesh(mergePartsWithColors(ribParts, 'RattanRibs'), mats.toonVertexSolid);
  ribsMesh.userData.obstacle = false; // collision-allow-passthrough: overhead lamp collar trim
  group.add(ribsMesh);

  // 内部暖黄发光灯芯 + 柔和外溢光晕
  const coreMesh = new THREE.Mesh(getEdisonBulbGeometry(), mats.lanternCore);
  coreMesh.scale.setScalar(1.65);
  coreMesh.position.y = -height * 0.08;
  coreMesh.userData.obstacle = false; // collision-allow-passthrough: lamp glowing core
  coreMesh.userData.skipAnimeOutline = true;
  group.add(coreMesh);

  const halo = new THREE.Mesh(getHaloCrossGeometry(), mats.warmGlowHalo);
  halo.scale.setScalar(radius * 5.2);
  halo.position.y = -height * 0.14;
  halo.userData.obstacle = false; // collision-allow-passthrough: lamp warm glow halo
  halo.userData.skipAnimeOutline = true;
  halo.userData.skipPlanarReflection = true;
  group.add(halo);

  return group;
}

/**
 * 桌面黄铜玻璃防风烛光灯笼（露台茶几、沙滩卡座通用，0 动态光源）。
 */
export function createTableLantern({ height = 0.28, mats } = {}) {
  const group = new THREE.Group();
  group.name = 'TableLantern';
  group.userData.obstacle = false; // collision-allow-passthrough: small tabletop candle lantern

  const frameParts = [
    cylPart(0.085, 0.095, 0.025, 8, 0, 0.012, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.068, 0.088, 0.045, 8, 0, height - 0.02, 0, LUOBOZHOU_PALETTE.brass),
    torusPart(0.045, 0.008, 5, 10, 0, height + 0.025, 0, LUOBOZHOU_PALETTE.brass),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    frameParts.push(cylPart(0.007, 0.007, height - 0.04, 5, Math.cos(a) * 0.075, height * 0.5, Math.sin(a) * 0.075, LUOBOZHOU_PALETTE.brass));
  }
  const frameMesh = new THREE.Mesh(mergePartsWithColors(frameParts, 'TableLanternFrame'), mats.toonVertexSolid);
  frameMesh.userData.obstacle = false; // collision-allow-passthrough: tabletop lantern brass frame
  group.add(frameMesh);

  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.070, 0.070, height - 0.06, 8), mats.glassClear);
  glass.position.y = height * 0.5;
  glass.userData.obstacle = false; // collision-allow-passthrough: tabletop lantern glass
  glass.userData.skipAnimeOutline = true;
  group.add(glass);

  const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), mats.lanternCore);
  flame.scale.set(0.75, 1.45, 0.75);
  flame.position.y = height * 0.38;
  flame.userData.obstacle = false; // collision-allow-passthrough: tabletop lantern flame
  flame.userData.skipAnimeOutline = true;
  group.add(flame);

  const halo = new THREE.Mesh(getHaloCrossGeometry(), mats.warmGlowHalo);
  halo.scale.setScalar(0.75);
  halo.position.y = height * 0.42;
  halo.userData.obstacle = false; // collision-allow-passthrough: tabletop lantern halo
  halo.userData.skipAnimeOutline = true;
  halo.userData.skipPlanarReflection = true;
  group.add(halo);

  return group;
}

/**
 * 1.6m 近景精雕热带鸡尾酒杯（渐变特调酒液 + 柑橘片 + 黄铜吸管 + 热带小纸伞）。
 */
export function createCocktailGlass({ variant = 'sunset', mats } = {}) {
  const group = new THREE.Group();
  group.name = `CocktailGlass_${variant}`;
  group.userData.obstacle = false; // collision-allow-passthrough: small tabletop cocktail glass

  const liquidCol =
    variant === 'mojito'
      ? 0x62d99a
      : variant === 'bauhinia'
        ? LUOBOZHOU_PALETTE.bauhinia
        : variant === 'champagne'
          ? 0xf7e191
          : LUOBOZHOU_PALETTE.coral;
  const umbrellaCol =
    variant === 'mojito' ? LUOBOZHOU_PALETTE.coral : variant === 'bauhinia' ? 0xffcf77 : LUOBOZHOU_PALETTE.turquoise;

  const parts = [
    // 杯座与细高脚
    cylPart(0.044, 0.048, 0.008, 10, 0, 0.004, 0, 0xe8f4f8),
    cylPart(0.007, 0.009, 0.068, 8, 0, 0.040, 0, 0xe8f4f8),
    // 热带特调酒液
    lathePart(
      variant === 'champagne'
        ? [
            [0.012, 0.0],
            [0.032, 0.04],
            [0.034, 0.13],
            [0.030, 0.15],
          ]
        : [
            [0.014, 0.0],
            [0.048, 0.03],
            [0.058, 0.095],
            [0.052, 0.115],
          ],
      10,
      0,
      0.072,
      0,
      liquidCol
    ),
    // 杯口柠檬/橙子片
    cylPart(0.024, 0.024, 0.006, 8, 0.050, 0.185, 0, variant === 'mojito' ? 0x99e24c : 0xffaa33, [0, 0, Math.PI * 0.5]),
    // 黄铜吸管
    cylPart(0.004, 0.004, 0.15, 5, -0.024, 0.175, 0.012, LUOBOZHOU_PALETTE.brass, [0.12, 0, 0.24]),
  ];

  if (variant !== 'champagne') {
    // 精致热带小纸伞（外伞面由下向上逆序绕行，确保顶面与底面双面可见！）
    parts.push(cylPart(0.003, 0.003, 0.12, 5, 0.018, 0.205, -0.012, LUOBOZHOU_PALETTE.teakWarm, [-0.14, 0, -0.26]));
    parts.push(
      lathePart(
        [
          [0.056, 0.0],
          [0.048, 0.008],
          [0.002, 0.028],
          [0.002, 0.022],
          [0.046, 0.004],
          [0.054, -0.002],
          [0.056, 0.0],
        ],
        8,
        0.032,
        0.245,
        -0.020,
        umbrellaCol,
        [-0.14, 0, -0.26]
      )
    );
  }

  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'CocktailMesh'), mats.toonVertexBright);
  mesh.userData.obstacle = false; // collision-allow-passthrough: cocktail prop
  mesh.userData.skipAnimeOutline = true;
  group.add(mesh);
  return group;
}

/**
 * 黄铜香槟冰桶（露台 VIP 沙发茶几与卡座专属精雕道具）。
 */
export function createChampagneBucket({ mats } = {}) {
  const group = new THREE.Group();
  group.name = 'ChampagneBucket';
  group.userData.obstacle = false; // collision-allow-passthrough: tabletop champagne bucket

  const parts = [
    lathePart(
      [
        [0.075, 0.0],
        [0.095, 0.02],
        [0.088, 0.07],
        [0.125, 0.22],
        [0.132, 0.24],
        [0.118, 0.24],
        [0.105, 0.16],
      ],
      12,
      0,
      0,
      0,
      LUOBOZHOU_PALETTE.brass
    ),
    torusPart(0.026, 0.006, 5, 10, 0.122, 0.17, 0, LUOBOZHOU_PALETTE.copper, [0, Math.PI * 0.5, 0]),
    torusPart(0.026, 0.006, 5, 10, -0.122, 0.17, 0, LUOBOZHOU_PALETTE.copper, [0, Math.PI * 0.5, 0]),
    // 晶莹冰块簇
    octaPart(0.042, -0.04, 0.21, 0.03, 0xdff6ff),
    octaPart(0.036, 0.05, 0.21, -0.02, 0xebfaff),
    octaPart(0.038, 0.0, 0.22, -0.04, 0xd4f2ff),
    // 斜插金箔香槟瓶
    lathePart(
      [
        [0.040, 0.0],
        [0.042, 0.14],
        [0.036, 0.19],
        [0.015, 0.26],
        [0.017, 0.32],
      ],
      10,
      0.03,
      0.10,
      0,
      0x1f6e49,
      [0.18, 0, -0.34]
    ),
    cylPart(0.017, 0.019, 0.075, 8, 0.118, 0.348, 0.048, LUOBOZHOU_PALETTE.brass, [0.18, 0, -0.34]),
  ];
  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'ChampagneBucket'), mats.toonVertexBright);
  mesh.userData.obstacle = false; // collision-allow-passthrough: champagne bucket prop
  group.add(mesh);
  return group;
}

const BOTTLE_PROFILES = Object.freeze([
  // 0: 经典高挑金酒/朗姆瓶
  [
    [0.042, 0.0],
    [0.044, 0.17],
    [0.038, 0.21],
    [0.015, 0.25],
    [0.015, 0.33],
    [0.019, 0.34],
  ],
  // 1: 宽肩复古威士忌酒樽
  [
    [0.052, 0.0],
    [0.056, 0.13],
    [0.050, 0.17],
    [0.018, 0.20],
    [0.018, 0.26],
    [0.024, 0.27],
  ],
  // 2: 修长香槟/起泡酒瓶
  [
    [0.038, 0.0],
    [0.040, 0.19],
    [0.030, 0.25],
    [0.014, 0.31],
    [0.016, 0.36],
  ],
  // 3: 手工草本苦精圆腹瓶
  [
    [0.036, 0.0],
    [0.048, 0.08],
    [0.046, 0.14],
    [0.014, 0.19],
    [0.016, 0.24],
  ],
]);

function getBottleGeometryByKind(kindIdx) {
  return getOrCreateCached(KIT_GEO_CACHE, `lbz_bottle_geo_${kindIdx}_v1`, () => {
    const prof = BOTTLE_PROFILES[kindIdx % BOTTLE_PROFILES.length];
    const pts = prof.map(([x, y]) => new THREE.Vector2(Math.max(0.002, x), y));
    return markShared(new THREE.LatheGeometry(pts, 9));
  });
}

/**
 * 1.6m 近景成排琉璃彩色酒瓶阵列（按瓶色分材质合批，附乳白纸质酒标与软木/黄铜瓶塞）。
 */
export function createBottleCluster({ width = 1.6, depth = 0.22, count = 12, seed = 1, mats } = {}) {
  const rnd = seededRand(seed * 41 + 9);
  const group = new THREE.Group();
  group.name = `BottleCluster_${seed}`;
  group.userData.obstacle = false; // collision-allow-passthrough: bar shelf bottle display

  const bottleMats = [
    mats.bottleAmber,
    mats.bottleEmerald,
    mats.bottleRuby,
    mats.bottleTurquoise,
    mats.bottleGold,
  ];
  const bucketsByColor = bottleMats.map(() => []);
  const labelAndCapParts = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const bx = THREE.MathUtils.lerp(-width * 0.46, width * 0.46, t) + (rnd() - 0.5) * 0.03;
    const bz = (rnd() - 0.5) * depth * 0.65;
    const kind = Math.floor(rnd() * BOTTLE_PROFILES.length);
    const sc = 0.90 + rnd() * 0.22;
    const colorIdx = (i + seed) % bottleMats.length;
    bucketsByColor[colorIdx].push({
      geo: getBottleGeometryByKind(kind),
      x: bx,
      y: 0,
      z: bz,
      s: sc,
    });

    // 瓶身米白酒标与黄铜瓶塞
    const topH = BOTTLE_PROFILES[kind][BOTTLE_PROFILES[kind].length - 1][1] * sc;
    const midR = BOTTLE_PROFILES[kind][1][0] * sc + 0.003;
    labelAndCapParts.push(
      cylPart(midR, midR, 0.075 * sc, 8, bx, 0.095 * sc, bz, LUOBOZHOU_PALETTE.stucco),
      cylPart(0.015 * sc, 0.015 * sc, 0.035 * sc, 6, bx, topH + 0.014 * sc, bz, i % 2 === 0 ? LUOBOZHOU_PALETTE.brass : LUOBOZHOU_PALETTE.cedar)
    );
  }

  for (let c = 0; c < bucketsByColor.length; c++) {
    const merged = mergePlacedGeometries(bucketsByColor[c]);
    if (!merged) continue;
    const bm = new THREE.Mesh(merged, bottleMats[c]);
    bm.userData.obstacle = false; // collision-allow-passthrough: decorative translucent bar shelf bottles
    bm.userData.skipAnimeOutline = true;
    group.add(bm);
  }

  if (labelAndCapParts.length > 0) {
    const trimMesh = new THREE.Mesh(mergePartsWithColors(labelAndCapParts, 'BottleLabels'), mats.toonVertexSolid);
    trimMesh.userData.obstacle = false; // collision-allow-passthrough: bottle labels and corks
    trimMesh.userData.skipAnimeOutline = true;
    group.add(trimMesh);
  }
  return group;
}

// ---------------------------------------------------------------------------
// 9. 亿级奢华海岛度假村升级套件（成簇椰林 / 浓密树篱 / 蓝宝石无边泳池水 /
//    奢华泳池双人卧榻 / 晶莹香槟塔 / 雕刻石火盆 / 穹顶满天星光幕）
// ---------------------------------------------------------------------------

// Preserve the seeded planting positions, low vegetation and collision
// footprint when mounting either the ferry's trees or the island's lights.
export function createGroveBase({
  count = 3,
  spread = 2.35,
  baseHeight = 8.8,
  seed = 1,
  mats,
  withUndergrowth = true,
  withBoulders = true,
} = {}) {
  const rnd = seededRand(seed * 53 + 11);
  const group = new THREE.Group();
  group.name = `GroveBase_${seed}`;

  const anchors = [];
  const obstacleCircles = [];
  const n = Math.max(2, Math.min(5, Math.round(count)));

  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + rnd() * 0.7;
    const dist = i === 0 ? spread * 0.18 : spread * (0.58 + rnd() * 0.45);
    const px = Math.cos(ang) * dist;
    const pz = Math.sin(ang) * dist;
    const h = baseHeight * (i === 0 ? 1.12 : 0.74 + rnd() * 0.34);
    const leanAng = i === 0 ? 0.14 + rnd() * 0.12 : 0.26 + rnd() * 0.20;
    anchors.push({
      height: h,
      leanAngle: leanAng,
      leanDir: ang + (rnd() - 0.5) * 0.45,
      seed: seed * 10 + i + 1,
      frondScale: i === 0 ? 1.14 : 0.96 + rnd() * 0.16,
    });
    obstacleCircles.push({ lx: px, lz: pz, r: 0.38 });
  }

  // 林下热带蕨类 / 龟背竹 / 三角梅灌木丛（彻底告别孤零零光杆椰子树！）
  if (withUndergrowth) {
    const cardGeo = getCurvedFoliageCardGeometry();
    const hedgeCards = [];
    const broadCards = [];
    const underCount = 12 + n * 3;
    for (let i = 0; i < underCount; i++) {
      const a = (i / underCount) * Math.PI * 2 + (rnd() - 0.5) * 0.45;
      const r = 0.35 + rnd() * (spread * 0.95);
      const sc = 1.25 + rnd() * 0.72;
      const item = {
        geo: cardGeo,
        x: Math.cos(a) * r,
        y: -0.05,
        z: Math.sin(a) * r,
        ry: a + Math.PI * 0.5 + (rnd() - 0.5) * 0.8,
        rx: 0.22 + rnd() * 0.36,
        sx: sc * 1.15,
        sy: sc,
        sz: sc,
        order: 'YXZ',
      };
      if (i % 2 === 0) hedgeCards.push(item);
      else broadCards.push(item);
    }
    const hGeo = mergePlacedGeometries(hedgeCards);
    if (hGeo) {
      const hm = new THREE.Mesh(hGeo, mats.tropicalHedge);
      hm.userData.obstacle = false; // collision-allow-passthrough: palm grove tropical undergrowth foliage
      hm.userData.skipAnimeOutline = true;
      group.add(hm);
    }
    const bGeo = mergePlacedGeometries(broadCards);
    if (bGeo) {
      const bm = new THREE.Mesh(bGeo, mats.tropicalBroadleaf);
      bm.userData.obstacle = false; // collision-allow-passthrough: palm grove monstera undergrowth
      bm.userData.skipAnimeOutline = true;
      group.add(bm);
    }
  }

  if (withBoulders) {
    const rockParts = [];
    for (let r = 0; r < 3; r++) {
      const a = r * 2.1 + seed;
      const rad = 0.48 + rnd() * 0.35;
      rockParts.push(
        octaPart(
          rad,
          Math.cos(a) * (spread * 0.65),
          rad * 0.26,
          Math.sin(a) * (spread * 0.65),
          r % 2 === 0 ? LUOBOZHOU_PALETTE.limestone : 0xc5b8a4,
          [1.35, 0.58, 1.12],
          [0.2, a, 0.15]
        )
      );
    }
    const rocks = new THREE.Mesh(mergePartsWithColors(rockParts, 'PalmGroveRocks'), mats.toonVertexSolid);
    rocks.userData.obstacle = false; // collision-allow-passthrough: low decorative coastal boulders beneath palms
    group.add(rocks);
  }

  return { group, anchors, obstacleCircles };
}

export function createPalmGroveCluster(options = {}) {
  const { group, anchors, obstacleCircles } = createGroveBase(options);
  group.name = `PalmGroveCluster_${options.seed ?? 1}`;
  const palms = anchors.map((anchor, i) => {
    const palm = createCoconutPalm({ ...anchor, mats: options.mats, hasCoconuts: true });
    const { lx, lz } = obstacleCircles[i];
    palm.group.position.set(lx, 0, lz);
    group.add(palm.group);
    return palm;
  });
  return {
    group,
    palms,
    obstacleCircles,
    update(elapsed = 0) {
      for (let i = 0; i < palms.length; i++) {
        const p = palms[i];
        p.crownGroup.rotation.z = Math.sin(elapsed * 0.95 + p.swayPhase) * 0.036;
        p.crownGroup.rotation.x = Math.cos(elapsed * 0.72 + p.swayPhase * 1.2) * 0.024;
      }
    },
  };
}

/**
 * 连续奢华热带度假树篱带（暖米洞石矮花槽 obstacle=true + 浓密交叠芭蕉/天堂鸟/三角梅叶墙，1–2 DrawCalls！）
 */
export function createTropicalHedgeBand({
  length = 6.0,
  depth = 1.15,
  height = 1.45,
  withCurb = true,
  withBougainvillea = true,
  seed = 1,
  mats,
} = {}) {
  const rnd = seededRand(seed * 61 + 19);
  const group = new THREE.Group();
  group.name = `TropicalHedgeBand_${seed}`;

  let curbMesh = null;
  const baseY = withCurb ? 0.38 : 0.0;
  if (withCurb) {
    const curbParts = [
      boxPart(length, 0.38, depth, 0, 0.19, 0, LUOBOZHOU_PALETTE.limestone),
      boxPart(length + 0.08, 0.07, depth + 0.08, 0, 0.40, 0, LUOBOZHOU_PALETTE.teakWarm),
      boxPart(length - 0.16, 0.06, depth - 0.16, 0, 0.37, 0, 0x4b3828),
    ];
    curbMesh = new THREE.Mesh(mergePartsWithColors(curbParts, 'HedgeCurb'), mats.toonVertexSolid);
    curbMesh.name = 'TropicalHedgeCurb';
    curbMesh.userData.obstacle = true;
    curbMesh.userData.extraObstacle = true;
    curbMesh.userData.isThinBarrier = true;
    group.add(curbMesh);
  }

  const cardGeo = getCurvedFoliageCardGeometry();
  const mainCards = [];
  const blossomCards = [];
  const segCount = Math.max(5, Math.round(length * 2.1));
  for (let i = 0; i < segCount; i++) {
    const t = segCount === 1 ? 0.5 : i / (segCount - 1);
    const x = THREE.MathUtils.lerp(-length * 0.46, length * 0.46, t) + (rnd() - 0.5) * 0.18;
    for (let layer = 0; layer < 2; layer++) {
      const z = (layer === 0 ? -0.22 : 0.22) * depth + (rnd() - 0.5) * 0.14;
      const scY = height * (0.78 + rnd() * 0.36);
      const scX = Math.max(1.15, (length / segCount) * 2.2);
      mainCards.push({
        geo: cardGeo,
        x,
        y: baseY - 0.06,
        z,
        ry: (layer === 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.7,
        rx: 0.16 + rnd() * 0.24,
        sx: scX,
        sy: scY,
        sz: scY * 0.85,
        order: 'YXZ',
      });
    }
    if (withBougainvillea && i % 2 === 0) {
      const bsc = height * (0.62 + rnd() * 0.28);
      blossomCards.push({
        geo: cardGeo,
        x: x + (rnd() - 0.5) * 0.24,
        y: baseY + height * 0.18,
        z: (rnd() - 0.5) * depth * 0.5,
        ry: rnd() * Math.PI * 2,
        rx: 0.28 + rnd() * 0.28,
        sx: bsc * 1.15,
        sy: bsc,
        sz: bsc,
        order: 'YXZ',
      });
    }
  }

  const mainGeo = mergePlacedGeometries(mainCards);
  if (mainGeo) {
    const mm = new THREE.Mesh(mainGeo, mats.tropicalHedge);
    mm.userData.obstacle = false; // collision-allow-passthrough: tropical foliage hedge leaves
    mm.userData.skipAnimeOutline = true;
    group.add(mm);
  }
  const blosGeo = mergePlacedGeometries(blossomCards);
  if (blosGeo) {
    const bm = new THREE.Mesh(blosGeo, mats.bauhiniaVine);
    bm.userData.obstacle = false; // collision-allow-passthrough: tropical hedge bougainvillea accents
    bm.userData.skipAnimeOutline = true;
    group.add(bm);
  }

  return { group, curbMesh };
}

/**
 * 蓝宝石动态焦散无边泳池水着色器（GLSL ShaderMaterial，昼间翡翠透亮波光 + 夜间水底暖青池壁柔光，0 动态光源！）
 */
export function createInfinityPoolWaterMaterial() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uClayMode: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(p.x * 1.15 + uTime * 1.8) * 0.016 + cos(p.z * 1.35 - uTime * 1.45) * 0.014;
        p.y += wave;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform float uNightMix;
      uniform float uClayMode;

      float causticPattern(vec2 p, float t) {
        vec2 p1 = p * 0.85 + vec2(t * 0.24, -t * 0.18);
        vec2 p2 = p * 1.32 + vec2(-t * 0.20, t * 0.28);
        float c1 = sin(p1.x * 3.1 + sin(p1.y * 2.7 + t)) * cos(p1.y * 2.9 - cos(p1.x * 2.3 - t * 0.7));
        float c2 = sin(p2.x * 2.6 - cos(p2.y * 3.2 - t * 1.1)) * cos(p2.y * 2.4 + sin(p2.x * 2.8 + t * 0.8));
        float v = abs(c1 + c2);
        return smoothstep(0.68, 1.35, v);
      }

      void main() {
        if (uClayMode > 0.5) {
          gl_FragColor = vec4(0.84, 0.88, 0.90, 0.82);
          return;
        }
        vec2 wp = vWorldPos.xz;
        float caust = causticPattern(wp * 0.62, uTime);
        float glint = smoothstep(0.84, 0.99, sin(wp.x * 2.6 + uTime * 2.4) * cos(wp.y * 2.4 - uTime * 2.1));

        // 泳池边缘白浪与夜间水下 LED 宝石青发光槽
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float rimGlow = 1.0 - smoothstep(0.0, 0.085, edgeDist);
        float foamLine = 1.0 - smoothstep(0.0, 0.022, edgeDist);

        vec3 dayDeep = vec3(0.14, 0.76, 0.80);
        vec3 dayShallow = vec3(0.46, 0.95, 0.94);
        vec3 baseCol = mix(dayDeep, dayShallow, 0.48 + rimGlow * 0.50);
        vec3 sun = baseCol + vec3(0.55, 0.98, 0.97) * caust * 0.38 + vec3(1.0, 0.98, 0.88) * glint * 0.54;
        sun = mix(sun, vec3(0.98, 1.0, 1.0), foamLine * 0.68);

        // Keep the water between the reflected neon edges dark. The caustic
        // bands, silhouettes of the bridges and underwater steps stay legible.
        vec2 v = vWorldPos.xz;
        float phase = v.x * 0.32 + v.y * 0.46 + 0.24 * sin(v.y * 1.9 + uTime);
        float reflection = 0.5 + 0.5 * sin(phase + sin(v.y * 0.64 - uTime * 0.22));
        vec3 tint = mix(vec3(0.016, 0.71, 0.96), vec3(0.79, 0.13, 0.81), smoothstep(0.42, 1.0, reflection));
        vec3 night = vec3(0.019, 0.142, 0.29) + vec3(0.04, 0.34, 0.42) * caust;
        night += tint * (0.088 + 0.23 * reflection + 0.18 * rimGlow);
        night += tint * (0.12 + 0.24 * caust) * pow(reflection, 7.0);
        night += vec3(0.51, 0.84, 1.0) * (0.28 * glint + 0.14 * rimGlow + 0.23 * foamLine);
        vec3 col = mix(sun, night, uNightMix);
        gl_FragColor = vec4(col, mix(0.86, 0.84, uNightMix));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipAnimeOutline = true;
  mat.setTime = (t) => {
    mat.uniforms.uTime.value = Number(t) || 0;
  };
  mat.setNightMix = (n) => {
    mat.uniforms.uNightMix.value = THREE.MathUtils.clamp(Number(n) || 0, 0, 1);
  };
  mat.setClayMode = (c) => {
    mat.uniforms.uClayMode.value = c ? 1.0 : 0.0;
  };
  return mat;
}

/**
 * 亿级派对标志：4 层发光晶莹香槟杯塔（黄铜石墩 + 20 只晶莹金液香槟碟杯 + 暖金辉光，0 动态光源！）
 */
export function createChampagneTower({ tiers = 4, scale = 1.0, mats } = {}) {
  const group = new THREE.Group();
  group.name = 'ChampagneTower';

  const parts = [
    // 雕花黄铜与暖石圆台托盘
    cylPart(0.46, 0.50, 0.06, 16, 0, 0.03, 0, LUOBOZHOU_PALETTE.brass),
    cylPart(0.42, 0.44, 0.03, 16, 0, 0.075, 0, LUOBOZHOU_PALETTE.stucco),
  ];

  const tCount = Math.max(2, Math.min(4, Math.round(tiers)));
  const glassH = 0.14;
  const stepR = 0.11;
  for (let lv = 0; lv < tCount; lv++) {
    const nSide = tCount - lv; // 4, 3, 2, 1 → 方形金字塔杯阵
    const y0 = 0.09 + lv * glassH;
    const half = (nSide - 1) * 0.5 * stepR * 1.48;
    for (let ix = 0; ix < nSide; ix++) {
      for (let iz = 0; iz < nSide; iz++) {
        const gx = nSide === 1 ? 0 : -half + ix * stepR * 1.48;
        const gz = nSide === 1 ? 0 : -half + iz * stepR * 1.48;
        parts.push(
          cylPart(0.032, 0.034, 0.006, 7, gx, y0 + 0.003, gz, 0xf2faff),
          cylPart(0.007, 0.008, 0.068, 6, gx, y0 + 0.04, gz, 0xf2faff),
          lathePart(
            [
              [0.012, 0.0],
              [0.052, 0.025],
              [0.060, 0.062],
              [0.056, 0.066],
            ],
            8,
            gx,
            y0 + 0.072,
            gz,
            0xffe28a
          )
        );
      }
    }
  }

  const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'ChampagneTower'), mats.toonVertexBright);
  mesh.userData.obstacle = false; // collision-allow-passthrough: tabletop decorative champagne tower
  mesh.userData.skipAnimeOutline = true;
  group.add(mesh);

  const halo = new THREE.Mesh(getHaloCrossGeometry(), mats.warmGlowHalo);
  halo.scale.setScalar(1.35);
  halo.position.y = 0.09 + tCount * glassH * 0.58;
  halo.userData.obstacle = false; // collision-allow-passthrough: champagne tower sparkle halo
  halo.userData.skipAnimeOutline = true;
  halo.userData.skipPlanarReflection = true;
  group.add(halo);

  group.scale.setScalar(scale);
  return group;
}

/**
 * 雕花洞石海岸火盆（泳池四角、迎宾大道、悬崖露台专属，带动画火焰与暖金辉光，0 动态光源！）
 */
export function createStoneFireBowl({ radius = 0.64, pedestalHeight = 0.62, mats } = {}) {
  const group = new THREE.Group();
  group.name = 'StoneFireBowl';

  const bowlParts = [
    // 阶梯柱座与八角雕刻暖石钵体
    boxPart(radius * 1.55, 0.14, radius * 1.55, 0, 0.07, 0, LUOBOZHOU_PALETTE.limestone),
    cylPart(radius * 0.56, radius * 0.72, pedestalHeight, 10, 0, 0.14 + pedestalHeight * 0.5, 0, LUOBOZHOU_PALETTE.limestone),
    torusPart(radius * 0.64, 0.032, 6, 14, 0, 0.14 + pedestalHeight, 0, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
    lathePart(
      [
        [radius * 0.42, 0.0],
        [radius * 0.84, 0.14],
        [radius * 1.04, 0.34],
        [radius * 1.08, 0.42],
        [radius * 0.90, 0.42],
        [radius * 0.74, 0.22],
        [0.02, 0.18],
      ],
      14,
      0,
      0.14 + pedestalHeight,
      0,
      0x58524a
    ),
    // 灼热火山炭石底床
    cylPart(radius * 0.74, radius * 0.60, 0.12, 10, 0, 0.14 + pedestalHeight + 0.24, 0, 0x3b261d),
  ];
  const baseMesh = new THREE.Mesh(mergePartsWithColors(bowlParts, 'StoneFireBowlBase'), mats.toonVertexSolid);
  baseMesh.userData.obstacle = true;
  baseMesh.userData.extraObstacle = true;
  baseMesh.userData.isThinBarrier = true;
  group.add(baseMesh);

  // 5 簇动感赛璐璐火焰舌（0 动态光源！）
  const flameY = 0.14 + pedestalHeight + 0.32;
  const flameGroup = new THREE.Group();
  flameGroup.position.y = flameY;
  flameGroup.userData.obstacle = false; // collision-allow-passthrough: fire bowl stylized flames

  const flames = [];
  const specs = [
    { x: 0, z: 0, s: radius * 0.52, h: 1.75, mat: mats.lanternCore, ph: 0.0 },
    { x: radius * 0.24, z: radius * 0.12, s: radius * 0.36, h: 1.48, mat: mats.coralNeon, ph: 1.3 },
    { x: -radius * 0.22, z: radius * 0.16, s: radius * 0.34, h: 1.42, mat: mats.coralNeon, ph: 2.6 },
    { x: 0.04, z: -radius * 0.24, s: radius * 0.38, h: 1.55, mat: mats.barGlowStrip, ph: 4.0 },
  ];
  const flameGeo = new THREE.OctahedronGeometry(1, 0);
  for (const sp of specs) {
    const fm = new THREE.Mesh(flameGeo, sp.mat);
    fm.position.set(sp.x, sp.s * sp.h * 0.45, sp.z);
    fm.scale.set(sp.s * 0.72, sp.s * sp.h, sp.s * 0.72);
    fm.userData.obstacle = false; // collision-allow-passthrough: fire bowl flame
    fm.userData.skipAnimeOutline = true;
    flameGroup.add(fm);
    flames.push({ mesh: fm, baseS: sp.s, baseH: sp.h, ph: sp.ph });
  }
  const halo = new THREE.Mesh(getHaloCrossGeometry(), mats.warmGlowHalo);
  halo.scale.setScalar(radius * 4.8);
  halo.position.y = radius * 0.55;
  halo.userData.obstacle = false; // collision-allow-passthrough: fire bowl warm halo glow
  halo.userData.skipAnimeOutline = true;
  halo.userData.skipPlanarReflection = true;
  flameGroup.add(halo);
  group.add(flameGroup);

  return {
    group,
    update(elapsed = 0) {
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        const flick = 0.86 + Math.sin(elapsed * 7.2 + f.ph) * 0.14 + Math.cos(elapsed * 11.4 + f.ph * 1.7) * 0.08;
        f.mesh.scale.set(f.baseS * 0.72, f.baseS * f.baseH * flick, f.baseS * 0.72);
        f.mesh.rotation.y = elapsed * 1.8 + f.ph;
      }
      halo.scale.setScalar(radius * (4.6 + Math.sin(elapsed * 5.2) * 0.35));
    },
  };
}

/**
 * 穹顶满天星暖光灯串天幕（交错多股爱迪生灯泡 + 可选前缘星光瀑布垂帘，全量合批 3 DrawCalls！）
 */
export function createOverheadFairyCanopy({
  width = 12.0,
  depth = 10.0,
  strands = 5,
  bulbsPerStrand = 9,
  sag = 0.45,
  withCurtainDrops = false,
  curtainDropLen = 1.65,
  mats,
} = {}) {
  const group = new THREE.Group();
  group.name = 'OverheadFairyCanopy';
  group.userData.obstacle = false; // collision-allow-passthrough: overhead fairy-light canopy

  const hw = width * 0.5;
  const hd = depth * 0.5;
  const bulbGeo = getEdisonBulbGeometry();
  const haloGeo = getHaloCrossGeometry();
  const bulbItems = [];
  const haloItems = [];
  const wireGeos = [];

  const addStrand = (v0, v1, localSag, count, bulbScale = 1.0) => {
    const segs = Math.max(8, count * 2);
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = new THREE.Vector3().lerpVectors(v0, v1, t);
      p.y -= 4 * localSag * t * (1 - t);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    wireGeos.push({ geo: new THREE.TubeGeometry(curve, segs, 0.010, 4, false) });
    for (let i = 0; i < count; i++) {
      const pt = curve.getPoint((i + 0.5) / count);
      bulbItems.push({ geo: bulbGeo, x: pt.x, y: pt.y - 0.08 * bulbScale, z: pt.z, s: bulbScale });
      haloItems.push({ geo: haloGeo, x: pt.x, y: pt.y - 0.09 * bulbScale, z: pt.z, s: bulbScale * 0.90 });
    }
  };

  for (let i = 0; i < strands; i++) {
    const t = strands === 1 ? 0.5 : i / (strands - 1);
    const z = THREE.MathUtils.lerp(-hd, hd, t);
    // 优雅折线交错挂法
    const zEnd = i % 2 === 0 ? z : THREE.MathUtils.lerp(-hd, hd, Math.min(1, t + 0.18));
    addStrand(new THREE.Vector3(-hw, 0, z), new THREE.Vector3(hw, 0, zEnd), sag, bulbsPerStrand, 1.02);
  }

  // 可选南缘星光瀑布垂帘（垂直悬挂 4 颗微小暖星，极具巴厘岛落日酒吧梦幻氛围！）
  if (withCurtainDrops) {
    const dropCols = Math.max(6, Math.round(width / 1.15));
    for (let c = 0; c < dropCols; c++) {
      const dx = THREE.MathUtils.lerp(-hw + 0.4, hw - 0.4, c / Math.max(1, dropCols - 1));
      const dLen = curtainDropLen * (0.72 + ((c * 7) % 4) * 0.14);
      const steps = 4;
      for (let s = 1; s <= steps; s++) {
        const dy = -(s / steps) * dLen;
        bulbItems.push({ geo: bulbGeo, x: dx, y: dy, z: hd, s: 0.72 });
        if (s % 2 === 0) {
          haloItems.push({ geo: haloGeo, x: dx, y: dy, z: hd, s: 0.65 });
        }
      }
    }
  }

  const mergedWires = mergePlacedGeometries(wireGeos);
  for (const w of wireGeos) w.geo.dispose();
  if (mergedWires) {
    const wm = new THREE.Mesh(mergedWires, mats.wireDark);
    wm.userData.obstacle = false; // collision-allow-passthrough: overhead fairy canopy wires
    wm.userData.skipAnimeOutline = true;
    group.add(wm);
  }
  const mergedBulbs = mergePlacedGeometries(bulbItems);
  if (mergedBulbs) {
    const bm = new THREE.Mesh(mergedBulbs, mats.edisonBulb);
    bm.userData.obstacle = false; // collision-allow-passthrough: overhead fairy canopy bulbs
    bm.userData.skipAnimeOutline = true;
    group.add(bm);
  }
  const mergedHalos = mergePlacedGeometries(haloItems);
  if (mergedHalos) {
    const hm = new THREE.Mesh(mergedHalos, mats.warmGlowHalo);
    hm.userData.obstacle = false; // collision-allow-passthrough: overhead fairy canopy glow halos
    hm.userData.skipAnimeOutline = true;
    hm.userData.skipPlanarReflection = true;
    group.add(hm);
  }
  return group;
}
