import * as THREE from 'three';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { getVehicleDef } from '../player/VehicleRegistry.js';
import { modelPlates, modelPlateStyle, readVehiclePlate } from '../player/VehiclePlates.js';

/**
 * 网上柳州 · 阶段 3B「九桥测速门」（StreetSpeedTraps）
 *
 * - 全城 6 座跨江大桥 / 滨江干道实景 3D 霓虹测速龙门架（严格对齐真实道路方向与桥面/路面标高）：
 *   1) dongmen-riverside  东门滨江起点测速门（距 1802 公寓约 120m，Day-1 首道测速门）
 *   2) wenhui-bridge      文惠双红拱大桥测速门
 *   3) fengqing-ave       风情港滨江大道测速门
 *   4) wenchang-bridge    文昌大桥测速门
 *   5) hongguang-bridge   红光大桥测速门
 *   6) yaobu-embankment   窑埠古镇江堤测速门
 * - 碰撞契约 100% 合规（.agents/rules/collision-contract.md）：
 *   * 两侧支承立柱独立成网，置于车行道外侧人行道（halfSpan >= 5.8m），标记 userData.obstacle = true，
 *     同时注册 obstacleGrid.addDynamicSource('speed-trap-pillars', pillarGroup) 与 WorldCollision 动态圆碰撞；
 *   * 高架横梁（净高 >= 5.2m）、LED 招牌、闪光灯条独立成网，标记 userData.obstacle = false，车辆穿行零空气墙。
 * - 性能红线：0 动态光源、castShadow = false、每门 <= 4 个合批网格、共享几何与材质缓存。
 * - UI 规范：Neo-Pop 云白黑框荧光青柠顶部测速抓拍横幅，0 系统 Emoji，tabular-nums，3 秒自动消失。
 */

export const SPEED_TRAP_SITES = Object.freeze([
  Object.freeze({
    id: 'dongmen-riverside',
    name: '东门滨江起点测速门',
    subLabel: 'DONGMEN RIVERSIDE · 滨江东路',
    tierIndex: 1,
    tierLabel: 'T1 入门滨江',
    x: -136.0,
    z: 434.2,
    dirX: -0.9355,
    dirZ: 0.3533,
    halfSpan: 6.2,
    refY: -2.0,
    isBridge: false,
    starTargets: Object.freeze([52, 68, 85]),
  }),
  Object.freeze({
    id: 'fengqing-ave',
    name: '风情港滨江大道测速门',
    subLabel: 'FENGQING PORT AVE · 柳江路',
    tierIndex: 2,
    tierLabel: 'T2 街跑冲刺',
    x: -318.0,
    z: 438.7,
    dirX: -0.9898,
    dirZ: 0.1429,
    halfSpan: 6.2,
    refY: -2.0,
    isBridge: false,
    starTargets: Object.freeze([58, 76, 94]),
  }),
  Object.freeze({
    id: 'wenhui-bridge',
    name: '文惠双红拱大桥测速门',
    subLabel: 'WENHUI BRIDGE · 双红拱主跨',
    tierIndex: 3,
    tierLabel: 'T3 双红拱跨江',
    x: 166.62,
    z: 517.24,
    dirX: 0.2271,
    dirZ: 0.9739,
    halfSpan: 10.4,
    refY: 6.2,
    isBridge: true,
    starTargets: Object.freeze([65, 84, 102]),
  }),
  Object.freeze({
    id: 'yaobu-embankment',
    name: '窑埠古镇江堤测速门',
    subLabel: 'YAOBU EMBANKMENT · 蟠龙路',
    tierIndex: 4,
    tierLabel: 'T4 性能轿跑',
    x: 1177.45,
    z: -593.51,
    dirX: 0.4452,
    dirZ: 0.8954,
    halfSpan: 10.6,
    refY: -2.0,
    isBridge: false,
    starTargets: Object.freeze([72, 92, 112]),
  }),
  Object.freeze({
    id: 'wenchang-bridge',
    name: '文昌大桥测速门',
    subLabel: 'WENCHANG BRIDGE · 城市中轴跨江',
    tierIndex: 5,
    tierLabel: 'T5 中轴极速',
    x: 655.7,
    z: -933.57,
    dirX: 0.9962,
    dirZ: -0.087,
    halfSpan: 12.6,
    refY: 7.0,
    isBridge: true,
    starTargets: Object.freeze([80, 102, 124]),
  }),
  Object.freeze({
    id: 'hongguang-bridge',
    name: '红光大桥测速门',
    subLabel: 'HONGGUANG BRIDGE · 西岸悬索跨江',
    tierIndex: 6,
    tierLabel: 'T6 巅峰车神',
    x: -1386.5,
    z: 258.53,
    dirX: -0.646,
    dirZ: 0.7634,
    halfSpan: 7.35,
    refY: 7.0,
    isBridge: true,
    starTargets: Object.freeze([88, 112, 135]),
  }),
]);

const TRIGGER_MIN_KMH = 22;
export const GATE_COOLDOWN_SEC = 45.0;
export const REPEAT_PAYOUT_COOLDOWN_SEC = 45.0;
const CHAIN_WINDOW_SEC = 95.0;
const CHAIN_BONUSES = Object.freeze([0, 0, 35, 70, 120, 185, 320]);
const STAR_MILESTONE_REWARDS = Object.freeze([0, 75, 145, 260]);
const PB_SPEED_BONUS = 55;
const REPEAT_PASS_REWARD = 14;
const SPEED_TRAP_XP_REWARD = 14;
const CLEAR_HEIGHT = 5.45;
const BEAM_CENTER_Y = 5.82;
const PILLAR_RADIUS = 0.44;
const BANNER_STYLE_ID = 'lz-speed-trap-style';

const TRAP_GEO_CACHE = new Map();
const TRAP_MAT_CACHE = new Map();

function boxPart(w, h, d, x, y, z, color, rot = null) {
  return {
    geo: new THREE.BoxGeometry(w, h, d),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function cylPart(rt, rb, h, segs, x, y, z, color, rot = null) {
  return {
    geo: new THREE.CylinderGeometry(rt, rb, h, segs),
    pos: [x, y, z],
    rot,
    color,
    disposeSource: true,
  };
}

function getSharedStandardMat() {
  return getOrCreateCached(TRAP_MAT_CACHE, 'trap_std_v1', () =>
    markShared(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.44,
        metalness: 0.28,
      })
    )
  );
}

function getPillarGeometry(halfSpan) {
  const key = `trap_pillars_${halfSpan.toFixed(2)}_v1`;
  return getOrCreateCached(TRAP_GEO_CACHE, key, () => {
    const parts = [];
    const ink = 0x181c24;
    const white = 0xf4f6f9;
    const lime = 0xccf73a;
    const slate = 0x334155;
    const coral = 0xff4d5a;

    for (const side of [-1, 1]) {
      const sx = side * halfSpan;
      // 接地锚固底座（下延 0.65m 防止桥梁起拱/斜坡悬空）
      parts.push(boxPart(0.86, 0.90, 0.86, sx, -0.20, 0, slate));
      parts.push(boxPart(0.76, 0.26, 0.76, sx, 0.36, 0, ink));
      // 荧光青柠防撞警示环
      parts.push(boxPart(0.68, 0.14, 0.68, sx, 0.56, 0, lime));
      // 阶梯收分雕塑主立柱（总高至横梁底 5.60m）
      parts.push(boxPart(0.54, 2.35, 0.54, sx, 1.80, 0, ink));
      parts.push(boxPart(0.46, 2.65, 0.46, sx, 4.30, 0, white));
      // 立柱内侧纵向高对比饰条（面向车流视觉引导）
      parts.push(boxPart(0.08, 4.35, 0.16, sx - side * 0.25, 3.10, 0, lime));
      // 顶部连接法兰牛腿 + 珊瑚红状态灯帽
      parts.push(boxPart(0.66, 0.30, 0.66, sx, 5.56, 0, ink));
      parts.push(boxPart(0.28, 0.16, 0.28, sx, 6.26, 0, coral));
    }

    return markShared(mergeWithVertexColors(parts, { name: `SpeedTrapPillars_${halfSpan.toFixed(1)}` }));
  });
}

function getOverheadBeamGeometry(halfSpan) {
  const key = `trap_beam_${halfSpan.toFixed(2)}_v1`;
  return getOrCreateCached(TRAP_GEO_CACHE, key, () => {
    const spanW = halfSpan * 2 + 0.9;
    const ink = 0x14181f;
    const white = 0xf4f6f9;
    const lime = 0xccf73a;
    const darkMetal = 0x262f3d;
    const coral = 0xff4d5a;

    const parts = [
      // 高架主箱梁（底面位于 y = 5.45m，净空 > 5.2m）
      boxPart(spanW, 0.56, 0.58, 0, BEAM_CENTER_Y, 0, ink),
      // 上下纯白流线型翼缘饰板
      boxPart(spanW + 0.24, 0.10, 0.72, 0, BEAM_CENTER_Y + 0.33, 0, white),
      boxPart(spanW - 0.60, 0.08, 0.64, 0, CLEAR_HEIGHT + 0.04, 0, lime),
      // 梁顶中央雷达抓拍主箱 + 左右双向补光云台
      boxPart(1.36, 0.36, 0.48, 0, BEAM_CENTER_Y + 0.52, 0, ink),
      boxPart(1.10, 0.10, 0.52, 0, BEAM_CENTER_Y + 0.68, 0, lime),
      // 双侧高速抓拍摄像机镜头筒（前后双向）
      cylPart(0.11, 0.13, 0.34, 10, -2.4, BEAM_CENTER_Y - 0.08, 0.38, darkMetal, [Math.PI / 2, 0, 0]),
      cylPart(0.11, 0.13, 0.34, 10, 2.4, BEAM_CENTER_Y - 0.08, 0.38, darkMetal, [Math.PI / 2, 0, 0]),
      cylPart(0.11, 0.13, 0.34, 10, -2.4, BEAM_CENTER_Y - 0.08, -0.38, darkMetal, [Math.PI / 2, 0, 0]),
      cylPart(0.11, 0.13, 0.34, 10, 2.4, BEAM_CENTER_Y - 0.08, -0.38, darkMetal, [Math.PI / 2, 0, 0]),
      // 镜头红环标识
      cylPart(0.12, 0.12, 0.04, 10, -2.4, BEAM_CENTER_Y - 0.08, 0.55, coral, [Math.PI / 2, 0, 0]),
      cylPart(0.12, 0.12, 0.04, 10, 2.4, BEAM_CENTER_Y - 0.08, 0.55, coral, [Math.PI / 2, 0, 0]),
      cylPart(0.12, 0.12, 0.04, 10, -2.4, BEAM_CENTER_Y - 0.08, -0.55, coral, [Math.PI / 2, 0, 0]),
      cylPart(0.12, 0.12, 0.04, 10, 2.4, BEAM_CENTER_Y - 0.08, -0.55, coral, [Math.PI / 2, 0, 0]),
    ];

    // 横梁立面节奏感荧光青柠箭头齿饰
    const ribCount = Math.max(4, Math.floor(halfSpan / 1.4));
    for (let i = -ribCount; i <= ribCount; i++) {
      const rx = (i / (ribCount + 0.5)) * (halfSpan - 1.0);
      if (Math.abs(rx) < 3.4) continue;
      parts.push(boxPart(0.16, 0.42, 0.64, rx, BEAM_CENTER_Y, 0, i % 2 === 0 ? white : lime));
    }

    return markShared(mergeWithVertexColors(parts, { name: `SpeedTrapBeam_${halfSpan.toFixed(1)}` }));
  });
}

function getFlashStripGeometry(halfSpan) {
  const key = `trap_flash_${halfSpan.toFixed(2)}_v1`;
  return getOrCreateCached(TRAP_GEO_CACHE, key, () => {
    const spanW = Math.max(8.0, halfSpan * 2 - 1.2);
    const parts = [
      // 高架底沿闪光灯带（前后双面可见）
      boxPart(spanW, 0.16, 0.24, 0, CLEAR_HEIGHT - 0.02, 0.34, 0xccf73a),
      boxPart(spanW, 0.16, 0.24, 0, CLEAR_HEIGHT - 0.02, -0.34, 0xccf73a),
      // 贴地测速激光标线（y = 0.04m，极薄不阻挡）
      boxPart(spanW, 0.03, 0.22, 0, 0.035, 0, 0xccf73a),
    ];
    return markShared(mergeWithVertexColors(parts, { name: `SpeedTrapFlash_${halfSpan.toFixed(1)}` }));
  });
}

function getSignBoardGeometry() {
  return getOrCreateCached(TRAP_GEO_CACHE, 'trap_signboard_v1', () => {
    const geo = new THREE.BoxGeometry(6.1, 1.12, 0.18);
    geo.translate(0, BEAM_CENTER_Y + 0.06, 0);
    return markShared(geo);
  });
}

function createSignBoardMaterial(site) {
  return getOrCreateCached(TRAP_MAT_CACHE, `trap_sign_mat_${site.id}_v1`, () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 144;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Neo-Pop 深炭黑 LED 面板 + 荧光青柠硬边框
        ctx.fillStyle = '#14181f';
        ctx.fillRect(0, 0, 768, 144);
        ctx.strokeStyle = '#ccf73a';
        ctx.lineWidth = 8;
        ctx.strokeRect(6, 6, 756, 132);

        // 左侧青柠徽标块
        ctx.fillStyle = '#ccf73a';
        ctx.fillRect(20, 22, 138, 100);
        ctx.fillStyle = '#14181f';
        ctx.font = '900 32px "Barlow Condensed", "DIN Condensed", "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SPEED', 89, 54);
        ctx.font = '900 26px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('测速门', 89, 96);

        // 主站名
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.font = '900 40px "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(site.name, 178, 56);

        // 目标星级档位
        const [s1, s2, s3] = site.starTargets || [35, 48, 65];
        ctx.fillStyle = '#ccf73a';
        ctx.font = '800 22px "Barlow Condensed", "PingFang SC", sans-serif';
        ctx.fillText(`1★ ${s1}  |  2★ ${s2}  |  3★ ${s3} KM/H`, 178, 104);

        // 右侧双箭头动感纹
        ctx.fillStyle = '#00b894';
        for (let k = 0; k < 2; k++) {
          const ox = 682 + k * 28;
          ctx.beginPath();
          ctx.moveTo(ox, 34);
          ctx.lineTo(ox + 18, 72);
          ctx.lineTo(ox, 110);
          ctx.lineTo(ox + 12, 110);
          ctx.lineTo(ox + 30, 72);
          ctx.lineTo(ox + 12, 34);
          ctx.closePath();
          ctx.fill();
        }

        tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
      }
    }

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: tex,
    });
    return markShared(mat);
  });
}

function sampleSiteElevation(site, collision, mapCtx) {
  const candidates = [];
  const stepUp = site.isBridge ? 6.0 : 2.5;
  if (collision && typeof collision.sampleWalkableY === 'function') {
    const s = collision.sampleWalkableY(site.x, site.z, site.refY, { stepUp });
    if (s && !s.inWaterBlocked && Number.isFinite(s.y)) {
      candidates.push(s.y);
    }
  }
  if (candidates.length === 0 && collision && typeof collision.groundAt === 'function') {
    const gy = collision.groundAt(site.x, site.z);
    if (Number.isFinite(gy) && (!site.isBridge || gy > 0)) {
      candidates.push(gy);
    }
  }
  if (candidates.length === 0 && !site.isBridge && mapCtx && typeof mapCtx.sampleHeight === 'function') {
    const my = mapCtx.sampleHeight(site.x, site.z);
    if (Number.isFinite(my)) candidates.push(my);
  }
  if (candidates.length > 0) return candidates[0];
  return Number.isFinite(site.refY) ? site.refY : -2.0;
}

function ensureBannerStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(BANNER_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BANNER_STYLE_ID;
  style.textContent = `
    .lz-speedtrap-flash-ring {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: var(--lz-z-toast, 34);
      border: 8px solid var(--lz-lime, #ccf73a);
      box-shadow: inset 0 0 64px rgba(204, 247, 58, 0.35);
      opacity: 0;
      transition: opacity 0.42s ease-out;
    }
    .lz-speedtrap-flash-ring.is-flash {
      opacity: 1;
      transition: none;
    }
    .lz-speedtrap-banner {
      position: fixed;
      visibility: hidden;
      transform: translateY(8px) scale(0.96);
      z-index: var(--lz-z-toast, 34);
      display: flex;
      align-items: center;
      padding: 10px 18px 10px 12px;
      background: var(--lz-white, #ffffff);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke-lg, 2.5px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-lg, 16px);
      box-shadow: var(--lz-shadow-ink-lg, 5px 5px 0 #14181f);
      font-family: var(--font-ui, sans-serif);
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.22s var(--lz-ease, ease), transform 0.22s var(--lz-ease, ease);
      gap: 10px;
    }
    .lz-speedtrap-banner.is-show {
      visibility: visible;
      opacity: 1;
      transform: none;
    }
    .lz-st-speedbox {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-width: 65px;
      padding: 5px;
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      border: var(--lz-stroke, 2px) solid var(--lz-ink, #14181f);
      border-radius: var(--lz-r-md, 12px);
      font-variant-numeric: tabular-nums;
    }
    .lz-st-speednum {
      font: 900 32px/0.95 var(--font-display, sans-serif);
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .lz-st-speedunit {
      font: 900 10px/1.2 var(--font-ui, sans-serif);
      letter-spacing: 0.08em;
    }
    .lz-st-info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .lz-st-top {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .lz-st-title {
      font: 900 14px/1.15 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
      white-space: nowrap;
    }
    .lz-st-stars {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--lz-gold, #f59e0b);
    }
    .lz-st-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      font: 800 12px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-sub, #5b6675);
      font-variant-numeric: tabular-nums;
      flex-wrap: wrap;
    }
    .lz-st-reward {
      padding: 2px 8px;
      border-radius: var(--lz-r-xs, 6px);
      background: var(--lz-ink, #14181f);
      color: var(--lz-lime, #ccf73a);
      font: 900 12px/1.2 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
    }
    .lz-st-pb {
      padding: 2px 7px;
      border-radius: var(--lz-r-xs, 6px);
      background: var(--lz-coral, #ff4d5a);
      color: var(--lz-white, #ffffff);
      border: 1.5px solid var(--lz-ink, #14181f);
      font: 900 10.5px/1.1 var(--font-ui, sans-serif);
    }
    .lz-st-snap-row {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 2px;
      font: 800 11px/1.2 var(--font-ui, sans-serif);
      color: var(--lz-ink, #14181f);
    }
    .lz-st-plate {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 5px;
      border: 1.5px solid #14181f;
      background: #1d4ed8;
      color: #ffffff;
      font: 900 11px/1 var(--font-display, var(--font-ui, sans-serif));
      letter-spacing: 0.04em;
    }
    .lz-st-plate.style-emerald_gold { background: linear-gradient(90deg, #059669, #10b981); color: #ffffff; }
    .lz-st-plate.style-gold { background: linear-gradient(90deg, #14181f, #334155); color: #fde68a; border-color: #f59e0b; }
    .lz-st-plate.style-panda { background: #ffffff; color: #14181f; }
    .lz-st-plate.style-motorcycle { background: #edb63c; color: #212735; }
    .lz-st-plate.sample::before { content: '样牌'; margin-right: 4px; font: 700 9px/1 var(--font-ui, sans-serif); }
    .lz-st-plate.style-lime { background: #ccf73a; color: #14181f; }
    .lz-st-plate.style-bauhinia { background: #f472b6; color: #14181f; }
    .lz-st-veh-tag {
      padding: 2px 7px;
      border-radius: 5px;
      background: var(--lz-surface-soft, #eef2f7);
      border: 1.5px solid rgba(20, 24, 31, 0.22);
      color: var(--lz-ink, #14181f);
      font: 800 10.5px/1.1 var(--font-ui, sans-serif);
    }
    .lz-st-chain-pill {
      position: fixed;
      flex-wrap: wrap;
      justify-content: center;
      z-index: var(--lz-z-hud, 24);
      display: inline-flex;
      align-items: center;
      gap: 9px;
      padding: 6px 13px;
      background: var(--lz-ink, #14181f);
      color: var(--lz-white, #ffffff);
      border: 2px solid var(--lz-lime, #ccf73a);
      border-radius: 16px;
      box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.35);
      font: 900 12px/1.25 var(--font-ui, sans-serif);
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
    .lz-st-chain-pill[hidden] { display: none !important; }
    .lz-st-chain-badge {
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--lz-lime, #ccf73a);
      color: var(--lz-ink, #14181f);
      font: 900 11px/1 var(--font-display, sans-serif);
    }
    /* 桌面把测速结果放在仪表上方。手机仅保留本轮速度、星级、奖励和下一门。 */
    :is(.lz-st-chain-pill,.lz-speedtrap-banner) {
      box-sizing: border-box;
      right: 24px;
      bottom: 196px;
      max-width: min(36vw, 432px);
    }
    .lz-st-chain-badge, .lz-st-time { white-space: nowrap; }
    .lz-st-next { color: #ccf73a; }
    body:not(.lz-touch-active):has(#lz-hud[data-top-pill-row2="1"] > .lz-speedtrap-banner.is-show) #lz-day1-ribbon {
      top: 116px;
    }
    @media (max-width: 1040px) {
      .lz-speedtrap-banner { padding: 8px; gap: 8px; }
      .lz-st-snap-row .lz-st-veh-tag:last-child { display: none; }
      .lz-st-top { gap: 5px; }
      .lz-st-title { font-size: 12px; }
      .lz-st-top > svg { display: none; }
    }
  `;
  document.head.appendChild(style);
}

function renderStarsSvg(stars) {
  let html = '';
  for (let i = 0; i < 3; i++) {
    const filled = i < stars;
    html += `<svg viewBox="0 0 20 20" width="16" height="16" fill="${filled ? '#f59e0b' : '#eef2f7'}" stroke="#14181f" stroke-width="1.8" stroke-linejoin="round"><path d="M10 2.2l2.35 4.76 5.25.76-3.8 3.7.9 5.23L10 14.18l-4.7 2.47.9-5.23-3.8-3.7 5.25-.76L10 2.2z"/></svg>`;
  }
  return html;
}

export function createStreetSpeedTraps({
  engine = null,
  scene = null,
  player = null,
  collision = null,
  obstacleGrid = null,
  mapCtx = null,
  progressStore = null,
  sound = null,
  hud = null,
  cityPulse = null,
  leaderboardClient = null,
} = {}) {
  const targetScene = scene || engine?.scene || null;
  let lbClient = leaderboardClient;
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'StreetSpeedTraps';

  // 独立障碍容器：仅包含实心立柱（绝不包含高架横梁，杜绝任何高架空气墙）
  const pillarGroup = new THREE.Group();
  pillarGroup.name = 'StreetSpeedTrapPillars';
  group.add(pillarGroup);

  const overheadGroup = new THREE.Group();
  overheadGroup.name = 'StreetSpeedTrapOverheads';
  group.add(overheadGroup);

  const stdMat = getSharedStandardMat();
  const triggerListeners = new Set();
  const registeredCircleIds = [];
  const runtimeSites = [];

  for (const spec of SPEED_TRAP_SITES) {
    const len = Math.hypot(spec.dirX, spec.dirZ) || 1;
    const dirX = spec.dirX / len;
    const dirZ = spec.dirZ / len;
    const rightX = -dirZ;
    const rightZ = dirX;
    const yaw = Math.atan2(dirX, dirZ);
    const y = sampleSiteElevation(spec, collision, mapCtx);

    // 1. 两侧实心支承立柱（独立网格，userData.obstacle = true）
    const pillarMesh = new THREE.Mesh(getPillarGeometry(spec.halfSpan), stdMat);
    pillarMesh.name = `SpeedTrapPillar_${spec.id}`;
    pillarMesh.position.set(spec.x, y, spec.z);
    pillarMesh.rotation.y = yaw;
    pillarMesh.castShadow = false;
    pillarMesh.receiveShadow = true;
    pillarMesh.userData.obstacle = true;
    pillarGroup.add(pillarMesh);

    // 2. 高架横梁（净高 >= 5.45m，userData.obstacle = false，车流无障碍穿行）
    const gantryBeamMesh = new THREE.Mesh(getOverheadBeamGeometry(spec.halfSpan), stdMat);
    gantryBeamMesh.name = `SpeedTrapBeam_${spec.id}`;
    gantryBeamMesh.position.set(spec.x, y, spec.z);
    gantryBeamMesh.rotation.y = yaw;
    gantryBeamMesh.castShadow = false;
    gantryBeamMesh.receiveShadow = false;
    gantryBeamMesh.userData.obstacle = false;
    overheadGroup.add(gantryBeamMesh);

    // 3. 高架 LED 测速标牌（CanvasTexture，userData.obstacle = false）
    const signBoardMesh = new THREE.Mesh(getSignBoardGeometry(), createSignBoardMaterial(spec));
    signBoardMesh.name = `SpeedTrapSign_${spec.id}`;
    signBoardMesh.position.set(spec.x, y, spec.z);
    signBoardMesh.rotation.y = yaw;
    signBoardMesh.castShadow = false;
    signBoardMesh.receiveShadow = false;
    signBoardMesh.userData.obstacle = false;
    overheadGroup.add(signBoardMesh);

    // 4. 抓拍闪光灯带 & 贴地测速线（独立材质实例用于单门脉冲闪烁，0 动态光源）
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashStripMesh = new THREE.Mesh(getFlashStripGeometry(spec.halfSpan), flashMat);
    flashStripMesh.name = `SpeedTrapFlash_${spec.id}`;
    flashStripMesh.position.set(spec.x, y, spec.z);
    flashStripMesh.rotation.y = yaw;
    flashStripMesh.castShadow = false;
    flashStripMesh.receiveShadow = false;
    flashStripMesh.userData.obstacle = false;
    flashStripMesh.userData.skipAnimeOutline = true;
    overheadGroup.add(flashStripMesh);

    // 在 WorldCollision 注册左右两根支承柱精确动态圆（位于人行道外侧，绝不占车道）
    for (const side of [-1, 1]) {
      const cid = `speed-trap-pillar-${spec.id}-${side < 0 ? 'L' : 'R'}`;
      const px = spec.x + rightX * side * spec.halfSpan;
      const pz = spec.z + rightZ * side * spec.halfSpan;
      collision?.setDynamicCircle?.(cid, {
        cx: px,
        cz: pz,
        r: PILLAR_RADIUS,
        yMin: y - 0.3,
        yMax: y + CLEAR_HEIGHT,
        tag: 'speed-trap-pillar',
      });
      registeredCircleIds.push(cid);
    }

    runtimeSites.push({
      ...spec,
      y,
      yaw,
      dirX,
      dirZ,
      rightX,
      rightZ,
      cooldown: 0,
      flashTimer: 0,
      flashMat,
      pillarMesh,
      gantryBeamMesh,
      signBoardMesh,
      flashStripMesh,
      elevationRefined: false,
    });
  }

  if (targetScene) targetScene.add(group);
  group.updateMatrixWorld(true);
  obstacleGrid?.addDynamicSource?.('speed-trap-pillars', pillarGroup);

  // ---------- Neo-Pop 顶部测速抓拍快照卡 & 六桥连穿计分条 DOM ----------
  let bannerEl = null;
  let flashRingEl = null;
  let chainPillEl = null;
  let secondsEl = null;
  let bannerTimer = 0;
  let driving = false;

  // 六桥连穿组合状态（95 秒内连续穿越不同测速门触发连击递增奖金）
  const visitedChainIds = new Set();
  let chainCount = 0;
  let chainTimerSec = 0;
  let chainNextSite = null;

  function ensureBannerDom() {
    if (typeof document === 'undefined' || !document.body) return;
    ensureBannerStyles();
    if (!flashRingEl) {
      flashRingEl = document.createElement('div');
      flashRingEl.className = 'lz-speedtrap-flash-ring';
      document.body.appendChild(flashRingEl);
    }
    const host = document.getElementById('lz-hud') || document.body;
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.className = 'lz-speedtrap-banner';
      bannerEl.setAttribute('role', 'status');
      bannerEl.setAttribute('aria-live', 'polite');
      host.appendChild(bannerEl);
    }
    if (!chainPillEl) {
      chainPillEl = document.createElement('div');
      chainPillEl.className = 'lz-st-chain-pill';
      chainPillEl.hidden = true;
      host.appendChild(chainPillEl);
    }
  }

  function findNextUnvisitedSite(fromSite) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < runtimeSites.length; i++) {
      const s = runtimeSites[i];
      if (visitedChainIds.has(s.id) || (fromSite && s.id === fromSite.id)) continue;
      const d = fromSite ? Math.hypot(s.x - fromSite.x, s.z - fromSite.z) : 0;
      if (d < bestDist) {
        bestDist = d;
        best = { site: s, dist: Math.round(d) };
      }
    }
    return best;
  }

  function syncChainPillDom() {
    if (!chainPillEl) return;
    if (!driving || chainCount <= 0 || chainTimerSec <= 0 || bannerTimer > 0) {
      chainPillEl.hidden = true;
      return;
    }
    // 每秒只换读数。过门后会先收起计时条，再组装下一段路线。
    const seconds = Math.ceil(chainTimerSec) + 's';
    if (secondsEl && !chainPillEl.hidden) {
      secondsEl.textContent = seconds;
      return;
    }
    const nextIdx = Math.min(6, chainCount + 1);
    const nextBonus = CHAIN_BONUSES[nextIdx] || 0;
    const nextHint = chainNextSite
      ? `<span class="lz-st-extra">下一门 </span>${chainNextSite.site.name.replace('测速门', '')} · ${chainNextSite.dist}m<span class="lz-st-extra"> · +¥${nextBonus}</span>`
      : '六桥连穿大满贯已达成！';
    chainPillEl.innerHTML = `
      <span class="lz-st-chain-badge"><span class="lz-st-series">六桥连穿 </span>${chainCount}/6</span>
      <span class="lz-st-time"><span class="lz-st-extra">剩余 </span><span data-st-seconds>${seconds}</span></span>
      <span class="lz-st-next">${nextHint}</span>
    `;
    secondsEl = chainPillEl.querySelector('[data-st-seconds]');
    chainPillEl.hidden = false;
  }

  function showTriggerBanner(evt) {
    ensureBannerDom();
    if (!bannerEl) return;
    const milestoneTag =
      evt.milestoneReward > 0
        ? `<span class="lz-st-pb" style="background:var(--lz-jade, #00b894);color:var(--lz-white, #ffffff)">首达 ${evt.stars}★ 里程碑</span>`
        : '';
    const pbTag = evt.pbBonus > 0 ? `<span class="lz-st-pb">新纪录 +¥${evt.pbBonus}</span>` : '';
    const chainTag =
      evt.chainCount >= 2
        ? `<span class="lz-st-pb" style="background:#14181f;color:#ccf73a">六桥连穿 ${evt.chainCount}/6${evt.chainBonus > 0 ? ` +¥${evt.chainBonus}` : ''}</span>`
        : '';
    const pulseTag =
      evt.pulseMult > 1
        ? `<span class="lz-st-pb" style="background:var(--lz-gold, #f59e0b);color:var(--lz-ink, #14181f)">热点 ×${evt.pulseMult}</span>`
        : '';
    const nextHint =
      evt.stars >= 3
        ? '三星满星达标'
        : evt.stars === 0
          ? `未达 1★（目标 ${evt.starTargets[0]} km/h）`
          : `下一星目标 ${evt.stars === 2 ? evt.starTargets[2] : evt.starTargets[1]} km/h`;
    const nextRouteText = evt.nextChainHint ? ` · 下一推荐：${evt.nextChainHint}` : '';

    bannerEl.innerHTML = `
      <div class="lz-st-speedbox">
        <span class="lz-st-speednum">${evt.speedKmh}</span>
        <span class="lz-st-speedunit">KM/H</span>
      </div>
      <div class="lz-st-info">
        <div class="lz-st-top">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="#14181f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5h3l1.6-2h5.8l1.6 2h3v9.5h-15z"/><circle cx="10" cy="11" r="2.8"/></svg>
          <span class="lz-st-title">${evt.name}</span>
          <span class="lz-st-stars">${renderStarsSvg(evt.stars)}</span>
        </div>
        <div class="lz-st-snap-row">
          <span class="lz-st-plate"></span>
          <span class="lz-st-veh-tag">${evt.vehicleName || '柳州座驾'}</span>
          <span class="lz-st-veh-tag">${evt.tierLabel || ''}</span>
        </div>
        <div class="lz-st-meta">
          ${evt.reward > 0 ? `<span class="lz-st-reward">+¥${evt.reward}<span class="lz-st-extra"> 柳币</span></span>` : `<span class="lz-st-reward" style="background:#eef2f7;color:#5b6675">未达标速</span>`}
          ${milestoneTag}
          ${pbTag}
          ${chainTag}
          ${pulseTag}
          <span>${nextHint}${nextRouteText}</span>
        </div>
      </div>
    `;
    const tag = bannerEl.querySelector('.lz-st-plate');
    const sample = !evt.plateText && Object.hasOwn(modelPlates, evt.vehicleId);
    const style = sample ? modelPlateStyle(evt.vehicleId) : evt.plateStyle;
    tag.textContent = sample ? modelPlates[evt.vehicleId] : evt.plateText || '桂B·临牌';
    tag.classList.toggle('sample', sample);
    tag.classList.add('style-' + (/^[a-z_]+$/.test(style) ? style : 'blue'));
    bannerEl.classList.add('is-show');
    if (chainPillEl) chainPillEl.hidden = true;
    if (flashRingEl) {
      flashRingEl.classList.add('is-flash');
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            flashRingEl?.classList.remove('is-flash');
          });
        });
      } else {
        flashRingEl.classList.remove('is-flash');
      }
    }
    bannerTimer = 3.8;
  }

  function computeStars(site, speedKmh) {
    const [t1, t2, t3] = site.starTargets || [52, 68, 85];
    if (speedKmh >= t3) return 3;
    if (speedKmh >= t2) return 2;
    if (speedKmh >= t1) return 1;
    return 0;
  }

  const lastRepeatPayoutAtByGate = new Map();

  function triggerGate(site, rawSpeedKmh) {
    const nowMs = Date.now();
    const speedKmh = Math.max(TRIGGER_MIN_KMH, Math.round(rawSpeedKmh));
    site.cooldown = GATE_COOLDOWN_SEC;
    site.flashTimer = 0.72;

    const stars = computeStars(site, speedKmh);
    const prevBestRec = progressStore?.getSpeedTrapBests?.()?.[site.id] || null;
    const prevBestSpeed = Number(prevBestRec?.speedKmh || 0);
    const prevStars = Math.max(0, Math.min(3, Math.floor(Number(prevBestRec?.stars) || 0)));

    // 六桥连穿计数（达标 1★ 及以上开启/延续 95 秒六桥连穿奖励链）
    let rawChainBonus = 0;
    if (stars >= 1) {
      if (chainTimerSec <= 0) {
        visitedChainIds.clear();
        chainCount = 0;
      }
      if (!visitedChainIds.has(site.id)) {
        visitedChainIds.add(site.id);
        chainCount = Math.min(6, visitedChainIds.size);
        rawChainBonus = CHAIN_BONUSES[chainCount] || 0;
      }
      chainTimerSec = CHAIN_WINDOW_SEC;
      chainNextSite = findNextUnvisitedSite(site);
    }

    // 每座测速门星级里程碑仅首达一次性发奖（0★→3★ 累计 +¥480），已达标重刷每门强制 45 秒冷却才发鼓励奖
    let rawMilestoneReward = 0;
    if (stars > prevStars) {
      for (let s = prevStars + 1; s <= stars; s++) {
        rawMilestoneReward += STAR_MILESTONE_REWARDS[s] || 0;
      }
    }
    const lastRepeatMs = lastRepeatPayoutAtByGate.get(site.id) || 0;
    const repeatPayoutReady = nowMs - lastRepeatMs >= REPEAT_PAYOUT_COOLDOWN_SEC * 1000;
    const rawRepeatReward = stars >= 1 && rawMilestoneReward === 0 && repeatPayoutReady ? REPEAT_PASS_REWARD : 0;
    const beatPriorBest = stars >= 1 && prevBestSpeed > 0 && speedKmh > prevBestSpeed;
    const rawPbBonus = beatPriorBest ? PB_SPEED_BONUS : 0;
    const baseReward = rawMilestoneReward + rawRepeatReward + rawPbBonus + rawChainBonus;
    if (rawRepeatReward > 0 || rawMilestoneReward > 0 || rawChainBonus > 0) {
      lastRepeatPayoutAtByGate.set(site.id, nowMs);
    }

    const earningsMult = Number(progressStore?.getEarningsMultiplier?.()) || 1;
    const pulseBonus = cityPulse?.getActiveBonusFor?.('speedtrap', { x: site.x, z: site.z }) || null;
    const pulseMult = Number(pulseBonus?.mult) > 1 ? Number(pulseBonus.mult) : 1;
    const totalMult = earningsMult * pulseMult;

    const totalReward = baseReward > 0 ? Math.max(1, Math.round(baseReward * totalMult)) : 0;
    const milestoneReward = rawMilestoneReward > 0 ? Math.round(rawMilestoneReward * totalMult) : 0;
    const pbBonus = rawPbBonus > 0 ? Math.round(rawPbBonus * totalMult) : 0;
    const chainBonus = rawChainBonus > 0 ? Math.round(rawChainBonus * totalMult) : 0;

    let isNewBest = speedKmh > prevBestSpeed;
    let bestSpeedKmh = Math.max(prevBestSpeed, speedKmh);
    if (typeof progressStore?.recordSpeedTrap === 'function') {
      const res = progressStore.recordSpeedTrap(site.id, speedKmh, stars, totalReward);
      if (res && typeof res.isNewBest === 'boolean') isNewBest = res.isNewBest;
      if (res?.best && Number.isFinite(Number(res.best.speedKmh))) {
        bestSpeedKmh = Number(res.best.speedKmh);
      }
    } else if (totalReward > 0 && typeof progressStore?.addCoins === 'function') {
      progressStore.addCoins(totalReward, `speed_trap:${site.id}`);
    }
    if (totalReward > 0) {
      progressStore?.addXp?.(chainCount >= 6 ? SPEED_TRAP_XP_REWARD + 60 : SPEED_TRAP_XP_REWARD, 'speed_trap');
    }
    if (stars >= 1) {
      progressStore?.recordDailyBountyProgress?.('speed_trap', 1);
    }

    sound?.playSpeedTrapFlash?.();

    const vehicleId = player?.activeVehicle || player?.vehicleInfo?.type || null;
    const vehicleDef = vehicleId ? getVehicleDef(vehicleId) : null;
    const vehicleName = vehicleDef ? vehicleDef.name.split('·')[0].trim() : vehicleId || '柳州座驾';
    const { plateText, plateStyle } = readVehiclePlate(progressStore, vehicleId);
    const nextChainHint =
      chainCount > 0 && chainCount < 6 && chainNextSite
        ? `${chainNextSite.site.name.replace('测速门', '')} (${chainNextSite.dist}m)`
        : '';
    const submitSpeedKmh = Number(
      Math.max(TRIGGER_MIN_KMH, Number.isFinite(Number(rawSpeedKmh)) ? Number(rawSpeedKmh) : speedKmh).toFixed(1)
    );

    const event = {
      id: site.id,
      name: site.name,
      tierLabel: site.tierLabel || '',
      speedKmh,
      stars,
      prevStars,
      starTargets: site.starTargets,
      reward: totalReward,
      baseReward,
      milestoneReward,
      pbBonus,
      chainCount,
      chainBonus,
      nextChainHint,
      pulseMult,
      earningsMult,
      isNewBest,
      bestSpeedKmh,
      vehicleId,
      vehicleName,
      plateText,
      plateStyle,
      timestamp: Date.now(),
    };

    if (lbClient && typeof lbClient.submitScore === 'function') {
      Promise.resolve()
        .then(() =>
          lbClient.submitScore({
            board: 'speed_trap',
            subKey: site.id,
            score: submitSpeedKmh,
            meta: {
              trapId: site.id,
              trapName: site.name,
              stars,
              vehicleId,
            },
          })
        )
        .catch(() => {});
    }

    showTriggerBanner(event);
    for (const fn of triggerListeners) {
      try {
        fn(event);
      } catch (err) {
        console.warn('[StreetSpeedTraps] onTrigger listener error:', err);
      }
    }
    return event;
  }

  let hasPrevPos = false;
  let prevX = 0;
  let prevZ = 0;
  let pulsePhase = 0;

  function refineNearbyElevation(site) {
    if (site.elevationRefined) return;
    const sampled = sampleSiteElevation(site, collision, mapCtx);
    site.elevationRefined = true;
    if (!Number.isFinite(sampled) || Math.abs(sampled - site.y) < 0.04) return;
    site.y = sampled;
    site.pillarMesh.position.y = sampled;
    site.gantryBeamMesh.position.y = sampled;
    site.signBoardMesh.position.y = sampled;
    site.flashStripMesh.position.y = sampled;
    for (const side of [-1, 1]) {
      const cid = `speed-trap-pillar-${site.id}-${side < 0 ? 'L' : 'R'}`;
      collision?.setDynamicCircle?.(cid, {
        cx: site.x + site.rightX * side * site.halfSpan,
        cz: site.z + site.rightZ * side * site.halfSpan,
        r: PILLAR_RADIUS,
        yMin: sampled - 0.3,
        yMax: sampled + CLEAR_HEIGHT,
        tag: 'speed-trap-pillar',
      });
    }
    group.updateMatrixWorld(true);
    obstacleGrid?.addDynamicSource?.('speed-trap-pillars', pillarGroup);
  }

  function update(dt) {
    if (disposed) return;
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    pulsePhase += step * 2.8;

    // 步行、上船时收起驾驶提示。倒计时仍继续，换车不会重置连穿或重复领奖。
    const mode = player?.mode || 'foot';
    const isVehicleMode = mode === 'ride' || mode === 'drive';
    if (driving !== isVehicleMode) {
      driving = isVehicleMode;
      bannerEl?.classList.toggle('is-show', driving && bannerTimer > 0);
      syncChainPillDom();
    }

    // 横幅自动隐藏倒计时 + 六桥连穿倒计时
    if (bannerTimer > 0) {
      bannerTimer -= step;
      if (bannerTimer <= 0) {
        bannerTimer = 0;
        if (bannerEl) bannerEl.classList.remove('is-show');
        syncChainPillDom();
      }
    }
    if (chainTimerSec > 0) {
      const prevCeil = Math.ceil(chainTimerSec);
      chainTimerSec = Math.max(0, chainTimerSec - step);
      if (chainTimerSec <= 0) {
        visitedChainIds.clear();
        chainCount = 0;
        chainNextSite = null;
        syncChainPillDom();
      } else if (Math.ceil(chainTimerSec) !== prevCeil) {
        syncChainPillDom();
      }
    }

    const pos = player?.position || null;
    const px = Number(pos?.x);
    const py = Number(pos?.y);
    const pz = Number(pos?.z);
    const validPos = Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz);

    // 测速计算（优先使用载具真实仪表速度，仅在无仪表字段时用单帧位移兜底；过滤远距传送误触发）
    const frameDist = hasPrevPos && validPos ? Math.hypot(px - prevX, pz - prevZ) : 0;
    const isTeleportJump = frameDist > 25.0;
    let speedKmh = 0;
    if (isVehicleMode && !isTeleportJump) {
      const hudSpeed = Number(player?.vehicleInfo?.speedKmh);
      const rawSpeed = Math.abs(Number(player?.speed) || 0) * 3.6;
      const reportedSpeed = Math.max(Number.isFinite(hudSpeed) ? hudSpeed : 0, rawSpeed);
      if (reportedSpeed > 0.1) {
        speedKmh = reportedSpeed;
      } else if (hasPrevPos && validPos && step > 0.002) {
        speedKmh = Math.min(180, (frameDist / step) * 3.6);
      }
    }

    for (let i = 0; i < runtimeSites.length; i++) {
      const site = runtimeSites[i];
      if (site.cooldown > 0) site.cooldown = Math.max(0, site.cooldown - step);

      if (site.flashTimer > 0) {
        site.flashTimer = Math.max(0, site.flashTimer - step);
        const t = site.flashTimer / 0.72;
        const strobe = Math.sin(t * Math.PI * 5) > 0 ? 1.0 : 0.7;
        site.flashMat.color.setHex(t > 0.45 ? 0xffffff : 0xccf73a);
        site.flashMat.opacity = 0.55 + 0.45 * strobe * t;
      } else {
        site.flashMat.color.setHex(0xccf73a);
        site.flashMat.opacity = 0.56 + 0.18 * Math.sin(pulsePhase + i * 1.1);
      }

      if (!validPos) continue;
      const dx = px - site.x;
      const dz = pz - site.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 90 * 90 && !site.elevationRefined) {
        refineNearbyElevation(site);
      }
      if (!isVehicleMode || site.cooldown > 0 || distSq > 40 * 40) continue;
      if (Math.abs(py - site.y) > 4.2) continue;

      const lat = Math.abs(dx * site.rightX + dz * site.rightZ);
      if (lat > site.halfSpan - 0.35) continue;

      const dNow = dx * site.dirX + dz * site.dirZ;
      const dPrev = hasPrevPos
        ? (prevX - site.x) * site.dirX + (prevZ - site.z) * site.dirZ
        : dNow;

      const crossedPlane =
        (dPrev <= 0 && dNow >= 0) ||
        (dPrev >= 0 && dNow <= 0) ||
        (Math.abs(dNow) <= 2.2 && Math.abs(dPrev) > 2.2);

      if (crossedPlane && speedKmh >= TRIGGER_MIN_KMH) {
        triggerGate(site, speedKmh);
      }
    }

    if (validPos) {
      prevX = px;
      prevZ = pz;
      hasPrevPos = true;
    }
  }

  function onTrigger(fn) {
    if (typeof fn !== 'function') return () => {};
    triggerListeners.add(fn);
    return () => triggerListeners.delete(fn);
  }

  function getNearestSite(pos) {
    const px = Number(pos?.x);
    const pz = Number(pos?.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
    let best = null;
    let bestDist = Infinity;
    for (const s of runtimeSites) {
      const dx = s.x - px;
      const dz = s.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < bestDist) {
        bestDist = dist;
        best = {
          site: {
            id: s.id,
            name: s.name,
            subLabel: s.subLabel,
            x: s.x,
            y: s.y,
            z: s.z,
            yaw: s.yaw,
            halfSpan: s.halfSpan,
            starTargets: s.starTargets,
          },
          dist,
          dx,
          dz,
        };
      }
    }
    return best;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    triggerListeners.clear();
    obstacleGrid?.removeDynamicSource?.('speed-trap-pillars');
    for (const cid of registeredCircleIds) {
      collision?.removeDynamicCircle?.(cid);
    }
    registeredCircleIds.length = 0;

    for (const site of runtimeSites) {
      site.flashMat?.dispose?.();
    }
    safeDisposeInstance(group);
    if (group.parent) group.parent.remove(group);
    if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl);
    if (flashRingEl && flashRingEl.parentNode) flashRingEl.parentNode.removeChild(flashRingEl);
    if (chainPillEl && chainPillEl.parentNode) chainPillEl.parentNode.removeChild(chainPillEl);
    bannerEl = null;
    flashRingEl = null;
    chainPillEl = null;
    secondsEl = null;
  }

  function getChainState() {
    const ns = chainNextSite?.site || null;
    return {
      chainCount,
      chainTimerSec: Number(chainTimerSec.toFixed(1)),
      visitedIds: [...visitedChainIds],
      nextSite: ns
        ? {
            id: ns.id,
            name: ns.name,
            tierIndex: ns.tierIndex,
            tierLabel: ns.tierLabel,
            x: ns.x,
            y: ns.y,
            z: ns.z,
            starTargets: ns.starTargets,
            dist: chainNextSite.dist,
          }
        : null,
    };
  }

  return {
    group,
    cooldownSec: GATE_COOLDOWN_SEC,
    sites: runtimeSites.map((s) => ({
      id: s.id,
      name: s.name,
      subLabel: s.subLabel,
      tierIndex: s.tierIndex,
      tierLabel: s.tierLabel,
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      halfSpan: s.halfSpan,
      starTargets: s.starTargets,
    })),
    getChainState,
    update,
    onTrigger,
    getNearestSite,
    setLeaderboardClient(client) {
      lbClient = client || null;
    },
    dispose,
  };
}
