import * as THREE from 'three';
import { addDroneFittings, rotorBlades } from './DroneFittings.js';
import { enamel } from '../player/VehicleFinish.js';
import { outingLabel } from './OutingLabels.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { DRONES_CATALOG, DRONE_PHOTO_MISSIONS } from './EconomyCatalog.js';
import { createLiveStudioViewport } from '../ui/LiveStudioViewport.js';
import {
  buildMergedByMaterial,
  getOrCreateCached,
  markShared,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 工业级伴飞航拍无人机、零卡死自由航拍与 3D 无人机展厅（AerialDroneSystem.js）
 *
 * 严格遵循 docs/MULTIPLAYER_ASSET_SPEC.md、docs/UI_DESIGN_SPEC.md 与 .agents/rules/collision-contract.md：
 * - 2 款工业级精雕航拍机（2,500–4,200 tris，共享原型缓存，0 动态光源，4 轴独立正反旋翼）：
 *   1) 灵眸 Mini（¥6,800 · 60m 限高）：空气动力学云白折臂机身 + 碳灰散热底腹 + 4 格智能电池 + 双目避障 + 三轴云台相机
 *   2) 龙城御影 Pro（¥18,800 · 140m 限高）：曜石碳管影院骨架 + 双电池仓 + 3/4 气动桨叶保护罩 + 哈苏风双摄云台 + GPS 蘑菇天线 + 碳纤起落架
 * - 全部 3D 网格显式标记 obstacle = false; // collision-allow-passthrough: aerial drone
 * - 零卡死 / 零指针锁冲突操控体系：
 *   · 进出航拍自动解指针锁 + pointerlockchange 防锁死守护 + 捕获阶段 keydown 拦截全部底层快捷键与 Esc 暂停冲突
 *   · 纯窗口 pointerdown/pointermove/pointerup/pointercancel 左/右键拖拽云台 + 滚轮变焦 + blur/visibilitychange 自动清空按键
 *   · exitAerialMode 采用 try...finally 无条件恢复 player.setInputLocked(false) / cameraOverride / FOV / 滤镜
 * - 拍照(P) 强联动无人机展厅：未拥有无人机按 P 弹出 Live 3D 旋转「无人机航拍展厅」，购买后一键起飞！
 * - 严格零系统 Emoji，Anime Neo-Pop UI 规范（var(--lz-*) + 20x20 线性 SVG）
 */

export const DEFAULT_DRONE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'drone_mini',
    aliases: Object.freeze(['mini', 'lingmou_mini']),
    name: DRONES_CATALOG[0]?.name || '灵眸 Mini 航拍机',
    shortName: DRONES_CATALOG[0]?.shortLabel || '灵眸 Mini',
    price: DRONES_CATALOG[0]?.price ?? 6800,
    maxAltitude: DRONES_CATALOG[0]?.maxAltitudeM ?? 60,
    maxRange: DRONES_CATALOG[0]?.maxRangeM ?? 130,
    maxSpeed: 24,
    tagline: DRONES_CATALOG[0]?.desc || '轻巧云白折叠四旋翼，解锁 60m 城市低空自由航拍与高清柳州明信片直出',
    specs: Object.freeze(['最高升限 60m', '图传半径 130m', '三轴增稳云台', '5 档日漫滤镜']),
    accentHex: '#ccf73a',
  }),
  Object.freeze({
    id: 'drone_pro',
    aliases: Object.freeze(['pro', 'longcheng_pro', 'yuying_pro']),
    name: DRONES_CATALOG[1]?.name || '龙城御影 Pro 航拍机',
    shortName: DRONES_CATALOG[1]?.shortLabel || '御影 Pro',
    price: DRONES_CATALOG[1]?.price ?? 18800,
    maxAltitude: DRONES_CATALOG[1]?.maxAltitudeM ?? 140,
    maxRange: DRONES_CATALOG[1]?.maxRangeM ?? 320,
    maxSpeed: 38,
    tagline: DRONES_CATALOG[1]?.desc || '曜石碳纤双摄电影旗舰，解锁 140m 俯瞰九桥与百里柳江全景大片',
    specs: Object.freeze(['最高升限 140m', '图传半径 320m', '广角+长焦双摄', '全向桨叶护罩']),
    accentHex: '#f59e0b',
  }),
]);

export const AERIAL_FILTERS = Object.freeze([
  Object.freeze({ id: 'original', label: '原彩晴空', css: 'none' }),
  Object.freeze({ id: 'anime_pop', label: '日漫青柠', css: 'saturate(1.28) contrast(1.07) brightness(1.03)' }),
  Object.freeze({ id: 'golden_sunset', label: '江畔落日', css: 'sepia(0.24) saturate(1.25) contrast(1.05) hue-rotate(-8deg)' }),
  Object.freeze({ id: 'ink_jade', label: '青绿胶片', css: 'contrast(1.08) saturate(0.92) hue-rotate(8deg) brightness(0.99)' }),
  Object.freeze({ id: 'night_neon', label: '龙城蓝调', css: 'contrast(1.16) saturate(1.32) hue-rotate(-14deg) brightness(0.96)' }),
]);

/**
 * 评估无人机当前 3D 构图与 8 大百里柳江航拍任务的匹配度（纯数学，可用于实时取景框与自动化单测）
 * @param {{ x:number, y:number, z:number }} pos
 * @param {{ x:number, y:number, z:number }} fwd - 归一化相机前向向量
 * @param {number} altitude - 相对地面高度 (m)
 * @param {Array} missions
 * @param {Set<string>|Array<string>} completedIds
 */
export function evaluateDroneMissionFraming(pos, fwd, altitude, missions = DRONE_PHOTO_MISSIONS, completedIds = null) {
  const list = Array.isArray(missions) && missions.length > 0 ? missions : DRONE_PHOTO_MISSIONS;
  const doneSet = completedIds instanceof Set ? completedIds : new Set(Array.isArray(completedIds) ? completedIds : []);
  const fx = Number(fwd?.x) || 0;
  const fy = Number(fwd?.y) || 0;
  const fz = Number(fwd?.z) || 1;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  const nfx = fx / fLen;
  const nfy = fy / fLen;
  const nfz = fz / fLen;
  const cx = Number(pos?.x) || 0;
  const cy = Number(pos?.y) || 0;
  const cz = Number(pos?.z) || 0;
  const alt = Math.max(0, Number(altitude) || 0);

  let best = null;
  let nearestUnfinished = null;
  let nearestUnfinishedDist = Infinity;

  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m) continue;
    const dx = m.x - cx;
    const dz = m.z - cz;
    const dist = Math.hypot(dx, dz);
    const done = doneSet.has(m.id);
    if (!done && dist < nearestUnfinishedDist) {
      nearestUnfinishedDist = dist;
      nearestUnfinished = { mission: m, dist };
    }

    const rangeCap = Math.max(m.radiusM || 90, 90) * 1.45;
    if (dist > rangeCap * 1.35) continue;

    const targetY = m.id === 'drone_diwang' ? 82 : 12;
    const dy = targetY - cy;
    const d3 = Math.hypot(dx, dy, dz) || 1;
    const dot = (nfx * dx + nfy * dy + nfz * dz) / d3;

    // 1. 取景对准分 (0..45)
    const aimNorm = THREE.MathUtils.clamp((dot - 0.52) / (0.94 - 0.52), 0, 1);
    const aimScore = aimNorm * 45;

    // 2. 航拍距位分 (0..30)
    const idealMax = (m.radiusM || 90) * 1.15;
    let distNorm = 0;
    if (dist >= 16 && dist <= idealMax) {
      distNorm = 1;
    } else if (dist < 16) {
      distNorm = THREE.MathUtils.clamp(dist / 16, 0.45, 1);
    } else if (dist <= rangeCap) {
      distNorm = THREE.MathUtils.clamp(1 - (dist - idealMax) / Math.max(1, rangeCap - idealMax), 0, 1);
    }
    const distScore = distNorm * 30;

    // 3. 航高构图分 (0..25)
    const minAlt = Number(m.minAlt) || 18;
    const maxAlt = Number(m.maxAlt) || 95;
    let altNorm = 0;
    if (alt >= minAlt && alt <= maxAlt) {
      altNorm = 1;
    } else {
      const gap = alt < minAlt ? minAlt - alt : alt - maxAlt;
      altNorm = THREE.MathUtils.clamp(1 - gap / 24, 0, 1);
    }
    const altScore = altNorm * 25;

    const score = Math.round(aimScore + distScore + altScore);
    const inFrame = score >= 60 && dot >= 0.64 && dist <= rangeCap;
    const cand = {
      mission: m,
      score,
      inFrame,
      completed: done,
      dist: Math.round(dist),
      dot: Number(dot.toFixed(3)),
      aimOk: dot >= 0.64,
      distOk: dist <= rangeCap,
      altOk: alt >= minAlt - 4 && alt <= maxAlt + 6,
    };
    if (!best || (cand.inFrame && !best.inFrame) || (cand.inFrame === best.inFrame && cand.score > best.score)) {
      best = cand;
    }
  }

  return {
    best,
    nearestUnfinished,
    completedCount: doneSet.size,
    totalCount: list.length,
  };
}

const FALLBACK_PHOTOS_KEY = 'lz_saved_photos_v1';
const STYLE_ID = 'lz-aerial-drone-style';

// 飞行模式下在捕获阶段全量吞掉的底层游戏热键，杜绝误开菜单/车库/生活中心或卡死
const FLIGHT_BLOCKED_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyC',
  'Space', 'ShiftLeft', 'ShiftRight',
  'BracketLeft', 'BracketRight', 'Enter', 'Escape',
  'KeyP', 'KeyU', 'KeyB', 'KeyF', 'KeyJ', 'KeyG', 'KeyZ',
  'KeyK', 'KeyM', 'KeyO', 'KeyV', 'KeyT', 'KeyY', 'Tab',
]);

const FLIGHT_MOVE_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyC',
  'Space', 'ShiftLeft', 'ShiftRight',
]);

const ICON = Object.freeze({
  drone: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="4.5" cy="5.5" r="2.2"/><circle cx="15.5" cy="5.5" r="2.2"/><circle cx="4.5" cy="14.5" r="2.2"/><circle cx="15.5" cy="14.5" r="2.2"/><path d="M6.2 7.2l2.3 2.3M13.8 7.2l-2.3 2.3M6.2 12.8l2.3-2.3M13.8 12.8l-2.3-2.3"/><rect x="8.1" y="8.1" width="3.8" height="3.8" rx="1"/></svg>`,
  camera: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.2A1.8 1.8 0 0 1 4.8 5.4h1.7l1.1-1.6h4.8l1.1 1.6h1.7A1.8 1.8 0 0 1 17 7.2v7.6a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 14.8V7.2z"/><circle cx="10" cy="10.8" r="2.8"/></svg>`,
  download: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5v9.2"/><path d="M6.4 9.6L10 13.2l3.6-3.6"/><path d="M3.8 15.8h12.4"/></svg>`,
  frame: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="14" height="12" rx="2"/><circle cx="7.4" cy="8.2" r="1.3"/><path d="M3.8 14.2l3.8-3.6 2.8 2.6 2.4-2.1 3.4 3.1"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5.2 5.2l9.6 9.6M14.8 5.2l-9.6 9.6"/></svg>`,
  filter: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="6.8" r="3.4"/><circle cx="7.2" cy="12.6" r="3.4"/><circle cx="12.8" cy="12.6" r="3.4"/></svg>`,
  home: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 9.4L10 3.8l6.8 5.6"/><path d="M5.2 8.2v7.8h9.6V8.2"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.4 7.2L10 10.2l2.6-3M10 10.2v4.6M7.6 11.4h4.8M7.6 13.4h4.8"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.4l3.8 3.8 7.8-8"/></svg>`,
  takeoff: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.8V4.2"/><path d="M5.6 8.6L10 4.2l4.4 4.4"/><path d="M4.2 16.4h11.6"/></svg>`,
  rotate: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10a6.5 6.5 0 1 1 1.6 4.3"/><path d="M3.2 14.5v-3.6h3.6"/></svg>`,
  up: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15V5"/><path d="M5.5 9.5L10 5l4.5 4.5"/></svg>`,
  down: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5v10"/><path d="M5.5 10.5L10 15l4.5-4.5"/></svg>`,
  boost: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.6L4.8 11h4.8l-1 6.4 6.6-8.4h-4.8l.8-6.4z"/></svg>`,
  plus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 5v10M5 10h10"/></svg>`,
  minus: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 10h10"/></svg>`,
});

const CSS = `
#lz-drone-hud {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-photo, 42);
  pointer-events: none;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  user-select: none;
}
#lz-drone-hud[hidden] { display: none !important; }
.ad-corner {
  position: fixed;
  width: 26px;
  height: 26px;
  border-color: var(--lz-lime, #ccf73a);
  border-style: solid;
  border-width: 0;
  filter: drop-shadow(1px 1px 0 #14181f);
}
.ad-corner.tl { top: 20px; left: 20px; border-top-width: 3px; border-left-width: 3px; }
.ad-corner.tr { top: 20px; right: 20px; border-top-width: 3px; border-right-width: 3px; }
.ad-corner.bl { bottom: 112px; left: 20px; border-bottom-width: 3px; border-left-width: 3px; }
.ad-corner.br { bottom: 112px; right: 20px; border-bottom-width: 3px; border-right-width: 3px; }
.ad-reticle {
  position: fixed;
  top: 50%;
  left: 50%;
  width: 30px;
  height: 30px;
  transform: translate(-50%, -50%);
  opacity: 0.72;
}
.ad-reticle::before, .ad-reticle::after {
  content: "";
  position: absolute;
  background: var(--lz-white, #ffffff);
  box-shadow: 0 0 0 1px var(--lz-ink, #14181f);
}
.ad-reticle::before { left: 14px; top: 3px; width: 2px; height: 24px; }
.ad-reticle::after { top: 14px; left: 3px; height: 2px; width: 24px; }

.ad-top-pill {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 var(--lz-ink, #14181f);
  font-size: 12px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  max-width: calc(100vw - 32px);
  white-space: nowrap;
}
.ad-live-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font-weight: 900;
}
.ad-live-tag svg { width: 14px; height: 14px; }
.ad-sep { width: 1.5px; height: 14px; background: var(--lz-border-soft, #cbd5e1); }
.ad-stat-muted { color: var(--lz-sub, #5b6675); font-weight: 700; }

.ad-mission-card {
  position: fixed;
  top: 70px;
  right: 22px;
  pointer-events: auto;
  width: min(268px, calc(100vw - 32px));
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}
.ad-mission-card.is-ready {
  background: #f7ffe0;
  border-color: var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-lime, #ccf73a);
}
.ad-mission-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: .04em;
  color: var(--lz-sub, #5b6675);
}
.ad-mission-count {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font-size: 11px;
  font-weight: 900;
}
.ad-mission-title {
  font-size: 13.5px;
  font-weight: 900;
  color: var(--lz-ink, #14181f);
}
.ad-mission-sub {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
  line-height: 1.4;
}
.ad-mission-score-bar {
  height: 5px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  border: 1px solid rgba(20, 24, 31, 0.25);
}
.ad-mission-score-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #38bdf8 0%, #00b894 55%, #ccf73a 100%);
  transition: width .12s linear;
}
.ad-mission-card.is-ready .ad-mission-sub {
  color: #0c6b58;
  font-weight: 900;
}

.ad-bottom-dock {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  max-width: calc(100vw - 24px);
}
.ad-filter-bar {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 12px;
  background: var(--lz-bg, #f4f6f9);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.18);
  flex-wrap: wrap;
  justify-content: center;
}
.ad-filter-ico { display: grid; place-items: center; color: var(--lz-sub, #5b6675); padding: 0 3px; }
.ad-filter-ico svg { width: 15px; height: 15px; }
.ad-filter-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--lz-sub, #5b6675);
  background: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-border-soft, #cbd5e1);
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}
.ad-filter-btn:hover { color: var(--lz-ink, #14181f); border-color: var(--lz-ink, #14181f); }
.ad-filter-btn.is-active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border-color: var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
}

.ad-ctrl-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 13px;
  border-radius: 14px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
  flex-wrap: wrap;
  justify-content: center;
}
.ad-legend-bar {
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-white, #ffffff);
  border: 1.5px solid var(--lz-ink, #14181f);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.01em;
  text-align: center;
}
.ad-legend-bar strong { color: var(--lz-lime, #ccf73a); font-weight: 900; }
.ad-act-btn {
  padding: 7px 14px;
  font-size: 12.5px;
}
.ad-act-btn svg { width: 15px; height: 15px; }

/* Mobile Touch Flight Overlay (hidden on Desktop, shown only on touch clients) */
.ad-touch-stage {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: auto;
  touch-action: none;
}
.ad-touch-stick {
  display: none;
  position: fixed;
  left: max(12px, env(safe-area-inset-left, 0px));
  bottom: max(12px, env(safe-area-inset-bottom, 0px));
  z-index: 2;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  pointer-events: auto;
  touch-action: none;
  place-items: center;
  background: rgba(255, 255, 255, 0.8);
  border: 2.5px solid var(--lz-ink, #14181f);
  box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.24);
}
.ad-touch-stick.is-active {
  background: rgba(247, 254, 224, 0.94);
  box-shadow: 0 0 0 3px var(--lz-lime, #ccf73a), 3px 3px 0 var(--lz-ink, #14181f);
}
.ad-touch-stick-ring {
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  border: 1.5px dashed rgba(20, 24, 31, 0.28);
  pointer-events: none;
}
.ad-touch-stick-lbl {
  position: absolute;
  top: -10px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1.5px 6px;
  border-radius: 6px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 9px/1.1 var(--font-ui);
  white-space: nowrap;
  pointer-events: none;
}
.ad-touch-knob {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--lz-white, #ffffff);
  border: 2.5px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 var(--lz-ink, #14181f);
  display: grid;
  place-items: center;
  pointer-events: none;
  will-change: transform;
}
.ad-touch-knob::after {
  content: "";
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--lz-ink, #14181f);
}
.ad-touch-stick.is-active .ad-touch-knob {
  background: var(--lz-lime, #ccf73a);
}
.ad-touch-right {
  display: none;
  position: fixed;
  right: max(12px, env(safe-area-inset-right, 0px));
  bottom: max(12px, env(safe-area-inset-bottom, 0px));
  z-index: 2;
  pointer-events: auto;
  touch-action: none;
  flex-direction: column;
  gap: 6px;
  align-items: flex-end;
}
.ad-touch-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ad-tbtn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  touch-action: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 54px;
  height: 40px;
  padding: 0 9px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2.5px 2.5px 0 rgba(20, 24, 31, 0.24);
  font: 900 11px/1 var(--font-ui);
  white-space: nowrap;
}
.ad-tbtn svg { width: 14px; height: 14px; flex: none; display: block; }
.ad-tbtn.is-compact { min-width: 38px; height: 34px; padding: 0 7px; font-size: 10.5px; }
.ad-tbtn.is-pressed,
.ad-tbtn:active {
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  transform: translate(1.5px, 1.5px);
  box-shadow: 1px 1px 0 var(--lz-ink, #14181f);
}

body.lz-touch-active .ad-touch-stage { display: block; }
body.lz-touch-active .ad-touch-stick { display: grid; }
body.lz-touch-active .ad-touch-right { display: flex; }
body.lz-touch-active .ad-legend-bar,
body.lz-touch-active .ad-kbd-hint { display: none !important; }
body.lz-touch-active .ad-top-pill {
  top: max(6px, env(safe-area-inset-top, 0px));
  z-index: 3;
  gap: 6px;
  padding: 4px 10px;
  font-size: 10.5px;
  max-width: calc(100vw - 16px);
  overflow: hidden;
}
body.lz-touch-active .ad-mission-card { z-index: 3; }
body.lz-touch-active .ad-bottom-dock { z-index: 3; }

@media (hover: none) and (pointer: coarse) {
  .ad-touch-stage { display: block; }
  .ad-touch-stick { display: grid; }
  .ad-touch-right { display: flex; }
  .ad-legend-bar,
  .ad-kbd-hint { display: none !important; }
}

@media (max-height: 520px) {
  .ad-corner { width: 16px; height: 16px; }
  .ad-corner.tl, .ad-corner.tr { top: 8px; }
  .ad-corner.bl, .ad-corner.br { bottom: 84px; }
  .ad-top-pill {
    top: max(6px, env(safe-area-inset-top, 0px));
    padding: 4px 10px;
    gap: 6px;
    font-size: 10.5px;
  }
  .ad-mission-card {
    top: 40px;
    left: max(12px, env(safe-area-inset-left, 0px));
    right: auto;
    width: min(214px, 34vw);
    padding: 6px 9px;
    gap: 3px;
    border-radius: 10px;
  }
  .ad-mission-hd { font-size: 9.5px; }
  .ad-mission-title { font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ad-mission-sub { font-size: 10px; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ad-touch-stick { width: 84px; height: 84px; bottom: max(8px, env(safe-area-inset-bottom, 0px)); }
  .ad-touch-knob { width: 34px; height: 34px; }
  .ad-touch-right { bottom: max(8px, env(safe-area-inset-bottom, 0px)); gap: 5px; }
  .ad-tbtn { min-width: 48px; height: 34px; padding: 0 7px; font-size: 10.5px; border-radius: 9px; }
  .ad-tbtn.is-compact { min-width: 34px; height: 30px; }
  .ad-bottom-dock {
    bottom: max(8px, env(safe-area-inset-bottom, 0px));
    gap: 4px;
    max-width: calc(100vw - 236px);
  }
  .ad-filter-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    justify-content: flex-start;
    max-width: 100%;
    padding: 3px 6px;
    gap: 4px;
    scrollbar-width: none;
  }
  .ad-filter-bar::-webkit-scrollbar { display: none; }
  .ad-filter-btn { padding: 3.5px 7px; font-size: 10.5px; flex: none; }
  .ad-ctrl-row { padding: 4px 8px; gap: 6px; border-radius: 11px; }
  .ad-act-btn { padding: 5px 10px; font-size: 11px; }
  .ad-legend-bar { display: none !important; }
}

@media (max-width: 560px) {
  .ad-top-pill {
    top: max(8px, env(safe-area-inset-top, 0px));
    padding: 4px 9px;
    gap: 5px;
    font-size: 10px;
    max-width: calc(100vw - 14px);
    overflow: hidden;
  }
  .ad-live-tag { padding: 2px 6px; font-size: 10px; }
  .ad-top-pill .ad-hide-narrow { display: none !important; }
  .ad-mission-card {
    top: calc(44px + env(safe-area-inset-top, 0px));
    left: 50%;
    right: auto;
    transform: translateX(-50%);
    width: min(340px, calc(100vw - 24px));
    padding: 7px 10px;
    gap: 4px;
  }
  .ad-mission-title { font-size: 12px; }
  .ad-mission-sub { font-size: 10.5px; }
  .ad-touch-stick { width: 90px; height: 90px; bottom: max(14px, env(safe-area-inset-bottom, 0px)); }
  .ad-touch-right { bottom: max(14px, env(safe-area-inset-bottom, 0px)); }
  .ad-tbtn { min-width: 50px; height: 38px; padding: 0 8px; font-size: 10.5px; }
  .ad-bottom-dock {
    bottom: calc(176px + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 20px);
    gap: 6px;
  }
  .ad-filter-bar {
    flex-wrap: nowrap;
    overflow-x: auto;
    justify-content: flex-start;
    max-width: 100%;
    padding: 4px 6px;
    scrollbar-width: none;
  }
  .ad-filter-bar::-webkit-scrollbar { display: none; }
  .ad-filter-btn { flex: none; padding: 4px 8px; font-size: 11px; }
  .ad-ctrl-row { padding: 6px 10px; gap: 6px; }
  .ad-act-btn { padding: 6px 11px; font-size: 11.5px; }
}

/* Postcard Preview Modal */
#lz-drone-postcard-modal {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-emote, 55);
  display: grid;
  place-items: center;
  padding: 12px;
  overflow-y: auto;
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
}
#lz-drone-postcard-modal[hidden] { display: none !important; }
.ad-pc-card {
  position: relative;
  z-index: 1;
  width: min(820px, calc(100vw - 24px));
  max-height: calc(100dvh - 16px);
  overflow-y: auto;
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ad-pc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex: none;
}
.ad-pc-title {
  font-size: 17px;
  font-weight: 900;
  display: flex;
  align-items: center;
  gap: 8px;
}
.ad-pc-img-wrap {
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 58dvh;
  margin: 0 auto;
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid var(--lz-ink, #14181f);
  background: #0f172a;
  box-shadow: 4px 4px 0 rgba(20, 24, 31, 0.18);
  flex: 0 1 auto;
}
.ad-pc-img-wrap img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.ad-pc-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  flex: none;
}
@media (max-height: 520px) {
  #lz-drone-postcard-modal { padding: 6px; }
  .ad-pc-card { padding: 10px 12px; gap: 7px; max-height: calc(100dvh - 12px); }
  .ad-pc-title { font-size: 14px; }
  .ad-pc-img-wrap { max-height: 44dvh; width: auto; max-width: 100%; }
  .ad-pc-meta { font-size: 11px; }
  .ad-pc-actions .lz-btn { padding: 6px 10px; font-size: 11.5px; }
}
.ad-pc-meta {
  font-size: 12px;
  font-weight: 700;
  color: var(--lz-sub, #5b6675);
  font-variant-numeric: tabular-nums;
}
.ad-pc-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ad-pc-actions svg { width: 15px; height: 15px; }

/* Photo-Gated Drone Showroom Modal */
#lz-drone-shop-modal {
  position: fixed;
  inset: 0;
  z-index: var(--lz-z-modal, 56);
  display: grid;
  place-items: center;
  padding: clamp(10px, 2vh, 22px) clamp(10px, 2.4vw, 28px);
  font-family: var(--font-ui, "DM Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif);
  color: var(--lz-ink, #14181f);
  user-select: none;
}
#lz-drone-shop-modal[hidden] { display: none !important; }
.ad-shop-shell {
  position: relative;
  z-index: 1;
  width: min(940px, 95vw);
  max-height: min(760px, calc(100dvh - 16px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: adShopPop 0.18s var(--lz-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}
@keyframes adShopPop { from { opacity: 0; transform: scale(0.985) translateY(6px); } to { opacity: 1; transform: none; } }
.ad-shop-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 20px;
  background: var(--lz-white, #ffffff);
  border-bottom: 2.5px solid var(--lz-ink, #14181f);
}
.ad-shop-hd-l { display: flex; align-items: center; gap: 11px; min-width: 0; }
.ad-shop-ico {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  flex: none;
  display: grid;
  place-items: center;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2.5px 2.5px 0 var(--lz-ink, #14181f);
}
.ad-shop-ico svg { width: 20px; height: 20px; }
.ad-shop-kicker {
  font: 900 10.5px/1 var(--font-display, var(--font-ui));
  letter-spacing: 0.14em;
  color: var(--lz-sub, #5b6675);
  text-transform: uppercase;
}
.ad-shop-title { margin-top: 2px; font: 900 19px/1.15 var(--font-ui); color: var(--lz-ink, #14181f); }
.ad-shop-hd-r { display: flex; align-items: center; gap: 8px; }
.ad-wallet-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--lz-gold-bg, #fff8e6);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.14);
  font: 900 13px/1 var(--font-ui);
  font-variant-numeric: tabular-nums;
}
.ad-wallet-pill svg { width: 15px; height: 15px; }

.ad-shop-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 16px;
  align-items: stretch;
}
@media (max-width: 760px) and (orientation: portrait) {
  .ad-shop-body { grid-template-columns: 1fr; padding: 12px 14px; gap: 12px; }
  .ad-studio-stage { min-height: 200px; }
}
@media (max-height: 520px) and (orientation: landscape) {
  #lz-drone-shop-modal { padding: 6px 10px; }
  .ad-shop-shell { max-height: calc(100dvh - 12px); }
  .ad-shop-hd { padding: 8px 14px; gap: 8px; }
  .ad-shop-ico { width: 30px; height: 30px; }
  .ad-shop-title { font-size: 15px; }
  .ad-shop-body {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding: 8px 12px;
    gap: 10px;
  }
  .ad-studio-card { padding: 8px; gap: 6px; min-height: 0; }
  .ad-studio-stage { min-height: 0; height: 100%; max-height: calc(100dvh - 134px); aspect-ratio: auto; }
}
.ad-studio-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  background: var(--lz-white, #ffffff);
  border: 2px solid var(--lz-ink, #14181f);
  border-radius: var(--lz-r-lg, 16px);
  box-shadow: var(--lz-shadow-sm, 3px 3px 0 rgba(20, 24, 31, 0.16));
}
.ad-studio-stage {
  position: relative;
  width: 100%;
  min-height: 320px;
  aspect-ratio: 16 / 11;
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid var(--lz-ink, #14181f);
  background: linear-gradient(180deg, #eef3f9 0%, #dce6f2 100%);
}
.ad-studio-stage .lz-live-studio-canvas {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: block;
}
.ad-studio-badge {
  position: absolute;
  left: 10px;
  top: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 900 11px/1.1 var(--font-ui);
  pointer-events: none;
}
.ad-studio-badge svg { width: 13px; height: 13px; }
.ad-studio-hint {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font: 800 11px/1 var(--font-ui);
  pointer-events: none;
}
.ad-studio-hint svg { width: 13px; height: 13px; }
.ad-studio-cams {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.ad-cam-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ad-cam-btn {
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1.6px solid var(--lz-ink, #14181f);
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  font: 800 11.5px/1 var(--font-ui);
  transition: background 0.12s ease;
}
.ad-cam-btn:hover { background: var(--lz-white, #ffffff); }
.ad-cam-btn.is-active { background: var(--lz-lime, #ccf73a); box-shadow: 2px 2px 0 var(--lz-ink, #14181f); }

.ad-shop-right {
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.ad-shop-pitch {
  padding: 10px 13px;
  border-radius: 12px;
  background: var(--lz-lime-soft, #f7fee0);
  border: 2px solid var(--lz-ink, #14181f);
  font: 800 12.5px/1.5 var(--font-ui);
  color: var(--lz-ink, #14181f);
}
.ad-drone-opt {
  text-align: left;
  width: 100%;
  box-sizing: border-box;
  cursor: pointer;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: 2px 2px 0 rgba(20, 24, 31, 0.14);
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;
}
.ad-drone-opt:hover { transform: translateY(-1px); box-shadow: 3px 3px 0 rgba(20, 24, 31, 0.18); }
.ad-drone-opt.is-selected {
  background: var(--lz-lime-soft, #f7fee0);
  box-shadow: 4px 4px 0 var(--lz-ink, #14181f);
}
.ad-drone-opt-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ad-drone-opt-name { font: 900 15px/1.2 var(--font-ui); }
.ad-drone-opt-price {
  padding: 3px 9px;
  border-radius: 6px;
  background: var(--lz-ink, #14181f);
  color: var(--lz-lime, #ccf73a);
  font: 900 14px/1.1 var(--font-display, var(--font-ui));
  font-variant-numeric: tabular-nums;
}
.ad-drone-opt-desc { font: 600 12px/1.45 var(--font-ui); color: var(--lz-sub, #5b6675); }
.ad-drone-specs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ad-shop-cta {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1.5px dashed rgba(20, 24, 31, 0.16);
}
.ad-shop-cta .lz-btn { width: 100%; padding: 11px 16px; font-size: 13.5px; }
.ad-shop-cta .lz-btn svg { width: 16px; height: 16px; }
`;

const _droneProtoCache = new Map();
const _droneMatCache = new Map();

export function normalizeDroneId(rawId) {
  const s = String(rawId || '').trim().toLowerCase();
  if (!s) return '';
  for (const d of DEFAULT_DRONE_CATALOG) {
    if (d.id === s || d.aliases.includes(s)) return d.id;
  }
  return '';
}

export function getDroneDef(rawId) {
  const id = normalizeDroneId(rawId);
  return DEFAULT_DRONE_CATALOG.find((d) => d.id === id) || null;
}

function getSharedDroneMaterials() {
  return getOrCreateCached(_droneMatCache, 'drone_mats_v2_dji', () => {
    const body = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getAnimeToonGradient('crisp3'),
    });
    const glass = new THREE.MeshBasicMaterial({
      color: 0x16385c,
      transparent: true,
      opacity: 0.88,
    });
    const rotorBlur = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const led = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    enamel(body);
    return markShared({ body, glass, rotorBlur, led });
  });
}

/**
 * 构建工业级双叶桨叶 + 旋转运动模糊圆盘（单轴中心位于 0,0,0，供 4 颗电机轴独立高速旋转）
 */
function getCachedRotorHubGeometry(isPro) {
  const key = isPro ? 'drone_rotor_hub_pro_v3' : 'drone_rotor_hub_mini_v3';
  return getOrCreateCached(_droneProtoCache, key, () => {
    const bladeLen = isPro ? 0.145 : 0.108;
    const bladeW = isPro ? 0.023 : 0.017;
    const tipColor = isPro ? 0xf59e0b : 0xccf73a;
    const bladesGeo = markShared(rotorBlades(bladeLen, bladeW, tipColor));
    bladesGeo.name = `DroneBlades_${isPro ? 'pro' : 'mini'}`;

    // 半透明高速旋转光环模糊盘
    const outerR = 0.025 + bladeLen * 0.94;
    const disc = new THREE.RingGeometry(outerR * 0.24, outerR, 14);
    disc.rotateX(-Math.PI * 0.5);
    disc.translate(0, 0.006, 0);
    const blurGeo = markShared(disc);

    return { bladesGeo, blurGeo };
  });
}

const _strutUp = new THREE.Vector3(0, 1, 0);
const _strutA = new THREE.Vector3();
const _strutB = new THREE.Vector3();
const _strutDir = new THREE.Vector3();
const _strutMid = new THREE.Vector3();
const _strutQuat = new THREE.Quaternion();
const _strutMat4 = new THREE.Matrix4();
const _strutScale = new THREE.Vector3(1, 1, 1);

/**
 * 构建工业级 DJI Mavic / Inspire 水准 3D 无人机原型（2,500–4,200 tris，单件 <= 2,500 tris，共享缓存，0 动态光）
 */
function getCachedDronePrototype(droneId) {
  const normId = normalizeDroneId(droneId) || 'drone_mini';
  return getOrCreateCached(_droneProtoCache, `${normId}_dji_v3`, () => {
    const isPro = normId === 'drone_pro';
    const entries = [];

    const addPart = (matKey, geo, pos, color, rot = null, scale = null) => {
      entries.push({
        geo,
        matKey,
        pos,
        rot: rot || undefined,
        scale: scale || undefined,
        color,
        disposeSource: true,
      });
    };
    const addBox = (matKey, w, h, d, x, y, z, col, rot = null) =>
      addPart(matKey, new THREE.BoxGeometry(w, h, d), [x, y, z], col, rot);
    const addCyl = (matKey, rt, rb, h, segs, x, y, z, col, rot = null, openEnded = false) =>
      addPart(matKey, new THREE.CylinderGeometry(rt, rb, h, segs, 1, openEnded), [x, y, z], col, rot);
    const addSph = (matKey, r, ws, hs, x, y, z, col, scale = null) =>
      addPart(matKey, new THREE.SphereGeometry(r, ws, hs), [x, y, z], col, null, scale);
    const addStrut = (matKey, p1, p2, rTop, rBot, segs, col, openEnded = false) => {
      _strutA.set(p1[0], p1[1], p1[2]);
      _strutB.set(p2[0], p2[1], p2[2]);
      _strutDir.subVectors(_strutB, _strutA);
      const len = _strutDir.length();
      if (len < 1e-4) return;
      _strutDir.divideScalar(len);
      _strutMid.addVectors(_strutA, _strutB).multiplyScalar(0.5);
      _strutQuat.setFromUnitVectors(_strutUp, _strutDir);
      _strutMat4.compose(_strutMid, _strutQuat, _strutScale);
      const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1, openEnded);
      geo.applyMatrix4(_strutMat4);
      entries.push({ geo, matKey, color: col, disposeSource: true });
    };

    if (!isPro) {
      // =====================================================================
      // 1) 灵眸 Mini (DJI Mini 4 Pro / Mavic 工业级流线折叠机身 · ~3,100 tris)
      // =====================================================================
      const shellWhite = 0xf4f6f9;
      const shellSilver = 0xdbe4ef;
      const carbonBelly = 0x242c38;
      const darkInk = 0x14181f;
      const lime = 0xccf73a;
      const copper = 0xd97706;
      const alloy = 0x94a3b8;
      const ledGreen = 0x00e676;
      const ledRed = 0xff3b5c;

      // 空气动力学流线机身侧轮廓 ExtrudeGeometry（沿 X 轴挤出并居中，bevelSegments=1 保锐利工业倒角）
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-0.135, -0.016);
      bodyShape.quadraticCurveTo(-0.145, 0.020, -0.105, 0.036);
      bodyShape.quadraticCurveTo(0.01, 0.048, 0.095, 0.034);
      bodyShape.quadraticCurveTo(0.138, 0.022, 0.142, 0.002);
      bodyShape.quadraticCurveTo(0.132, -0.022, 0.088, -0.026);
      bodyShape.lineTo(-0.095, -0.024);
      bodyShape.quadraticCurveTo(-0.128, -0.024, -0.135, -0.016);

      const mainShellGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: 0.112,
        bevelEnabled: true,
        bevelThickness: 0.017,
        bevelSize: 0.013,
        bevelSegments: 1,
        curveSegments: 5,
      });
      mainShellGeo.center();
      mainShellGeo.rotateY(Math.PI * 0.5); // 令机身长度沿 +Z 朝前
      addPart('body', mainShellGeo, [0, 0.014, 0], shellWhite);

      // 机背青柠流线中脊 + 侧颊进气导流槽
      addBox('body', 0.034, 0.012, 0.195, 0, 0.056, -0.008, lime);
      addBox('body', 0.042, 0.008, 0.205, 0, 0.051, -0.008, darkInk);
      for (const sx of [-1, 1]) {
        addBox('body', 0.012, 0.016, 0.155, sx * 0.072, 0.024, 0.005, shellSilver, [0, 0, sx * 0.22]);
        addBox('body', 0.008, 0.009, 0.115, sx * 0.076, 0.012, 0.015, lime, [0, 0, sx * 0.18]);
      }

      // 碳灰散热底腹 + 5 道散热格栅鳍片 + 下视双目定位传感器
      addBox('body', 0.118, 0.024, 0.225, 0, -0.020, -0.006, carbonBelly);
      for (let i = 0; i < 5; i++) {
        addBox('body', 0.092, 0.006, 0.012, 0, -0.033, -0.065 + i * 0.028, darkInk);
      }
      for (const sx of [-0.024, 0.024]) {
        addCyl('body', 0.012, 0.013, 0.010, 8, sx, -0.034, 0.035, darkInk);
        addCyl('glass', 0.0085, 0.0085, 0.005, 8, sx, -0.039, 0.035, 0x16385c);
      }

      // 尾部插拔式智能电池包 + 卡扣 + 4 颗电量指示灯珠
      addBox('body', 0.096, 0.044, 0.066, 0, 0.008, -0.132, shellSilver);
      addBox('body', 0.074, 0.014, 0.018, 0, 0.032, -0.155, darkInk);
      for (let b = 0; b < 4; b++) {
        addBox('led', 0.010, 0.006, 0.006, -0.024 + b * 0.016, 0.016, -0.167, ledGreen);
      }

      // 前额内凹双目鱼眼避障传感器舱 + 银色镜圈
      addBox('body', 0.114, 0.036, 0.036, 0, 0.028, 0.130, darkInk);
      for (const sx of [-0.036, 0.036]) {
        addCyl('body', 0.0165, 0.018, 0.016, 10, sx, 0.030, 0.145, alloy, [Math.PI * 0.44, sx * 0.24, 0]);
        addSph('glass', 0.0125, 8, 6, sx * 1.03, 0.031, 0.151, 0x16385c);
      }

      // 精密三轴减震云台 + 阳极氧化 L 臂 + 多层镀膜镜头筒
      addBox('body', 0.064, 0.010, 0.056, 0, -0.028, 0.106, darkInk);
      for (const [dx, dz] of [[-0.024, 0.088], [0.024, 0.088], [-0.024, 0.122], [0.024, 0.122]]) {
        addCyl('body', 0.0065, 0.0065, 0.011, 6, dx, -0.035, dz, 0x1e2430);
      }
      // 云台 U/L 型摇臂
      addBox('body', 0.014, 0.048, 0.018, -0.034, -0.056, 0.115, 0x334155);
      addBox('body', 0.042, 0.012, 0.018, -0.014, -0.076, 0.115, 0x334155);
      addCyl('body', 0.014, 0.014, 0.016, 10, -0.036, -0.056, 0.124, alloy, [0, 0, Math.PI * 0.5]);
      // 相机主体与镜头 + 青柠镜圈
      addBox('body', 0.054, 0.044, 0.052, 0, -0.056, 0.128, darkInk);
      addCyl('body', 0.021, 0.022, 0.024, 12, 0, -0.056, 0.158, carbonBelly, [Math.PI * 0.5, 0, 0]);
      addCyl('glass', 0.017, 0.017, 0.008, 12, 0, -0.056, 0.168, 0x16385c, [Math.PI * 0.5, 0, 0]);
      addBox('led', 0.006, 0.006, 0.006, 0.018, -0.042, 0.155, ledRed);

      // 4 根前高后低折臂 + 折叠铰链 + 无刷铜线电机罩 + 航行灯（独立合批到 arms 组，保证单件 <= 1,600 tris）
      const motorSpecs = [
        { x: -0.215, y: 0.038, z: 0.178, rx: -0.068, ry: 0.024, rz: 0.076, isFront: true, dir: 1 },
        { x: 0.215, y: 0.038, z: 0.178, rx: 0.068, ry: 0.024, rz: 0.076, isFront: true, dir: -1 },
        { x: -0.198, y: 0.006, z: -0.168, rx: -0.062, ry: 0.002, rz: -0.078, isFront: false, dir: -1 },
        { x: 0.198, y: 0.006, z: -0.168, rx: 0.062, ry: 0.002, rz: -0.078, isFront: false, dir: 1 },
      ];

      addDroneFittings(entries, motorSpecs, false);
      for (const m of motorSpecs) {
        const vx = m.x - m.rx;
        const vy = m.y - m.ry;
        const vz = m.z - m.rz;
        const len = Math.hypot(vx, vy, vz);
        const yawA = Math.atan2(vx, vz);
        const pitchA = -Math.asin(THREE.MathUtils.clamp(vy / Math.max(0.001, len), -1, 1));

        // 折叠铰链关节
        addCyl('arms', 0.015, 0.016, 0.026, 8, m.rx, m.ry, m.rz, darkInk);
        // 气动截面上臂 + 碳黑加强底梁
        addBox('arms', 0.022, 0.018, len, (m.x + m.rx) * 0.5, (m.y + m.ry) * 0.5, (m.z + m.rz) * 0.5, shellWhite, [pitchA, yawA, 0]);
        addBox('arms', 0.014, 0.010, len * 0.92, (m.x + m.rx) * 0.5, (m.y + m.ry) * 0.5 - 0.009, (m.z + m.rz) * 0.5, carbonBelly, [pitchA, yawA, 0]);

        // 前臂纤细起落支脚
        if (m.isFront) {
          addStrut('arms', [m.x * 0.95, m.y - 0.012, m.z * 0.95], [m.x * 0.98, m.y - 0.098, m.z * 0.98], 0.008, 0.007, 6, shellSilver);
          addBox('arms', 0.018, 0.012, 0.028, m.x * 0.98, m.y - 0.100, m.z * 0.98, darkInk);
        }

        // 无刷电机外壳 + 铜线定子环 + 顶盖散热筋

        // 臂端航行指示灯（MeshBasicMaterial，0 动态光）
        addBox('led', 0.016, 0.009, 0.016, m.x, m.y - 0.014, m.z, m.isFront ? ledGreen : ledRed);
      }

      const merged = buildMergedByMaterial(entries);
      for (const geo of merged.values()) markShared(geo);
      return {
        bodyGeo: merged.get('body'),
        armsGeo: merged.get('arms'),
        glassGeo: merged.get('glass'),
        ledGeo: merged.get('led'),
        motorHubs: motorSpecs.map((m) => ({ x: m.x, y: m.y + 0.030, z: m.z, dir: m.dir })),
        isPro: false,
      };
    }

    // =====================================================================
    // 2) 龙城御影 Pro (DJI Inspire 3 / 影院级碳纤双摄旗舰 · ~3,850 tris)
    // =====================================================================
    const carbonObsidian = 0x1b212d;
    const gunmetal = 0x2f3a4c;
    const darkInk = 0x11151d;
    const gold = 0xf59e0b;
    const lime = 0xccf73a;
    const copper = 0xd97706;
    const alloy = 0x94a3b8;
    const ledLime = 0xccf73a;
    const ledRed = 0xff3b5c;

    // 影院级折面碳纤主甲板（ExtrudeGeometry bevelSegments=1 锐利多面体倒角）
    const proShape = new THREE.Shape();
    proShape.moveTo(-0.175, -0.018);
    proShape.lineTo(-0.165, 0.032);
    proShape.lineTo(-0.075, 0.056);
    proShape.lineTo(0.085, 0.052);
    proShape.lineTo(0.168, 0.024);
    proShape.lineTo(0.178, -0.006);
    proShape.lineTo(0.130, -0.028);
    proShape.lineTo(-0.135, -0.028);
    proShape.closePath();

    const proShellGeo = new THREE.ExtrudeGeometry(proShape, {
      depth: 0.148,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.013,
      bevelSegments: 1,
      curveSegments: 6,
    });
    proShellGeo.center();
    proShellGeo.rotateY(Math.PI * 0.5);
    addPart('body', proShellGeo, [0, 0.026, 0], carbonObsidian);

    // 机顶鎏金/青柠装甲条 + 散热百叶 + RTK/GPS 陶瓷蘑菇天线
    addBox('body', 0.044, 0.014, 0.255, 0, 0.076, -0.012, gold);
    addBox('body', 0.020, 0.016, 0.235, 0, 0.079, -0.012, lime);
    for (let i = 0; i < 6; i++) {
      addBox('body', 0.118, 0.007, 0.012, 0, 0.068, -0.105 + i * 0.034, darkInk);
    }
    addCyl('body', 0.008, 0.010, 0.042, 6, 0, 0.098, -0.072, gunmetal, null, true);
    addCyl('body', 0.034, 0.030, 0.018, 10, 0, 0.122, -0.072, 0xf1f5f9);
    addPart('body', new THREE.TorusGeometry(0.032, 0.004, 5, 12), [0, 0.120, -0.072], gold, [Math.PI * 0.5, 0, 0]);

    // 双热插拔尾部影院电池仓 + 双排发光电量条
    for (const sx of [-0.044, 0.044]) {
      addBox('body', 0.068, 0.056, 0.088, sx, 0.016, -0.172, gunmetal);
      addBox('body', 0.054, 0.010, 0.012, sx, 0.046, -0.208, darkInk);
      for (let b = 0; b < 4; b++) {
        addBox('led', 0.008, 0.006, 0.006, sx - 0.018 + b * 0.012, 0.018, -0.218, ledLime);
      }
    }

    // 侧舷流光遥测灯条 + 前视双目避障镜头（0 动态光）
    for (const sx of [-1, 1]) {
      addBox('led', 0.008, 0.009, 0.165, sx * 0.096, 0.026, 0.010, gold);
      addCyl('body', 0.018, 0.020, 0.018, 8, sx * 0.048, 0.032, 0.186, alloy, [Math.PI * 0.46, sx * 0.2, 0]);
      addSph('glass', 0.0135, 8, 6, sx * 0.050, 0.033, 0.194, 0x16385c);
    }

    // 哈苏风悬浮双摄影院云台（4 减震柱 + 双臂摇臂 + 主广角电影镜 + 长焦副镜 + 激光测距）
    addBox('body', 0.098, 0.014, 0.086, 0, -0.022, 0.125, darkInk);
    for (const [dx, dz] of [[-0.036, 0.096], [0.036, 0.096], [-0.036, 0.152], [0.036, 0.152]]) {
      addCyl('body', 0.008, 0.008, 0.015, 6, dx, -0.033, dz, 0x334155);
    }
    addBox('body', 0.098, 0.012, 0.068, 0, -0.044, 0.125, gunmetal);
    for (const sx of [-0.046, 0.046]) {
      addBox('body', 0.014, 0.064, 0.022, sx, -0.078, 0.132, gunmetal);
      addCyl('body', 0.015, 0.015, 0.016, 8, sx * 1.06, -0.086, 0.132, gold, [0, 0, Math.PI * 0.5]);
    }
    addBox('body', 0.078, 0.060, 0.072, 0, -0.084, 0.142, darkInk);
    for (let f = 0; f < 4; f++) {
      addBox('body', 0.066, 0.006, 0.012, 0, -0.104 + f * 0.013, 0.104, alloy);
    }
    // 主广角电影镜（鎏金圈 + 蓝膜光学镜片）
    addCyl('body', 0.026, 0.028, 0.034, 12, -0.014, -0.086, 0.188, gunmetal, [Math.PI * 0.5, 0, 0]);
    addCyl('glass', 0.022, 0.022, 0.008, 10, -0.014, -0.086, 0.203, 0x16385c, [Math.PI * 0.5, 0, 0]);
    // 旁侧长焦定焦镜头 + 激光对焦窗
    addCyl('body', 0.015, 0.016, 0.030, 10, 0.024, -0.078, 0.186, carbonObsidian, [Math.PI * 0.5, 0, 0]);
    addCyl('glass', 0.012, 0.012, 0.006, 8, 0.024, -0.078, 0.199, 0x16385c, [Math.PI * 0.5, 0, 0]);
    addBox('led', 0.014, 0.006, 0.006, 0.024, -0.060, 0.178, ledRed);

    // 碳纤双侧 A 型起落架与防滑阻尼胶套（精确端对端碳管连接）
    for (const sx of [-1, 1]) {
      const gx = sx * 0.132;
      addStrut('body', [sx * 0.076, -0.008, 0.052], [gx, -0.114, 0.078], 0.008, 0.008, 6, darkInk);
      addStrut('body', [sx * 0.076, -0.008, -0.052], [gx, -0.114, -0.078], 0.008, 0.008, 6, darkInk);
      // 水平主碳管滑橇 + 前后金色阻尼帽
      addCyl('body', 0.009, 0.009, 0.295, 8, gx, -0.114, 0, gunmetal, [Math.PI * 0.5, 0, 0]);
      addCyl('body', 0.012, 0.012, 0.026, 6, gx, -0.114, 0.145, gold, [Math.PI * 0.5, 0, 0]);
      addCyl('body', 0.012, 0.012, 0.026, 6, gx, -0.114, -0.145, darkInk, [Math.PI * 0.5, 0, 0]);
    }

    // 4 根碳管机臂 + CNC 管夹 + 大扭矩铜线无刷电机 + 精确外弧 3/4 气动桨叶保护罩（独立合批到 arms 组）
    const proMotors = [
      { x: -0.285, y: 0.044, z: 0.235, rx: -0.088, ry: 0.024, rz: 0.088, isFront: true, dir: 1 },
      { x: 0.285, y: 0.044, z: 0.235, rx: 0.088, ry: 0.024, rz: 0.088, isFront: true, dir: -1 },
      { x: -0.285, y: 0.036, z: -0.235, rx: -0.088, ry: 0.018, rz: -0.088, isFront: false, dir: -1 },
      { x: 0.285, y: 0.036, z: -0.235, rx: 0.088, ry: 0.018, rz: -0.088, isFront: false, dir: 1 },
    ];

    const guardR = 0.168;
    const guardArcLen = Math.PI * 1.44;
    addDroneFittings(entries, proMotors, true);
    for (const m of proMotors) {
      // CNC 机臂管夹
      addBox('arms', 0.032, 0.030, 0.036, m.rx, m.ry, m.rz, gunmetal);
      // 主圆碳纤机臂管 + 下斜拉碳纤支撑杆（端对端精准贴合）
      addStrut('arms', [m.rx, m.ry, m.rz], [m.x, m.y, m.z], 0.013, 0.015, 8, carbonObsidian, true);
      addStrut('arms', [m.rx, m.ry - 0.032, m.rz], [m.x, m.y - 0.008, m.z], 0.0055, 0.0055, 6, alloy, true);


      // 3/4 外弧气动桨叶保护罩：数学精准朝向外侧（缺口严格朝向机心）
      const outAng = Math.atan2(m.z, m.x);
      const guardArc = new THREE.TorusGeometry(guardR, 0.0065, 4, 16, guardArcLen);
      guardArc.rotateX(Math.PI * 0.5);
      guardArc.rotateY(guardArcLen * 0.5 - outAng);
      addPart('arms', guardArc, [m.x, m.y + 0.036, m.z], gunmetal);

      // 3 根精准放射碳撑杆（自电机侧壁连至保护环）
      for (const deltaAng of [-guardArcLen * 0.38, 0, guardArcLen * 0.38]) {
        const phi = outAng + deltaAng;
        addStrut(
          'arms',
          [m.x + Math.cos(phi) * 0.024, m.y + 0.004, m.z + Math.sin(phi) * 0.024],
          [m.x + Math.cos(phi) * guardR, m.y + 0.036, m.z + Math.sin(phi) * guardR],
          0.0042,
          0.0042,
          5,
          darkInk,
          true
        );
      }

      // 电机底部高亮航行灯（0 动态光）
      addCyl('led', 0.014, 0.014, 0.010, 8, m.x, m.y - 0.016, m.z, m.isFront ? ledLime : ledRed);
    }

    const merged = buildMergedByMaterial(entries);
    for (const geo of merged.values()) markShared(geo);
    return {
      bodyGeo: merged.get('body'),
      armsGeo: merged.get('arms'),
      glassGeo: merged.get('glass'),
      ledGeo: merged.get('led'),
      motorHubs: proMotors.map((m) => ({ x: m.x, y: m.y + 0.035, z: m.z, dir: m.dir })),
      isPro: true,
    };
  });
}

/**
 * 工业级 3D 伴飞无人机实例工厂（2,500–4,200 tris, 0 动态光, 4 轴独立正反高速旋转桨叶, 共享缓存）
 */
export function createDroneMeshInstance(droneId = 'drone_mini') {
  const normId = normalizeDroneId(droneId) || 'drone_mini';
  const mats = getSharedDroneMaterials();

  const group = new THREE.Group();
  group.name = `AerialDrone_${normId}`;
  group.userData.droneId = normId;
  group.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  group.userData.walkable = false;

  const bodyMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.body);
  bodyMesh.castShadow = false;
  bodyMesh.receiveShadow = false;
  bodyMesh.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  bodyMesh.userData.walkable = false;

  const armsMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.body);
  armsMesh.castShadow = false;
  armsMesh.receiveShadow = false;
  armsMesh.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  armsMesh.userData.walkable = false;

  const glassMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.glass);
  glassMesh.castShadow = false;
  glassMesh.receiveShadow = false;
  glassMesh.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  glassMesh.userData.walkable = false;
  glassMesh.userData.skipAnimeOutline = true;

  const ledMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.led);
  ledMesh.castShadow = false;
  ledMesh.receiveShadow = false;
  ledMesh.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  ledMesh.userData.walkable = false;
  ledMesh.userData.skipAnimeOutline = true;

  const rotorsGroup = new THREE.Group();
  rotorsGroup.name = 'AerialDrone_RotorHubs';
  rotorsGroup.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  rotorsGroup.userData.walkable = false;

  // Only two draw calls for the four independent rotor pivots. Spinning
  // changes the blade matrices. The circular blur discs stay in place.
  const first = getCachedRotorHubGeometry(normId === 'drone_pro');
  const bladeMesh = new THREE.InstancedMesh(first.bladesGeo, mats.body, 4);
  const blurMesh = new THREE.InstancedMesh(first.blurGeo, mats.rotorBlur, 4);
  bladeMesh.name = 'AerialDrone_RotorBlades';
  blurMesh.name = 'AerialDrone_RotorBlur';
  bladeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (const batch of [bladeMesh, blurMesh]) {
    batch.userData.obstacle = false; // collision-allow-passthrough: drone rotors
    batch.userData.walkable = false;
    batch.userData.skipAnimeOutline = true;
    rotorsGroup.add(batch);
  }
  const rotorHubEntries = [];
  for (let i = 0; i < 4; i++) {
    const hub = new THREE.Group();
    hub.name = `AerialDrone_RotorHub_${i}`;
    hub.userData.obstacle = false; // collision-allow-passthrough: drone pivot
    hub.userData.walkable = false;
    rotorsGroup.add(hub);
    rotorHubEntries.push({ hub, bladeMesh, blurMesh, instanceIndex: i, dir: 1 });
  }

  group.add(bodyMesh, armsMesh, glassMesh, ledMesh, rotorsGroup);

  let currentId = '';
  function setModel(nextId) {
    const n = normalizeDroneId(nextId) || 'drone_mini';
    if (n === currentId) return;
    currentId = n;
    const proto = getCachedDronePrototype(n);
    const rotorProto = getCachedRotorHubGeometry(proto.isPro);

    bodyMesh.geometry = proto.bodyGeo;
    bodyMesh.name = `AerialDrone_Body_${n}`;
    armsMesh.geometry = proto.armsGeo;
    armsMesh.name = `AerialDrone_Arms_${n}`;
    glassMesh.geometry = proto.glassGeo;
    glassMesh.name = `AerialDrone_Glass_${n}`;
    ledMesh.geometry = proto.ledGeo;
    ledMesh.name = `AerialDrone_NavLed_${n}`;
    group.name = `AerialDrone_${n}`;
    group.userData.droneId = n;

    for (let i = 0; i < 4; i++) {
      const m = proto.motorHubs[i];
      const slot = rotorHubEntries[i];
      slot.hub.position.set(m.x, m.y, m.z);
      slot.hub.rotation.y = i * 0.78;
      slot.dir = m.dir;
      slot.hub.updateMatrix();
      bladeMesh.setMatrixAt(i, slot.hub.matrix);
      blurMesh.setMatrixAt(i, slot.hub.matrix);
    }
    bladeMesh.geometry = rotorProto.bladesGeo;
    blurMesh.geometry = rotorProto.blurGeo;
    for (const batch of [bladeMesh, blurMesh]) {
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
      batch.computeBoundingBox();
    }
  }

  setModel(normId);

  function spinRotors(dt, speedRadPerSec = 34) {
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    if (!step) return;
    for (let i = 0; i < rotorHubEntries.length; i++) {
      const slot = rotorHubEntries[i];
      slot.hub.rotation.y = (slot.hub.rotation.y + slot.dir * speedRadPerSec * step) % (Math.PI * 2);
      slot.hub.updateMatrix();
      bladeMesh.setMatrixAt(i, slot.hub.matrix);
    }
    bladeMesh.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    safeDisposeInstance(group, { removeFromParent: true });
  }

  return {
    group,
    bodyMesh,
    armsMesh,
    glassMesh,
    ledMesh,
    rotorMesh: rotorsGroup,
    rotorHubs: rotorHubEntries,
    spinRotors,
    setModel,
    dispose,
  };
}

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function readDroneStateFromStore(progressStore) {
  if (!progressStore) return { owned: [], activeDroneId: '', hidden: false };
  const prof = typeof progressStore.getProfile === 'function' ? progressStore.getProfile() : null;
  const raw =
    (typeof progressStore.getDroneState === 'function' ? progressStore.getDroneState() : null) ||
    prof?.drone ||
    {};
  const owned = Array.isArray(raw.owned) ? raw.owned.map(normalizeDroneId).filter(Boolean) : [];
  let activeDroneId = normalizeDroneId(raw.active || raw.activeId || raw.equipped || raw.activeDroneId || '');
  if (!activeDroneId && owned.length > 0) activeDroneId = owned[owned.length - 1];
  const hidden = Boolean(raw.stowed || raw.hidden);
  return { owned, activeDroneId, hidden };
}

function savePhotoFallback(entry) {
  try {
    const prev = JSON.parse(localStorage.getItem(FALLBACK_PHOTOS_KEY) || '[]');
    const list = Array.isArray(prev) ? prev : [];
    const next = [entry, ...list.filter((p) => p && p.id !== entry.id)].slice(0, 12);
    localStorage.setItem(FALLBACK_PHOTOS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [entry];
  }
}

export function loadSavedPhotosFallback() {
  try {
    const raw = JSON.parse(localStorage.getItem(FALLBACK_PHOTOS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((p) => p && p.dataUrl) : [];
  } catch {
    return [];
  }
}

function formatDateTag(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}.${m}.${day} ${hh}:${mm}`;
}

function formatFileStamp(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${y}${m}${day}-${hh}${mm}${ss}`;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function renderLiuzhouPostcardCanvas(rawDataUrl, meta) {
  const img = await loadImage(rawDataUrl);
  const outW = 1600;
  const outH = 900;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { fullDataUrl: rawDataUrl, thumbDataUrl: rawDataUrl };

  ctx.save();
  if (meta.filterCss && meta.filterCss !== 'none') {
    ctx.filter = meta.filterCss;
  }
  const srcRatio = img.width / Math.max(1, img.height);
  const dstRatio = outW / outH;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (srcRatio > dstRatio) {
    sw = img.height * dstRatio;
    sx = (img.width - sw) * 0.5;
  } else {
    sh = img.width / dstRatio;
    sy = (img.height - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  ctx.restore();

  const barH = 92;
  const grad = ctx.createLinearGradient(0, outH - barH - 48, 0, outH);
  grad.addColorStop(0, 'rgba(20, 24, 31, 0)');
  grad.addColorStop(0.65, 'rgba(20, 24, 31, 0.56)');
  grad.addColorStop(1, 'rgba(20, 24, 31, 0.82)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, outH - barH - 48, outW, barH + 48);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, outW - 44, outH - 44);

  ctx.fillStyle = '#14181f';
  ctx.fillRect(42, 42, 246, 38);
  ctx.fillStyle = '#ccf73a';
  ctx.fillRect(38, 38, 246, 38);
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, 246, 38);
  ctx.fillStyle = '#14181f';
  ctx.font = '900 18px "DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('网上柳州 · 航拍明信片', 52, 57);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px "DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`广西 · 柳州 · ${meta.district || '百里柳江'}`, 44, outH - 54);

  ctx.fillStyle = '#ccf73a';
  ctx.font = '700 16px "Barlow Condensed", "DIN Condensed", "PingFang SC", sans-serif';
  ctx.fillText(
    `ALT ${meta.altitude.toFixed(1)}m   |   COORD (${Math.round(meta.x)}, ${Math.round(meta.z)})   |   ${meta.droneName}   |   ${meta.filterLabel}`,
    44,
    outH - 24
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px "DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`摄影 · ${meta.photographer || '柳州市民'}`, outW - 44, outH - 52);
  ctx.fillStyle = 'rgba(244, 246, 249, 0.82)';
  ctx.font = '700 15px "Barlow Condensed", "PingFang SC", sans-serif';
  ctx.fillText(`${meta.dateLabel}  ·  LIUZHOU ONLINE`, outW - 44, outH - 25);

  const fullDataUrl = canvas.toDataURL('image/png');

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 480;
  thumbCanvas.height = 270;
  const tCtx = thumbCanvas.getContext('2d');
  if (tCtx) {
    tCtx.drawImage(canvas, 0, 0, outW, outH, 0, 0, 480, 270);
  }
  const thumbDataUrl = tCtx ? thumbCanvas.toDataURL('image/jpeg', 0.80) : fullDataUrl;

  return { fullDataUrl, thumbDataUrl };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeExitPointerLock() {
  try {
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      document.exitPointerLock();
    }
  } catch {
    /* ignore */
  }
}

/**
 * 创建伴飞航拍无人机、零卡死高空自由航拍与 3D 无人机展厅系统
 */
export function createAerialDroneSystem({
  scene = null,
  engine = null,
  player = null,
  indoorManager = null,
  progressStore = null,
  mapCtx = null,
  cityPulse = null,
  sound = null,
  onModeChange = null,
  onShopOpenChange = null,
  onPhotoSaved = null,
  onToast = null,
} = {}) {
  ensureStyles();

  const hostScene = scene || engine?.scene || null;
  const rootGroup = new THREE.Group();
  rootGroup.name = 'AerialDroneSystemRoot';
  rootGroup.userData.isDynamicOutlineRoot = true;
  rootGroup.userData.obstacle = false; // collision-allow-passthrough: aerial drone
  rootGroup.userData.walkable = false;
  if (hostScene) hostScene.add(rootGroup);

  let droneMesh = null;
  let activeDroneId = '';
  let ownedDroneIds = [];
  let hiddenByUser = false;
  let aerialActive = false;
  let previewOpen = false;
  let shopOpen = false;
  let shopSelectedId = 'drone_mini';
  let shopCamPreset = 'hero_34';
  let activeFilterId = 'original';
  let disposed = false;

  // Shoulder hover state
  const hoverPos = new THREE.Vector3();
  let hoverInitialized = false;
  let hoverPhase = 0;

  // Free aerial flight state
  const camPos = new THREE.Vector3();
  const camVel = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const anchorPos = new THREE.Vector3();
  let yaw = 0;
  let pitch = -0.22;
  let targetYaw = 0;
  let targetPitch = -0.22;
  let fov = 56;
  let targetFov = 56;
  let savedCamFov = 62;
  let baseGroundY = -2.2;
  let launchCeilingY = 60;
  let launchedFromIndoors = false;
  let dragging = false;
  let activePointerId = null;
  let lastMouseX = 0;
  let lastMouseY = 0;
  const keys = new Set();

  let lastPostcard = null;

  // Showroom Live 3D Studio Viewport（复用主引擎 renderer + 实时四旋翼旋转）
  let shopStudio = null;
  let shopPreviewDrone = null;
  let shopPreviewModelId = '';
  let shopHoverPhase = 0;
  let shopHoverBaseY = 0;

  // ---------- Build Anime Neo-Pop Drone Viewfinder HUD, Postcard Preview & Showroom ----------
  const hudEl = typeof document !== 'undefined' ? document.createElement('div') : null;
  const previewEl = typeof document !== 'undefined' ? document.createElement('div') : null;
  const shopEl = typeof document !== 'undefined' ? document.createElement('div') : null;

  if (hudEl) {
    hudEl.id = 'lz-drone-hud';
    hudEl.hidden = true;
    hudEl.innerHTML = `
      <div class="ad-touch-stage" data-ad-touch-stage aria-hidden="true"></div>
      <i class="ad-corner tl"></i>
      <i class="ad-corner tr"></i>
      <i class="ad-corner bl"></i>
      <i class="ad-corner br"></i>
      <div class="ad-reticle" aria-hidden="true"></div>
      <div class="ad-top-pill">
        <span class="ad-live-tag">${ICON.drone}<span data-ad-model>灵眸 Mini</span></span>
        <span data-ad-alt>ALT 0.0m / 60m</span>
        <span class="ad-sep"></span>
        <span data-ad-dist>DIST 0m</span>
        <span class="ad-sep ad-hide-narrow"></span>
        <span class="ad-stat-muted ad-hide-narrow" data-ad-district>百里柳江</span>
        <span class="ad-sep ad-hide-narrow"></span>
        <span class="ad-stat-muted ad-hide-narrow" data-ad-fov>FOV 56°</span>
      </div>
      <div class="ad-mission-card" data-ad-mission-card>
        <div class="ad-mission-hd">
          <span>百里柳江航拍挑战</span>
          <span class="ad-mission-count" data-ad-mission-count>0/8</span>
        </div>
        <div class="ad-mission-title" data-ad-mission-title>搜寻柳州地标构图…</div>
        <div class="ad-mission-score-bar"><div class="ad-mission-score-fill" data-ad-mission-fill></div></div>
        <div class="ad-mission-sub" data-ad-mission-sub>升空对准 8 大地标，构图 >= 60 分抓拍领奖</div>
      </div>
      <div class="ad-touch-stick" data-ad-stick role="application" aria-label="无人机飞行摇杆">
        <div class="ad-touch-stick-ring"></div>
        <span class="ad-touch-stick-lbl">飞行</span>
        <div class="ad-touch-knob" data-ad-knob></div>
      </div>
      <div class="ad-touch-right" data-ad-touch-right>
        <div class="ad-touch-row">
          <button type="button" class="ad-tbtn is-compact" data-ad-zoom="-5" aria-label="拉近变焦">${ICON.plus}<span>变焦</span></button>
          <button type="button" class="ad-tbtn is-compact" data-ad-zoom="5" aria-label="拉远变焦">${ICON.minus}</button>
        </div>
        <div class="ad-touch-row">
          <button type="button" class="ad-tbtn" data-ad-hold="KeyE" aria-label="上升">${ICON.up}<span>上升</span></button>
          <button type="button" class="ad-tbtn" data-ad-hold="ShiftLeft" aria-label="加速">${ICON.boost}<span>加速</span></button>
        </div>
        <div class="ad-touch-row">
          <button type="button" class="ad-tbtn" data-ad-hold="KeyQ" aria-label="下降">${ICON.down}<span>下降</span></button>
        </div>
      </div>
      <div class="ad-bottom-dock">
        <div class="ad-filter-bar" data-ad-filters>
          <span class="ad-filter-ico" aria-hidden="true">${ICON.filter}</span>
          ${AERIAL_FILTERS.map(
            (f) => `<button type="button" class="ad-filter-btn${f.id === activeFilterId ? ' is-active' : ''}" data-ad-filter="${f.id}">${f.label}</button>`
          ).join('')}
        </div>
        <div class="ad-ctrl-row">
          <button type="button" class="lz-btn lz-btn-primary ad-act-btn" data-ad-snap>
            ${ICON.camera}
            <span>拍明信片<span class="ad-kbd-hint"> (Enter)</span></span>
          </button>
          <button type="button" class="lz-btn lz-btn-danger ad-act-btn" data-ad-exit>
            ${ICON.close}
            <span>安全返航<span class="ad-kbd-hint"> (Esc)</span></span>
          </button>
        </div>
        <div class="ad-legend-bar">
          <strong>左键拖拽</strong>调镜头 · <strong>WASD</strong> 飞行 · <strong>E</strong>上升 / <strong>Q</strong>下降 · <strong>Shift</strong> 加速 · <strong>滚轮</strong>变焦 · <strong>Enter</strong> 拍明信片 · <strong>Esc / P</strong> 安全返航
        </div>
      </div>
    `;
    document.body.appendChild(hudEl);
  }

  if (previewEl) {
    previewEl.id = 'lz-drone-postcard-modal';
    previewEl.hidden = true;
    previewEl.innerHTML = `
      <div class="lz-backdrop" data-ad-pc-close></div>
      <div class="lz-shell ad-pc-card" role="dialog" aria-modal="true" aria-label="柳州航拍明信片">
        <div class="ad-pc-head">
          <div class="ad-pc-title">
            <span class="lz-badge lz-badge-lime">HD POSTCARD</span>
            <span>柳州高空实景明信片</span>
          </div>
          <button type="button" class="lz-close" data-ad-pc-close title="关闭预览">${ICON.close}</button>
        </div>
        <div class="ad-pc-img-wrap">
          <img data-ad-pc-img alt="柳州航拍明信片预览" />
        </div>
        <div class="ad-pc-foot">
          <div class="ad-pc-meta" data-ad-pc-meta></div>
          <div class="ad-pc-actions">
            <button type="button" class="lz-btn lz-btn-ghost" data-ad-pc-download>
              ${ICON.download}
              <span>下载高清 PNG</span>
            </button>
            <button type="button" class="lz-btn lz-btn-primary" data-ad-pc-savewall>
              ${ICON.frame}
              <span>装裱至主宅照片墙</span>
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(previewEl);
  }

  if (shopEl) {
    shopEl.id = 'lz-drone-shop-modal';
    shopEl.hidden = true;
    document.body.appendChild(shopEl);
  }

  const touchStageEl = hudEl?.querySelector('[data-ad-touch-stage]');
  const touchStickEl = hudEl?.querySelector('[data-ad-stick]');
  const touchKnobEl = hudEl?.querySelector('[data-ad-knob]');
  const touchRightEl = hudEl?.querySelector('[data-ad-touch-right]');
  const touchStick = {
    pointerId: null,
    cx: 0,
    cy: 0,
    maxR: 34,
    fwd: 0,
    right: 0,
  };
  const touchHeldPointers = new Map();
  const touchHeldCodes = new Set();
  const gimbalTouches = new Map();
  let gimbalPinchPrevDist = 0;

  function syncTouchHeldCodes() {
    touchHeldCodes.clear();
    for (const info of touchHeldPointers.values()) {
      touchHeldCodes.add(info.code);
    }
  }
  function resetTouchStick() {
    touchStick.pointerId = null;
    touchStick.fwd = 0;
    touchStick.right = 0;
    touchStickEl?.classList.remove('is-active');
    if (touchKnobEl) touchKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
  }
  function updateTouchStickFromClient(clientX, clientY) {
    const dx = clientX - touchStick.cx;
    const dy = clientY - touchStick.cy;
    const dist = Math.hypot(dx, dy);
    const maxR = Math.max(24, touchStick.maxR);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 1e-3 ? dx / dist : 0;
    const ny = dist > 1e-3 ? dy / dist : 0;
    const mag = clamped / maxR;
    if (mag <= 0.14) {
      touchStick.fwd = 0;
      touchStick.right = 0;
    } else {
      const scaled = (mag - 0.14) / 0.86;
      touchStick.right = nx * scaled;
      touchStick.fwd = -ny * scaled;
    }
    if (touchKnobEl) {
      touchKnobEl.style.transform = `translate3d(${(nx * clamped).toFixed(1)}px, ${(ny * clamped).toFixed(1)}px, 0)`;
    }
  }

  const modelEl = hudEl?.querySelector('[data-ad-model]');
  const altEl = hudEl?.querySelector('[data-ad-alt]');
  const distEl = hudEl?.querySelector('[data-ad-dist]');
  const districtEl = hudEl?.querySelector('[data-ad-district]');
  const fovEl = hudEl?.querySelector('[data-ad-fov]');
  const missionCardEl = hudEl?.querySelector('[data-ad-mission-card]');
  const missionCountEl = hudEl?.querySelector('[data-ad-mission-count]');
  const missionTitleEl = hudEl?.querySelector('[data-ad-mission-title]');
  const missionFillEl = hudEl?.querySelector('[data-ad-mission-fill]');
  const missionSubEl = hudEl?.querySelector('[data-ad-mission-sub]');
  const pcImgEl = previewEl?.querySelector('[data-ad-pc-img]');
  const pcMetaEl = previewEl?.querySelector('[data-ad-pc-meta]');
  const pcSaveBtn = previewEl?.querySelector('[data-ad-pc-savewall]');
  const _missionFwdTmp = new THREE.Vector3();
  let lastMissionCheckT = -1;
  let lastMissionHudSig = '';
  let lastFramingResult = null;

  function getCompletedDroneMissionIds() {
    const st = progressStore?.getDroneMissionsState?.();
    if (st && Array.isArray(st.completedIds)) return new Set(st.completedIds);
    if (st && st.completed && typeof st.completed === 'object') return new Set(Object.keys(st.completed));
    return new Set();
  }

  function evaluateCurrentFraming() {
    const x = aerialActive ? camPos.x : (player?.position?.x ?? 0);
    const y = aerialActive ? camPos.y : (player?.position?.y ?? 0);
    const z = aerialActive ? camPos.z : (player?.position?.z ?? 0);
    const alt = Math.max(0, y - sampleGroundY(x, z, baseGroundY));
    const cp = Math.cos(pitch);
    _missionFwdTmp.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    return evaluateDroneMissionFraming(
      { x, y, z },
      _missionFwdTmp,
      alt,
      DRONE_PHOTO_MISSIONS,
      getCompletedDroneMissionIds()
    );
  }

  function refreshMissionHud(force = false) {
    if (!missionCardEl) return;
    const evalRes = evaluateCurrentFraming();
    lastFramingResult = evalRes;
    const best = evalRes.best;
    const near = evalRes.nearestUnfinished;
    const ready = Boolean(best && best.inFrame);
    const countTxt = `${evalRes.completedCount}/${evalRes.totalCount}`;
    let titleTxt = '全部 8 处百里柳江地标已集齐！';
    let subTxt = '可继续自由航拍收藏高清明信片';
    let fillPct = 100;

    if (best && best.score >= 20) {
      const m = best.mission;
      titleTxt = `${m.title}${best.completed ? ' (已完成)' : ` · +¥${m.rewardCoins}`}`;
      fillPct = best.score;
      if (ready) {
        const isTouchUi = typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active');
        subTxt = isTouchUi
          ? `构图 ${best.score} 分 · 绝佳入框！点击「拍明信片」领奖`
          : `构图 ${best.score} 分 · 绝佳入框！按 Enter 抓拍完成任务`;
      } else {
        const hints = [];
        if (!best.altOk) hints.push(`建议航高 ${m.minAlt}-${m.maxAlt}m`);
        if (!best.distOk) hints.push(`距离过远 (${best.dist}m)`);
        if (!best.aimOk) hints.push('镜头对准地标中心');
        subTxt = `构图 ${best.score}/60 分 · ${hints.join(' / ') || '微调视角'}`;
      }
    } else if (near) {
      const nm = near.mission;
      titleTxt = `下一目标：${nm.title} (+¥${nm.rewardCoins})`;
      fillPct = 0;
      subTxt = `距「${nm.district}」约 ${Math.round(near.dist)}m · 建议高度 ${nm.minAlt}-${nm.maxAlt}m`;
    }

    const sig = `${countTxt}|${ready ? 1 : 0}|${titleTxt}|${fillPct}|${subTxt}`;
    if (!force && sig === lastMissionHudSig) return;
    lastMissionHudSig = sig;
    missionCardEl.classList.toggle('is-ready', ready);
    if (missionCountEl) missionCountEl.textContent = countTxt;
    if (missionTitleEl) missionTitleEl.textContent = titleTxt;
    if (missionFillEl) missionFillEl.style.width = `${Math.max(0, Math.min(100, fillPct))}%`;
    if (missionSubEl) missionSubEl.textContent = subTxt;
  }

  function getActiveDroneDef() {
    if (activeDroneId) return getDroneDef(activeDroneId);
    if (ownedDroneIds.length > 0) return getDroneDef(ownedDroneIds[ownedDroneIds.length - 1]);
    return null;
  }

  function hasOwnedDrone() {
    return ownedDroneIds.length > 0 || Boolean(activeDroneId);
  }

  function applyCanvasFilter(filterId) {
    activeFilterId = AERIAL_FILTERS.some((f) => f.id === filterId) ? filterId : 'original';
    const def = AERIAL_FILTERS.find((f) => f.id === activeFilterId) || AERIAL_FILTERS[0];
    const dom = engine?.renderer?.domElement;
    if (dom) {
      dom.style.filter = aerialActive ? (def.css === 'none' ? '' : def.css) : '';
    }
    hudEl?.querySelectorAll('[data-ad-filter]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.adFilter === activeFilterId);
    });
  }

  function sampleGroundY(x, z, fallback = -2.2) {
    if (mapCtx && typeof mapCtx.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    return fallback;
  }

  function ensureDroneMesh() {
    // 无人机仅在主动按 P 启动航拍时出舱运行，日常步行/驾车/待机保持收起隐藏，不常驻跟随玩家
    if (!aerialActive) {
      if (droneMesh) droneMesh.group.visible = false;
      return null;
    }
    const def = getActiveDroneDef();
    if (!def) {
      if (droneMesh) droneMesh.group.visible = false;
      return null;
    }
    if (!droneMesh) {
      droneMesh = createDroneMeshInstance(def.id);
      rootGroup.add(droneMesh.group);
    } else {
      droneMesh.setModel(def.id);
    }
    droneMesh.group.visible = false;
    return droneMesh;
  }

  function syncFromStore() {
    const st = readDroneStateFromStore(progressStore);
    ownedDroneIds = st.owned;
    activeDroneId = st.activeDroneId;
    hiddenByUser = st.hidden;
    ensureDroneMesh();
    if (shopOpen) renderDroneShopModal();
    return getState();
  }

  function setDroneConfig({ droneId = '', hidden = false } = {}) {
    activeDroneId = normalizeDroneId(droneId);
    if (activeDroneId && !ownedDroneIds.includes(activeDroneId)) {
      ownedDroneIds = [...ownedDroneIds, activeDroneId];
    }
    hiddenByUser = Boolean(hidden);
    ensureDroneMesh();
    return getState();
  }

  function getState() {
    const def = getActiveDroneDef();
    return {
      ownedDroneIds: [...ownedDroneIds],
      activeDroneId: def?.id || '',
      droneName: def?.name || '',
      maxAltitude: def?.maxAltitude || 0,
      maxRange: def?.maxRange || 0,
      aerialActive,
      previewOpen,
      shopOpen,
      filterId: activeFilterId,
      hidden: hiddenByUser,
    };
  }

  function closePostcardPreview() {
    previewOpen = false;
    if (previewEl) previewEl.hidden = true;
  }

  function clearTransientInputs() {
    keys.clear();
    dragging = false;
    activePointerId = null;
    gimbalTouches.clear();
    gimbalPinchPrevDist = 0;
    resetTouchStick();
    for (const info of touchHeldPointers.values()) {
      info.el?.classList.remove('is-pressed');
    }
    touchHeldPointers.clear();
    touchHeldCodes.clear();
  }

  const onPointerLockChange = () => {
    if (aerialActive || shopOpen) {
      safeExitPointerLock();
    }
  };

  function enterAerialMode({ forceDroneId = '' } = {}) {
    if (disposed || aerialActive) return aerialActive;
    if (shopOpen) closeDroneShopModal();
    if (forceDroneId) setDroneConfig({ droneId: forceDroneId, hidden: false });
    const def = getActiveDroneDef();
    if (!def) {
      openDroneShopModal();
      return false;
    }

    const pPos = player?.getPosition?.() || player?.position || engine?.camera?.position || { x: 0, y: 0, z: 0 };
    const px = Number(pPos.x ?? pPos[0]) || 0;
    const py = Number(pPos.y ?? pPos[1]) || 0;
    const pz = Number(pPos.z ?? pPos[2]) || 0;
    const pYaw = Number.isFinite(player?.getYaw?.()) ? player.getYaw() : 0;

    launchedFromIndoors = Boolean(indoorManager?.isIndoors?.() || player?.isIndoorLocked);
    anchorPos.set(px, py, pz);
    if (launchedFromIndoors) {
      const zone = indoorManager?.getCurrentZone?.() || null;
      const b = zone?.bounds || null;
      const cx = b && Number.isFinite(b.minX) && Number.isFinite(b.maxX) ? (b.minX + b.maxX) * 0.5 : px;
      const cz = b && Number.isFinite(b.minZ) && Number.isFinite(b.maxZ) ? (b.minZ + b.maxZ) * 0.5 : pz;
      const hx = b && Number.isFinite(b.minX) && Number.isFinite(b.maxX) ? Math.abs(b.maxX - b.minX) * 0.5 : 5.5;
      const hz = b && Number.isFinite(b.minZ) && Number.isFinite(b.maxZ) ? Math.abs(b.maxZ - b.minZ) * 0.5 : 5.5;
      const outDist = Math.max(hx, hz) + 10.5;
      const launchX = cx + Math.sin(pYaw) * outDist;
      const launchZ = cz + Math.cos(pYaw) * outDist;
      baseGroundY = sampleGroundY(launchX, launchZ, Math.min(py, 0));
      camPos.set(launchX, Math.max(py + 3.8, baseGroundY + 6.0), launchZ);
    } else {
      baseGroundY = sampleGroundY(px, pz, py);
      camPos.set(px - Math.sin(pYaw) * 2.8, Math.max(py + 3.4, baseGroundY + 3.4), pz - Math.cos(pYaw) * 2.8);
    }
    launchCeilingY = Math.max(baseGroundY, py) + def.maxAltitude;
    camVel.set(0, 0, 0);
    yaw = pYaw;
    targetYaw = pYaw;
    pitch = -0.18;
    targetPitch = -0.18;
    savedCamFov = Number(engine?.camera?.fov) || 62;
    fov = 56;
    targetFov = 56;
    clearTransientInputs();

    aerialActive = true;
    safeExitPointerLock();
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', onPointerLockChange);
    }
    if (droneMesh) droneMesh.group.visible = false;
    if (hudEl) hudEl.hidden = false;
    if (modelEl) modelEl.textContent = def.name;
    applyCanvasFilter(activeFilterId);

    player?.setCameraOverride?.(true);
    player?.setInputLocked?.(true);
    if (engine) engine._flight = null;
    if (engine?.viewmodelPass) engine.viewmodelPass.enabled = false;
    if (engine?.camera) {
      const cp0 = Math.cos(pitch);
      camLook.set(
        camPos.x + Math.sin(yaw) * cp0 * 12,
        camPos.y + Math.sin(pitch) * 12,
        camPos.z + Math.cos(yaw) * cp0 * 12
      );
      engine.camera.position.copy(camPos);
      engine.camera.lookAt(camLook);
      if (engine.controls?.target) engine.controls.target.copy(camLook);
      engine.invalidateShadows?.();
    }
    if (launchedFromIndoors) sound?.setIndoorMuffle?.(false);
    sound?.playUiClick?.();
    onModeChange?.(true, { droneDef: def });
    onToast?.(`${def.name} 已起飞 · 最高航拍 ${def.maxAltitude}m（左键拖拽调镜头 / WASD 飞行 / Esc 安全返航）`, 3200);
    return true;
  }

  function exitAerialMode({ silent = false } = {}) {
    if (!aerialActive) return false;
    try {
      closePostcardPreview();
      clearTransientInputs();
      const dom = engine?.renderer?.domElement;
      if (dom) dom.style.filter = '';
      if (hudEl) hudEl.hidden = true;
      if (droneMesh) droneMesh.group.visible = false;
      if (engine?.camera && Number.isFinite(savedCamFov)) {
        engine.camera.fov = savedCamFov;
        engine.camera.updateProjectionMatrix();
      }
      if (!silent) {
        sound?.playUiClick?.();
        onToast?.('无人机已安全返航收起', 1800);
      }
    } finally {
      const restoreIndoorMuffle = Boolean(indoorManager?.isIndoors?.() || player?.isIndoorLocked);
      aerialActive = false;
      launchedFromIndoors = false;
      previewOpen = false;
      clearTransientInputs();
      if (typeof document !== 'undefined') {
        document.removeEventListener('pointerlockchange', onPointerLockChange);
      }
      if (hudEl) hudEl.hidden = true;
      if (previewEl) previewEl.hidden = true;
      const dom = engine?.renderer?.domElement;
      if (dom) dom.style.filter = '';
      try { sound?.setIndoorMuffle?.(restoreIndoorMuffle); } catch {}
      try { player?.setCameraOverride?.(false); } catch {}
      try { player?.setInputLocked?.(false); } catch {}
      try { onModeChange?.(false, {}); } catch {}
    }
    return true;
  }

  function toggleAerialMode(opts = {}) {
    if (aerialActive) return exitAerialMode();
    return enterAerialMode(opts);
  }

  // ---------- Photo-Gated 「无人机航拍展厅」 Modal (Live 3D Turntable) ----------
  function disposeShopStudio() {
    if (shopStudio) {
      try { shopStudio.dispose(); } catch {}
      shopStudio = null;
    }
    if (shopPreviewDrone) {
      try { shopPreviewDrone.dispose(); } catch {}
      shopPreviewDrone = null;
    }
    shopPreviewModelId = '';
    shopHoverPhase = 0;
    shopHoverBaseY = 0;
  }

  function mountOrUpdateShopStudio() {
    if (!shopOpen || disposed || !shopEl) return;
    const stageHost = shopEl.querySelector('[data-ad-studio-host]');
    if (!stageHost) return;

    if (!shopStudio) {
      shopStudio = createLiveStudioViewport({
        engine,
        container: stageHost,
        maxWidth: 720,
        maxHeight: 500,
        maxDpr: 1.25,
        fov: 28,
        minZoom: 0.45,
        maxZoom: 2.1,
        darkBackdrop: false,
        backgroundColor: 0xeaf0f7,
        showPedestal: true,
        autoSpin: true,
        autoSpinSpeed: 0.36,
        initialPreset: shopCamPreset,
        minFrameIntervalMs: 28,
        autoStart: true,
        onTick: (dt) => {
          if (!shopPreviewDrone) return;
          shopHoverPhase += dt;
          shopPreviewDrone.spinRotors(dt, 30);
          shopPreviewDrone.group.position.y = shopHoverBaseY + 0.08 + Math.sin(shopHoverPhase * 2.4) * 0.016;
          shopPreviewDrone.group.rotation.x = Math.sin(shopHoverPhase * 1.6) * 0.032;
          shopPreviewDrone.group.rotation.z = Math.cos(shopHoverPhase * 1.3) * 0.028;
        },
      });
    }

    const wantId = normalizeDroneId(shopSelectedId) || 'drone_mini';
    if (!shopPreviewDrone || shopPreviewModelId !== wantId) {
      if (!shopPreviewDrone) {
        shopPreviewDrone = createDroneMeshInstance(wantId);
      } else {
        shopPreviewDrone.setModel(wantId);
      }
      shopPreviewModelId = wantId;
      shopHoverPhase = 0;
      const previewScale = wantId === 'drone_pro' ? 1.55 : 1.75;
      shopStudio.setModel(shopPreviewDrone.group, {
        autoFrame: true,
        ownsModel: false,
        disposePrevious: false,
        sanitize: true,
        groundAlign: true,
        scale: previewScale,
        preset: shopCamPreset,
        immediate: true,
      });
      shopHoverBaseY = shopPreviewDrone.group.position.y;
      shopPreviewDrone.group.position.y = shopHoverBaseY + 0.08;
      shopStudio.requestRender();
    }
  }

  function renderDroneShopModal() {
    if (!shopEl || !shopOpen) return;
    const coins = Number(progressStore?.getCoins?.()) || 0;
    const infinite = Boolean(progressStore?.isInfiniteCoins?.());
    const walletLabel = infinite ? '¥∞' : `¥${coins.toLocaleString()}`;
    const selectedDef = getDroneDef(shopSelectedId) || DEFAULT_DRONE_CATALOG[0];
    const isSelectedOwned = ownedDroneIds.includes(selectedDef.id);
    const affordable = infinite || coins >= selectedDef.price;

    const cardsHtml = DEFAULT_DRONE_CATALOG.map((d) => {
      const sel = d.id === selectedDef.id;
      const owned = ownedDroneIds.includes(d.id);
      const equipped = activeDroneId === d.id;
      return `
        <button type="button" class="ad-drone-opt${sel ? ' is-selected' : ''}" data-ad-shop-select="${d.id}">
          <div class="ad-drone-opt-top">
            <span class="ad-drone-opt-name">${escapeHtml(d.name)}</span>
            ${
              owned
                ? `<span class="lz-badge ${equipped ? 'lz-badge-lime' : 'lz-badge-jade'}">${equipped ? '当前选用' : '已拥有'}</span>`
                : `<span class="ad-drone-opt-price">¥${d.price.toLocaleString()}</span>`
            }
          </div>
          <div class="ad-drone-opt-desc">${escapeHtml(d.tagline)}</div>
          <div class="ad-drone-specs">
            ${d.specs.map((sp) => `<span class="lz-badge">${escapeHtml(sp)}</span>`).join('')}
          </div>
        </button>
      `;
    }).join('');

    let ctaHtml = '';
    if (isSelectedOwned) {
      ctaHtml = `
        <button type="button" class="lz-btn lz-btn-primary" data-ad-shop-takeoff="${selectedDef.id}">
          ${ICON.takeoff}<span>立即放飞「${escapeHtml(selectedDef.shortName)}」航拍</span>
        </button>
      `;
    } else {
      ctaHtml = `
        <button type="button" class="lz-btn lz-btn-primary" data-ad-shop-buy="${selectedDef.id}" ${affordable ? '' : 'disabled'}>
          ${ICON.drone}<span>${affordable ? `购置并立即起飞 · ¥${selectedDef.price.toLocaleString()}` : `柳币不足（需 ¥${selectedDef.price.toLocaleString()}）`}</span>
        </button>
      `;
    }

    const existingStage = shopEl.querySelector('[data-ad-studio-host]');
    if (existingStage && shopEl.querySelector('[data-ad-shop-right]')) {
      const walletEl = shopEl.querySelector('[data-ad-shop-wallet]');
      if (walletEl) walletEl.innerHTML = `${ICON.coin}<span>${escapeHtml(walletLabel)}</span>`;
      const badgeEl = shopEl.querySelector('[data-ad-studio-badge]');
      if (badgeEl) badgeEl.innerHTML = `${ICON.drone}<span>${escapeHtml(selectedDef.name)}</span>`;
      const rightEl = shopEl.querySelector('[data-ad-shop-right]');
      if (rightEl) {
        rightEl.innerHTML = `
          <div class="ad-shop-pitch">购买航拍无人机即可<span class="ad-kbd-hint">按 P </span>随时起飞，解锁全城高空自由航拍与柳州明信片摄影（支持 60m~140m 全景俯瞰与主宅照片墙装裱 · 全房产同步）</div>
          ${cardsHtml}
          <div class="ad-shop-cta">${ctaHtml}</div>
        `;
      }
      shopEl.querySelectorAll('[data-ad-shop-cam]').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-ad-shop-cam') === shopCamPreset);
      });
      mountOrUpdateShopStudio();
      return;
    }

    shopEl.innerHTML = `
      <div class="lz-backdrop" data-ad-shop-close></div>
      <div class="lz-shell ad-shop-shell" role="dialog" aria-modal="true" aria-label="无人机航拍展厅">
        <div class="ad-shop-hd">
          <div class="ad-shop-hd-l">
            <div class="ad-shop-ico">${ICON.drone}</div>
            <div>
              <div class="ad-shop-kicker">AERIAL DRONE SHOWROOM</div>
              <div class="ad-shop-title">无人机航拍展厅</div>
            </div>
          </div>
          <div class="ad-shop-hd-r">
            <div class="ad-wallet-pill" data-ad-shop-wallet>${ICON.coin}<span>${escapeHtml(walletLabel)}</span></div>
            <button type="button" class="lz-close" data-ad-shop-close aria-label="关闭">${ICON.close}</button>
          </div>
        </div>
        <div class="ad-shop-body">
          <div class="ad-studio-card">
            <div class="ad-studio-stage" data-ad-studio-host>
              <span class="ad-studio-badge" data-ad-studio-badge>${ICON.drone}<span>${escapeHtml(selectedDef.name)}</span></span>
              <span class="ad-studio-hint">${ICON.rotate}<span>360° 拖拽鉴赏<span class="ad-kbd-hint"> · 滚轮缩放</span></span></span>
            </div>
            <div class="ad-studio-cams">
              <div class="ad-cam-pills">
                <button type="button" class="ad-cam-btn${shopCamPreset === 'hero_34' ? ' is-active' : ''}" data-ad-shop-cam="hero_34">工业主视角</button>
                <button type="button" class="ad-cam-btn${shopCamPreset === 'closeup' ? ' is-active' : ''}" data-ad-shop-cam="closeup">双目云台特写</button>
                <button type="button" class="ad-cam-btn${shopCamPreset === 'top_angle' ? ' is-active' : ''}" data-ad-shop-cam="top_angle">顶视碳臂结构</button>
              </div>
              <span class="lz-badge lz-badge-jade">实时 3D 四旋翼运转</span>
            </div>
          </div>
          <div class="ad-shop-right" data-ad-shop-right>
            <div class="ad-shop-pitch">购买航拍无人机即可<span class="ad-kbd-hint">按 P </span>随时起飞，解锁全城高空自由航拍与柳州明信片摄影（支持 60m~140m 全景俯瞰与主宅照片墙装裱 · 全房产同步）</div>
            ${cardsHtml}
            <div class="ad-shop-cta">${ctaHtml}</div>
          </div>
        </div>
      </div>
    `;
    mountOrUpdateShopStudio();
  }

  function openDroneShopModal(preferredId = '') {
    if (disposed || !shopEl) return false;
    if (aerialActive) exitAerialMode({ silent: true });
    if (preferredId && normalizeDroneId(preferredId)) {
      shopSelectedId = normalizeDroneId(preferredId);
    } else if (activeDroneId) {
      shopSelectedId = activeDroneId;
    }
    const wasOpen = shopOpen;
    shopOpen = true;
    shopEl.hidden = false;
    safeExitPointerLock();
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', onPointerLockChange);
    }
    renderDroneShopModal();
    if (!wasOpen) {
      player?.setInputLocked?.(true);
      sound?.playUiClick?.();
      onShopOpenChange?.(true);
    }
    return true;
  }

  function closeDroneShopModal() {
    if (!shopOpen) return false;
    try {
      disposeShopStudio();
      if (shopEl) {
        shopEl.hidden = true;
        shopEl.innerHTML = '';
      }
    } finally {
      shopOpen = false;
      if (typeof document !== 'undefined' && !aerialActive) {
        document.removeEventListener('pointerlockchange', onPointerLockChange);
      }
      if (!aerialActive) {
        try { player?.setInputLocked?.(false); } catch {}
      }
      try { onShopOpenChange?.(false); } catch {}
    }
    return true;
  }

  function handleBuyAndTakeoff(droneId) {
    const def = getDroneDef(droneId);
    if (!def) return false;
    if (typeof progressStore?.buyDrone === 'function') {
      const res = progressStore.buyDrone(def.id);
      if (!res?.ok) {
        onToast?.(res?.error || `柳币不足，购置「${def.shortName}」需 ¥${def.price.toLocaleString()}`, 2600);
        return false;
      }
      progressStore.setActiveDrone?.(def.id);
    } else {
      setDroneConfig({ droneId: def.id, hidden: false });
    }
    syncFromStore();
    sound?.playQuestStepDone?.();
    onToast?.(`已购置「${def.name}」！立即起飞探索百里柳江高空视角！`, 3200);
    closeDroneShopModal();
    enterAerialMode({ forceDroneId: def.id });
    return true;
  }

  /**
   * 绑定至右上角「航拍 (P)」与键盘 P 键：
   * - 正在航拍中 → 安全返航
   * - 已拥有无人机 → 立即起飞进入高空航拍
   * - 尚未拥有无人机 → 弹出 3D「无人机航拍展厅」购买弹窗
   */
  function handlePhotoButton() {
    if (disposed) return false;
    if (aerialActive) {
      if (previewOpen) {
        closePostcardPreview();
        return true;
      }
      return exitAerialMode();
    }
    if (shopOpen) {
      return closeDroneShopModal();
    }
    syncFromStore();
    if (hasOwnedDrone()) {
      return enterAerialMode();
    }
    return openDroneShopModal();
  }

  async function capturePostcard() {
    if (disposed) return null;
    const def = getActiveDroneDef() || DEFAULT_DRONE_CATALOG[0];
    const filterDef = AERIAL_FILTERS.find((f) => f.id === activeFilterId) || AERIAL_FILTERS[0];
    const rawUrl = typeof engine?.captureCanvasDataUrl === 'function' ? engine.captureCanvasDataUrl('image/png') : '';
    if (!rawUrl) {
      onToast?.('当前画面暂不可截取，请稍后重试', 2200);
      return null;
    }

    const x = aerialActive ? camPos.x : (player?.position?.x ?? 0);
    const y = aerialActive ? camPos.y : (player?.position?.y ?? 0);
    const z = aerialActive ? camPos.z : (player?.position?.z ?? 0);
    const alt = Math.max(0, y - sampleGroundY(x, z, baseGroundY));
    let district = '百里柳江';
    try {
      const d = outingLabel(x,z) || cityPulse?.getDistrictNameAt?.(x,z);
      if (typeof d === 'string' && d.trim()) district = d.trim();
    } catch {
      /* ignore */
    }
    const photographer =
      progressStore?.getDisplayName?.() ||
      progressStore?.getProfile?.()?.name ||
      '柳州市民';
    const now = Date.now();
    const meta = {
      id: `photo_${now}_${Math.floor(Math.random() * 1000)}`,
      title: `${district} · 高空航拍`,
      district,
      altitude: alt,
      x,
      z,
      droneId: def.id,
      droneName: def.name,
      filterId: filterDef.id,
      filterLabel: filterDef.label,
      filterCss: filterDef.css,
      photographer,
      createdAt: now,
      dateLabel: formatDateTag(now),
    };

    clearTransientInputs();
    sound?.playCameraShutter?.();
    if (!sound?.playCameraShutter) sound?.playUiClick?.();
    const { fullDataUrl, thumbDataUrl } = await renderLiuzhouPostcardCanvas(rawUrl, meta);
    lastPostcard = { id: meta.id, fullDataUrl, thumbDataUrl, meta, savedToWall: false };

    // 8 大百里柳江航拍任务判定：真 3D 构图评分 >= 60 分即触发领奖、每日悬赏进度与自动装裱！
    let missionBanner = '';
    const framing = evaluateCurrentFraming();
    if (framing?.best && framing.best.inFrame) {
      const bm = framing.best.mission;
      const score = framing.best.score;
      const pulseBonus = cityPulse?.getActiveBonusFor?.('drone', { x, z }) || null;
      const pulseMult = Number(pulseBonus?.mult) > 1 ? Number(pulseBonus.mult) : 1;
      let res = null;
      if (typeof progressStore?.completeDroneMission === 'function') {
        res = progressStore.completeDroneMission(bm.id, { score, photoDataUrl: thumbDataUrl });
      }
      const isFirst = res ? Boolean(res.isFirstCompletion ?? res.newlyCompleted ?? (res.rewardCoins > 0)) : !framing.best.completed;
      const awardedCoins = res && Number.isFinite(Number(res.rewardCoins))
        ? Math.round(Number(res.rewardCoins) * pulseMult)
        : isFirst
          ? Math.round((bm.rewardCoins || 200) * pulseMult)
          : 0;
      if (!res && awardedCoins > 0) {
        progressStore?.addCoins?.(awardedCoins, `drone_mission:${bm.id}`);
        progressStore?.addXp?.(bm.rewardXp || 60, `drone_mission:${bm.id}`);
      } else if (res && pulseMult > 1 && Number(res.rewardCoins) > 0) {
        const extraPulse = Math.max(0, awardedCoins - Math.round(Number(res.rewardCoins)));
        if (extraPulse > 0) progressStore?.addCoins?.(extraPulse, `drone_pulse:${bm.id}`);
      }
      progressStore?.recordDailyBountyProgress?.('drone_photo', 1);
      meta.title = `${bm.title} · 构图 ${score} 分`;
      missionBanner = isFirst
        ? `航拍任务达成 · ${bm.title}（${score}分 +¥${awardedCoins}）`
        : `高分重拍 · ${bm.title}（构图 ${score} 分）`;
      saveLastPostcardToPhotoWall({ silent: true });
      sound?.playQuestStepDone?.();
      onToast?.(
        isFirst
          ? `航拍任务达成！「${bm.title}」构图 ${score} 分 · 赏金 +¥${awardedCoins} · 已自动装裱至主宅照片墙（全房产同步）！`
          : `高分重拍「${bm.title}」构图 ${score} 分 · 已收藏至主宅照片墙（全房产同步）！`,
        3800
      );
      refreshMissionHud(true);
    }

    if (previewEl && pcImgEl && pcMetaEl) {
      pcImgEl.src = fullDataUrl;
      pcMetaEl.textContent = missionBanner
        ? `${missionBanner} · 高度 ${meta.altitude.toFixed(1)}m · ${meta.droneName}`
        : `${meta.district} · 高度 ${meta.altitude.toFixed(1)}m · ${meta.droneName} · ${meta.filterLabel}`;
      if (pcSaveBtn) {
        pcSaveBtn.disabled = Boolean(lastPostcard.savedToWall);
        pcSaveBtn.innerHTML = lastPostcard.savedToWall
          ? `${ICON.home}<span>已装裱至主宅照片墙</span>`
          : `${ICON.frame}<span>装裱至主宅照片墙</span>`;
      }
      previewOpen = true;
      previewEl.hidden = false;
    }
    return lastPostcard;
  }

  function downloadLastPostcard() {
    if (!lastPostcard?.fullDataUrl || typeof document === 'undefined') return false;
    const filename = `liuzhou-postcard-${formatFileStamp(lastPostcard.meta.createdAt)}.png`;
    let objectUrl = '';
    try {
      const parts = lastPostcard.fullDataUrl.split(',');
      if (parts.length === 2 && typeof atob === 'function') {
        const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/png';
        const bin = atob(parts[1]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: mime });
        objectUrl = URL.createObjectURL(blob);
      }
    } catch {
      objectUrl = '';
    }
    const a = document.createElement('a');
    a.href = objectUrl || lastPostcard.fullDataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (objectUrl) {
      setTimeout(() => {
        try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ }
      }, 15000);
    }
    sound?.playUiClick?.();
    const isTouchUi = document.body?.classList?.contains('lz-touch-active');
    onToast?.(
      isTouchUi ? '已触发下载高清明信片（若浏览器拦截可长按上方大图保存）' : '高清柳州航拍明信片 PNG 已开始下载',
      2600
    );
    return true;
  }

  function saveLastPostcardToPhotoWall({ silent = false } = {}) {
    if (!lastPostcard?.thumbDataUrl) return false;
    const entry = {
      id: lastPostcard.id,
      title: lastPostcard.meta.title,
      district: lastPostcard.meta.district,
      altitude: Math.round(lastPostcard.meta.altitude * 10) / 10,
      droneId: lastPostcard.meta.droneId,
      filterId: lastPostcard.meta.filterId,
      createdAt: lastPostcard.meta.createdAt,
      dataUrl: lastPostcard.thumbDataUrl,
    };

    if (typeof progressStore?.saveScenicPhoto === 'function') {
      progressStore.saveScenicPhoto({
        id: entry.id,
        title: entry.title,
        district: entry.district,
        dataUrl: entry.dataUrl,
      });
    } else if (typeof progressStore?.addSavedPhoto === 'function') {
      progressStore.addSavedPhoto(entry);
    } else {
      savePhotoFallback(entry);
    }

    lastPostcard.savedToWall = true;
    if (pcSaveBtn) {
      pcSaveBtn.disabled = true;
      pcSaveBtn.innerHTML = `${ICON.home}<span>已装裱至主宅照片墙</span>`;
    }
    if (!silent) {
      sound?.playUiClick?.();
      onToast?.(`「${entry.title}」已装裱至主宅照片墙（全房产同步）！`, 2600);
    }
    onPhotoSaved?.(entry);
    return true;
  }

  // ---------- Zero-Freeze Capture-Phase Input & Pointer Drag Handlers ----------
  const onKeyDown = (e) => {
    if (shopOpen) {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDroneShopModal();
      }
      return;
    }
    if (!aerialActive) return;

    if (FLIGHT_BLOCKED_CODES.has(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (previewOpen) closePostcardPreview();
      else exitAerialMode();
      return;
    }
    if (previewOpen) return;

    if (e.code === 'Enter') {
      if (!e.repeat) void capturePostcard();
      return;
    }
    if (e.code === 'BracketLeft') {
      targetFov = THREE.MathUtils.clamp(targetFov - 5, 26, 82);
      return;
    }
    if (e.code === 'BracketRight') {
      targetFov = THREE.MathUtils.clamp(targetFov + 5, 26, 82);
      return;
    }
    if (FLIGHT_MOVE_CODES.has(e.code)) {
      keys.add(e.code);
    }
  };

  const onKeyUp = (e) => {
    keys.delete(e.code);
  };

  const isTargetInsideUi = (target) => {
    if (!target) return false;
    if (target === touchStageEl) return false;
    return Boolean(hudEl?.contains(target) || previewEl?.contains(target) || shopEl?.contains(target));
  };

  const onMouseDownGuard = (e) => {
    if (!aerialActive || previewOpen) return;
    if (isTargetInsideUi(e.target)) return;
    // 捕获阶段阻断 mousedown 传至 PlayerController 触发 requestPointerLock 假死
    if (e.button === 0 || e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      safeExitPointerLock();
    }
  };

  const onPointerDown = (e) => {
    if (!aerialActive || previewOpen) return;
    if (isTargetInsideUi(e.target)) return;
    // 阻断点击穿透到 PlayerController 触发 requestPointerLock 导致拖拽/Esc 假死
    if (e.pointerType === 'touch') {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      safeExitPointerLock();
      gimbalTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gimbalTouches.size === 2) {
        const pts = Array.from(gimbalTouches.values());
        gimbalPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      } else {
        gimbalPinchPrevDist = 0;
      }
      return;
    }
    if (e.button === 0 || e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      safeExitPointerLock();
      dragging = true;
      activePointerId = e.pointerId;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    }
  };

  const onPointerMove = (e) => {
    if (!aerialActive || previewOpen) return;
    if (touchStick.pointerId !== null && e.pointerId === touchStick.pointerId) {
      if (e.cancelable) e.preventDefault();
      updateTouchStickFromClient(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === 'touch' && gimbalTouches.has(e.pointerId)) {
      if (e.cancelable) e.preventDefault();
      const prev = gimbalTouches.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (gimbalTouches.size === 1) {
        targetYaw -= dx * 0.0048;
        targetPitch = THREE.MathUtils.clamp(targetPitch - dy * 0.0042, -1.42, 0.58);
      } else if (gimbalTouches.size >= 2) {
        const pts = Array.from(gimbalTouches.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (gimbalPinchPrevDist > 12 && dist > 12) {
          const ratio = THREE.MathUtils.clamp(gimbalPinchPrevDist / dist, 0.85, 1.18);
          targetFov = THREE.MathUtils.clamp(targetFov * ratio, 26, 82);
        }
        gimbalPinchPrevDist = dist;
      }
      return;
    }
    if (!dragging) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    targetYaw -= dx * 0.0044;
    targetPitch = THREE.MathUtils.clamp(targetPitch - dy * 0.0038, -1.42, 0.58);
  };

  const onPointerUp = (e) => {
    if (touchStick.pointerId !== null && e.pointerId === touchStick.pointerId) {
      try { touchStickEl?.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      resetTouchStick();
    }
    if (touchHeldPointers.has(e.pointerId)) {
      const info = touchHeldPointers.get(e.pointerId);
      info?.el?.classList.remove('is-pressed');
      touchHeldPointers.delete(e.pointerId);
      syncTouchHeldCodes();
    }
    if (gimbalTouches.has(e.pointerId)) {
      gimbalTouches.delete(e.pointerId);
      if (gimbalTouches.size < 2) {
        gimbalPinchPrevDist = 0;
      } else {
        const pts = Array.from(gimbalTouches.values());
        gimbalPinchPrevDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    }
    if (activePointerId === null || e.pointerId === activePointerId) {
      dragging = false;
      activePointerId = null;
    }
  };

  touchStickEl?.addEventListener(
    'pointerdown',
    (e) => {
      if (!aerialActive || previewOpen) return;
      if (touchStick.pointerId !== null) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const rect = touchStickEl.getBoundingClientRect();
      touchStick.pointerId = e.pointerId;
      touchStick.cx = rect.left + rect.width * 0.5;
      touchStick.cy = rect.top + rect.height * 0.5;
      touchStick.maxR = Math.max(24, rect.width * 0.4);
      touchStickEl.classList.add('is-active');
      try { touchStickEl.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      updateTouchStickFromClient(e.clientX, e.clientY);
    },
    { passive: false }
  );

  touchRightEl?.addEventListener(
    'pointerdown',
    (e) => {
      if (!aerialActive || previewOpen) return;
      const holdBtn = e.target.closest('[data-ad-hold]');
      if (holdBtn) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const code = holdBtn.getAttribute('data-ad-hold');
        if (code && !touchHeldPointers.has(e.pointerId)) {
          touchHeldPointers.set(e.pointerId, { code, el: holdBtn });
          holdBtn.classList.add('is-pressed');
          syncTouchHeldCodes();
          try { holdBtn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        }
        return;
      }
      const zoomBtn = e.target.closest('[data-ad-zoom]');
      if (zoomBtn) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const delta = Number(zoomBtn.getAttribute('data-ad-zoom')) || 0;
        if (delta) {
          targetFov = THREE.MathUtils.clamp(targetFov + delta, 26, 82);
          sound?.playUiClick?.();
        }
      }
    },
    { passive: false }
  );

  const onContextMenu = (e) => {
    if (aerialActive && !previewOpen) {
      e.preventDefault();
    }
  };

  const onWheel = (e) => {
    if (!aerialActive || previewOpen) return;
    if (isTargetInsideUi(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    targetFov = THREE.MathUtils.clamp(targetFov + Math.sign(e.deltaY) * 3.2, 26, 82);
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.hidden) {
      clearTransientInputs();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDownGuard, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('blur', clearTransientInputs);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  hudEl?.addEventListener('click', (e) => {
    const filterBtn = e.target.closest('[data-ad-filter]');
    if (filterBtn) {
      sound?.playUiClick?.();
      applyCanvasFilter(filterBtn.dataset.adFilter);
      return;
    }
    if (e.target.closest('[data-ad-snap]')) {
      void capturePostcard();
      return;
    }
    if (e.target.closest('[data-ad-exit]')) {
      exitAerialMode();
    }
  });

  previewEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-ad-pc-close]')) {
      sound?.playUiClick?.();
      closePostcardPreview();
      return;
    }
    if (e.target.closest('[data-ad-pc-download]')) {
      downloadLastPostcard();
      return;
    }
    if (e.target.closest('[data-ad-pc-savewall]')) {
      saveLastPostcardToPhotoWall();
    }
  });

  shopEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-ad-shop-close]')) {
      sound?.playUiClick?.();
      closeDroneShopModal();
      return;
    }
    const selBtn = e.target.closest('[data-ad-shop-select]');
    if (selBtn) {
      const nextId = normalizeDroneId(selBtn.getAttribute('data-ad-shop-select'));
      if (nextId && nextId !== shopSelectedId) {
        shopSelectedId = nextId;
        sound?.playUiClick?.();
        renderDroneShopModal();
      }
      return;
    }
    const camBtn = e.target.closest('[data-ad-shop-cam]');
    if (camBtn) {
      const preset = camBtn.getAttribute('data-ad-shop-cam') || 'hero_34';
      shopCamPreset = preset;
      sound?.playUiClick?.();
      shopStudio?.setCameraPreset?.(preset);
      shopEl.querySelectorAll('[data-ad-shop-cam]').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-ad-shop-cam') === shopCamPreset);
      });
      return;
    }
    const buyBtn = e.target.closest('[data-ad-shop-buy]');
    if (buyBtn) {
      handleBuyAndTakeoff(buyBtn.getAttribute('data-ad-shop-buy'));
      return;
    }
    const takeBtn = e.target.closest('[data-ad-shop-takeoff]');
    if (takeBtn) {
      const id = normalizeDroneId(takeBtn.getAttribute('data-ad-shop-takeoff'));
      if (id) {
        progressStore?.setActiveDrone?.(id);
        syncFromStore();
        closeDroneShopModal();
        enterAerialMode({ forceDroneId: id });
      }
    }
  });

  // ---------- Frame Update ----------
  let lastDistrictCheckT = 0;
  let cachedDistrict = '百里柳江';

  function update(dt, playerState = {}) {
    if (disposed) return;
    const safeDt = Math.min(0.08, Math.max(0.001, Number(dt) || 0.016));
    hoverPhase += safeDt;

    const def = getActiveDroneDef();

    // 1) Free Aerial Camera Flight Mode
    if (aerialActive && def) {
      if (!previewOpen) {
        const speedMul =
          keys.has('ShiftLeft') || keys.has('ShiftRight') || touchHeldCodes.has('ShiftLeft') ? 1.75 : 1.0;
        const moveSpd = def.maxSpeed * speedMul;
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);

        let fwd = touchStick.fwd;
        let right = touchStick.right;
        let up = 0;
        if (keys.has('KeyW')) fwd += 1;
        if (keys.has('KeyS')) fwd -= 1;
        if (keys.has('KeyD')) right += 1;
        if (keys.has('KeyA')) right -= 1;
        if (keys.has('KeyE') || keys.has('Space') || touchHeldCodes.has('KeyE')) up += 1;
        if (keys.has('KeyQ') || keys.has('KeyC') || touchHeldCodes.has('KeyQ')) up -= 1;

        const hLen = Math.hypot(fwd, right);
        if (hLen > 1) {
          fwd /= hLen;
          right /= hLen;
        }
        const desiredVx = (sinY * fwd - cosY * right) * moveSpd;
        const desiredVz = (cosY * fwd + sinY * right) * moveSpd;
        const desiredVy = up * (moveSpd * 0.65);

        const damp = 1 - Math.exp(-safeDt * 8.5);
        camVel.x += (desiredVx - camVel.x) * damp;
        camVel.y += (desiredVy - camVel.y) * damp;
        camVel.z += (desiredVz - camVel.z) * damp;

        // 柔性球形图传围栏回弹（接近边界平稳阻尼，绝不卡死在边界）
        const nextX = camPos.x + camVel.x * safeDt;
        const nextZ = camPos.z + camVel.z * safeDt;
        const dx = nextX - anchorPos.x;
        const dz = nextZ - anchorPos.z;
        const hDist = Math.hypot(dx, dz);
        const softEdge = def.maxRange * 0.94;
        if (hDist > softEdge && hDist > 0.001) {
          const nx = dx / hDist;
          const nz = dz / hDist;
          const radialVel = camVel.x * nx + camVel.z * nz;
          if (radialVel > 0) {
            const excess = THREE.MathUtils.clamp((hDist - softEdge) / Math.max(1, def.maxRange - softEdge), 0, 1);
            camVel.x -= nx * radialVel * (0.4 + 0.6 * excess);
            camVel.z -= nz * radialVel * (0.4 + 0.6 * excess);
          }
          if (hDist > def.maxRange) {
            const pull = (hDist - def.maxRange) * Math.min(1, safeDt * 12);
            camPos.x = nextX - nx * pull;
            camPos.z = nextZ - nz * pull;
            const postDist = Math.hypot(camPos.x - anchorPos.x, camPos.z - anchorPos.z);
            if (postDist > def.maxRange) {
              const s = def.maxRange / postDist;
              camPos.x = anchorPos.x + (camPos.x - anchorPos.x) * s;
              camPos.z = anchorPos.z + (camPos.z - anchorPos.z) * s;
            }
          } else {
            camPos.x = nextX;
            camPos.z = nextZ;
          }
        } else {
          camPos.x = nextX;
          camPos.z = nextZ;
        }
        camPos.y += camVel.y * safeDt;

        // 安全地形防穿地（groundY + 1.8m）与升限夹紧（兼容高层住宅/云端大平层起飞高度）
        const localGroundY = sampleGroundY(camPos.x, camPos.z, baseGroundY);
        const waterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : -5.0;
        const minY = Math.max(localGroundY + 1.8, waterY + 2.0);
        const maxY = Math.max(launchCeilingY, baseGroundY + def.maxAltitude);
        if (camPos.y < minY) {
          camPos.y = minY;
          if (camVel.y < 0) camVel.y = 0;
        } else if (camPos.y > maxY) {
          camPos.y = maxY;
          if (camVel.y > 0) camVel.y = 0;
        }

        const rotDamp = 1 - Math.exp(-safeDt * 12);
        yaw += (targetYaw - yaw) * rotDamp;
        pitch += (targetPitch - pitch) * rotDamp;
        fov += (targetFov - fov) * rotDamp;
      }

      const cp = Math.cos(pitch);
      camLook.set(
        camPos.x + Math.sin(yaw) * cp * 12,
        camPos.y + Math.sin(pitch) * 12,
        camPos.z + Math.cos(yaw) * cp * 12
      );

      if (engine?.viewmodelPass && engine.viewmodelPass.enabled) {
        engine.viewmodelPass.enabled = false;
      }
      if (engine?.camera) {
        engine.camera.position.copy(camPos);
        engine.camera.lookAt(camLook);
      }
      if (engine?.controls?.target) {
        engine.controls.target.copy(camLook);
      }
      if (engine?.camera && Math.abs(engine.camera.fov - fov) > 0.04) {
        engine.camera.fov = fov;
        engine.camera.updateProjectionMatrix();
      }

      const altNow = Math.max(0, camPos.y - baseGroundY);
      const altCap = Math.max(def.maxAltitude, Math.round(launchCeilingY - baseGroundY));
      const distNow = Math.hypot(camPos.x - anchorPos.x, camPos.z - anchorPos.z);
      if (altEl) altEl.textContent = `ALT ${altNow.toFixed(1)}m / ${altCap}m`;
      if (distEl) distEl.textContent = `DIST ${Math.round(distNow)}m / ${def.maxRange}m`;
      if (fovEl) fovEl.textContent = `FOV ${Math.round(fov)}°`;
      if (hoverPhase - lastDistrictCheckT > 0.5) {
        lastDistrictCheckT = hoverPhase;
        try {
          const dn = outingLabel(camPos.x,camPos.z) || cityPulse?.getDistrictNameAt?.(camPos.x,camPos.z);
          if (typeof dn === 'string' && dn.trim()) cachedDistrict = dn.trim();
        } catch {
          /* ignore */
        }
        if (districtEl) districtEl.textContent = cachedDistrict;
      }
      if (hoverPhase - lastMissionCheckT > 0.25) {
        lastMissionCheckT = hoverPhase;
        refreshMissionHud(false);
      }
      return;
    }

    // 2) 非航拍态保持收起隐藏，不常驻悬停跟随玩家
    if (droneMesh && droneMesh.group.visible) {
      droneMesh.group.visible = false;
    }
    hoverInitialized = false;
  }

  let unsubStore = null;
  if (typeof progressStore?.onChange === 'function') {
    unsubStore = progressStore.onChange(() => {
      syncFromStore();
    });
  } else if (typeof progressStore?.subscribe === 'function') {
    unsubStore = progressStore.subscribe(() => {
      syncFromStore();
    });
  }
  syncFromStore();

  function dispose() {
    if (disposed) return;
    closeDroneShopModal();
    exitAerialMode({ silent: true });
    disposed = true;
    try { unsubStore?.(); } catch {}
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDownGuard, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('blur', clearTransientInputs);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    }
    droneMesh?.dispose?.();
    droneMesh = null;
    if (rootGroup.parent) rootGroup.parent.remove(rootGroup);
    hudEl?.remove();
    previewEl?.remove();
    shopEl?.remove();
  }

  return {
    root: rootGroup,
    syncFromStore,
    setDroneConfig,
    hasOwnedDrone,
    isActive: () => aerialActive,
    isPreviewOpen: () => previewOpen,
    isShopOpen: () => shopOpen,
    getState,
    openDroneShopModal,
    closeDroneShopModal,
    handlePhotoButton,
    enterAerialMode,
    exitAerialMode,
    toggleAerialMode,
    setFilter: applyCanvasFilter,
    capturePostcard,
    downloadLastPostcard,
    saveLastPostcardToPhotoWall,
    evaluateCurrentFraming,
    getDroneMissionsState: () => ({
      missions: DRONE_PHOTO_MISSIONS,
      completedIds: Array.from(getCompletedDroneMissionIds()),
      lastFraming: lastFramingResult,
    }),
    update,
    dispose,
  };
}
