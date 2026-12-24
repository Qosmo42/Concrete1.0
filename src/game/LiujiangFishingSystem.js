import { ownsFishingRod } from './fishing/FishingShop.js';
import { makeTackleModel } from './fishing/TackleModels.js';
import { addPierDetails, installPierSignage, STOCK_PANEL, POST_X, trim } from './fishing/AnglingPier.js';
import * as THREE from 'three';
import { HZ, REEL, LEFT, RIGHT, createFight, advanceFight } from './fishing/FishFight.js';
import { CLUB_ID, SPOT_NAMES, ZONES, zoneIndex, dailyOrder, fishingDay, sonarTarget } from './fishing/Fishery.js';
import { createFishingClient } from './fishing/FishingClient.js';
import { onLuobozhou } from '../map/CityOrientation.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { createStreetAvatar, DEFAULT_LOOK, FEMALE_DEFAULT_LOOK } from '../player/StreetAvatar.js';
import { createFishingUI } from '../ui/FishingUI.js';
import { createExquisiteCatchActor } from './ExquisiteFishFactory.js';
import { FISHING_RODS, FISHING_SONAR_GEAR, FISHING_BAITS, FISHING_CATALOG, CATALOG_BY_ID } from './fishing/FishCatalog.js';
export { FISHING_RODS, FISHING_SONAR_GEAR, FISHING_BAITS, FISHING_CATALOG };

/**
 * 网上柳州 · 百里柳江全景亲水垂钓系统（LiujiangFishingSystem）
 *
 * 五大实景亲水钓场（48 席可玩钓位）+ 全江随地亲水野钓：
 * 1. 风情港·龙城大钓场（fengqing-fishing-club）：24 席编号钓位（01–24）+ 2 位角隅驻场 NPC 钓友，购票/VIP 享 +30% 珍稀/鱼王爆率
 * 2. 东门城楼·古渡免费野钓台（dongmen-wild-pier）：6 席免费木栈钓位，新手友好（野生鲫鱼/竹鱼/铜钱概率提升）
 * 3. 窑埠古镇·灯影夜钓栈桥（yaobu-night-pier）：6 席免费灯影栈桥，望文昌桥夜景，夜间珍稀咬钩 +25%
 * 4. 金沙角·浅湾观江钓台（jinshajiao-bay-pier）：6 席免费浅湾木台，巨物增重 +20% · 鲶鱼/黄骨/甲鱼概率提升
 * 5. 滨江东·老柳州江心木台（binjiang-east-pier）：6 席免费老柳州木台，珍稀图鉴 & 盲盒多样性加成
 * 6. 全江随地亲水野钓（wild-shore）：沿百里柳江任意开阔岸边步行靠近水面按 F 支起折叠马扎免费野钓
 *
 * 严格遵守 `.agents/rules/collision-contract.md`：
 * - 0 动态光源（PointLight / SpotLight）
 * - 每座钓台均按碰撞语义独立合批并注册 customSurfaceProvider（sampleSurface + resolveHorizontal）+ obstacleGrid.addDynamicSource + Dynamic OBB/Circle
 * - 完整接管 player.setExternalRide(...)：零镜头抖动、兼容第一人称、雨天自动收伞、精准手臂 IK + 3D 活鱼举鱼特写
 */

import {
  CLUB_ANCHOR_X, CLUB_ANCHOR_Z, CLUB_YAW, CLUB_SIN,
  CLUB_COS, DEFAULT_BANK_Y, DEFAULT_WATER_Y,
  BRIDGE_REL_Y, PIER_REL_Y, FREE_PIER_CONFIGS, CLUB_CORNER_NPCS,
  FREE_PIER_BAY_LX, DECK_HALF, DECK_CENTER, BAY_SPECS,
  FISHING_CLUB_INFO, FISHING_SPOTS, FISHING_TICKET_TIERS
} from './fishing/FishingPlan.js';
export { FISHING_CLUB_INFO, FISHING_SPOTS, FISHING_TICKET_TIERS };

const DRIFT_BOTTLE_NOTES = Object.freeze([
  '「谁在文惠桥底看到我昨天掉的右脚拖鞋？急，在线等！」—— 东门老表',
  '「五星街那家藏在巷子里的螺蛳粉加鸭脚加炸蛋，这辈子值了！」',
  '「今晚九号电驴满电出发，目标：绕百里柳江九座大桥刷满三星测速！」',
  '「在风情港冲冲冲第一关就落水了，但我姿势最帅，摄影师记得给特写。」',
  '「四月洋紫荆满城飘粉的时候，记得带喜欢的人去窑埠古镇看晚霞。」',
  '「听说雨夜在龙城大钓场甩两杆，能钓上比五菱宏光车轮还大的黄金巨鲶。」',
  '「刚从马鞍山山顶下来，腿软但拍到了全城最美的百里柳江大拐弯。」',
  '「致捡到瓶子的有缘人：今天别忘了给自己加一份冰镇木薯羹！」',
]);

// ============================================================================
// 模块级共享低模几何与纹理缓存（0 动态光源，castShadow = false）
// ============================================================================
const CLUB_ASSET_CACHE = new Map();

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

function pushRailingSegmentParts(parts, ax, ay, az, bx, by, bz, height = 1.02, postStep = 2.0, colPost = 0x202833, colTop = 0xb87e49, colBar = 0x455365) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const hLen = Math.hypot(dx, dz);
  const fullLen = Math.hypot(dx, dy, dz);
  if (fullLen < 0.05) return;
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, Math.max(1e-4, hLen));
  const midX = (ax + bx) * 0.5;
  const midY = (ay + by) * 0.5;
  const midZ = (az + bz) * 0.5;

  // 顶部温润柚木扶手 + 3 道精致钢拉索横杆
  parts.push(boxPart(0.085, 0.055, fullLen + 0.04, midX, midY + height, midZ, colTop, [pitch, yaw, 0]));
  for (const frac of [0.24, 0.50, 0.76]) {
    parts.push(boxPart(0.026, 0.024, fullLen, midX, midY + height * frac, midZ, colBar, [pitch, yaw, 0]));
  }
  const steps = Math.max(1, Math.ceil(hLen / postStep));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const pz = az + dz * t;
    parts.push(boxPart(0.058, height, 0.058, px, py + height * 0.5, pz, colPost, [0, yaw, 0]));
  }
}

/**
 * 构建整座「龙城大钓场」合批几何包（按碰撞语义严格分离，仅 6 个静态合批 Mesh，0 动态光源）
 */
function buildClubArchitectureGeometries(rampStartRelY) {
  const key = `lz_fishing_club_arch_24bays_${Math.round(rampStartRelY * 100)}`;
  return getOrCreateCached(CLUB_ASSET_CACHE, key, () => {
    const steelDark = 0x1e2530;
    const steelMid = 0x334154;
    const teakMain = 0xb97f4c;
    const teakLight = 0xcf9966;
    const teakDark = 0x7b4f2b;
    const stoneTrim = 0xdad5ca;
    const concretePile = 0x67727d;
    const lime = 0xccf73a;
    const jade = 0x00b894;
    const canvasIvory = 0xf4f0e4;
    const olive = 0x2f4f45;
    const whiteCooler = 0xf4f7fb;
    const warmGlow = 0xffe49a;
    const cyanGlow = 0x62f5d0;

    const solidParts = [];     // 承重柱/桥墩/梁腹/服务台实心箱体 (obstacle = true)
    const guardrailParts = []; // 栈桥/平台栏杆 (obstacle = true, isThinBarrier = true)
    const furnitureParts = []; // 24 席钓椅/钓箱/竿架/鱼护/灯柱 (obstacle = true, isThinBarrier = true)
    const walkableParts = [];  // 踏步/跨栏过桥/亲水大平台木甲板 (walkable = true, obstacle = false)
    const canopyParts = [];    // 遮阳格栅顶棚/门头横梁/服务亭挑檐屋面 (obstacle = false)
    const glowParts = [];      // 暖光灯带/灯笼灯罩/地灯透镜 (obstacle = false, 0 动态光源)

    // ------------------------------------------------------------------
    // 1. 陆侧迎宾门头（lx ∈ [-2.25, +2.25], lz = -5.45）
    // ------------------------------------------------------------------
    for (const sx of [-2.18, 2.18]) {
      solidParts.push(boxPart(0.46, 0.16, 0.46, sx, rampStartRelY + 0.08, -5.45, stoneTrim));
      solidParts.push(boxPart(0.24, 3.65, 0.26, sx, rampStartRelY + 1.88, -5.45, steelDark));
      solidParts.push(boxPart(0.10, 3.30, 0.30, sx, rampStartRelY + 1.85, -5.45, teakMain));
    }
    // 门头悬挑檐梁（纯头顶结构，obstacle = false）
    canopyParts.push(boxPart(5.40, 0.20, 0.72, 0, rampStartRelY + 3.88, -5.45, steelDark));
    canopyParts.push(boxPart(5.16, 0.07, 0.78, 0, rampStartRelY + 3.98, -5.45, lime));
    // 主招牌背框板（正/反双面 CanvasTexture 贴于前后两侧）
    canopyParts.push(boxPart(3.96, 1.06, 0.14, 0, rampStartRelY + 3.24, -5.45, steelDark));
    canopyParts.push(boxPart(4.04, 0.06, 0.18, 0, rampStartRelY + 2.70, -5.45, teakLight));
    glowParts.push(boxPart(3.84, 0.045, 0.08, 0, rampStartRelY + 2.66, -5.45, warmGlow));

    // ------------------------------------------------------------------
    // 2. 接待售票亭「服务台 / 购票入场」（lx ∈ [-6.5, -2.7], lz ∈ [-8.6, -5.8]）
    // ------------------------------------------------------------------
    const pavCx = -4.6;
    const pavCz = -7.2;
    const pavBaseY = rampStartRelY;
    // 轻薄柚木迎宾底台（6cm 贴地，walkable = true）
    walkableParts.push(boxPart(4.1, 0.06, 3.1, pavCx, pavBaseY + 0.03, pavCz, teakDark));
    // 4 根服务亭纤细钢柱（obstacle = true）
    for (const [px, pz] of [
      [-6.42, -8.45],
      [-2.78, -8.45],
      [-6.42, -5.95],
      [-2.78, -5.95],
    ]) {
      solidParts.push(boxPart(0.24, 0.12, 0.24, px, pavBaseY + 0.06, pz, stoneTrim));
      solidParts.push(boxPart(0.14, 2.95, 0.14, px, pavBaseY + 1.54, pz, steelDark));
    }
    // 服务台实心接待吧台（正面朝陆地 -Z，obstacle = true）
    solidParts.push(boxPart(2.96, 0.98, 0.78, pavCx, pavBaseY + 0.55, -7.52, steelDark));
    solidParts.push(boxPart(2.74, 0.76, 0.05, pavCx, pavBaseY + 0.56, -7.92, teakMain));
    solidParts.push(boxPart(3.12, 0.08, 0.90, pavCx, pavBaseY + 1.06, -7.52, canvasIvory));
    solidParts.push(boxPart(3.14, 0.045, 0.06, pavCx, pavBaseY + 1.00, -7.95, lime));
    // 服务台面收银屏 + 渔具陈列小桶 + 暖光台灯座
    solidParts.push(boxPart(0.38, 0.28, 0.06, pavCx + 0.85, pavBaseY + 1.24, -7.45, steelMid, [-0.15, -0.2, 0]));
    cylPart && solidParts.push(cylPart(0.10, 0.09, 0.34, 8, pavCx - 1.15, pavBaseY + 1.27, -7.46, jade));
    // 服务亭后背半墙格栅（隔挡江风，增强高级俱乐部气质，obstacle = true）
    solidParts.push(boxPart(3.52, 2.20, 0.14, pavCx, pavBaseY + 1.16, -5.96, steelDark));
    for (let sx = -1.5; sx <= 1.5; sx += 0.30) {
      solidParts.push(boxPart(0.08, 2.05, 0.06, pavCx + sx, pavBaseY + 1.16, -6.05, teakMain));
    }
    // 价目表立架（位于服务亭东侧前端，正面严格朝向陆地 -Z！）
    solidParts.push(boxPart(0.08, 1.55, 0.08, -2.92, pavBaseY + 0.80, -8.55, steelDark));
    solidParts.push(boxPart(1.38, 0.92, 0.07, -2.92, pavBaseY + 1.50, -8.55, steelDark));
    solidParts.push(boxPart(1.42, 0.045, 0.10, -2.92, pavBaseY + 1.98, -8.55, lime));

    // 服务亭悬挑屋顶 + 格栅挑檐（纯头顶结构，obstacle = false）
    canopyParts.push(boxPart(4.56, 0.16, 3.68, pavCx, pavBaseY + 3.06, pavCz, steelDark));
    canopyParts.push(boxPart(4.64, 0.055, 3.76, pavCx, pavBaseY + 3.16, pavCz, teakLight));
    for (let i = -5; i <= 5; i++) {
      canopyParts.push(boxPart(0.09, 0.10, 3.45, pavCx + i * 0.39, pavBaseY + 2.94, pavCz, teakMain));
    }
    // 服务亭暖色暗槽灯带 + 悬挂暖光灯笼（0 动态光源）
    glowParts.push(boxPart(3.60, 0.045, 0.06, pavCx, pavBaseY + 2.94, -8.80, warmGlow));
    glowParts.push(boxPart(2.84, 0.04, 0.05, pavCx, pavBaseY + 0.96, -7.94, cyanGlow));
    for (const lx of [-5.8, -3.4]) {
      canopyParts.push(cylPart(0.015, 0.015, 0.34, 6, lx, pavBaseY + 2.74, -8.48, steelDark));
      glowParts.push(cylPart(0.11, 0.11, 0.24, 10, lx, pavBaseY + 2.48, -8.48, warmGlow));
    }

    // ------------------------------------------------------------------
    // 3. 跨栏建筑级亲水木栈桥与大踏步（lx ∈ [-1.95, +1.95], lz ∈ [-5.2, +6.4]）
    // ------------------------------------------------------------------
    // 3A. 陆侧缓坡上行踏步（lz: -5.2 -> -2.0, ly: rampStartRelY -> BRIDGE_REL_Y）
    // 中央踏步实心踢面与踏板合批入 walkableParts，避免斜向爬梯触发 obstacleGrid 误拦；两侧实心钢腹板置于 lx = ±1.86（步行净宽外）防侧穿
    const upSteps = 8;
    const upStartZ = -5.2;
    const upEndZ = -2.0;
    const upDepth = (upEndZ - upStartZ) / upSteps;
    for (let i = 0; i < upSteps; i++) {
      const t1 = (i + 1) / upSteps;
      const yTop = THREE.MathUtils.lerp(rampStartRelY, BRIDGE_REL_Y, t1);
      const zCenter = upStartZ + (i + 0.5) * upDepth;
      const slabH = Math.max(0.14, yTop - rampStartRelY);
      walkableParts.push(boxPart(3.86, 0.065, upDepth + 0.02, 0, yTop - 0.032, zCenter, i % 2 === 0 ? teakMain : teakLight));
      walkableParts.push(boxPart(3.60, Math.max(0.06, slabH - 0.065), upDepth, 0, rampStartRelY + (slabH - 0.065) * 0.5, zCenter, steelDark));
      for (const sx of [-1.86, 1.86]) {
        solidParts.push(boxPart(0.16, slabH, upDepth + 0.02, sx, rampStartRelY + slabH * 0.5, zCenter, steelDark));
      }
    }
    // 3B. 跨栏观江过桥平层（lz: -2.0 -> +1.4, ly = BRIDGE_REL_Y = +1.17m，净底 +1.07m 稳稳高出 +1.04m 绿栏杆！）
    walkableParts.push(boxPart(3.92, 0.10, 3.44, 0, BRIDGE_REL_Y - 0.05, -0.30, teakMain));
    // 过桥两侧纵向暗钢梁（净底 ly = +1.06m > 绿栏杆顶 +1.04m）
    for (const sx of [-1.88, 1.88]) {
      solidParts.push(boxPart(0.16, 0.14, 3.50, sx, BRIDGE_REL_Y - 0.07, -0.30, steelDark));
    }
    // 过桥双端支撑墩（落于外侧 lx = ±1.82、栏杆前后安全净距 lz = -2.05 陆地 & lz = +1.35 水中，零穿插绿栏杆！）
    for (const sx of [-1.82, 1.82]) {
      solidParts.push(cylPart(0.14, 0.16, BRIDGE_REL_Y - rampStartRelY, 10, sx, rampStartRelY + (BRIDGE_REL_Y - rampStartRelY) * 0.5, -2.05, steelDark));
      solidParts.push(cylPart(0.20, 0.22, BRIDGE_REL_Y - (-5.4), 10, sx, (BRIDGE_REL_Y - 5.4) * 0.5, 1.35, concretePile));
    }
    // 3C. 临江大踏步缓降至亲水主甲板（lz: +1.4 -> +6.4, ly: BRIDGE_REL_Y -> PIER_REL_Y）
    const downSteps = 14;
    const downStartZ = 1.4;
    const downEndZ = 6.4;
    const downDepth = (downEndZ - downStartZ) / downSteps;
    for (let i = 0; i < downSteps; i++) {
      const t0 = i / downSteps;
      const t1 = (i + 1) / downSteps;
      const yTop = THREE.MathUtils.lerp(BRIDGE_REL_Y, PIER_REL_Y, (t0 + t1) * 0.5);
      const zCenter = downStartZ + (i + 0.5) * downDepth;
      walkableParts.push(boxPart(3.86, 0.08, downDepth + 0.04, 0, yTop - 0.04, zCenter, i % 2 === 0 ? teakMain : teakLight));
      walkableParts.push(boxPart(3.60, 0.22, downDepth + 0.02, 0, yTop - 0.18, zCenter, steelDark));
      for (const sx of [-1.86, 1.86]) {
        solidParts.push(boxPart(0.16, 0.28, downDepth + 0.04, sx, yTop - 0.14, zCenter, steelDark));
      }
      if (i % 3 === 1) {
        glowParts.push(boxPart(3.40, 0.022, 0.024, 0, yTop - 0.055, zCenter + downDepth * 0.5, warmGlow));
      }
    }
    // 临江踏步中跨水下桩基（外侧 lx = ±1.82）
    for (const sx of [-1.82, 1.82]) {
      solidParts.push(cylPart(0.20, 0.22, (BRIDGE_REL_Y + PIER_REL_Y) * 0.5 - (-5.4), 10, sx, ((BRIDGE_REL_Y + PIER_REL_Y) * 0.5 - 5.4) * 0.5, 3.9, concretePile));
    }
    // 栈桥两侧安全护栏（全长 lz = -5.2 .. +6.4）
    for (const sx of [-1.86, 1.86]) {
      pushRailingSegmentParts(guardrailParts, sx, rampStartRelY, upStartZ, sx, BRIDGE_REL_Y, upEndZ, 1.02, 1.6);
      pushRailingSegmentParts(guardrailParts, sx, BRIDGE_REL_Y, upEndZ, sx, BRIDGE_REL_Y, downStartZ, 1.02, 1.7);
      pushRailingSegmentParts(guardrailParts, sx, BRIDGE_REL_Y, downStartZ, sx, PIER_REL_Y, downEndZ, 1.02, 1.8);
    }

    // ------------------------------------------------------------------
    // 4. 64.8 米栈台。三个分区共 24 席，外端留给两位常驻钓友。
    const deckMinX = DECK_CENTER - DECK_HALF;
    const deckMaxX = DECK_CENTER + DECK_HALF;
    const deckW = deckMaxX - deckMinX;
    const deckCx = DECK_CENTER;
    const deckBackZ = 6.4;
    const deckFrontZ = 11.4;
    const deckD = deckFrontZ - deckBackZ; // 5.0m
    const deckCz = (deckBackZ + deckFrontZ) * 0.5; // 8.9m

    // 4A. 亲水柚木大甲板（双色步廊区 + 亲水钓位区 + 临水零遮挡低矮护脚木缘，walkable = true）
    walkableParts.push(boxPart(deckW, 0.14, deckD, deckCx, PIER_REL_Y - 0.07, deckCz, teakMain));
    // 后侧漫步步廊浅色柚木饰带 (lz ∈ [6.75, 9.05])
    walkableParts.push(boxPart(deckW - 0.6, 0.016, 2.20, deckCx, PIER_REL_Y + 0.004, 7.90, teakLight));
    // 临水前沿低矮防滑柚木压条（仅 7cm 高，绝不遮挡抛竿与浮漂视线！）
    walkableParts.push(boxPart(deckW, 0.07, 0.22, deckCx, PIER_REL_Y + 0.035, deckFrontZ - 0.11, teakDark));
    // 临水前沿底部青柠柔光水线灯条（夜间倒映柳江超高级，0 动态光源）
    glowParts.push(boxPart(deckW - 0.4, 0.045, 0.05, deckCx, PIER_REL_Y - 0.24, deckFrontZ + 0.02, cyanGlow));

    // 4B. 平台下方钢箱梁与深水圆柱混凝土桩基（深入水底 y = -7.39m，0 悬空穿帮，obstacle = true）
    solidParts.push(boxPart(deckW - 0.16, 0.30, deckD - 0.16, deckCx, PIER_REL_Y - 0.28, deckCz, steelDark));
    for (const pz of [7.1, 10.75]) {
      for (let n = -9; n <= 9; n++) {
        const px = DECK_CENTER + n * (DECK_HALF - 0.56) / 9;
        const pileTop = PIER_REL_Y - 0.38;
        const pileBot = -5.4; // world y = -7.39m（水下 2.4m）
        solidParts.push(cylPart(0.22, 0.25, pileTop - pileBot, 10, px, (pileTop + pileBot) * 0.5, pz, concretePile));
        solidParts.push(cylPart(0.28, 0.28, 0.16, 10, px, PIER_REL_Y - 0.46, pz, steelMid));
      }
    }

    // 4C. 平台左右端与后缘安全护栏（前缘完全开放亲水！obstacle = true, isThinBarrier = true）
    pushRailingSegmentParts(guardrailParts, deckMinX + 0.08, PIER_REL_Y, deckBackZ + 0.08, deckMinX + 0.08, PIER_REL_Y, deckFrontZ - 0.12, 1.02, 1.7);
    pushRailingSegmentParts(guardrailParts, deckMaxX - 0.08, PIER_REL_Y, deckBackZ + 0.08, deckMaxX - 0.08, PIER_REL_Y, deckFrontZ - 0.12, 1.02, 1.7);
    pushRailingSegmentParts(guardrailParts, deckMinX + 0.08, PIER_REL_Y, deckBackZ + 0.08, -1.92, PIER_REL_Y, deckBackZ + 0.08, 1.02, 1.9);
    pushRailingSegmentParts(guardrailParts, 1.92, PIER_REL_Y, deckBackZ + 0.08, deckMaxX - 0.08, PIER_REL_Y, deckBackZ + 0.08, 1.02, 1.9);

    addPierDetails({ box: boxPart, cyl: cylPart, solid: solidParts, rails: guardrailParts,
      roof: canopyParts, glow: glowParts, deck: walkableParts, ground: rampStartRelY });

    // 5. 每个分区八张钓椅，每席间距 2.4 米。
    const allSeats = [
      ...BAY_SPECS.map((b) => ({ lx: b.lx, isCornerNpc: false })),
      ...CLUB_CORNER_NPCS.map((c) => ({ lx: c.lx, isCornerNpc: true })),
    ];
    for (let idx = 0; idx < allSeats.length; idx++) {
      const seatSpec = allSeats[idx];
      const bx = seatSpec.lx;
      const by = PIER_REL_Y;
      const bz = 10.25;

      // 5A. 人体工学加厚折叠亲水钓椅（坐垫顶面 +0.44m，朝向 +Z 面对柳江）
      furnitureParts.push(cylPart(0.016, 0.016, 0.54, 6, bx - 0.26, by + 0.22, bz, steelMid, [0.44, 0, 0]));
      furnitureParts.push(cylPart(0.016, 0.016, 0.54, 6, bx - 0.26, by + 0.22, bz, steelMid, [-0.44, 0, 0]));
      furnitureParts.push(cylPart(0.016, 0.016, 0.54, 6, bx + 0.26, by + 0.22, bz, steelMid, [0.44, 0, 0]));
      furnitureParts.push(cylPart(0.016, 0.016, 0.54, 6, bx + 0.26, by + 0.22, bz, steelMid, [-0.44, 0, 0]));
      furnitureParts.push(boxPart(0.56, 0.035, 0.46, bx, by + 0.415, bz, steelDark));
      furnitureParts.push(boxPart(0.52, 0.042, 0.44, bx, by + 0.44, bz + 0.01, canvasIvory));
      // 倾斜靠背 + 顶部青柠饰条
      furnitureParts.push(cylPart(0.016, 0.016, 0.58, 6, bx - 0.26, by + 0.70, bz - 0.24, steelMid, [-0.22, 0, 0]));
      furnitureParts.push(cylPart(0.016, 0.016, 0.58, 6, bx + 0.26, by + 0.70, bz - 0.24, steelMid, [-0.22, 0, 0]));
      furnitureParts.push(boxPart(0.51, 0.45, 0.045, bx, by + 0.71, bz - 0.24, olive, [-0.22, 0, 0]));
      furnitureParts.push(boxPart(0.53, 0.048, 0.052, bx, by + 0.92, bz - 0.29, seatSpec.isCornerNpc ? jade : trim[zoneIndex(idx + 1)], [-0.22, 0, 0]));
      // 左右扶手
      furnitureParts.push(boxPart(0.058, 0.036, 0.46, bx - 0.28, by + 0.62, bz - 0.02, steelDark));
      furnitureParts.push(boxPart(0.058, 0.036, 0.46, bx + 0.28, by + 0.62, bz - 0.02, steelDark));
      furnitureParts.push(cylPart(0.014, 0.014, 0.20, 6, bx - 0.27, by + 0.52, bz + 0.16, steelMid));
      furnitureParts.push(cylPart(0.014, 0.014, 0.20, 6, bx + 0.27, by + 0.52, bz + 0.16, steelMid));

      // 5B. 右侧保温钓箱 + 饵料盘 + 备用插竿筒（面对 +Z 时 -X 为右侧）
      const tx = bx - 0.68;
      const tz = bz + 0.14;
      furnitureParts.push(boxPart(0.42, 0.34, 0.30, tx, by + 0.17, tz, whiteCooler));
      furnitureParts.push(boxPart(0.44, 0.05, 0.32, tx, by + 0.36, tz, seatSpec.isCornerNpc ? jade : trim[zoneIndex(idx + 1)]));
      furnitureParts.push(boxPart(0.44, 0.04, 0.32, tx, by + 0.02, tz, steelDark));
      furnitureParts.push(cylPart(0.10, 0.09, 0.04, 8, tx + 0.06, by + 0.405, tz + 0.04, teakLight));
      furnitureParts.push(cylPart(0.024, 0.024, 0.24, 6, tx - 0.22, by + 0.24, tz - 0.02, steelDark));

      // 5C. 前右不锈钢炮台支竿架（面向江水）
      const rx = bx - 0.34;
      const rz = bz + 0.74;
      furnitureParts.push(cylPart(0.015, 0.018, 0.52, 6, rx, by + 0.26, rz, steelMid));
      furnitureParts.push(cylPart(0.012, 0.014, 0.42, 6, rx, by + 0.54, rz + 0.16, steelMid, [0.95, 0, 0]));
      furnitureParts.push(boxPart(0.09, 0.028, 0.032, rx, by + 0.68, rz + 0.32, lime));

      // 5D. 左前临水活鱼护网圈（+X 为左侧）
      const nx = bx + 0.64;
      const nz = bz + 0.76;
      furnitureParts.push(cylPart(0.17, 0.13, 0.34, 10, nx, by + 0.17, nz, jade));
      furnitureParts.push(cylPart(0.185, 0.185, 0.036, 10, nx, by + 0.34, nz, steelDark));
      furnitureParts.push(cylPart(0.165, 0.165, 0.024, 10, nx, by + 0.21, nz, lime));

      // 5E. 钓位暖光木钢护岸低柱灯（灯柱归 furnitureParts，发光透镜归 glowParts，0 动态光源）
      if (!seatSpec.isCornerNpc) {
        const lx = bx + 0.94;
        const lz = bz + 0.86;
        furnitureParts.push(boxPart(0.10, 0.46, 0.10, lx, by + 0.23, lz, steelDark));
        furnitureParts.push(boxPart(0.12, 0.045, 0.12, lx, by + 0.58, lz, teakMain));
        glowParts.push(boxPart(0.085, 0.10, 0.085, lx, by + 0.50, lz, warmGlow));
      }
    }

    return markShared({
      solidGeo: markShared(mergeWithVertexColors(solidParts, { name: 'FishingClubSolidStructure' })),
      guardrailGeo: markShared(mergeWithVertexColors(guardrailParts, { name: 'FishingClubGuardrails' })),
      furnitureGeo: markShared(mergeWithVertexColors(furnitureParts, { name: 'FishingClubBayFurniture' })),
      walkableGeo: markShared(mergeWithVertexColors(walkableParts, { name: 'FishingClubWalkableDeck' })),
      canopyGeo: markShared(mergeWithVertexColors(canopyParts, { name: 'FishingClubOverheadCanopy' })),
      glowGeo: markShared(mergeWithVertexColors(glowParts, { name: 'FishingClubWarmGlow' })),
    });
  });
}

/**
 * 构建 4 座免费亲水公共钓台的统一建筑级低 Draw-Call 合批几何包（6 个按碰撞语义严格分离的合批 Mesh，0 动态光源）
 * - 陆侧门头灯笼牌坊（lz = -5.15）
 * - 安全跨栏木栈过桥（lz: -4.9 .. +5.8，净空越过全部 Stage-1 石护栏与窑埠莲花望柱，零穿插！）
 * - 15.2m × 4.8m 亲水低水木台（lx ∈ [-7.6, +7.6], lz ∈ [+5.8, +10.6]），6 席宽敞编号钓位（01–06），前缘零护栏遮挡！
 */
function buildFreePierArchitectureGeometries(cfg, rampStartRelY, bridgeRelY, pierRelY) {
  const key = `lz_free_pier_${cfg.themeKey}_v1_${Math.round(rampStartRelY * 100)}_${Math.round(bridgeRelY * 100)}`;
  return getOrCreateCached(CLUB_ASSET_CACHE, key, () => {
    const p = cfg.palette;
    const solidParts = [];     // 承重柱/桥墩/梁腹/灯柱 (obstacle = true)
    const guardrailParts = []; // 栈桥/平台侧后护栏 (obstacle = true, isThinBarrier = true)
    const furnitureParts = []; // 6 席钓椅/钓箱/竿架/鱼护 (obstacle = true, isThinBarrier = true)
    const walkableParts = [];  // 上下踏步/跨栏过桥/亲水主甲板 (walkable = true, obstacle = false)
    const canopyParts = [];    // 门头横梁/飞檐挑棚/灯盖 (obstacle = false)
    const glowParts = [];      // 灯笼发光体/水线灯带/阶梯灯条 (obstacle = false, 0 动态光源)

    // 1. 陆侧迎宾灯笼牌坊（lx = ±1.92, lz = -5.15，净宽 3.56m）
    const archZ = -5.15;
    for (const sx of [-1.92, 1.92]) {
      solidParts.push(boxPart(0.42, 0.16, 0.42, sx, rampStartRelY + 0.08, archZ, p.stone));
      solidParts.push(boxPart(0.22, 3.35, 0.22, sx, rampStartRelY + 1.74, archZ, p.post));
      solidParts.push(boxPart(0.08, 3.05, 0.26, sx, rampStartRelY + 1.70, archZ, p.woodMain));
      // 柱侧挂灯笼（灯托在 canopyParts，发光灯笼体在 glowParts，0 动态光源）
      const sideSign = sx < 0 ? -1 : 1;
      canopyParts.push(boxPart(0.36, 0.06, 0.06, sx + sideSign * 0.24, rampStartRelY + 2.86, archZ, p.post));
      glowParts.push(cylPart(0.13, 0.11, 0.30, 8, sx + sideSign * 0.36, rampStartRelY + 2.62, archZ, p.glow));
      canopyParts.push(cylPart(0.14, 0.14, 0.05, 8, sx + sideSign * 0.36, rampStartRelY + 2.79, archZ, p.post));
      canopyParts.push(cylPart(0.12, 0.12, 0.04, 8, sx + sideSign * 0.36, rampStartRelY + 2.45, archZ, p.accent));
    }
    // 牌坊门额与特色飞檐/遮阳顶（全部位于 2.6m+ 头部净空以上，归 canopyParts）
    canopyParts.push(boxPart(4.64, 0.18, 0.64, 0, rampStartRelY + 3.52, archZ, p.roof));
    canopyParts.push(boxPart(4.42, 0.06, 0.70, 0, rampStartRelY + 3.63, archZ, p.accent));
    if (cfg.themeKey === 'yaobu' || cfg.themeKey === 'dongmen') {
      // 传统微翘飞檐斜坡瓦顶
      canopyParts.push(boxPart(4.96, 0.12, 0.92, 0, rampStartRelY + 3.74, archZ, p.roof));
      canopyParts.push(boxPart(0.45, 0.10, 0.86, -2.52, rampStartRelY + 3.84, archZ, p.roof, [0, 0, -0.26]));
      canopyParts.push(boxPart(0.45, 0.10, 0.86, 2.52, rampStartRelY + 3.84, archZ, p.roof, [0, 0, 0.26]));
    } else if (cfg.themeKey === 'jinshajiao') {
      // 滨海白帆斜挑格栅檐
      for (let i = -4; i <= 4; i++) {
        canopyParts.push(boxPart(0.08, 0.10, 1.05, i * 0.50, rampStartRelY + 3.66, archZ, p.woodLight, [0.12, 0, 0]));
      }
    }
    // 招牌背板框（正反双面贴高对比 CanvasTexture，0 黑板）
    canopyParts.push(boxPart(3.36, 0.92, 0.14, 0, rampStartRelY + 2.94, archZ, p.post));
    glowParts.push(boxPart(3.22, 0.04, 0.08, 0, rampStartRelY + 2.45, archZ, p.glow));

    // 2. 跨栏亲水木栈过桥与踏步（lx ∈ [-1.68, +1.68], lz ∈ [-4.9, +5.8]）
    const upSteps = 8;
    const upStartZ = -4.9;
    const upEndZ = -1.9;
    const upDepth = (upEndZ - upStartZ) / upSteps;
    for (let i = 0; i < upSteps; i++) {
      const t1 = (i + 1) / upSteps;
      const yTop = THREE.MathUtils.lerp(rampStartRelY, bridgeRelY, t1);
      const zCenter = upStartZ + (i + 0.5) * upDepth;
      const slabH = Math.max(0.14, yTop - rampStartRelY);
      walkableParts.push(boxPart(3.32, 0.065, upDepth + 0.02, 0, yTop - 0.032, zCenter, i % 2 === 0 ? p.woodMain : p.woodLight));
      walkableParts.push(boxPart(3.08, Math.max(0.06, slabH - 0.065), upDepth, 0, rampStartRelY + (slabH - 0.065) * 0.5, zCenter, p.post));
      for (const sx of [-1.62, 1.62]) {
        solidParts.push(boxPart(0.14, slabH, upDepth + 0.02, sx, rampStartRelY + slabH * 0.5, zCenter, p.post));
      }
    }
    // 跨栏平层桥面（lz: -1.9 -> +1.5，净空越过岸线石护栏与窑埠望柱）
    walkableParts.push(boxPart(3.40, 0.10, 3.44, 0, bridgeRelY - 0.05, -0.20, p.woodMain));
    for (const sx of [-1.64, 1.64]) {
      solidParts.push(boxPart(0.14, 0.12, 3.48, sx, bridgeRelY - 0.06, -0.20, p.post));
    }
    // 过桥双端支撑柱（lz = -1.95 陆侧 & lz = +1.55 水侧深桩，完全跨开 lz=+0.17 驳岸护栏！）
    for (const sx of [-1.58, 1.58]) {
      solidParts.push(cylPart(0.13, 0.15, bridgeRelY - rampStartRelY, 8, sx, rampStartRelY + (bridgeRelY - rampStartRelY) * 0.5, -1.95, p.post));
      solidParts.push(cylPart(0.19, 0.21, bridgeRelY - (-5.4), 8, sx, (bridgeRelY - 5.4) * 0.5, 1.55, p.pile));
    }
    // 临江大踏步缓降至亲水主平台（lz: +1.5 -> +5.8, ly: bridgeRelY -> pierRelY）
    const downSteps = 13;
    const downStartZ = 1.5;
    const downEndZ = 5.8;
    const downDepth = (downEndZ - downStartZ) / downSteps;
    for (let i = 0; i < downSteps; i++) {
      const t0 = i / downSteps;
      const t1 = (i + 1) / downSteps;
      const yTop = THREE.MathUtils.lerp(bridgeRelY, pierRelY, (t0 + t1) * 0.5);
      const zCenter = downStartZ + (i + 0.5) * downDepth;
      walkableParts.push(boxPart(3.32, 0.08, downDepth + 0.04, 0, yTop - 0.04, zCenter, i % 2 === 0 ? p.woodMain : p.woodLight));
      walkableParts.push(boxPart(3.08, 0.20, downDepth + 0.02, 0, yTop - 0.16, zCenter, p.post));
      for (const sx of [-1.62, 1.62]) {
        solidParts.push(boxPart(0.14, 0.26, downDepth + 0.04, sx, yTop - 0.13, zCenter, p.post));
      }
      if (i % 3 === 1) {
        glowParts.push(boxPart(2.88, 0.022, 0.024, 0, yTop - 0.055, zCenter + downDepth * 0.5, p.glow));
      }
    }
    // 踏步中跨水下桩基
    for (const sx of [-1.58, 1.58]) {
      const midY = (bridgeRelY + pierRelY) * 0.5;
      solidParts.push(cylPart(0.19, 0.21, midY - (-5.4), 8, sx, (midY - 5.4) * 0.5, 3.65, p.pile));
    }
    // 栈桥两侧安全护栏（全长 lz = -4.9 .. +5.8）
    for (const sx of [-1.62, 1.62]) {
      pushRailingSegmentParts(guardrailParts, sx, rampStartRelY, upStartZ, sx, bridgeRelY, upEndZ, 0.98, 1.6, p.post, p.woodMain, p.railMid);
      pushRailingSegmentParts(guardrailParts, sx, bridgeRelY, upEndZ, sx, bridgeRelY, downStartZ, 0.98, 1.7, p.post, p.woodMain, p.railMid);
      pushRailingSegmentParts(guardrailParts, sx, bridgeRelY, downStartZ, sx, pierRelY, downEndZ, 0.98, 1.8, p.post, p.woodMain, p.railMid);
    }

    // 3. 15.2m × 4.8m 亲水低水钓鱼木平台（lx ∈ [-7.6, +7.6], lz ∈ [+5.8, +10.6], ly = pierRelY）
    const deckMinX = -7.6;
    const deckMaxX = 7.6;
    const deckW = deckMaxX - deckMinX; // 15.2m
    const deckBackZ = 5.8;
    const deckFrontZ = 10.6;
    const deckD = deckFrontZ - deckBackZ; // 4.8m
    const deckCz = (deckBackZ + deckFrontZ) * 0.5; // 8.2m

    walkableParts.push(boxPart(deckW, 0.14, deckD, 0, pierRelY - 0.07, deckCz, p.woodMain));
    walkableParts.push(boxPart(deckW - 0.6, 0.016, 2.05, 0, pierRelY + 0.004, 7.25, p.woodLight));
    // 临水前沿 7cm 低矮防滑护脚压条（零高栏杆遮挡抛竿与浮漂！）
    walkableParts.push(boxPart(deckW, 0.07, 0.20, 0, pierRelY + 0.035, deckFrontZ - 0.10, p.woodDark));
    // 临水前沿底部自发光水线氛围灯带（0 动态光源）
    glowParts.push(boxPart(deckW - 0.4, 0.045, 0.05, 0, pierRelY - 0.22, deckFrontZ + 0.02, p.waterGlow));

    // 平台下梁与 10 根深水混凝土圆桩（直落水下 -7.6m，零悬空）
    solidParts.push(boxPart(deckW - 0.16, 0.28, deckD - 0.16, 0, pierRelY - 0.26, deckCz, p.post));
    for (const pz of [6.45, 9.95]) {
      for (const px of [-7.0, -3.5, 0, 3.5, 7.0]) {
        const pileTop = pierRelY - 0.36;
        const pileBot = -5.4;
        solidParts.push(cylPart(0.20, 0.23, pileTop - pileBot, 8, px, (pileTop + pileBot) * 0.5, pz, p.pile));
        solidParts.push(cylPart(0.26, 0.26, 0.15, 8, px, pierRelY - 0.44, pz, p.railMid));
      }
    }

    // 平台两侧与后缘安全护栏（前缘完全开放亲水！）
    pushRailingSegmentParts(guardrailParts, deckMinX + 0.08, pierRelY, deckBackZ + 0.08, deckMinX + 0.08, pierRelY, deckFrontZ - 0.12, 0.98, 1.7, p.post, p.woodMain, p.railMid);
    pushRailingSegmentParts(guardrailParts, deckMaxX - 0.08, pierRelY, deckBackZ + 0.08, deckMaxX - 0.08, pierRelY, deckFrontZ - 0.12, 0.98, 1.7, p.post, p.woodMain, p.railMid);
    pushRailingSegmentParts(guardrailParts, deckMinX + 0.08, pierRelY, deckBackZ + 0.08, -1.66, pierRelY, deckBackZ + 0.08, 0.98, 1.9, p.post, p.woodMain, p.railMid);
    pushRailingSegmentParts(guardrailParts, 1.66, pierRelY, deckBackZ + 0.08, deckMaxX - 0.08, pierRelY, deckBackZ + 0.08, 0.98, 1.9, p.post, p.woodMain, p.railMid);

    // 4 根后缘滨江夜景灯柱（位于 lz = 6.12，绝不遮挡相机或垂钓视线，0 动态光源）
    for (const lx of [-7.12, -2.35, 2.35, 7.12]) {
      solidParts.push(boxPart(0.24, 0.14, 0.24, lx, pierRelY + 0.07, 6.12, p.stone));
      solidParts.push(cylPart(0.065, 0.08, 2.45, 8, lx, pierRelY + 1.32, 6.12, p.post));
      canopyParts.push(boxPart(0.32, 0.08, 0.32, lx, pierRelY + 2.74, 6.12, p.roof));
      glowParts.push(boxPart(0.22, 0.26, 0.22, lx, pierRelY + 2.58, 6.12, p.glow));
    }

    // 4. 6 席宽敞免费亲水钓位（01–06，间距 2.30m，lz = 9.55，面对开阔江水 +Z）
    for (let idx = 0; idx < FREE_PIER_BAY_LX.length; idx++) {
      const bx = FREE_PIER_BAY_LX[idx];
      const by = pierRelY;
      const bz = 9.55;

      // 折叠亲水钓椅
      furnitureParts.push(cylPart(0.015, 0.015, 0.52, 6, bx - 0.25, by + 0.21, bz, p.railMid, [0.44, 0, 0]));
      furnitureParts.push(cylPart(0.015, 0.015, 0.52, 6, bx - 0.25, by + 0.21, bz, p.railMid, [-0.44, 0, 0]));
      furnitureParts.push(cylPart(0.015, 0.015, 0.52, 6, bx + 0.25, by + 0.21, bz, p.railMid, [0.44, 0, 0]));
      furnitureParts.push(cylPart(0.015, 0.015, 0.52, 6, bx + 0.25, by + 0.21, bz, p.railMid, [-0.44, 0, 0]));
      furnitureParts.push(boxPart(0.54, 0.035, 0.44, bx, by + 0.41, bz, p.post));
      furnitureParts.push(boxPart(0.50, 0.042, 0.42, bx, by + 0.435, bz + 0.01, p.boxBody));
      furnitureParts.push(cylPart(0.015, 0.015, 0.54, 6, bx - 0.25, by + 0.68, bz - 0.23, p.railMid, [-0.22, 0, 0]));
      furnitureParts.push(cylPart(0.015, 0.015, 0.54, 6, bx + 0.25, by + 0.68, bz - 0.23, p.railMid, [-0.22, 0, 0]));
      furnitureParts.push(boxPart(0.49, 0.42, 0.042, bx, by + 0.69, bz - 0.23, p.seatCloth, [-0.22, 0, 0]));
      furnitureParts.push(boxPart(0.51, 0.045, 0.05, bx, by + 0.89, bz - 0.28, p.accent, [-0.22, 0, 0]));

      // 右侧竹篓/钓箱
      const tx = bx - 0.68;
      const tz = bz + 0.12;
      furnitureParts.push(boxPart(0.40, 0.32, 0.28, tx, by + 0.16, tz, p.boxBody));
      furnitureParts.push(boxPart(0.42, 0.048, 0.30, tx, by + 0.34, tz, p.accent));
      furnitureParts.push(boxPart(0.42, 0.04, 0.30, tx, by + 0.02, tz, p.post));

      // 前右支竿架
      const rx = bx - 0.34;
      const rz = bz + 0.66;
      furnitureParts.push(cylPart(0.014, 0.017, 0.48, 6, rx, by + 0.24, rz, p.railMid));
      furnitureParts.push(cylPart(0.012, 0.014, 0.38, 6, rx, by + 0.50, rz + 0.14, p.railMid, [0.92, 0, 0]));
      furnitureParts.push(boxPart(0.085, 0.026, 0.03, rx, by + 0.63, rz + 0.28, p.accent));

      // 左前活鱼护
      const nx = bx + 0.64;
      const nz = bz + 0.68;
      furnitureParts.push(cylPart(0.16, 0.13, 0.32, 8, nx, by + 0.16, nz, p.seatCloth));
      furnitureParts.push(cylPart(0.175, 0.175, 0.034, 8, nx, by + 0.32, nz, p.post));

      // 矮地灯柱
      const lx = bx + 0.94;
      const lz = bz + 0.76;
      furnitureParts.push(boxPart(0.095, 0.42, 0.095, lx, by + 0.21, lz, p.post));
      furnitureParts.push(boxPart(0.115, 0.04, 0.115, lx, by + 0.53, lz, p.woodMain));
      glowParts.push(boxPart(0.08, 0.095, 0.08, lx, by + 0.46, lz, p.glow));
    }

    return markShared({
      solidGeo: markShared(mergeWithVertexColors(solidParts, { name: `FreePierSolid_${cfg.themeKey}` })),
      guardrailGeo: markShared(mergeWithVertexColors(guardrailParts, { name: `FreePierGuardrails_${cfg.themeKey}` })),
      furnitureGeo: markShared(mergeWithVertexColors(furnitureParts, { name: `FreePierFurniture_${cfg.themeKey}` })),
      walkableGeo: markShared(mergeWithVertexColors(walkableParts, { name: `FreePierWalkable_${cfg.themeKey}` })),
      canopyGeo: markShared(mergeWithVertexColors(canopyParts, { name: `FreePierCanopy_${cfg.themeKey}` })),
      glowGeo: markShared(mergeWithVertexColors(glowParts, { name: `FreePierGlow_${cfg.themeKey}` })),
    });
  });
}

/** 随地亲水野钓便携折叠马扎 + 小鱼桶几何（仅野钓入座时展开显示） */
function getPortableStoolGeometry() {
  return getOrCreateCached(CLUB_ASSET_CACHE, 'lz_fishing_portable_stool_v1', () => {
    const steel = 0x263140;
    const canvas = 0x2f5f4f;
    const lime = 0xccf73a;
    const bucket = 0x00b894;
    const rim = 0xf4f6f9;
    const parts = [
      // 轻便 X 型折叠马扎（顶面 +0.44m，与坐姿臀高完全贴合）
      cylPart(0.015, 0.015, 0.54, 6, -0.20, 0.21, 0, steel, [0.46, 0, 0]),
      cylPart(0.015, 0.015, 0.54, 6, -0.20, 0.21, 0, steel, [-0.46, 0, 0]),
      cylPart(0.015, 0.015, 0.54, 6, 0.20, 0.21, 0, steel, [0.46, 0, 0]),
      cylPart(0.015, 0.015, 0.54, 6, 0.20, 0.21, 0, steel, [-0.46, 0, 0]),
      boxPart(0.46, 0.036, 0.36, 0, 0.425, 0, canvas),
      boxPart(0.48, 0.024, 0.04, 0, 0.432, 0.17, lime),
      boxPart(0.48, 0.024, 0.04, 0, 0.432, -0.17, lime),
      // 随身便携折叠小鱼桶（放于右侧 -0.46m）
      cylPart(0.145, 0.125, 0.28, 10, -0.46, 0.14, 0.12, bucket),
      cylPart(0.155, 0.155, 0.028, 10, -0.46, 0.28, 0.12, rim),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'PortableWildFishingStool' }));
  });
}

/** 呼吸青柠站位光环（开放钓位与服务台地面引导，非障碍） */
function getFloorHaloGeometry(radiusOuter = 0.86, radiusInner = 0.56, cacheKey = 'bay') {
  return getOrCreateCached(CLUB_ASSET_CACHE, `lz_fishing_club_halo_${cacheKey}`, () => {
    const outer = new THREE.RingGeometry(radiusOuter - 0.11, radiusOuter, 28);
    outer.rotateX(-Math.PI / 2);
    const inner = new THREE.RingGeometry(radiusInner - 0.05, radiusInner, 24);
    inner.rotateX(-Math.PI / 2);
    return markShared(
      mergeWithVertexColors(
        [
          { geo: outer, pos: [0, 0.022, 0], color: 0xccf73a, disposeSource: true },
          { geo: inner, pos: [0, 0.020, 0], color: 0x00e6b8, disposeSource: true },
        ],
        { name: `FishingClubHalo_${cacheKey}` }
      )
    );
  });
}

/** 主门头正面招牌贴图（面向陆地来向，768x200 清晰锐利） */
function getClubMainSignTexture(isBack = false) {
  return getOrCreateCached(CLUB_ASSET_CACHE, isBack ? 'lz_club_sign_back_v2' : 'lz_club_sign_front_v2', () => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 768;
    cv.height = 200;
    const g = cv.getContext('2d');
    if (!g) return null;

    g.fillStyle = '#14181f';
    g.fillRect(0, 0, 768, 200);
    g.fillStyle = '#ccf73a';
    g.fillRect(0, 0, 768, 46);
    g.strokeStyle = '#ccf73a';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 758, 190);

    // 顶部青柠标带
    g.fillStyle = '#14181f';
    g.font = '900 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(isBack ? 'BAILI LIUJIANG · WATERFRONT ANGLING CLUB' : '百里柳江 · 风情港亲水垂钓专线', 384, 24);

    // 核心大标题
    g.fillStyle = '#ffffff';
    g.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(isBack ? '感谢光临 · 龙城大钓场' : '龙城大钓场', 384, 108);

    // 底部高亮导览条
    g.fillStyle = '#00e6b8';
    g.font = '800 23px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(
      isBack ? '顺阶返回风情港滨江广场 · 收藏的鱼可在家中展示' : '今日放鱼 · 浅滩 01–08  洄湾 09–16  深潭 17–24',
      384,
      166
    );

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

/** 服务台价目表正面贴图（512x320，面向陆地来向） */
function getClubPricingSignTexture() {
  return getOrCreateCached(CLUB_ASSET_CACHE, 'lz_club_pricing_tex_v2', () => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 320;
    const g = cv.getContext('2d');
    if (!g) return null;

    g.fillStyle = '#f4f6f9';
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#14181f';
    g.fillRect(0, 0, 512, 62);
    g.fillStyle = '#ccf73a';
    g.fillRect(0, 62, 512, 10);
    g.strokeStyle = '#14181f';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 504, 312);

    g.fillStyle = '#ccf73a';
    g.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('钓场服务台 · 购票入场', 256, 32);

    // 票种 1
    g.fillStyle = '#ffffff';
    g.fillRect(26, 92, 460, 74);
    g.strokeStyle = '#14181f';
    g.lineWidth = 4;
    g.strokeRect(26, 92, 460, 74);
    g.textAlign = 'left';
    g.fillStyle = '#14181f';
    g.font = '900 25px "PingFang SC", sans-serif';
    g.fillText('单场精钓票（5杆）', 44, 120);
    g.fillStyle = '#526072';
    g.font = '700 17px "PingFang SC", sans-serif';
    g.fillText('任选 01–24 号亲水钓位 · 脱钩不扣次', 44, 148);
    g.textAlign = 'right';
    g.fillStyle = '#0c6b58';
    g.font = '900 32px "DM Sans", "PingFang SC", sans-serif';
    g.fillText('¥15', 468, 130);

    // 票种 2
    g.fillStyle = '#fefce8';
    g.fillRect(26, 180, 460, 78);
    g.strokeStyle = '#14181f';
    g.lineWidth = 4;
    g.strokeRect(26, 180, 460, 78);
    g.textAlign = 'left';
    g.fillStyle = '#14181f';
    g.font = '900 25px "PingFang SC", sans-serif';
    g.fillText('VIP 畅钓日卡（24h）', 44, 209);
    g.fillStyle = '#b45309';
    g.font = '800 17px "PingFang SC", sans-serif';
    g.fillText('无限甩杆 · 珍稀/鱼王爆率 +30%', 44, 238);
    g.textAlign = 'right';
    g.fillStyle = '#d97706';
    g.font = '900 32px "DM Sans", "PingFang SC", sans-serif';
    g.fillText('¥40', 468, 220);

    // 底部操作提示
    g.textAlign = 'center';
    g.fillStyle = '#14181f';
    g.font = '900 21px "PingFang SC", sans-serif';
    g.fillText('按 [F] 购票入场 / 升级高级钓竿', 256, 289);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

/** 免费亲水钓台牌坊双面招牌贴图（640x176，正反清晰无黑板） */
function getFreePierSignTexture(cfg, isBack = false) {
  return getOrCreateCached(CLUB_ASSET_CACHE, `lz_free_pier_sign_${cfg.themeKey}_${isBack ? 'back' : 'front'}_v1`, () => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 640;
    cv.height = 176;
    const g = cv.getContext('2d');
    if (!g) return null;
    const pal = cfg.palette;

    g.fillStyle = pal.signBg;
    g.fillRect(0, 0, 640, 176);
    g.fillStyle = pal.signBand;
    g.fillRect(0, 0, 640, 42);
    g.strokeStyle = pal.signBand;
    g.lineWidth = 6;
    g.strokeRect(4, 4, 632, 168);

    g.fillStyle = '#14181f';
    g.font = '900 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(isBack ? 'BAILI LIUJIANG · FREE WATERFRONT PIER' : cfg.signTop, 320, 22);

    g.fillStyle = '#ffffff';
    g.font = '900 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(cfg.signMain, 320, 95);

    g.fillStyle = pal.signSubCol;
    g.font = '800 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(
      isBack ? '顺阶返回滨江漫步道 · 全江 5 大钓台图鉴互通' : cfg.signSub,
      320,
      147
    );

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

/** 钓位编号铭牌贴图（支持龙城大钓场 / 免费公共钓台） */
function getBayPlaqueTexture(bayNo, npcOccupied, isFree = false) {
  const tag = isFree ? 'free' : npcOccupied ? 'npc' : 'open';
  return getOrCreateCached(CLUB_ASSET_CACHE, `lz_club_bay_plaque_${bayNo}_${tag}`, () => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 96;
    const g = cv.getContext('2d');
    if (!g) return null;

    g.fillStyle = '#14181f';
    g.fillRect(0, 0, 160, 96);
    g.strokeStyle = isFree ? '#2dd4bf' : npcOccupied ? '#00b894' : '#ccf73a';
    g.lineWidth = 6;
    g.strokeRect(4, 4, 152, 88);

    g.fillStyle = isFree ? '#7ef7e6' : npcOccupied ? '#7ce8d0' : '#ccf73a';
    g.font = '900 40px "DM Sans", "PingFang SC", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(bayNo, 80, 38);

    g.fillStyle = '#ffffff';
    g.font = '800 18px "PingFang SC", sans-serif';
    g.fillText(isFree ? '免费钓位' : npcOccupied ? '驻场钓友' : '开放钓位', 80, 74);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return markShared(tex);
  });
}

/** 分段 3D 手持鱼竿几何（下段手柄+纺车轮+主竿 + 上段柔韧弯曲竿梢，沿 +Z 笔直向前伸展） */
function getFishingRodGeometries(level = 1) {
  const rod = FISHING_RODS.find((r) => r.level === level) || FISHING_RODS[0];
  return getOrCreateCached(CLUB_ASSET_CACHE, `lz_fishing_rod_seg_lv${rod.level}_v4`, () => {
    // 下段（起点 0,0,0 为右手握柄处，长度 1.62m 沿 +Z）
    const lowerParts = [
      cylPart(0.017, 0.019, 0.42, 8, 0, 0, 0.14, 0x1a1f28, [Math.PI / 2, 0, 0]),
      cylPart(0.020, 0.020, 0.07, 8, 0, 0, 0.34, rod.accentColor, [Math.PI / 2, 0, 0]),
      // 纺车轮座 + 金属卷线轮 + 左侧摇把
      boxPart(0.036, 0.075, 0.055, 0, -0.052, 0.38, 0x181d26),
      cylPart(0.038, 0.038, 0.048, 8, 0, -0.090, 0.39, rod.accentColor, [0, 0, Math.PI / 2]),
      boxPart(0.055, 0.014, 0.014, 0.042, -0.090, 0.39, 0xe2e8f0),
      cylPart(.019,.019,.066,8,.042,-.086,.393,0xe8e9e3,[0,0,Math.PI/2]),
      boxPart(.014,.049,.014,.067,-.113,.39,0xaabccc),
      cylPart(.012,.012,.04,8,.08,-.14,.39,0x192634,[0,0,Math.PI/2]),
      // 1-2 节主竿身 + 导环
      cylPart(0.011, 0.0155, 0.72, 8, 0, 0.008, 0.72, rod.rodColor, [Math.PI / 2, 0, 0]),
      cylPart(0.0075, 0.011, 0.56, 7, 0, 0.018, 1.34, rod.rodColor, [Math.PI / 2, 0, 0]),
      cylPart(0.017, 0.017, 0.012, 8, 0, -0.020, 0.92, 0xe2e8f0, [Math.PI / 2, 0, 0]),
      cylPart(0.013, 0.013, 0.010, 8, 0, -0.014, 1.48, 0xe2e8f0, [Math.PI / 2, 0, 0]),
    ];
    for (const z of [-.061,.018,.27,.412,.54,.82,1.06,1.44]) {
      const radius = z < .4 ? .021 : z < .9 ? .017 : .014;
      lowerParts.push(cylPart(radius,radius,.024,8,0,z < .4 ? 0 : z < .9 ? .008 : .018,z,rod.accentColor,[Math.PI/2,0,0]));
    }
    // 上段柔韧竿梢（挂在 (0, 0.02, 1.62)，长度 1.28m，溜鱼时可实时自然前弯！）
    const tipParts = [
      cylPart(0.0052, 0.0075, 0.66, 7, 0, 0, 0.33, rod.rodColor, [Math.PI / 2, 0, 0]),
      cylPart(0.0028, 0.0052, 0.62, 6, 0, 0, 0.97, rod.rodColor, [Math.PI / 2, 0, 0]),
      {
        geo: new THREE.OctahedronGeometry(0.018, 0),
        pos: [0, 0, 1.28],
        color: 0xccf73a,
        disposeSource: true,
      },
    ];
    return markShared({
      lowerGeo: markShared(mergeWithVertexColors(lowerParts, { name: `FishingRodLowerLv${rod.level}` })),
      tipGeo: markShared(mergeWithVertexColors(tipParts, { name: `FishingRodTipLv${rod.level}` })),
    });
  });
}

/** 红白经典高可见度 3D 浮漂几何（含青柠高对比漂尾，远看清晰不丢失） */
function getBobberGeometry() {
  return getOrCreateCached(CLUB_ASSET_CACHE, 'lz_fishing_bobber_v3', () => {
    const topHalf = new THREE.SphereGeometry(0.135, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    const botHalf = new THREE.SphereGeometry(0.135, 12, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const parts = [
      { geo: topHalf, pos: [0, 0, 0], color: 0xff3b4e, disposeSource: true },
      { geo: botHalf, pos: [0, 0, 0], color: 0xffffff, disposeSource: true },
      cylPart(0.014, 0.018, 0.36, 7, 0, 0.26, 0, 0xccf73a),
      cylPart(0.022, 0.022, 0.06, 7, 0, 0.42, 0, 0xff3b4e),
      cylPart(0.014, 0.008, 0.16, 6, 0, -0.18, 0, 0x181d26),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'FishingBobber' }));
  });
}

function getRippleRingGeometry() {
  return getOrCreateCached(CLUB_ASSET_CACHE, 'lz_fishing_ripple_ring_v1', () => {
    const g = new THREE.RingGeometry(0.24, 0.38, 22);
    g.rotateX(-Math.PI / 2);
    return markShared(g);
  });
}

// ============================================================================
// 主工厂函数：createLiujiangFishingSystem
// ============================================================================

export function createLiujiangFishingSystem({
  engine = null,
  scene = null,
  player = null,
  collision = null,
  obstacleGrid = null,
  mapCtx = null,
  worldClock = null,
  progressStore = null,
  authClient = null,
  sound = null,
  hud = null,
  cityPulse = null,
  leaderboardClient = null,
  getLuckBuffMult = null,
  onShowTutorial = null,
  onStartFishing = null,
  onActivityChange = null,
} = {}) {
  const angling = createFishingClient(authClient, progressStore);
  let lbClient = leaderboardClient;
  let luckBuffProvider = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;
  let disposed = false;

  function getGlobalLuckMult() {
    let m = 1.0;
    try {
      const v = Number(luckBuffProvider?.());
      if (Number.isFinite(v) && v > 1) m = v;
    } catch {
      /* ignore */
    }
    try {
      const petBonus = progressStore?.getActivePetBonus?.();
      const petM = Number(petBonus?.luckMult);
      if (Number.isFinite(petM) && petM > 1) m *= petM;
    } catch {
      /* ignore */
    }
    return Math.max(1.0, Math.min(3.2, m));
  }

  const targetScene = scene || engine?.scene || null;
  const group = new THREE.Group();
  group.name = 'LiujiangFishingSystem';
  if (targetScene) targetScene.add(group);

  // 按距离裁剪的只应是固定场景。竿、漂、鱼线和水花会从原点移动到任意水域，
  // 如果沿用初始化时的包围球，移动端会在玩家手里把它们整批隐藏。
  const sites = new THREE.Group();
  sites.name = 'LiujiangFishingSites';
  group.add(sites);

  const clubGroup = new THREE.Group();
  clubGroup.name = 'LiujiangFishingClub';
  sites.add(clubGroup);

  const baseWaterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : DEFAULT_WATER_Y;
  const bankY = DEFAULT_BANK_Y;
  const bridgeTopY = bankY + BRIDGE_REL_Y; // -0.82m
  const pierDeckY = Number((baseWaterY + 1.55).toFixed(2)); // -3.45m（水面以上 1.55m）

  // 坐标互转（俱乐部局部坐标系 <-> 世界坐标）
  function clubLocalToWorld(lx, lz, wy = bankY, out = null) {
    const wx = CLUB_ANCHOR_X + lx * CLUB_COS + lz * CLUB_SIN;
    const wz = CLUB_ANCHOR_Z - lx * CLUB_SIN + lz * CLUB_COS;
    if (out) return out.set(wx, wy, wz);
    return new THREE.Vector3(wx, wy, wz);
  }

  function worldToClubLocal(wx, wz, out) {
    const dx = wx - CLUB_ANCHOR_X;
    const dz = wz - CLUB_ANCHOR_Z;
    out.lx = dx * CLUB_COS - dz * CLUB_SIN;
    out.lz = dx * CLUB_SIN + dz * CLUB_COS;
    return out;
  }

  function sampleDryGroundY(wx, wz, fallbackY = bankY) {
    if (typeof collision?.sampleWalkableY === 'function') {
      const s = collision.sampleWalkableY(wx, wz, fallbackY, { stepUp: 1.5 });
      if (s && !s.inWaterBlocked && Number.isFinite(s.y) && s.y > baseWaterY + 0.5) {
        return s.y;
      }
    }
    if (typeof mapCtx?.sampleHeight === 'function') {
      const h = mapCtx.sampleHeight(wx, wz);
      if (Number.isFinite(h) && h > baseWaterY + 0.5) return h;
    }
    return fallbackY;
  }

  function isRealOpenWater(wx, wz) {
    const inWater = Boolean(collision?.isInWater?.(wx, wz) || collision?.isWater?.(wx, wz));
    if (!inWater) {
      if (typeof mapCtx?.sampleHeight === 'function') {
        const h = mapCtx.sampleHeight(wx, wz);
        if (!Number.isFinite(h) || h > baseWaterY + 0.35) return false;
      } else {
        return false;
      }
    }
    if (typeof collision?.sampleWalkableY === 'function') {
      const s = collision.sampleWalkableY(wx, wz, baseWaterY + 1.2, { stepUp: 1.5 });
      if (s && !s.inWaterBlocked && !s.isWaterVoid && Number.isFinite(s.y) && s.y > baseWaterY + 0.3) {
        return false;
      }
    }
    return true;
  }

  // 采样陆侧踏步起点真实地面高程，确保零悬空零接缝
  const rampStartWorld = clubLocalToWorld(0, -5.2, bankY);
  const rampStartY = sampleDryGroundY(rampStartWorld.x, rampStartWorld.z, bankY);
  const rampStartRelY = Number((rampStartY - bankY).toFixed(3));

  // ---------- 1. 构建高端「龙城大钓场」3D 建筑与 24 席亲水钓位 ----------
  clubGroup.position.set(CLUB_ANCHOR_X, bankY, CLUB_ANCHOR_Z);
  clubGroup.rotation.y = CLUB_YAW;

  const archGeos = buildClubArchitectureGeometries(rampStartRelY);
  const clubPbrMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.14,
  });
  const clubDeckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
  });
  const clubGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });

  // Mesh 1: 实心主结构（桩基/承重柱/服务台实心柜/入口柱，obstacle = true）
  const clubSolidStructureMesh = new THREE.Mesh(archGeos.solidGeo, clubPbrMat);
  clubSolidStructureMesh.name = 'FishingClubSolidStructure';
  clubSolidStructureMesh.castShadow = false;
  clubSolidStructureMesh.receiveShadow = true;
  clubSolidStructureMesh.userData.obstacle = true;
  clubGroup.add(clubSolidStructureMesh);

  // Mesh 2: 栈桥与平台侧后安全护栏（obstacle = true, isThinBarrier = true）
  const clubGuardrailMesh = new THREE.Mesh(archGeos.guardrailGeo, clubPbrMat);
  clubGuardrailMesh.name = 'FishingClubGuardrails';
  clubGuardrailMesh.castShadow = false;
  clubGuardrailMesh.receiveShadow = true;
  clubGuardrailMesh.userData.obstacle = true;
  clubGuardrailMesh.userData.isThinBarrier = true;
  clubGroup.add(clubGuardrailMesh);

  // Mesh 3: 24 席钓椅/钓箱/炮台/鱼护/灯柱（obstacle = true, isThinBarrier = true）
  const clubBayFurnitureMesh = new THREE.Mesh(archGeos.furnitureGeo, clubPbrMat);
  clubBayFurnitureMesh.name = 'FishingClubBayFurniture';
  clubBayFurnitureMesh.castShadow = false;
  clubBayFurnitureMesh.receiveShadow = true;
  clubBayFurnitureMesh.userData.obstacle = true;
  clubBayFurnitureMesh.userData.isThinBarrier = true;
  clubGroup.add(clubBayFurnitureMesh);

  // Mesh 4: 可行走木踏步、跨栏过桥与亲水大平台甲板（walkable = true, obstacle = false）
  const clubWalkableDeckMesh = new THREE.Mesh(archGeos.walkableGeo, clubDeckMat);
  clubWalkableDeckMesh.name = 'FishingClubWalkableDeck';
  clubWalkableDeckMesh.castShadow = false;
  clubWalkableDeckMesh.receiveShadow = true;
  clubWalkableDeckMesh.userData.walkable = true;
  clubWalkableDeckMesh.userData.obstacle = false;
  clubGroup.add(clubWalkableDeckMesh);

  // Mesh 5: 悬挑遮阳格栅顶棚 / 门头横梁 / 服务亭屋面（严格独立 Mesh，obstacle = false）
  const clubOverheadCanopyMesh = new THREE.Mesh(archGeos.canopyGeo, clubPbrMat);
  clubOverheadCanopyMesh.name = 'FishingClubOverheadCanopy';
  clubOverheadCanopyMesh.castShadow = false;
  clubOverheadCanopyMesh.receiveShadow = false;
  clubOverheadCanopyMesh.userData.obstacle = false;
  clubGroup.add(clubOverheadCanopyMesh);

  // Mesh 6: 暖光暗槽/灯笼/地灯透镜（纯自发光，0 动态光源，obstacle = false）
  const clubAccentGlowMesh = new THREE.Mesh(archGeos.glowGeo, clubGlowMat);
  clubAccentGlowMesh.name = 'FishingClubAccentGlow';
  clubAccentGlowMesh.castShadow = false;
  clubAccentGlowMesh.receiveShadow = false;
  clubAccentGlowMesh.userData.obstacle = false;
  clubAccentGlowMesh.userData.skipAnimeOutline = true;
  clubGroup.add(clubAccentGlowMesh);

  // 门头主招牌（正面严格朝向陆地 -Z，rotation.y = Math.PI；背面同步贴欢迎离场牌，0 黑板！）
  const ownedSignMats = [];
  const mainSignGeo = markShared(new THREE.PlaneGeometry(3.84, 0.96));
  const frontSignMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: getClubMainSignTexture(false) || null,
  });
  ownedSignMats.push(frontSignMat);
  const signFrontMesh = new THREE.Mesh(mainSignGeo, frontSignMat);
  signFrontMesh.name = 'FishingClubMainSignFront';
  signFrontMesh.position.set(0, rampStartRelY + 3.24, -5.535);
  signFrontMesh.rotation.y = Math.PI; // 法线朝 local -Z（陆地广场来向，文字从左向右清晰可读）
  signFrontMesh.castShadow = false;
  signFrontMesh.receiveShadow = false;
  signFrontMesh.userData.obstacle = false;
  clubGroup.add(signFrontMesh);

  const backSignMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: getClubMainSignTexture(true) || null,
  });
  ownedSignMats.push(backSignMat);
  const signBackMesh = new THREE.Mesh(mainSignGeo, backSignMat);
  signBackMesh.name = 'FishingClubMainSignBack';
  signBackMesh.position.set(0, rampStartRelY + 3.24, -5.365);
  signBackMesh.rotation.y = 0; // 法线朝 local +Z（钓台返程视角）
  signBackMesh.castShadow = false;
  signBackMesh.receiveShadow = false;
  signBackMesh.userData.obstacle = false;
  clubGroup.add(signBackMesh);

  // 服务台价目立牌（正面朝向陆地 -Z，rotation.y = Math.PI）
  const pricingGeo = markShared(new THREE.PlaneGeometry(1.30, 0.84));
  const pricingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    map: getClubPricingSignTexture() || null,
  });
  ownedSignMats.push(pricingMat);
  const pricingBoardMesh = new THREE.Mesh(pricingGeo, pricingMat);
  pricingBoardMesh.name = 'FishingClubPricingSignFront';
  pricingBoardMesh.position.set(-2.92, rampStartRelY + 1.50, -8.595);
  pricingBoardMesh.rotation.y = Math.PI;
  pricingBoardMesh.castShadow = false;
  pricingBoardMesh.receiveShadow = false;
  pricingBoardMesh.userData.obstacle = false;
  clubGroup.add(pricingBoardMesh);

  // 呼吸青柠引导地环（服务台前和各分区钓位）
  const floorHaloMat = new THREE.MeshBasicMaterial({
    forceSinglePass: true, // 共面地环，双面一次绘制即可。
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const deskHaloMesh = new THREE.Mesh(getFloorHaloGeometry(1.05, 0.72, 'desk'), floorHaloMat);
  deskHaloMesh.name = 'FishingClubReceptionHalo';
  deskHaloMesh.position.set(-4.6, rampStartRelY + 0.015, -8.75);
  deskHaloMesh.castShadow = false;
  deskHaloMesh.userData.obstacle = false;
  deskHaloMesh.userData.skipAnimeOutline = true;
  clubGroup.add(deskHaloMesh);

  // 01–06 号钓位编号铭牌（贴于木甲板后步廊边沿 + 遮阳廊前檐，双角度清晰可读）
  const bayPlaqueFloorGeo = getOrCreateCached(CLUB_ASSET_CACHE, 'lz_club_bay_plaque_floor_geo', () => {
    const g = new THREE.PlaneGeometry(0.64, 0.38);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI);
    return markShared(g);
  });
  const drawStock = installPierSignage(clubGroup, rampStartRelY);
  drawStock(angling.read());
  const bayHaloGeo = getFloorHaloGeometry(0.82, 0.54, 'bay');
  const floorRingMeshes = [deskHaloMesh];

  // ---------- 2. 接待服务员 + 2 位驻场休闲钓友 NPC（两端独立座椅） ----------
  const ambientNpcs = [];
  const npcRodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.24,
  });
  const npcLineMat = new THREE.LineBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: 0.62,
  });
  const npcLinesToDispose = [];

  function disableAvatarObstacle(avatarObj) {
    if (!avatarObj) return;
    avatarObj.userData.obstacle = false;
    avatarObj.traverse?.((o) => {
      if (o?.userData) o.userData.obstacle = false;
      if (o?.isMesh) o.castShadow = false;
    });
  }

  // 2A. 服务台接待员（站立于吧台后方，面朝陆地来宾微笑致意）
  let hostNpc = null;
  try {
    const hostLook = {
      ...FEMALE_DEFAULT_LOOK,
      hairStyle: 'ponytail',
      topStyle: 'varsity',
      bottomStyle: 'slim_pants',
      eyeStyle: 'bright',
      mouthStyle: 'smile',
      showBag: false,
      hoodie: 0xf8fafc,
      vest: 0x1c2533,
      vestTrim: 0xccf73a,
      pants: 0x263140,
    };
    const hostAvatar = createStreetAvatar(engine?.materials || null, { look: hostLook, isRemote: true });
    hostAvatar.name = 'FishingClubHostNpc';
    hostAvatar.position.set(-4.6, rampStartRelY + 0.06, -6.78);
    hostAvatar.rotation.set(0, Math.PI, 0);
    hostAvatar.userData?.setExpression?.('happy');
    disableAvatarObstacle(hostAvatar);
    clubGroup.add(hostAvatar);
    hostNpc = { avatar: hostAvatar, baseYaw: Math.PI };
    ambientNpcs.push(hostNpc);
  } catch (err) {
    console.warn('[LiujiangFishingSystem] host NPC creation skipped:', err);
  }

  // ---------- 3. 解析 24 席钓位世界坐标、严格开放水面校验、动态碰撞注册与驻场 NPC ----------
  const dynamicCircleIds = [];
  const dynamicObbIds = [];

  // 注册服务台与门头柱动态碰撞体（严格遵守碰撞契约）
  const counterWorld = clubLocalToWorld(-4.6, -7.52, rampStartY);
  collision?.setDynamicOBB?.('fishing-club-counter', {
    cx: counterWorld.x,
    cz: counterWorld.z,
    halfW: 1.56,
    halfL: 0.48,
    yaw: CLUB_YAW,
    yMin: rampStartY - 0.1,
    yMax: rampStartY + 1.35,
    tag: 'fishing-club',
  });
  dynamicObbIds.push('fishing-club-counter');

  const backWallWorld = clubLocalToWorld(-4.6, -5.96, rampStartY);
  collision?.setDynamicOBB?.('fishing-club-backwall', {
    cx: backWallWorld.x,
    cz: backWallWorld.z,
    halfW: 1.82,
    halfL: 0.16,
    yaw: CLUB_YAW,
    yMin: rampStartY - 0.1,
    yMax: rampStartY + 2.35,
    tag: 'fishing-club',
  });
  dynamicObbIds.push('fishing-club-backwall');

  for (const [cid, lx, lz, r, h] of [
    ['fishing-club-arch-w', -2.18, -5.45, 0.24, 3.6],
    ['fishing-club-arch-e', 2.18, -5.45, 0.24, 3.6],
    ['fishing-club-price-post', -2.92, -8.55, 0.24, 2.0],
  ]) {
    const p = clubLocalToWorld(lx, lz, rampStartY);
    collision?.setDynamicCircle?.(cid, {
      cx: p.x,
      cz: p.z,
      r,
      yMin: rampStartY - 0.1,
      yMax: rampStartY + h,
      tag: 'fishing-club',
    });
    dynamicCircleIds.push(cid);
  }

  const stockWorld = clubLocalToWorld(STOCK_PANEL.x, STOCK_PANEL.z, rampStartY);
  collision?.setDynamicOBB?.('fishing-stock-panel', {
    cx: stockWorld.x, cz: stockWorld.z, halfW: STOCK_PANEL.halfW, halfL: STOCK_PANEL.halfL,
    yaw: CLUB_YAW, yMin: rampStartY - 0.1, yMax: rampStartY + 2.72, tag: 'fishing-club',
  });
  dynamicObbIds.push('fishing-stock-panel');
  for (const x of POST_X) {
    const v = clubLocalToWorld(x, 6.68, pierDeckY);
    const id = 'fishing-post-' + x.toFixed(1);
    collision?.setDynamicCircle?.(id, {
      cx: v.x, cz: v.z, r: 0.16, yMin: pierDeckY - 0.1, yMax: pierDeckY + 3.1, tag: 'fishing-club',
    });
    dynamicCircleIds.push(id);
  }
  const registeredProviderIds = [];
  const dynamicObstacleSourceIds = [];

  // 解析风情港俱乐部 24 席全开放亲水钓位（01–24）
  const bayRings = new THREE.InstancedMesh(bayHaloGeo, floorHaloMat, BAY_SPECS.length);
  bayRings.name = 'FishingClubSeatGuides';
  bayRings.userData.obstacle = false;
  bayRings.userData.skipAnimeOutline = true;
  clubGroup.add(bayRings);
  const ringMatrix = new THREE.Matrix4();
  const clubBays = BAY_SPECS.map((spec, idx) => {
    const bx = spec.lx;
    const seatWorld = clubLocalToWorld(bx, 10.25, pierDeckY);
    const exitWorld = clubLocalToWorld(bx, 8.55, pierDeckY);
    const approachWorld = clubLocalToWorld(bx, 9.25, pierDeckY);

    // 严格开放水面探测（确认 isInWater 且不被任何可行走地标/台阶覆盖）
    let waterWorld = clubLocalToWorld(bx, spec.waterLz, baseWaterY);
    for (const lzTry of [spec.waterLz, 16.0, 15.5, 14.5]) {
      const cand = clubLocalToWorld(bx, lzTry, baseWaterY);
      if (isRealOpenWater(cand.x, cand.z)) {
        waterWorld = cand;
        break;
      }
    }

    const floorRingMesh = {
      shown: true,
      set visible(value) {
        this.shown = value;
        ringMatrix.makeScale(value ? 0.9 : 0, 1, value ? 0.9 : 0);
        ringMatrix.setPosition(bx, PIER_REL_Y + 0.026, 9.52);
        bayRings.setMatrixAt(idx, ringMatrix);
        bayRings.instanceMatrix.needsUpdate = true;
      },
      get visible() { return this.shown; },
    };
    floorRingMesh.visible = true;

    // 注册每席钓椅与钓箱动态圆（确保步行不会穿椅/穿箱）
    const chairCircleId = `fishing-club-chair-${spec.bayNo}`;
    const chairCircleDef = {
      cx: seatWorld.x,
      cz: seatWorld.z,
      r: 0.38,
      yMin: pierDeckY - 0.08,
      yMax: pierDeckY + 1.15,
      tag: 'fishing-club',
    };
    collision?.setDynamicCircle?.(chairCircleId, chairCircleDef);
    dynamicCircleIds.push(chairCircleId);

    const tackleWorld = clubLocalToWorld(bx - 0.68, 10.39, pierDeckY);
    const tackleCircleId = `fishing-club-tackle-${spec.bayNo}`;
    collision?.setDynamicCircle?.(tackleCircleId, {
      cx: tackleWorld.x,
      cz: tackleWorld.z,
      r: 0.28,
      yMin: pierDeckY - 0.08,
      yMax: pierDeckY + 0.55,
      tag: 'fishing-club',
    });
    dynamicCircleIds.push(tackleCircleId);

    return {
      id: spec.id,
      bayNo: spec.bayNo,
      label: `${FISHING_CLUB_INFO.shortName} · ${spec.bayNo}号钓位`,
      shortBayLabel: `${spec.bayNo}号亲水钓位`,
      spotId: FISHING_CLUB_INFO.id,
      spotName: FISHING_CLUB_INFO.shortName,
      spotFullName: FISHING_CLUB_INFO.name,
      spotFree: false,
      isWild: false,
      spotBonusShort: 'VIP 爆率 +30%',
      lx: bx,
      npcOccupied: false,
      resolvedX: seatWorld.x,
      resolvedY: pierDeckY,
      resolvedZ: seatWorld.z,
      faceWaterYaw: CLUB_YAW,
      facingYaw: CLUB_YAW,
      seatWorldPos: seatWorld,
      standExitPos: exitWorld,
      approachWorldPos: approachWorld,
      waterX: waterWorld.x,
      waterY: baseWaterY,
      waterZ: waterWorld.z,
      chairCircleId,
      chairCircleDef,
      floorRingMesh,
    };
  });

  // 东西两翼角隅 2 位常驻休闲 NPC 钓友（不占 01–24 号玩家位！）
  CLUB_CORNER_NPCS.forEach((cornerSpec, idx) => {
    const bx = cornerSpec.lx;
    const cornerSeat = clubLocalToWorld(bx, 10.25, pierDeckY);
    const cornerChairId = `fishing-club-corner-chair-${cornerSpec.id}`;
    collision?.setDynamicCircle?.(cornerChairId, {
      cx: cornerSeat.x,
      cz: cornerSeat.z,
      r: 0.42,
      yMin: pierDeckY - 0.08,
      yMax: pierDeckY + 1.35,
      tag: 'fishing-club',
    });
    dynamicCircleIds.push(cornerChairId);

    const cornerTackle = clubLocalToWorld(bx - 0.68, 10.39, pierDeckY);
    const cornerTackleId = `fishing-club-corner-tackle-${cornerSpec.id}`;
    collision?.setDynamicCircle?.(cornerTackleId, {
      cx: cornerTackle.x,
      cz: cornerTackle.z,
      r: 0.28,
      yMin: pierDeckY - 0.08,
      yMax: pierDeckY + 0.55,
      tag: 'fishing-club',
    });
    dynamicCircleIds.push(cornerTackleId);

    try {
      const isEast = cornerSpec.npcStyle === 'angler_east';
      const anglerLook = isEast
        ? {
            ...DEFAULT_LOOK,
            hairStyle: 'cap_back',
            topStyle: 'clean_tee',
            bottomStyle: 'shorts',
            showBag: false,
            cap: 0x1c2636,
            capBrim: 0xccf73a,
            hoodie: 0xeaf4f8,
            vest: 0x265b56,
            vestTrim: 0xccf73a,
          }
        : {
            ...DEFAULT_LOOK,
            hairStyle: 'bucket_hat',
            topStyle: 'street_vest',
            bottomStyle: 'cargo',
            showBag: false,
            cap: 0x3b4d42,
            capBrim: 0xd9a84e,
            hoodie: 0xf4f0e4,
            vest: 0x384d3f,
            vestTrim: 0xccf73a,
          };
      const npcAvatar = createStreetAvatar(engine?.materials || null, { look: anglerLook, isRemote: true });
      npcAvatar.name = `FishingClubAnglerNpc_${cornerSpec.id}`;
      npcAvatar.position.set(bx, PIER_REL_Y, 10.25);
      npcAvatar.rotation.set(0, cornerSpec.rotY || 0, 0);
      npcAvatar.userData?.setExpression?.('happy');
      disableAvatarObstacle(npcAvatar);
      clubGroup.add(npcAvatar);

      const rodGeos = getFishingRodGeometries(isEast ? 2 : 1);
      const npcRodRoot = new THREE.Group();
      npcRodRoot.name = `FishingClubNpcRod_${cornerSpec.id}`;
      npcRodRoot.position.set(bx - 0.14, PIER_REL_Y + 0.78, 10.56);
      npcRodRoot.rotation.order = 'YXZ';
      npcRodRoot.rotation.set(-0.34, (cornerSpec.rotY || 0) + (isEast ? -0.04 : 0.04), 0);

      const npcRodLower = new THREE.Mesh(rodGeos.lowerGeo, npcRodMat);
      npcRodLower.castShadow = false;
      npcRodLower.userData.obstacle = false;
      npcRodRoot.add(npcRodLower);

      const npcRodTip = new THREE.Mesh(rodGeos.tipGeo, npcRodMat);
      npcRodTip.position.set(0, 0.02, 1.62);
      npcRodTip.rotation.x = 0.06;
      npcRodTip.castShadow = false;
      npcRodTip.userData.obstacle = false;
      npcRodRoot.add(npcRodTip);
      clubGroup.add(npcRodRoot);

      const npcBobber = new THREE.Mesh(getBobberGeometry(), npcRodMat);
      npcBobber.name = `FishingClubNpcBobber_${cornerSpec.id}`;
      npcBobber.scale.setScalar(0.75);
      npcBobber.position.set(bx + (isEast ? -0.45 : 0.45), baseWaterY - bankY, 15.8);
      npcBobber.castShadow = false;
      npcBobber.userData.obstacle = false;
      npcBobber.userData.skipAnimeOutline = true;
      clubGroup.add(npcBobber);

      const npcLinePos = new Float32Array(3 * 9);
      const npcLineGeo = new THREE.BufferGeometry();
      npcLineGeo.setAttribute('position', new THREE.BufferAttribute(npcLinePos, 3));
      const npcLine = new THREE.Line(npcLineGeo, npcLineMat);
      npcLine.name = `FishingClubNpcLine_${cornerSpec.id}`;
      npcLine.frustumCulled = false;
      npcLine.userData.obstacle = false;
      npcLine.userData.skipAnimeOutline = true;
      clubGroup.add(npcLine);
      npcLinesToDispose.push(npcLineGeo);

      ambientNpcs.push({
        isAngler: true,
        avatar: npcAvatar,
        rodRoot: npcRodRoot,
        rodTip: npcRodTip,
        bobber: npcBobber,
        line: npcLine,
        lineGeo: npcLineGeo,
        baseBobberY: baseWaterY - bankY,
        phaseOff: idx * 2.3 + 0.6,
        bx,
      });
    } catch (err) {
      console.warn('[LiujiangFishingSystem] ambient angler NPC skipped:', err);
    }
  });

  // 初始化驻场坐姿 NPC 静态坐姿与双臂握竿 IK
  const _npcGripL = new THREE.Vector3();
  const _npcGripR = new THREE.Vector3();
  const _npcTipLocal = new THREE.Vector3(0, 0, 1.28);
  const _npcTipPos = new THREE.Vector3();
  clubGroup.updateMatrixWorld(true);

  function poseAmbientAngler(npc, clock) {
    const rig = npc.avatar?.userData?.rig;
    if (!rig) return;
    const sway = Math.sin(clock * 1.6 + npc.phaseOff) * 0.022;
    if (rig.hips) {
      rig.hips.position.set(0, Math.max(0.50, (rig.HIP_Y || 0.90) - 0.31), -0.02);
      rig.hips.rotation.set(0, 0, 0);
    }
    rig.legL?.hip?.rotation?.set(-1.38, 0.08, 0.04);
    rig.legL?.knee?.rotation?.set(1.42, 0, 0);
    rig.legR?.hip?.rotation?.set(-1.38, -0.08, -0.04);
    rig.legR?.knee?.rotation?.set(1.42, 0, 0);
    rig.spine?.rotation?.set(0.08 + sway * 0.5, 0, 0);
    rig.chest?.rotation?.set(0.02, 0, 0);
    rig.head?.rotation?.set(0.10 + sway, Math.sin(clock * 0.5 + npc.phaseOff) * 0.12, 0);

    npc.rodRoot.rotation.x = -0.34 + sway * 1.4;
    npc.rodRoot.updateMatrixWorld(true);
    _npcGripR.set(0, 0, 0.14).applyMatrix4(npc.rodRoot.matrixWorld);
    _npcGripL.set(0.03, -0.04, 0.36).applyMatrix4(npc.rodRoot.matrixWorld);
    npc.avatar.userData?.solveArmGrips?.(_npcGripL, _npcGripR, {
      allowTorsoReach: false,
      poleOut: 0.48,
      poleBack: 0.36,
    });

    // 浮漂轻颤 + 细鱼线精确贴合竿梢
    const bobY = npc.baseBobberY + Math.sin(clock * 3.1 + npc.phaseOff) * 0.045;
    npc.bobber.position.y = bobY;
    _npcTipPos.copy(_npcTipLocal).applyMatrix4((npc.rodTip || npc.rodRoot).matrixWorld);
    clubGroup.worldToLocal(_npcTipPos);
    const arr = npc.lineGeo.attributes.position.array;
    const bx = npc.bobber.position.x;
    const by = bobY + 0.08;
    const bz = npc.bobber.position.z;
    const mx = (_npcTipPos.x + bx) * 0.5;
    const my = (_npcTipPos.y + by) * 0.5 - 0.45;
    const mz = (_npcTipPos.z + bz) * 0.5;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const omt = 1 - t;
      arr[i * 3] = omt * omt * _npcTipPos.x + 2 * omt * t * mx + t * t * bx;
      arr[i * 3 + 1] = omt * omt * _npcTipPos.y + 2 * omt * t * my + t * t * by;
      arr[i * 3 + 2] = omt * omt * _npcTipPos.z + 2 * omt * t * mz + t * t * bz;
    }
    npc.lineGeo.attributes.position.needsUpdate = true;
  }

  for (const npc of ambientNpcs) {
    if (npc.isAngler) poseAmbientAngler(npc, 0);
  }

  // 注册整座俱乐部实心网格到 MeshObstacleGrid
  clubGroup.updateMatrixWorld(true);
  obstacleGrid?.addDynamicSource?.('fishing-club', clubGroup);
  dynamicObstacleSourceIds.push('fishing-club');

  // ---------- 4. 自定义亲水栈桥/跨栏过桥/大平台物理表面提供者（100% 碰撞契约合规） ----------
  const _surfLocal = { lx: 0, lz: 0 };

  const clubSurfaceProvider = {
    sampleSurface(x, z, _refY, _opts) {
      worldToClubLocal(x, z, _surfLocal);
      const { lx, lz } = _surfLocal;
      if (Math.abs(lx - DECK_CENTER) > DECK_HALF + 1 || lz < -5.8 || lz > 12.2) return null;

      // Zone A: 陆侧上行踏步 (lz ∈ [-5.35, -2.0], |lx| <= 1.96)
      if (Math.abs(lx) <= 1.96 && lz >= -5.35 && lz <= -2.0) {
        const t = THREE.MathUtils.clamp((lz - -5.2) / (-2.0 - -5.2), 0, 1);
        return {
          y: THREE.MathUtils.lerp(rampStartY, bridgeTopY, t),
          surfaceType: 'dry_wood',
          surfaceName: 'FishingClub_EntryStairs',
          overrideWater: true,
          inWaterBlocked: false,
          forceOverride: true,
        };
      }

      // Zone B: 跨栏观江过桥平层 (lz ∈ [-2.0, +1.4], |lx| <= 1.96)
      if (Math.abs(lx) <= 1.96 && lz > -2.0 && lz <= 1.4) {
        return {
          y: bridgeTopY,
          surfaceType: 'dry_wood',
          surfaceName: 'FishingClub_OverpassBridge',
          overrideWater: true,
          inWaterBlocked: false,
          forceOverride: true,
        };
      }

      // Zone C: 临江大踏步下行至亲水甲板 (lz ∈ [+1.4, +6.42], |lx| <= 1.96)
      if (Math.abs(lx) <= 1.96 && lz > 1.4 && lz <= 6.42) {
        const t = THREE.MathUtils.clamp((lz - 1.4) / (6.4 - 1.4), 0, 1);
        return {
          y: THREE.MathUtils.lerp(bridgeTopY, pierDeckY, t),
          surfaceType: 'dry_wood',
          surfaceName: 'FishingClub_WatersideStairs',
          overrideWater: true,
          inWaterBlocked: false,
          forceOverride: true,
        };
      }

      // Zone D: 三个钓区共用的亲水平台
      if (Math.abs(lx - DECK_CENTER) <= DECK_HALF + 0.05 && lz >= 6.32 && lz <= 11.48) {
        return {
          y: pierDeckY,
          surfaceType: 'dry_wood',
          surfaceName: 'FishingClub_MainPierDeck',
          overrideWater: true,
          inWaterBlocked: false,
          forceOverride: true,
        };
      }

      return null;
    },

    resolveHorizontal(x, refY, z, radius = 0.35, isVehicle = false) {
      worldToClubLocal(x, z, _surfLocal);
      const { lx, lz } = _surfLocal;
      if (Math.abs(lx - DECK_CENTER) > DECK_HALF + 1.6 || lz < -6.2 || lz > 13.0) return null;

      const pad = Math.min(0.45, Math.max(0.22, Number(radius) || 0.35));

      // 阻止车辆驶上人行亲水钓场栈桥（保持车辆停放于宽阔滨江广场）
      if (isVehicle && lz > -5.65 && lz < 12.2 && Math.abs(lx) < 2.8) {
        const pushLz = -5.70;
        const wx = CLUB_ANCHOR_X + lx * CLUB_COS + pushLz * CLUB_SIN;
        const wz = CLUB_ANCHOR_Z - lx * CLUB_SIN + pushLz * CLUB_COS;
        return {
          x: wx,
          z: wz,
          blocked: true,
          hitGuardrail: true,
          normalX: -CLUB_SIN,
          normalZ: -CLUB_COS,
        };
      }

      // 位于跨栏栈桥/踏步上时，平滑夹紧两侧栏杆内侧
      const onBridgeStairs =
        lz >= -5.05 &&
        lz <= 6.32 &&
        Math.abs(lx) <= 2.35 &&
        (!Number.isFinite(refY) || lz > 0.25 || refY >= rampStartY + 0.10 || Math.abs(lx) <= 1.92);
      if (onBridgeStairs) {
        const maxSide = 1.84 - pad;
        if (lx < -maxSide) {
          const wx = CLUB_ANCHOR_X + -maxSide * CLUB_COS + lz * CLUB_SIN;
          const wz = CLUB_ANCHOR_Z - -maxSide * CLUB_SIN + lz * CLUB_COS;
          return { x: wx, z: wz, blocked: true, hitGuardrail: true, normalX: CLUB_COS, normalZ: -CLUB_SIN };
        }
        if (lx > maxSide) {
          const wx = CLUB_ANCHOR_X + maxSide * CLUB_COS + lz * CLUB_SIN;
          const wz = CLUB_ANCHOR_Z - maxSide * CLUB_SIN + lz * CLUB_COS;
          return { x: wx, z: wz, blocked: true, hitGuardrail: true, normalX: -CLUB_COS, normalZ: CLUB_SIN };
        }
        return null;
      }

      // 位于亲水主甲板上时，防落水边缘与左右/后侧护栏平滑贴边滑动（确保水岸周界探针稳落甲板内）
      if (lz >= 6.18 && lz <= 12.4 && Math.abs(lx - DECK_CENTER) <= DECK_HALF + 1 && (!Number.isFinite(refY) || refY <= pierDeckY + 1.6)) {
        let clampedLx = lx;
        let clampedLz = lz;
        let blocked = false;
        let nx = 0;
        let nz = 0;

        const minX = DECK_CENTER - DECK_HALF + 0.15 + pad;
        const maxX = DECK_CENTER + DECK_HALF - 0.15 - pad;
        const maxZ = 11.28 - pad;
        const rearZ = 6.55 + pad;

        if (clampedLx < minX) {
          clampedLx = minX;
          blocked = true;
          nx += CLUB_COS;
          nz += -CLUB_SIN;
        } else if (clampedLx > maxX) {
          clampedLx = maxX;
          blocked = true;
          nx += -CLUB_COS;
          nz += CLUB_SIN;
        }
        if (clampedLz > maxZ) {
          clampedLz = maxZ;
          blocked = true;
          nx += -CLUB_SIN;
          nz += -CLUB_COS;
        } else if (clampedLz < rearZ && Math.abs(clampedLx) > 1.72) {
          clampedLz = rearZ;
          blocked = true;
          nx += CLUB_SIN;
          nz += CLUB_COS;
        }

        if (blocked) {
          const nLen = Math.hypot(nx, nz) || 1;
          const wx = CLUB_ANCHOR_X + clampedLx * CLUB_COS + clampedLz * CLUB_SIN;
          const wz = CLUB_ANCHOR_Z - clampedLx * CLUB_SIN + clampedLz * CLUB_COS;
          return {
            x: wx,
            z: wz,
            blocked: true,
            hitGuardrail: true,
            normalX: nx / nLen,
            normalZ: nz / nLen,
          };
        }
      }

      return null;
    },
  };

  collision?.registerCustomSurfaceProvider?.('liujiang-fishing-club', clubSurfaceProvider);
  registeredProviderIds.push('liujiang-fishing-club');

  // 解析实时俱乐部入口/服务台坐标
  const entranceWorldPos = clubLocalToWorld(-2.2, -10.2, rampStartY);
  entranceWorldPos.y = sampleDryGroundY(entranceWorldPos.x, entranceWorldPos.z, rampStartY);
  const receptionInteractPos = clubLocalToWorld(-4.6, -8.85, rampStartY);
  receptionInteractPos.y = sampleDryGroundY(receptionInteractPos.x, receptionInteractPos.z, rampStartY);
  const entrancePortalPos = clubLocalToWorld(0, -6.4, rampStartY);

  const resolvedSpots = [
    {
      ...FISHING_SPOTS[0],
      resolvedX: entranceWorldPos.x,
      resolvedY: entranceWorldPos.y,
      resolvedZ: entranceWorldPos.z,
      entrancePos: {
        x: entranceWorldPos.x,
        y: entranceWorldPos.y,
        z: entranceWorldPos.z,
        yaw: CLUB_YAW,
      },
      facingYaw: CLUB_YAW,
      faceWaterYaw: CLUB_YAW,
      bays: clubBays,
      group: clubGroup,
    },
  ];

  // ---------- 4B. 构建 4 座新增实景岸线免费公共亲水钓台（每座 6 席，共 +24 席，0 动态光源，全套碰撞契约） ----------
  const freeSignGeo = markShared(new THREE.PlaneGeometry(3.24, 0.84));
  const allResolvedBays = [...clubBays];

  for (let sIdx = 0; sIdx < FREE_PIER_CONFIGS.length; sIdx++) {
    const cfg = FREE_PIER_CONFIGS[sIdx];
    const ax = cfg.anchor.x;
    const az = cfg.anchor.z;
    const siteBankY = cfg.anchor.y;
    const yaw = cfg.yaw;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    const siteLocalToWorld = (lx, lz, wy = siteBankY, out = null) => {
      const wx = ax + lx * cosY + lz * sinY;
      const wz = az - lx * sinY + lz * cosY;
      if (out) return out.set(wx, wy, wz);
      return new THREE.Vector3(wx, wy, wz);
    };

    const worldToSiteLocal = (wx, wz, out) => {
      const dx = wx - ax;
      const dz = wz - az;
      out.lx = dx * cosY - dz * sinY;
      out.lz = dx * sinY + dz * cosY;
      return out;
    };

    const siteRampStartW = siteLocalToWorld(0, -4.9, siteBankY);
    const siteRampStartY = sampleDryGroundY(siteRampStartW.x, siteRampStartW.z, siteBankY);
    const siteRampStartRelY = Number((siteRampStartY - siteBankY).toFixed(3));
    const siteBridgeTopY = Number(Math.max(siteRampStartY + 1.38, -0.54).toFixed(2));
    const siteBridgeRelY = Number((siteBridgeTopY - siteBankY).toFixed(3));
    const sitePierRelY = Number((pierDeckY - siteBankY).toFixed(3));

    const siteGroup = new THREE.Group();
    siteGroup.name = `LiujiangFishingSite_${cfg.themeKey}`;
    siteGroup.position.set(ax, siteBankY, az);
    siteGroup.rotation.y = yaw;
    sites.add(siteGroup);

    const siteGeos = buildFreePierArchitectureGeometries(cfg, siteRampStartRelY, siteBridgeRelY, sitePierRelY);

    // 1) 实心主结构（桩基/梁腹/门头柱/灯柱，obstacle = true）
    const siteSolidStructureMesh = new THREE.Mesh(siteGeos.solidGeo, clubPbrMat);
    siteSolidStructureMesh.name = `FishingSiteSolid_${cfg.themeKey}`;
    siteSolidStructureMesh.castShadow = false;
    siteSolidStructureMesh.receiveShadow = true;
    siteSolidStructureMesh.userData.obstacle = true;
    siteGroup.add(siteSolidStructureMesh);

    // 2) 栈桥与平台侧后护栏（obstacle = true, isThinBarrier = true）
    const siteGuardrailMesh = new THREE.Mesh(siteGeos.guardrailGeo, clubPbrMat);
    siteGuardrailMesh.name = `FishingSiteGuardrails_${cfg.themeKey}`;
    siteGuardrailMesh.castShadow = false;
    siteGuardrailMesh.receiveShadow = true;
    siteGuardrailMesh.userData.obstacle = true;
    siteGuardrailMesh.userData.isThinBarrier = true;
    siteGroup.add(siteGuardrailMesh);

    // 3) 6 席钓椅/钓箱/炮台/鱼护/低灯柱（obstacle = true, isThinBarrier = true）
    const siteBayFurnitureMesh = new THREE.Mesh(siteGeos.furnitureGeo, clubPbrMat);
    siteBayFurnitureMesh.name = `FishingSiteFurniture_${cfg.themeKey}`;
    siteBayFurnitureMesh.castShadow = false;
    siteBayFurnitureMesh.receiveShadow = true;
    siteBayFurnitureMesh.userData.obstacle = true;
    siteBayFurnitureMesh.userData.isThinBarrier = true;
    siteGroup.add(siteBayFurnitureMesh);

    // 4) 可行走踏步/跨栏过桥/亲水主木台甲板（walkable = true, obstacle = false）
    const siteWalkableDeckMesh = new THREE.Mesh(siteGeos.walkableGeo, clubDeckMat);
    siteWalkableDeckMesh.name = `FishingSiteWalkableDeck_${cfg.themeKey}`;
    siteWalkableDeckMesh.castShadow = false;
    siteWalkableDeckMesh.receiveShadow = true;
    siteWalkableDeckMesh.userData.walkable = true;
    siteWalkableDeckMesh.userData.obstacle = false;
    siteGroup.add(siteWalkableDeckMesh);

    // 5) 门头横梁与飞檐挑棚（纯头顶结构，obstacle = false）
    const siteOverheadCanopyMesh = new THREE.Mesh(siteGeos.canopyGeo, clubPbrMat);
    siteOverheadCanopyMesh.name = `FishingSiteOverheadCanopy_${cfg.themeKey}`;
    siteOverheadCanopyMesh.castShadow = false;
    siteOverheadCanopyMesh.receiveShadow = false;
    siteOverheadCanopyMesh.userData.obstacle = false;
    siteGroup.add(siteOverheadCanopyMesh);

    // 6) 自发光灯笼/阶梯灯条/水线氛围灯带（0 动态光源，obstacle = false）
    const siteAccentGlowMesh = new THREE.Mesh(siteGeos.glowGeo, clubGlowMat);
    siteAccentGlowMesh.name = `FishingSiteAccentGlow_${cfg.themeKey}`;
    siteAccentGlowMesh.castShadow = false;
    siteAccentGlowMesh.receiveShadow = false;
    siteAccentGlowMesh.userData.obstacle = false;
    siteAccentGlowMesh.userData.skipAnimeOutline = true;
    siteGroup.add(siteAccentGlowMesh);

    // 双面门头招牌（正面朝陆 -Z，背面朝江 +Z，0 黑板）
    const siteSignFrontMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: getFreePierSignTexture(cfg, false) || null,
    });
    ownedSignMats.push(siteSignFrontMat);
    const siteSignFrontMesh = new THREE.Mesh(freeSignGeo, siteSignFrontMat);
    siteSignFrontMesh.name = `FishingSiteSignFront_${cfg.themeKey}`;
    siteSignFrontMesh.position.set(0, siteRampStartRelY + 2.94, -5.23);
    siteSignFrontMesh.rotation.y = Math.PI;
    siteSignFrontMesh.castShadow = false;
    siteSignFrontMesh.userData.obstacle = false;
    siteGroup.add(siteSignFrontMesh);

    const siteSignBackMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: getFreePierSignTexture(cfg, true) || null,
    });
    ownedSignMats.push(siteSignBackMat);
    const siteSignBackMesh = new THREE.Mesh(freeSignGeo, siteSignBackMat);
    siteSignBackMesh.name = `FishingSiteSignBack_${cfg.themeKey}`;
    siteSignBackMesh.position.set(0, siteRampStartRelY + 2.94, -5.07);
    siteSignBackMesh.rotation.y = 0;
    siteSignBackMesh.castShadow = false;
    siteSignBackMesh.userData.obstacle = false;
    siteGroup.add(siteSignBackMesh);

    // 注册门头柱 & 4 根后缘灯柱 Dynamic Circle + 两侧/后缘护栏 Dynamic OBB（100% 碰撞契约合规）
    for (const [subId, lx, lz, r, yBase, h] of [
      ['arch-w', -1.92, -5.15, 0.24, siteRampStartY, 3.4],
      ['arch-e', 1.92, -5.15, 0.24, siteRampStartY, 3.4],
      ['lamp-1', -7.12, 6.12, 0.22, pierDeckY, 2.7],
      ['lamp-2', -2.35, 6.12, 0.22, pierDeckY, 2.7],
      ['lamp-3', 2.35, 6.12, 0.22, pierDeckY, 2.7],
      ['lamp-4', 7.12, 6.12, 0.22, pierDeckY, 2.7],
    ]) {
      const cid = `fishing-site-${cfg.themeKey}-${subId}`;
      const wp = siteLocalToWorld(lx, lz, yBase);
      collision?.setDynamicCircle?.(cid, {
        cx: wp.x,
        cz: wp.z,
        r,
        yMin: yBase - 0.1,
        yMax: yBase + h,
        tag: `fishing-${cfg.themeKey}`,
      });
      dynamicCircleIds.push(cid);
    }

    for (const [subId, lx, lz, halfW, halfL] of [
      ['rail-w', -7.52, 8.18, 0.12, 2.32],
      ['rail-e', 7.52, 8.18, 0.12, 2.32],
      ['rail-back-w', -4.59, 5.88, 2.93, 0.12],
      ['rail-back-e', 4.59, 5.88, 2.93, 0.12],
    ]) {
      const oid = `fishing-site-${cfg.themeKey}-${subId}`;
      const wp = siteLocalToWorld(lx, lz, pierDeckY);
      collision?.setDynamicOBB?.(oid, {
        cx: wp.x,
        cz: wp.z,
        halfW,
        halfL,
        yaw,
        yMin: pierDeckY - 0.08,
        yMax: pierDeckY + 1.04,
        tag: `fishing-${cfg.themeKey}`,
      });
      dynamicObbIds.push(oid);
    }

    // 解析该钓台 6 席免费钓位（01–06）
    const siteBays = FREE_PIER_BAY_LX.map((bx, bIdx) => {
      const bayNo = String(bIdx + 1).padStart(2, '0');
      const seatWorld = siteLocalToWorld(bx, 9.55, pierDeckY);
      const exitWorld = siteLocalToWorld(bx, 7.85, pierDeckY);
      const approachWorld = siteLocalToWorld(bx, 8.65, pierDeckY);

      let waterWorld = siteLocalToWorld(bx, 18.0, baseWaterY);
      for (const lzTry of [18.0, 19.2, 20.6, 16.8, 22.0]) {
        const cand = siteLocalToWorld(bx, lzTry, baseWaterY);
        if (isRealOpenWater(cand.x, cand.z)) {
          waterWorld = cand;
          break;
        }
      }

      const plaqueMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: getBayPlaqueTexture(bayNo, false, true) || null,
      });
      ownedSignMats.push(plaqueMat);
      const floorPlaque = new THREE.Mesh(bayPlaqueFloorGeo, plaqueMat);
      floorPlaque.name = `FishingSiteFloorPlaque_${cfg.themeKey}_${bayNo}`;
      floorPlaque.position.set(bx, sitePierRelY + 0.016, 8.68);
      floorPlaque.castShadow = false;
      floorPlaque.userData.obstacle = false;
      floorPlaque.userData.skipAnimeOutline = true;
      siteGroup.add(floorPlaque);

      const floorRingMesh = new THREE.Mesh(bayHaloGeo, floorHaloMat);
      floorRingMesh.name = `FishingSiteBayHalo_${cfg.themeKey}_${bayNo}`;
      floorRingMesh.position.set(bx, sitePierRelY + 0.018, 8.84);
      floorRingMesh.castShadow = false;
      floorRingMesh.userData.obstacle = false;
      floorRingMesh.userData.skipAnimeOutline = true;
      siteGroup.add(floorRingMesh);
      floorRingMeshes.push(floorRingMesh);

      const chairCircleId = `fishing-site-${cfg.themeKey}-chair-${bayNo}`;
      const chairCircleDef = {
        cx: seatWorld.x,
        cz: seatWorld.z,
        r: 0.38,
        yMin: pierDeckY - 0.08,
        yMax: pierDeckY + 1.12,
        tag: `fishing-${cfg.themeKey}`,
      };
      collision?.setDynamicCircle?.(chairCircleId, chairCircleDef);
      dynamicCircleIds.push(chairCircleId);

      const tackleWorld = siteLocalToWorld(bx - 0.68, 9.67, pierDeckY);
      const tackleCircleId = `fishing-site-${cfg.themeKey}-tackle-${bayNo}`;
      collision?.setDynamicCircle?.(tackleCircleId, {
        cx: tackleWorld.x,
        cz: tackleWorld.z,
        r: 0.28,
        yMin: pierDeckY - 0.08,
        yMax: pierDeckY + 0.52,
        tag: `fishing-${cfg.themeKey}`,
      });
      dynamicCircleIds.push(tackleCircleId);

      return {
        id: `${cfg.id}-bay-${bayNo}`,
        bayNo,
        label: `${cfg.shortName} · ${bayNo}号钓位`,
        shortBayLabel: `${bayNo}号免费钓位`,
        spotId: cfg.id,
        spotName: cfg.shortName,
        spotFullName: cfg.fullName,
        spotFree: true,
        isWild: false,
        spotBonusShort: cfg.bonusShort,
        lx: bx,
        npcOccupied: false,
        resolvedX: seatWorld.x,
        resolvedY: pierDeckY,
        resolvedZ: seatWorld.z,
        faceWaterYaw: yaw,
        facingYaw: yaw,
        seatWorldPos: seatWorld,
        standExitPos: exitWorld,
        approachWorldPos: approachWorld,
        waterX: waterWorld.x,
        waterY: baseWaterY,
        waterZ: waterWorld.z,
        chairCircleId,
        chairCircleDef,
        floorRingMesh,
      };
    });

    allResolvedBays.push(...siteBays);

    // 注册该钓台至 MeshObstacleGrid 与自定义表面提供者（sampleSurface + resolveHorizontal）
    siteGroup.updateMatrixWorld(true);
    const dynSourceId = `fishing-site-${cfg.id}`;
    obstacleGrid?.addDynamicSource?.(dynSourceId, siteGroup);
    dynamicObstacleSourceIds.push(dynSourceId);

    const _siteLocal = { lx: 0, lz: 0 };
    const siteSurfaceProvider = {
      sampleSurface(x, z, _refY, _opts) {
        worldToSiteLocal(x, z, _siteLocal);
        const { lx, lz } = _siteLocal;
        if (lx < -8.5 || lx > 8.5 || lz < -5.5 || lz > 11.4) return null;

        // Zone A: 陆侧上行踏步 (lz ∈ [-5.05, -1.9], |lx| <= 1.72)
        if (Math.abs(lx) <= 1.72 && lz >= -5.05 && lz <= -1.9) {
          const t = THREE.MathUtils.clamp((lz - -4.9) / (-1.9 - -4.9), 0, 1);
          return {
            y: THREE.MathUtils.lerp(siteRampStartY, siteBridgeTopY, t),
            surfaceType: 'dry_wood',
            surfaceName: `FishingSite_${cfg.themeKey}_EntryStairs`,
            overrideWater: true,
            inWaterBlocked: false,
            forceOverride: true,
          };
        }

        // Zone B: 跨栏观江过桥平层 (lz ∈ [-1.9, +1.5], |lx| <= 1.72)
        if (Math.abs(lx) <= 1.72 && lz > -1.9 && lz <= 1.5) {
          return {
            y: siteBridgeTopY,
            surfaceType: 'dry_wood',
            surfaceName: `FishingSite_${cfg.themeKey}_OverpassBridge`,
            overrideWater: true,
            inWaterBlocked: false,
            forceOverride: true,
          };
        }

        // Zone C: 临江大踏步下行至亲水甲板 (lz ∈ [+1.5, +5.82], |lx| <= 1.72)
        if (Math.abs(lx) <= 1.72 && lz > 1.5 && lz <= 5.82) {
          const t = THREE.MathUtils.clamp((lz - 1.5) / (5.8 - 1.5), 0, 1);
          return {
            y: THREE.MathUtils.lerp(siteBridgeTopY, pierDeckY, t),
            surfaceType: 'dry_wood',
            surfaceName: `FishingSite_${cfg.themeKey}_WatersideStairs`,
            overrideWater: true,
            inWaterBlocked: false,
            forceOverride: true,
          };
        }

        // Zone D: 15.2m 悬挑亲水主钓台甲板 (lx ∈ [-7.65, +7.65], lz ∈ [+5.72, +10.68])
        if (lx >= -7.65 && lx <= 7.65 && lz >= 5.72 && lz <= 10.68) {
          return {
            y: pierDeckY,
            surfaceType: 'dry_wood',
            surfaceName: `FishingSite_${cfg.themeKey}_MainDeck`,
            overrideWater: true,
            inWaterBlocked: false,
            forceOverride: true,
          };
        }

        return null;
      },

      resolveHorizontal(x, refY, z, radius = 0.35, isVehicle = false) {
        worldToSiteLocal(x, z, _siteLocal);
        const { lx, lz } = _siteLocal;
        if (lx < -9.2 || lx > 9.2 || lz < -5.8 || lz > 12.2) return null;

        const pad = Math.min(0.45, Math.max(0.22, Number(radius) || 0.35));

        if (isVehicle && lz > -5.35 && lz < 11.4 && Math.abs(lx) < 2.5) {
          const pushLz = -5.42;
          return {
            x: ax + lx * cosY + pushLz * sinY,
            z: az - lx * sinY + pushLz * cosY,
            blocked: true,
            hitGuardrail: true,
            normalX: -sinY,
            normalZ: -cosY,
          };
        }

        const onStairs =
          lz >= -4.85 &&
          lz <= 5.72 &&
          Math.abs(lx) <= 2.15 &&
          (!Number.isFinite(refY) || lz > 0.25 || refY >= siteRampStartY + 0.10 || Math.abs(lx) <= 1.68);
        if (onStairs) {
          const maxSide = 1.60 - pad;
          if (lx < -maxSide) {
            return {
              x: ax + -maxSide * cosY + lz * sinY,
              z: az - -maxSide * sinY + lz * cosY,
              blocked: true,
              hitGuardrail: true,
              normalX: cosY,
              normalZ: -sinY,
            };
          }
          if (lx > maxSide) {
            return {
              x: ax + maxSide * cosY + lz * sinY,
              z: az - maxSide * sinY + lz * cosY,
              blocked: true,
              hitGuardrail: true,
              normalX: -cosY,
              normalZ: sinY,
            };
          }
          return null;
        }

        if (lz >= 5.60 && lz <= 11.6 && lx >= -8.5 && lx <= 8.5 && (!Number.isFinite(refY) || refY <= pierDeckY + 1.6)) {
          let clampedLx = lx;
          let clampedLz = lz;
          let blocked = false;
          let nx = 0;
          let nz = 0;

          const minX = -7.45 + pad;
          const maxX = 7.45 - pad;
          const maxZ = 10.48 - pad;
          const rearZ = 5.95 + pad;

          if (clampedLx < minX) {
            clampedLx = minX;
            blocked = true;
            nx += cosY;
            nz += -sinY;
          } else if (clampedLx > maxX) {
            clampedLx = maxX;
            blocked = true;
            nx += -cosY;
            nz += sinY;
          }
          if (clampedLz > maxZ) {
            clampedLz = maxZ;
            blocked = true;
            nx += -sinY;
            nz += -cosY;
          } else if (clampedLz < rearZ && Math.abs(clampedLx) > 1.50) {
            clampedLz = rearZ;
            blocked = true;
            nx += sinY;
            nz += cosY;
          }

          if (blocked) {
            const nLen = Math.hypot(nx, nz) || 1;
            return {
              x: ax + clampedLx * cosY + clampedLz * sinY,
              z: az - clampedLx * sinY + clampedLz * cosY,
              blocked: true,
              hitGuardrail: true,
              normalX: nx / nLen,
              normalZ: nz / nLen,
            };
          }
        }

        return null;
      },
    };

    const providerId = `liujiang-fishing-${cfg.id}`;
    collision?.registerCustomSurfaceProvider?.(providerId, siteSurfaceProvider);
    registeredProviderIds.push(providerId);

    const siteEntranceWorld = siteLocalToWorld(0, -6.6, siteRampStartY);
    siteEntranceWorld.y = sampleDryGroundY(siteEntranceWorld.x, siteEntranceWorld.z, siteRampStartY);
    const spotMeta = FISHING_SPOTS[sIdx + 1] || {};
    resolvedSpots.push({
      ...spotMeta,
      resolvedX: siteEntranceWorld.x,
      resolvedY: siteEntranceWorld.y,
      resolvedZ: siteEntranceWorld.z,
      entrancePos: {
        x: siteEntranceWorld.x,
        y: siteEntranceWorld.y,
        z: siteEntranceWorld.z,
        yaw,
      },
      facingYaw: yaw,
      faceWaterYaw: yaw,
      bays: siteBays,
      group: siteGroup,
    });
  }

  const openBays = allResolvedBays.filter((b) => !b.npcOccupied);

  // 随地亲水野钓便携折叠马扎 + 小鱼桶（仅野钓入座期间展开）
  const portableStoolMesh = new THREE.Mesh(getPortableStoolGeometry(), clubPbrMat);
  portableStoolMesh.name = 'LiujiangPortableWildStool';
  portableStoolMesh.visible = false;
  portableStoolMesh.castShadow = false;
  portableStoolMesh.receiveShadow = true;
  portableStoolMesh.userData.obstacle = false;
  group.add(portableStoolMesh);

  // ---------- 5. 玩家 3D 垂钓动态视觉件（双节柔韧钓竿 + 浮漂 + VIP 诱饵光环 + 鱼线 + 涟漪水花） ----------
  const rodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.28,
  });
  let currentRodMeshLevel = 1;
  const initRodGeos = getFishingRodGeometries(1);
  const rodGroup = new THREE.Group();
  rodGroup.name = 'LiujiangFishingRodGroup';
  rodGroup.visible = false;
  rodGroup.rotation.order = 'YXZ';
  rodGroup.userData.obstacle = false;

  const rodLowerMesh = new THREE.Mesh(initRodGeos.lowerGeo, rodMat);
  rodLowerMesh.name = 'LiujiangFishingRodLower';
  rodLowerMesh.castShadow = false;
  rodLowerMesh.receiveShadow = false;
  rodLowerMesh.userData.obstacle = false;
  rodLowerMesh.userData.skipAnimeOutline = true;
  rodGroup.add(rodLowerMesh);

  const rodTipPivot = new THREE.Group();
  rodTipPivot.name = 'LiujiangFishingRodTipPivot';
  rodTipPivot.position.set(0, 0.02, 1.62);
  rodGroup.add(rodTipPivot);

  const rodTipMesh = new THREE.Mesh(initRodGeos.tipGeo, rodMat);
  rodTipMesh.name = 'LiujiangFishingRodTip';
  rodTipMesh.castShadow = false;
  rodTipMesh.receiveShadow = false;
  rodTipMesh.userData.obstacle = false;
  rodTipMesh.userData.skipAnimeOutline = true;
  rodTipPivot.add(rodTipMesh);
  group.add(rodGroup);

  const bobberMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.30,
    metalness: 0.08,
  });
  const bobberMesh = new THREE.Mesh(getBobberGeometry(), bobberMat);
  bobberMesh.name = 'LiujiangFishingBobber';
  bobberMesh.visible = false;
  bobberMesh.castShadow = false;
  bobberMesh.receiveShadow = false;
  bobberMesh.userData.obstacle = false;
  bobberMesh.userData.skipAnimeOutline = true;
  group.add(bobberMesh);

  // VIP 高级诱饵水面微光环（仅 VIP 日卡激活且浮漂入水时显示，0 动态光源）
  const vipBaitRingGeo = markShared(new THREE.RingGeometry(0.26, 0.42, 24).rotateX(-Math.PI / 2));
  const vipBaitRingMat = new THREE.MeshBasicMaterial({
    color: 0xccf73a,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const vipBaitRingMesh = new THREE.Mesh(vipBaitRingGeo, vipBaitRingMat);
  vipBaitRingMesh.name = 'LiujiangFishingVipBaitHalo';
  vipBaitRingMesh.visible = false;
  vipBaitRingMesh.castShadow = false;
  vipBaitRingMesh.userData.obstacle = false; // collision-allow-passthrough: vip bait water halo
  vipBaitRingMesh.userData.skipAnimeOutline = true;
  group.add(vipBaitRingMesh);

  // 便携声呐探鱼器：鱼王潮汐热点江面波纹环（仅拥有声呐后显示，0 动态光源）
  const sonarRingGeo = markShared(new THREE.RingGeometry(1.65, 2.25, 28).rotateX(-Math.PI / 2));
  const sonarRingMat = new THREE.MeshBasicMaterial({
    color: 0x38f2d8,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sonarHotspotRingMesh = new THREE.Mesh(sonarRingGeo, sonarRingMat);
  sonarHotspotRingMesh.name = 'LiujiangSonarBossHotspotRing';
  sonarHotspotRingMesh.visible = false;
  sonarHotspotRingMesh.castShadow = false;
  sonarHotspotRingMesh.userData.obstacle = false; // collision-allow-passthrough: sonar boss hotspot ring
  sonarHotspotRingMesh.userData.skipAnimeOutline = true;
  group.add(sonarHotspotRingMesh);

  const LINE_SEGMENTS = 16;
  const linePositions = new Float32Array((LINE_SEGMENTS + 1) * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xeaf6ff,
    transparent: true,
    opacity: 0.92,
  });
  const lineMesh = new THREE.Line(lineGeo, lineMat);
  lineMesh.name = 'LiujiangFishingLine';
  lineMesh.visible = false;
  lineMesh.frustumCulled = false;
  lineMesh.userData.obstacle = false;
  lineMesh.userData.skipAnimeOutline = true;
  group.add(lineMesh);

  // ExquisiteFishFactory 3D 活鱼/精品盲盒展示容器
  let activeShowcaseActor = null;
  function clearShowcaseActor() {
    if (!activeShowcaseActor) return;
    try {
      if (activeShowcaseActor.group?.parent) {
        activeShowcaseActor.group.parent.remove(activeShowcaseActor.group);
      }
      activeShowcaseActor.dispose?.();
    } catch (err) {
      console.warn('[LiujiangFishingSystem] showcase dispose warning:', err);
    }
    activeShowcaseActor = null;
  }

  function spawnShowcaseActor(item) {
    clearShowcaseActor();
    const sc =
      item.rarity === 'boss' ? 1.24 : item.rarity === 'rare' ? 1.08 : item.rarity === 'curio' ? 1.06 : 0.98;
    const actor = createExquisiteCatchActor(item, { mode: 'showcase', scale: sc });
    if (actor?.group) {
      actor.group.name = `LiujiangFishingShowcase_${item.id}`;
      actor.group.rotation.order = 'YXZ';
      actor.group.userData.obstacle = false;
      actor.group.traverse?.((o) => {
        if (o?.userData) o.userData.obstacle = false;
        if (o?.isMesh) o.castShadow = false;
      });
      group.add(actor.group);
      activeShowcaseActor = actor;
      heldScale = actor.group.scale.x;
    }
    return activeShowcaseActor;
  }

  const liftStart = new THREE.Vector3();
  let breakTick = 0, swimYaw = 0, breakYaw = 0, liftScale = 1, heldScale = 1;
  function showHookedFish(dt, previous) {
    const actor = activeShowcaseActor;
    if (!actor?.group || !fight) return;
    const mesh = actor.group;
    if (fight.state !== previous) {
      breakTick = fight.tick;
      if (fight.state === 'run' || fight.state === 'dive') {
        spawnSplash(_bobberPos.x, waterTarget.y, _bobberPos.z, 8, 2.5 + fight.power);
      }
    }
    const time = (fight.tick - breakTick) / HZ;
    const diving = fight.state === 'dive';
    const burst = fight.state === 'run';
    const tired = fight.state === 'rest';
    const effort = burst || diving;
    const turn = fight.dir || (fight.flow >= .5 ? 1 : -1);
    const yaw = (turn > 0 ? Math.PI : 0) + .16 * Math.sin(phaseTimer * 4);
    swimYaw += (yaw - swimYaw) * (1 - Math.exp(-dt * (effort ? 11 : 6)));
    const scale = heldScale * (.70 + .32 * fight.size + .15 * fight.power);
    // 冲刺破水用重力抛物线。下潜只留漂尾和水花，回到水面的时刻与力竭提示一致。
    const launch = 2.25 + 1.5 * fight.power;
    const rise = burst ? Math.max(0, time * (launch - 4.9 * time)) : 0;
    const depth = diving ? -.08 - Math.min(.32, time * 1.5, fight.remaining / HZ * .95)
      : tired ? .01 : burst ? -.035 : fight.state === 'warn' ? -.095 : -.045;
    const head = .34 * scale;
    mesh.position.set(_bobberPos.x - Math.cos(castYaw + swimYaw) * head,
      waterTarget.y + depth + rise + Math.sin(phaseTimer * 13) * .032,
      _bobberPos.z + Math.sin(castYaw + swimYaw) * head);
    mesh.scale.setScalar(scale);
    const pitch = rise > 0 ? Math.atan2(launch - time * 9.8, 4.2) : diving ? -.23 : .05;
    mesh.rotation.set(.16 * Math.sin(phaseTimer * 9), castYaw + swimYaw, pitch);
    actor.update(dt,{swimSpeed: effort ? 2.35 : tired ? .56 : 1.25, excited:effort ? 1 : .3, flop:rise > 0 ? .75 : 0});
  }

  // 水面涟漪环 + 水花飞溅 + 举鱼星光 InstancedMesh（0 动态光源）
  const MAX_RIPPLES = 12;
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xe6f8ff,
    transparent: true,
    opacity: 0.74,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rippleMesh = new THREE.InstancedMesh(getRippleRingGeometry(), rippleMat, MAX_RIPPLES);
  rippleMesh.name = 'LiujiangFishingRipples';
  rippleMesh.count = 0;
  rippleMesh.visible = false;
  rippleMesh.castShadow = false;
  rippleMesh.frustumCulled = false;
  rippleMesh.userData.obstacle = false;
  rippleMesh.userData.skipAnimeOutline = true;
  group.add(rippleMesh);

  const MAX_DROPS = 48;
  const dropGeo = new THREE.OctahedronGeometry(0.064, 0);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
  dropMesh.name = 'LiujiangFishingSplashes';
  dropMesh.count = 0;
  dropMesh.visible = false;
  dropMesh.castShadow = false;
  dropMesh.frustumCulled = false;
  dropMesh.userData.obstacle = false;
  dropMesh.userData.skipAnimeOutline = true;
  group.add(dropMesh);

  const ripples = [];
  const drops = [];
  const _dummy = new THREE.Object3D();
  const _tmpColor = new THREE.Color();
  const _tipWorld = new THREE.Vector3();
  const _bobberPos = new THREE.Vector3();
  const _rodTipEndLocal = new THREE.Vector3(0, 0, 1.28);
  const _rodBasePos = new THREE.Vector3();
  const _rodDirWorld = new THREE.Vector3(0, 0, 1);
  const _gripLeftWorld = new THREE.Vector3();
  const _gripRightWorld = new THREE.Vector3();
  const _desiredCamPos = new THREE.Vector3();
  const _desiredCamLook = new THREE.Vector3();
  const _camPosSmooth = new THREE.Vector3();
  const _camLookSmooth = new THREE.Vector3();
  const _holdPos = new THREE.Vector3();

  function spawnRipple(x, y, z, maxScale = 3.2, life = 1.1) {
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({ x, y: y + 0.045, z, age: 0, life, maxScale });
  }

  function spawnSplash(x, y, z, count = 10, power = 2.6, colorHex = 0xdff6ff, gravity = 9.8) {
    for (let i = 0; i < count; i++) {
      if (drops.length >= MAX_DROPS) drops.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.9) * power * 0.65;
      drops.push({
        x,
        y: y + 0.08,
        z,
        vx: Math.cos(ang) * spd,
        vy: power * (0.65 + Math.random() * 0.7),
        vz: Math.sin(ang) * spd,
        gravity,
        age: 0,
        life: 0.48 + Math.random() * 0.34,
        size: 0.75 + Math.random() * 0.65,
        color: colorHex,
      });
    }
  }

  // ---------- 6. 进度与购票入场通票状态（兼容 progressStore 持久化与内存兜底） ----------
  const fallbackState = {
    rodLevel: 1,
    totalCaught: 0,
    catalog: {},
    bestWeightById: {},
    hasSonar: false,
    baits: {},
    activeBaitId: '',
    pass: {
      tierId: '',
      remainingCasts: 0,
      vipUnlimited: false,
      expiresAt: 0,
      purchasedAt: 0,
    },
  };

  function getFishingGearState() {
    if (typeof progressStore?.getFishingGearState === 'function') {
      const g = progressStore.getFishingGearState();
      if (g && typeof g === 'object') {
        return {
          ownedRods: Array.isArray(g.ownedRods) ? [...g.ownedRods] : [],
          activeRodId: typeof g.activeRodId === 'string' ? g.activeRodId : '',
          hasSonar: Boolean(g.hasSonar || progressStore?.isUnlockAllMode?.()),
          baits: { ...(g.baits || {}) },
          activeBaitId: typeof g.activeBaitId === 'string' ? g.activeBaitId : '',
        };
      }
    }
    const prof = progressStore?.getProfile?.();
    const raw = prof?.fishingGear || prof?.fishing?.gear || null;
    if (raw && typeof raw === 'object') {
      return {
        ownedRods: Array.isArray(raw.ownedRods) ? [...raw.ownedRods] : [],
        activeRodId: typeof raw.activeRodId === 'string' ? raw.activeRodId : '',
        hasSonar: Boolean(raw.hasSonar || fallbackState.hasSonar || progressStore?.isUnlockAllMode?.()),
        baits: { ...(fallbackState.baits || {}), ...(raw.baits || {}) },
        activeBaitId:
          typeof raw.activeBaitId === 'string' && raw.activeBaitId
            ? raw.activeBaitId
            : fallbackState.activeBaitId,
      };
    }
    return {
      ownedRods: [],
      activeRodId: '',
      hasSonar: Boolean(fallbackState.hasSonar || progressStore?.isUnlockAllMode?.()),
      baits: { ...fallbackState.baits },
      activeBaitId: fallbackState.activeBaitId,
    };
  }

  function getActiveBaitDef() {
    const gear = getFishingGearState();
    if (!gear.activeBaitId) return null;
    const count = Math.max(0, Math.floor(Number(gear.baits?.[gear.activeBaitId]) || 0));
    if (count <= 0) return null;
    const def = FISHING_BAITS.find((b) => b.id === gear.activeBaitId);
    return def ? { ...def, count } : null;
  }

  function getSonarHotspots() {
    const gear = getFishingGearState();
    const target = sonarTarget(angling.read(),getEnvironmentContext());
    return resolvedSpots.map((sp) => {
      const matchesBoss = sp.id === target.spotId;
      const fish = CATALOG_BY_ID.get(matchesBoss ? target.bossId : sp.free ? sp.bossId : '');
      const sampleBay = sp.bays?.[sp.free ? 2 : 19];
      const wx = Number.isFinite(sampleBay?.waterX) ? sampleBay.waterX : sp.entrancePos?.x ?? sp.resolvedX ?? 0;
      const wz = Number.isFinite(sampleBay?.waterZ) ? sampleBay.waterZ : sp.entrancePos?.z ?? sp.resolvedZ ?? 0;
      return {
        id: `sonar_${sp.id}`,
        spotId: sp.id,
        spotName: sp.shortName || sp.name,
        fullName: sp.fullName || sp.name,
        bossId: fish?.id || '',
        bossName: fish?.name || '',
        isHotNow: matchesBoss,
        bonusLabel: matchesBoss ? target.bonusLabel : `${sp.bonusText || '常驻鱼群'}`,
        x: Number(wx.toFixed(2)),
        y: baseWaterY,
        z: Number(wz.toFixed(2)),
        sonarOwned: gear.hasSonar,
      };
    });
  }

  function getFishingProgress() {
    if (typeof progressStore?.getFishingState === 'function') {
      const st = progressStore.getFishingState();
      if (st && typeof st === 'object') return st;
    }
    const prof = progressStore?.getProfile?.();
    if (prof?.fishing && typeof prof.fishing === 'object') {
      return {
        rodLevel: Math.max(1, Number(prof.fishing.rodLevel) || 1),
        totalCaught: Math.max(0, Number(prof.fishing.totalCaught) || 0),
        catalog: { ...(prof.fishing.catalog || {}) },
        bestWeightById: { ...(prof.fishing.bestWeightById || {}) },
        pass: prof.fishing.pass ? { ...prof.fishing.pass } : { ...fallbackState.pass },
      };
    }
    return {
      rodLevel: fallbackState.rodLevel,
      totalCaught: fallbackState.totalCaught,
      catalog: { ...fallbackState.catalog },
      bestWeightById: { ...fallbackState.bestWeightById },
      pass: { ...fallbackState.pass },
    };
  }

  function getActivePass() {
    if (typeof progressStore?.getFishingPass === 'function') {
      const p = progressStore.getFishingPass();
      if (p && typeof p === 'object') return p;
    }
    const raw = fallbackState.pass;
    const now = Date.now();
    const vipActive = Boolean(raw.vipUnlimited && (!raw.expiresAt || raw.expiresAt > now));
    return {
      tierId: raw.tierId || '',
      remainingCasts: Math.max(0, Math.floor(Number(raw.remainingCasts) || 0)),
      vipUnlimited: vipActive,
      expiresAt: vipActive ? raw.expiresAt : 0,
      purchasedAt: raw.purchasedAt || 0,
      remainingMs: vipActive && raw.expiresAt > now ? raw.expiresAt - now : 0,
      active: vipActive || raw.remainingCasts > 0,
    };
  }

  function formatPassBadgeLabel(pass = getActivePass()) {
    if (pass.vipUnlimited) return 'VIP畅钓 · 爆率+30%';
    if (pass.remainingCasts > 0) return `余 ${pass.remainingCasts} 杆`;
    return '未购票';
  }

  function getActiveRod() {
    const gear = getFishingGearState();
    const prog = getFishingProgress();
    if (gear.activeRodId) {
      const byId = FISHING_RODS.find((r) => r.gearId === gear.activeRodId || r.id === gear.activeRodId);
      if (byId) return byId;
    }
    const lvl = prog.rodLevel;
    return FISHING_RODS.find((r) => r.level === lvl) || FISHING_RODS[0];
  }

  function syncRodMeshGeometry() {
    const rod = getActiveRod();
    if (rod.level !== currentRodMeshLevel) {
      currentRodMeshLevel = rod.level;
      const geos = getFishingRodGeometries(rod.level);
      rodLowerMesh.geometry = geos.lowerGeo;
      rodTipMesh.geometry = geos.tipGeo;
    }
  }

  // ---------- 7. 天气/时段鱼王加成与抽取引擎 ----------
  function getEnvironmentContext() {
    const weatherObj = worldClock?.getWeather?.() || null;
    const isRaining = Boolean(weatherObj?.isRaining || (weatherObj?.rainIntensity || 0) >= 0.25);
    const hours = Number.isFinite(worldClock?.getTimeHours?.()) ? worldClock.getTimeHours() : 15.5;
    const phaseNow =
      worldClock?.getPhase?.() || (hours >= 19.2 || hours < 5.5 ? 'night' : hours >= 16.5 ? 'sunset' : 'day');
    const isNight = phaseNow === 'night' || hours >= 19.2 || hours < 5.5;
    const isDusk = phaseNow === 'sunset' || (hours >= 16.5 && hours < 19.5);
    return { isRaining, isNight, isDusk, hours, phase: phaseNow, weatherLabel: weatherObj?.label || '晴' };
  }

  function getForecastSummary() {
    const env = getEnvironmentContext();
    if (env.isRaining && env.isNight) return '雨夜 · 公共水域黄金巨鲶更活跃';
    if (env.isNight) return '夜间 · 窑埠夜钓珍稀权重 +25%';
    if (env.isDusk) return '黄昏 · 东门和滨江东赤鳞江王鲤更活跃';
    return `当前 ${env.weatherLabel} · 全江 5 座钓台 48 席开放 + 岸边随时免费野钓`;
  }

  function bayRequiresTicket(bay) {
    return Boolean(bay && bay.spotFree === false && !bay.isWild);
  }

  function formatBayPassLabel(bay, pass = getActivePass()) {
    if (!bay || bayRequiresTicket(bay)) {
      return formatPassBadgeLabel(pass);
    }
    if (bay.isYacht) return `游艇深水 · 鱼王+${bay.bossBonusPct || 30}%`;
    if (bay.isWild) return '随地野钓 · 免费';
    return '免费钓台';
  }

  function getCurrentBonusBadge(bay = activeBay) {
    const env = getEnvironmentContext();
    const pass = getActivePass();
    const gear = getFishingGearState();
    const activeBait = getActiveBaitDef();
    const parts = [];
    if (bay?.isYacht) {
      parts.push(`江心游艇深水 鱼王+${bay.bossBonusPct || 30}%`);
    } else if (bay?.spotId === 'yaobu-night-pier' && (env.isNight || env.isDusk)) {
      parts.push('窑埠夜钓珍稀 +25%');
    } else if (bay?.spotId === 'jinshajiao-bay-pier') {
      parts.push('巨物增重 +20%');
    } else if (bay?.spotId === 'dongmen-wild-pier') {
      parts.push('古渡鲫鱼/竹鱼+');
    } else if (bay?.spotId === 'binjiang-east-pier') {
      parts.push('图鉴多样性+');
    }

    if (env.isRaining && env.isNight) parts.push('雨夜巨鲶 ×3');
    else if (env.isNight) parts.push('深夜锦鲤 ×3');
    else if (env.isDusk) parts.push('黄昏王鲤 ×3');

    if (bayRequiresTicket(bay) && pass.vipUnlimited) {
      parts.push('VIP +30%');
    }
    if (gear.hasSonar) {
      parts.push('声呐 +15%');
    }
    if (activeBait) {
      parts.push(`${activeBait.name}(余${activeBait.count})`);
    }
    const luckMult = getGlobalLuckMult();
    if (luckMult > 1.02) {
      parts.push(`好运 ×${luckMult.toFixed(2)}`);
    }
    return parts.join(' · ');
  }

  // ---------- 8. 位置邻近检测（服务台 / 5 座钓台 48 席开放钓位 / 全江随地亲水野钓） ----------
  function isNearStockPanel(p) {
    return p && Math.abs(p.y - stockWorld.y) < 1.8 && Math.hypot(p.x - stockWorld.x, p.z - stockWorld.z) < 3.1;
  }

  function isNearReceptionDesk(pos) {
    const px = Number(pos?.x ?? player?.position?.x) || 0;
    const py = Number(pos?.y ?? player?.position?.y) || 0;
    const pz = Number(pos?.z ?? player?.position?.z) || 0;
    if (Math.abs(py - rampStartY) > 2.2) return false;
    const dDesk = Math.hypot(px - receptionInteractPos.x, pz - receptionInteractPos.z);
    if (dDesk <= 3.85) return true;
    const dPortal = Math.hypot(px - entrancePortalPos.x, pz - entrancePortalPos.z);
    return dPortal <= 2.75;
  }

  function findNearestOpenBay(pos, maxDist = 2.45) {
    const px = Number(pos?.x ?? player?.position?.x) || 0;
    const py = Number(pos?.y ?? player?.position?.y) || 0;
    const pz = Number(pos?.z ?? player?.position?.z) || 0;
    if (Math.abs(py - pierDeckY) > 2.2) return null;
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < openBays.length; i++) {
      const bay = openBays[i];
      const dSeat = Math.hypot(px - bay.seatWorldPos.x, pz - bay.seatWorldPos.z);
      const dApp = Math.hypot(px - bay.approachWorldPos.x, pz - bay.approachWorldPos.z);
      const d = Math.min(dSeat, dApp);
      if (d <= bestD) {
        if (angling.read()?.occupiedSeats?.includes(bay.spotId + ':' + bay.bayNo)) continue;
        bestD = d;
        best = bay;
      }
    }
    return best;
  }

  const DISALLOWED_WILD_SURFACE_RE = /bridge|viaduct|monorail|indoor|apartment|roof|school|river_rush|rush|fishing/i;
  let wildCachePos = { x: NaN, y: NaN, z: NaN, time: -999, result: null };

  function detectWildShoreSpot(pos = null, { force = false } = {}) {
    if (disposed) return null;
    if (player?.mode && player.mode !== 'foot') return null;
    if (player?.isIndoorLocked) return null;
    const p = pos || player?.position;
    if (!p) return null;
    const px = Number(p.x);
    const py = Number(p.y);
    const pz = Number(p.z);
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || onLuobozhou(px, pz)) return null;

    if (
      !force &&
      Math.abs(globalAnimClock - wildCachePos.time) < 0.28 &&
      Math.hypot(px - wildCachePos.x, pz - wildCachePos.z) < 0.55 &&
      Math.abs(py - wildCachePos.y) < 0.25
    ) {
      return wildCachePos.result;
    }

    const commitCache = (res) => {
      wildCachePos.x = px;
      wildCachePos.y = py;
      wildCachePos.z = pz;
      wildCachePos.time = globalAnimClock;
      wildCachePos.result = res;
      return res;
    };

    // 高度范围过滤：排除水中、跨江大桥高桥面 (+4.18m) 与室内楼层
    if (py < baseWaterY + 0.25 || py > baseWaterY + 7.4) return commitCache(null);
    if (collision?.isInWater?.(px, pz) || collision?.isWater?.(px, pz)) return commitCache(null);
    if (isNearReceptionDesk(p) || findNearestOpenBay(p, 2.8)) return commitCache(null);

    // 若有实测岸线距离加速，距离 > 12.5m 立即剪枝（闹市区零额外开销）
    if (typeof mapCtx?.distanceToRiverShore === 'function') {
      if (mapCtx.distanceToRiverShore(px, pz, 14) > 12.5) return commitCache(null);
    }

    // 校验脚下为户外有效陆地表面（排除桥面、室内、水上赛道、钓台甲板）
    let groundY = py;
    if (typeof collision?.sampleWalkableY === 'function') {
      const surf = collision.sampleWalkableY(px, pz, py + 0.4, { stepUp: 1.0 });
      if (!surf || surf.inWaterBlocked || surf.isWaterVoid || !Number.isFinite(surf.y)) {
        return commitCache(null);
      }
      const sName = `${surf.surfaceName || ''} ${surf.surfaceType || ''}`;
      if (DISALLOWED_WILD_SURFACE_RE.test(sName)) return commitCache(null);
      if (Math.abs(surf.y - py) > 1.2) return commitCache(null);
      groundY = surf.y;
    }

    const playerYaw = Number.isFinite(player?.avatar?.rotation?.y) ? player.avatar.rotation.y : 0;
    let bestCand = null;
    let bestScore = Infinity;

    const ANGLE_STEPS = 12;
    for (let ai = 0; ai < ANGLE_STEPS; ai++) {
      const yaw = (ai / ANGLE_STEPS) * Math.PI * 2;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);

      let waterStartDist = -1;
      for (const d of [2.5, 4.0, 5.5, 7.0, 8.5, 10.0]) {
        if (isRealOpenWater(px + dx * d, pz + dz * d)) {
          waterStartDist = d;
          break;
        }
      }
      if (waterStartDist < 0) continue;

      // 确认抛竿落点与更远开阔江面均为实水，避免对着小水坑或桥墩甩杆
      const castDist = Math.min(18.5, Math.max(9.5, waterStartDist + 6.5));
      const wx = px + dx * castDist;
      const wz = pz + dz * castDist;
      if (!isRealOpenWater(wx, wz)) continue;
      if (!isRealOpenWater(px + dx * (waterStartDist + 3.0), pz + dz * (waterStartDist + 3.0))) continue;

      // 检查胸口以上高度 (groundY + 1.35m..1.85m) 无高墙/建筑阻挡（blockedAt 签名为 (x, z, r, y0, y1)！）
      if (typeof obstacleGrid?.blockedAt === 'function') {
        const probeD = Math.min(waterStartDist * 0.75, 2.8);
        if (obstacleGrid.blockedAt(px + dx * probeD, pz + dz * probeD, 0.32, groundY + 1.35, groundY + 1.85)) {
          continue;
        }
      }

      // 优先选择离水面最近且尽量顺应玩家朝向的岸线法向
      let yawDiff = Math.abs(Math.atan2(Math.sin(yaw - playerYaw), Math.cos(yaw - playerYaw)));
      const score = waterStartDist + yawDiff * 0.85;
      if (score < bestScore) {
        bestScore = score;
        bestCand = {
          ok: true,
          x: px,
          y: groundY,
          z: pz,
          yaw,
          waterDist: waterStartDist,
          waterX: wx,
          waterY: baseWaterY,
          waterZ: wz,
        };
      }
    }

    return commitCache(bestCand);
  }

  function buildWildShoreBay(wildSpot) {
    const fwdX = Math.sin(wildSpot.yaw);
    const fwdZ = Math.cos(wildSpot.yaw);
    let exitX = wildSpot.x - fwdX * 0.48;
    let exitZ = wildSpot.z - fwdZ * 0.48;
    if (
      collision?.isInWater?.(exitX, exitZ) ||
      collision?.isWater?.(exitX, exitZ) ||
      obstacleGrid?.blockedAt?.(exitX, exitZ, 0.35, wildSpot.y + 0.3, wildSpot.y + 1.65)
    ) {
      exitX = wildSpot.x;
      exitZ = wildSpot.z;
    }
    const exitY = sampleDryGroundY(exitX, exitZ, wildSpot.y);
    return {
      id: 'wild-shore-bay',
      bayNo: '野钓',
      label: '百里柳江 · 亲水野钓位',
      shortBayLabel: '亲水野钓位',
      spotId: 'wild-shore',
      spotName: '百里柳江野钓',
      spotFullName: '百里柳江 · 随地亲水野钓',
      spotFree: true,
      isWild: true,
      spotBonusShort: '免费随地野钓',
      npcOccupied: false,
      faceWaterYaw: wildSpot.yaw,
      facingYaw: wildSpot.yaw,
      seatWorldPos: new THREE.Vector3(wildSpot.x, wildSpot.y, wildSpot.z),
      standExitPos: new THREE.Vector3(exitX, exitY, exitZ),
      approachWorldPos: new THREE.Vector3(wildSpot.x, wildSpot.y, wildSpot.z),
      waterX: wildSpot.waterX,
      waterY: wildSpot.waterY,
      waterZ: wildSpot.waterZ,
      chairCircleId: null,
      chairCircleDef: null,
      floorRingMesh: null,
    };
  }

  // ---------- 9. 玩法状态机（idle -> casting -> waiting -> reeling -> showcase -> caught） ----------
  let phase = 'idle';
  let phaseTimer = 0;
  let globalAnimClock = 0;
  let activeBay = null;
  let pendingSeatBay = null;
  const castOrigin = new THREE.Vector3();
  const waterTarget = new THREE.Vector3();
  let castYaw = CLUB_YAW;

  // 相机与坐姿接管状态
  let seatedActive = false;
  let camInitialized = false;
  let externalRideActive = false;
  let lastExternalRideFrameClock = -1;
  let savedPlayerHipsY = 0.90;
  let releasedChairBay = null;
  let curRodElevation = 0.34;
  let curRodBend = 0.08;
  let curRodYawSway = 0;

  // 咬钩与溜鱼状态
  const SHOWCASE_DURATION = 1.8;
  let waitDuration = 2.0;
  let biteAlert = false;
  let biteAlertTimer = 0;
  let waitRippleTimer = 0;
  let castEpoch = 0;
  let currentCast = null;
  let hookedItem = null;
  let fight = null;
  let fightAccumulator = 0;
  let moves = [];
  let failure = '';
  let hudContext = null;
  let reelTickAccum = 0;
  let reelSplashAccum = 0;
  let spaceHeld = false;
  let pointerHeld = false;
  let waterPointer = null;
  const steerKeys = new Set();
  let touchSteer = 0;
  let lastCatchInfo = null;
  let showcaseTimer = 0;
  let dripTimer = 0;
  let reportTimer = 0;
  let lastBoardDay = '';

  function getActiveBountyOrder() {
    return dailyOrder(angling.read()?.day || fishingDay(Date.now()));
  }

  const catchListeners = new Set();

  function buildUiSnapshot() {
    const prog = getFishingProgress();
    const pass = getActivePass();
    const coins = progressStore?.getCoins?.() ?? 0;
    const coinsFormatted = progressStore?.formatCoins?.() ?? String(coins);
    const infiniteCoins = Boolean(progressStore?.isInfiniteCoins?.());
    const aquariumFish = typeof progressStore?.getAquariumFish === 'function' ? progressStore.getAquariumFish() : [];
    const aquariumCapacity = typeof progressStore?.getAquariumCapacity === 'function' ? progressStore.getAquariumCapacity() : 8;
    return {
      fishing: prog,
      report: angling.read(),
      gear: getFishingGearState(),
      activeRod: getActiveRod(),
      sonarDef: FISHING_SONAR_GEAR,
      baitsCatalog: FISHING_BAITS,
      sonarHotspots: getSonarHotspots(),
      activeBounty: getActiveBountyOrder(),
      luckMult: getGlobalLuckMult(),
      aquariumFish,
      fishCreel: progressStore?.getFishCreel?.() || [],
      aquariumCapacity,
      pass,
      passLabel: formatPassBadgeLabel(pass),
      clubName: FISHING_CLUB_INFO.name,
      ticketTiers: FISHING_TICKET_TIERS,
      spots: getSpots(),
      activeSpotId: activeBay?.spotId || '',
      totalBayCount: openBays.length,
      coins,
      coinsFormatted,
      infiniteCoins,
      unlockAll: Boolean(progressStore?.isUnlockAllMode?.()),
      forecastText: getForecastSummary(),
    };
  }

  async function purchase(sku) {
    const res = await angling.buy(sku);
    if (!res.ok) hud?.toast?.(res.error || '购买失败，请重试', 2300);
    return res;
  }

  async function handleSelectRod(levelOrId) {
    const rod = FISHING_RODS.find(r => r.id === levelOrId || r.gearId === levelOrId || r.level === Number(levelOrId));
    if (!rod) return { ok: false, error: '无效钓竿' };
    const owned = progressStore?.isUnlockAllMode?.() || ownsFishingRod(rod.id, getFishingGearState(), getFishingProgress());
    const res = owned ? progressStore.equipFishingGear('rod', rod.id) : await purchase(rod.id);
    if (!res?.ok) return { ...res, snapshot: buildUiSnapshot() };
    syncRodMeshGeometry();
    if (owned) sound?.playUiClick?.();
    else sound?.playModInstall?.();
    hud?.toast?.(`已装备 Lv.${rod.level}「${rod.name}」`, 1900);
    if (phase !== 'idle') pushHudUpdate();
    const snapshot = buildUiSnapshot();
    if (ui.isTicketModalOpen?.()) ui.refreshTicketModal?.(snapshot);
    return { ok: true, rodLevel: rod.level, rodId: rod.id, snapshot };
  }

  async function handleBuySonar() {
    if (getFishingGearState().hasSonar) return { ok: true, alreadyOwned: true, snapshot: buildUiSnapshot() };
    const res = await purchase(FISHING_SONAR_GEAR.id);
    if (res.ok) {
      sound?.playModInstall?.();
      hud?.toast?.('已装备「便携声呐探鱼器」，鱼王热点已高亮', 2600);
    }
    return { ...res, snapshot: buildUiSnapshot() };
  }

  async function handleBuyBait(baitId) {
    const bait = FISHING_BAITS.find(b => b.id === baitId);
    if (!bait) return { ok: false, error: '无效窝料类型' };
    const res = await purchase(bait.id);
    if (res.ok) {
      sound?.playCoinChime?.();
      hud?.toast?.(`已购入「${bait.name}」并自动挂载`, 2200);
    }
    return { ...res, bait, snapshot: buildUiSnapshot() };
  }

  function handleEquipBait(baitId) {
    const nextId = typeof baitId === 'string' ? baitId.trim() : '';
    if (typeof progressStore?.equipFishingGear === 'function') {
      const equipped = progressStore.equipFishingGear('bait', nextId);
      if (!equipped.ok) {
        hud?.toast?.(equipped.error, 1800);
        return { ...equipped, snapshot:buildUiSnapshot() };
      }
    }
    fallbackState.activeBaitId = nextId;
    const def = FISHING_BAITS.find((b) => b.id === nextId);
    hud?.toast?.(def ? `已切换特效窝料：「${def.name}」` : '已卸下特效窝料', 1800);
    if (phase !== 'idle') pushHudUpdate();
    return { ok: true, activeBaitId: nextId, snapshot: buildUiSnapshot() };
  }

  async function buyPass(tierId) {
    const tier = FISHING_TICKET_TIERS.find(t => t.id === tierId);
    if (!tier) return { ok: false, error: '无效门票种类' };
    const autoBay = pendingSeatBay;
    const res = await purchase(tier.id);
    if (!res.ok || disposed) return { ...res, snapshot: buildUiSnapshot() };

    sound?.playModInstall?.();
    const pass = getActivePass();
    const msg = tier.vipUnlimited
      ? '已开通「VIP 畅钓日卡」！大钓场 24 小时不限竿数，珍稀鱼和鱼王咬钩权重 +30%'
      : `已购入「${tier.name}」+5 杆（当前剩余 ${pass.remainingCasts} 杆），前往 01–24 号钓位开钓！`;
    hud?.toast?.(msg, 2800);

    const snap = buildUiSnapshot();
    // 等待网络回执期间玩家可能已离开柜台或去了别的钓位。
    if (ui.isTicketModalOpen?.() && autoBay === pendingSeatBay && autoBay && !autoBay.npcOccupied) {
      pendingSeatBay = null;
      ui.closeTicketModal?.();
      beginCastOnBay(autoBay, !seatedActive);
    }
    return { ok: true, tier, pass, snapshot: snap };
  }

  function openTicketDesk(opts = {}) {
    if (disposed) return false;
    if (typeof ui.openTicketModal === 'function') {
      ui.openTicketModal(buildUiSnapshot(), opts);
      refreshReport(true);
      return true;
    }
    openCodex('rods');
    return true;
  }

  function continueOrPromptTicket() {
    if (!activeBay || !['caught', 'retry', 'missed'].includes(phase)) return false;
    if (phase === 'retry') {
      void completeCatch();
      return true;
    }
    if (phase === 'caught' && !lastCatchInfo?.landing?.action) {
      hud?.toast?.('请先选择如何处理这次渔获');
      return false;
    }
    if (bayRequiresTicket(activeBay)) {
      const pass = getActivePass();
      if (!pass.active) {
        ui.hideCatchResult();
        pendingSeatBay = activeBay;
        openTicketDesk({
          defaultMessage: '本场钓次已全部用完，续购门票即可继续在大钓场畅钓（或前往 4 处免费公共钓台）！',
        });
        return false;
      }
    }
    return beginCastOnBay(activeBay, false);
  }

  function getSpotById(spotId = FISHING_CLUB_INFO.id) {
    return resolvedSpots.find((s) => s.id === spotId) || resolvedSpots[0] || null;
  }

  function getSpotEntrancePos(spotId = FISHING_CLUB_INFO.id) {
    const sp = getSpotById(spotId);
    if (!sp) return getClubEntrancePos();
    const ep = sp.entrancePos || { x: sp.resolvedX, y: sp.resolvedY, z: sp.resolvedZ, yaw: sp.facingYaw };
    return {
      x: ep.x,
      y: ep.y,
      z: ep.z,
      yaw: Number.isFinite(ep.yaw) ? ep.yaw : sp.facingYaw || 0,
    };
  }

  function getSpots() {
    return resolvedSpots.map((sp) => ({
      id: sp.id,
      name: sp.name,
      shortName: sp.shortName || sp.name,
      fullName: sp.fullName || sp.name,
      district: sp.district || '',
      x: sp.entrancePos?.x ?? sp.resolvedX ?? sp.x,
      y: sp.entrancePos?.y ?? sp.resolvedY ?? sp.y,
      z: sp.entrancePos?.z ?? sp.resolvedZ ?? sp.z,
      yaw: sp.entrancePos?.yaw ?? sp.facingYaw ?? sp.yaw ?? 0,
      entrancePos: getSpotEntrancePos(sp.id),
      free: Boolean(sp.free),
      bayCount: Array.isArray(sp.bays) ? sp.bays.length : Number(sp.bayCount) || 6,
      bonusText: sp.bonusText || '',
      desc: sp.desc || '',
      bossId: sp.bossId || 'boss_neon_koi',
    }));
  }

  function teleportToSpot(spotId = FISHING_CLUB_INFO.id) {
    if (disposed) return false;
    const sp = getSpotById(spotId);
    if (!sp) return false;
    const ep = getSpotEntrancePos(sp.id);
    if (phase !== 'idle') cancel({ skipExitTeleport: true });
    if (ui.isCodexOpen?.()) ui.closeCodex();
    if (ui.isTicketModalOpen?.()) ui.closeTicketModal();
    if (typeof player?.teleport === 'function') {
      const onFoot = !player.mode || player.mode === 'foot';
      player.teleport(ep.x, ep.z, ep.y, {
        yaw: ep.yaw,
        exact: onFoot,
      });
    }
    sound?.playTeleport?.();
    const tag = sp.free ? '免费钓台' : '龙城大钓场';
    hud?.toast?.(`已传送至「${sp.fullName || sp.name}」（${tag} · ${sp.bays?.length || sp.bayCount} 席钓位）`, 2600);
    return true;
  }

  const ui = createFishingUI({
    engine,
    catalog: FISHING_CATALOG,
    rods: FISHING_RODS,
    makeTackleModel: item => item.level ?
      makeTackleModel(item, getFishingRodGeometries(item.level), getBobberGeometry()) : makeTackleModel(item),
    spots: FISHING_SPOTS,
    ticketTiers: FISHING_TICKET_TIERS,
    sound,
    onShowTutorial: () => {
      onShowTutorial?.();
    },
    onContinueCast: continueOrPromptTicket,
    onChooseCatch: chooseCatch,
    onSteerInputChange: dir => { touchSteer = dir; },
    onCancelFishing: () => {
      cancel();
    },
    onUpgradeRod: handleSelectRod,
    onMoveFish: async (catchId, destination, swapId) => {
      const res = await angling.move(catchId, destination, swapId);
      if (res.ok) sound?.playUiClick?.();
      return { ...res, snapshot: buildUiSnapshot() };
    },
    onBuySonar: () => handleBuySonar(),
    onBuyBait: (baitId) => handleBuyBait(baitId),
    onEquipBait: (baitId) => handleEquipBait(baitId),
    onBuyPass: (tierId) => buyPass(tierId),
    onTeleportSpot: (spotId) => teleportToSpot(spotId),
    onReelInputChange: (held) => {
      pointerHeld = Boolean(held);
      if (held) reelDown();
    },
    onOpenCodex: (tab) => {
      openCodex(tab || 'codex');
    },
    onCloseCodex: () => {
      onActivityChange?.();
      if (phase === 'caught' && lastCatchInfo) {
        ui.showCatchResult(lastCatchInfo);
      }
    },
    onCloseTicketModal: () => {
      onActivityChange?.();
      pendingSeatBay = null;
      if (phase === 'caught' && lastCatchInfo) ui.showCatchResult(lastCatchInfo);
    },
  });

  // ---------- 10. 坐姿绑定、雨伞抑制、手臂 IK 持竿、电影运镜与 ExternalRide 接管 ----------
  function suppressHeldUmbrella(avatar) {
    if (!avatar) return;
    const umb = avatar.getObjectByName?.('PlayerUmbrella');
    if (umb) umb.visible = false;
  }

  function computeFishingCameraTargets(bay, outPos, outLook) {
    const yaw = bay.faceWaterYaw;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    // 严格右手系右侧单位向量：forward × up = (-cos(yaw), +sin(yaw))
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    const sx = bay.seatWorldPos.x;
    const sy = bay.seatWorldPos.y;
    const sz = bay.seatWorldPos.z;

    if (phase === 'showcase' || phase === 'caught') {
      // 举鱼特写：前侧 3/4 临江低镜，越过开放水面回望坐姿笑脸与宽面展示的精雕 3D 活鱼
      outPos.set(
        sx + fwdX * 2.15 + rightX * 0.72,
        sy + 1.32,
        sz + fwdZ * 2.15 + rightZ * 0.72
      );
      outLook.set(
        sx + fwdX * 0.34,
        sy + 1.12,
        sz + fwdZ * 0.34
      );
      return 44;
    }

    // 垂钓过肩 3/4 右后视角（野钓自动略收近镜头，避免岸边树冠/护栏遮挡）
    const pullIn = phase === 'reeling' ? 0.16 : 0;
    const backD = (bay.isWild ? 2.05 : 2.35) - pullIn;
    const narrow = (engine?.camera?.aspect ?? 1.5) < .95;
    const rightD = narrow ? .63 : bay.isWild ? 1.24 : 1.42;
    outPos.set(
      sx - fwdX * backD + rightX * rightD,
      sy + (bay.isWild ? 1.94 : 2.02),
      sz - fwdZ * backD + rightZ * rightD
    );
    outLook.set(
      THREE.MathUtils.lerp(sx + fwdX * 1.8, waterTarget.x, 0.62),
      THREE.MathUtils.lerp(sy + 0.72, waterTarget.y + 0.15, 0.72),
      THREE.MathUtils.lerp(sz + fwdZ * 1.8, waterTarget.z, 0.62)
    );
    return narrow ? 67 : 58;
  }

  function updatePlayerRodAndPose() {
    if (!seatedActive || !activeBay) return;
    const avatar = player?.avatar;
    if (!avatar) return;
    avatar.visible = true;
    suppressHeldUmbrella(avatar);

    const rig = avatar.userData?.rig;
    if (!rig) return;

    // 1. 稳定坐姿下肢（臀部稳落 0.44m 椅垫，大腿前平、小腿下垂、双脚贴甲板）
    if (rig.hips) {
      rig.hips.position.set(0, Math.max(0.50, savedPlayerHipsY - 0.31), -0.02);
      rig.hips.rotation.set(0, 0, 0);
    }
    rig.legL?.hip?.rotation?.set(-1.38, 0.09, 0.04);
    rig.legL?.knee?.rotation?.set(1.42, 0, 0);
    rig.legL?.ankle?.rotation?.set(-0.05, 0, 0);
    rig.legR?.hip?.rotation?.set(-1.38, -0.09, -0.04);
    rig.legR?.knee?.rotation?.set(1.42, 0, 0);
    rig.legR?.ankle?.rotation?.set(-0.05, 0, 0);

    const yaw = activeBay.faceWaterYaw;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    const leftX = -rightX;
    const leftZ = -rightZ;
    const sx = activeBay.seatWorldPos.x;
    const sy = activeBay.seatWorldPos.y;
    const sz = activeBay.seatWorldPos.z;

    const breathe = Math.sin(globalAnimClock * 2.3) * 0.022;
    const holding = spaceHeld || pointerHeld;

    if (phase === 'showcase' || phase === 'caught') {
      // 举鱼特写姿态：挺胸微笑面向前侧镜头，双手托住活鱼左右两翼
      rig.spine?.rotation?.set(-0.04, 0, 0);
      rig.chest?.rotation?.set(0, 0.12, 0);
      rig.neck?.rotation?.set(0, 0.06, 0);
      rig.head?.rotation?.set(-0.02, 0.14, 0.03);
      avatar.userData?.setExpression?.('happy');

      rodGroup.visible = false;
      _holdPos.set(sx + fwdX * 0.48, sy + 1.16, sz + fwdZ * 0.48);
      const lift = Math.min(1, showcaseTimer / 0.68);
      const holdY = THREE.MathUtils.lerp(sy + 0.94, _holdPos.y - 0.06, lift);
      _gripLeftWorld.set(_holdPos.x + leftX * 0.21, holdY, _holdPos.z + leftZ * 0.21);
      _gripRightWorld.set(_holdPos.x + rightX * 0.21, holdY, _holdPos.z + rightZ * 0.21);
      avatar.updateMatrixWorld(true);
      if (typeof avatar.userData?.solveArmGrips === 'function') {
        avatar.userData.solveArmGrips(_gripLeftWorld, _gripRightWorld, {
          allowTorsoReach: false,
          poleOut: 0.46,
          poleBack: 0.32,
        });
      }
      avatar.updateMatrixWorld(true);
      return;
    }

    // 垂钓阶段：casting / waiting / reeling（严格保证鱼竿沿正前方向江面伸展，绝不后仰过顶！）
    let rodFwdOff = 0.34;
    let rodRightOff = 0.14;
    let rodUpOff = 0.80;
    let targetElev = 0.34; // +19.5° 前上方
    let targetBend = 0.08;
    let targetYawSway = 0;

    if (phase === 'casting') {
      const t = Math.min(1, phaseTimer / 0.58);
      if (t < 0.34) {
        const k = t / 0.34;
        const ease = k * k * (3 - 2 * k);
        targetElev = THREE.MathUtils.lerp(0.36, 1.12, ease); // 最高 64°，自然蓄力不过顶
        rodUpOff = THREE.MathUtils.lerp(0.80, 1.06, ease);
        rodFwdOff = THREE.MathUtils.lerp(0.34, 0.22, ease);
        targetBend = -0.10 * ease;
      } else if (t < 0.72) {
        const k = (t - 0.34) / 0.38;
        const ease = 1 - Math.pow(1 - k, 3);
        targetElev = THREE.MathUtils.lerp(1.12, 0.26, ease); // 轻快前挥抛线
        rodUpOff = THREE.MathUtils.lerp(1.06, 0.78, ease);
        rodFwdOff = THREE.MathUtils.lerp(0.22, 0.40, ease);
        targetBend = 0.22 * Math.sin(k * Math.PI);
      } else {
        const k = (t - 0.72) / 0.28;
        targetElev = THREE.MathUtils.lerp(0.26, 0.35, k);
        rodUpOff = THREE.MathUtils.lerp(0.78, 0.80, k);
        rodFwdOff = THREE.MathUtils.lerp(0.40, 0.34, k);
        targetBend = 0.08;
      }
      rig.spine?.rotation?.set(THREE.MathUtils.lerp(-0.08, 0.10, t), 0, 0);
      rig.chest?.rotation?.set(0, THREE.MathUtils.lerp(-0.08, 0.06, t), 0);
      rig.head?.rotation?.set(0.06, 0, 0);
    } else if (phase === 'waiting') {
      const bitePulse = biteAlert ? Math.sin(biteAlertTimer * 30) * 0.08 : 0;
      targetElev = biteAlert ? 0.22 + bitePulse : 0.35 + breathe * 0.8;
      targetBend = biteAlert ? 0.30 + Math.abs(bitePulse) * 1.4 : 0.08 + breathe * 0.4;
      rodUpOff = 0.80 + breathe * 0.25;
      rodFwdOff = 0.35;
      rig.spine?.rotation?.set(0.08 + breathe * 0.4, 0, 0);
      rig.chest?.rotation?.set(0.02, 0.04, 0);
      rig.head?.rotation?.set(0.14 + breathe, 0, 0);
      avatar.userData?.setExpression?.(biteAlert ? 'surprised' : 'neutral');
    } else if (phase === 'reeling') {
      const pull = (holding ? 0.54 : 0.08) + fight.tension * 0.54;
      const shake = Math.sin(phaseTimer * 22) * 0.045 * pull;
      targetElev = 0.56 + pull * 0.18 + shake; // +32°..+43° 刚劲前倾扬竿控鱼！
      targetBend = 0.34 + pull * 0.28 + Math.sin(phaseTimer * 18) * 0.06;
      targetYawSway = (fight.flow - 0.5) * -0.25 - steerInput() * 0.36;
      rodUpOff = 0.86 + pull * 0.08;
      rodFwdOff = 0.33 - pull * 0.04;
      rig.spine?.rotation?.set(-0.04 - pull * 0.09 + shake * 0.3, 0, 0);
      rig.chest?.rotation?.set(-0.02, 0.06 + targetYawSway * 0.3, 0);
      rig.head?.rotation?.set(0.08, -targetYawSway * 0.25, 0);
      avatar.userData?.setExpression?.(fight.state === 'rest' ? 'happy' : 'focus');
    }

    curRodElevation = targetElev;
    curRodBend = targetBend;
    curRodYawSway = targetYawSway;

    // 精确驱动世界空间 3D 双节鱼竿（保证竿身朝 +Z 前上方，竿梢自然向下弯曲）
    syncRodMeshGeometry();
    _rodBasePos.set(
      sx + fwdX * rodFwdOff + rightX * rodRightOff,
      sy + rodUpOff,
      sz + fwdZ * rodFwdOff + rightZ * rodRightOff
    );
    rodGroup.visible = true;
    rodGroup.position.copy(_rodBasePos);
    rodGroup.rotation.set(-curRodElevation, yaw + curRodYawSway, 0);
    rodTipPivot.rotation.set(curRodBend, 0, 0);
    rodGroup.updateMatrixWorld(true);

    // 记录实时竿身世界朝向向量（供诊断/验证核对 rodDir·waterDir > 0.5）
    _rodDirWorld.set(0, 0, 1).applyQuaternion(rodGroup.quaternion).normalize();

    // 精确二连杆手臂 IK：右手紧握主竿柄，左手稳握纺车轮摇把并在溜鱼时流畅摇轮
    _gripRightWorld.set(0, 0, 0.12).applyMatrix4(rodGroup.matrixWorld);
    if (phase === 'reeling') {
      const crank = globalAnimClock * (holding ? 12.0 : 5.2);
      _gripLeftWorld
        .set(0.055, -0.085 + Math.sin(crank) * 0.042, 0.385 + Math.cos(crank) * 0.042)
        .applyMatrix4(rodGroup.matrixWorld);
    } else if (phase === 'casting') {
      _gripLeftWorld.set(0.02, -0.02, 0.02).applyMatrix4(rodGroup.matrixWorld);
    } else {
      _gripLeftWorld.set(0.04, -0.055, 0.36).applyMatrix4(rodGroup.matrixWorld);
    }

    avatar.updateMatrixWorld(true);
    if (typeof avatar.userData?.solveArmGrips === 'function') {
      avatar.userData.solveArmGrips(_gripLeftWorld, _gripRightWorld, {
        allowTorsoReach: false,
        poleOut: 0.48,
        poleBack: 0.36,
      });
    }
    avatar.updateMatrixWorld(true);
  }

  // 同步移动钓位锚点（用于派对游艇船长巡航中在船尾实时垂钓，0.00mm 跟随不漂移）
  function syncDynamicBayAnchor() {
    if (!activeBay || typeof activeBay.getLiveAnchor !== 'function') return;
    const anchor = activeBay.getLiveAnchor();
    if (!anchor || !anchor.seatPos || !anchor.waterTarget) return;
    activeBay.seatWorldPos.set(anchor.seatPos.x, anchor.seatPos.y, anchor.seatPos.z);
    activeBay.standExitPos.set(anchor.seatPos.x, anchor.seatPos.y, anchor.seatPos.z);
    if (Number.isFinite(anchor.faceWaterYaw)) {
      activeBay.faceWaterYaw = anchor.faceWaterYaw;
      activeBay.facingYaw = anchor.faceWaterYaw;
      castYaw = anchor.faceWaterYaw;
    }
    activeBay.waterX = anchor.waterTarget.x;
    activeBay.waterY = Number.isFinite(anchor.waterTarget.y) ? anchor.waterTarget.y : baseWaterY;
    activeBay.waterZ = anchor.waterTarget.z;
    castOrigin.set(activeBay.seatWorldPos.x, activeBay.seatWorldPos.y + 1.12, activeBay.seatWorldPos.z);
    waterTarget.set(activeBay.waterX, activeBay.waterY, activeBay.waterZ);
  }

  // PlayerController.setExternalRide 外部接管控制器（彻底消除镜头抖动、第一人称穿帮与雨伞抢手）
  const fishingRideController = {
    name: 'LiujiangFishingRide',
    update(dt, api) {
      if (disposed || !seatedActive || !activeBay) return;
      lastExternalRideFrameClock = globalAnimClock;
      syncDynamicBayAnchor();

      const seat = activeBay.seatWorldPos;
      api.setPose(seat.x, seat.y, seat.z, activeBay.faceWaterYaw, null, dt, 0);
      updatePlayerRodAndPose();

      const targetFov = computeFishingCameraTargets(activeBay, _desiredCamPos, _desiredCamLook);
      if (!camInitialized) {
        camInitialized = true;
        _camPosSmooth.copy(_desiredCamPos);
        _camLookSmooth.copy(_desiredCamLook);
      } else {
        const alpha = 1 - Math.exp(-6.5 * Math.min(Math.max(dt, 0.001), 0.05));
        _camPosSmooth.lerp(_desiredCamPos, alpha);
        _camLookSmooth.lerp(_desiredCamLook, alpha);
      }
      api.applyChaseCamera(dt, _camPosSmooth, _camLookSmooth, targetFov);
    },
    onTeleport() {
      cancel({ skipExitTeleport: true });
    },
  };

  function seatPlayerOnBay(bay) {
    if (!bay) return;
    if (releasedChairBay && releasedChairBay !== bay) {
      if (releasedChairBay.chairCircleId && releasedChairBay.chairCircleDef) {
        collision?.setDynamicCircle?.(releasedChairBay.chairCircleId, releasedChairBay.chairCircleDef);
      }
      if (releasedChairBay.floorRingMesh) releasedChairBay.floorRingMesh.visible = true;
      releasedChairBay = null;
    }
    if (bay.chairCircleId) {
      collision?.removeDynamicCircle?.(bay.chairCircleId);
      releasedChairBay = bay;
    }

    if (bay.isWild) {
      portableStoolMesh.position.copy(bay.seatWorldPos);
      portableStoolMesh.rotation.set(0, bay.faceWaterYaw, 0);
      portableStoolMesh.visible = true;
    } else {
      portableStoolMesh.visible = false;
    }

    const rig = player?.avatar?.userData?.rig;
    if (!seatedActive && rig?.hips) {
      savedPlayerHipsY = Number.isFinite(rig.hips.position.y) ? rig.hips.position.y : 0.90;
    }
    seatedActive = true;
    camInitialized = false;

    if (bay.floorRingMesh) bay.floorRingMesh.visible = false;
    suppressHeldUmbrella(player?.avatar);

    if (typeof player?.setExternalRide === 'function') {
      player.setExternalRide(fishingRideController);
      externalRideActive = true;
    } else {
      externalRideActive = false;
      if (player?.position?.copy) player.position.copy(bay.seatWorldPos);
      if (player?.group?.position?.copy) player.group.position.copy(bay.seatWorldPos);
      if (player?.avatar?.rotation) player.avatar.rotation.set(0, bay.faceWaterYaw, 0);
    }

    updatePlayerRodAndPose();
  }

  function standUpFromBay({ skipExitTeleport = false } = {}) {
    const prevBay = activeBay || releasedChairBay;
    portableStoolMesh.visible = false;
    if (seatedActive) {
      const rig = player?.avatar?.userData?.rig;
      if (rig) {
        if (rig.hips) {
          rig.hips.position.set(0, savedPlayerHipsY, 0);
          rig.hips.rotation.set(0, 0, 0);
        }
        rig.spine?.rotation?.set(0, 0, 0);
        rig.chest?.rotation?.set(0, 0, 0);
        rig.neck?.rotation?.set(0, 0, 0);
        rig.head?.rotation?.set(0, 0, 0);
        rig.legL?.hip?.rotation?.set(0, 0, 0);
        rig.legL?.knee?.rotation?.set(0, 0, 0);
        rig.legL?.ankle?.rotation?.set(0, 0, 0);
        rig.legR?.hip?.rotation?.set(0, 0, 0);
        rig.legR?.knee?.rotation?.set(0, 0, 0);
        rig.legR?.ankle?.rotation?.set(0, 0, 0);
        rig.armL?.shoulder?.rotation?.set(0, 0, 0);
        rig.armL?.elbow?.rotation?.set(0, 0, 0);
        rig.armL?.hand?.rotation?.set(0, 0, 0);
        rig.armR?.shoulder?.rotation?.set(0, 0, 0);
        rig.armR?.elbow?.rotation?.set(0, 0, 0);
        rig.armR?.hand?.rotation?.set(0, 0, 0);
      }
      player?.avatar?.userData?.setExpression?.('neutral');

      if (externalRideActive) {
        externalRideActive = false;
        player?.setExternalRide?.(null);
      }

      if (!skipExitTeleport && prevBay?.standExitPos) {
        const ex = prevBay.standExitPos;
        if (typeof player?.teleport === 'function') {
          player.teleport(ex.x, ex.z, ex.y, {
            yaw: prevBay.faceWaterYaw,
            exact: true,
            silent: true,
          });
        } else {
          if (player?.position?.copy) player.position.copy(ex);
          if (player?.group?.position?.copy) player.group.position.copy(ex);
        }
      }
      seatedActive = false;
      camInitialized = false;
    }

    if (releasedChairBay) {
      if (releasedChairBay.chairCircleId && releasedChairBay.chairCircleDef) {
        collision?.setDynamicCircle?.(releasedChairBay.chairCircleId, releasedChairBay.chairCircleDef);
      }
      if (releasedChairBay.floorRingMesh) releasedChairBay.floorRingMesh.visible = true;
      releasedChairBay = null;
    }
  }

  function hideActive3DVisuals() {
    rodGroup.visible = false;
    bobberMesh.visible = false;
    vipBaitRingMesh.visible = false;
    lineMesh.visible = false;
    portableStoolMesh.visible = false;
    clearShowcaseActor();
  }

  function computeRodTipWorld() {
    rodGroup.updateMatrixWorld(true);
    _tipWorld.copy(_rodTipEndLocal).applyMatrix4(rodTipMesh.matrixWorld);
    return _tipWorld;
  }

  function updateFishingLine(tipVec, targetVec, sagAmount = 0.42) {
    const arr = lineGeo.attributes.position.array;
    const midX = (tipVec.x + targetVec.x) * 0.5;
    const midY = (tipVec.y + targetVec.y) * 0.5 - sagAmount;
    const midZ = (tipVec.z + targetVec.z) * 0.5;

    for (let i = 0; i <= LINE_SEGMENTS; i++) {
      const t = i / LINE_SEGMENTS;
      const omt = 1 - t;
      arr[i * 3] = omt * omt * tipVec.x + 2 * omt * t * midX + t * t * targetVec.x;
      arr[i * 3 + 1] = omt * omt * tipVec.y + 2 * omt * t * midY + t * t * targetVec.y;
      arr[i * 3 + 2] = omt * omt * tipVec.z + 2 * omt * t * midZ + t * t * targetVec.z;
    }
    lineGeo.attributes.position.needsUpdate = true;
    lineMesh.visible = true;
  }

  // ---------- 11. 阶段切换 ----------
  function beginCastOnBay(bay, firstSit = true) {
    if (disposed || !bay || bay.npcOccupied) return false;
    const p = player?.position;
    const seat = bay.seatWorldPos;
    if ((p && onLuobozhou(p.x, p.z)) || (seat && onLuobozhou(seat.x, seat.z))) {
      hud?.toast?.('萝卜洲禁钓，请前往江边钓台');
      return false;
    }
    if (bayRequiresTicket(bay)) {
      const pass = getActivePass();
      if (!pass.active && !angling.read()?.pending) {
        pendingSeatBay = bay;
        openTicketDesk({
          defaultMessage: `请先购买大钓场入场票，购票后即可在 ${bay.bayNo} 号亲水钓位开钓（另 4 处公共钓台与岸边野钓均免费）！`,
        });
        return false;
      }
    }

    ui.hideCatchResult();
    if (ui.isCodexOpen?.()) ui.closeCodex();
    if (ui.isTicketModalOpen?.()) ui.closeTicketModal();

    activeBay = bay;
    castYaw = bay.faceWaterYaw;
    seatPlayerOnBay(bay);

    castOrigin.set(bay.seatWorldPos.x, bay.seatWorldPos.y + 1.12, bay.seatWorldPos.z);
    waterTarget.set(bay.waterX, bay.waterY, bay.waterZ);

    phase = 'preparing';
    phaseTimer = 0;
    biteAlert = false;
    biteAlertTimer = 0;
    onWindowBlur();
    failure = '';
    fight = null;
    currentCast = null;
    hookedItem = null;
    lastCatchInfo = null;
    clearShowcaseActor();
    bobberMesh.visible = vipBaitRingMesh.visible = lineMesh.visible = false;
    const rod = getActiveRod();
    const zone = bayRequiresTicket(bay) ? ZONES[zoneIndex(bay.bayNo)] : null;
    hudContext = {
      location: zone ? `${zone.name} · ${bay.bayNo} 号` : (bay.isWild || bay.isYacht ? bay.spotName : `${bay.spotName} · ${bay.bayNo} 号`),
      zone, rod: rod.name, pass: formatBayPassLabel(bay), bonus: getCurrentBonusBadge(bay),
    };
    updatePlayerRodAndPose();
    pushHudUpdate();
    if (firstSit) {
      onActivityChange?.();
      onStartFishing?.(bay);
    }
    const epoch = ++castEpoch;
    const pulse = cityPulse?.getActiveBonusFor?.('fishing', bay.seatWorldPos);
    angling.begin({
      spotId: bay.spotId, bayNo: bay.bayNo, rodLevel: rod.level, fishing: getFishingProgress(),
      gear: getFishingGearState(), vip: bayRequiresTicket(bay) && getActivePass().vipUnlimited,
      env: getEnvironmentContext(), luck: getGlobalLuckMult(), yachtBonus:bay.bossBonusPct || 0,
      earnings: (progressStore?.getEarningsMultiplier?.('fishing') || 1) * (pulse?.mult || 1),
      rareBonus: progressStore?.getFishingRareBonusPct?.() || 0,
    }).then(res => {
      if (epoch !== castEpoch || disposed) {
        if (phase === 'idle' && res.cast) angling.cancel(res.cast);
        return;
      }
      if (!res.ok) {
        if (res.status === 409) refreshReport(true);
        return failCast(res.error || '暂时无法抛竿');
      }
      if (res.landing) return presentCatch(res, true);
      currentCast = res.cast;
      phase = 'casting';
      phaseTimer = 0;
      bobberMesh.visible = lineMesh.visible = true;
      bobberMesh.position.copy(castOrigin);
      sound?.playCastWhoosh?.();
      pushHudUpdate();
    }).catch(err => {
      console.warn('[钓场] 抛竿失败', err);
      if (epoch === castEpoch) failCast('钓位连接中断，请重试');
    });
    return true;
  }

  function enterWaitingPhase() {
    phase = 'waiting';
    phaseTimer = 0;
    biteAlert = false;
    biteAlertTimer = 0;
    waitRippleTimer = 0.22;
    waitDuration = currentCast.waitMs / 1000;
    sound?.playWaterPlop?.();
    spawnRipple(waterTarget.x, waterTarget.y, waterTarget.z, 3.2, 1.15);
    spawnSplash(waterTarget.x, waterTarget.y, waterTarget.z, 10, 2.5);
    pushHudUpdate();
  }

  function enterReelingPhase() {
    if (phase !== 'waiting' || !biteAlert || !currentCast) return;
    const hookMs = Math.floor(biteAlertTimer * 1000);
    if (hookMs >= currentCast.challenge.biteMs) return;
    hookedItem = CATALOG_BY_ID.get(currentCast.fishId);
    fight = createFight(currentCast, hookMs);
    if (hookedItem.rarity !== 'curio') {
      const actor = spawnShowcaseActor(hookedItem);
      if (actor?.group) {
        actor.group.position.copy(waterTarget);
        actor.group.rotation.y = castYaw;
        breakTick = swimYaw = 0;
      }
    }
    phase = 'reeling';
    phaseTimer = 0;
    biteAlert = false;
    fightAccumulator = 0;
    moves = [];
    reelTickAccum = 0;
    reelSplashAccum = 0;
    if (fight.perfect) sound?.playCoinChime?.();
    spawnRipple(waterTarget.x, waterTarget.y, waterTarget.z, 3.8, 1.0);
    spawnSplash(waterTarget.x, waterTarget.y, waterTarget.z, 12, 3.1);
    pushHudUpdate();
  }

  function failCast(message, reweigh = false) {
    if (!reweigh) {
      angling.cancel(currentCast, true);
      currentCast = null;
    }
    clearShowcaseActor();
    phase = reweigh ? 'retry' : 'missed';
    phaseTimer = 0;
    failure = message;
    biteAlert = false;
    onWindowBlur();
    bobberMesh.visible = lineMesh.visible = vipBaitRingMesh.visible = false;
    sound?.playStumbleThud?.();
    pushHudUpdate();
  }

  function revealCatchResultCard() {
    if (phase !== 'showcase' || !lastCatchInfo) return;
    phase = 'caught';
    phaseTimer = 0;
    ui.updateFishingHud(null);
    ui.showCatchResult(lastCatchInfo);
  }

  async function completeCatch() {
    if (!currentCast || fight?.outcome !== 'land' || phase === 'weighing') return;
    phase = 'weighing';
    phaseTimer = 0;
    onWindowBlur();
    pushHudUpdate();
    const epoch = castEpoch;
    const res = await angling.land(currentCast, fight, moves).catch(() => ({ ok: false, retry: true }));
    if (epoch !== castEpoch || disposed) return;
    if (!res.ok) return failCast(res.error || '称重未确认，请重试', res.retry);
    presentCatch(res);
  }

  async function chooseCatch(action) {
    const info = lastCatchInfo;
    if (phase !== 'caught' || !info || info.landing.action || info.deciding) return;
    info.deciding = true;
    const epoch = castEpoch;
    const res = await angling.choose(info.landing, action).catch(() => ({ ok: false, error: '无法确认，请重试' }));
    if (epoch !== castEpoch || disposed) return;
    info.deciding = false;
    info.error = res.ok ? '' : (res.error || '处理失败，请重试');
    if (res.ok) {
      info.landing = res.landing;
      info.addedToAquarium = res.inAquarium ?? progressStore.getAquariumFish().some(f => f.catchId === info.landing.id);
      info.valueCoins = res.landing.paid;
      info.report = res.report;
      if (info.valueCoins) sound?.playCoinChime?.();
      else sound?.playUiClick?.();
    }
    if (!ui.isCodexOpen()) ui.showCatchResult(info);
  }

  function presentCatch(res, recovered = false) {
    const landing = res.landing;
    const item = CATALOG_BY_ID.get(landing.fishId);
    const order = dailyOrder(landing.day);
    const bountyCompleted = item.id === order.fishId;
    const updatedProg = getFishingProgress();
    const passAfter = getActivePass();
    currentCast = null;
    if (!recovered) {
      progressStore?.addXp?.(bountyCompleted ? 26 : 12, 'fishing');
      progressStore?.recordDailyBountyProgress?.('fishing', 1);
      lbClient?.invalidateBoard?.('fishing');
    }
    lastCatchInfo = {
      id: item.id, name: item.name, item, rarity: item.rarity,
      landing, report: res.report, recovered, weightKg: landing.weightKg, valueCoins: landing.paid,
      spotId: landing.spotId, spotName: SPOT_NAMES[landing.spotId], spotFree: landing.spotId !== CLUB_ID,
      bayNo: activeBay?.bayNo, passLabel: formatBayPassLabel(activeBay, passAfter),
      canContinueCast: !bayRequiresTicket(activeBay) || Boolean(passAfter.active),
      driftNote: item.id === 'curio_drift_bottle' ? DRIFT_BOTTLE_NOTES[Math.floor(Math.random() * DRIFT_BOTTLE_NOTES.length)] : '',
      isNewEntry: Boolean(res.isNewEntry), isRecordWeight: Boolean(res.isRecordWeight),
      bountyCompleted, perfectHook: Boolean(fight?.perfect), counters: fight?.counters || 0,
      time: fight ? fight.tick / HZ : 0, totalCaught: updatedProg.totalCaught,
    };
    if (recovered) {
      phase = 'showcase';
      showcaseTimer = SHOWCASE_DURATION;
      revealCatchResultCard();
      return;
    }


    // 进入 1.8s 精雕活鱼前侧 3/4 举鱼特写展示
    phase = 'showcase';
    phaseTimer = 0;
    showcaseTimer = 0;
    dripTimer = 0;
    spaceHeld = false;
    pointerHeld = false;
    bobberMesh.visible = false;
    vipBaitRingMesh.visible = false;
    lineMesh.visible = false;
    rodGroup.visible = false;

    // 从最后的实际水面位置起鱼，沿用溜鱼时的模型和姿态。
    if (!activeShowcaseActor) {
      const actor = spawnShowcaseActor(item);
      actor?.group?.position.copy(_bobberPos);
    }
    liftStart.copy(activeShowcaseActor?.group?.position || _bobberPos);
    liftScale = activeShowcaseActor?.group?.scale.x || 1;
    breakYaw = activeShowcaseActor?.group?.rotation.y || castYaw;
    spawnRipple(liftStart.x, waterTarget.y, liftStart.z, 4.4, 1.2);
    spawnSplash(liftStart.x, waterTarget.y, liftStart.z, 18, 3.8, 0xdff6ff, 9.8);
    sound?.playCatchFanfare?.(item.rarity);

    for (const fn of catchListeners) {
      try {
        fn(lastCatchInfo);
      } catch (err) {
        console.warn('[LiujiangFishingSystem] onCatch listener error:', err);
      }
    }

    pushHudUpdate();
  }

  function cancel(opts = {}) {
    const finishYachtCb = activeBay?.onFinishYachtFishing || null;
    const isYachtExit = Boolean(activeBay?.isYacht);
    phase = 'idle';
    phaseTimer = 0;
    showcaseTimer = 0;
    biteAlert = false;
    castEpoch++;
    if (!fight?.outcome || fight.outcome !== 'land') angling.cancel(currentCast);
    currentCast = null;
    fight = null;
    lastCatchInfo = null;
    onWindowBlur();
    hookedItem = null;
    pendingSeatBay = null;
    hideActive3DVisuals();
    standUpFromBay({ ...opts, skipExitTeleport: Boolean(opts.skipExitTeleport || isYachtExit) });
    activeBay = null;
    ui.hideCatchResult();
    ui.updateFishingHud(null);
    onActivityChange?.();
    if (typeof finishYachtCb === 'function' && !opts.skipYachtReturn) {
      finishYachtCb();
    }
  }

  function close() {
    cancel();
    if (ui.isCodexOpen?.()) ui.closeCodex();
    if (ui.isTicketModalOpen?.()) ui.closeTicketModal();
  }

  function openCodex(tab = 'codex') {
    if (disposed) return;
    // 坐姿垂钓中可随时翻阅图鉴/升级钓竿，不把玩家踢下钓椅（打开期间自动暂停咬钩/溜鱼计时）
    if (ui.isTicketModalOpen?.()) ui.closeTicketModal();
    if (phase === 'caught' && ui.isResultOpen?.()) {
      ui.hideCatchResult();
    }
    onWindowBlur();
    ui.openCodex(buildUiSnapshot(), tab);
    onActivityChange?.();
    refreshReport(true);
  }

  function pushHudUpdate() {
    if (['idle', 'caught', 'showcase'].includes(phase)) return ui.updateFishingHud(null);
    ui.updateFishingHud({
      ...hudContext, phase, fight, failure, biteAlert, holding: spaceHeld || pointerHeld,
      biteRemainingPct: biteAlert ? Math.max(0, 1 - biteAlertTimer * 1000 / currentCast.challenge.biteMs) : 0,
      rarity: hookedItem?.rarity, itemName: hookedItem?.name,
    });
  }

  function refreshReport(force = false) {
    const previous = angling.read();
    angling.refresh(force).then(report => {
      if (disposed || !report) return;
      drawStock(report);
      for (const bay of openBays) {
        const empty = !report.occupiedSeats?.includes(bay.spotId + ':' + bay.bayNo) && bay !== activeBay;
        if (empty !== bay.floorRingMesh.visible) bay.floorRingMesh.visible = empty;
      }
      if (!force && report === previous && report.day === lastBoardDay) return;
      lastBoardDay = report.day;
      if (ui.isTicketModalOpen?.() || ui.isCodexOpen?.()) ui.refreshFishingBoard(report,getSonarHotspots(),getForecastSummary());
      if (phase === 'caught' && lastCatchInfo && ui.isResultOpen?.() && lastCatchInfo.report?.day !== report.day) {
        lastCatchInfo.report = report;
        if (lastCatchInfo.landing.day !== report.day) lastCatchInfo.landing.offer = 0;
        ui.showCatchResult(lastCatchInfo);
      }
    });
  }

  function reelDown() {
    if (phase === 'waiting' && biteAlert) enterReelingPhase();
    else if (phase === 'showcase' && showcaseTimer >= 0.60) revealCatchResultCard();
  }

  // ---------- 12. 键盘、鼠标与窗口失焦事件监听 ----------
  function isTypingInField(ev) {
    const tag = ev?.target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(ev?.target?.isContentEditable);
  }

  function onKeyDown(e) {
    if (disposed || isTypingInField(e)) return;
    const modalOpen = Boolean(ui.isCodexOpen?.() || ui.isTicketModalOpen?.());
    if (player?.isInputLocked && !modalOpen && !ui.isResultOpen?.()) return;
    if (e.code === 'Escape' && isActive()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (ui.isTicketModalOpen()) ui.closeTicketModal();
      else if (ui.isCodexOpen()) ui.closeCodex();
      else cancel();
      return;
    }
    if (phase === 'idle' || modalOpen) return;

    const code = e.code;
    if (!['Space', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyC'].includes(code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (code === 'KeyC' && ['waiting', 'caught', 'missed'].includes(phase)) {
      openCodex('codex');
    } else if ((code === 'KeyF' || code === 'Space') && ['caught', 'retry', 'missed'].includes(phase)) {
      continueOrPromptTicket();
    } else if (code === 'Space') {
      if (!spaceHeld) {
        spaceHeld = true;
        reelDown();
      }
    } else if (code === 'KeyA' || code === 'ArrowLeft') steerKeys.add(code);
    else if (code === 'KeyD' || code === 'ArrowRight') steerKeys.add(code);
  }

  function onKeyUp(e) {
    if (e.code === 'Space') spaceHeld = false;
    steerKeys.delete(e.code);
  }
  function steerInput() {
    if (touchSteer) return touchSteer;
    const left = steerKeys.has('KeyA') || steerKeys.has('ArrowLeft');
    const right = steerKeys.has('KeyD') || steerKeys.has('ArrowRight');
    return Number(right) - Number(left);
  }
  function onPointerDown(e) {
    if (disposed || phase === 'idle' || e.button !== 0 || !e.isPrimary || player?.isInputLocked) return;
    if (ui.isCodexOpen?.() || ui.isTicketModalOpen?.()) return;
    if (e.target?.tagName !== 'CANVAS') return;
    waterPointer = e.pointerId;
    pointerHeld = true;
    reelDown();
  }

  function onPointerUp(e) {
    if (e.pointerId !== waterPointer) return;
    waterPointer = null;
    pointerHeld = false;
  }

  function onWindowBlur() {
    spaceHeld = false;
    pointerHeld = false;
    waterPointer = null;
    touchSteer = 0;
    steerKeys.clear();
  }


  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onWindowBlur);
    window.addEventListener('blur', onWindowBlur);
  }

  // ---------- 13. 每帧更新 ----------
  function updateAmbientClub(dt) {
    // 呼吸青柠交互地环脉冲
    const ringPulse = 1.0 + Math.sin(globalAnimClock * 2.8) * 0.06;
    floorHaloMat.opacity = 0.56 + Math.sin(globalAnimClock * 2.8) * 0.20;
    for (let i = 0; i < floorRingMeshes.length; i++) {
      const m = floorRingMeshes[i];
      if (m.visible) m.scale.set(ringPulse, 1, ringPulse);
    }

    // 接待员与驻场钓友轻量呼吸动画（仅在玩家 95m 内刷新，省 CPU）
    const px = player?.position?.x ?? CLUB_ANCHOR_X;
    const pz = player?.position?.z ?? CLUB_ANCHOR_Z;
    if (Math.hypot(px - CLUB_ANCHOR_X, pz - CLUB_ANCHOR_Z) <= 95) {
      for (let i = 0; i < ambientNpcs.length; i++) {
        const npc = ambientNpcs[i];
        if (npc.isAngler) {
          // 端座取景时，钓友的竿和浮漂容易被当成自己的。仅在本机控竿镜头内让出相邻视野。
          const show = !seatedActive || !activeBay || Math.hypot(
            px - (CLUB_ANCHOR_X + npc.bx * CLUB_COS + 10.25 * CLUB_SIN),
            pz - (CLUB_ANCHOR_Z - npc.bx * CLUB_SIN + 10.25 * CLUB_COS)
          ) > 3.25;
          npc.avatar.visible = npc.rodRoot.visible = npc.line.visible = npc.bobber.visible = show;
          if (show) poseAmbientAngler(npc, globalAnimClock);
        } else if (npc.avatar) {
          const rig = npc.avatar.userData?.rig;
          if (rig?.chest) {
            rig.chest.rotation.x = Math.sin(globalAnimClock * 2.1) * 0.025;
          }
          if (rig?.head) {
            rig.head.rotation.y = Math.sin(globalAnimClock * 0.9) * 0.16;
            rig.head.rotation.x = Math.sin(globalAnimClock * 1.4) * 0.03;
          }
          if (rig?.armR?.shoulder && rig?.armR?.elbow) {
            rig.armR.shoulder.rotation.set(-0.24 + Math.sin(globalAnimClock * 1.7) * 0.04, 0, 0.12);
            rig.armR.elbow.rotation.set(-0.48, 0, 0);
          }
          if (rig?.armL?.shoulder && rig?.armL?.elbow) {
            rig.armL.shoulder.rotation.set(-0.20, 0, -0.12);
            rig.armL.elbow.rotation.set(-0.42, 0, 0);
          }
        }
      }
    }

    // 涟漪环
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.age += dt;
      if (rp.age >= rp.life) ripples.splice(i, 1);
    }
    if (ripples.length > 0) {
      rippleMesh.visible = true;
      rippleMesh.count = ripples.length;
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const t = rp.age / rp.life;
        const sc = 0.48 + t * rp.maxScale;
        _dummy.position.set(rp.x, rp.y, rp.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(sc, 1, sc);
        _dummy.updateMatrix();
        rippleMesh.setMatrixAt(i, _dummy.matrix);
      }
      rippleMesh.instanceMatrix.needsUpdate = true;
      rippleMat.opacity = 0.65 * (1 - Math.min(1, ripples[0].age / ripples[0].life) * 0.5);
    } else {
      rippleMesh.count = 0;
      rippleMesh.visible = false;
    }

    // 水花珠 & 庆贺闪光粒子
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      if (d.age >= d.life) {
        drops.splice(i, 1);
        continue;
      }
      d.vy -= (d.gravity ?? 9.8) * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
    }
    if (drops.length > 0) {
      dropMesh.visible = true;
      dropMesh.count = drops.length;
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        const sc = d.size * (1 - (d.age / d.life) * 0.7);
        _dummy.position.set(d.x, d.y, d.z);
        _dummy.rotation.set(d.age * 5, d.age * 3, 0);
        _dummy.scale.setScalar(Math.max(0.05, sc));
        _dummy.updateMatrix();
        dropMesh.setMatrixAt(i, _dummy.matrix);
        if (typeof dropMesh.setColorAt === 'function') {
          _tmpColor.setHex(d.color || 0xdff6ff);
          dropMesh.setColorAt(i, _tmpColor);
        }
      }
      dropMesh.instanceMatrix.needsUpdate = true;
      if (dropMesh.instanceColor) dropMesh.instanceColor.needsUpdate = true;
    } else {
      dropMesh.count = 0;
      dropMesh.visible = false;
    }
  }

  let sonarTimer = 0;
  function update(dt) {
    if (disposed) return;
    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.08);
    globalAnimClock += step;
    updateAmbientClub(step);
    if ((reportTimer -= step) <= 0) {
      reportTimer = 2;
      const p = player?.position;
      // 公共钓台和大钓场同样要刷新空位，玩家离座后，远处来的访客也能坐下。
      if (isActive() || (p && !player.isIndoorLocked &&
          (Math.hypot(p.x - CLUB_ANCHOR_X, p.z - CLUB_ANCHOR_Z) < 70 ||
           FREE_PIER_CONFIGS.some(({ anchor }) => Math.hypot(p.x - anchor.x, p.z - anchor.z) < 42)))) {
        refreshReport();
      }
    }

    // 鱼情每秒检查一次即可，避免每帧重读装备和构造全部点位的说明。
    if ((sonarTimer -= step) <= 0) {
      sonarTimer = 1;
      const hot = getFishingGearState().hasSonar && getSonarHotspots().find(s=>s.isHotNow);
      sonarHotspotRingMesh.visible = Boolean(hot);
      if (hot) sonarHotspotRingMesh.position.set(hot.x, baseWaterY + .08, hot.z);
    }
    if (sonarHotspotRingMesh.visible) {
      const sPulse = 1 + Math.sin(globalAnimClock * 3) * .22;
      sonarHotspotRingMesh.scale.set(sPulse, 1, sPulse);
      sonarRingMat.opacity = .42 + Math.sin(globalAnimClock * 3) * .24;
    }

    if (phase === 'idle') return;
    syncDynamicBayAnchor();

    // 兜底驱动（仅当外部未接入 player.setExternalRide 或 player.update 未运行该帧时）
    if (!externalRideActive || lastExternalRideFrameClock < globalAnimClock - 0.12) {
      updatePlayerRodAndPose();
      if (!externalRideActive && engine?.camera && activeBay) {
        const targetFov = computeFishingCameraTargets(activeBay, _desiredCamPos, _desiredCamLook);
        if (!camInitialized) {
          camInitialized = true;
          _camPosSmooth.copy(_desiredCamPos);
          _camLookSmooth.copy(_desiredCamLook);
        } else {
          const alpha = 1 - Math.exp(-6.5 * step);
          _camPosSmooth.lerp(_desiredCamPos, alpha);
          _camLookSmooth.lerp(_desiredCamLook, alpha);
        }
        engine.camera.position.copy(_camPosSmooth);
        engine.camera.lookAt(_camLookSmooth);
        if (Math.abs(engine.camera.fov - targetFov) > 0.05) {
          engine.camera.fov = THREE.MathUtils.lerp(engine.camera.fov, targetFov, 1 - Math.exp(-6.5 * step));
          engine.camera.updateProjectionMatrix();
        }
      }
    }

    // 翻阅图鉴、购票弹窗或教学弹窗期间暂停咬钩与脱钩计时，不断线不踢下钓椅
    const pausedByOverlay = Boolean(
      ui.isCodexOpen?.() ||
      ui.isTicketModalOpen?.() ||
      (player?.isInputLocked && !ui.isResultOpen?.())
    );
    if (pausedByOverlay) {
      if (phase === 'casting' || phase === 'waiting' || phase === 'reeling') {
        const tip = computeRodTipWorld();
        updateFishingLine(tip, bobberMesh.position, 0.42);
      }
      if ((phase === 'showcase' || phase === 'caught') && activeShowcaseActor) {
        activeShowcaseActor.update?.(step, { swimSpeed: 0.9, excited: 0.6, flop: 0.25 });
      }
      return;
    }

    phaseTimer += step;
    const tip = computeRodTipWorld();
    const vipOn = currentCast?.vip;

    if (phase === 'casting') {
      const dur = 0.58;
      const t = Math.min(1, phaseTimer / dur);
      const ease = 1 - Math.pow(1 - t, 2);
      const arcH = Math.sin(t * Math.PI) * 2.4;
      _bobberPos.lerpVectors(tip, waterTarget, ease);
      _bobberPos.y += arcH;
      bobberMesh.position.copy(_bobberPos);
      bobberMesh.rotation.set(0, castYaw, (1 - t) * 0.55);
      vipBaitRingMesh.visible = false;

      updateFishingLine(tip, _bobberPos, 0.24 * (1 - t * 0.5));
      if (t >= 1) {
        enterWaitingPhase();
      }
      return;
    }

    if (phase === 'waiting') {
      waitRippleTimer -= step;
      if (waitRippleTimer <= 0) {
        waitRippleTimer = biteAlert ? 0.22 : 1.05;
        spawnRipple(waterTarget.x, waterTarget.y, waterTarget.z, biteAlert ? 3.8 : 2.3, 0.95);
      }

      if (!biteAlert) {
        _bobberPos.set(
          waterTarget.x,
          waterTarget.y + 0.04 + Math.sin(phaseTimer * 3.8) * 0.055,
          waterTarget.z
        );
        bobberMesh.position.copy(_bobberPos);
        bobberMesh.rotation.set(Math.sin(phaseTimer * 2.4) * 0.08, castYaw, 0);
        updateFishingLine(tip, _bobberPos, 0.52);

        if (vipOn) {
          vipBaitRingMesh.visible = true;
          const vp = 1.0 + Math.sin(globalAnimClock * 3.4) * 0.16;
          vipBaitRingMesh.position.set(waterTarget.x, waterTarget.y + 0.055, waterTarget.z);
          vipBaitRingMesh.scale.set(vp, 1, vp);
        } else {
          vipBaitRingMesh.visible = false;
        }

        if (phaseTimer >= waitDuration) {
          biteAlert = true;
          biteAlertTimer = 0;
          sound?.playBiteAlert?.();
          spawnRipple(waterTarget.x, waterTarget.y, waterTarget.z, 4.0, 1.0);
          spawnSplash(waterTarget.x, waterTarget.y, waterTarget.z, 12, 2.7);
          pushHudUpdate();
        }
      } else {
        biteAlertTimer += step;
        _bobberPos.set(
          waterTarget.x + Math.sin(biteAlertTimer * 32) * 0.09,
          waterTarget.y - 0.16 + Math.sin(biteAlertTimer * 28) * 0.06,
          waterTarget.z + Math.cos(biteAlertTimer * 26) * 0.09
        );
        bobberMesh.position.copy(_bobberPos);
        bobberMesh.rotation.set(0.32, castYaw, Math.sin(biteAlertTimer * 26) * 0.28);
        vipBaitRingMesh.visible = false;
        updateFishingLine(tip, _bobberPos, 0.10);
        pushHudUpdate();

        if (biteAlertTimer * 1000 >= currentCast.challenge.biteMs) {
          spawnRipple(waterTarget.x, waterTarget.y, waterTarget.z, 3.6, 0.9);
          failCast('错过咬钩。等浮漂下沉，再按一次提竿。');
        }
      }
      return;
    }

    if (phase === 'reeling') {
      const steering = steerInput();
      const holding = spaceHeld || pointerHeld;
      const mask = (holding ? REEL : 0) | (steering < 0 ? LEFT : steering > 0 ? RIGHT : 0);
      const previous = fight.state;
      fightAccumulator += step * HZ;
      while (fightAccumulator >= 1 && !fight.outcome) {
        if (!moves.length || moves[moves.length - 1][1] !== mask) moves.push([fight.tick, mask]);
        advanceFight(fight, mask);
        fightAccumulator--;
      }
      if (previous !== fight.state) {
        if (fight.state === 'warn') sound?.playBiteAlert?.();
        if (fight.state === 'rest' && fight.lastCounter) sound?.playCoinChime?.();
      }
      const inBand = Math.abs(fight.centre - fight.tension) <= fight.half;
      if (holding && inBand && (reelTickAccum += step) >= 0.18) {
        reelTickAccum = 0;
        sound?.playReelTick?.();
      }
      const surge = fight.state === 'run' || fight.state === 'dive';
      // 水面拉扯浮漂与水花（限制最大拉近比例 <= 0.36，始终保证在甲板前方开阔水面清晰可见！）
      const pullFrac = fight.progress * 0.29;
      const sway = (fight.flow - 0.5) * 3.4;
      const rightX = -Math.cos(castYaw);
      const rightZ = Math.sin(castYaw);
      _bobberPos.set(
        THREE.MathUtils.lerp(waterTarget.x, castOrigin.x, pullFrac) + rightX * sway,
        waterTarget.y - (fight.state === 'dive' ? 0.24 : 0.04) + Math.sin(phaseTimer * 16) * 0.06,
        THREE.MathUtils.lerp(waterTarget.z, castOrigin.z, pullFrac) + rightZ * sway
      );
      bobberMesh.position.copy(_bobberPos);
      bobberMesh.rotation.set(fight.state === 'dive' ? .22 : 0, castYaw, (fight.flow - .5) * 1.20);
      showHookedFish(step, previous);
      updateFishingLine(tip, _bobberPos, (1 - fight.tension) * 0.34);

      reelSplashAccum += step;
      if (reelSplashAccum >= (surge ? 0.15 : 0.32)) {
        reelSplashAccum = 0;
        spawnRipple(_bobberPos.x, waterTarget.y, _bobberPos.z, 2.9, 0.85);
        spawnSplash(_bobberPos.x, waterTarget.y, _bobberPos.z, 6, 2.3);
      }

      pushHudUpdate();

      if (fight.outcome === 'land') void completeCatch();
      else if (fight.outcome) failCast({
        escape: '连续两次没压住，鱼钻进了深水。冲刺时松开收线，按住反方向。',
        snap: '断线。张力过高，冲刺时松开收线，反向压竿。',
        slack: '脱钩。线太松，短按收线把张力拉回绿区。',
        timeout: '鱼逃进了深水。趁鱼力竭，在绿区内连续收线。',
      }[fight.outcome]);
      return;
    }

    if (phase === 'showcase' || phase === 'caught') {
      showcaseTimer += step;
      const sx = activeBay.seatWorldPos.x;
      const sy = activeBay.seatWorldPos.y;
      const sz = activeBay.seatWorldPos.z;
      const fwdX = Math.sin(castYaw);
      const fwdZ = Math.cos(castYaw);

      _holdPos.set(sx + fwdX * 0.48, sy + 1.16, sz + fwdZ * 0.48);

      if (activeShowcaseActor?.group) {
        const g = activeShowcaseActor.group;
        if (showcaseTimer < 0.68) {
          const t = showcaseTimer / 0.68;
          const ease = 1 - Math.pow(1 - t, 2);
          const arc = .5 * 9.8 * .68 * .68 * t * (1 - t);
          g.scale.setScalar(THREE.MathUtils.lerp(liftScale, heldScale, ease));
          g.position.set(
            THREE.MathUtils.lerp(liftStart.x, _holdPos.x, ease),
            THREE.MathUtils.lerp(liftStart.y, _holdPos.y, ease) + arc,
            THREE.MathUtils.lerp(liftStart.z, _holdPos.z, ease)
          );
          // 跃起并顺滑旋正至 castYaw（宽面/正面正对前侧镜头，鱼头绝不扎进玩家胸口！）
          g.rotation.set(0.14 * (1 - t), THREE.MathUtils.lerp(breakYaw, castYaw, ease), Math.sin(t * Math.PI) * 0.35);
        } else {
          g.scale.setScalar(heldScale);
          const wiggleYaw = Math.sin(globalAnimClock * 4.6) * 0.14;
          const wiggleRoll = Math.sin(globalAnimClock * 7.8) * 0.08;
          g.position.set(_holdPos.x, _holdPos.y + Math.sin(globalAnimClock * 4.2) * 0.028, _holdPos.z);
          g.rotation.set(0.05, castYaw + wiggleYaw, wiggleRoll);

          if (phase === 'showcase') {
            dripTimer += step;
            if (dripTimer >= 0.14) {
              dripTimer = 0;
              // 特写中只让水珠从鱼腹下滑，保留脸和鱼身的完整轮廓。
              for (const side of [-1, 1]) {
                const dx = side * (.08 + Math.random() * .16);
                if (drops.length >= MAX_DROPS) drops.shift();
                drops.push({
                  x: g.position.x + fwdZ * dx, y: g.position.y - .055, z: g.position.z - fwdX * dx,
                  vx: fwdZ * dx * .4, vy: -.08, vz: -fwdX * dx * .4, gravity: 5.6,
                  age: 0, life: .28 + Math.random() * .10, size: .10 + Math.random() * .14,
                  color: lastCatchInfo?.rarity === 'boss' ? 0xffe4ad : 0xe8fbff,
                });
              }
            }
          }
        }
        activeShowcaseActor.update?.(step, {
          swimSpeed: 1.5,
          excited: 1.0,
          flop: phase === 'showcase' ? 1.0 : 0.42,
        });
      }

      if (phase === 'showcase' && showcaseTimer >= SHOWCASE_DURATION) {
        revealCatchResultCard();
      }
    }
  }

  // ---------- 14. 公共交互与状态查询接口 ----------
  function isActive() {
    return Boolean(phase !== 'idle' || ui.isCodexOpen?.() || ui.isTicketModalOpen?.());
  }

  function isCodexOpen() {
    return Boolean(ui.isCodexOpen?.());
  }

  function isTicketModalOpen() {
    return Boolean(ui.isTicketModalOpen?.());
  }

  function canWildFishAt(pos = null) {
    return detectWildShoreSpot(pos, { force: true });
  }

  function startWildFishing(pos = null) {
    if (disposed || isActive()) return false;
    if (player?.mode && player.mode !== 'foot') return false;
    const wildSpot = detectWildShoreSpot(pos || player?.position, { force: true });
    if (!wildSpot) return false;
    const wildBay = buildWildShoreBay(wildSpot);
    return beginCastOnBay(wildBay, true);
  }

  /** 百里柳江派对游艇船尾江心深水区专属鱼王钓位（+30% 传说鱼王概率！） */
  function startYachtFishing({
    seatPos,
    waterTarget: wt,
    faceWaterYaw = 0,
    bossBonusPct = 30,
    yachtName = '百里柳江双层派对游艇',
    getLiveAnchor = null,
    keepCruising = false,
    onFinishYachtFishing = null,
  } = {}) {
    if (disposed || isActive()) return false;
    if (!seatPos || !wt) return false;
    const yachtBay = {
      id: 'yacht-deep-river-bay',
      bayNo: '深水',
      label: keepCruising ? `${yachtName} · 巡航深水钓位` : `${yachtName} · 江心鱼王钓位`,
      shortBayLabel: keepCruising ? '游艇巡航深水钓位' : '游艇江心深水钓位',
      spotId: 'yacht-deep-river',
      spotName: '游艇江心深水区',
      spotFullName: `${yachtName} · 江心深水鱼王钓位`,
      spotFree: true,
      isWild: false,
      isYacht: true,
      keepCruising: Boolean(keepCruising),
      getLiveAnchor: typeof getLiveAnchor === 'function' ? getLiveAnchor : null,
      bossBonusPct: Math.max(0, Number(bossBonusPct) || 30),
      spotBonusShort: `深水鱼王 +${Math.max(0, Number(bossBonusPct) || 30)}%`,
      npcOccupied: false,
      faceWaterYaw: Number(faceWaterYaw) || 0,
      facingYaw: Number(faceWaterYaw) || 0,
      seatWorldPos: new THREE.Vector3(Number(seatPos.x) || 0, Number(seatPos.y) || baseWaterY + 0.8, Number(seatPos.z) || 0),
      standExitPos: new THREE.Vector3(Number(seatPos.x) || 0, Number(seatPos.y) || baseWaterY + 0.8, Number(seatPos.z) || 0),
      approachWorldPos: new THREE.Vector3(Number(seatPos.x) || 0, Number(seatPos.y) || baseWaterY + 0.8, Number(seatPos.z) || 0),
      waterX: Number(wt.x) || 0,
      waterY: Number.isFinite(Number(wt.y)) ? Number(wt.y) : baseWaterY,
      waterZ: Number(wt.z) || 0,
      chairCircleId: null,
      chairCircleDef: null,
      floorRingMesh: null,
      onFinishYachtFishing: typeof onFinishYachtFishing === 'function' ? onFinishYachtFishing : null,
    };
    return beginCastOnBay(yachtBay, true);
  }

  function isNearSpot(pos = null) {
    const p = pos || player?.position;
    if (!p) return false;
    return isNearStockPanel(p) || isNearReceptionDesk(p) || Boolean(findNearestOpenBay(p)) || Boolean(detectWildShoreSpot(p));
  }

  function getInteractPrompt(pos = null) {
    if (disposed || isActive()) return null;
    if (player?.mode && player.mode !== 'foot') return null;
    const p = pos || player?.position;
    if (!p) return null;

    if (isNearStockPanel(p)) {
      return { key: 'F', label: '今日放鱼 · 余量与单尾榜', spotId: CLUB_ID, targetType: 'board' };
    }
    if (isNearReceptionDesk(p)) {
      const pass = getActivePass();
      const suffix = pass.active ? `（${formatPassBadgeLabel(pass)}）` : '';
      return {
        key: 'F',
        label: `龙城大钓场 · 今日放鱼 / 单尾榜 / 购票${suffix}`,
        spotId: FISHING_CLUB_INFO.id,
        targetType: 'reception',
      };
    }

    const bay = findNearestOpenBay(p);
    if (bay) {
      if (!bayRequiresTicket(bay)) {
        const bonusTag = bay.spotBonusShort ? ` · ${bay.spotBonusShort}` : '';
        return {
          key: 'F',
          label: `坐下免费垂钓 · ${bay.spotName} ${bay.bayNo}号位（免费${bonusTag}）`,
          spotId: bay.spotId,
          bayId: bay.id,
          bayNo: bay.bayNo,
          free: true,
          targetType: 'bay',
        };
      }

      const pass = getActivePass();
      if (pass.active) {
        const passStr = pass.vipUnlimited ? 'VIP畅钓' : `剩${pass.remainingCasts}杆`;
        return {
          key: 'F',
          label: `开钓 · ${ZONES[zoneIndex(bay.bayNo)].name} ${bay.bayNo} 号位（${passStr}）`,
          spotId: bay.spotId,
          bayId: bay.id,
          bayNo: bay.bayNo,
          free: false,
          targetType: 'bay',
        };
      }
      return {
        key: 'F',
        label: `${ZONES[zoneIndex(bay.bayNo)].name} ${bay.bayNo} 号位 · 购票入场（15 柳币起）`,
        spotId: bay.spotId,
        bayId: bay.id,
        bayNo: bay.bayNo,
        needsTicket: true,
        free: false,
        targetType: 'bay',
      };
    }

    // 随地亲水野钓提示：步行靠近百里柳江任意开阔岸边即可免费支杆
    const wildSpot = detectWildShoreSpot(p);
    if (wildSpot) {
      return {
        key: 'F',
        label: '随地支杆野钓 · 百里柳江岸边（免费）',
        spotId: 'wild-shore',
        free: true,
        isWild: true,
        targetType: 'wild',
      };
    }

    return null;
  }

  function triggerInteract() {
    if (disposed) return false;
    if (['missed', 'caught', 'retry'].includes(phase) && activeBay && !ui.isCodexOpen() && !ui.isTicketModalOpen()) {
      return continueOrPromptTicket();
    }
    if (isActive()) return false;
    if (player?.mode && player.mode !== 'foot') return false;

    const p = player?.position || { x: 0, y: 0, z: 0 };
    if (isNearStockPanel(p)) {
      openCodex('spots');
      return true;
    }
    if (isNearReceptionDesk(p)) {
      pendingSeatBay = null;
      return openTicketDesk();
    }

    const bay = findNearestOpenBay(p);
    if (bay) {
      return beginCastOnBay(bay, true);
    }

    const wildSpot = detectWildShoreSpot(p, { force: true });
    if (wildSpot) {
      const wildBay = buildWildShoreBay(wildSpot);
      return beginCastOnBay(wildBay, true);
    }

    return false;
  }

  function getClubEntrancePos() {
    return {
      x: entranceWorldPos.x,
      y: entranceWorldPos.y,
      z: entranceWorldPos.z,
      yaw: CLUB_YAW,
    };
  }

  function onCatch(fn) {
    if (typeof fn !== 'function') return () => {};
    catchListeners.add(fn);
    return () => catchListeners.delete(fn);
  }

  function getState() {
    const prog = getFishingProgress();
    const rod = getActiveRod();
    const pass = getActivePass();
    const unlockedCount = Object.keys(prog.catalog || {}).filter((k) => prog.catalog[k] > 0).length;
    const isFreeNow = activeBay ? !bayRequiresTicket(activeBay) : false;
    return {
      phase,
      active: phase !== 'idle',
      isActive: isActive(),
      failure,
      report: angling.read(),
      fight: fight ? { ...fight } : null,
      seated: seatedActive,
      externalRideActive,
      codexOpen: isCodexOpen(),
      ticketModalOpen: isTicketModalOpen(),
      resultOpen: Boolean(ui.isResultOpen?.()),
      rodLevel: rod.level,
      rodName: rod.name,
      spotId: activeBay?.spotId || FISHING_CLUB_INFO.id,
      spotName: activeBay?.spotName || FISHING_CLUB_INFO.shortName,
      spotFree: isFreeNow,
      isWildFishing: Boolean(activeBay?.isWild),
      bayId: activeBay?.id || '',
      bayNo: activeBay?.bayNo || '',
      bayLabel: activeBay?.label || '',
      spotCount: resolvedSpots.length,
      totalBayCount: openBays.length,
      pass,
      passLabel: formatBayPassLabel(activeBay, pass),
      biteAlert,
      barPos: fight?.tension || 0,
      barSize: (fight?.half || 0) * 2,
      fishPos: fight?.centre || 0,
      progress: fight?.progress || 0,
      isOverlapping: fight ? Math.abs(fight.centre - fight.tension) <= fight.half : false,
      currentItem: hookedItem,
      lastCatch: lastCatchInfo,
      totalCaught: prog.totalCaught,
      unlockedCount,
      catalogSize: FISHING_CATALOG.length,
      waterTarget: { x: waterTarget.x, y: waterTarget.y, z: waterTarget.z },
      bobberWorldPos: bobberMesh.visible
        ? { x: bobberMesh.position.x, y: bobberMesh.position.y, z: bobberMesh.position.z }
        : null,
      rodWorldDir: rodGroup.visible
        ? { x: _rodDirWorld.x, y: _rodDirWorld.y, z: _rodDirWorld.z }
        : null,
      showcaseWorldPos: activeShowcaseActor?.group
        ? {
            x: activeShowcaseActor.group.position.x,
            y: activeShowcaseActor.group.position.y,
            z: activeShowcaseActor.group.position.z,
          }
        : null,
      clubEntrancePos: getClubEntrancePos(),
      receptionInteractPos: {
        x: receptionInteractPos.x,
        y: receptionInteractPos.y,
        z: receptionInteractPos.z,
      },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    close();

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onWindowBlur);
      window.removeEventListener('blur', onWindowBlur);
    }

    for (const pid of registeredProviderIds) {
      collision?.unregisterCustomSurfaceProvider?.(pid);
    }
    registeredProviderIds.length = 0;
    for (const sid of dynamicObstacleSourceIds) {
      obstacleGrid?.removeDynamicSource?.(sid);
    }
    dynamicObstacleSourceIds.length = 0;
    for (const id of dynamicCircleIds) {
      collision?.removeDynamicCircle?.(id);
    }
    dynamicCircleIds.length = 0;
    for (const id of dynamicObbIds) {
      collision?.removeDynamicOBB?.(id);
    }
    dynamicObbIds.length = 0;

    catchListeners.clear();
    ui.dispose();

    clearShowcaseActor();
    lineGeo.dispose();
    lineMat.dispose();
    for (const g of npcLinesToDispose) g.dispose();
    npcLinesToDispose.length = 0;
    npcRodMat.dispose();
    npcLineMat.dispose();
    dropGeo.dispose();
    dropMat.dispose();
    rippleMat.dispose();
    clubPbrMat.dispose();
    clubDeckMat.dispose();
    clubGlowMat.dispose();
    floorHaloMat.dispose();
    vipBaitRingMat.dispose();
    sonarRingMat.dispose();
    rodMat.dispose();
    bobberMat.dispose();
    for (const m of ownedSignMats) {
      m?.dispose?.();
    }
    ownedSignMats.length = 0;

    safeDisposeInstance(group);
    if (group.parent) group.parent.remove(group);
  }

  function getSightlineAnchor() {
    if (!seatedActive && phase === 'idle') return null;
    const p = activeBay?.seatWorldPos || FISHING_CLUB_INFO.anchor;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
    const wt = activeBay?.waterTargetWorldPos || activeBay?.waterTarget || null;
    const tx = Number.isFinite(wt?.x) ? wt.x : (Number.isFinite(activeBay?.waterX) ? activeBay.waterX : p.x);
    const ty = Number.isFinite(wt?.y)
      ? wt.y + 0.5
      : (Number.isFinite(activeBay?.waterY) ? activeBay.waterY + 0.5 : (p.y || -2.0) + 0.6);
    const tz = Number.isFinite(wt?.z) ? wt.z : (Number.isFinite(activeBay?.waterZ) ? activeBay.waterZ : p.z);
    return {
      x: p.x,
      y: (p.y || -2.0) + 1.0,
      z: p.z,
      targetX: tx,
      targetY: ty,
      targetZ: tz,
      radius: 18,
    };
  }

  return {
    group,
    spots: resolvedSpots,
    bays: allResolvedBays,
    clubInfo: FISHING_CLUB_INFO,
    getSightlineAnchor,
    getSpots,
    getSpotById,
    getSpotEntrancePos,
    teleportToSpot,
    getClubEntrancePos,
    canWildFishAt,
    startWildFishing,
    startYachtFishing,
    buySonarFinder: handleBuySonar,
    buySpecialBait: handleBuyBait,
    equipSpecialBait: handleEquipBait,
    getFishingGearState,
    getSonarHotspots,
    getActiveBountyOrder,
    selectRod: handleSelectRod,
    setLuckBuffProvider(fn) {
      luckBuffProvider = typeof fn === 'function' ? fn : null;
    },
    openTicketDesk,
    buyPass,
    getActivePass,
    update,
    isActive,
    isCodexOpen,
    isTicketModalOpen,
    isNearSpot,
    getInteractPrompt,
    triggerInteract,
    openCodex,
    close,
    cancel,
    onCatch,
    getState,
    setLeaderboardClient(client) {
      lbClient = client || null;
    },
    dispose,
  };
}
