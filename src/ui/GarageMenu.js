import * as THREE from 'three';
import {
  VEHICLE_CATEGORIES,
  VEHICLE_CATALOG,
  NINEBOT_MOD_CATALOG,
  getVehicleDef,
  getVehicleHandling,
  isTwoWheelerVehicle,
} from '../player/VehicleRegistry.js';
import { STALL_SPECIALTY_MENUS } from '../game/StreetStallBusiness.js';
import {
  STARTING_COINS,
  VEHICLE_MOD_PAINTS,
  VEHICLE_MOD_DECALS,
  VEHICLE_MOD_UNDERGLOW,
  VEHICLE_MOD_SMOKE,
  VEHICLE_MOD_HORNS,
  VEHICLE_MOD_PERF,
  LICENSE_PLATE_PLANS,
  UNIQUE_PLATE_SEEDS,
  STALL_VEHICLE_BASE_RATES,
  STALL_UPGRADE_TIERS,
  getStallUpgradeTier,
} from '../game/EconomyCatalog.js';
import {
  applyVehicleMods,
  updateVehicleMods,
  disposeVehicleMods,
  isStallVehicle,
} from '../player/VehicleModSystem.js';
import { resolveDriftSmokePreset } from '../player/DriftSmokeSystem.js';
import { safeDisposeInstance } from '../player/ProceduralAssetUtils.js';
import { collectorFactories } from '../player/GarageCollectorCars.js';
import { classicMotoFactories } from '../player/MotorcyclesClassic.js';
import { performanceMotoFactories } from '../player/MotorcyclesPerformance.js';
import { createNinebotScooter } from '../player/NinebotScooter.js';
import { createAE86 } from '../player/AE86Car.js';
import { createWulingMiniEV } from '../player/WulingMiniEV.js';
import { createYepCamper } from '../player/YepCamper.js';
import { createBaojunE100 } from '../player/BaojunE100.js';
import { createFlowerTruck } from '../player/LiujiangFlowerTruck.js';
import { createGubuNightVan } from '../player/GubuNightVan.js';
import {
  createGarageThumbnailStudio,
  getStaticGarageThumbnailUrl,
} from './GarageThumbnailStudio.js';
import { createLiveStudioViewport, disposeStudioTree } from './LiveStudioViewport.js';

const LIVE_VEHICLE_FACTORIES = {
  ...collectorFactories,
  ...classicMotoFactories,
  ...performanceMotoFactories,
  ninebot: (materials, opts) => createNinebotScooter(materials, { isRemote: false, mods: opts?.ninebotMods }),
  ae86: (materials) => createAE86(materials),
  miniev: (materials) => createWulingMiniEV(materials),
  e100: (materials) => createBaojunE100(materials),
  yepcamp: (materials) => createYepCamper(materials),
  nightvan: (materials) => createGubuNightVan(materials),
  flowertruck: (materials) => createFlowerTruck(materials),
};

// 摆摊车展开侧视角（摊位桌椅/花架/咖啡吧位于车辆右侧 -X 与车尾 -Z）
const STALL_SIDE_CAMERA = Object.freeze({
  azimuth: -1.78,
  elevation: 0.24,
  distMul: 1.24,
  targetOffsetRatio: Object.freeze([-0.08, 0.02, -0.08]),
  pauseAutoSpin: false,
});

/**
 * 网上柳州 · 潮流轻亮展车厅（GarageMenu）
 * - 统一载具浏览、筛选、搜索、3D 离屏棚拍缩略图、柳币购车解锁、车库估值与一键召唤 / 立即上车系统
 * - 云白纸感底板 + 炭黑线框 + 荧光酸橙硬投影 + 右侧横向多行亮棚卡片轨道（天生支持 50~100+ 载具扩展）
 * - 快捷键：U 开关车库 · Q/E 切换分类 · 方向键/WASD 选车 · 滚轮横向浏览 · Enter/双击 召唤 · Esc 关闭
 */

const ICON = {
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  search: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2L17 17"/></svg>`,
  bolt: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.8L4.8 11h4.6L8.8 17.2 15.2 9h-4.6L11 2.8z"/></svg>`,
  wheel: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2"/><path d="M3.6 8.5h4.6M11.8 8.5h4.6M10 12v5"/></svg>`,
  lock: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="9" width="11" height="8" rx="2"/><path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.6 0V9"/></svg>`,
  recall: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 9.5a5.8 5.8 0 1 1 1.7 4.2"/><path d="M4.2 5.4v4.2h4.2"/></svg>`,
  star: `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.5l1.95 4.05 4.45.62-3.24 3.12.78 4.41L8 11.6 4.06 13.7l.78-4.41L1.6 6.17l4.45-.62L8 1.5z"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.6 7.1L10 10l2.4-2.9M10 10v4.1M7.7 11.4h4.6M7.7 13.3h4.6"/></svg>`,
  store: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5L5 4h10l1.5 4.5"/><path d="M3.5 8.5a2.17 2.17 0 0 0 4.33 0 2.17 2.17 0 0 0 4.34 0 2.17 2.17 0 0 0 4.33 0"/><path d="M5 10.6V16h10v-5.4"/><path d="M8.5 16v-3.2h3V16"/></svg>`,
  asset: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 14.5l4.2-4.2 3 2.8 5.8-6.4"/><path d="M12.5 6.7h4v4"/></svg>`,
  wrench: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M13.8 3.6a4 4 0 0 0-4.9 5.3L4 13.8a1.5 1.5 0 1 0 2.1 2.1l4.9-4.9a4 4 0 0 0 5.3-4.9l-2.1 2.1-2.5-.6-.6-2.5 2.7-1.5z"/></svg>`,
  check: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.6 3.6 7.4-8"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3v2.4M10 14.6V17M3 10h2.4M14.6 10H17M5.1 5.1l1.7 1.7M13.2 13.2l1.7 1.7M14.9 5.1l-1.7 1.7M6.8 13.2l-1.7 1.7"/><circle cx="10" cy="10" r="2.2"/></svg>`,
  plate: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.4" y="5.5" width="15.2" height="9" rx="2"/><path d="M5.6 10h8.8"/><circle cx="5.2" cy="7.6" r=".6" fill="currentColor"/><circle cx="14.8" cy="7.6" r=".6" fill="currentColor"/></svg>`,
  gavel: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M11.6 3.8l4.6 4.6-2.8 2.8-4.6-4.6 2.8-2.8z"/><path d="M10.2 8.8l-5.8 5.8"/><path d="M3.2 16.8h8.6"/></svg>`,
  horn: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11.5v-3h3.2L13 5v10l-5.8-3.5H4z"/><path d="M15.4 7.6a3.6 3.6 0 0 1 0 4.8"/></svg>`,
  up: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.5V4.5M5.5 9L10 4.5 14.5 9"/></svg>`,
};

const CLASS_COLOR = {
  D: '#2f9be6',
  C: '#d8a800',
  B: '#f2711c',
  A: '#e5323b',
  S: '#9a4dff',
  S1: '#9a4dff',
  S2: '#2454e6',
  X: '#17a862',
};

const RARITY_COLOR = {
  1: '#677384',
  2: '#00b894',
  3: '#2563eb',
  4: '#9333ea',
  5: '#f59e0b',
  6: '#ff4d5a',
};

const STAT_META = [
  ['speed', '极速'],
  ['accel', '加速'],
  ['handling', '操控'],
  ['braking', '刹车'],
];

const CSS = `
#lz-garage.gx{
  position:fixed;inset:0;z-index:var(--lz-z-garage,48);
  display:grid;place-items:center;
  padding:clamp(12px,2vh,24px) clamp(14px,2.4vw,32px);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
  --gx-accent:var(--lz-lime,#ccf73a);
  --gx-accent-hi:var(--lz-lime-hi,#dbff5c);
  --gx-jade:var(--lz-jade,#00b894);
  --gx-jade-bg:var(--lz-jade-bg,#e6faf4);
  --gx-jade-ink:var(--lz-jade-ink,#0c6b58);
  --gx-ink:var(--lz-ink,#14181f);
  --gx-muted:var(--lz-sub,#5b6675);
  --gx-paper:var(--lz-bg,#f4f6f9);
  --gx-rows:2;
  animation:gxFade .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
#lz-garage.gx[hidden]{display:none}
@media (min-height:940px){#lz-garage.gx{--gx-rows:3}}
@media (max-height:560px){#lz-garage.gx{--gx-rows:1}}
@keyframes gxFade{from{opacity:0;transform:scale(.988)}to{opacity:1;transform:none}}

.gx-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);
}

.gx-shell{
  position:relative;z-index:1;
  width:min(1360px,95vw);height:min(820px,92vh);
  display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;
  gap:clamp(10px,1.4vh,14px);
  padding:clamp(14px,2vh,22px) clamp(16px,2.2vw,26px) 13px;
  border-radius:var(--lz-r-xl,20px);
  background:
    radial-gradient(ellipse 62% 38% at 58% 0%,rgba(204,247,58,.18),transparent 62%),
    var(--gx-paper);
  border:var(--lz-stroke-lg,2.5px) solid var(--gx-ink);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 28px 64px rgba(15,22,34,.22));
}

.gx-glass{
  background:var(--lz-white,#ffffff);
  border:var(--lz-stroke,2px) solid var(--gx-ink);
  border-radius:15px;
  box-shadow:4px 4px 0 rgba(20,24,31,.10);
}

#lz-garage kbd{
  display:inline-flex;align-items:center;justify-content:center;
  min-width:22px;height:20px;padding:0 6px;border-radius:5px;
  background:var(--lz-white,#ffffff);border:1.5px solid var(--gx-ink);
  font:800 10.5px/1 var(--font-ui);color:var(--gx-ink);
}

/* 1. 顶栏 */
.gx-top{
  display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding-bottom:10px;border-bottom:2px solid rgba(20,24,31,.09);
}
.gx-eyebrow{
  display:inline-block;padding:3px 10px;border-radius:5px;
  background:var(--gx-ink);color:var(--gx-accent);
  font-family:var(--font-display);font-size:10.5px;font-weight:800;letter-spacing:.18em;
}
.gx-title{
  margin-top:5px;
  font:italic 900 clamp(24px,3.6vh,36px)/.95 var(--font-display);
  letter-spacing:.02em;color:var(--gx-ink);
  transform:skew(-4deg);transform-origin:left bottom;
}
.gx-top-right{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.gx-multi-badge{
  display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:99px;
  font-size:11px;font-weight:800;letter-spacing:.06em;
  background:var(--gx-jade-bg);border:1.6px solid var(--gx-jade);color:var(--gx-jade-ink);
}
.gx-multi-badge[hidden]{display:none}
.gx-multi-badge::before{
  content:"";width:7px;height:7px;border-radius:50%;background:var(--gx-jade);
}
.gx-recall-all{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:6px 11px;border-radius:9px;font-size:11.5px;font-weight:900;letter-spacing:.04em;
  color:#e0313f;background:#fff1f2;border:1.8px solid var(--lz-coral,#ff4d5a);
  transition:background .14s,color .14s,transform .12s;
}
.gx-recall-all[hidden]{display:none}
.gx-recall-all svg{width:13px;height:13px}
.gx-recall-all:hover{background:var(--lz-coral,#ff4d5a);color:#ffffff;transform:translateY(-1px)}

/* 车库估值 / 总身价资产条 */
.gx-valuation{
  display:inline-flex;align-items:center;gap:8px;
  padding:5px 12px 5px 10px;border-radius:10px;
  background:var(--lz-white,#ffffff);
  border:var(--lz-stroke,2px) solid var(--gx-ink);
  box-shadow:3px 3px 0 var(--gx-jade);
  color:var(--gx-ink);
  font-variant-numeric:tabular-nums;
}
.gx-valuation[hidden]{display:none}
.gx-valuation svg{width:16px;height:16px;color:var(--gx-jade);flex:none}
.gx-val-seg{display:inline-flex;align-items:baseline;gap:4px;white-space:nowrap}
.gx-val-seg span{font-size:10.5px;font-weight:800;color:var(--gx-muted)}
.gx-val-seg b{
  font-family:var(--font-display);font-size:15.5px;font-weight:900;
  color:var(--gx-ink);letter-spacing:.01em;
}
.gx-val-seg.is-total b{color:var(--gx-jade-ink)}
.gx-val-sep{
  width:1.5px;height:16px;background:rgba(20,24,31,.16);flex:none;
}

.gx-count{
  font-size:12px;font-weight:700;letter-spacing:.04em;color:var(--gx-muted);
  font-variant-numeric:tabular-nums;
  padding:5px 10px;border-radius:9px;background:var(--lz-surface-hover,#e6ebf2);
  border:1.5px solid rgba(20,24,31,.12);
}
.gx-count b{
  font-family:var(--font-display);font-size:17px;font-weight:900;
  color:var(--gx-ink);margin:0 2px;
}
.gx-coins{
  display:inline-flex;align-items:center;gap:7px;
  padding:6px 13px 6px 9px;border-radius:10px;
  background:var(--gx-ink);border:2px solid var(--gx-ink);
  box-shadow:3px 3px 0 var(--gx-accent);
  transform:skew(-8deg);
  color:#ffffff;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;
}
.gx-coins[hidden]{display:none}
.gx-coins > *{transform:skew(8deg)}
.gx-coins svg{width:16px;height:16px;color:var(--gx-accent);flex:none}
.gx-coins b{
  font-family:var(--font-display);font-size:16.5px;font-weight:900;
  color:#ffffff;letter-spacing:.02em;
}
.gx-coins span{font-size:11px;color:var(--gx-accent);font-weight:800}
.gx-coins.is-infinite{box-shadow:3px 3px 0 var(--lz-gold,#f59e0b),6px 6px 0 var(--gx-accent)}
.gx-coins.is-infinite b{font-size:18px;color:var(--gx-accent)}
.gx-close{
  all:unset;cursor:pointer;width:36px;height:36px;border-radius:50%;
  display:grid;place-items:center;color:var(--gx-ink);
  background:var(--lz-white,#ffffff);border:2px solid var(--gx-ink);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  transition:background .15s,color .15s,transform .22s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
.gx-close svg{width:18px;height:18px}
.gx-close:hover{background:var(--gx-accent);color:var(--gx-ink);transform:rotate(90deg)}

/* 2. 分类筛选栏 + 搜索 */
.gx-tabs{
  display:flex;align-items:center;gap:10px;
  padding:7px 10px;border-radius:13px;
}
.gx-nav-key{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;
  width:28px;height:28px;border-radius:7px;flex:none;
  background:var(--gx-paper);border:1.8px solid var(--gx-ink);
  font:900 11px/1 var(--font-ui);color:var(--gx-ink);
  transition:background .14s,color .14s;
}
.gx-nav-key:hover{background:var(--gx-ink);color:var(--gx-accent)}

.gx-tablist{
  position:relative;display:flex;align-items:center;gap:4px;
  overflow-x:auto;scrollbar-width:none;flex:1;min-width:0;padding:2px 2px 4px;
}
.gx-tablist::-webkit-scrollbar{display:none}
.gx-tab-indicator{
  position:absolute;top:2px;bottom:4px;left:0;border-radius:9px;
  background:var(--gx-ink);
  box-shadow:3px 3px 0 var(--gx-accent);
  pointer-events:none;z-index:0;
  transition:transform .22s var(--lz-ease),width .22s var(--lz-ease),opacity .18s;
}
.gx-tab{
  all:unset;cursor:pointer;position:relative;z-index:1;
  display:inline-flex;align-items:center;gap:6px;
  padding:7px 14px;border-radius:9px;white-space:nowrap;
  font-size:13px;font-weight:800;color:var(--gx-muted);
  transition:color .16s;
}
.gx-tab:hover{color:var(--gx-ink)}
.gx-tab small{
  font-family:var(--font-display);font-size:11px;font-weight:800;
  opacity:.72;font-variant-numeric:tabular-nums;
}
.gx-tab.active{color:var(--gx-accent)}
.gx-tab.active small{opacity:1;color:var(--gx-accent)}

.gx-tabs-div{width:1.5px;height:22px;background:rgba(20,24,31,.12);flex:none}
.gx-search{
  display:flex;align-items:center;gap:7px;width:clamp(160px,18vw,230px);
  padding:6.5px 10px;border-radius:9px;flex:none;
  background:var(--gx-paper);border:1.8px solid rgba(20,24,31,.18);
  transition:border-color .15s,background .15s,box-shadow .15s;
}
.gx-search:focus-within{border-color:var(--gx-ink);background:#ffffff;box-shadow:0 0 0 3px rgba(204,247,58,.45)}
.gx-search svg{width:14px;height:14px;color:var(--gx-muted);flex:none}
.gx-search input{
  all:unset;flex:1;min-width:0;font-size:12px;font-weight:600;color:var(--gx-ink);
}
.gx-search input::placeholder{color:#8c96a4}
.gx-search-clr{
  all:unset;cursor:pointer;width:16px;height:16px;display:grid;place-items:center;
  color:var(--gx-muted);
}
.gx-search-clr[hidden]{display:none}
.gx-search-clr:hover{color:var(--gx-ink)}
.gx-search-clr svg{width:12px;height:12px}

/* 3. 双栏主体 */
.gx-body{
  display:grid;
  grid-template-columns:clamp(318px,28vw,408px) minmax(0,1fr);
  gap:clamp(12px,1.5vw,18px);
  min-height:0;
}
.gx-body.is-customizing{
  grid-template-columns:clamp(360px,35vw,470px) minmax(0,1fr);
}

/* 左侧实时 3D 展台 + 紧凑参数面板 */
.gx-detail{
  display:flex;flex-direction:column;min-height:0;overflow:hidden;
}
.gx-live-stage{
  position:relative;flex:none;height:212px;
  border-bottom:2px solid var(--gx-ink);
  background:radial-gradient(circle at 50% 42%,#f4f7fb 0%,#dfe7f1 100%);
  overflow:hidden;user-select:none;
}
.gx-body.is-customizing .gx-live-stage{
  height:clamp(280px,42vh,378px);
}
.gx-live-stage.is-dark{
  background:radial-gradient(circle at 50% 42%,#1a2236 0%,#0d111c 100%);
}
.gx-live-host{
  position:absolute;inset:0;width:100%;height:100%;
}
.gx-live-host canvas{
  width:100%!important;height:100%!important;display:block;
}
.gx-live-top{
  position:absolute;top:9px;left:10px;right:10px;
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  pointer-events:none;z-index:3;
}
.gx-live-pill{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px 9px;border-radius:999px;
  background:rgba(255,255,255,.92);color:var(--gx-ink);
  border:1.8px solid var(--gx-ink);
  box-shadow:2px 2px 0 rgba(20,24,31,.25);
  font:900 10.5px/1 var(--font-ui);letter-spacing:.03em;
}
.gx-live-stage.is-dark .gx-live-pill{
  background:rgba(20,24,31,.88);color:#f8fafc;border-color:#ccf73a;
}
.gx-live-dark-btn{
  all:unset;pointer-events:auto;cursor:pointer;
  display:inline-flex;align-items:center;gap:5px;
  padding:4.5px 9px;border-radius:999px;
  background:var(--lz-white,#ffffff);color:var(--gx-ink);
  border:1.8px solid var(--gx-ink);
  box-shadow:2px 2px 0 var(--gx-ink);
  font:900 10.5px/1 var(--font-ui);
  transition:transform .12s,background .14s;
}
.gx-live-dark-btn:hover{transform:translateY(-1px);background:var(--gx-accent)}
.gx-live-stage.is-dark .gx-live-dark-btn{
  background:var(--gx-accent);color:var(--gx-ink);
}
.gx-live-presets{
  position:absolute;left:10px;right:10px;bottom:9px;
  display:flex;align-items:center;justify-content:center;gap:5px;flex-wrap:wrap;
  pointer-events:none;z-index:3;
}
.gx-live-preset-btn{
  all:unset;pointer-events:auto;cursor:pointer;
  padding:4.5px 9px;border-radius:999px;
  background:rgba(255,255,255,.92);color:var(--gx-ink);
  border:1.6px solid var(--gx-ink);
  box-shadow:2px 2px 0 rgba(20,24,31,.22);
  font:900 10.5px/1 var(--font-ui);white-space:nowrap;
  transition:background .13s,transform .12s;
}
.gx-live-preset-btn:hover{background:#f7fee0;transform:translateY(-1px)}
.gx-live-preset-btn.active{
  background:var(--gx-accent);color:var(--gx-ink);
  border-color:var(--gx-ink);box-shadow:2px 2px 0 var(--gx-ink);
}
.gx-live-preset-btn[hidden]{display:none}
.gx-compact-strip{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;
}
.gx-compact-pill{
  padding:6px 7px;border-radius:8px;
  background:var(--gx-paper);border:1.5px solid rgba(20,24,31,.14);
  display:flex;flex-direction:column;gap:2px;
}
.gx-compact-pill small{font:800 9px/1 var(--font-display);letter-spacing:.06em;color:var(--gx-muted)}
.gx-compact-pill b{font:900 12px/1.1 var(--font-display);color:var(--gx-ink);font-variant-numeric:tabular-nums}
.gx-detail-scroll{
  flex:1;min-height:0;overflow-y:auto;
  padding:12px 15px 12px;display:flex;flex-direction:column;gap:10px;
}
.gx-detail-scroll::-webkit-scrollbar{width:5px}
.gx-detail-scroll::-webkit-scrollbar-thumb{background:rgba(20,24,31,.2);border-radius:3px}

.gx-hero{
  position:relative;padding-bottom:11px;
  border-bottom:2px solid rgba(20,24,31,.08);
}
.gx-hero-bar{
  position:absolute;left:0;right:0;bottom:-2px;height:3px;border-radius:2px;
  background:linear-gradient(90deg,var(--gx-ink),var(--gx-jade) 65%,transparent 95%);
}
.gx-hero-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.gx-hero-badges{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
.gx-stars{display:inline-flex;align-items:center;gap:2px;color:var(--lz-gold,#f59e0b)}
.gx-stars svg{width:13px;height:13px}
.gx-cat-pill{
  font-family:var(--font-display);font-size:10px;font-weight:900;letter-spacing:.12em;
  padding:3px 7px;border-radius:5px;
  background:var(--gx-ink);color:var(--gx-accent);
}
.gx-hero-name{
  margin-top:8px;
  font:italic 900 25px/1.06 var(--font-display);
  letter-spacing:.01em;color:var(--gx-ink);
  transform:skew(-4deg);transform-origin:left bottom;
}
.gx-hero-en{
  margin-top:4px;font-family:var(--font-display);font-size:11.5px;font-weight:800;
  letter-spacing:.12em;color:var(--gx-jade-ink);
}

/* 阶梯标签 (T0-T4) */
.gx-tier-pill{
  display:inline-flex;align-items:center;gap:3px;
  padding:2.5px 7px;border-radius:var(--lz-r-xs,6px);
  border:1.5px solid var(--gx-ink);
  background:var(--lz-surface-soft,#eef2f7);color:var(--gx-ink);
  font:900 10px/1.15 var(--font-ui);letter-spacing:.03em;white-space:nowrap;
}
.gx-tier-pill[data-tier="T0"]{background:var(--lz-surface-soft,#eef2f7);color:var(--gx-ink)}
.gx-tier-pill[data-tier="T1"]{background:var(--gx-jade-bg);color:var(--gx-jade-ink);border-color:var(--gx-jade)}
.gx-tier-pill[data-tier="T2"]{background:var(--lz-lime-soft,#f7fee0);color:var(--gx-ink);border-color:var(--gx-ink)}
.gx-tier-pill[data-tier="T3"]{background:var(--lz-gold-bg,#fff8e6);color:#9a5800;border-color:var(--lz-gold,#f59e0b)}
.gx-tier-pill[data-tier="T4"]{background:var(--gx-ink);color:var(--gx-accent);border-color:var(--gx-ink)}
.gx-tier-pill.is-stall{background:var(--gx-accent);color:var(--gx-ink);border-color:var(--gx-ink)}

/* 详情页定位与生钱卡片 */
.gx-earn-panel{
  display:flex;flex-direction:column;gap:5px;
  padding:10px 11px;border-radius:var(--lz-r-md,12px);
  background:var(--lz-surface-soft,#eef2f7);
  border:1.6px solid rgba(20,24,31,.16);
}
.gx-earn-panel.is-stall{
  background:linear-gradient(135deg,#f4fdd6 0%,#e3faf2 100%);
  border:2px solid var(--gx-ink);
  box-shadow:3px 3px 0 var(--gx-jade);
}
.gx-earn-panel.is-bonus{
  background:var(--gx-jade-bg);
  border:2px solid var(--gx-jade);
  box-shadow:3px 3px 0 rgba(0,184,148,.22);
}
.gx-earn-panel-hd{
  display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;
}
.gx-earn-panel-tag{
  display:inline-flex;align-items:center;gap:4px;
  padding:2.5px 8px;border-radius:var(--lz-r-xs,6px);
  background:var(--lz-white,#ffffff);color:var(--gx-ink);
  border:1.5px solid var(--gx-ink);
  font:900 11px/1.15 var(--font-ui);
}
.gx-earn-panel-tag svg{width:12.5px;height:12.5px;flex:none}
.gx-earn-panel.is-stall .gx-earn-panel-tag{
  background:var(--gx-accent);color:var(--gx-ink);
  border:1.6px solid var(--gx-ink);
  box-shadow:2px 2px 0 var(--gx-ink);
}
.gx-earn-panel.is-bonus .gx-earn-panel-tag{
  background:var(--gx-jade);color:#ffffff;border-color:var(--gx-ink);
}
.gx-earn-panel-rate{
  font-family:var(--font-display);font-size:13.5px;font-weight:900;
  color:var(--gx-jade-ink);font-variant-numeric:tabular-nums;
  letter-spacing:.02em;
}
.gx-earn-panel-desc{
  font-size:11.5px;line-height:1.5;font-weight:700;color:var(--gx-ink);
}

.gx-spec-row{
  display:grid;grid-template-columns:1fr 1fr;gap:7px;
}
.gx-spec-chip{
  padding:7.5px 9px;border-radius:9px;
  background:var(--gx-paper);border:1.5px solid rgba(20,24,31,.10);
}
.gx-spec-chip small{display:block;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#677384}
.gx-spec-chip b{display:block;margin-top:2px;font-size:12.5px;font-weight:900;color:var(--gx-ink);font-variant-numeric:tabular-nums}

/* 4 条性能条 */
.gx-stats{display:flex;flex-direction:column;gap:8px}
.gx-stat-row{
  display:grid;grid-template-columns:36px 1fr 28px;align-items:center;gap:9px;
  font-size:11.5px;font-weight:800;color:var(--gx-ink);
}
.gx-stat-track{
  height:7px;border-radius:4px;background:var(--lz-surface-hover,#e6ebf2);overflow:hidden;
  border:1px solid rgba(20,24,31,.12);
}
.gx-stat-fill{
  height:100%;width:0%;border-radius:3px;
  background:linear-gradient(90deg,#14181f,#00b894);
  transition:width .36s var(--lz-ease);
}
.gx-stat-val{
  text-align:right;font-family:var(--font-display);font-size:13px;font-weight:900;
  color:var(--gx-ink);font-variant-numeric:tabular-nums;
}

.gx-feats{display:flex;flex-wrap:wrap;gap:6px}
.gx-feat{
  padding:3.5px 8.5px;border-radius:6px;font-size:11px;font-weight:800;
  background:#f2fcd4;border:1.5px solid var(--gx-ink);
  color:var(--gx-ink);
}
.gx-desc{
  font-size:12px;line-height:1.6;color:var(--gx-muted);
}

/* 左侧底部吸底操作区 */
.gx-actions{
  padding:12px 17px 15px;border-top:2px solid var(--gx-ink);
  background:var(--gx-paper);
  display:flex;flex-direction:column;gap:8px;
}
.gx-btn-primary{
  all:unset;cursor:pointer;position:relative;overflow:hidden;
  display:flex;align-items:center;justify-content:center;gap:8px;
  padding:11px 16px;border-radius:10px;
  background:var(--gx-accent);color:var(--gx-ink);border:2px solid var(--gx-ink);
  font-size:14.5px;font-weight:900;letter-spacing:.06em;
  box-shadow:var(--lz-shadow-ink,3px 3px 0 #14181f);
  transition:background .14s,transform .12s,box-shadow .14s;
}
.gx-btn-primary svg{width:16px;height:16px}
.gx-btn-primary::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(112deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);
  transform:translateX(-120%);
  animation:gxSheen 3.4s ease-in-out infinite;
  pointer-events:none;
}
@keyframes gxSheen{
  0%,68%{transform:translateX(-120%)}
  100%{transform:translateX(130%)}
}
.gx-btn-primary:hover:not(:disabled){
  background:var(--gx-accent-hi);transform:translate(-1px,-1px);
  box-shadow:4px 4px 0 var(--gx-ink);
}
.gx-btn-primary:disabled{
  cursor:default;background:var(--lz-surface-hover,#e6ebf2);color:#677384;
  border:1.8px solid rgba(20,24,31,.2);box-shadow:none;
}
.gx-btn-primary:disabled::after{display:none}
.gx-btn-primary small{
  font-family:var(--font-display);font-size:10.5px;font-weight:900;letter-spacing:.12em;opacity:.72;
}
.gx-btn-row{display:flex;gap:8px}
.gx-btn-sec{
  all:unset;cursor:pointer;flex:1;
  display:flex;align-items:center;justify-content:center;gap:7px;
  padding:9px 12px;border-radius:9px;
  background:var(--lz-white,#ffffff);border:1.8px solid var(--gx-ink);
  color:var(--gx-ink);font-size:12.5px;font-weight:900;letter-spacing:.04em;
  transition:background .14s,color .14s,transform .12s;
}
.gx-btn-sec svg{width:15px;height:15px;flex:none}
.gx-btn-sec:hover:not(:disabled){
  background:var(--gx-ink);color:var(--gx-accent);transform:translateY(-1px);
}
.gx-btn-sec:disabled{cursor:default;opacity:.45}
.gx-btn-recall{
  all:unset;cursor:pointer;flex:1;
  display:flex;align-items:center;justify-content:center;gap:6px;
  padding:9px 12px;border-radius:9px;
  background:#fff1f2;border:1.8px solid var(--lz-coral,#ff4d5a);
  color:#e0313f;font-size:12.5px;font-weight:900;letter-spacing:.04em;
  transition:background .14s,color .14s;
}
.gx-btn-recall[hidden]{display:none}
.gx-btn-recall svg{width:14px;height:14px;flex:none}
.gx-btn-recall:hover{background:var(--lz-coral,#ff4d5a);color:#ffffff}

/* 经济状态条与购车按钮 */
.gx-econ-banner{
  display:flex;flex-direction:column;gap:4px;
  padding:9px 11px;border-radius:10px;
  background:var(--gx-paper);border:1.8px solid rgba(20,24,31,.16);
}
.gx-econ-banner.owned{background:var(--gx-jade-bg);border-color:var(--gx-jade)}
.gx-econ-banner.locked{background:var(--lz-gold-bg,#fff8e6);border-color:var(--lz-gold,#f59e0b)}
.gx-econ-banner.locked.can-afford{background:var(--lz-lime-soft,#f7fee0);border-color:var(--gx-ink)}
.gx-econ-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12px;font-weight:900;color:var(--gx-ink);
}
.gx-econ-head .gx-econ-title{display:inline-flex;align-items:center;gap:6px}
.gx-econ-head svg{width:14px;height:14px;flex:none}
.gx-econ-banner.owned .gx-econ-head{color:var(--gx-jade-ink)}
.gx-econ-banner.locked .gx-econ-head{color:#b45309}
.gx-econ-banner.locked.can-afford .gx-econ-head{color:var(--gx-ink)}
.gx-econ-price{
  font-family:var(--font-display);font-size:15px;font-weight:900;
  color:var(--gx-ink);font-variant-numeric:tabular-nums;
}
.gx-econ-hint{font-size:11px;line-height:1.48;color:var(--gx-muted);font-variant-numeric:tabular-nums}
.gx-econ-diff{
  display:inline-block;margin-left:5px;padding:1px 6px;border-radius:5px;
  font-size:10px;font-weight:900;font-variant-numeric:tabular-nums;
  background:rgba(20,24,31,.08);color:var(--gx-ink);
}
.gx-econ-diff.is-ready{background:var(--gx-accent);color:var(--gx-ink);border:1px solid var(--gx-ink)}

.gx-btn-econ{
  all:unset;cursor:pointer;position:relative;overflow:hidden;
  display:flex;align-items:center;justify-content:center;gap:7px;
  padding:11px 14px;border-radius:10px;
  background:var(--gx-ink);color:var(--gx-accent);border:2px solid var(--gx-ink);
  font-size:14px;font-weight:900;letter-spacing:.05em;
  box-shadow:3px 3px 0 var(--gx-accent);
  font-variant-numeric:tabular-nums;
  transition:background .14s,color .14s,transform .12s,box-shadow .14s;
}
.gx-btn-econ svg{width:15px;height:15px;flex:none}
.gx-btn-econ:hover:not(:disabled){
  background:var(--gx-accent);color:var(--gx-ink);box-shadow:3px 3px 0 var(--gx-ink);transform:translateY(-1px);
}
.gx-btn-econ.can-afford{
  background:var(--gx-accent);color:var(--gx-ink);border-color:var(--gx-ink);
  box-shadow:var(--lz-shadow-ink,3px 3px 0 #14181f);
}
.gx-btn-econ.can-afford:hover:not(:disabled){
  background:var(--gx-accent-hi);transform:translate(-1px,-1px);box-shadow:4px 4px 0 var(--gx-ink);
}
.gx-actions-block[hidden]{display:none}

/* 右侧横向多行亮棚展车卡片轨道 */
.gx-rail{
  display:flex;align-items:stretch;min-height:0;
  overflow-x:auto;overflow-y:hidden;
  padding:4px 6px 10px 2px;
  scrollbar-width:thin;scrollbar-color:rgba(20,24,31,.28) transparent;
}
.gx-rail::-webkit-scrollbar{height:6px}
.gx-rail::-webkit-scrollbar-thumb{background:rgba(20,24,31,.24);border-radius:4px}
.gx-grid{
  display:grid;
  grid-auto-flow:column;
  grid-template-rows:repeat(var(--gx-rows,2),minmax(0,1fr));
  grid-auto-columns:clamp(256px,21.5vw,318px);
  gap:13px;
  min-height:100%;
}

/* 云白轻潮展车卡 (.gx-card) */
.gx-card{
  all:unset;cursor:pointer;position:relative;box-sizing:border-box;
  display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;
  padding:10px 12px 9px;border-radius:15px;
  background:var(--lz-white,#ffffff);color:var(--gx-ink);
  border:2px solid var(--gx-ink);
  box-shadow:4px 4px 0 rgba(20,24,31,.10);
  transition:transform .16s var(--lz-ease),box-shadow .16s ease,border-color .16s ease;
  overflow:hidden;
}
.gx-card.is-stall-card{
  background:linear-gradient(180deg,#ffffff 0%,#f7fee8 100%);
}
.gx-card:hover{
  transform:translateY(-3px);
  box-shadow:5px 5px 0 rgba(20,24,31,.18);
}
.gx-card::before,.gx-card::after{
  content:"";position:absolute;width:15px;height:15px;pointer-events:none;z-index:4;
  border-color:var(--gx-ink);border-style:solid;
  opacity:0;transform:scale(.6);
  transition:opacity .16s ease,transform .18s var(--lz-ease);
}
.gx-card::before{left:5px;top:5px;border-width:2.5px 0 0 2.5px;border-top-left-radius:4px}
.gx-card::after{right:5px;bottom:5px;border-width:0 2.5px 2.5px 0;border-bottom-right-radius:4px}
.gx-card.selected{
  border:2.5px solid var(--gx-ink);
  box-shadow:5px 5px 0 var(--gx-accent);
}
.gx-card.selected::before,.gx-card.selected::after{opacity:1;transform:scale(1)}

.gx-card-hd{
  display:flex;align-items:flex-start;justify-content:space-between;gap:7px;z-index:2;min-width:0;
}
.gx-card-name{min-width:0;flex:1}
.gx-card-name b{
  display:block;font:italic 900 16.5px/1.1 var(--font-display);
  color:var(--gx-ink);letter-spacing:.01em;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.gx-card-name small{
  display:block;margin-top:2px;font-size:10px;font-weight:700;color:var(--gx-muted);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.gx-card-status{
  flex:none;display:inline-flex;align-items:center;gap:3.5px;
  padding:3px 7.5px;border-radius:6px;
  font-size:10px;font-weight:900;white-space:nowrap;
  background:var(--lz-surface-soft,#eef2f7);color:var(--gx-ink);
  font-variant-numeric:tabular-nums;
}
.gx-card-status svg{width:11px;height:11px;flex:none}
.gx-card-status.standby{background:var(--lz-surface-soft,#eef2f7);color:#5b6675;font-weight:800}
.gx-card-status.driving{background:var(--gx-ink);color:var(--gx-accent)}
.gx-card-status.locked{background:var(--gx-ink);color:var(--lz-gold,#f59e0b)}
.gx-card-status.can-buy{
  background:var(--gx-accent);color:var(--gx-ink);
  border:1.4px solid var(--gx-ink);
}
.gx-card.is-locked .gx-card-shot img{filter:grayscale(.32) contrast(.96);opacity:.88}

/* 缩略图舞台容器（与角标同级，防止异步换图清空角标） */
.gx-card-shot-wrap{
  position:relative;min-height:0;margin:6px 0 5px;
  display:flex;align-items:stretch;
}
.gx-card-shot{
  position:relative;flex:1;display:grid;place-items:center;min-height:0;overflow:hidden;
  border-radius:10px;
  background:linear-gradient(180deg,#f8fafc 0%,#edf1f6 100%);
  border:1.5px solid rgba(20,24,31,.08);
}
.gx-card-shot img{
  width:100%;height:100%;max-height:100%;object-fit:contain;display:block;
  transition:transform .26s var(--lz-ease);
}
.gx-card:hover .gx-card-shot img,.gx-card.selected .gx-card-shot img{transform:scale(1.05)}
.gx-card-tier{
  position:absolute;left:6px;top:6px;z-index:3;pointer-events:none;
}
.gx-shot-ph{
  width:100%;aspect-ratio:16/9;border-radius:8px;
  background:linear-gradient(110deg,#edf1f6 25%,#ffffff 50%,#edf1f6 75%);
  background-size:200% 100%;animation:gxShimmer 1.4s linear infinite;
}
@keyframes gxShimmer{from{background-position:200% 0}to{background-position:-200% 0}}

/* 卡片收益/定位标签行 */
.gx-card-earn{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  margin-bottom:6px;min-width:0;z-index:2;
}
.gx-earn-pill{
  flex:none;display:inline-flex;align-items:center;gap:3.5px;
  padding:2.5px 7px;border-radius:var(--lz-r-xs,6px);
  background:var(--lz-surface-soft,#eef2f7);color:var(--gx-ink);
  border:1.4px solid rgba(20,24,31,.22);
  font:900 10px/1.15 var(--font-ui);white-space:nowrap;
}
.gx-earn-pill svg{width:11px;height:11px;flex:none}
.gx-earn-pill.is-stall{
  background:var(--gx-accent);color:var(--gx-ink);
  border:1.5px solid var(--gx-ink);
  box-shadow:2px 2px 0 var(--gx-jade);
}
.gx-earn-pill.is-bonus{
  background:var(--gx-jade-bg);color:var(--gx-jade-ink);
  border:1.5px solid var(--gx-jade);
}
.gx-earn-rate{
  flex:none;font-family:var(--font-display);font-size:12px;font-weight:900;
  color:var(--gx-jade-ink);font-variant-numeric:tabular-nums;white-space:nowrap;
}
.gx-earn-snippet{
  flex:1;min-width:0;text-align:right;
  font-size:10px;font-weight:700;color:var(--gx-muted);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}

.gx-card-foot{
  display:flex;align-items:center;justify-content:space-between;gap:8px;z-index:2;
}
.gx-card-stars{display:inline-flex;align-items:center;gap:1.5px;color:var(--lz-gold,#f59e0b)}
.gx-card-stars svg{width:11.5px;height:11.5px}
.gx-class-badge{
  display:inline-flex;align-items:stretch;border-radius:6px;overflow:hidden;
  border:1.6px solid var(--gx-ink);background:#ffffff;
  font-family:var(--font-display);font-weight:900;font-size:11.5px;line-height:1;
}
.gx-class-badge i{font-style:normal;padding:2.5px 6px;color:#ffffff;background:var(--gx-cls,#e5323b)}
.gx-class-badge em{font-style:normal;padding:2.5px 6px;color:var(--gx-ink);font-variant-numeric:tabular-nums}

/* 待解锁扩展空位卡 */
.gx-slot{
  border-radius:15px;border:2px dashed rgba(20,24,31,.18);
  background:rgba(255,255,255,.62);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;
  color:#677384;text-align:center;padding:16px;
}
.gx-slot svg{width:22px;height:22px;opacity:.65}
.gx-slot b{font-size:12.5px;font-weight:800;letter-spacing:.06em;color:var(--gx-ink)}
.gx-slot small{font-family:var(--font-display);font-size:10px;letter-spacing:.12em;color:#677384}

.gx-empty{
  grid-column:1 / -1;grid-row:1 / -1;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;
  color:var(--gx-muted);font-size:14px;font-weight:700;padding:40px;
}

/* 4. 底栏快捷键 */
.gx-keys{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding-top:8px;border-top:2px solid rgba(20,24,31,.08);
  font-size:11.5px;font-weight:600;color:var(--gx-muted);
}
.gx-keys-group{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.gx-key-hint{display:inline-flex;align-items:center;gap:6px}

/* 5. 九号专属空力与解速件样式（严格复用 ui-tokens.css --lz-* Neo-Pop 规范） */
.gx-nb-workshop{
  display:flex;flex-direction:column;gap:9px;
  padding:10px 11px;
  border-radius:var(--lz-r-md,12px);
  background:var(--lz-bg,#f4f6f9);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
}
.gx-nb-head{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  padding-bottom:6px;
  border-bottom:var(--lz-stroke-sm,1.5px) solid var(--lz-border-soft,#cbd5e1);
}
.gx-nb-title{
  display:inline-flex;align-items:center;gap:6px;
  font:900 13px/1.1 var(--font-ui);color:var(--lz-ink,#14181f);
  letter-spacing:.02em;
}
.gx-nb-title svg{width:15px;height:15px;color:var(--lz-ink,#14181f);flex:none}
.gx-nb-tag{
  display:inline-flex;align-items:center;padding:2px 7px;
  border-radius:var(--lz-r-xs,6px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  font:900 10px/1.1 var(--font-display);letter-spacing:.08em;
}
.gx-nb-group{display:flex;flex-direction:column;gap:5px}
.gx-nb-label{
  display:flex;align-items:center;justify-content:space-between;
  font:800 10.5px/1.1 var(--font-ui);color:var(--lz-sub,#5b6675);
  letter-spacing:.04em;
}
.gx-nb-label span{font-family:var(--font-display);font-weight:800;color:var(--lz-muted,#677384);letter-spacing:.08em}

.gx-nb-swatches{
  display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;
}
.gx-nb-glows{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;
}
.gx-nb-chip{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;
  padding:6px 3px 5px;
  border-radius:var(--lz-r-sm,9px);
  background:var(--lz-white,#ffffff);
  color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  text-align:center;
  transition:transform .13s var(--lz-ease),background .13s ease,box-shadow .13s var(--lz-ease);
}
.gx-nb-chip:hover{
  background:var(--lz-lime-soft,#f7fee0);
  transform:translateY(-1px);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
}
.gx-nb-chip:active{transform:translate(1px,1px)}
.gx-nb-chip.is-active{
  background:var(--lz-lime,#ccf73a);
  color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.gx-nb-dot{
  width:16px;height:16px;border-radius:var(--lz-r-pill,999px);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  background:var(--nb-swatch,var(--lz-white));
  flex:none;
}
.gx-nb-dot.is-none{
  background:repeating-linear-gradient(
    -45deg,
    var(--lz-surface-soft,#eef2f7),
    var(--lz-surface-soft,#eef2f7) 3px,
    var(--lz-border-soft,#cbd5e1) 3px,
    var(--lz-border-soft,#cbd5e1) 5px
  );
}
.gx-nb-chip-name{
  font:800 10.5px/1.05 var(--font-ui);color:var(--lz-ink,#14181f);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;
}
.gx-nb-chip-sub{
  font:800 9.5px/1 var(--font-display);
  font-variant-numeric:tabular-nums;
  color:var(--lz-sub,#5b6675);
}
.gx-nb-chip.is-active .gx-nb-chip-sub{color:var(--lz-ink,#14181f)}
.gx-nb-chip.is-owned:not(.is-active) .gx-nb-chip-sub{color:var(--lz-jade-ink,#0c6b58)}

.gx-nb-parts{display:flex;flex-direction:column;gap:5px}
.gx-nb-part{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:7px 9px;
  border-radius:var(--lz-r-sm,9px);
  background:var(--lz-white,#ffffff);
  color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  transition:transform .13s var(--lz-ease),background .13s ease,box-shadow .13s var(--lz-ease);
}
.gx-nb-part:hover{
  background:var(--lz-lime-soft,#f7fee0);
  transform:translateY(-1px);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
}
.gx-nb-part:active{transform:translate(1px,1px)}
.gx-nb-part.is-active{
  background:var(--lz-lime,#ccf73a);
  color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.gx-nb-part-info{display:flex;flex-direction:column;gap:1px;min-width:0}
.gx-nb-part-name{
  font:800 12px/1.15 var(--font-ui);color:var(--lz-ink,#14181f);
}
.gx-nb-part-desc{
  font:600 10px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675);
  font-variant-numeric:tabular-nums;
}
.gx-nb-part.is-active .gx-nb-part-desc{color:var(--lz-ink,#14181f)}
.gx-nb-part-badge{
  flex:none;display:inline-flex;align-items:center;gap:3px;
  padding:3px 7px;border-radius:var(--lz-r-xs,6px);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-ink,#14181f);
  background:var(--lz-surface-soft,#eef2f7);color:var(--lz-ink,#14181f);
  font:900 11px/1 var(--font-display);
  font-variant-numeric:tabular-nums;
}
.gx-nb-part-badge svg{width:11px;height:11px;flex:none}
.gx-nb-part.is-active .gx-nb-part-badge{
  background:var(--lz-white,#ffffff);
  color:var(--lz-ink,#14181f);
}
.gx-nb-part.is-owned:not(.is-active) .gx-nb-part-badge{
  background:var(--lz-jade-bg,#e6faf4);
  color:var(--lz-jade-ink,#0c6b58);
  border-color:var(--lz-jade,#00b894);
}
.gx-spec-ecu{
  display:inline-block;margin-left:4px;padding:1px 5px;
  border-radius:var(--lz-r-xs,6px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.2px solid var(--lz-ink,#14181f);
  font:900 9.5px/1.1 var(--font-display);vertical-align:middle;
}

/* 6. Phase 2 顶栏三模式切换 + 全 18 车潮改工坊 + 桂B车牌定制与周拍 */
.gx-mode-bar{
  display:inline-flex;align-items:center;gap:5px;
  padding:4px;border-radius:11px;
  background:var(--lz-white,#ffffff);
  border:2px solid var(--gx-ink);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
}
.gx-mode-btn{
  all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  padding:6px 12px;border-radius:8px;white-space:nowrap;
  font:900 12.5px/1 var(--font-ui);color:var(--gx-muted);
  transition:background .14s,color .14s,transform .12s,box-shadow .14s;
}
.gx-mode-btn svg{width:14px;height:14px;flex:none}
.gx-mode-btn:hover{color:var(--gx-ink);background:var(--lz-surface-soft,#eef2f7)}
.gx-mode-btn.active{
  background:var(--gx-ink);color:var(--gx-accent);
  box-shadow:2px 2px 0 var(--gx-accent);
}
.gx-tabs[hidden],.gx-rail[hidden],.gx-workshop-view[hidden],.gx-plates-view[hidden]{display:none!important}
.gx-stall-tier{cursor:pointer;transition:transform .12s,box-shadow .12s,border-color .12s}
.gx-stall-tier:hover{transform:translateY(-1px);border-color:var(--gx-ink);box-shadow:3px 3px 0 rgba(20,24,31,.16)}
.gx-stall-tier.is-previewing{outline:2.5px solid var(--gx-ink);background:#fbffe6}

/* 详情栏快捷入口与车牌铭牌 */
.gx-plate-chip{
  display:inline-flex;align-items:center;gap:5px;
  padding:3px 9px;border-radius:6px;
  background:#18478a;color:#ffffff;border:1.6px solid var(--gx-ink);
  font:900 11.5px/1.1 var(--font-display);letter-spacing:.05em;
  box-shadow:2px 2px 0 rgba(20,24,31,.16);
}
.gx-plate-chip.style-gold{background:#18140d;color:#fde68a;border-color:#f59e0b}
.gx-plate-chip.style-emerald_gold{background:#e8fcef;color:#064e3b;border-color:#059669}
.gx-plate-chip.style-lime{background:#ccf73a;color:#14181f;border-color:#14181f}
.gx-plate-chip.style-bauhinia{background:#fff0f6;color:#831843;border-color:#d6336c}
.gx-plate-chip.style-panda{background:#ffffff;color:#14181f;border-color:#14181f}

.gx-quick-mod-row{display:grid;grid-template-columns:1fr 1fr;gap:7px}
.gx-quick-mod-btn{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:8px 10px;border-radius:9px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
  font:900 12px/1 var(--font-ui);
  transition:transform .12s,background .14s,box-shadow .14s;
}
.gx-quick-mod-btn.is-ghost{
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 rgba(20,24,31,.14);
}
.gx-quick-mod-btn svg{width:14px;height:14px;flex:none}
.gx-quick-mod-btn:hover{transform:translateY(-1px);background:var(--lz-lime-hi,#dbff5c)}

/* 右侧全 18 车潮改工坊面板 */
.gx-workshop-view{
  display:flex;flex-direction:column;gap:12px;min-height:0;
  overflow-y:auto;padding:4px 6px 12px 2px;
  scrollbar-width:thin;scrollbar-color:rgba(20,24,31,.26) transparent;
}
.gx-workshop-view::-webkit-scrollbar{width:6px}
.gx-workshop-view::-webkit-scrollbar-thumb{background:rgba(20,24,31,.24);border-radius:4px}

.gx-ws-bar{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:10px 14px;
}
.gx-ws-veh-strip{
  display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;max-width:100%;padding:2px 0;
}
.gx-ws-veh-strip::-webkit-scrollbar{display:none}
.gx-ws-veh-pill{
  all:unset;cursor:pointer;white-space:nowrap;
  display:inline-flex;align-items:center;gap:5px;
  padding:5px 10px;border-radius:8px;
  background:var(--lz-surface-soft,#eef2f7);color:var(--gx-ink);
  border:1.6px solid rgba(20,24,31,.22);
  font:800 11.5px/1.1 var(--font-ui);
  transition:background .13s,color .13s,border-color .13s;
}
.gx-ws-veh-pill:hover{border-color:var(--gx-ink);background:#ffffff}
.gx-ws-veh-pill.active{
  background:var(--gx-ink);color:var(--gx-accent);border-color:var(--gx-ink);
  box-shadow:2px 2px 0 var(--gx-accent);
}
.gx-ws-veh-pill.is-locked{opacity:.52}

.gx-ws-card{
  padding:12px 14px;display:flex;flex-direction:column;gap:9px;
}
.gx-ws-card-hd{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding-bottom:7px;border-bottom:1.5px solid rgba(20,24,31,.09);
}
.gx-ws-card-title{
  display:inline-flex;align-items:center;gap:7px;
  font:900 13.5px/1.1 var(--font-ui);color:var(--gx-ink);
}
.gx-ws-card-title svg{width:15px;height:15px;flex:none}
.gx-ws-card-sub{
  font:800 10.5px/1 var(--font-display);letter-spacing:.1em;color:var(--gx-muted);
}

.gx-ws-grid{
  display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px;
}
.gx-ws-grid.is-wide{
  grid-template-columns:repeat(auto-fill,minmax(174px,1fr));
}
.gx-ws-item{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:flex;flex-direction:column;gap:5px;
  padding:9px 10px;border-radius:10px;
  background:var(--lz-bg,#f4f6f9);color:var(--gx-ink);
  border:1.8px solid rgba(20,24,31,.24);
  box-shadow:2px 2px 0 rgba(20,24,31,.09);
  transition:transform .13s var(--lz-ease),background .13s,border-color .13s,box-shadow .13s;
}
.gx-ws-item:hover{
  background:#ffffff;border-color:var(--gx-ink);transform:translateY(-1px);
  box-shadow:3px 3px 0 rgba(20,24,31,.16);
}
.gx-ws-item.is-active{
  background:var(--lz-lime,#ccf73a);color:var(--gx-ink);
  border:2px solid var(--gx-ink);box-shadow:3px 3px 0 var(--gx-ink);
}
.gx-ws-item.is-owned:not(.is-active){
  background:#ffffff;border-color:var(--gx-jade);
}
.gx-ws-item-top{display:flex;align-items:center;justify-content:space-between;gap:6px}
.gx-ws-swatch{
  width:20px;height:20px;border-radius:50%;flex:none;
  border:1.8px solid var(--gx-ink);
  background:var(--ws-sw,#ffffff);
}
.gx-ws-swatch.is-chameleon{
  background:linear-gradient(135deg,#38bdf8 0%,#ccf73a 50%,#f472b6 100%);
}
.gx-ws-swatch.is-breath{
  background:linear-gradient(135deg,#ccf73a 0%,#22d3ee 50%,#f472b6 100%);
}
.gx-ws-swatch.is-none{
  background:repeating-linear-gradient(-45deg,#eef2f7,#eef2f7 3px,#cbd5e1 3px,#cbd5e1 5px);
}
.gx-ws-badge{
  font:900 10.5px/1 var(--font-display);font-variant-numeric:tabular-nums;
  padding:2.5px 6px;border-radius:5px;
  background:rgba(20,24,31,.08);color:var(--gx-ink);white-space:nowrap;
}
.gx-ws-item.is-active .gx-ws-badge{background:var(--gx-ink);color:var(--gx-accent)}
.gx-ws-item.is-owned:not(.is-active) .gx-ws-badge{background:var(--gx-jade-bg);color:var(--gx-jade-ink)}
.gx-ws-name{font:800 12px/1.2 var(--font-ui);color:var(--gx-ink)}
.gx-ws-desc{font:600 10.5px/1.3 var(--font-ui);color:var(--gx-muted);font-variant-numeric:tabular-nums}
.gx-ws-item.is-active .gx-ws-desc{color:var(--gx-ink)}

/* 摆摊车 Lv.1-5 升级区块 */
.gx-stall-card{
  background:linear-gradient(135deg,#f8fee6 0%,#ecfdf5 100%);
  border:2px solid var(--gx-ink);box-shadow:4px 4px 0 var(--gx-jade);
}
.gx-stall-tiers{
  display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;
}
@media (max-width:960px){.gx-stall-tiers{grid-template-columns:repeat(2,minmax(0,1fr))}}
.gx-stall-tier{
  padding:8px 9px;border-radius:10px;display:flex;flex-direction:column;gap:4px;
  background:#ffffff;border:1.8px solid rgba(20,24,31,.2);
}
.gx-stall-tier.is-done{border-color:var(--gx-jade);background:var(--gx-jade-bg)}
.gx-stall-tier.is-next{border:2px solid var(--gx-ink);box-shadow:3px 3px 0 var(--gx-accent)}
.gx-stall-tier b{font:900 12px/1.1 var(--font-display);color:var(--gx-ink);font-variant-numeric:tabular-nums}
.gx-stall-tier span{font:800 11px/1.2 var(--font-ui);color:var(--gx-ink)}
.gx-stall-tier small{font:600 10px/1.3 var(--font-ui);color:var(--gx-muted);font-variant-numeric:tabular-nums}
.gx-stall-upgrade-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding-top:4px;
}

/* 桂B车牌定制与每周靓号拍卖右侧工作区（配合左侧实时 3D 车尾特写） */
.gx-plates-view{
  display:flex;flex-direction:column;gap:12px;min-height:0;
  overflow-y:auto;padding:4px 6px 12px 2px;
  scrollbar-width:thin;scrollbar-color:rgba(20,24,31,.26) transparent;
}
.gx-plates-view::-webkit-scrollbar{width:6px}
.gx-plates-view::-webkit-scrollbar-thumb{background:rgba(20,24,31,.24);border-radius:4px}
.gx-plates-col{
  display:flex;flex-direction:column;gap:11px;flex:none;
  padding:13px 15px;
}
.gx-auction-card{
  cursor:pointer;transition:transform .12s,box-shadow .12s;
}
.gx-auction-card:hover{
  transform:translateY(-1px);box-shadow:4px 4px 0 rgba(20,24,31,.2);
}

.gx-plate-preview-stage{
  display:grid;place-items:center;padding:18px 14px;border-radius:12px;
  background:radial-gradient(circle at 50% 45%,#ffffff 0%,#e7edf5 100%);
  border:2px solid var(--gx-ink);
}
.gx-plate-render{
  min-width:236px;padding:12px 20px;border-radius:10px;text-align:center;
  font:900 30px/1 var(--font-display);letter-spacing:.08em;
  border:3px solid #ffffff;outline:2.5px solid var(--gx-ink);
  box-shadow:4px 4px 0 rgba(20,24,31,.22);
  background:linear-gradient(180deg,#1c4f99 0%,#12376e 100%);color:#ffffff;
}
.gx-plate-render.style-emerald_gold{
  background:linear-gradient(180deg,#f0fdf4 0%,#34d399 100%);color:#064e3b;border-color:#059669;
}
.gx-plate-render.style-gold{
  background:linear-gradient(180deg,#241c0e 0%,#45300c 100%);color:#fde68a;border-color:#fbbf24;
}
.gx-plate-render.style-panda{
  background:#ffffff;color:#14181f;border-color:#14181f;
}
.gx-plate-render.style-lime{
  background:#ccf73a;color:#14181f;border-color:#14181f;
}
.gx-plate-render.style-bauhinia{
  background:linear-gradient(180deg,#fff0f6 0%,#fbcfe8 100%);color:#831843;border-color:#d6336c;
}
.gx-plate-render.is-mini{
  min-width:128px;padding:6px 12px;font-size:18px;border-width:2px;box-shadow:2px 2px 0 rgba(20,24,31,.18);
}

.gx-plate-plans{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.gx-plate-plan{
  all:unset;box-sizing:border-box;cursor:pointer;
  padding:9px 10px;border-radius:10px;display:flex;flex-direction:column;gap:4px;
  background:var(--lz-bg,#f4f6f9);border:1.8px solid rgba(20,24,31,.22);
}
.gx-plate-plan.active{
  background:var(--lz-lime,#ccf73a);border:2px solid var(--gx-ink);
  box-shadow:3px 3px 0 var(--gx-ink);
}
.gx-plate-plan b{font:900 12.5px/1.1 var(--font-ui);color:var(--gx-ink)}
.gx-plate-plan span{font:900 14px/1 var(--font-display);color:var(--gx-ink);font-variant-numeric:tabular-nums}
.gx-plate-plan small{font:600 10.5px/1.3 var(--font-ui);color:var(--gx-muted)}
.gx-plate-plan.active small{color:var(--gx-ink)}

.gx-plate-input-row{
  display:flex;align-items:center;gap:8px;
}
.gx-plate-prefix{
  padding:9px 11px;border-radius:9px;background:var(--gx-ink);color:var(--gx-accent);
  font:900 14px/1 var(--font-display);letter-spacing:.06em;flex:none;
}
.gx-plate-input{
  flex:1;min-width:0;padding:9px 11px;border-radius:9px;
  border:2px solid var(--gx-ink);background:#ffffff;color:var(--gx-ink);
  font:900 15px/1 var(--font-display);letter-spacing:.12em;text-transform:uppercase;
}
.gx-plate-input:focus{outline:none;box-shadow:0 0 0 3px rgba(204,247,58,.5)}

.gx-owned-plates{display:flex;flex-direction:column;gap:7px}
.gx-owned-plate-row{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 10px;border-radius:10px;background:var(--lz-bg,#f4f6f9);
  border:1.6px solid rgba(20,24,31,.2);
}
.gx-owned-plate-row.is-equipped{
  background:var(--lz-lime-soft,#f7fee0);border:2px solid var(--gx-ink);
}

.gx-auction-grid{
  display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;
}
.gx-auction-card{
  padding:11px 12px;border-radius:12px;display:flex;flex-direction:column;gap:8px;
  background:var(--lz-bg,#f4f6f9);border:2px solid var(--gx-ink);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
}
.gx-auction-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.gx-auction-meta{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font:700 11.5px/1.2 var(--font-ui);color:var(--gx-muted);font-variant-numeric:tabular-nums;
}
.gx-auction-meta b{font:900 16px/1 var(--font-display);color:var(--gx-ink)}
.gx-auction-bid-row{display:flex;gap:6px;align-items:center}
.gx-auction-bid-input{
  width:98px;padding:7px 8px;border-radius:8px;border:1.8px solid var(--gx-ink);
  background:#ffffff;color:var(--gx-ink);
  font:900 13px/1 var(--font-display);font-variant-numeric:tabular-nums;
}

/* 7. 移动端与触控响应式适配（零死区覆盖竖屏/短横屏/夸克超矮视口，严守桌面 1440x900 0 改动） */
#lz-garage .gx-actions-block[hidden]{display:none!important}
#lz-garage .gx-btn-primary,
#lz-garage .gx-btn-sec,
#lz-garage .gx-btn-recall,
#lz-garage .gx-btn-econ,
#lz-garage .gx-close,
#lz-garage .gx-card,
#lz-garage .gx-mode-btn,
#lz-garage .gx-tab,
#lz-garage .gx-quick-mod-btn{
  touch-action:manipulation;
}
body.lz-touch-active #lz-garage .gx-keys,
body.lz-touch-active #lz-garage .gx-nav-key{
  display:none;
}
@media (pointer:coarse){
  #lz-garage .gx-keys,
  #lz-garage .gx-nav-key{
    display:none;
  }
}
/* 桌面小屏笔记本安全保护（601px~700px 高度，不触及 1440x900 标准桌面） */
@media (max-height:700px) and (min-height:601px){
  #lz-garage .gx-live-stage{height:168px}
  #lz-garage .gx-body.is-customizing .gx-live-stage{height:224px}
}
`;

const GARAGE_PORTRAIT_RULES = `
  &{
    padding:0;align-items:stretch;justify-content:stretch;
  }
  & .gx-shell{
    width:100%;max-width:100%;height:100%;max-height:100%;
    border-radius:0;border:0;box-shadow:none;box-sizing:border-box;
    padding:calc(6px + env(safe-area-inset-top,0px)) 10px calc(6px + env(safe-area-inset-bottom,0px));
    grid-template-rows:auto auto minmax(0,1fr);
    gap:6px;overflow:hidden;
  }
  & .gx-keys{display:none}
  & .gx-top{
    display:grid;
    grid-template-columns:auto minmax(0,1fr);
    grid-template-areas:"brand right" "modes modes";
    align-items:center;gap:6px 8px;padding-bottom:6px;min-width:0;
  }
  & .gx-top > div:first-child{grid-area:brand;min-width:0}
  & .gx-eyebrow{display:none}
  & .gx-title{margin-top:0;font-size:20px;line-height:1;white-space:nowrap}
  & .gx-top-right{
    grid-area:right;display:flex;align-items:center;justify-content:flex-end;
    gap:6px;flex-wrap:nowrap;min-width:0;
  }
  & .gx-valuation,
  & .gx-multi-badge,
  & .gx-count{display:none!important}
  & .gx-coins{
    padding:4px 8px 4px 7px;gap:4px;transform:none;
    box-shadow:2px 2px 0 var(--gx-accent);flex-shrink:0;
  }
  & .gx-coins > *{transform:none}
  & .gx-coins svg{width:13px;height:13px}
  & .gx-coins b{font-size:13.5px}
  & .gx-coins span{display:none}
  & .gx-recall-all{
    padding:5px 7px;font-size:10.5px;white-space:nowrap;flex-shrink:0;
  }
  & .gx-recall-all span{display:none}
  & .gx-close{width:40px;height:40px;flex-shrink:0}
  & .gx-mode-bar{
    grid-area:modes;display:flex;width:100%;max-width:100%;box-sizing:border-box;
    overflow-x:auto;scrollbar-width:none;gap:4px;padding:3px;
    box-shadow:2px 2px 0 rgba(20,24,31,.12);
  }
  & .gx-mode-bar::-webkit-scrollbar{display:none}
  & .gx-mode-btn{
    flex:1 0 auto;justify-content:center;padding:6px 8px;font-size:11.5px;gap:4px;
  }
  & .gx-mode-btn svg{width:13px;height:13px}

  & .gx-tabs{
    display:flex;flex-wrap:wrap;align-items:center;gap:5px;
    padding:5px 7px;border-radius:11px;min-width:0;max-width:100%;box-sizing:border-box;
  }
  & .gx-nav-key,
  & .gx-tabs-div{display:none}
  & .gx-tablist{flex:1 1 100%;order:1;padding:1px 0 3px}
  & .gx-tab{padding:5px 10px;font-size:11.5px;gap:4px}
  & .gx-search{
    flex:1 1 100%;order:2;width:100%;box-sizing:border-box;padding:5px 8px;
  }
  & .gx-search input{font-size:12px}

  & .gx-body,
  & .gx-body.is-customizing{
    grid-template-columns:minmax(0,1fr);
    grid-template-rows:auto minmax(0,1fr);
    gap:7px;min-height:0;overflow:hidden;
  }
  & .gx-detail{min-width:0;border-radius:13px;box-shadow:3px 3px 0 rgba(20,24,31,.10)}
  & .gx-live-stage,
  & .gx-body.is-customizing .gx-live-stage{height:clamp(104px,17.5vh,148px);flex:none}
  & .gx-live-top{top:6px;left:7px;right:7px;gap:5px}
  & .gx-live-pill{
    font-size:9.5px;padding:3px 7px;max-width:68%;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  }
  & .gx-live-dark-btn{font-size:9.5px;padding:3.5px 7px;white-space:nowrap;flex-shrink:0}
  & .gx-live-presets{
    left:6px;right:6px;bottom:6px;gap:4px;
    flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;
    scrollbar-width:none;pointer-events:auto;
  }
  & .gx-live-presets::-webkit-scrollbar{display:none}
  & .gx-live-preset-btn{padding:3.5px 8px;font-size:9.5px;flex-shrink:0}

  & .gx-detail-scroll{
    flex:0 1 auto;max-height:clamp(56px,10.5vh,88px);padding:5px 10px;gap:4px;
    -webkit-overflow-scrolling:touch;
  }
  & .gx-body.is-customizing .gx-detail-scroll{display:none}
  & .gx-hero{padding-bottom:5px}
  & .gx-hero-name{margin-top:2px;font-size:18px}
  & .gx-hero-en{margin-top:1px;font-size:10px}
  & .gx-quick-mod-btn{padding:6px 8px;font-size:11px;gap:4px}

  & .gx-actions{flex:none;position:relative;z-index:4;padding:7px 10px;gap:6px}
  & [data-gx-drive-actions]:not([hidden]){display:flex;gap:6px;align-items:stretch}
  & [data-gx-drive-actions] > .gx-btn-primary{
    width:auto!important;flex:1.15;min-height:40px;padding:8px 10px;font-size:12.5px;gap:5px;
    box-shadow:2px 2px 0 #14181f;white-space:nowrap;box-sizing:border-box;
  }
  & .gx-btn-primary small{display:none}
  & [data-gx-drive-actions] > .gx-btn-row{margin-top:0!important;flex:1;gap:5px}
  & .gx-btn-sec,
  & .gx-btn-recall{
    min-height:40px;padding:8px 8px;font-size:12px;gap:4px;white-space:nowrap;box-sizing:border-box;
  }
  & .gx-btn-econ{min-height:40px;padding:9px 12px;font-size:13px;box-sizing:border-box}

  & .gx-rail{
    display:block;min-width:0;min-height:0;
    overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:2px 2px 10px;
  }
  & .gx-grid{
    display:grid;grid-auto-flow:row;
    grid-template-columns:repeat(2,minmax(0,1fr));
    grid-template-rows:none;grid-auto-columns:auto;
    gap:8px;min-height:0;width:100%;
  }
  & .gx-card{
    padding:8px 8px 7px;border-radius:12px;min-width:0;max-width:100%;
    grid-template-rows:auto 80px auto auto;
    box-shadow:3px 3px 0 rgba(20,24,31,.10);
  }
  & .gx-card-hd{gap:4px;align-items:center}
  & .gx-card-name b{font-size:13px}
  & .gx-card-name small{display:none}
  & .gx-card-status{padding:2px 5px;font-size:9px;gap:2.5px}
  & .gx-card-shot-wrap{margin:4px 0;height:72px;overflow:hidden}
  & .gx-card-tier{left:4px;top:4px;padding:1.5px 5px;font-size:9px}
  & .gx-card-earn{margin-bottom:4px;gap:4px}
  & .gx-earn-pill{padding:2px 5px;font-size:9px}
  & .gx-earn-snippet{display:none}
  & .gx-earn-rate{font-size:10.5px}
  & .gx-card-stars svg{width:9.5px;height:9.5px}
  & .gx-class-badge{font-size:10px}
  & .gx-slot{min-height:124px;padding:10px}

  & .gx-workshop-view,
  & .gx-plates-view{
    min-width:0;overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:2px 2px 10px;gap:8px;
  }
  & .gx-ws-bar{padding:8px 10px;gap:6px}
  & .gx-ws-card{padding:10px;gap:7px}
  & .gx-ws-grid,
  & .gx-ws-grid.is-wide{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  & .gx-plates-col{padding:10px;gap:8px}
  & .gx-plate-preview-stage{padding:10px}
  & .gx-plate-render{min-width:176px;padding:8px 14px;font-size:22px}
  & .gx-plate-plans{grid-template-columns:1fr;gap:6px}
  & .gx-plate-input-row{gap:6px}
  & .gx-plate-prefix{padding:8px 9px;font-size:13px}
  & .gx-owned-plate-row{flex-wrap:wrap}
  & .gx-auction-grid{grid-template-columns:minmax(0,1fr);gap:8px}
  & .gx-auction-bid-row{flex-wrap:wrap}
  & .gx-auction-bid-input{flex:1;min-width:84px;width:auto}
`;

const GARAGE_LANDSCAPE_RULES = `
  &{
    padding:0;align-items:stretch;justify-content:stretch;
  }
  & .gx-shell{
    width:100%;max-width:100%;height:100%;max-height:100%;
    border-radius:0;border:0;box-shadow:none;box-sizing:border-box;
    padding:max(5px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(5px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));
    grid-template-rows:auto auto minmax(0,1fr);
    gap:5px;overflow:hidden;
  }
  & .gx-keys{display:none}
  & .gx-top{
    display:flex;align-items:center;justify-content:space-between;
    gap:8px;flex-wrap:nowrap;padding-bottom:4px;min-width:0;
  }
  & .gx-eyebrow{display:none}
  & .gx-title{margin-top:0;font-size:19px;line-height:1;white-space:nowrap}
  & .gx-mode-bar{
    padding:2px;gap:3px;flex:0 1 auto;min-width:0;overflow-x:auto;scrollbar-width:none;
    box-shadow:2px 2px 0 rgba(20,24,31,.12);
  }
  & .gx-mode-bar::-webkit-scrollbar{display:none}
  & .gx-mode-btn{padding:5px 9px;font-size:11px;gap:4px}
  & .gx-mode-btn svg{width:12px;height:12px}
  & .gx-top-right{gap:6px;flex-wrap:nowrap;flex-shrink:0}
  & .gx-valuation,
  & .gx-multi-badge,
  & .gx-count{display:none!important}
  & .gx-coins{
    padding:4px 8px;gap:4px;transform:none;box-shadow:2px 2px 0 var(--gx-accent);
  }
  & .gx-coins > *{transform:none}
  & .gx-coins svg{width:13px;height:13px}
  & .gx-coins b{font-size:13px}
  & .gx-coins span{display:none}
  & .gx-recall-all{padding:4px 7px;font-size:10.5px;white-space:nowrap}
  & .gx-close{width:34px;height:34px;flex-shrink:0}

  & .gx-tabs{
    padding:3px 6px;gap:6px;border-radius:10px;min-width:0;
  }
  & .gx-nav-key,
  & .gx-tabs-div{display:none}
  & .gx-tablist{padding:1px 0 2px}
  & .gx-tab{padding:4px 9px;font-size:11px;gap:4px}
  & .gx-search{width:146px;padding:4px 7px}
  & .gx-search input{font-size:11px}

  & .gx-body,
  & .gx-body.is-customizing{
    grid-template-columns:minmax(268px,38%) minmax(0,1fr);
    gap:10px;min-height:0;overflow:hidden;
  }
  & .gx-detail{min-width:0;min-height:0;border-radius:12px;overflow:hidden}
  & .gx-live-stage{
    flex:0 1 clamp(68px,34vh,136px);
    height:clamp(68px,34vh,136px);
    min-height:64px;max-height:136px;
  }
  & .gx-body.is-customizing .gx-live-stage{
    flex:0 1 clamp(80px,42vh,176px);
    height:clamp(80px,42vh,176px);
    min-height:72px;max-height:176px;
  }
  & .gx-live-top{top:5px;left:6px;right:6px;gap:5px}
  & .gx-live-pill{
    font-size:9.5px;padding:3px 7px;max-width:68%;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  }
  & .gx-live-dark-btn{font-size:9.5px;padding:3px 7px;white-space:nowrap;flex-shrink:0}
  & .gx-live-presets{
    left:6px;right:6px;bottom:5px;gap:3px;
    flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;
    scrollbar-width:none;pointer-events:auto;
  }
  & .gx-live-presets::-webkit-scrollbar{display:none}
  & .gx-live-preset-btn{padding:3px 7px;font-size:9.5px;flex-shrink:0}

  & .gx-detail-scroll{
    flex:1 1 0;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:6px 10px;gap:5px;
  }
  & .gx-hero{padding-bottom:5px}
  & .gx-hero-name{margin-top:2px;font-size:17px}
  & .gx-hero-en{margin-top:1px;font-size:9.5px}
  & .gx-quick-mod-btn{padding:6px 8px;font-size:11px;gap:4px}

  & .gx-actions{flex:none;position:relative;z-index:4;padding:6px 10px;gap:5px}
  & [data-gx-drive-actions]:not([hidden]){display:flex;gap:6px;align-items:stretch}
  & [data-gx-drive-actions] > .gx-btn-primary{
    width:auto!important;flex:1.15;padding:7px 9px;font-size:12px;gap:5px;
    box-shadow:2px 2px 0 #14181f;white-space:nowrap;box-sizing:border-box;
  }
  & .gx-btn-primary small{display:none}
  & [data-gx-drive-actions] > .gx-btn-row{margin-top:0!important;flex:1;gap:5px}
  & .gx-btn-sec,
  & .gx-btn-recall{
    padding:7px 8px;font-size:11.5px;gap:4px;white-space:nowrap;box-sizing:border-box;
  }
  & .gx-btn-econ{padding:8px 10px;font-size:12.5px;box-sizing:border-box}

  & .gx-rail{
    display:block;min-width:0;min-height:0;
    overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:2px 4px 8px 2px;
  }
  & .gx-grid{
    display:grid;grid-auto-flow:row;
    grid-template-columns:repeat(2,minmax(0,1fr));
    grid-template-rows:none;grid-auto-columns:auto;
    gap:8px;min-height:0;width:100%;
  }
  & .gx-card{
    padding:8px 9px 7px;border-radius:12px;min-width:0;
    grid-template-rows:auto 84px auto auto;
    box-shadow:3px 3px 0 rgba(20,24,31,.10);
  }
  & .gx-card-name b{font-size:13.5px}
  & .gx-card-name small{font-size:9.5px}
  & .gx-card-status{padding:2px 6px;font-size:9.5px}
  & .gx-card-shot-wrap{margin:4px 0;height:76px;overflow:hidden}
  & .gx-card-tier{left:4px;top:4px;padding:1.5px 5.5px;font-size:9px}
  & .gx-card-earn{margin-bottom:4px;gap:4px}
  & .gx-earn-pill{padding:2px 6px;font-size:9.5px}
  & .gx-earn-rate{font-size:11px}
  & .gx-card-stars svg{width:10px;height:10px}
  & .gx-class-badge{font-size:10.5px}
  & .gx-slot{min-height:132px;padding:10px}

  & .gx-workshop-view,
  & .gx-plates-view{
    min-width:0;overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;
    padding:2px 4px 8px 2px;gap:8px;
  }
  & .gx-ws-bar{padding:7px 10px;gap:6px}
  & .gx-ws-card{padding:9px 10px;gap:7px}
  & .gx-ws-grid{grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px}
  & .gx-plates-col{padding:10px;gap:8px}
  & .gx-plate-preview-stage{padding:10px}
  & .gx-plate-render{min-width:168px;padding:7px 14px;font-size:21px}
  & .gx-auction-grid{grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
`;

const GARAGE_ULTRASHORT_LANDSCAPE_RULES = `
  & .gx-shell{
    padding:max(4px,env(safe-area-inset-top,0px)) max(8px,env(safe-area-inset-right,0px)) max(4px,env(safe-area-inset-bottom,0px)) max(8px,env(safe-area-inset-left,0px));
    gap:4px;
  }
  & .gx-top{padding-bottom:3px;gap:6px}
  & .gx-title{font-size:17px}
  & .gx-close{width:32px;height:32px}
  & .gx-tabs{padding:2px 5px;gap:4px;border-radius:8px}
  & .gx-tab{padding:3px 7px;font-size:10.5px}
  & .gx-search{display:none}
  & .gx-live-stage{
    flex:1 1 84px;height:auto;min-height:64px;max-height:112px;
  }
  & .gx-body.is-customizing .gx-live-stage{
    flex:1 1 96px;height:auto;min-height:72px;max-height:132px;
  }
  & .gx-live-presets{display:none}
  & .gx-detail-scroll{
    flex:1 1 0;min-height:0;max-height:none;padding:4px 8px;gap:3px;
  }
  & .gx-hero{padding-bottom:3px;border-bottom-width:1px}
  & .gx-hero-meta,
  & .gx-hero-en,
  & .gx-quick-mod-row{display:none}
  & .gx-hero-name{margin-top:0;font-size:15px}
  & .gx-actions{padding:5px 8px;gap:4px}
  & [data-gx-drive-actions] > .gx-btn-primary,
  & .gx-btn-sec,
  & .gx-btn-recall,
  & .gx-btn-econ{padding:6px 8px;font-size:11.5px}
  & .gx-card{padding:6px 7px 6px;grid-template-rows:auto 62px auto auto}
  & .gx-card-shot-wrap{height:56px;margin:3px 0}
`;

function scopeGarageRules(prefix, rules) {
  return rules.replace(/(^|\n)(\s*)&/g, `$1$2${prefix}`);
}

const GARAGE_RESPONSIVE_CSS = `
@media (max-width:768px) and (orientation:portrait){
${scopeGarageRules('#lz-garage.gx', GARAGE_PORTRAIT_RULES)}
}
@media (orientation:portrait) and (pointer:coarse){
${scopeGarageRules('#lz-garage.gx', GARAGE_PORTRAIT_RULES)}
}
@media (orientation:portrait){
${scopeGarageRules('body.lz-touch-active #lz-garage.gx', GARAGE_PORTRAIT_RULES)}
}
@media (max-height:600px) and (orientation:landscape){
${scopeGarageRules('#lz-garage.gx', GARAGE_LANDSCAPE_RULES)}
}
@media (orientation:landscape) and (pointer:coarse){
${scopeGarageRules('#lz-garage.gx', GARAGE_LANDSCAPE_RULES)}
}
@media (orientation:landscape){
${scopeGarageRules('body.lz-touch-active #lz-garage.gx', GARAGE_LANDSCAPE_RULES)}
}
/* 超矮横屏保护（如夸克/Chrome 顶底工具栏挤压至 260px~360px 高度）：强制保证 3D 展台与召唤按钮完整可点 */
@media (max-height:360px) and (orientation:landscape){
${scopeGarageRules('#lz-garage.gx', GARAGE_ULTRASHORT_LANDSCAPE_RULES)}
${scopeGarageRules('body.lz-touch-active #lz-garage.gx', GARAGE_ULTRASHORT_LANDSCAPE_RULES)}
}
`;

const DEFAULT_VEHICLE_ID = 'ninebot';

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderStars(count) {
  const n = Math.max(1, Math.min(6, Number(count) || 1));
  let out = '';
  for (let i = 0; i < n; i++) out += ICON.star;
  return out;
}

function formatCoins(amount) {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  return `¥${n.toLocaleString('zh-CN')}`;
}

function resolveSafeVehicleId(id) {
  if (id && getVehicleDef(id)) return id;
  return getVehicleDef(DEFAULT_VEHICLE_ID) ? DEFAULT_VEHICLE_ID : VEHICLE_CATALOG[0]?.id || null;
}

export function createGarageMenu({
  engine,
  player,
  hud,
  emoteWheel = null,
  sound = null,
  progressStore = null,
  authClient = null,
  onNinebotModsChange = null,
  onVehicleModsChange = null,
  onPlateChange = null,
  onStallUpgrade = null,
} = {}) {
  const sfx = () => sound || (typeof window !== 'undefined' ? window.__LZ_SOUND__ : null);
  const getAuth = () => authClient || (typeof window !== 'undefined' ? window.__LZ_AUTH_CLIENT__ : null);
  let styleEl = document.getElementById('lz-garage-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'lz-garage-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = CSS + GARAGE_RESPONSIVE_CSS;

  const root = document.createElement('div');
  root.id = 'lz-garage';
  root.className = 'gx';
  root.hidden = true;
  root.innerHTML = `
    <div class="gx-backdrop" data-gx-close></div>
    <div class="gx-shell">
      <header class="gx-top">
        <div>
          <div class="gx-eyebrow">LIUZHOU GARAGE · 全${VEHICLE_CATALOG.length}车潮改工坊与桂B靓号</div>
          <div class="gx-title">柳州车库</div>
        </div>
        <div class="gx-mode-bar" role="tablist" aria-label="车库模式切换">
          <button type="button" class="gx-mode-btn active" data-gx-mode="showroom">${ICON.bolt}<span>展车厅</span></button>
          <button type="button" class="gx-mode-btn" data-gx-mode="workshop">${ICON.wrench}<span>全车潮改工坊</span></button>
          <button type="button" class="gx-mode-btn" data-gx-mode="plates">${ICON.plate}<span>桂B车牌与周拍</span></button>
        </div>
        <div class="gx-top-right">
          <span class="gx-multi-badge" data-gx-multi hidden>多车同框</span>
          <button type="button" class="gx-recall-all" data-gx-recall-all hidden title="将场上全部载具收回柳州车库">${ICON.recall}<span>全部收回</span></button>
          <div class="gx-valuation" data-gx-valuation hidden title="车库载具总估值与个人总身价">
            ${ICON.asset}
            <div class="gx-val-seg"><span>车库估值</span><b data-gx-garage-val>¥0</b></div>
            <i class="gx-val-sep" aria-hidden="true"></i>
            <div class="gx-val-seg is-total"><span>总身价</span><b data-gx-networth-val>¥${STARTING_COINS}</b></div>
          </div>
          <div class="gx-coins" data-gx-coins hidden title="当前柳州币余额">${ICON.coin}<b data-gx-coins-val>¥${STARTING_COINS}</b><span>柳币</span></div>
          <div class="gx-count"><span data-gx-count-lbl>已收录</span> <b data-gx-owned>${VEHICLE_CATALOG.length}</b> / <span data-gx-total>${VEHICLE_CATALOG.length}</span></div>
          <button type="button" class="gx-close" data-gx-close title="关闭车库 (U / Esc)">${ICON.close}</button>
        </div>
      </header>

      <div class="gx-tabs gx-glass" data-gx-tabs-wrap>
        <button type="button" class="gx-nav-key" data-gx-cat-nav="-1" title="上一分类 (Q)">Q</button>
        <div class="gx-tablist" data-gx-tablist>
          <div class="gx-tab-indicator" data-gx-indicator></div>
        </div>
        <button type="button" class="gx-nav-key" data-gx-cat-nav="1" title="下一分类 (E)">E</button>
        <div class="gx-tabs-div"></div>
        <div class="gx-search">
          ${ICON.search}
          <input type="text" placeholder="搜索载具 / 摆摊 / 阶梯 / 特性…" data-gx-search />
          <button type="button" class="gx-search-clr" data-gx-search-clr hidden title="清空搜索">${ICON.close}</button>
        </div>
      </div>

      <div class="gx-body" data-gx-body>
        <aside class="gx-detail gx-glass">
          <div class="gx-live-stage" data-gx-live-stage>
            <div class="gx-live-host" data-gx-live-host></div>
            <div class="gx-live-top">
              <span class="gx-live-pill" data-gx-live-label>3D 实时展台 · 拖拽旋转</span>
              <button type="button" class="gx-live-dark-btn" data-gx-live-dark title="切换亮棚/暗夜霓虹展台">暗棚霓虹</button>
            </div>
            <div class="gx-live-presets" data-gx-live-presets>
              <button type="button" class="gx-live-preset-btn active" data-gx-cam="hero_34">3/4 外观</button>
              <button type="button" class="gx-live-preset-btn" data-gx-cam="rear_plate">车尾车牌</button>
              <button type="button" class="gx-live-preset-btn" data-gx-cam="underglow">底盘霓虹</button>
              <button type="button" class="gx-live-preset-btn" data-gx-cam="smoke">漂移彩烟</button>
              <button type="button" class="gx-live-preset-btn" data-gx-cam="side_stall" hidden>摆摊展开</button>
            </div>
          </div>
          <div class="gx-detail-scroll" data-gx-detail></div>
          <div class="gx-actions">
            <div class="gx-actions-block" data-gx-drive-actions>
              <button type="button" class="gx-btn-primary" style="width:100%;box-sizing:border-box" data-gx-summon>${ICON.bolt}<span data-gx-summon-lbl>召唤到身边</span><small>SUMMON</small></button>
              <div class="gx-btn-row" style="margin-top:8px">
                <button type="button" class="gx-btn-sec" data-gx-enter>${ICON.wheel}<span data-gx-enter-lbl>立即上车</span></button>
                <button type="button" class="gx-btn-recall" data-gx-recall hidden>${ICON.recall}<span>收回入库</span></button>
              </div>
            </div>
            <div class="gx-actions-block" data-gx-econ-actions hidden></div>
          </div>
        </aside>

        <section class="gx-rail" data-gx-rail>
          <div class="gx-grid" data-gx-grid></div>
        </section>

        <section class="gx-workshop-view" data-gx-workshop hidden></section>
        <section class="gx-plates-view" data-gx-plates hidden></section>
      </div>

      <footer class="gx-keys">
        <div class="gx-keys-group">
          <span class="gx-key-hint"><kbd>Enter</kbd>召唤</span>
          <span class="gx-key-hint"><kbd>Q</kbd><kbd>E</kbd>切分类</span>
          <span class="gx-key-hint"><kbd>↑↓←→</kbd>选车</span>
          <span class="gx-key-hint"><kbd>U</kbd> / <kbd>Esc</kbd>关闭</span>
        </div>
        <span>LIUZHOU GARAGE · 全 ${VEHICLE_CATALOG.length} 车潮改 · 桂B周拍靓号 · 摆摊车 Lv.1~5 升级</span>
      </footer>
    </div>
  `;
  document.body.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const tabsWrapEl = $('[data-gx-tabs-wrap]');
  const bodyEl = $('[data-gx-body]');
  const tablistEl = $('[data-gx-tablist]');
  const indicatorEl = $('[data-gx-indicator]');
  const searchInput = $('[data-gx-search]');
  const searchClrBtn = $('[data-gx-search-clr]');
  const detailEl = $('[data-gx-detail]');
  const liveStageEl = $('[data-gx-live-stage]');
  const liveHostEl = $('[data-gx-live-host]');
  const liveLabelEl = $('[data-gx-live-label]');
  const liveDarkBtn = $('[data-gx-live-dark]');
  const liveStallCamBtn = $('[data-gx-cam="side_stall"]');
  const railEl = $('[data-gx-rail]');
  const gridEl = $('[data-gx-grid]');
  const workshopEl = $('[data-gx-workshop]');
  const platesEl = $('[data-gx-plates]');
  const driveActionsEl = $('[data-gx-drive-actions]');
  const econActionsEl = $('[data-gx-econ-actions]');
  const summonBtn = $('[data-gx-summon]');
  const summonLbl = $('[data-gx-summon-lbl]');
  const enterBtn = $('[data-gx-enter]');
  const enterLbl = $('[data-gx-enter-lbl]');
  const recallBtn = $('[data-gx-recall]');
  const multiBadgeEl = $('[data-gx-multi]');
  const recallAllBtn = $('[data-gx-recall-all]');
  const valuationWrapEl = $('[data-gx-valuation]');
  const garageValEl = $('[data-gx-garage-val]');
  const netWorthValEl = $('[data-gx-networth-val]');
  const coinsWrapEl = $('[data-gx-coins]');
  const coinsValEl = $('[data-gx-coins-val]');
  const countLblEl = $('[data-gx-count-lbl]');
  const ownedCountEl = $('[data-gx-owned]');
  const totalCountEl = $('[data-gx-total]');

  let opened = false;
  let activeMode = 'showroom'; // 'showroom' | 'workshop' | 'plates'
  let activeCategory = VEHICLE_CATEGORIES[0]?.id || 'all';
  let searchQuery = '';
  let selectedId = resolveSafeVehicleId(DEFAULT_VEHICLE_ID);
  let lastDetailId = null;
  let studio = null;
  let liveStudio = null;
  let liveVehicleInst = null;
  let liveVehicleId = null;
  let studioCameraKey = 'hero_34'; // 'hero_34' | 'rear_plate' | 'underglow' | 'smoke' | 'side_stall'
  let studioDarkBackdrop = false;
  let studioSmokeActive = false;
  let studioStallOpen = false;
  let studioPreviewStallLevel = null;
  let studioPreviewPlate = null; // { plateText, plateStyle } | null
  let studioSmokePuffs = [];
  let studioSmokeGeo = null;
  let studioSmokeSpawnAcc = 0;
  let renderedList = [];
  let suppressNinebotModOnChange = false;
  let platePlanId = 'standard';
  let plateDraftCode = 'LZ888';
  let plateSubmitting = false;
  let auctionsLoading = false;
  let auctionList = UNIQUE_PLATE_SEEDS.map((s, idx) => ({
    id: `seed_${idx + 1}`,
    plateText: s.plateText,
    style: s.style,
    tier: s.tier,
    startPrice: s.startPrice,
    minIncrement: s.minIncrement,
    currentBid: 0,
    highestBidderName: '',
    endsAt: getNextSunday20Ms(),
    status: 'active',
  }));
  const localVehicleModsMap = new Map();
  const localOwnedPlates = [];
  const localActivePlates = new Map();

  function getNextSunday20Ms() {
    const now = new Date();
    const d = new Date(now.getTime());
    const daysToSun = (7 - d.getDay()) % 7;
    d.setDate(d.getDate() + daysToSun);
    d.setHours(20, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 7);
    return d.getTime();
  }

  function formatCountdownMs(ms) {
    const rem = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(rem / 86400);
    const h = Math.floor((rem % 86400) / 3600);
    const m = Math.floor((rem % 3600) / 60);
    if (d > 0) return `${d}天 ${String(h).padStart(2, '0')}时${String(m).padStart(2, '0')}分`;
    return `${String(h).padStart(2, '0')}时${String(m).padStart(2, '0')}分`;
  }

  function getVehicleModsState(vid) {
    if (typeof progressStore?.getVehicleMods === 'function') {
      return progressStore.getVehicleMods(vid);
    }
    if (!localVehicleModsMap.has(vid)) {
      localVehicleModsMap.set(vid, {
        paint: 'stock',
        decal: 'none',
        underglow: 'none',
        smoke: 'stock',
        horn: 'stock',
        perf: 'stock',
        stallLevel: 1,
        owned: ['paint:stock', 'decal:none', 'underglow:none', 'smoke:stock', 'horn:stock', 'perf:stock'],
      });
    }
    const rec = localVehicleModsMap.get(vid);
    return { ...rec, owned: [...rec.owned] };
  }

  function getOwnedPlatesState() {
    if (typeof progressStore?.getOwnedPlates === 'function') {
      return progressStore.getOwnedPlates();
    }
    return localOwnedPlates.map((p) => ({ ...p }));
  }

  function getActivePlateState(vid) {
    if (typeof progressStore?.getActivePlate === 'function') {
      return progressStore.getActivePlate(vid) || '';
    }
    return localActivePlates.get(vid) || '';
  }

  function getPlateRecord(plateText) {
    if (!plateText) return null;
    return getOwnedPlatesState().find((p) => p.plateText === plateText) || null;
  }

  function getEffectiveStallRatePerMin(vid) {
    const base = STALL_VEHICLE_BASE_RATES[vid];
    if (!base) return 0;
    const lv = getVehicleModsState(vid).stallLevel || 1;
    const tier = getStallUpgradeTier(lv);
    return Math.round(base * (tier?.incomeMult || 1));
  }
  const staticThumbCache = new Map();
  const pendingStaticFetches = new Map();
  const failedStaticThumbIds = new Set();
  const liveThumbQueue = [];
  const liveThumbQueuedSet = new Set();
  let liveThumbRafId = 0;
  let prewarmSelectTimer = 0;
  function cancelGaragePrewarm() {
    if (prewarmSelectTimer) {
      clearTimeout(prewarmSelectTimer);
      prewarmSelectTimer = 0;
    }
  }
  function scheduleGaragePrewarm(vehicleId) {
    cancelGaragePrewarm();
    if (!opened || !vehicleId || typeof player?.prewarmVehicle !== 'function') return;
    prewarmSelectTimer = setTimeout(() => {
      prewarmSelectTimer = 0;
      if (!opened) return;
      player.prewarmVehicle(vehicleId);
    }, 65);
  }
  let renderPassEpoch = 0;
  let localNinebotMods = {
    paint: 'cloud_white',
    underglow: 'none',
    windscreen: false,
    spoiler: false,
    speedUnlock: false,
    owned: ['paint:cloud_white', 'underglow:none'],
  };

  function getNinebotModsState() {
    if (typeof progressStore?.getNinebotMods === 'function') {
      return progressStore.getNinebotMods();
    }
    return { ...localNinebotMods, owned: [...localNinebotMods.owned] };
  }

  function hasNinebotModState(modKey) {
    if (typeof progressStore?.hasNinebotMod === 'function') {
      return progressStore.hasNinebotMod(modKey);
    }
    return localNinebotMods.owned.includes(modKey);
  }

  function renderNinebotPartsHtml() {
    const mods = getNinebotModsState();
    const partsHtml = NINEBOT_MOD_CATALOG.parts
      .map((item) => {
        const active = Boolean(mods[item.slot]);
        const owned = hasNinebotModState(item.key);
        const badgeHtml = active
          ? `${ICON.check}<span>已装</span>`
          : owned
            ? `<span>启用</span>`
            : `<span>${escapeHtml(formatCoins(item.price))}</span>`;
        return `<button type="button" class="gx-nb-part${active ? ' is-active' : ''}${owned ? ' is-owned' : ''}"
          data-nb-slot="${escapeHtml(item.slot)}" data-nb-val="toggle" data-nb-price="${item.price}"
          title="${escapeHtml(item.label)} · ${escapeHtml(item.desc)}">
          <span class="gx-nb-part-info">
            <span class="gx-nb-part-name">${escapeHtml(item.label)}</span>
            <span class="gx-nb-part-desc">${escapeHtml(item.desc)}</span>
          </span>
          <span class="gx-nb-part-badge">${badgeHtml}</span>
        </button>`;
      })
      .join('');

    return `
      <div style="margin-top:8px;padding-top:9px;border-top:1.5px dashed rgba(20,24,31,.16);display:flex;flex-direction:column;gap:6px">
        <div class="gx-nb-label"><b>九号猎户座专属空力与解速件</b><span>NINEBOT EXCLUSIVE</span></div>
        <div class="gx-nb-parts">${partsHtml}</div>
      </div>
    `;
  }

  // ---------- 左侧实时 3D 交互展台（复用主 engine.renderer，零第二 WebGLRenderer） ----------
  function ensureStudioSmokePool(effectsGroup) {
    if (studioSmokePuffs.length || !effectsGroup) return;
    if (!studioSmokeGeo) studioSmokeGeo = new THREE.SphereGeometry(0.14, 7, 5);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(studioSmokeGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.userData.obstacle = false; // collision-allow-passthrough: studio drift smoke puff
      effectsGroup.add(mesh);
      studioSmokePuffs.push({
        mesh,
        age: 0,
        life: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 0.4,
      });
    }
  }

  function clearStudioSmokePuffs() {
    for (let i = 0; i < studioSmokePuffs.length; i++) {
      const p = studioSmokePuffs[i];
      p.life = 0;
      p.mesh.visible = false;
      p.mesh.material.opacity = 0;
    }
    studioSmokeSpawnAcc = 0;
  }

  function disposeStudioSmokePool() {
    for (let i = 0; i < studioSmokePuffs.length; i++) {
      const p = studioSmokePuffs[i];
      p.mesh.removeFromParent();
      p.mesh.material?.dispose?.();
    }
    studioSmokePuffs = [];
    if (studioSmokeGeo) {
      studioSmokeGeo.dispose();
      studioSmokeGeo = null;
    }
    studioSmokeSpawnAcc = 0;
  }

  function tickStudioSmokePuffs(dt, api) {
    if (!studioSmokeActive) {
      if (studioSmokePuffs.length) clearStudioSmokePuffs();
      return;
    }
    const effectsGroup = api?.getEffectsGroup?.();
    if (!effectsGroup) return;
    ensureStudioSmokePool(effectsGroup);

    const vMods = getVehicleModsState(selectedId);
    const preset = resolveDriftSmokePreset(vMods?.smoke || 'stock');
    const smokeCol = new THREE.Color(preset?.hex || '#f4f6f9');
    const sparkleCol = preset?.sparkle ? new THREE.Color('#fff5b8') : null;
    const bounds = api?.getModelBounds?.();
    const halfW = bounds ? Math.max(0.18, Math.min(0.88, bounds.size.x * 0.34)) : 0.62;
    const rearZ = bounds ? bounds.min.z - 0.08 : -1.85;
    const isTwo = isTwoWheelerVehicle(selectedId);

    studioSmokeSpawnAcc += dt * 16;
    while (studioSmokeSpawnAcc >= 1) {
      studioSmokeSpawnAcc -= 1;
      const slot = studioSmokePuffs.find((p) => p.life <= 0);
      if (!slot) break;
      const side = isTwo ? 0 : Math.random() < 0.5 ? -1 : 1;
      slot.age = 0;
      slot.life = 0.72 + Math.random() * 0.42;
      slot.baseScale = 0.55 + Math.random() * 0.4;
      slot.vx = (Math.random() - 0.5) * 0.36 + side * 0.16;
      slot.vy = 0.42 + Math.random() * 0.38;
      slot.vz = -(1.15 + Math.random() * 0.65);
      slot.mesh.position.set(
        side * halfW + (Math.random() - 0.5) * 0.12,
        0.14 + Math.random() * 0.08,
        rearZ + (Math.random() - 0.5) * 0.14
      );
      slot.mesh.material.color.copy(sparkleCol && Math.random() < 0.35 ? sparkleCol : smokeCol);
      slot.mesh.visible = true;
    }

    for (let i = 0; i < studioSmokePuffs.length; i++) {
      const p = studioSmokePuffs[i];
      if (p.life <= 0) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.life = 0;
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const sc = p.baseScale * (0.7 + u * 2.15);
      p.mesh.scale.setScalar(sc);
      p.mesh.material.opacity = Math.sin(u * Math.PI) * 0.68;
    }
  }

  function getProtectedLibMaterials() {
    const set = new Set();
    const mats = engine?.materials;
    if (!mats || typeof mats !== 'object') return set;
    for (const val of Object.values(mats)) {
      if (val && val.isMaterial) set.add(val);
    }
    if (mats.materials && typeof mats.materials === 'object') {
      for (const val of Object.values(mats.materials)) {
        if (val && val.isMaterial) set.add(val);
      }
    }
    return set;
  }

  function disposeLiveVehicleInst() {
    if (!liveVehicleInst) return;
    const inst = liveVehicleInst;
    liveVehicleInst = null;
    liveVehicleId = null;
    const release = () => releaseLiveVehicleResources(inst);
    if (liveStudio) liveStudio.clearModel({ dispose: false, release });
    else release();
  }

  function releaseLiveVehicleResources(inst) {
    const rootObj = inst.group || inst.root || inst;
    const skeletons = new Set();
    if (rootObj && typeof rootObj.traverse === 'function') {
      rootObj.traverse((o) => {
        if (o && o.isSkinnedMesh && o.skeleton) {
          skeletons.add(o.skeleton);
        }
      });
    }
    try {
      disposeVehicleMods(inst);
    } catch {
      /* ignore */
    }
    try {
      if (typeof inst.dispose === 'function') {
        inst.dispose();
      } else if (rootObj && typeof rootObj.traverse === 'function') {
        safeDisposeInstance(rootObj);
      }
    } catch {
      /* ignore */
    }
    // 兜底释放所有 SkinnedMesh 骨骼（修复部分摩托 fxGlowMesh 独立 Skeleton 导致的 boneTexture GPU 泄漏）
    for (const skel of skeletons) {
      try {
        skel.dispose?.();
      } catch {
        /* ignore */
      }
    }
    // 兜底清理任意非共享 Geometry / Material / CanvasTexture（严格保护 isShared() 与共享材质库）
    try {
      if (rootObj && typeof rootObj.traverse === 'function') {
        disposeStudioTree(rootObj, getProtectedLibMaterials());
      }
    } catch {
      /* ignore */
    }
  }

  function ensureLiveStudio() {
    if (liveStudio || !liveHostEl || !engine?.renderer) return liveStudio;
    try {
      liveStudio = createLiveStudioViewport({
        engine,
        renderer: engine.renderer,
        materials: engine.materials,
        container: liveHostEl,
        asyncReadback: true,
        autoSpin: true,
        autoSpinSpeed: 0.24,
        initialPreset: 'hero_34',
        darkBackdrop: studioDarkBackdrop,
        autoStart: false,
        onTick(dt, _model, _studioScene, api) {
          if (liveVehicleInst) {
            updateVehicleMods(liveVehicleInst, dt, {
              nightFactor: studioDarkBackdrop ? 1.0 : 0.22,
              stallOpen: studioStallOpen,
            });
          }
          tickStudioSmokePuffs(dt, api);
        },
      });
    } catch (err) {
      console.warn('[GarageMenu] live 3D studio init failed:', err);
      liveStudio = null;
    }
    return liveStudio;
  }

  function updateLiveStudioChrome() {
    const isTouchUi =
      typeof document !== 'undefined' &&
      (document.body.classList.contains('lz-touch-active') ||
        (typeof window !== 'undefined' &&
          window.matchMedia?.('(pointer: coarse)')?.matches &&
          (navigator.maxTouchPoints || 0) > 0));
    const isStall = isStallVehicle(selectedId);
    if (liveStallCamBtn) liveStallCamBtn.hidden = !isStall;
    if (liveStageEl) liveStageEl.classList.toggle('is-dark', studioDarkBackdrop);
    if (liveDarkBtn) liveDarkBtn.textContent = studioDarkBackdrop ? '亮棚展厅' : '暗棚霓虹';
    const v = getVehicleDef(selectedId);
    const shortName = (v?.name || '').split('·')[0].trim();
    const modeTag =
      studioCameraKey === 'rear_plate'
        ? '车尾车牌实时特写'
        : studioCameraKey === 'underglow'
          ? '暗棚霓虹底盘预览'
          : studioCameraKey === 'smoke'
            ? '漂移彩色胎烟试喷'
            : studioCameraKey === 'side_stall'
              ? `摆摊 Lv.${studioPreviewStallLevel || getVehicleModsState(selectedId).stallLevel || 1} 展开预览`
              : isTouchUi
                ? '单指旋转 · 双指缩放'
                : '360° 拖拽旋转 · 滚轮缩放';
    if (liveLabelEl) {
      liveLabelEl.textContent = shortName ? `${shortName} · ${modeTag}` : modeTag;
    }
    root.querySelectorAll('[data-gx-cam]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gxCam === studioCameraKey);
    });
  }

  function buildStudioVehicleInstance(vid) {
    const factory = LIVE_VEHICLE_FACTORIES[vid];
    let inst = null;
    try {
      if (typeof factory === 'function') {
        const factoryOpts =
          vid === 'ninebot'
            ? { ninebotMods: { ...getNinebotModsState(), paint: 'cloud_white', underglow: 'none' } }
            : {};
        inst = factory(engine?.materials || null, factoryOpts);
      } else if (typeof player?.getVehiclePreviewSource === 'function') {
        const src = player.getVehiclePreviewSource(vid);
        const obj = typeof src === 'function' ? src(engine?.materials) : null;
        if (obj) inst = obj.group ? obj : { group: obj };
      }
    } catch (err) {
      console.warn(`[GarageMenu] buildStudioVehicleInstance(${vid}) failed:`, err);
      return null;
    }
    if (!inst) return null;

    try {
      if (vid === 'ninebot' || inst.isMotorcycle || isTwoWheelerVehicle(vid)) {
        if (inst.parts?.kickstand) inst.parts.kickstand.visible = true;
        if (inst.parts?.lean) inst.parts.lean.rotation.z = 0.05;
        if (inst.parts?.frontFork) inst.parts.frontFork.rotation.y = 0.14;
        inst.setHeadlights?.(true);
        inst.updateLights?.(0.016, { headlightsOn: true, braking: false, hazardsOn: false, isNight: false });
        inst.update?.(0.05, { parked: true, headlightsOn: true, braking: false, hazardsOn: false, speed: 0, steer: 0.14, lean: 0.05, isNight: false });
      } else {
        inst.setHeadlights?.(true);
        inst.update?.(0.5, { headlightsOn: true, isNight: false, nightFactor: 0, speed: 0, steer: 0.14 });
      }
    } catch (err) {
      console.warn(`[GarageMenu] poseStudioVehicle(${vid}) failed:`, err);
    }
    return inst;
  }

  function resolveStudioCameraSpec(key) {
    if (key === 'smoke') return 'rear_34';
    if (key === 'side_stall') return STALL_SIDE_CAMERA;
    if (key === 'rear_plate' || key === 'underglow' || key === 'front' || key === 'closeup') return key;
    return 'hero_34';
  }

  function setStudioCameraFocus(key, opts = {}) {
    const clean =
      key === 'side_stall' && !isStallVehicle(selectedId)
        ? 'hero_34'
        : ['hero_34', 'rear_plate', 'underglow', 'smoke', 'side_stall'].includes(key)
          ? key
          : 'hero_34';
    studioCameraKey = clean;
    studioSmokeActive = clean === 'smoke';
    if (!studioSmokeActive) clearStudioSmokePuffs();

    if (opts.dark !== undefined) {
      studioDarkBackdrop = Boolean(opts.dark);
    } else if (clean === 'underglow') {
      studioDarkBackdrop = true;
    } else if (clean === 'hero_34' || clean === 'rear_plate' || clean === 'side_stall') {
      studioDarkBackdrop = false;
    }

    const wantStallOpen = isStallVehicle(selectedId) && clean === 'side_stall';
    const stallToggled = studioStallOpen !== wantStallOpen;
    studioStallOpen = wantStallOpen;

    const ls = ensureLiveStudio();
    if (ls) {
      ls.setDarkBackdrop(studioDarkBackdrop, { immediate: Boolean(opts.immediate) });
      ls.setCameraPreset(resolveStudioCameraSpec(clean), { immediate: Boolean(opts.immediate) });
      if (stallToggled && liveVehicleInst) {
        syncLiveStudioVehicle({ forceRebuild: false, refit: true });
      }
      // 初次打开时尚无车型，待 setModel / start 一起送出，避免先同步读回空展台。
      if (liveVehicleInst) ls.requestRender();
    }
    updateLiveStudioChrome();
  }

  function getStudioEffectivePlate(vid) {
    if (activeMode === 'plates') {
      if (studioPreviewPlate && studioPreviewPlate.plateText) {
        return studioPreviewPlate;
      }
      const plan = LICENSE_PLATE_PLANS[platePlanId] || LICENSE_PLATE_PLANS.standard;
      const isVanity = plan.id === 'vanity';
      const code = sanitizePlateInput(plateDraftCode, isVanity) || (isVanity ? 'D88888' : 'LZ888');
      return { plateText: `桂B·${code}`, plateStyle: plan.style || 'blue' };
    }
    const activePlate = getActivePlateState(vid);
    const rec = getPlateRecord(activePlate);
    return {
      plateText: activePlate || '',
      plateStyle: rec?.style || 'blue',
    };
  }

  function syncLiveStudioVehicle(opts = {}) {
    if (!opened) return;
    const ls = ensureLiveStudio();
    if (!ls) return;
    const vid = resolveSafeVehicleId(selectedId);
    if (!vid) return;

    const needRebuild = Boolean(opts.forceRebuild) || !liveVehicleInst || liveVehicleId !== vid;
    if (needRebuild) {
      studioPreviewStallLevel = null;
      if (studioCameraKey === 'side_stall' && !isStallVehicle(vid)) {
        studioCameraKey = 'hero_34';
        studioStallOpen = false;
      }
      disposeLiveVehicleInst();
      liveVehicleInst = buildStudioVehicleInstance(vid);
      liveVehicleId = vid;
      if (!liveVehicleInst) return;
    }

    const vMods = getVehicleModsState(vid);
    const isStall = isStallVehicle(vid);
    const wantStallOpen = isStall && (opts.stallOpen !== undefined ? Boolean(opts.stallOpen) : studioStallOpen);
    studioStallOpen = wantStallOpen;
    const effStallLevel = isStall
      ? Math.max(1, Math.min(5, Number(opts.stallLevel ?? studioPreviewStallLevel ?? vMods.stallLevel) || 1))
      : 1;

    // 摆摊车展开/收起门盖与遮阳棚
    if (isStall) {
      liveVehicleInst.setStallOpen?.(wantStallOpen, true);
      liveVehicleInst.setAwningOpen?.(wantStallOpen, true);
      liveVehicleInst.update?.(0.5, { headlightsOn: true, isNight: studioDarkBackdrop, speed: 0, steer: 0.14 });
    }

    // 九号猎户座同步风挡/碳纤维尾翼物理件（漆面与底盘灯统一交给 VehicleModSystem）
    if (vid === 'ninebot' && typeof liveVehicleInst.applyMods === 'function') {
      const nb = getNinebotModsState();
      liveVehicleInst.applyMods({
        ...nb,
        paint: 'cloud_white',
        underglow: 'none',
      });
    }

    const plateInfo =
      opts.plateText !== undefined
        ? { plateText: opts.plateText, plateStyle: opts.plateStyle || 'blue' }
        : getStudioEffectivePlate(vid);

    applyVehicleMods(liveVehicleInst, vid, vMods, {
      plateText: plateInfo.plateText,
      plateStyle: plateInfo.plateStyle,
      stallOpen: wantStallOpen,
      stallLevel: effStallLevel,
    });

    if (needRebuild) {
      ls.setModel(liveVehicleInst, {
        autoFrame: true,
        disposePrevious: false,
        ownsModel: false,
        sanitize: true,
        keepAdditive: true,
        groundAlign: true,
        yawOffset: 0,
        preset: resolveStudioCameraSpec(studioCameraKey),
        immediate: Boolean(opts.immediate),
      });
    } else if (opts.refit) {
      ls.refitModel({ groundAlign: true, immediate: Boolean(opts.immediate) });
    }

    ls.setDarkBackdrop(studioDarkBackdrop, { immediate: Boolean(opts.immediate) });
    ls.start();
    ls.requestRender();
    updateLiveStudioChrome();
  }

  function findNinebotModMeta(slot, val) {
    if (slot === 'paint') return NINEBOT_MOD_CATALOG.paint.find((x) => x.id === val) || null;
    if (slot === 'underglow') return NINEBOT_MOD_CATALOG.underglow.find((x) => x.id === val) || null;
    return NINEBOT_MOD_CATALOG.parts.find((x) => x.slot === slot || x.id === slot) || null;
  }

  function handleNinebotModClick(slot, val, price) {
    const meta = findNinebotModMeta(slot, val);
    const curMods = getNinebotModsState();
    const isPart = slot === 'windscreen' || slot === 'spoiler' || slot === 'speedUnlock';

    if (!isPart && curMods[slot] === val) {
      sfx()?.playUiClick?.();
      return;
    }

    let res = null;
    if (typeof progressStore?.buyOrToggleNinebotMod === 'function') {
      const nextVal = isPart
        ? hasNinebotModState(`part:${slot}`)
          ? !curMods[slot]
          : true
        : val;
      suppressNinebotModOnChange = true;
      try {
        res = progressStore.buyOrToggleNinebotMod(slot, nextVal, price, { free: Boolean(meta?.free) });
      } finally {
        suppressNinebotModOnChange = false;
      }
    } else {
      const modKey = isPart ? `part:${slot}` : `${slot}:${val}`;
      const owned = localNinebotMods.owned.includes(modKey);
      if (!owned) localNinebotMods.owned.push(modKey);
      if (isPart) localNinebotMods[slot] = owned ? !localNinebotMods[slot] : true;
      else localNinebotMods[slot] = val;
      res = {
        ok: true,
        purchased: !owned,
        slot,
        value: localNinebotMods[slot],
        mods: { ...localNinebotMods, owned: [...localNinebotMods.owned] },
      };
    }

    if (!res?.ok) {
      sfx()?.playUiClick?.();
      hud?.toast?.(res?.error || `柳州币不足（需要 ${formatCoins(price)}）`);
      return;
    }

    sfx()?.playModInstall?.();
    onNinebotModsChange?.(res.mods);
    studio?.invalidate?.('ninebot');
    if (activeMode === 'showroom') renderCards();
    else {
      renderDetail();
      renderWorkshopView();
    }
    syncLiveStudioVehicle({ forceRebuild: false, refit: false });

    if (meta) {
      if (res.purchased) {
        hud?.toast?.(
          slot === 'speedUnlock'
            ? `已安装「${meta.label}」· 九号极速解锁至 74 km/h`
            : `已购入并装配「${meta.label}」`
        );
      } else if (isPart) {
        hud?.toast?.(res.mods?.[slot] ? `已启用「${meta.label}」` : `已拆下「${meta.label}」`);
      } else {
        hud?.toast?.(`已切换「${meta.label}」`);
      }
    }
  }

  function getVehicleAccess(id) {
    const def = getVehicleDef(id);
    if (!progressStore || typeof progressStore.getVehicleAccess !== 'function') {
      return {
        available: true,
        owned: true,
        price: Number.isFinite(Number(def?.price)) ? Number(def.price) : 0,
      };
    }
    return progressStore.getVehicleAccess(id);
  }

  function computeValuationSummary() {
    if (typeof progressStore?.getNetWorthSummary === 'function') {
      try {
        const summary = progressStore.getNetWorthSummary();
        if (summary && Number.isFinite(Number(summary.garageValue))) {
          return {
            garageValue: Math.max(0, Math.round(Number(summary.garageValue) || 0)),
            totalNetWorth: Math.max(0, Math.round(Number(summary.totalNetWorth) || 0)),
            tierTitle: summary.tierTitle || '',
          };
        }
      } catch (err) {
        /* fallback below */
      }
    }
    let garageValue = 0;
    for (const v of VEHICLE_CATALOG) {
      const access = getVehicleAccess(v.id);
      if (access.owned) {
        garageValue += Number(v.price) || 0;
      }
    }
    const isInf = Boolean(progressStore?.isInfiniteCoins?.());
    const coins = isInf ? 0 : Math.max(0, Math.round(Number(progressStore?.getCoins?.() ?? 0) || 0));
    return {
      garageValue,
      totalNetWorth: garageValue + coins,
      tierTitle: '',
    };
  }

  function ensureStudio() {
    if (!studio && engine && engine.renderer) {
      try {
        studio = createGarageThumbnailStudio({
          renderer: engine.renderer,
          materials: engine.materials,
        });
      } catch (err) {
        console.warn('[GarageMenu] thumbnail studio init failed:', err);
        studio = null;
      }
    }
    return studio;
  }

  function cancelLiveThumbQueue() {
    if (liveThumbRafId) {
      cancelAnimationFrame(liveThumbRafId);
      liveThumbRafId = 0;
    }
    liveThumbQueue.length = 0;
    liveThumbQueuedSet.clear();
  }

  function patchCardThumbnail(vehicleId, thumbUrl) {
    if (!opened || !thumbUrl) return;
    const card = gridEl.querySelector(`[data-gx-card="${CSS.escape ? CSS.escape(vehicleId) : vehicleId}"]`);
    if (!card) return;
    const shot = card.querySelector('.gx-card-shot');
    if (!shot) return;
    const def = getVehicleDef(vehicleId);
    const img = document.createElement('img');
    img.src = thumbUrl;
    img.alt = def?.name || vehicleId;
    img.draggable = false;
    img.decoding = 'async';
    shot.replaceChildren(img);
  }

  function drainLiveThumbQueue() {
    liveThumbRafId = 0;
    if (!opened || liveThumbQueue.length === 0) {
      liveThumbQueue.length = 0;
      liveThumbQueuedSet.clear();
      return;
    }
    const epoch = renderPassEpoch;
    const vehicleId = liveThumbQueue.shift();
    liveThumbQueuedSet.delete(vehicleId);
    const st = ensureStudio();
    if (st && epoch === renderPassEpoch) {
      try {
        const src = player?.getVehiclePreviewSource?.(vehicleId) || null;
        const opts = vehicleId === 'ninebot' ? { mods: getNinebotModsState(), forceLive: true } : { forceLive: true };
        const dataUrl = st.renderThumbnail(vehicleId, src, opts);
        if (dataUrl && epoch === renderPassEpoch) {
          patchCardThumbnail(vehicleId, dataUrl);
        }
      } catch (err) {
        console.warn(`[GarageMenu] async renderThumbnail(${vehicleId}) failed:`, err);
      }
    }
    if (opened && liveThumbQueue.length > 0) {
      liveThumbRafId = requestAnimationFrame(drainLiveThumbQueue);
    }
  }

  function enqueueLiveThumb(vehicleId) {
    if (!opened || !vehicleId || liveThumbQueuedSet.has(vehicleId)) return;
    liveThumbQueuedSet.add(vehicleId);
    liveThumbQueue.push(vehicleId);
    if (!liveThumbRafId) {
      liveThumbRafId = requestAnimationFrame(drainLiveThumbQueue);
    }
  }

  function fetchStaticThumbAsync(vehicleId, staticUrl, epoch) {
    if (!opened || !vehicleId || !staticUrl) return;
    let p = pendingStaticFetches.get(vehicleId);
    if (!p) {
      // 直接使用静态 .webp URL 预加载校验，不再经 FileReader 转 base64 导致 33% 堆内存膨胀
      p = new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        const cleanup = () => {
          img.onload = null;
          img.onerror = null;
        };
        img.onload = () => {
          cleanup();
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            staticThumbCache.set(vehicleId, staticUrl);
            resolve(staticUrl);
          } else {
            failedStaticThumbIds.add(vehicleId);
            studio?.markStaticFailed?.(vehicleId);
            resolve(null);
          }
        };
        img.onerror = () => {
          cleanup();
          failedStaticThumbIds.add(vehicleId);
          studio?.markStaticFailed?.(vehicleId);
          resolve(null);
        };
        img.src = staticUrl;
      }).finally(() => {
        pendingStaticFetches.delete(vehicleId);
      });
      pendingStaticFetches.set(vehicleId, p);
    }
    p.then((resolvedUrl) => {
      if (!opened || epoch !== renderPassEpoch) return;
      if (resolvedUrl) {
        patchCardThumbnail(vehicleId, resolvedUrl);
      } else {
        enqueueLiveThumb(vehicleId);
      }
    });
  }

  function resolveInitialThumbnail(vehicleId) {
    const cached = studio?.getCached?.(vehicleId) || null;
    if (cached) return { url: cached, staticUrl: null };
    const opts = vehicleId === 'ninebot' ? { mods: getNinebotModsState() } : null;
    const staticUrl = !failedStaticThumbIds.has(vehicleId) ? getStaticGarageThumbnailUrl(vehicleId, opts) : null;
    if (staticUrl && staticThumbCache.has(vehicleId)) {
      return { url: staticThumbCache.get(vehicleId), staticUrl: null };
    }
    return { url: null, staticUrl };
  }

  function getFilteredVehicles() {
    const q = searchQuery.trim().toLowerCase();
    return VEHICLE_CATALOG
      .filter((v) => {
        if (activeCategory !== 'all' && v.category !== activeCategory) return false;
        if (!q) return true;
        const hay = [
          v.name,
          v.en,
          v.brand,
          v.tier,
          v.tierLabel,
          v.earnTag,
          v.earnDesc,
          v.driveLayout,
          v.description,
          ...(v.features || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
  }

  function getVehicleStatus(id) {
    if (typeof player?.getVehicleStatus === 'function') {
      try {
        return player.getVehicleStatus(id) || {};
      } catch (err) {
        /* ignore */
      }
    }
    const isTwo = isTwoWheelerVehicle(id);
    const curTwoId = player?.getActiveTwoWheelerId?.() || player?.activeVehicle || DEFAULT_VEHICLE_ID;
    const curCarId = player?.activeCarId || player?.activeVehicle || 'ae86';
    const driving = (isTwo && player?.mode === 'ride' && curTwoId === id) || (!isTwo && player?.mode === 'drive' && curCarId === id);
    const st = isTwo ? player?.bikeState : player?.carState;
    const deployed = Boolean((isTwo ? curTwoId === id : curCarId === id) && (st?.deployed || driving));
    const p = player?.position;
    const distance = deployed && st && p ? Math.hypot(st.x - p.x, st.z - p.z) : null;
    return { id, deployed, driving, distance };
  }

  function renderHeaderState() {
    const multiAllowed = Boolean(player?.isMultiVehicleAllowed?.());
    if (multiBadgeEl) multiBadgeEl.hidden = !multiAllowed;
    let deployedCount = 0;
    let availableCount = 0;
    for (const v of VEHICLE_CATALOG) {
      if (getVehicleStatus(v.id)?.deployed) deployedCount += 1;
      if (getVehicleAccess(v.id)?.available) availableCount += 1;
    }
    if (recallAllBtn) recallAllBtn.hidden = deployedCount < 2;
    if (progressStore) {
      const isInf = Boolean(progressStore.isInfiniteCoins?.());
      const valuation = computeValuationSummary();
      const netWorthStr =
        isInf || valuation.totalNetWorth >= 999999999
          ? '¥∞'
          : formatCoins(valuation.totalNetWorth);
      if (valuationWrapEl) {
        valuationWrapEl.hidden = false;
        valuationWrapEl.title = valuation.tierTitle
          ? `市民阶层：${valuation.tierTitle} · 车库估值 ${formatCoins(valuation.garageValue)} / 总身价 ${netWorthStr}`
          : `车库估值 ${formatCoins(valuation.garageValue)} · 总身价 ${netWorthStr}`;
      }
      if (garageValEl) garageValEl.textContent = formatCoins(valuation.garageValue);
      if (netWorthValEl) netWorthValEl.textContent = netWorthStr;

      if (coinsWrapEl) {
        coinsWrapEl.hidden = false;
        coinsWrapEl.classList.toggle('is-infinite', isInf);
        coinsWrapEl.title = isInf ? '作者特权 · 无限柳州币' : '当前柳州币余额';
      }
      if (coinsValEl) {
        coinsValEl.textContent = isInf ? '¥∞' : formatCoins(progressStore.getCoins?.() ?? 0);
      }
      if (countLblEl) countLblEl.textContent = '已拥有';
      if (ownedCountEl) ownedCountEl.textContent = String(availableCount);
    } else {
      if (valuationWrapEl) valuationWrapEl.hidden = true;
      if (coinsWrapEl) coinsWrapEl.hidden = true;
      if (countLblEl) countLblEl.textContent = '已收录';
      if (ownedCountEl) ownedCountEl.textContent = String(VEHICLE_CATALOG.length);
    }
    if (totalCountEl) totalCountEl.textContent = String(VEHICLE_CATALOG.length);
  }

  function renderTabs() {
    tablistEl.querySelectorAll('.gx-tab').forEach((n) => n.remove());
    for (const cat of VEHICLE_CATEGORIES) {
      const count =
        cat.id === 'all'
          ? VEHICLE_CATALOG.length
          : VEHICLE_CATALOG.filter((v) => v.category === cat.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gx-tab${cat.id === activeCategory ? ' active' : ''}`;
      btn.dataset.gxCat = cat.id;
      btn.innerHTML = `<span>${escapeHtml(cat.label)}</span><small>${count}</small>`;
      tablistEl.appendChild(btn);
    }
    updateTabIndicator();
  }

  function updateTabIndicator() {
    const activeBtn = tablistEl.querySelector('.gx-tab.active');
    if (!activeBtn) {
      indicatorEl.style.opacity = '0';
      return;
    }
    indicatorEl.style.opacity = '1';
    indicatorEl.style.width = `${activeBtn.offsetWidth}px`;
    indicatorEl.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  }

  function renderDetail() {
    selectedId = resolveSafeVehicleId(selectedId);
    const v = getVehicleDef(selectedId) || renderedList[0] || getVehicleDef(DEFAULT_VEHICLE_ID) || VEHICLE_CATALOG[0];
    if (!v) {
      lastDetailId = null;
      detailEl.innerHTML = `<div class="gx-empty">暂无匹配的载具</div>`;
      if (driveActionsEl) driveActionsEl.hidden = false;
      if (econActionsEl) econActionsEl.hidden = true;
      summonBtn.disabled = true;
      enterBtn.disabled = true;
      return;
    }
    selectedId = v.id;
    const sameVehicle = lastDetailId === v.id;
    const prevScrollTop = sameVehicle ? detailEl.scrollTop : 0;
    lastDetailId = v.id;

    const status = getVehicleStatus(v.id);
    const access = getVehicleAccess(v.id);
    const rarityColor = RARITY_COLOR[v.rarity] || '#00b894';
    const catMeta = VEHICLE_CATEGORIES.find((c) => c.id === v.category);
    const isNinebot = v.id === 'ninebot';
    const ninebotMods = isNinebot ? getNinebotModsState() : null;
    const vMods = getVehicleModsState(v.id);
    const activePlate = getActivePlateState(v.id);
    const activePlateRec = getPlateRecord(activePlate);
    const perfDef = VEHICLE_MOD_PERF.find((x) => x.id === vMods.perf) || VEHICLE_MOD_PERF[0];
    const baseTopSpeed = isNinebot && ninebotMods?.speedUnlock ? 74 : v.maxSpeedKmh || 50;
    const effectiveTopSpeed = Math.round(baseTopSpeed * (perfDef?.boostMult || 1));
    const speedBoostDelta = Math.round(((perfDef?.boostMult || 1) - 1) * 85);
    const accelBoostDelta = Math.round(((perfDef?.accelMult || 1) - 1) * 70);
    const gripBoostDelta = Math.round(((perfDef?.gripMult || 1) - 1) * 65);
    const baseStats =
      isNinebot && ninebotMods?.speedUnlock
        ? { ...v.stats, speed: 74, accel: 88 }
        : v.stats;
    const effectiveStats = {
      speed: Math.min(100, (Number(baseStats?.speed) || 50) + speedBoostDelta),
      accel: Math.min(100, (Number(baseStats?.accel) || 50) + accelBoostDelta),
      handling: Math.min(100, (Number(baseStats?.handling) || 50) + gripBoostDelta),
      braking: Math.min(100, (Number(baseStats?.braking) || 50) + Math.round(gripBoostDelta * 0.8)),
    };

    const isStall = isStallVehicle(v.id) || Number(v.stallIncomePerMin) > 0;
    const stallLv = isStall ? Math.max(1, Math.min(5, vMods.stallLevel || 1)) : 1;
    const effectiveStallRate = isStall
      ? getEffectiveStallRatePerMin(v.id) || Number(v.stallIncomePerMin) || 75
      : 0;
    const isDriftBonus = Number(v.driftBonusMult) > 1;
    const coins = progressStore?.getCoins?.() ?? 0;
    const isInf = Boolean(progressStore?.isInfiniteCoins?.());
    const price = Number(access.price ?? v.price ?? 0) || 0;
    const canAfford = isInf || coins >= price;
    const diff = Math.max(0, price - coins);

    const tierPillHtml = v.tierLabel
      ? `<span class="gx-tier-pill${isStall ? ' is-stall' : ''}" data-tier="${escapeHtml(v.tier || 'T1')}">${escapeHtml(v.tierLabel)}</span>`
      : '';

    let earnPanelHtml = '';
    if (v.earnTag || v.earnDesc) {
      const panelCls = isStall ? ' is-stall' : isDriftBonus ? ' is-bonus' : '';
      const tagIcon = isStall ? ICON.store : isDriftBonus ? ICON.bolt : ICON.spark;
      const rightMeta = isStall
        ? `<span class="gx-earn-panel-rate">Lv.${stallLv} · ¥${effectiveStallRate}/分 · 热点 ×2.0</span>`
        : isDriftBonus
          ? `<span class="gx-earn-panel-rate">漂移收益 ×${v.driftBonusMult}</span>`
          : v.price > 0
            ? `<span class="gx-earn-panel-rate">${escapeHtml(formatCoins(v.price))}</span>`
            : `<span class="gx-earn-panel-rate">免费自带</span>`;
      const stallHint = isStall
        ? `停稳按 E 下车、车旁按 G 开摊（当前 Lv.${stallLv} 基础 ¥${effectiveStallRate}/分，满改 Lv.5 可达 ¥${Math.round((STALL_VEHICLE_BASE_RATES[v.id] || 75) * 2.4)}/分 · 现做街坊急单连击翻倍）`
        : v.earnDesc;
      earnPanelHtml = `
        <div class="gx-earn-panel${panelCls}">
          <div class="gx-earn-panel-hd">
            <span class="gx-earn-panel-tag">${tagIcon}<span>${escapeHtml(v.earnTag || '载具定位')}</span></span>
            ${rightMeta}
          </div>
          ${stallHint ? `<div class="gx-earn-panel-desc">${escapeHtml(stallHint)}</div>` : ''}
        </div>
      `;
    }

    let econBannerHtml = '';
    if (progressStore && !access.available) {
      const diffBadge = canAfford
        ? `<span class="gx-econ-diff is-ready">柳币充足 · 立即提车</span>`
        : `<span class="gx-econ-diff">还差 ${escapeHtml(formatCoins(diff))}</span>`;
      econBannerHtml = `
        <div class="gx-econ-banner locked${canAfford ? ' can-afford' : ''}">
          <div class="gx-econ-head">
            <span class="gx-econ-title">${canAfford ? ICON.coin : ICON.lock}<span>未解锁私家车</span></span>
            <span class="gx-econ-price">${escapeHtml(formatCoins(price))}</span>
          </div>
          <div class="gx-econ-hint">${escapeHtml(v.unlockHint || '攒够柳州币即可永久购买并停入车库。')}${diffBadge}</div>
        </div>
      `;
    } else if (progressStore && access.available && price > 0) {
      econBannerHtml = `
        <div class="gx-econ-banner owned">
          <div class="gx-econ-head">
            <span class="gx-econ-title">${ICON.check}<span>已永久拥有</span></span>
            <span class="gx-econ-price">身价 ${escapeHtml(formatCoins(price))}</span>
          </div>
          <div class="gx-econ-hint">已计入车库估值与个人总身价，支持全套涂装、彩烟、底盘灯与桂B定制车牌。</div>
        </div>
      `;
    }

    const plateSummaryHtml = activePlate
      ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;background:var(--lz-surface-soft,#eef2f7);border:1.5px solid rgba(20,24,31,.14)">
          <span style="font:800 11px/1 var(--font-ui);color:var(--gx-muted)">当前悬挂车牌</span>
          <span class="gx-plate-chip style-${escapeHtml(activePlateRec?.style || 'blue')}">${escapeHtml(activePlate)}</span>
        </div>`
      : '';

    const quickModRowHtml =
      access.available && activeMode === 'showroom'
        ? `<div class="gx-quick-mod-row">
            <button type="button" class="gx-quick-mod-btn" data-gx-open-mode="workshop">${ICON.wrench}<span>${isStall ? '潮改与摆摊升级' : '潮改此爱车'}</span></button>
            <button type="button" class="gx-quick-mod-btn is-ghost" data-gx-open-mode="plates">${ICON.plate}<span>${activePlate ? '更换桂B车牌' : '定制桂B车牌'}</span></button>
          </div>`
        : '';

    const isCustomizing = activeMode === 'workshop' || activeMode === 'plates';

    if (isCustomizing) {
      // 工坊与车牌模式：左侧以 3D 实时互动展台为主视觉，下方保留紧凑参数条与当前改装摘要
      const paintName = VEHICLE_MOD_PAINTS.find((x) => x.id === vMods.paint)?.name || '原厂车漆';
      const glowName = VEHICLE_MOD_UNDERGLOW.find((x) => x.id === vMods.underglow)?.name || '无底盘灯';
      const smokeName = VEHICLE_MOD_SMOKE.find((x) => x.id === vMods.smoke)?.name || '经典白烟';
      detailEl.innerHTML = `
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px">
          <div>
            <div class="gx-hero-name" style="margin-top:0;font-size:20px">${escapeHtml(v.name)}</div>
            <div class="gx-hero-en" style="margin-top:2px;font-size:10.5px">${escapeHtml(v.en || '')}</div>
          </div>
          <span class="gx-hero-badges">
            ${tierPillHtml}
            <span class="gx-cat-pill">${escapeHtml(catMeta ? catMeta.label : v.category.toUpperCase())}</span>
          </span>
        </div>

        ${plateSummaryHtml}

        <div class="gx-compact-strip">
          <div class="gx-compact-pill"><small>极速</small><b>${effectiveTopSpeed} km/h</b></div>
          <div class="gx-compact-pill"><small>加速</small><b>${effectiveStats.accel}</b></div>
          <div class="gx-compact-pill"><small>操控</small><b>${effectiveStats.handling}</b></div>
          <div class="gx-compact-pill"><small>座位</small><b>${v.seats || 2} 座</b></div>
        </div>

        <div class="gx-feats">
          <span class="gx-feat">车漆 · ${escapeHtml(paintName)}</span>
          <span class="gx-feat">底盘 · ${escapeHtml(glowName)}</span>
          <span class="gx-feat">彩烟 · ${escapeHtml(smokeName)}</span>
          ${isStall ? `<span class="gx-feat">摆摊 Lv.${stallLv} · ¥${effectiveStallRate}/分</span>` : ''}
        </div>

        ${!access.available ? econBannerHtml : ''}
      `;
    } else {
      detailEl.innerHTML = `
        <div class="gx-hero" style="--gx-rarity:${rarityColor}">
          <div class="gx-hero-meta">
            <span class="gx-stars">${renderStars(v.rarity)}</span>
            <span class="gx-hero-badges">
              ${tierPillHtml}
              <span class="gx-cat-pill">${escapeHtml(catMeta ? `${catMeta.label} · ${catMeta.en}` : v.category.toUpperCase())}</span>
            </span>
          </div>
          <div class="gx-hero-name">${escapeHtml(v.name)}</div>
          <div class="gx-hero-en">${escapeHtml(v.en || '')}</div>
          <div class="gx-hero-bar"></div>
        </div>

        ${plateSummaryHtml}
        ${quickModRowHtml}
        ${earnPanelHtml}
        ${econBannerHtml}

        <div class="gx-spec-row">
          <div class="gx-spec-chip"><small>BRAND · 品牌</small><b>${escapeHtml(v.brand || '柳州精选')}</b></div>
          <div class="gx-spec-chip"><small>DRIVETRAIN · 驱动</small><b>${escapeHtml(v.driveLayout || '标准驱动')}</b></div>
          <div class="gx-spec-chip"><small>CAPACITY · 座位</small><b>${v.seats || 2} 人座</b></div>
          <div class="gx-spec-chip"><small>TOP SPEED · 极速</small><b>${effectiveTopSpeed} km/h${(isNinebot && ninebotMods?.speedUnlock) || perfDef?.id !== 'stock' ? '<span class="gx-spec-ecu">ECU</span>' : ''}</b></div>
        </div>

        <div class="gx-stats">
          ${STAT_META.map(([key, label]) => {
            const val = Math.max(0, Math.min(100, Number(effectiveStats?.[key] ?? 50)));
            return `<div class="gx-stat-row">
              <span>${label}</span>
              <div class="gx-stat-track"><div class="gx-stat-fill" data-stat-w="${val}" style="width:${sameVehicle ? val : 0}%"></div></div>
              <span class="gx-stat-val">${val}</span>
            </div>`;
          }).join('')}
        </div>

        ${
          Array.isArray(v.features) && v.features.length
            ? `<div class="gx-feats">${v.features.map((f) => `<span class="gx-feat">${escapeHtml(f)}</span>`).join('')}</div>`
            : ''
        }

        <p class="gx-desc">${escapeHtml(v.description || '')}</p>
      `;
    }

    if (sameVehicle) {
      detailEl.scrollTop = prevScrollTop;
    } else {
      detailEl.scrollTop = 0;
      requestAnimationFrame(() => {
        detailEl.querySelectorAll('[data-stat-w]').forEach((bar) => {
          bar.style.width = `${bar.dataset.statW}%`;
        });
      });
    }

    // 底部操作区必须先于 3D 展台同步完成更新，杜绝按钮/价格与选中载具脱节
    if (access.available) {
      const blockedReason = player?.getVehicleBlockReason?.();
      if (!blockedReason) scheduleGaragePrewarm(v.id);
      if (driveActionsEl) driveActionsEl.hidden = false;
      if (econActionsEl) {
        econActionsEl.hidden = true;
        econActionsEl.innerHTML = '';
      }
      const isDriving = Boolean(status.driving);
      const isDeployed = Boolean(status.deployed || isDriving);
      summonBtn.disabled = enterBtn.disabled = isDriving || Boolean(blockedReason);
      summonBtn.title = enterBtn.title = blockedReason || '';
      summonLbl.textContent = blockedReason
        ? '岛上禁行'
        : isDriving
          ? '当前驾驶中'
          : isDeployed
            ? '重新召唤'
            : '召唤到身边';
      enterLbl.textContent = blockedReason ? '回岸取车' : isDriving ? '已在车内' : '立即上车';
      if (recallBtn) recallBtn.hidden = !isDeployed;
    } else {
      if (driveActionsEl) driveActionsEl.hidden = true;
      if (econActionsEl) {
        econActionsEl.hidden = false;
        econActionsEl.innerHTML = `
          <button type="button" class="gx-btn-econ${canAfford ? ' can-afford' : ''}" style="width:100%;box-sizing:border-box" data-gx-buy="${escapeHtml(v.id)}">${canAfford ? ICON.coin : ICON.lock}<span>${escapeHtml(formatCoins(price))} 购买解锁</span></button>
        `;
      }
    }

    try {
      syncLiveStudioVehicle({ forceRebuild: false });
    } catch (err) {
      console.warn(`[GarageMenu] syncLiveStudioVehicle(${v.id}) failed:`, err);
      updateLiveStudioChrome();
    }
  }

  function renderCards() {
    renderHeaderState();
    renderedList = getFilteredVehicles();
    selectedId = resolveSafeVehicleId(selectedId);
    if (!renderedList.some((v) => v.id === selectedId)) {
      selectedId = renderedList[0]?.id || resolveSafeVehicleId(DEFAULT_VEHICLE_ID);
    }

    if (!renderedList.length) {
      gridEl.innerHTML = `<div class="gx-empty">没有找到匹配「${escapeHtml(searchQuery)}」的载具</div>`;
      renderDetail();
      return;
    }

    const rows = parseInt(getComputedStyle(root).getPropertyValue('--gx-rows'), 10) || 2;
    const minCells = Math.max(rows * 3, Math.ceil(renderedList.length / rows) * rows);
    const padSlots = Math.max(0, minCells - renderedList.length);

    renderPassEpoch++;
    const epoch = renderPassEpoch;
    cancelLiveThumbQueue();
    const pendingStatic = [];
    const pendingLiveIds = [];

    const coins = progressStore?.getCoins?.() ?? 0;
    const isInf = Boolean(progressStore?.isInfiniteCoins?.());

    let html = '';
    for (const v of renderedList) {
      const st = getVehicleStatus(v.id);
      const access = getVehicleAccess(v.id);
      const isSelected = v.id === selectedId;
      const thumbInfo = resolveInitialThumbnail(v.id);
      if (!thumbInfo.url) {
        if (thumbInfo.staticUrl) pendingStatic.push([v.id, thumbInfo.staticUrl]);
        else pendingLiveIds.push(v.id);
      }
      const clsColor = CLASS_COLOR[v.perfClass] || '#d8a800';
      const isDriving = Boolean(st.driving);
      const isDeployed = Boolean(st.deployed || isDriving);
      const isStall = Number(v.stallIncomePerMin) > 0;
      const isDriftBonus = Number(v.driftBonusMult) > 1;
      const price = Number(access.price ?? v.price ?? 0) || 0;
      const canAfford = isInf || coins >= price;

      let statusText = '';
      let statusCls = '';
      let statusIcon = '';
      if (!access.available) {
        statusText = formatCoins(price);
        statusCls = canAfford ? ' can-buy' : ' locked';
        statusIcon = canAfford ? ICON.coin : ICON.lock;
      } else if (isDriving) {
        statusText = '当前驾驶中';
        statusCls = ' driving';
      } else if (isDeployed) {
        statusText = Number.isFinite(st.distance)
          ? `已停放 · ${st.distance >= 1000 ? `${(st.distance / 1000).toFixed(1)}km` : `${Math.round(st.distance)}m`}`
          : '已停放';
        statusCls = '';
      } else {
        statusText = price === 0 ? '免费自带' : '车库待命';
        statusCls = ' standby';
      }

      const tierOverlayHtml = v.tierLabel
        ? `<span class="gx-tier-pill gx-card-tier${isStall ? ' is-stall' : ''}" data-tier="${escapeHtml(v.tier || 'T1')}">${escapeHtml(v.tierLabel)}</span>`
        : '';

      const earnRowHtml = isStall
        ? `<div class="gx-card-earn">
            <span class="gx-earn-pill is-stall">${ICON.store}<span>${escapeHtml(v.earnTag)} · Lv.${getVehicleModsState(v.id).stallLevel || 1}</span></span>
            <span class="gx-earn-rate">¥${getEffectiveStallRatePerMin(v.id) || v.stallIncomePerMin}/分</span>
          </div>`
        : isDriftBonus
          ? `<div class="gx-card-earn">
              <span class="gx-earn-pill is-bonus">${ICON.bolt}<span>${escapeHtml(v.earnTag)}</span></span>
              <span class="gx-earn-snippet">滨江漂移收益加成</span>
            </div>`
          : `<div class="gx-card-earn">
              <span class="gx-earn-pill">${escapeHtml(v.earnTag || v.tierLabel || '精选载具')}</span>
              <span class="gx-earn-snippet">${escapeHtml(v.earnDesc || '')}</span>
            </div>`;

      const lockedCardCls = !access.available ? ' is-locked' : '';
      const stallCardCls = isStall ? ' is-stall-card' : '';

      html += `<button type="button" class="gx-card${isSelected ? ' selected' : ''}${lockedCardCls}${stallCardCls}" data-gx-card="${escapeHtml(v.id)}">
        <div class="gx-card-hd">
          <div class="gx-card-name">
            <b>${escapeHtml(v.name)}</b>
            <small>${escapeHtml(v.brand || v.en || '')}</small>
          </div>
          <span class="gx-card-status${statusCls}">${statusIcon}<span>${escapeHtml(statusText)}</span></span>
        </div>
        <div class="gx-card-shot-wrap">
          <div class="gx-card-shot">
            ${
              thumbInfo.url
                ? `<img src="${escapeHtml(thumbInfo.url)}" alt="${escapeHtml(v.name)}" decoding="async" draggable="false" />`
                : `<div class="gx-shot-ph" data-gx-ph="${escapeHtml(v.id)}"></div>`
            }
          </div>
          ${tierOverlayHtml}
        </div>
        ${earnRowHtml}
        <div class="gx-card-foot">
          <span class="gx-card-stars">${renderStars(v.rarity)}</span>
          <span class="gx-class-badge" style="--gx-cls:${clsColor}"><i>${escapeHtml(v.perfClass || 'C')}</i><em>${v.perfScore ?? 400}</em></span>
        </div>
      </button>`;
    }

    for (let i = 0; i < padSlots; i++) {
      html += `<div class="gx-slot" aria-hidden="true">
        ${ICON.lock}
        <b>待解锁车位</b>
        <small>OPEN BAY · 支持持续扩充</small>
      </div>`;
    }

    gridEl.innerHTML = html;
    renderDetail();
    for (let i = 0; i < pendingStatic.length; i++) {
      fetchStaticThumbAsync(pendingStatic[i][0], pendingStatic[i][1], epoch);
    }
    for (let i = 0; i < pendingLiveIds.length; i++) {
      enqueueLiveThumb(pendingLiveIds[i]);
    }
  }

  function selectCard(id, scrollIntoView = true) {
    if (!id || !renderedList.some((v) => v.id === id)) return;
    if (id !== selectedId) sfx()?.playUiClick?.();
    selectedId = id;
    gridEl.querySelectorAll('.gx-card').forEach((card) => {
      const match = card.dataset.gxCard === id;
      card.classList.toggle('selected', match);
      if (match && scrollIntoView) {
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    });
    renderDetail();
  }

  function switchCategoryByDelta(delta) {
    const idx = Math.max(0, VEHICLE_CATEGORIES.findIndex((c) => c.id === activeCategory));
    const next = (idx + delta + VEHICLE_CATEGORIES.length) % VEHICLE_CATEGORIES.length;
    activeCategory = VEHICLE_CATEGORIES[next].id;
    sfx()?.playGarageTab?.();
    renderTabs();
    renderCards();
  }

  function doBuy(id) {
    if (!id || !progressStore) return;
    const v = getVehicleDef(id);
    if (!v) return;
    const access = getVehicleAccess(id);
    const res = progressStore.buyVehicle(id);
    if (!res?.ok) {
      sfx()?.playUiClick?.();
      const coins = progressStore.getCoins?.() ?? 0;
      const diff = Math.max(0, (access.price || 0) - coins);
      hud?.toast?.(
        diff > 0
          ? `柳州币不足（还差 ${formatCoins(diff)}），去风情港玩游戏、摆摊或冲测速门即可赚币`
          : res?.error || '柳州币余额不足，可通过摆摊、测速或风情港小游戏赚取柳币'
      );
      return;
    }
    sfx()?.playVehicleSummon?.();
    const effectiveRate = getEffectiveStallRatePerMin(v.id) || Number(v.stallIncomePerMin) || 0;
    hud?.toast?.(
      effectiveRate > 0
        ? `恭喜购入 ${v.name}！停稳下车后按 G 即可开摊接单生钱（基础 ¥${effectiveRate}/分）`
        : `恭喜购入 ${v.name}！已永久解锁并计入个人身价`
    );
    renderHeaderState();
    if (activeMode === 'workshop') {
      renderDetail();
      renderWorkshopView();
    } else if (activeMode === 'plates') {
      renderDetail();
      renderPlatesView();
    } else {
      renderCards();
    }
  }

  function doSummon(id) {
    const reason = player?.getVehicleBlockReason?.();
    if (reason) {
      hud?.toast?.(reason);
      return;
    }
    const safeId = resolveSafeVehicleId(id);
    if (!safeId) return;
    const v = getVehicleDef(safeId);
    const access = getVehicleAccess(safeId);
    if (!access.available) {
      sfx()?.playUiClick?.();
      hud?.toast?.(`「${v?.name || safeId}」尚未解锁，需 ${formatCoins(access.price)} 购买解锁`);
      return;
    }
    const st = getVehicleStatus(safeId);
    if (st.driving) {
      close();
      return;
    }
    close();
    sfx()?.playVehicleSummon?.();
    if (typeof player?.summonVehicle === 'function') {
      player.summonVehicle(safeId);
    } else if (safeId === 'ae86') {
      player?.summonCar?.();
      hud?.toast?.(`${v?.name || 'AE86'} 已召唤到身边 · 按 E 上车`);
    } else {
      player?.summonBike?.();
      hud?.toast?.(`${v?.name || '电动车'} 已召唤到身边 · 按 E 上车`);
    }
  }

  function doEnter(id) {
    const reason = player?.getVehicleBlockReason?.();
    if (reason) {
      hud?.toast?.(reason);
      return;
    }
    const safeId = resolveSafeVehicleId(id);
    if (!safeId) return;
    const v = getVehicleDef(safeId);
    const access = getVehicleAccess(safeId);
    if (!access.available) {
      sfx()?.playUiClick?.();
      hud?.toast?.(`「${v?.name || safeId}」尚未解锁，需 ${formatCoins(access.price)} 购买解锁`);
      return;
    }
    const st = getVehicleStatus(safeId);
    if (st.driving) {
      close();
      return;
    }
    close();
    sfx()?.playVehicleSummon?.();
    if (typeof player?.enterVehicle === 'function') {
      player.enterVehicle(safeId);
    } else {
      doSummon(safeId);
    }
  }

  // =========================================================================
  // Phase 2 · 全 18 车潮改工坊 + 摆摊车 Lv.1-5 + 桂B车牌定制与周拍渲染与交互
  // =========================================================================

  function renderWorkshopView() {
    if (!workshopEl) return;
    selectedId = resolveSafeVehicleId(selectedId);
    const v = getVehicleDef(selectedId) || VEHICLE_CATALOG[0];
    if (!v) return;
    const access = getVehicleAccess(v.id);
    const mods = getVehicleModsState(v.id);
    const ownedSet = new Set(Array.isArray(mods.owned) ? mods.owned : []);
    const isStall = isStallVehicle(v.id);

    const vehStripHtml = VEHICLE_CATALOG.map((item) => {
      const acc = getVehicleAccess(item.id);
      const act = item.id === v.id;
      return `<button type="button" class="gx-ws-veh-pill${act ? ' active' : ''}${acc.available ? '' : ' is-locked'}" data-gx-ws-veh="${escapeHtml(item.id)}">
        <span>${escapeHtml(item.name.split('·')[0].trim())}</span>
        ${acc.available ? '' : ICON.lock}
      </button>`;
    }).join('');

    const renderSlotItems = (slot, list, wide = false) =>
      `<div class="gx-ws-grid${wide ? ' is-wide' : ''}">
        ${list
          .map((item) => {
            const modKey = `${slot}:${item.id}`;
            const active = (mods[slot] || (slot === 'decal' || slot === 'underglow' ? 'none' : 'stock')) === item.id;
            const owned = item.price <= 0 || ownedSet.has(modKey);
            const badgeText = active ? '已装配' : owned ? '已拥有' : formatCoins(item.price);
            let swHtml = '';
            if (slot === 'paint' || slot === 'underglow' || slot === 'smoke') {
              const cls =
                item.finish === 'chameleon'
                  ? 'gx-ws-swatch is-chameleon'
                  : item.animated
                    ? 'gx-ws-swatch is-breath'
                    : item.id === 'none'
                      ? 'gx-ws-swatch is-none'
                      : 'gx-ws-swatch';
              swHtml = `<span class="${cls}" style="--ws-sw:${escapeHtml(item.hex || '#ffffff')}"></span>`;
            } else if (slot === 'decal') {
              swHtml = `<span class="gx-ws-swatch${item.id === 'none' ? ' is-none' : ''}" style="--ws-sw:${escapeHtml(item.accent || '#14181f')}"></span>`;
            } else if (slot === 'horn') {
              swHtml = `<span style="display:inline-flex;color:var(--gx-ink)">${ICON.horn}</span>`;
            } else if (slot === 'perf') {
              swHtml = `<span style="display:inline-flex;color:var(--gx-ink)">${ICON.bolt}</span>`;
            }

            let subDesc = '';
            if (slot === 'paint') {
              const finishMap = { gloss: '原厂亮面', matte: '丝绒哑光', pearl: '珠光流彩', metallic: '金属质感', chrome: '镜面电镀', chameleon: '激光变色龙' };
              subDesc = finishMap[item.finish] || '标准车漆';
            } else if (slot === 'decal') {
              subDesc = item.text ? `车身字样「${item.text}」` : '保持素雅原厂漆面';
            } else if (slot === 'underglow') {
              subDesc = item.animated ? '呼吸渐变霓虹 · 0 动态光源' : item.id === 'none' ? '默认关闭' : '地面柔和霓虹光晕';
            } else if (slot === 'smoke') {
              subDesc = item.sparkle ? '星尘微闪彩烟 · 1 Draw Call' : item.id === 'stock' ? '经典白烟' : '漂移拉烟定制染色';
            } else if (slot === 'horn') {
              subDesc = item.id === 'stock' ? '标准鸣笛' : '联机广播同步专属声浪';
            } else if (slot === 'perf') {
              if (item.id === 'stock') subDesc = '原厂底盘标定';
              else {
                const spdPct = Math.round(((item.boostMult || 1) - 1) * 100);
                const accPct = Math.round(((item.accelMult || 1) - 1) * 100);
                const gripPct = Math.round(((item.gripMult || 1) - 1) * 100);
                subDesc = `极速+${spdPct}% · 加速+${accPct}% · 抓地+${gripPct}%${item.hasSpoiler ? ' · 含尾翼' : ''}`;
              }
            }

            return `<button type="button" class="gx-ws-item${active ? ' is-active' : ''}${owned ? ' is-owned' : ''}"
              data-gx-vmod-slot="${escapeHtml(slot)}" data-gx-vmod-id="${escapeHtml(item.id)}"
              ${access.available ? '' : 'disabled'}>
              <div class="gx-ws-item-top">${swHtml}<span class="gx-ws-badge">${escapeHtml(badgeText)}</span></div>
              <div class="gx-ws-name">${escapeHtml(item.name)}</div>
              <div class="gx-ws-desc">${escapeHtml(subDesc)}</div>
            </button>`;
          })
          .join('')}
      </div>`;

    let stallUpgradeHtml = '';
    if (isStall) {
      const curLv = Math.max(1, Math.min(5, mods.stallLevel || 1));
      const previewLv = studioPreviewStallLevel || curLv;
      const baseRate = STALL_VEHICLE_BASE_RATES[v.id] || 35;
      const curTier = getStallUpgradeTier(curLv);
      const nextTier = curLv < 5 ? getStallUpgradeTier(curLv + 1) : null;
      const curRate = Math.round(baseRate * (curTier?.incomeMult || 1));
      const nextRate = nextTier ? Math.round(baseRate * (nextTier.incomeMult || 1)) : curRate;
      const specialtyList = STALL_SPECIALTY_MENUS[v.id] || [];
      const tiersHtml = STALL_UPGRADE_TIERS.map((t) => {
        const done = t.level <= curLv;
        const isNext = t.level === curLv + 1;
        const isPrev = previewLv === t.level && studioCameraKey === 'side_stall';
        const r = Math.round(baseRate * t.incomeMult);
        const dishUnlock = specialtyList.find((d) => d.minLevel === t.level);
        const dishLine = dishUnlock ? `解锁现做「${dishUnlock.name}」+¥${dishUnlock.baseTip}` : t.visualDesc;
        return `<div class="gx-stall-tier${done ? ' is-done' : ''}${isNext ? ' is-next' : ''}${isPrev ? ' is-previewing' : ''}" data-gx-stall-preview-lv="${t.level}" title="点击在左侧 3D 展台实时预览 Lv.${t.level} 展开外观">
          <b>LV.${t.level} · ${done ? '已装' : formatCoins(t.price)}</b>
          <span>${escapeHtml(t.name.replace(/^Lv\.\d+\s*/, ''))}</span>
          <small>基础 ¥${r}/分 · 备货 ${t.stockMinutes}分钟</small>
          <small>${escapeHtml(dishLine)}</small>
        </div>`;
      }).join('');

      stallUpgradeHtml = `
        <section class="gx-ws-card gx-glass gx-stall-card">
          <div class="gx-ws-card-hd">
            <span class="gx-ws-card-title">${ICON.store}<span>创业摆摊车设备升级（当前 Lv.${curLv} · ¥${curRate}/分）</span></span>
            <span class="gx-ws-card-sub">点击各等级卡片可 3D 实时展开预览</span>
          </div>
          <div class="gx-stall-tiers">${tiersHtml}</div>
          <div class="gx-stall-upgrade-row">
            <span style="font:700 12px/1.4 var(--font-ui);color:var(--gx-ink)">
              ${
                nextTier
                  ? `下一级「${escapeHtml(nextTier.name)}」：基础产速 ¥${curRate} → ¥${nextRate}/分（+${Math.round((nextTier.incomeMult - 1) * 100)}%），同步解锁 3D 升级实体摊件！`
                  : '已满级 Lv.5 五星主理人旗舰摊，享受 +140% 产速、双倍备货与金字音乐招客光环！'
              }
            </span>
            ${
              nextTier && access.available
                ? `<button type="button" class="gx-btn-primary" style="padding:9px 16px;font-size:13px" data-gx-stall-upgrade="${escapeHtml(v.id)}">${ICON.up}<span>${escapeHtml(formatCoins(nextTier.price))} 升至 Lv.${nextTier.level}</span></button>`
                : ''
            }
          </div>
        </section>
      `;
    }

    const lockedNotice = !access.available
      ? `<div class="gx-econ-banner locked" style="margin-bottom:2px">
          <div class="gx-econ-head"><span class="gx-econ-title">${ICON.lock}<span>尚未拥有「${escapeHtml(v.name)}」</span></span><span class="gx-econ-price">${escapeHtml(formatCoins(v.price))}</span></div>
          <div class="gx-econ-hint">先在左侧点击购买解锁此车，即可开启全套车漆、拉花、底盘灯、彩烟与竞技套件改装。</div>
        </div>`
      : '';

    const ninebotPartsHtml = v.id === 'ninebot' && access.available ? renderNinebotPartsHtml() : '';

      const vehHandling = getVehicleHandling(v.id);
      const canVehDriftSmoke = !isTwoWheelerVehicle(v.id) && Boolean(vehHandling?.canDrift && vehHandling?.tireSmoke);
      const smokeSectionHtml = canVehDriftSmoke
        ? `<section class="gx-ws-card gx-glass">
            <div class="gx-ws-card-hd">
              <span class="gx-ws-card-title">${ICON.wheel}<span>漂移彩色胎烟</span></span>
              <span class="gx-ws-card-sub">COLORED DRIFT SMOKE · 实时试喷</span>
            </div>
            ${renderSlotItems('smoke', VEHICLE_MOD_SMOKE, false)}
          </section>`
        : `<section class="gx-ws-card gx-glass" style="opacity:0.8">
            <div class="gx-ws-card-hd">
              <span class="gx-ws-card-title">${ICON.wheel}<span>漂移彩色胎烟（当前车型不支持漂移）</span></span>
              <span class="gx-ws-card-sub">仅适配可漂移跑车（AE86 / RX-7 / 银梭 / N Vision 74 / Countach）</span>
            </div>
            <div style="font:700 11.5px/1.45 var(--font-ui);color:var(--gx-muted);padding:2px 2px 4px">
              已防误购拦截：当前车型底盘无漂移拉烟机制，切换至可漂移跑车即可装配彩烟并参加滨江漂移挑战。
            </div>
          </section>`;

    workshopEl.innerHTML = `
      <div class="gx-ws-bar gx-glass">
        <div style="display:flex;align-items:center;gap:8px">
          <span class="gx-nb-tag">WORKSHOP</span>
          <b style="font:900 13px/1 var(--font-ui)">切换改装爱车：</b>
        </div>
        <div class="gx-ws-veh-strip">${vehStripHtml}</div>
      </div>

      ${lockedNotice}
      ${stallUpgradeHtml}

      <section class="gx-ws-card gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.spark}<span>高阶车漆与质感</span></span>
          <span class="gx-ws-card-sub">PAINT & FINISH · 全${VEHICLE_CATALOG.length}车通用</span>
        </div>
        ${renderSlotItems('paint', VEHICLE_MOD_PAINTS, false)}
      </section>

      <section class="gx-ws-card gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.star}<span>柳州主题拉花 / 痛车</span></span>
          <span class="gx-ws-card-sub">LIUZHOU LIVERY · 0 新增 Draw Call</span>
        </div>
        ${renderSlotItems('decal', VEHICLE_MOD_DECALS, true)}
      </section>

      <section class="gx-ws-card gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.bolt}<span>霓虹底盘氛围灯</span></span>
          <span class="gx-ws-card-sub">UNDERGLOW · 自动切换暗棚预览</span>
        </div>
        ${renderSlotItems('underglow', VEHICLE_MOD_UNDERGLOW, false)}
      </section>

      ${smokeSectionHtml}

      <section class="gx-ws-card gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.horn}<span>个性喇叭与声浪</span></span>
          <span class="gx-ws-card-sub">CUSTOM HORN · 联机同步</span>
        </div>
        ${renderSlotItems('horn', VEHICLE_MOD_HORNS, true)}
      </section>

      <section class="gx-ws-card gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.wrench}<span>${v.id === 'ninebot' ? '性能套件与九号专属改装件' : '轻量竞技性能套件'}</span></span>
          <span class="gx-ws-card-sub">PERFORMANCE & AERO</span>
        </div>
        ${renderSlotItems('perf', VEHICLE_MOD_PERF, true)}
        ${ninebotPartsHtml}
      </section>
    `;
  }

  function sanitizePlateInput(raw, isVanity) {
    const clean = String(raw || '')
      .toUpperCase()
      .replace(/^桂B[·\-\s]*/i, '')
      .replace(/[^A-Z0-9]/g, '');
    return clean.slice(0, isVanity ? 6 : 5);
  }

  function renderPlatesView() {
    if (!platesEl) return;
    selectedId = resolveSafeVehicleId(selectedId);
    const v = getVehicleDef(selectedId) || VEHICLE_CATALOG[0];
    const plan = LICENSE_PLATE_PLANS[platePlanId] || LICENSE_PLATE_PLANS.standard;
    const isVanity = plan.id === 'vanity';
    const cleanCode = sanitizePlateInput(plateDraftCode, isVanity) || (isVanity ? 'D88888' : 'LZ888');
    const previewPlateText = `桂B·${cleanCode}`;
    const ownedPlates = getOwnedPlatesState();
    const activePlate = getActivePlateState(v?.id || selectedId);

    const vehStripHtml = VEHICLE_CATALOG.map((item) => {
      const acc = getVehicleAccess(item.id);
      const act = item.id === v.id;
      return `<button type="button" class="gx-ws-veh-pill${act ? ' active' : ''}${acc.available ? '' : ' is-locked'}" data-gx-ws-veh="${escapeHtml(item.id)}">
        <span>${escapeHtml(item.name.split('·')[0].trim())}</span>
        ${acc.available ? '' : ICON.lock}
      </button>`;
    }).join('');

    const ownedHtml = ownedPlates.length
      ? ownedPlates
          .map((p) => {
            const isEq = activePlate === p.plateText;
            return `<div class="gx-owned-plate-row${isEq ? ' is-equipped' : ''}" data-gx-preview-plate="${escapeHtml(p.plateText)}" data-gx-preview-style="${escapeHtml(p.style || 'blue')}">
              <div style="display:flex;align-items:center;gap:8px;min-width:0">
                <span class="gx-plate-render is-mini style-${escapeHtml(p.style || 'blue')}">${escapeHtml(p.plateText)}</span>
                <span style="font:700 11px/1.2 var(--font-ui);color:var(--gx-muted)">${p.unique ? '全服唯一靓号' : p.planId === 'vanity' ? '个性特牌' : '自选蓝牌'}</span>
              </div>
              <button type="button" class="gx-btn-sec" style="flex:none;padding:6px 11px;font-size:11.5px"
                data-gx-equip-plate="${escapeHtml(isEq ? '' : p.plateText)}">
                ${isEq ? '卸下' : `挂到${escapeHtml((v?.name || '爱车').split('·')[0].trim())}`}
              </button>
            </div>`;
          })
          .join('')
      : `<div style="padding:14px;border-radius:10px;background:var(--lz-surface-soft,#eef2f7);font:700 12px/1.5 var(--font-ui);color:var(--gx-muted);text-align:center">还没有自选车牌，在上方输入心仪「桂B」号码即可铸造并实时预览挂在车尾的效果。</div>`;

    const nowMs = Date.now();
    const auctionsHtml = auctionList
      .map((item) => {
        const curBid = Math.max(0, Math.round(Number(item.currentBid) || 0));
        const minInc = Math.max(100, Math.round(Number(item.minIncrement) || 500));
        const minNextBid = curBid > 0 ? curBid + minInc : Math.round(Number(item.startPrice) || 8888);
        const endsAt = Number(item.endsAt) || getNextSunday20Ms();
        const countdown = formatCountdownMs(endsAt - nowMs);
        const leaderText = item.highestBidderName ? `领先：${item.highestBidderName}` : '暂无人出价 · 抢首拍';
        return `<div class="gx-auction-card" data-gx-preview-plate="${escapeHtml(item.plateText)}" data-gx-preview-style="${escapeHtml(item.style || 'gold')}" title="点击在左侧 3D 车尾试挂此靓号">
          <div class="gx-auction-top">
            <span class="gx-plate-render is-mini style-${escapeHtml(item.style || 'gold')}">${escapeHtml(item.plateText)}</span>
            <span class="gx-tier-pill" data-tier="T4">${escapeHtml(item.tier || '全服唯一')}</span>
          </div>
          <div class="gx-auction-meta">
            <span>${escapeHtml(leaderText)}</span>
            <span>截拍 ${escapeHtml(countdown)}</span>
          </div>
          <div class="gx-auction-meta">
            <span>${curBid > 0 ? '当前最高价' : '起拍底价'}</span>
            <b>${escapeHtml(formatCoins(curBid > 0 ? curBid : item.startPrice))}</b>
          </div>
          <div class="gx-auction-bid-row">
            <input type="number" class="gx-auction-bid-input" data-gx-bid-input="${escapeHtml(item.id)}"
              min="${minNextBid}" step="${minInc}" value="${minNextBid}" />
            <button type="button" class="gx-btn-primary" style="flex:1;padding:7px 10px;font-size:12px"
              data-gx-bid-submit="${escapeHtml(item.id)}">${ICON.gavel}<span>加价竞拍</span></button>
          </div>
        </div>`;
      })
      .join('');

    platesEl.innerHTML = `
      <div class="gx-ws-bar gx-glass">
        <div style="display:flex;align-items:center;gap:8px">
          <span class="gx-nb-tag">PLATES 3D</span>
          <b style="font:900 13px/1 var(--font-ui)">切换挂牌预览爱车：</b>
        </div>
        <div class="gx-ws-veh-strip">${vehStripHtml}</div>
      </div>

      <div class="gx-plates-col gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.plate}<span>桂B 定制车牌工坊（输入号码左侧 3D 车尾实时上牌）</span></span>
          <span class="gx-ws-card-sub">LIVE 3D REAR PLATE</span>
        </div>

        <div class="gx-plate-preview-stage">
          <div class="gx-plate-render style-${escapeHtml(plan.style)}" data-gx-plate-preview>${escapeHtml(previewPlateText)}</div>
        </div>

        <div class="gx-plate-plans">
          <button type="button" class="gx-plate-plan${plan.id === 'standard' ? ' active' : ''}" data-gx-plate-plan="standard">
            <b>${escapeHtml(LICENSE_PLATE_PLANS.standard.name)}</b>
            <span>${escapeHtml(formatCoins(LICENSE_PLATE_PLANS.standard.price))}</span>
            <small>5 位数字/字母组合 · 蓝底白字</small>
          </button>
          <button type="button" class="gx-plate-plan${plan.id === 'vanity' ? ' active' : ''}" data-gx-plate-plan="vanity">
            <b>${escapeHtml(LICENSE_PLATE_PLANS.vanity.name)}</b>
            <span>${escapeHtml(formatCoins(LICENSE_PLATE_PLANS.vanity.price))}</span>
            <small>4~6 位个性词缀 · 绿金/特牌</small>
          </button>
        </div>

        <div class="gx-plate-input-row">
          <span class="gx-plate-prefix">桂B ·</span>
          <input type="text" class="gx-plate-input" data-gx-plate-code maxlength="${isVanity ? 6 : 5}"
            value="${escapeHtml(plateDraftCode)}" placeholder="${isVanity ? '输入 4~6 位字母数字' : '输入 5 位字母数字'}" />
          <button type="button" class="gx-btn-primary" style="padding:9px 14px;font-size:13px;flex:none"
            data-gx-plate-mint ${plateSubmitting ? 'disabled' : ''}>
            ${ICON.coin}<span>${plateSubmitting ? '办理中' : `${formatCoins(plan.price)} 制牌`}</span>
          </button>
        </div>

        <div class="gx-ws-card-hd" style="margin-top:4px">
          <span class="gx-ws-card-title">${ICON.check}<span>我的车牌库（当前爱车：${escapeHtml((v?.name || '').split('·')[0].trim())}）</span></span>
          <span class="gx-ws-card-sub">${ownedPlates.length} 块</span>
        </div>
        <div class="gx-owned-plates">${ownedHtml}</div>
      </div>

      <div class="gx-plates-col gx-glass">
        <div class="gx-ws-card-hd">
          <span class="gx-ws-card-title">${ICON.gavel}<span>全服唯一顶级靓号周拍（点击卡片可 3D 车尾试挂）</span></span>
          <button type="button" class="gx-btn-sec" style="flex:none;padding:5px 10px;font-size:11px" data-gx-refresh-auctions>
            ${ICON.recall}<span>${auctionsLoading ? '刷新中' : '刷新拍价'}</span>
          </button>
        </div>
        <div style="font:600 11.5px/1.5 var(--font-ui);color:var(--gx-muted)">
          每周日晚 20:00 落槌 · 全服仅此 1 块，成交凭证自动邮箱派发，未中标出价原路全额退还。
        </div>
        <div class="gx-auction-grid">${auctionsHtml}</div>
      </div>
    `;
  }

  function setMode(nextMode) {
    const clean = nextMode === 'workshop' || nextMode === 'plates' ? nextMode : 'showroom';
    if (activeMode !== clean) sfx()?.playGarageTab?.();
    activeMode = clean;
    root.querySelectorAll('[data-gx-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gxMode === activeMode);
    });
    if (tabsWrapEl) tabsWrapEl.hidden = activeMode !== 'showroom';
    if (railEl) railEl.hidden = activeMode !== 'showroom';
    if (workshopEl) workshopEl.hidden = activeMode !== 'workshop';
    if (platesEl) platesEl.hidden = activeMode !== 'plates';
    if (bodyEl) {
      bodyEl.classList.toggle('is-customizing', activeMode === 'workshop' || activeMode === 'plates');
      bodyEl.classList.toggle('is-plates-mode', activeMode === 'plates');
    }

    studioPreviewPlate = null;
    studioPreviewStallLevel = null;
    renderHeaderState();
    if (activeMode === 'showroom') {
      setStudioCameraFocus('hero_34', { dark: false });
      renderTabs();
      renderCards();
      requestAnimationFrame(() => {
        updateTabIndicator();
        liveStudio?.resize?.();
      });
    } else if (activeMode === 'workshop') {
      setStudioCameraFocus('hero_34', { dark: false });
      renderDetail();
      renderWorkshopView();
      requestAnimationFrame(() => liveStudio?.resize?.());
    } else if (activeMode === 'plates') {
      setStudioCameraFocus('rear_plate', { dark: false });
      renderDetail();
      renderPlatesView();
      fetchPlateAuctions();
      requestAnimationFrame(() => liveStudio?.resize?.());
    }
  }

  function handleUniversalModClick(slot, itemId) {
    const vid = resolveSafeVehicleId(selectedId);
    if (!vid) return;
    const access = getVehicleAccess(vid);
    if (!access.available) {
      sfx()?.playUiClick?.();
      hud?.toast?.('请先购买解锁该载具后再进行改装');
      return;
    }
    if (slot === 'smoke' && itemId !== 'stock') {
      const h = getVehicleHandling(vid);
      if (isTwoWheelerVehicle(vid) || !h?.canDrift || !h?.tireSmoke) {
        sfx()?.playUiClick?.();
        hud?.toast?.('当前车型不支持漂移拉烟，换乘 AE86 / RX-7 / Countach 等可漂移跑车即可装配彩烟！', 3200);
        return;
      }
    }

    let res = null;
    if (typeof progressStore?.buyOrEquipVehicleMod === 'function') {
      res = progressStore.buyOrEquipVehicleMod(vid, slot, itemId);
    } else {
      const mods = getVehicleModsState(vid);
      const key = `${slot}:${itemId}`;
      const owned = mods.owned.includes(key);
      if (!owned) mods.owned.push(key);
      mods[slot] = itemId;
      localVehicleModsMap.set(vid, mods);
      res = { ok: true, purchased: !owned, mods };
    }

    if (!res?.ok) {
      sfx()?.playUiClick?.();
      hud?.toast?.(res?.error || '柳州币余额不足');
      return;
    }

    if (slot === 'horn') {
      sfx()?.playHorn?.(itemId) || sfx()?.playModInstall?.();
    } else {
      sfx()?.playModInstall?.();
    }

    const plateText = getActivePlateState(vid);
    const plateRec = getPlateRecord(plateText);
    onVehicleModsChange?.(vid, res.mods, { plateText, plateStyle: plateRec?.style || 'blue' });
    studio?.invalidate?.(vid);

    // 按改装槽位自动切换最佳 3D 展台镜头与暗棚/胎烟特效
    if (slot === 'underglow') {
      setStudioCameraFocus('underglow', { dark: itemId !== 'none' });
    } else if (slot === 'smoke') {
      setStudioCameraFocus('smoke', { dark: false });
    } else {
      setStudioCameraFocus('hero_34', { dark: false });
    }

    renderHeaderState();
    renderDetail();
    renderWorkshopView();
    syncLiveStudioVehicle({ forceRebuild: false, refit: slot === 'perf' });

    const slotLabels = { paint: '车漆', decal: '拉花', underglow: '底盘灯', smoke: '胎烟', horn: '喇叭声浪', perf: '性能套件' };
    hud?.toast?.(
      res.purchased
        ? `已购入并装配${slotLabels[slot] || '改装件'}！实时生效并同步联机`
        : `已切换${slotLabels[slot] || '改装件'}配置`
    );
  }

  function handleStallUpgradeClick(vid) {
    const targetId = vid || selectedId;
    if (!isStallVehicle(targetId)) return;
    if (typeof progressStore?.upgradeStallLevel !== 'function') {
      hud?.toast?.('当前存档不支持摆摊升级');
      return;
    }
    const res = progressStore.upgradeStallLevel(targetId);
    if (!res?.ok) {
      sfx()?.playUiClick?.();
      hud?.toast?.(res?.error || '柳州币余额不足');
      return;
    }
    sfx()?.playModInstall?.();
    studioPreviewStallLevel = null;
    onStallUpgrade?.(targetId, res.stallLevel, res.mods);
    onVehicleModsChange?.(targetId, res.mods, {
      plateText: getActivePlateState(targetId),
      plateStyle: getPlateRecord(getActivePlateState(targetId))?.style || 'blue',
    });
    hud?.toast?.(`升级成功！「${res.tier?.name || `Lv.${res.stallLevel}`}」3D 摊位外观与收益加成已生效！`, 3400);
    setStudioCameraFocus('side_stall', { dark: false });
    renderHeaderState();
    renderDetail();
    renderWorkshopView();
    syncLiveStudioVehicle({ forceRebuild: false, stallOpen: true, stallLevel: res.stallLevel, refit: true });
  }

  function buildAuthHeaders() {
    const token = getAuth()?.getToken?.() || '';
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  async function fetchPlateAuctions() {
    if (auctionsLoading || typeof globalThis.fetch !== 'function') return;
    auctionsLoading = true;
    try {
      const res = await globalThis.fetch('/api/plates/auctions', { method: 'GET', headers: buildAuthHeaders() });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const list = Array.isArray(data?.plates)
          ? data.plates
          : Array.isArray(data?.auctions)
            ? data.auctions
            : Array.isArray(data)
              ? data
              : null;
        if (list && list.length) {
          auctionList = list.map((a, idx) => ({
            id: a.id || a.plateId || `auc_${idx + 1}`,
            plateText: a.plateText || a.plate_text || `桂B·8888${idx}`,
            style: a.style || 'gold',
            tier: a.tier || '全服唯一',
            startPrice: Number(a.startPrice ?? a.start_price ?? 8888),
            minIncrement: Number(a.minIncrement ?? a.min_increment ?? 500),
            currentBid: Number(a.currentBid ?? a.current_bid ?? 0),
            highestBidderName:
              a.highestBidderNick ||
              a.highestBidderName ||
              a.highest_bidder_nick ||
              a.highest_bidder_name ||
              a.ownerNick ||
              a.owner_nick ||
              '',
            endsAt: Number(a.endsAt ?? a.ends_at ?? getNextSunday20Ms()),
            status: a.status || 'active',
          }));
        }
      }
    } catch {
      /* offline fallback keeps seeded auctions */
    } finally {
      auctionsLoading = false;
      if (opened && activeMode === 'plates') renderPlatesView();
    }
  }

  async function handleMintCustomPlate() {
    if (plateSubmitting) return;
    const plan = LICENSE_PLATE_PLANS[platePlanId] || LICENSE_PLATE_PLANS.standard;
    const isVanity = plan.id === 'vanity';
    const cleanCode = sanitizePlateInput(plateDraftCode, isVanity);
    const minLen = isVanity ? 4 : 5;
    if (cleanCode.length < minLen) {
      sfx()?.playUiClick?.();
      hud?.toast?.(isVanity ? '个性特牌需输入 4~6 位字母或数字' : '自选蓝牌需输入 5 位字母或数字');
      return;
    }

    const plateText = `桂B·${cleanCode}`;
    const already = getOwnedPlatesState().some((p) => p.plateText === plateText);
    if (already) {
      hud?.toast?.(`你已拥有「${plateText}」，直接在下方车牌库点击挂牌即可`);
      return;
    }

    plateSubmitting = true;
    renderPlatesView();
    try {
      const token = getAuth()?.getToken?.() || '';
      if (token && typeof globalThis.fetch === 'function') {
        const saved = await progressStore?.flushPendingCloudSave?.();
        if (token !== getAuth()?.getToken?.()) return;
        if (saved?.ok === false) {
          hud?.toast?.('进度尚未保存，本次未扣款，请稍后重试');
          return;
        }
        const res = await globalThis.fetch('/api/plates/custom', {
          method: 'POST',
          headers: buildAuthHeaders(),
          body: JSON.stringify({ planId: plan.id, code: cleanCode, style: plan.style }),
        });
        const data = await res.json().catch(() => null);
        if (token !== getAuth()?.getToken?.()) return;
        if (!res.ok || !data?.ok) {
          sfx()?.playUiClick?.();
          hud?.toast?.(data?.error || '定制车牌失败，请检查内容合规性或柳币余额');
          return;
        }
        if (Number.isFinite(data.coins)) {
          progressStore?.applyServerCoinSync?.(Number(data.coins), data.saveRevision);
        }
        const entry = data.plate || { plateText, style: plan.style, planId: plan.id, purchasePrice: plan.price };
        progressStore?.addOwnedPlate?.(entry, { spendPrice: 0, cloudSync: false });
        handleEquipPlate(entry.plateText || plateText);
        sfx()?.playModInstall?.();
        hud?.toast?.(`定制成功！「${entry.plateText || plateText}」已挂到当前爱车！`, 3200);
        return;
      }

      // 单机 / 离线降级：走本地进度仓库扣款并入库
      if (typeof progressStore?.addOwnedPlate === 'function') {
        const res = progressStore.addOwnedPlate(
          { plateText, style: plan.style, planId: plan.id, purchasePrice: plan.price },
          { spendPrice: plan.price }
        );
        if (!res?.ok) {
          sfx()?.playUiClick?.();
          hud?.toast?.(res?.error || `柳州币不足（需要 ${formatCoins(plan.price)}）`);
          return;
        }
      } else {
        localOwnedPlates.unshift({ plateText, style: plan.style, planId: plan.id, purchasePrice: plan.price });
      }
      handleEquipPlate(plateText);
      sfx()?.playModInstall?.();
      hud?.toast?.(`已铸造车牌「${plateText}」并挂至当前爱车！`, 3000);
    } finally {
      plateSubmitting = false;
      if (opened && activeMode === 'plates') {
        renderHeaderState();
        renderPlatesView();
      }
    }
  }

  function handleEquipPlate(plateText) {
    const vid = resolveSafeVehicleId(selectedId);
    if (!vid) return;
    const text = String(plateText || '').trim();
    if (typeof progressStore?.equipPlate === 'function') {
      const res = progressStore.equipPlate(vid, text);
      if (!res?.ok) {
        hud?.toast?.(res?.error || '挂牌失败');
        return;
      }
    } else {
      if (text) localActivePlates.set(vid, text);
      else localActivePlates.delete(vid);
    }
    const rec = getPlateRecord(text);
    const style = rec?.style || 'blue';
    studioPreviewPlate = text ? { plateText: text, plateStyle: style } : null;
    onPlateChange?.(vid, text, style);
    onVehicleModsChange?.(vid, getVehicleModsState(vid), { plateText: text, plateStyle: style });
    sfx()?.playUiClick?.();
    if (opened && activeMode === 'plates') renderPlatesView();
    if (opened) renderDetail();
    syncLiveStudioVehicle({ forceRebuild: false, plateText: text, plateStyle: style });
  }

  async function handleAuctionBid(plateId) {
    const item = auctionList.find((a) => String(a.id) === String(plateId));
    if (!item) return;
    const input = platesEl?.querySelector(`[data-gx-bid-input="${CSS.escape ? CSS.escape(String(plateId)) : plateId}"]`);
    const amount = Math.round(Number(input?.value) || 0);
    const minNext = item.currentBid > 0 ? item.currentBid + (item.minIncrement || 500) : item.startPrice;
    if (amount < minNext) {
      sfx()?.playUiClick?.();
      hud?.toast?.(`出价需不低于 ${formatCoins(minNext)}`);
      return;
    }
    const token = getAuth()?.getToken?.() || '';
    if (!token) {
      sfx()?.playUiClick?.();
      hud?.toast?.('参与全服唯一靓号周拍请先登录市民账号');
      return;
    }
    try {
      const saved = await progressStore?.flushPendingCloudSave?.();
      if (token !== getAuth()?.getToken?.()) return;
      if (saved?.ok === false) {
        hud?.toast?.('进度尚未保存，本次未扣款，请稍后重试');
        return;
      }
      const res = await globalThis.fetch(`/api/plates/auctions/${encodeURIComponent(plateId)}/bid`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ amount }),
      });
      const data = await res.json().catch(() => null);
      if (token !== getAuth()?.getToken?.()) return;
      if (!res.ok || !data?.ok) {
        sfx()?.playUiClick?.();
        hud?.toast?.(data?.error || '竞拍出价失败，请刷新最新价');
        fetchPlateAuctions();
        return;
      }
      if (Number.isFinite(data.coins)) {
        progressStore?.applyServerCoinSync?.(Number(data.coins), data.saveRevision);
      }
      if (data.plate || data.auction) handleAuctionUpdate(data.plate || data.auction);
      else fetchPlateAuctions();
      sfx()?.playModInstall?.();
      hud?.toast?.(`出价成功！「${item.plateText}」当前领先价 ${formatCoins(amount)}`, 3200);
    } catch {
      hud?.toast?.('网络异常，竞拍提交失败');
    }
  }

  function handleAuctionUpdate(payload) {
    if (!payload) return;
    const list = Array.isArray(payload.plates)
      ? payload.plates
      : Array.isArray(payload.auctions)
        ? payload.auctions
        : [payload.plate || payload.auction || payload];
    let changed = false;
    for (const upd of list) {
      if (!upd) continue;
      const targetId = upd.id || upd.plateId;
      const targetText = upd.plateText || upd.plate_text || '';
      const idx = auctionList.findIndex(
        (a) => (targetId && String(a.id) === String(targetId)) || (targetText && a.plateText === targetText)
      );
      if (idx >= 0) {
        auctionList[idx] = {
          ...auctionList[idx],
          currentBid: Number(upd.currentBid ?? upd.current_bid ?? auctionList[idx].currentBid),
          highestBidderName:
            upd.highestBidderNick ??
            upd.highestBidderName ??
            upd.highest_bidder_nick ??
            upd.highest_bidder_name ??
            upd.ownerNick ??
            upd.owner_nick ??
            auctionList[idx].highestBidderName,
          endsAt: Number(upd.endsAt ?? upd.ends_at ?? auctionList[idx].endsAt),
          status: upd.status || auctionList[idx].status,
        };
        changed = true;
      }
    }
    if (changed && opened && activeMode === 'plates') {
      renderPlatesView();
    }
  }

  function showRequestedVehicle(def) {
    // 新手任务、摆摊和手记都可直接指向一辆车。先清理旧筛选，再定位，保留驾驶中的载具。
    searchQuery = searchInput.value = '';
    searchClrBtn.hidden = true;
    activeCategory = VEHICLE_CATEGORIES.some(c => c.id === def.category) ? def.category : 'all';
    selectedId = def.id;
    setMode('showroom');
    gridEl.querySelector('.gx-card.selected')?.scrollIntoView({ block:'nearest', inline:'nearest' });
  }

  function open(initialMode = null) {
    const requested = getVehicleDef(initialMode);
    if (opened) {
      if (requested) showRequestedVehicle(requested);
      else if (initialMode) setMode(initialMode);
      return;
    }
    if (player && !player.enabled) return;
    if (player && player.photo) return;
    if (emoteWheel && emoteWheel.isOpen) emoteWheel.close();
    opened = true;
    searchQuery = '';
    searchInput.value = '';
    searchClrBtn.hidden = true;
    // 默认优先选中当前正在驾驶/骑行的有效载具，否则安全回退到九号猎户座
    if (player?.mode === 'drive') {
      selectedId = resolveSafeVehicleId(player?.activeCarId);
    } else if (player?.mode === 'ride') {
      selectedId = resolveSafeVehicleId(player?.getActiveTwoWheelerId?.() || player?.activeVehicle);
    } else {
      selectedId = resolveSafeVehicleId(selectedId);
    }

    lastDetailId = null;
    root.hidden = false;
    engine?.setStudioBackdrop?.(true);
    player?.setInputLocked?.(true);
    sfx()?.playGarageOpen?.();
    if (requested) showRequestedVehicle(requested);
    else setMode(initialMode || 'showroom');
    if (!liveVehicleInst) syncLiveStudioVehicle({ forceRebuild: false, immediate: true });
    requestAnimationFrame(() => {
      liveStudio?.resize?.();
      if (typeof window !== 'undefined' && typeof window.__LZ_DEV_DIAG__ === 'function') {
        try {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const closeEl = root.querySelector('.gx-close');
          const ctaEl =
            driveActionsEl && !driveActionsEl.hidden
              ? summonBtn
              : econActionsEl?.querySelector('[data-gx-buy]') || summonBtn;
          const inRect = (el) => {
            if (!el) return false;
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.left >= -1 &&
              r.top >= -1 &&
              r.right <= vw + 1 &&
              r.bottom <= vh + 1
            );
          };
          const sumIn = inRect(ctaEl) ? 1 : 0;
          const clsIn = inRect(closeEl) ? 1 : 0;
          const touch = document.body.classList.contains('lz-touch-active') ? 1 : 0;
          window.__LZ_DEV_DIAG__('ui-garage', {
            pct: 'ui-garage',
            label: `garage vw=${vw}x${vh} sumIn=${sumIn} clsIn=${clsIn} touch=${touch}`,
          });
        } catch {
          /* ignore */
        }
      }
    });
  }

  function close() {
    if (!opened) return;
    opened = false;
    engine?.setStudioBackdrop?.(false);
    cancelGaragePrewarm();
    cancelLiveThumbQueue();
    clearStudioSmokePuffs();
    disposeLiveVehicleInst();
    liveStudio?.stop?.();
    root.hidden = true;
    player?.setInputLocked?.(false);
  }

  function toggle() {
    if (opened) close();
    else open();
  }

  const unsubProgress =
    typeof progressStore?.onChange === 'function'
      ? progressStore.onChange((_snap, meta) => {
          renderHeaderState();
          if (suppressNinebotModOnChange && meta?.reason === 'ninebotMods') return;
          if (!opened) return;
          if (activeMode === 'showroom') renderCards();
          else if (activeMode === 'workshop') {
            renderDetail();
            renderWorkshopView();
          } else if (activeMode === 'plates') {
            renderPlatesView();
          }
        })
      : null;

  // ---------- 事件绑定 ----------
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-gx-close]')) {
      sfx()?.playUiClick?.();
      close();
      return;
    }
    const modeBtn = e.target.closest('[data-gx-mode],[data-gx-open-mode]');
    if (modeBtn) {
      setMode(modeBtn.dataset.gxMode || modeBtn.dataset.gxOpenMode);
      return;
    }
    if (e.target.closest('[data-gx-live-dark]')) {
      sfx()?.playUiClick?.();
      studioDarkBackdrop = !studioDarkBackdrop;
      liveStudio?.setDarkBackdrop?.(studioDarkBackdrop);
      liveStudio?.requestRender?.();
      updateLiveStudioChrome();
      return;
    }
    const camBtn = e.target.closest('[data-gx-cam]');
    if (camBtn) {
      sfx()?.playUiClick?.();
      setStudioCameraFocus(camBtn.dataset.gxCam);
      return;
    }
    const stallPrevEl = e.target.closest('[data-gx-stall-preview-lv]');
    if (stallPrevEl && isStallVehicle(selectedId)) {
      const lv = Math.max(1, Math.min(5, Number(stallPrevEl.dataset.gxStallPreviewLv) || 1));
      sfx()?.playUiClick?.();
      studioPreviewStallLevel = lv;
      setStudioCameraFocus('side_stall', { dark: false });
      renderWorkshopView();
      syncLiveStudioVehicle({ forceRebuild: false, stallOpen: true, stallLevel: lv, refit: true });
      return;
    }
    const wsVehBtn = e.target.closest('[data-gx-ws-veh]');
    if (wsVehBtn) {
      const nextId = resolveSafeVehicleId(wsVehBtn.dataset.gxWsVeh);
      if (nextId && nextId !== selectedId) {
        sfx()?.playUiClick?.();
        selectedId = nextId;
        studioPreviewStallLevel = null;
        if (activeMode === 'workshop') {
          renderDetail();
          renderWorkshopView();
        } else if (activeMode === 'plates') {
          renderDetail();
          renderPlatesView();
        }
        syncLiveStudioVehicle({ forceRebuild: false });
      }
      return;
    }
    const vmodBtn = e.target.closest('[data-gx-vmod-slot]');
    if (vmodBtn) {
      handleUniversalModClick(vmodBtn.dataset.gxVmodSlot, vmodBtn.dataset.gxVmodId);
      return;
    }
    const stallUpBtn = e.target.closest('[data-gx-stall-upgrade]');
    if (stallUpBtn) {
      handleStallUpgradeClick(stallUpBtn.dataset.gxStallUpgrade);
      return;
    }
    const planBtn = e.target.closest('[data-gx-plate-plan]');
    if (planBtn) {
      sfx()?.playUiClick?.();
      platePlanId = planBtn.dataset.gxPlatePlan === 'vanity' ? 'vanity' : 'standard';
      plateDraftCode = sanitizePlateInput(plateDraftCode, platePlanId === 'vanity');
      studioPreviewPlate = null;
      renderPlatesView();
      setStudioCameraFocus('rear_plate', { dark: false });
      syncLiveStudioVehicle({ forceRebuild: false });
      return;
    }
    if (e.target.closest('[data-gx-plate-mint]')) {
      handleMintCustomPlate();
      return;
    }
    const eqPlateBtn = e.target.closest('[data-gx-equip-plate]');
    if (eqPlateBtn) {
      handleEquipPlate(eqPlateBtn.dataset.gxEquipPlate);
      return;
    }
    if (e.target.closest('[data-gx-refresh-auctions]')) {
      sfx()?.playUiClick?.();
      fetchPlateAuctions();
      return;
    }
    const bidBtn = e.target.closest('[data-gx-bid-submit]');
    if (bidBtn) {
      handleAuctionBid(bidBtn.dataset.gxBidSubmit);
      return;
    }
    const previewPlateEl = e.target.closest('[data-gx-preview-plate]');
    if (previewPlateEl && !e.target.closest('button,input')) {
      const pText = previewPlateEl.dataset.gxPreviewPlate || '';
      const pStyle = previewPlateEl.dataset.gxPreviewStyle || 'gold';
      if (pText) {
        sfx()?.playUiClick?.();
        studioPreviewPlate = { plateText: pText, plateStyle: pStyle };
        setStudioCameraFocus('rear_plate', { dark: false });
        syncLiveStudioVehicle({ forceRebuild: false, plateText: pText, plateStyle: pStyle });
      }
      return;
    }
    const nbBtn = e.target.closest('[data-nb-slot]');
    if (nbBtn) {
      const slot = nbBtn.dataset.nbSlot;
      const val = nbBtn.dataset.nbVal;
      const price = Number(nbBtn.dataset.nbPrice) || 0;
      handleNinebotModClick(slot, val, price);
      if (activeMode === 'workshop') renderWorkshopView();
      return;
    }
    const navBtn = e.target.closest('[data-gx-cat-nav]');
    if (navBtn) {
      switchCategoryByDelta(Number(navBtn.dataset.gxCatNav));
      return;
    }
    const tabBtn = e.target.closest('[data-gx-cat]');
    if (tabBtn) {
      if (activeCategory !== tabBtn.dataset.gxCat) sfx()?.playGarageTab?.();
      activeCategory = tabBtn.dataset.gxCat;
      renderTabs();
      renderCards();
      return;
    }
    if (e.target.closest('[data-gx-search-clr]')) {
      searchQuery = '';
      searchInput.value = '';
      searchClrBtn.hidden = true;
      renderCards();
      return;
    }
    const card = e.target.closest('[data-gx-card]');
    if (card) {
      selectCard(card.dataset.gxCard, false);
      return;
    }
    const buyBtn = e.target.closest('[data-gx-buy]');
    if (buyBtn) {
      doBuy(buyBtn.dataset.gxBuy || selectedId);
      return;
    }
    if (e.target.closest('[data-gx-summon]')) {
      doSummon(selectedId);
      return;
    }
    if (e.target.closest('[data-gx-enter]')) {
      doEnter(selectedId);
      return;
    }
    if (e.target.closest('[data-gx-recall]')) {
      if (selectedId && typeof player?.recallVehicle === 'function') {
        sfx()?.playVehicleRecall?.();
        player.recallVehicle(selectedId);
        renderCards();
      }
      return;
    }
    if (e.target.closest('[data-gx-recall-all]')) {
      if (typeof player?.recallAllVehicles === 'function') {
        sfx()?.playVehicleRecall?.();
        player.recallAllVehicles();
        renderCards();
      }
    }
  });

  platesEl?.addEventListener('input', (e) => {
    const codeInput = e.target.closest('[data-gx-plate-code]');
    if (!codeInput) return;
    const plan = LICENSE_PLATE_PLANS[platePlanId] || LICENSE_PLATE_PLANS.standard;
    const isVanity = plan.id === 'vanity';
    plateDraftCode = sanitizePlateInput(codeInput.value, isVanity);
    codeInput.value = plateDraftCode;
    studioPreviewPlate = null;
    const livePlateText = `桂B·${plateDraftCode || (isVanity ? 'D88888' : 'LZ888')}`;
    const previewEl = platesEl.querySelector('[data-gx-plate-preview]');
    if (previewEl) {
      previewEl.textContent = livePlateText;
    }
    if (studioCameraKey !== 'rear_plate') {
      setStudioCameraFocus('rear_plate', { dark: false });
    }
    syncLiveStudioVehicle({ forceRebuild: false, plateText: livePlateText, plateStyle: plan.style || 'blue' });
  });

  gridEl.addEventListener('dblclick', (e) => {
    const card = e.target.closest('[data-gx-card]');
    if (card) doSummon(card.dataset.gxCard);
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    searchClrBtn.hidden = !searchQuery;
    renderCards();
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (searchQuery) {
        searchQuery = '';
        searchInput.value = '';
        searchClrBtn.hidden = true;
        renderCards();
      } else {
        searchInput.blur();
      }
      return;
    }
    e.stopPropagation();
  });

  // 鼠标垂直滚轮自动转为横向滚动（移动端纵向双列网格不拦截垂直滚动）
  railEl.addEventListener(
    'wheel',
    (e) => {
      if (!opened) return;
      if (railEl.scrollWidth <= railEl.clientWidth + 2) return;
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        e.preventDefault();
        railEl.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );

  const onResize = () => {
    if (!opened) return;
    updateTabIndicator();
    liveStudio?.resize?.();
  };
  window.addEventListener('resize', onResize);

  const onCustomOpen = () => toggle();
  window.addEventListener('lz:open-garage', onCustomOpen);

  function isOtherOverlayBlocking() {
    const wmap = document.querySelector('.wmap');
    if (wmap && !wmap.hidden) return true;
    const gm = document.getElementById('game-menu');
    if (gm && !gm.hidden) return true;
    return false;
  }

  const onKeyDown = (e) => {
    if (e.repeat) return;
    const inInput = e.target && /input|textarea|select/i.test(e.target.tagName);

    if (e.code === 'KeyU' && !inInput) {
      if (opened) {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        return;
      }
      if (!player?.enabled || player?.photo || isOtherOverlayBlocking()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      open();
      return;
    }

    if (!opened) return;

    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (inInput) return;

    if (e.code === 'Tab' || e.code === 'KeyM' || e.code === 'KeyH') {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }

    if (activeMode !== 'showroom') return;

    if (e.code === 'KeyQ') {
      e.preventDefault();
      switchCategoryByDelta(-1);
    } else if (e.code === 'KeyE') {
      e.preventDefault();
      switchCategoryByDelta(1);
    } else if (e.code === 'Enter') {
      e.preventDefault();
      doSummon(selectedId);
    } else if (
      e.code === 'ArrowRight' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowUp' ||
      e.code === 'KeyD' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyW'
    ) {
      if (!renderedList.length) return;
      e.preventDefault();
      const rows = parseInt(getComputedStyle(root).getPropertyValue('--gx-rows'), 10) || 2;
      const idx = Math.max(0, renderedList.findIndex((v) => v.id === selectedId));
      let next = idx;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') next = Math.min(renderedList.length - 1, idx + 1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') next = Math.max(0, idx - 1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') next = Math.min(renderedList.length - 1, idx + rows);
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') next = Math.max(0, idx - rows);
      if (next !== idx) selectCard(renderedList[next].id, true);
    }
  };
  window.addEventListener('keydown', onKeyDown, { capture: true });

  return {
    open,
    openTab: (mode) => open(mode),
    setMode,
    close,
    toggle,
    handleAuctionUpdate,
    refreshAuctions: fetchPlateAuctions,
    get isOpen() {
      return opened;
    },
    get activeMode() {
      return activeMode;
    },
    get selectedId() {
      return selectedId;
    },
    refreshThumbnails() {
      cancelLiveThumbQueue();
      staticThumbCache.clear();
      failedStaticThumbIds.clear();
      if (studio) {
        studio.dispose?.();
        studio = null;
      }
      if (opened) renderCards();
    },
    destroy() {
      close();
      unsubProgress?.();
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('lz:open-garage', onCustomOpen);
      disposeLiveVehicleInst();
      disposeStudioSmokePool();
      liveStudio?.dispose?.();
      liveStudio = null;
      studio?.dispose?.();
      studio = null;
      root.remove();
    },
  };
}
