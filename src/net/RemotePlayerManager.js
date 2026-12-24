import {
  INTERP_DELAY_MS,
  DEFAULT_TICK_INTERVAL_MS,
  MAX_EXTRAPOLATE_MS,
  MIN_SNAP_STEP_MS,
  TELEPORT_SNAP_DIST_SQ,
  TELEPORT_SNAP_VERT_DIST,
  CRIT_DAMP_OMEGA,
  PRIORITY_CRIT_DAMP_OMEGA,
  shortestAngleDiff,
  smoothAirborneHeight,
  decayCriticallyDampedOffset,
  injectCriticallyDampedCorrection,
  createAdaptiveClockState,
  resetAdaptiveClockState,
  updateAdaptiveClockOnPacket,
  advanceAdaptivePlaybackClock,
  resumeAfterIdle,
  stationaryJumpFloor,
  evaluatePeerPathAt,
} from './RemoteMotion.js';
import * as THREE from 'three';
import { journeyTitle } from '../game/CityNotes.js';
import { createStreetAvatar, DEFAULT_LOOK, FEMALE_DEFAULT_LOOK, PASSENGER_LOOKS } from '../player/StreetAvatar.js';
import { createNinebotScooter } from '../player/NinebotScooter.js';
import { createMotocompo } from '../player/Motocompo.js';
import { classicMotoFactories } from '../player/MotorcyclesClassic.js';
import { performanceMotoFactories } from '../player/MotorcyclesPerformance.js';
import { createAE86 } from '../player/AE86Car.js';
import { createWulingMiniEV } from '../player/WulingMiniEV.js';
import { createBaojunE100 } from '../player/BaojunE100.js';
import { createYepCamper } from '../player/YepCamper.js';
import { createGubuNightVan } from '../player/GubuNightVan.js';
import { createFlowerTruck } from '../player/LiujiangFlowerTruck.js';
import { collectorFactories } from '../player/GarageCollectorCars.js';
import { EMOTE_BY_ID } from '../player/Emotes.js';
import { getVehicleDef, isTwoWheelerVehicle } from '../player/VehicleRegistry.js';
import { markShared, mergeWithVertexColors } from '../player/ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { createDriftSmokeSystem } from '../player/DriftSmokeSystem.js';
import {
  applyVehicleMods as applyVehicleMods3D,
  updateVehicleMods as updateVehicleMods3D,
  disposeVehicleMods as disposeVehicleMods3D,
  getVehicleSmokeId,
} from '../player/VehicleModSystem.js';
import { getTitleFrameDef, getChatBubbleDef, getSummonVfxDef } from '../player/WardrobeCatalog.js';
import { createCompanionPetInstance } from '../player/CompanionPetSystem.js';
import { createWatercraftModel } from '../game/WatercraftSystem.js';
import {
  getVehicleFootprintById,
  isOBBIntersectingProtectionZone,
  isPointInProtectionZone,
  isSegmentIntersectingOBB3D,
} from '../game/VenueProtectionZones.js';
import {
  NET_FLAG_HEADLIGHTS,
  NET_FLAG_HAZARDS,
  NET_FLAG_BRAKING,
  NET_FLAG_DRIFTING,
  NET_FLAG_REVERSING,
  NET_FLAG_WHEELIE,
  NET_FLAG_CROUCH,
  NET_FLAG_UMBRELLA_OPEN,
  NET_FLAG_UMBRELLA_EXPLICIT,
  NET_FLAG_LIGHTS_EXPLICIT,
  NET_FLAG_CRASHED,
  NET_FLAG_FISHING,
  NET_FLAG_FISHING_CAST,
  NET_FLAG_SWIMMING,
  NET_FLAG_SWIM_SPRINT,
  NET_FLAG_BAR_DJ,
  NET_FLAG_BAR_SITTING,
  restFromFlags,
  NET_FLAG_BAR_SIP,
  NET_FLAG_BAR_TOAST,
  NET_FLAG_BAR_DANCE,
  decodeBarTipsyStage,
  decodeParkourState,
  PV_FLAG_HEADLIGHTS,
  PV_FLAG_HAZARDS,
  PV_FLAG_ACCESSORY_OPEN,
  PV_FLAG_MOTO_OUT,
  PV_FLAG_TIPPED,
  PV_FLAG_TIP_NEG,
} from './NetSyncFlags.js';

// 保留原来的运动计算导出，测试与回放工具可单独引入不依赖 Three.js 的 RemoteMotion。
export {
  HERMITE_DEFAULTS,
  shortestAngleDiff,
  lerpAngle,
  dampExtrapolateMs,
  computeHermiteTangents,
  smoothAirborneHeight,
  evalHermiteSegment,
  evalExtrapolatedPose,
  decayCriticallyDampedOffset,
  injectCriticallyDampedCorrection,
  createAdaptiveClockState,
  resetAdaptiveClockState,
  updateAdaptiveClockOnPacket,
  advanceAdaptivePlaybackClock,
} from './RemoteMotion.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 远程联机玩家 3D 表现管理器（RemotePlayerManager）
 *
 * - 60fps C1 三次埃尔米特样条（Cubic Hermite Spline）插值 + 自适应抖动播放时钟（85–280ms）+ 临界阻尼误差平滑（ω=13 rad/s）+ 零 shift 头指针
 * - 地面防下沉保护（grounded 垂直曲线不低于 min(a.y, b.y) - 0.02m）、大位移（>45m 或垂直 >18m）瞬移直切
 * - 复用 StreetAvatar 单壳合批原型与 16 关节骨骼动画（步行/奔跑/跳跃/表情/骑乘/驾驶）
 * - 视锥感知动画跳过（屏幕外远端玩家仍平滑插值坐标与朝向，转身即见无缝动画）
 * - 时间预算化分帧构建（每帧 <= 2.5ms 统一调度角色、昵称牌与载具外壳构建，杜绝百人进场卡顿）
 * - 3.5s 短暂宽限池（最多 8 人），防止 AOI 边界来回抖动反复销毁重建 GPU 资源
 * - 共享远端载具外壳几何体与全局缓存材质，修复全 23 款车型 ID 映射
 * - 严格遵守碰撞契约：所有远程玩家及附属载具网格均显式标记 obstacle = false，严禁卡门堵路
 * - 严格跳过平面水面倒影与 Sprite 描边污染，离开宽限期时彻底销毁私有 GPU 资源，零显存泄漏
 */

const LOD0_DIST_SQ = 32 * 32;
// Independent of the avatar and of the far proxy budget. The 4 m band
// prevents detail swaps on every tick when the observer stops at an edge.
const ROAD_DETAIL_METERS = Object.freeze({
  mobile: { car: 22, bike: 16 },
  balanced: { car: 27, bike: 20 },
  high: { car: 32, bike: 24 },
});
export function roadDetailLevel(id, tier, distSq, previous) {
  const ranges = ROAD_DETAIL_METERS[tier] || ROAD_DETAIL_METERS.high;
  const radius = (isTwoWheelerVehicle(id) ? ranges.bike : ranges.car) +
    (previous === 1 ? -2 : previous === 0 ? 2 : 0);
  return distSq > radius * radius ? 1 : 0;
}

const OUTLINE_DIST_SQ = 22 * 22;
const FRUSTUM_ALWAYS_ANIMATE_DIST_SQ = 4 * 4;
const CHAT_BUBBLE_DURATION = 6.0;
const CHAT_BUBBLE_FADE = 0.8;
const TIP_BANNER_DURATION = 3.2;
const TIP_BANNER_FADE = 0.75;
const BUSK_NOTE_INTERVAL = 2.8;
const MAX_BUSK_STATES = 128;
const BURST_DURATION = 2.1;
const BUILD_BUDGET_MS = 2.5;
const GRACE_POOL_MS = 3500;
const MAX_GRACE_POOL = 8;

const MAX_VISIBLE_PEERS_BY_TIER = Object.freeze({
  mobile: 14,
  balanced: 24,
  high: 40,
});
const MAX_OUTLINE_PEERS_BY_TIER = Object.freeze({
  mobile: 0,
  balanced: 8,
  high: 12,
});
const MAX_VISIBLE_REMOTE_PETS_BY_TIER = Object.freeze({
  mobile: 4,
  balanced: 6,
  high: 10,
});
const REMOTE_PET_DIST_SQ = 30 * 30;
const MAX_REMOTE_PETS_BUILT_PER_FRAME = 2;
const QUALITY_TIER_RANK = Object.freeze({
  mobile: 0,
  balanced: 1,
  high: 2,
});
const MAX_CHAT_BUBBLES_PER_FRAME = 2;
const MAX_PENDING_CHAT_BUBBLES = 12;
const CHAT_BUBBLE_QUEUE_STALE_MS = 4000;
const HIGH_DETAIL_VEH_DIST_SQ_BY_TIER = Object.freeze({
  mobile: 36 * 36,
  balanced: 56 * 56,
  high: 76 * 76,
});
// 超出滞回距离再降回轻量壳（比升级距离多出约 16~20m 缓冲带），杜绝临界点来回抖动
const REAL_VEH_DEMOTE_DIST_SQ_BY_TIER = Object.freeze({
  mobile: 52 * 52,
  balanced: 74 * 74,
  high: 96 * 96,
});
const MAX_REAL_VEHICLES_BY_TIER = Object.freeze({
  mobile: 10,
  balanced: 20,
  high: 36,
});
const REAL_VEH_REBALANCE_INTERVAL_MS = 550;
const REAL_VEH_SWAP_HYSTERESIS_M = 8;
const MAX_REAL_VEHICLES_PER_FRAME = 2;

function detectDefaultQualityTier() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return 'high';
  const ua = navigator.userAgent || '';
  const isIpad = /iPad/i.test(ua) || ((navigator.maxTouchPoints || 0) > 1 && /Macintosh/i.test(ua));
  if (isIpad) return 'balanced';
  if (/Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|HarmonyOS|Mobile|Tablet/i.test(ua)) {
    return 'mobile';
  }
  const shortEdge = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  if (shortEdge > 0 && shortEdge <= 820 && (navigator.maxTouchPoints || 0) > 0) {
    return 'mobile';
  }
  return 'high';
}

const INTERACT_ICON_MAP = Object.freeze({
  wave: '👋',
  greet: '👋',
  heart: '❤️',
  like: '❤️',
  noodle: '🍜',
  luosifen: '🍜',
  horn: '📢',
  honk: '📢',
  cheer: '🎉',
});

function markPassthrough(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.userData) obj.userData = {};
    obj.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
  });
}

// ---------- 模块级共享远端玩家半透明晴空蓝雨伞（零重复几何体/材质，与本机玩家视觉完全一致） ----------
let sharedRemoteUmbrellaAssets = null;
let sharedRemoteSparklerAssets = null;

function getSharedRemoteSparklerAssets() {
  if (sharedRemoteSparklerAssets) return sharedRemoteSparklerAssets;
  const stickGeo = markShared(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6));
  const stickMat = markShared(new THREE.MeshBasicMaterial({ color: 0xd1d5db }));
  const tipGeo = markShared(new THREE.OctahedronGeometry(0.055, 0));
  const tipMat = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xffe478,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  sharedRemoteSparklerAssets = { stickGeo, stickMat, tipGeo, tipMat };
  return sharedRemoteSparklerAssets;
}

function getSharedRemoteUmbrellaAssets(materials) {
  if (sharedRemoteUmbrellaAssets) return sharedRemoteUmbrellaAssets;

  const frameParts = [];
  const jCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(0, -0.04, 0),
    new THREE.Vector3(0, -0.105, -0.015),
    new THREE.Vector3(0, -0.132, -0.055),
    new THREE.Vector3(0, -0.112, -0.092),
    new THREE.Vector3(0, -0.078, -0.096),
  ]);
  frameParts.push({ geo: new THREE.TubeGeometry(jCurve, 12, 0.0135, 6, false), color: 0xc59656, disposeSource: true });

  const shaft = new THREE.CylinderGeometry(0.0085, 0.0095, 0.98, 6);
  shaft.translate(0, 0.565, 0);
  frameParts.push({ geo: shaft, color: 0xb6c2ce, disposeSource: true });

  const tip = new THREE.CylinderGeometry(0.0045, 0.01, 0.068, 6);
  tip.translate(0, 1.075, 0);
  frameParts.push({ geo: tip, color: 0xb8894c, disposeSource: true });

  const runner = new THREE.CylinderGeometry(0.017, 0.017, 0.034, 8);
  runner.translate(0, 0.81, 0);
  frameParts.push({ geo: runner, color: 0x3b444d, disposeSource: true });

  const RIBS = 8;
  const canopyR = 0.57;
  const crownY = 1.045;
  const rimY = 0.815;
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ca * 0.015, crownY, sa * 0.015),
      new THREE.Vector3(ca * (canopyR * 0.36), crownY - 0.032, sa * (canopyR * 0.36)),
      new THREE.Vector3(ca * (canopyR * 0.72), crownY - 0.112, sa * (canopyR * 0.72)),
      new THREE.Vector3(ca * canopyR, rimY, sa * canopyR),
    ]);
    frameParts.push({ geo: new THREE.TubeGeometry(ribCurve, 7, 0.0052, 4, false), color: 0xc4cfd9, disposeSource: true });

    const strutCurve = new THREE.LineCurve3(
      new THREE.Vector3(ca * 0.016, 0.81, sa * 0.016),
      new THREE.Vector3(ca * (canopyR * 0.44), crownY - 0.048, sa * (canopyR * 0.44))
    );
    frameParts.push({ geo: new THREE.TubeGeometry(strutCurve, 1, 0.004, 4, false), color: 0xa6b2be, disposeSource: true });

    const bead = new THREE.SphereGeometry(0.0095, 5, 4);
    bead.translate(ca * (canopyR + 0.008), rimY - 0.004, sa * (canopyR + 0.008));
    frameParts.push({ geo: bead, color: 0xe8eff5, disposeSource: true });
  }

  const frameGeo = markShared(mergeWithVertexColors(frameParts, { name: 'SharedRemoteUmbrellaFrame' }));

  const profile = [
    new THREE.Vector2(0.012, crownY + 0.004),
    new THREE.Vector2(canopyR * 0.24, crownY - 0.014),
    new THREE.Vector2(canopyR * 0.52, crownY - 0.058),
    new THREE.Vector2(canopyR * 0.8, crownY - 0.136),
    new THREE.Vector2(canopyR + 0.006, rimY + 0.004),
  ];
  const canopyGeo = new THREE.LatheGeometry(profile, RIBS);
  const cPos = canopyGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const px = cPos.getX(i);
    const py = cPos.getY(i);
    const pz = cPos.getZ(i);
    if (Math.hypot(px, pz) > canopyR * 0.88) {
      const ang = Math.atan2(pz, px);
      cPos.setY(i, py + Math.abs(Math.sin(ang * RIBS * 0.5)) * 0.016);
    }
  }
  canopyGeo.computeVertexNormals();
  markShared(canopyGeo);

  const isClayInit = materials?.mode === 'clay';
  const frameMat = markShared(
    new THREE.MeshToonMaterial({
      color: isClayInit ? 0xded9cf : 0xffffff,
      vertexColors: !isClayInit,
      gradientMap: getAnimeToonGradient('crisp3'),
    })
  );
  const canopyMat = markShared(
    new THREE.MeshBasicMaterial({
      color: 0xbfe6ff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  canopyMat.visible = !isClayInit;
  canopyMat.userData = { ...(canopyMat.userData || {}), isAnimeGlass: true };

  materials?.onModeChange?.((mode) => {
    const isClay = mode === 'clay';
    frameMat.vertexColors = !isClay;
    frameMat.color.setHex(isClay ? 0xded9cf : 0xffffff);
    frameMat.needsUpdate = true;
    canopyMat.visible = !isClay;
  });

  sharedRemoteUmbrellaAssets = { frameGeo, canopyGeo, frameMat, canopyMat };
  return sharedRemoteUmbrellaAssets;
}

function createRemoteUmbrella(materials) {
  const assets = getSharedRemoteUmbrellaAssets(materials);
  const group = new THREE.Group();
  group.name = 'RemotePlayerUmbrella';
  group.visible = false;
  group.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player umbrella
  group.userData.skipAnimeOutline = true;
  group.userData.skipPlanarReflection = true;

  const frameMesh = new THREE.Mesh(assets.frameGeo, assets.frameMat);
  frameMesh.name = 'RemotePlayerUmbrella_Frame';
  frameMesh.castShadow = false;
  frameMesh.receiveShadow = false;
  frameMesh.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player umbrella
  frameMesh.userData.skipAnimeOutline = true;
  frameMesh.userData.skipPlanarReflection = true;
  group.add(frameMesh);

  const canopyMesh = new THREE.Mesh(assets.canopyGeo, assets.canopyMat);
  canopyMesh.name = 'RemotePlayerUmbrella_Canopy';
  canopyMesh.castShadow = false;
  canopyMesh.receiveShadow = false;
  canopyMesh.renderOrder = 3;
  canopyMesh.userData.isAnimeGlass = true;
  canopyMesh.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player umbrella
  canopyMesh.userData.skipAnimeOutline = true;
  canopyMesh.userData.skipPlanarReflection = true;
  group.add(canopyMesh);

  return group;
}

function attachRemoteUmbrellaToAvatar(umbrella, avatar) {
  const hand = avatar?.userData?.rig?.armR?.hand;
  if (!umbrella || !hand) return false;
  if (umbrella.parent) umbrella.parent.remove(umbrella);
  umbrella.position.set(0.015, -0.025, 0.02);
  umbrella.rotation.set(Math.PI * 0.5 - 0.15, 0, -0.12);
  hand.add(umbrella);
  return true;
}

// ---------- 模块级共享远端玩家碳素鱼竿（零重复几何体/材质，钓鱼状态自动持杆挥竿） ----------
let sharedRemoteRodAssets = null;

function getSharedRemoteRodAssets(materials) {
  if (sharedRemoteRodAssets) return sharedRemoteRodAssets;
  const parts = [];
  const grip = new THREE.CylinderGeometry(0.016, 0.018, 0.3, 6);
  grip.translate(0, 0.12, 0);
  parts.push({ geo: grip, color: 0xb9854a, disposeSource: true });
  const blank = new THREE.CylinderGeometry(0.0045, 0.013, 2.35, 6);
  blank.translate(0, 1.44, 0);
  parts.push({ geo: blank, color: 0x202731, disposeSource: true });
  const tip = new THREE.CylinderGeometry(0.0025, 0.0045, 0.36, 5);
  tip.translate(0, 2.79, 0);
  parts.push({ geo: tip, color: 0xccf73a, disposeSource: true });

  const geo = markShared(mergeWithVertexColors(parts, { name: 'SharedRemoteFishingRod' }));
  const isClayInit = materials?.mode === 'clay';
  const mat = markShared(
    new THREE.MeshToonMaterial({
      color: isClayInit ? 0xded9cf : 0xffffff,
      vertexColors: !isClayInit,
      gradientMap: getAnimeToonGradient('crisp3'),
    })
  );
  materials?.onModeChange?.((mode) => {
    const isClay = mode === 'clay';
    mat.vertexColors = !isClay;
    mat.color.setHex(isClay ? 0xded9cf : 0xffffff);
    mat.needsUpdate = true;
  });
  sharedRemoteRodAssets = { geo, mat };
  return sharedRemoteRodAssets;
}

function createRemoteFishingRod(materials) {
  const assets = getSharedRemoteRodAssets(materials);
  const mesh = new THREE.Mesh(assets.geo, assets.mat);
  mesh.name = 'RemoteFishingRod';
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer fishing rod
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.skipPlanarReflection = true;
  return mesh;
}

function attachRemoteRodToAvatar(rod, avatar) {
  const hand = avatar?.userData?.rig?.armR?.hand;
  if (!rod || !hand) return false;
  if (rod.parent) rod.parent.remove(rod);
  rod.position.set(0.02, -0.02, 0.04);
  rod.rotation.set(Math.PI * 0.42, 0, -0.08);
  hand.add(rod);
  return true;
}

// ---------- 模块级共享远端玩家民谣吉他（卖艺状态自动背持，零动态光源、零重复几何体/材质） ----------
let sharedRemoteGuitarAssets = null;

function getSharedRemoteGuitarAssets(materials) {
  if (sharedRemoteGuitarAssets) return sharedRemoteGuitarAssets;
  const parts = [];
  // 吉他音箱下腹与上肩（沿 +X 为琴颈方向，+Z 为面板朝前）
  const lowerBout = new THREE.CylinderGeometry(0.18, 0.18, 0.095, 10);
  lowerBout.rotateX(Math.PI * 0.5);
  lowerBout.translate(-0.18, -0.02, 0);
  parts.push({ geo: lowerBout, color: 0xd9944e, disposeSource: true });

  const upperBout = new THREE.CylinderGeometry(0.135, 0.135, 0.092, 10);
  upperBout.rotateX(Math.PI * 0.5);
  upperBout.translate(0.01, 0.01, 0);
  parts.push({ geo: upperBout, color: 0xe3a562, disposeSource: true });

  const soundHole = new THREE.CylinderGeometry(0.052, 0.052, 0.012, 10);
  soundHole.rotateX(Math.PI * 0.5);
  soundHole.translate(-0.04, 0.0, 0.048);
  parts.push({ geo: soundHole, color: 0x261d17, disposeSource: true });

  const bridge = new THREE.BoxGeometry(0.036, 0.11, 0.016);
  bridge.translate(-0.18, -0.01, 0.05);
  parts.push({ geo: bridge, color: 0x3b2619, disposeSource: true });

  const neck = new THREE.BoxGeometry(0.42, 0.052, 0.032);
  neck.translate(0.32, 0.02, 0.01);
  parts.push({ geo: neck, color: 0x5c3a21, disposeSource: true });

  const headstock = new THREE.BoxGeometry(0.11, 0.072, 0.028);
  headstock.translate(0.57, 0.025, 0.008);
  parts.push({ geo: headstock, color: 0x362216, disposeSource: true });

  const geo = markShared(mergeWithVertexColors(parts, { name: 'SharedRemoteBuskGuitar' }));
  const isClayInit = materials?.mode === 'clay';
  const mat = markShared(
    new THREE.MeshToonMaterial({
      color: isClayInit ? 0xded9cf : 0xffffff,
      vertexColors: !isClayInit,
      gradientMap: getAnimeToonGradient('crisp3'),
    })
  );
  materials?.onModeChange?.((mode) => {
    const isClay = mode === 'clay';
    mat.vertexColors = !isClay;
    mat.color.setHex(isClay ? 0xded9cf : 0xffffff);
    mat.needsUpdate = true;
  });
  sharedRemoteGuitarAssets = { geo, mat };
  return sharedRemoteGuitarAssets;
}

function createRemoteGuitar(materials) {
  const assets = getSharedRemoteGuitarAssets(materials);
  const mesh = new THREE.Mesh(assets.geo, assets.mat);
  mesh.name = 'RemoteBuskGuitar';
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer busking guitar
  mesh.userData.skipAnimeOutline = true;
  mesh.userData.skipPlanarReflection = true;
  return mesh;
}

function attachRemoteGuitarToAvatar(guitar, avatar) {
  const chest = avatar?.userData?.rig?.chest;
  if (!guitar) return false;
  if (guitar.parent) guitar.parent.remove(guitar);
  if (chest) {
    guitar.position.set(-0.02, -0.14, 0.21);
    guitar.rotation.set(0.06, 0.16, 0.38);
    chest.add(guitar);
    return true;
  }
  if (avatar) {
    guitar.position.set(-0.02, 1.18, 0.21);
    guitar.rotation.set(0.06, 0.16, 0.38);
    avatar.add(guitar);
    return true;
  }
  return false;
}

const PARKOUR_DEFAULT_DURS = Object.freeze({
  vault: 0.44,
  hang: 1.8,
  mantle: 0.48,
  slide: 0.62,
  roll: 0.52,
  wallkick: 0.42,
  dive: 0.72,
});

function createMulberry32(seed) {
  let a = (Number(seed) || 20260501) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseNetSimParams(searchStr = '') {
  const rawSearch =
    typeof searchStr === 'string' && searchStr.length > 0
      ? searchStr
      : typeof window !== 'undefined' && window.location && typeof window.location.search === 'string'
        ? window.location.search
        : '';
  let lagMs = 0;
  let jitterMs = 0;
  let spikeProb = 0;
  let seed = 20260501;
  if (rawSearch) {
    try {
      const qs = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
      const rawLag = Number(qs.get('netlag'));
      const rawJitter = Number(qs.get('netjitter'));
      const rawSpike = Number(qs.get('netspike'));
      const rawSeed = Number(qs.get('netseed'));
      if (Number.isFinite(rawLag) && rawLag > 0) lagMs = Math.min(2000, rawLag);
      if (Number.isFinite(rawJitter) && rawJitter > 0) jitterMs = Math.min(1000, rawJitter);
      if (Number.isFinite(rawSpike) && rawSpike > 0) spikeProb = Math.min(1, rawSpike);
      if (Number.isFinite(rawSeed) && rawSeed > 0) seed = Math.floor(rawSeed) >>> 0;
    } catch {
      /* ignore malformed query string */
    }
  }
  return {
    enabled: lagMs > 0 || jitterMs > 0 || spikeProb > 0,
    lagMs,
    jitterMs,
    spikeProb,
    seed,
  };
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickFallbackLook(peerId) {
  const pool = [DEFAULT_LOOK, FEMALE_DEFAULT_LOOK, ...PASSENGER_LOOKS];
  return pool[hashString(peerId) % pool.length];
}

function resolvePeerPetId(cosmetics) {
  if (!cosmetics || typeof cosmetics !== 'object') return '';
  const raw = String(cosmetics.petId ?? cosmetics.pet ?? '').trim();
  if (!raw || raw === 'none') return '';
  return raw;
}

function resolvePeerPetAcc(cosmetics) {
  if (!cosmetics || typeof cosmetics !== 'object') return 'none';
  const raw = String(cosmetics.petAcc ?? cosmetics.petAccessory ?? 'none').trim();
  return raw || 'none';
}

function normalizeRemoteCosmetics(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined || v === '' || v === false || v === 'none' || v === 'stock') continue;
    out[k] = v;
  }
  const petId = resolvePeerPetId(raw);
  if (petId) {
    out.petId = petId;
    out.pet = petId;
    const petAcc = resolvePeerPetAcc(raw);
    if (petAcc !== 'none') {
      out.petAcc = petAcc;
      out.petAccessory = petAcc;
    } else {
      delete out.petAcc;
      delete out.petAccessory;
    }
  } else {
    delete out.petId;
    delete out.pet;
    delete out.petAcc;
    delete out.petAccessory;
  }
  return Object.keys(out).length > 0 ? out : null;
}

const _remotePetAnimOpts = {
  speed: 0,
  sitting: true,
  seatedInCar: false,
  distToCam: 0,
};
const _remotePetWalkOpts = Object.freeze({ stepUp: 0.95 });
const REMOTE_PET_LOCAL_X = -0.68;
const REMOTE_PET_LOCAL_Z = -0.78;

function serializeLookSig(look, cosmetics = null) {
  let out = '';
  if (look && typeof look === 'object') {
    const keys = Object.keys(look).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out += (i ? '|' : '') + k + ':' + String(look[k]);
    }
  }
  if (cosmetics && typeof cosmetics === 'object') {
    out += `|__outfit:${String(cosmetics.outfit || '')}|__school:${String(cosmetics.homeSchool || '')}`;
  }
  return out;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function createNameplateTexture(nick, residentNo, titleFrameId = '', title = '') {
  const nameText = String(nick || '柳州游客').trim().slice(0, 18) || '柳州游客';
  const isResident = Boolean(residentNo && String(residentNo).trim());
  const badgeText = isResident ? journeyTitle(title) || '居民' : '';
  const frameDef = titleFrameId ? getTitleFrameDef(titleFrameId) : null;
  const hasCustomFrame = Boolean(frameDef && frameDef.id);

  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { texture: null, aspect: 384 / 84 };

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const fontName = '900 26px "PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';
  const fontBadge = '900 17px "PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';

  ctx.font = fontName;
  const maxNameW = Math.min(255, 321 - (isResident ? badgeText.length * 17 + 18 : 0));
  const nameW = Math.min(maxNameW, Math.ceil(ctx.measureText(nameText).width));
  ctx.font = fontBadge;
  const badgeW = isResident ? Math.ceil(ctx.measureText(badgeText).width) + 16 : 0;

  const padX = 18;
  const gap = isResident ? 9 : 0;
  const pillW = Math.min(366, padX * 2 + nameW + gap + badgeW);
  const pillH = 50;
  const px = Math.round((canvas.width - pillW) * 0.5);
  const py = Math.round((canvas.height - pillH) * 0.5);

  // Hard comic shadow
  drawRoundedRect(ctx, px + 4, py + 5, pillW, pillH, 25);
  ctx.fillStyle = hasCustomFrame ? 'rgba(20, 24, 31, 0.44)' : 'rgba(20, 24, 31, 0.36)';
  ctx.fill();

  // Pill background (custom title frame or default cloud-white)
  drawRoundedRect(ctx, px, py, pillW, pillH, 25);
  ctx.fillStyle = hasCustomFrame
    ? (frameDef.bg || '#ccf73a')
    : isResident
      ? 'rgba(255, 255, 255, 0.96)'
      : 'rgba(244, 246, 249, 0.92)';
  ctx.fill();
  ctx.lineWidth = hasCustomFrame ? 4.5 : 4;
  ctx.strokeStyle = hasCustomFrame ? (frameDef.border || '#14181f') : '#14181f';
  ctx.stroke();

  let cursorX = px + padX;
  if (isResident) {
    const bh = 28;
    const by = py + Math.round((pillH - bh) * 0.5);
    drawRoundedRect(ctx, cursorX, by, badgeW, bh, 14);
    ctx.fillStyle = hasCustomFrame ? (frameDef.accent || '#ccf73a') : '#ccf73a';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = hasCustomFrame ? (frameDef.border || '#14181f') : '#14181f';
    ctx.stroke();

    ctx.font = fontBadge;
    ctx.fillStyle = hasCustomFrame && frameDef.accent === '#14181f' ? '#ffffff' : '#14181f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, cursorX + badgeW * 0.5, by + bh * 0.5 + 0.5);
    cursorX += badgeW + gap;
  }

  ctx.font = fontName;
  ctx.fillStyle = hasCustomFrame ? (frameDef.text || '#14181f') : '#14181f';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(nameText, cursorX, py + pillH * 0.5 + 0.5, maxNameW);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, aspect: canvas.width / canvas.height };
}

function wrapTextLines(ctx, text, maxW, maxLines = 2) {
  const lines = [];
  let cur = '';
  for (const ch of String(text || '')) {
    const next = cur + ch;
    if (ctx.measureText(next).width > maxW && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      cur = next;
    }
  }
  if (cur) {
    if (lines.length >= maxLines - 1 && ctx.measureText(cur).width > maxW) {
      let trimmed = cur;
      while (trimmed.length > 1 && ctx.measureText(trimmed + '…').width > maxW) {
        trimmed = trimmed.slice(0, -1);
      }
      lines.push(trimmed + '…');
    } else {
      lines.push(cur);
    }
  }
  return lines.length > 0 ? lines : ['...'];
}

function createChatBubbleTexture(text, chatBubbleId = '') {
  const clean = String(text || '').trim().slice(0, 120);
  const bubbleDef = chatBubbleId ? getChatBubbleDef(chatBubbleId) : null;
  const hasSkin = Boolean(bubbleDef && bubbleDef.id);
  const bgCol = hasSkin ? (bubbleDef.bg || '#ffffff') : '#ffffff';
  const borderCol = hasSkin ? (bubbleDef.border || '#14181f') : '#14181f';
  const textCol = hasSkin ? (bubbleDef.text || '#14181f') : '#14181f';
  const shadowCol = hasSkin ? (bubbleDef.shadow || 'rgba(20, 24, 31, 0.34)') : 'rgba(20, 24, 31, 0.28)';

  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '800 30px "PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';

  const maxTextW = 460;
  const lines = wrapTextLines(ctx, clean, maxTextW, 2);
  let longest = 0;
  for (const line of lines) {
    longest = Math.max(longest, Math.ceil(ctx.measureText(line).width));
  }

  const padX = 28;
  const padY = 20;
  const lineH = 40;
  const boxW = Math.min(520, Math.max(120, longest + padX * 2));
  const boxH = lines.length * lineH + padY * 2;
  const bx = Math.round((canvas.width - boxW) * 0.5);
  const by = Math.max(10, canvas.height - boxH - 28);

  // Hard comic shadow
  drawRoundedRect(ctx, bx + 5, by + 6, boxW, boxH, 24);
  ctx.fillStyle = shadowCol;
  ctx.fill();

  // Bubble body
  drawRoundedRect(ctx, bx, by, boxW, boxH, 24);
  ctx.fillStyle = bgCol;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = borderCol;
  ctx.stroke();

  // Speech tail
  const cx = canvas.width * 0.5;
  const ty = by + boxH - 2;
  ctx.beginPath();
  ctx.moveTo(cx - 14, ty);
  ctx.lineTo(cx, ty + 18);
  ctx.lineTo(cx + 14, ty);
  ctx.closePath();
  ctx.fillStyle = bgCol;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = borderCol;
  ctx.stroke();
  // Cover inner tail seam
  ctx.fillStyle = bgCol;
  ctx.fillRect(cx - 12, ty - 4, 24, 7);

  ctx.fillStyle = textCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = by + padY + lineH * 0.5;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cx, startY + i * lineH, maxTextW);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// ---------- 模块级卖艺头顶标牌缓存池（按风格共享贴图与材质，零重复分配） ----------
const BUSK_BADGE_CACHE = new Map(); // icon -> { texture, material, aspect }

function resolveBuskBadgeIcon(style) {
  const s = String(style || '').toLowerCase();
  if (s.includes('sing') || s.includes('vocal')) return '🎤';
  if (s.includes('erhu') || s.includes('shange') || s.includes('folk_song')) return '🎵';
  return '🎸';
}

function getCachedBuskBadgeAsset(style) {
  if (typeof document === 'undefined') return null;
  const icon = resolveBuskBadgeIcon(style);
  const existing = BUSK_BADGE_CACHE.get(icon);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const label = `${icon} 卖艺中 · 按O打赏`;
  ctx.font = '900 26px "PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';
  const textW = Math.min(410, Math.ceil(ctx.measureText(label).width));
  const pillW = Math.min(458, textW + 46);
  const pillH = 52;
  const px = Math.round((canvas.width - pillW) * 0.5);
  const py = Math.round((canvas.height - pillH) * 0.5);

  // Hard comic shadow
  drawRoundedRect(ctx, px + 4, py + 5, pillW, pillH, 26);
  ctx.fillStyle = 'rgba(20, 24, 31, 0.36)';
  ctx.fill();

  // Vibrant Liuzhou lime pill
  drawRoundedRect(ctx, px, py, pillW, pillH, 26);
  ctx.fillStyle = '#ccf73a';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#14181f';
  ctx.stroke();

  ctx.fillStyle = '#14181f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width * 0.5, py + pillH * 0.5 + 1, 412);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  markShared(texture);

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  markShared(material);

  const entry = { texture, material, aspect: canvas.width / canvas.height };
  BUSK_BADGE_CACHE.set(icon, entry);
  return entry;
}

function createTipBannerTexture(fromName, amount) {
  if (typeof document === 'undefined') return null;
  const giver = String(fromName || '热心市民').trim().slice(0, 14) || '热心市民';
  const amt = Math.max(1, Math.round(Number(amount) || 10));
  const label = `💰 ${giver} 打赏 ¥${amt}`;

  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '900 28px "PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';
  const textW = Math.min(450, Math.ceil(ctx.measureText(label).width));
  const pillW = Math.min(496, textW + 48);
  const pillH = 58;
  const px = Math.round((canvas.width - pillW) * 0.5);
  const py = Math.round((canvas.height - pillH) * 0.5);

  drawRoundedRect(ctx, px + 4, py + 5, pillW, pillH, 29);
  ctx.fillStyle = 'rgba(20, 24, 31, 0.35)';
  ctx.fill();

  drawRoundedRect(ctx, px, py, pillW, pillH, 29);
  ctx.fillStyle = '#ffe066';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#14181f';
  ctx.stroke();

  ctx.fillStyle = '#14181f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width * 0.5, py + pillH * 0.5 + 1, 452);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// ---------- 模块级互动 Emoji 爆发贴图与材质缓存池（永不重复建 Canvas/Texture，绝不误销毁） ----------
const BURST_CACHE = new Map(); // icon -> { texture, material, fadeMats }
const BURST_FADE_STEPS = [0.85, 0.65, 0.45, 0.25, 0.1];

function getCachedBurstAsset(iconText) {
  const key = String(iconText || '👋');
  const existing = BURST_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 160, 160);
  ctx.beginPath();
  ctx.arc(80, 80, 56, 0, Math.PI * 2);
  ctx.fillStyle = '#ccf73a';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#14181f';
  ctx.stroke();

  ctx.font = '700 62px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, 80, 84);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  markShared(texture);

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 1,
  });
  markShared(material);

  const entry = { texture, material, fadeMats: null };
  BURST_CACHE.set(key, entry);
  return entry;
}

function getBurstFadeMaterial(entry, alpha) {
  if (alpha >= 0.94) return entry.material;
  if (!entry.fadeMats) {
    entry.fadeMats = BURST_FADE_STEPS.map((op) => {
      const m = new THREE.SpriteMaterial({
        map: entry.texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        opacity: op,
      });
      markShared(m);
      return m;
    });
  }
  const idx = Math.min(
    entry.fadeMats.length - 1,
    Math.max(0, Math.floor((1 - alpha) * entry.fadeMats.length))
  );
  return entry.fadeMats[idx];
}

// ---------- 共享轻量化载具指示外壳（按车型缓存合批几何体 + 全局共享材质，零重复分配） ----------
const COMPACT_HULL_CACHE = new Map();
const HULL_MAT_BY_LIB = new WeakMap();
const HULL_COLOR_MAT_CACHE = new Map();
let fallbackHullToonMat = null;
let sharedHullLampMat = null;

function getSharedHullToonMat(materials) {
  if (!materials || typeof materials.createAnimeToonMaterial !== 'function') {
    if (!fallbackHullToonMat) {
      fallbackHullToonMat = markShared(new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true }));
    }
    return fallbackHullToonMat;
  }
  if (HULL_MAT_BY_LIB.has(materials)) return HULL_MAT_BY_LIB.get(materials);
  const m = materials.createAnimeToonMaterial(0xffffff);
  m.vertexColors = true;
  m.needsUpdate = true;
  markShared(m);
  HULL_MAT_BY_LIB.set(materials, m);
  return m;
}

function getSharedHullLampMat() {
  if (sharedHullLampMat) return sharedHullLampMat;
  sharedHullLampMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
  return sharedHullLampMat;
}

// 全 20 款在线载具 + Motocompo 精确配色映射
const VEHICLE_ACCENT_BY_ID = Object.freeze({
  ninebot: 0xf4f6f9,
  motocompo: 0xff4d5a,
  supercub: 0x6ec1e4,
  vespa: 0x7fd8be,
  cb400: 0xe63946,
  fatboy: 0x22262f,
  ninjah2: 0x76e026,
  kaneda: 0xd92626,
  ae86: 0xf4f5f0,
  miniev: 0xf4a8c8,
  e100: 0xffd166,
  yepcamp: 0x6b8e5e,
  nightvan: 0xb8bec6,
  flowertruck: 0x7fd8be,
  rx7: 0xf0ba30,
  r34: 0x325eaf,
  countach: 0xe8d454,
  nvision74: 0xbac2c5,
  citymoto: 0xebdfc1,
  silvershuttle: 0xb4bcc1,
});

function getCompactHullPrototype(vehicleId) {
  const key = String(vehicleId || 'car');
  const existing = COMPACT_HULL_CACHE.get(key);
  if (existing) return existing;

  const def = getVehicleDef(key);
  const isTwo = Boolean(def?.isTwoWheeler || isTwoWheelerVehicle(key));
  const isHeavy = false;
  const isVan = key === 'nightvan' || key === 'flowertruck' || key === 'yepcamp';
  const isCompact = key === 'miniev' || key === 'e100' || key === 'citymoto';
  const bodyColor = VEHICLE_ACCENT_BY_ID[key] ?? (isTwo ? 0x00b894 : 0x3b82f6);
  const darkCol = 0x1a1e26;
  const rimCol = 0xcbd5e1;
  const glassCol = 0x26384d;
  const headlightCol = 0xfff3c4;
  const taillightCol = 0xff4757;

  const bodyEntries = [];
  const lampEntries = [];

  if (isTwo) {
    const frameGeo = new THREE.BoxGeometry(0.42, 0.44, 1.48);
    frameGeo.translate(0, 0.54, -0.02);
    bodyEntries.push({ geo: frameGeo, color: bodyColor, disposeSource: true });

    const seatGeo = new THREE.BoxGeometry(0.36, 0.14, 0.68);
    seatGeo.translate(0, 0.8, -0.18);
    bodyEntries.push({ geo: seatGeo, color: darkCol, disposeSource: true });

    const shieldGeo = new THREE.BoxGeometry(0.4, 0.46, 0.18);
    shieldGeo.translate(0, 0.78, 0.54);
    bodyEntries.push({ geo: shieldGeo, color: bodyColor, disposeSource: true });

    const handleGeo = new THREE.BoxGeometry(0.68, 0.08, 0.1);
    handleGeo.translate(0, 1.02, 0.48);
    bodyEntries.push({ geo: handleGeo, color: darkCol, disposeSource: true });

    for (const wz of [-0.54, 0.54]) {
      const wGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.18, 10);
      wGeo.rotateZ(Math.PI * 0.5);
      wGeo.translate(0, 0.28, wz);
      bodyEntries.push({ geo: wGeo, color: darkCol, disposeSource: true });
      const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.2, 8);
      hubGeo.rotateZ(Math.PI * 0.5);
      hubGeo.translate(0, 0.28, wz);
      bodyEntries.push({ geo: hubGeo, color: rimCol, disposeSource: true });
    }

    const fLamp = new THREE.BoxGeometry(0.2, 0.13, 0.06);
    fLamp.translate(0, 0.88, 0.65);
    lampEntries.push({ geo: fLamp, color: headlightCol, disposeSource: true });

    const rLamp = new THREE.BoxGeometry(0.18, 0.09, 0.05);
    rLamp.translate(0, 0.72, -0.78);
    lampEntries.push({ geo: rLamp, color: taillightCol, disposeSource: true });
  } else {
    const w = isHeavy ? 2.25 : isCompact ? 1.54 : 1.72;
    const l = isHeavy ? 6.2 : isVan ? 4.35 : isCompact ? 2.95 : 3.75;
    const h = isHeavy ? 1.55 : isVan ? 1.0 : isCompact ? 0.82 : 0.72;

    // 底部防擦护杠与裙边，弱化硬方块底座感
    const skirtGeo = new THREE.BoxGeometry(w * 0.96, 0.2, l * 0.98);
    skirtGeo.translate(0, 0.36, 0);
    bodyEntries.push({ geo: skirtGeo, color: darkCol, disposeSource: true });

    const chassisGeo = new THREE.BoxGeometry(w, h * 0.82, l);
    chassisGeo.translate(0, 0.44 + h * 0.41, 0);
    bodyEntries.push({ geo: chassisGeo, color: bodyColor, disposeSource: true });

    // 车头进气格栅饰条
    const grilleGeo = new THREE.BoxGeometry(w * 0.52, Math.min(0.26, h * 0.34), 0.06);
    grilleGeo.translate(0, 0.56, l * 0.5 + 0.01);
    bodyEntries.push({ geo: grilleGeo, color: darkCol, disposeSource: true });

    // 深色车窗舱 + 同色车顶盖（替代原先突兀的纯浅蓝大方块）
    const cabH = isHeavy ? 0.92 : isCompact ? 0.64 : 0.56;
    const cabL = isHeavy ? l * 0.84 : isVan ? l * 0.72 : isCompact ? l * 0.62 : l * 0.5;
    const cabBaseY = 0.44 + h * 0.8;
    const cabZ = isVan || isHeavy ? -l * 0.02 : -l * 0.06;

    const glassGeo = new THREE.BoxGeometry(w * 0.84, cabH * 0.78, cabL);
    glassGeo.translate(0, cabBaseY + cabH * 0.39, cabZ);
    bodyEntries.push({ geo: glassGeo, color: glassCol, disposeSource: true });

    const roofGeo = new THREE.BoxGeometry(w * 0.8, Math.max(0.11, cabH * 0.24), cabL * 0.92);
    roofGeo.translate(0, cabBaseY + cabH * 0.88, cabZ);
    bodyEntries.push({ geo: roofGeo, color: bodyColor, disposeSource: true });

    const wx = w * 0.49;
    const wz = l * 0.31;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 10);
        wheelGeo.rotateZ(Math.PI * 0.5);
        wheelGeo.translate(sx * wx, 0.32, sz * wz);
        bodyEntries.push({ geo: wheelGeo, color: darkCol, disposeSource: true });
        const hubGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.26, 8);
        hubGeo.rotateZ(Math.PI * 0.5);
        hubGeo.translate(sx * wx, 0.32, sz * wz);
        bodyEntries.push({ geo: hubGeo, color: rimCol, disposeSource: true });
      }
    }

    // 左右分离式暖白前大灯 + 红色尾灯（替代整条荧光绿长方条）
    const lampW = w * 0.2;
    const lampOffsetX = w * 0.34;
    const lampY = Math.min(0.86, 0.52 + h * 0.32);
    for (const sx of [-1, 1]) {
      const fLamp = new THREE.BoxGeometry(lampW, 0.14, 0.06);
      fLamp.translate(sx * lampOffsetX, lampY, l * 0.5 + 0.02);
      lampEntries.push({ geo: fLamp, color: headlightCol, disposeSource: true });

      const rLamp = new THREE.BoxGeometry(lampW * 1.05, 0.13, 0.06);
      rLamp.translate(sx * lampOffsetX, lampY + 0.02, -l * 0.5 - 0.02);
      lampEntries.push({ geo: rLamp, color: taillightCol, disposeSource: true });
    }
  }

  const bodyGeo = mergeWithVertexColors(bodyEntries, { name: `RemoteHullBody_${key}` });
  const lampGeo = mergeWithVertexColors(lampEntries, { name: `RemoteHullLamp_${key}` });
  lampGeo.computeBoundingBox();
  lampGeo.computeBoundingSphere();

  const proto = {
    bodyGeo: markShared(bodyGeo),
    lampGeo: markShared(lampGeo),
    isTwoWheeler: isTwo,
    height: isHeavy ? 2.85 : isTwo ? 1.55 : 1.85,
  };
  COMPACT_HULL_CACHE.set(key, proto);
  return proto;
}

function buildCompactVehicleHull(vehicleId, materials = null) {
  const proto = getCompactHullPrototype(vehicleId);
  const bodyMat = getSharedHullToonMat(materials);
  const lampMat = getSharedHullLampMat();

  const group = new THREE.Group();
  group.name = `RemoteVehicle_${vehicleId}`;
  group.userData.skipAnimeOutline = true;

  const bodyMesh = new THREE.Mesh(proto.bodyGeo, bodyMat);
  bodyMesh.name = `RemoteVehicleBody_${vehicleId}`;
  bodyMesh.castShadow = false;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.skipAnimeOutline = true;
  group.add(bodyMesh);

  const lampMesh = new THREE.Mesh(proto.lampGeo, lampMat);
  lampMesh.name = `RemoteVehicleLamp_${vehicleId}`;
  lampMesh.castShadow = false;
  lampMesh.receiveShadow = false;
  lampMesh.userData.skipAnimeOutline = true;
  group.add(lampMesh);

  markPassthrough(group);

  return {
    id: vehicleId,
    group,
    isTwoWheeler: proto.isTwoWheeler,
    isRealModel: false,
    height: proto.height,
    seatOffsetX: 0,
    seatOffsetY: proto.isTwoWheeler ? 0.16 : 0.35,
    seatOffsetZ: proto.isTwoWheeler ? -0.05 : 0.05,
    seatPitch: 0,
    riderPose: null,
    dispose() {
      // 几何体与材质均为全局共享缓存，严禁在此销毁
    },
  };
}

// 联机远端真实 3D 载具工厂（严格 isRemote: true，零动态光源、零阴影投射、共享原型 VBO）
const REMOTE_VEHICLE_FACTORIES = Object.freeze({
  ninebot: (mats, lod) => createNinebotScooter(mats, { isRemote: true, lod }),
  motocompo: () => createMotocompo({ isRemote: true }),
  supercub: (mats, lod) => classicMotoFactories.supercub(mats, { isRemote: true, lod }),
  vespa: (mats, lod) => classicMotoFactories.vespa(mats, { isRemote: true, lod }),
  cb400: (mats, lod) => classicMotoFactories.cb400(mats, { isRemote: true, lod }),
  fatboy: (mats, lod) => performanceMotoFactories.fatboy(mats, { isRemote: true, lod }),
  ninjah2: (mats, lod) => performanceMotoFactories.ninjah2(mats, { isRemote: true, lod }),
  kaneda: (mats, lod) => performanceMotoFactories.kaneda(mats, { isRemote: true, lod }),
  ae86: (mats) => createAE86(mats, { isRemote: true }),
  miniev: (mats) => createWulingMiniEV(mats, { isRemote: true }),
  e100: (mats) => createBaojunE100(mats, { isRemote: true }),
  yepcamp: (mats) => createYepCamper(mats, { isRemote: true }),
  nightvan: (mats) => createGubuNightVan(mats, { isRemote: true }),
  flowertruck: (mats) => createFlowerTruck(mats, { isRemote: true }),
  rx7: (mats) => collectorFactories.rx7(mats, { isRemote: true }),
  r34: (mats) => collectorFactories.r34(mats, { isRemote: true }),
  countach: (mats) => collectorFactories.countach(mats, { isRemote: true }),
  nvision74: (mats) => collectorFactories.nvision74(mats, { isRemote: true }),
  citymoto: (mats) => collectorFactories.citymoto(mats, { isRemote: true }),
  silvershuttle: (mats) => collectorFactories.silvershuttle(mats, { isRemote: true }),
});

const _tmpSeatWorldPos = new THREE.Vector3();
const FAILED_REAL_VEHICLE_IDS = new Set();

const REMOTE_WATERCRAFT_CULL_DIST_SQ = 260 * 260;

/**
 * 联机一致铁律（Zero Knock-Offs）：远端玩家水面载具 100% 复用真实 createWatercraftModel（与本地 24.5m 超艇 / 17.2m 画舫 / 摩托艇 / 水翼板完全同源，绝不使用方盒子占位艇！）
 */
function buildRealRemoteWatercraftInstance(craftId, nightMix = 0) {
  const key = String(craftId || 'party_yacht').trim() || 'party_yacht';
  const inst = createWatercraftModel(key, {
    isRemote: true,
    includeWake: true,
    nightMix: Number(nightMix) || 0,
  });
  const group = inst.group;
  group.name = `RemoteWatercraft_${inst.def?.id || key}`;
  group.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer watercraft
  group.userData.skipAnimeOutline = true;
  group.userData.skipPlanarReflection = true;
  group.traverse((obj) => {
    if (!obj) return;
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer watercraft
      obj.userData.skipAnimeOutline = true;
      obj.userData.skipPlanarReflection = true;
    }
  });
  return {
    id: inst.def?.id || key,
    def: inst.def,
    group,
    setNightMix: inst.setNightMix,
    setCaptainVisible: inst.setCaptainVisible,
    setLod: inst.setLod,
    getLod: inst.getLod,
    updateWake: inst.updateWake,
    dispose: inst.dispose,
  };
}

let sharedSummonVfxRingGeo = null;
function getSharedSummonVfxRingGeo() {
  if (!sharedSummonVfxRingGeo) {
    const geo = new THREE.RingGeometry(0.62, 1.0, 28);
    geo.rotateX(-Math.PI * 0.5);
    sharedSummonVfxRingGeo = markShared(geo);
  }
  return sharedSummonVfxRingGeo;
}

function hasRealVehicleFactory(vehicleId) {
  const key = String(vehicleId || '').trim();
  return Boolean(key && REMOTE_VEHICLE_FACTORIES[key] && !FAILED_REAL_VEHICLE_IDS.has(key));
}

export function buildRealRemoteVehicle(vehicleId, materials = null, initialLod = 0) {
  const key = String(vehicleId || '').trim();
  const factory = REMOTE_VEHICLE_FACTORIES[key];
  if (!factory || FAILED_REAL_VEHICLE_IDS.has(key)) return buildCompactVehicleHull(key, materials);
  try {
    const inst = factory(materials, initialLod);
    if (!inst || !inst.group) return buildCompactVehicleHull(key, materials);
    inst.group.visible = true;
    const def = getVehicleDef(key);
    const isTwo =
      key === 'motocompo' ||
      Boolean(inst.isMotorcycle || inst.riderPose || def?.isTwoWheeler || isTwoWheelerVehicle(key));

    // 安全收口：剥离任何意外光源（确保 NUM_SPOT_LIGHTS 恒定）、禁用阴影/描边/水面倒影、标记防堵路穿透
    const strayLights = [];
    inst.group.traverse((obj) => {
      if (!obj) return;
      if (obj.isLight) {
        strayLights.push(obj);
        return;
      }
      if (!obj.userData) obj.userData = {};
      obj.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player vehicle (anti-griefing)
      obj.userData.skipAnimeOutline = true;
      obj.userData.skipPlanarReflection = true;
      if (obj.isMesh) {
        obj.castShadow = false;
      }
    });
    for (let i = 0; i < strayLights.length; i++) {
      if (strayLights[i].parent) strayLights[i].parent.remove(strayLights[i]);
    }
    inst.group.userData.skipAnimeOutline = true;
    inst.group.userData.skipPlanarReflection = true;
    inst.group.name = `RemoteRealVehicle_${key}`;

    // 精确提取全座位在载具局部坐标系中的位置，确保驾驶位与乘客位精准落座
    const rawSeats = Array.isArray(inst.seats) ? inst.seats : [];
    const defaultY = isTwo && inst.riderPose ? (Number(inst.riderPose.seatY) || 0.78) - 0.78 : 0;
    const seatLayouts = [];
    if (rawSeats.length > 0) {
      inst.group.updateMatrixWorld(true);
      for (let si = 0; si < rawSeats.length; si++) {
        const sObj = rawSeats[si];
        if (sObj?.mount) {
          sObj.mount.getWorldPosition(_tmpSeatWorldPos);
          seatLayouts.push({
            x: _tmpSeatWorldPos.x,
            y: _tmpSeatWorldPos.y + (sObj.occupantOffsetY ?? defaultY),
            z: _tmpSeatWorldPos.z + (sObj.occupantOffsetZ ?? 0),
            pitch: Number(sObj.occupantPitch) || 0,
            exitSide: Number(sObj.exitSide) || (si % 2 === 1 ? -1 : 1),
          });
        }
      }
    }
    const seat0 = seatLayouts[0] || null;
    const seatOffsetX = seat0 ? seat0.x : 0;
    const seatOffsetY = seat0
      ? seat0.y
      : isTwo && inst.riderPose
        ? (Number(inst.riderPose.seatY) || 0.78) - 0.78 + 0.01
        : isTwo
          ? 0.01
          : 0.35;
    const seatOffsetZ = seat0
      ? seat0.z
      : isTwo && inst.riderPose
        ? Number(inst.riderPose.seatZ) || -0.18
        : isTwo
          ? -0.18
          : 0.05;
    const seatPitch = seat0 ? seat0.pitch : 0;

    const dims = inst.dims || inst.DIMS || null;
    const rawH = Number(dims?.height) || (isTwo ? 1.12 : 1.48);
    const height = isTwo ? Math.max(1.52, rawH + 0.52) : Math.max(1.65, rawH + 0.25);

    if (typeof inst.setLod === 'function') {
      inst.setLod(initialLod);
    } else if (typeof inst.setLOD === 'function') {
      inst.setLOD(initialLod);
    }
    inst.group.visible = true;

    return {
      id: key,
      group: inst.group,
      isTwoWheeler: isTwo,
      isNinebot: key === 'ninebot',
      isRealModel: true,
      dims,
      height,
      seatOffsetX,
      seatOffsetY,
      seatOffsetZ,
      seatPitch,
      seatLayouts,
      rawSeats,
      riderPose: inst.riderPose || null,
      parts: inst.parts || null,
      getDoorOpening: () => (typeof inst.getDoorOpening === 'function' ? inst.getDoorOpening() : 0),
      getPopupProgress: () => (typeof inst.getPopupProgress === 'function' ? inst.getPopupProgress() : 0),
      getStallOpen: () => Boolean(inst.getStallOpen?.()),
      getAwningOpen: () => Boolean(inst.getAwningOpen?.()),
      getBootOpen: () => Boolean(inst.getBootOpen?.()),
      setStallOpen: (v, instant) => inst.setStallOpen?.(v, instant),
      setAwningOpen: (v, instant) => inst.setAwningOpen?.(v, instant),
      setBootOpen: (v, instant) => inst.setBootOpen?.(v, instant),
      setMotoStowed: (v) => inst.setMotoStowed?.(v),
      setHeadlights: (v) => inst.setHeadlights?.(v),
      setHazards: (v) => inst.setHazards?.(v),
      applyMods: (mods) => inst.applyMods?.(mods),
      update: (dt, state) => inst.update?.(dt, state),
      setLod: (lv) => {
        if (typeof inst.setLod === 'function') inst.setLod(lv);
        else if (typeof inst.setLOD === 'function') inst.setLOD(lv);
      },
      dispose: () => inst.dispose?.(),
    };
  } catch (err) {
    FAILED_REAL_VEHICLE_IDS.add(key);
    console.warn(`[RemotePlayerManager] real vehicle build failed for "${key}", fallback to compact hull:`, err);
    return buildCompactVehicleHull(key, materials);
  }
}

export function createRemotePlayerManager({
  scene,
  materials = null,
  collision = null,
  getLocalHostSeatTransform = null,
  getSelfId = null,
  initialQuality = null,
  netSim = null,
} = {}) {
  const isHeadlessEnv = typeof document === 'undefined';
  const rootGroup = new THREE.Group();
  rootGroup.name = 'RemotePlayersRoot';
  rootGroup.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
  rootGroup.userData.skipPlanarReflection = true;
  if (scene) {
    scene.add(rootGroup);
  }

  // 全场远端漂移共享白烟对象池（1 Draw Call，无人漂移时 0 开销）
  const remoteDriftSmoke = isHeadlessEnv ? null : createDriftSmokeSystem({ poolSize: 32 });
  if (remoteDriftSmoke?.mesh) {
    remoteDriftSmoke.mesh.name = 'RemoteDriftSmokeMesh';
    remoteDriftSmoke.mesh.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer drift smoke
    remoteDriftSmoke.mesh.userData.skipAnimeOutline = true;
    remoteDriftSmoke.mesh.userData.skipPlanarReflection = true;
    rootGroup.add(remoteDriftSmoke.mesh);
  }

  // 弱网可复现测试钩子（?netlag=&netjitter=&netspike=，默认全 0 时 0 分配零开销直通）
  const initNetSim = netSim && typeof netSim === 'object'
    ? {
        lagMs: Math.max(0, Math.min(2000, Number(netSim.lagMs) || 0)),
        jitterMs: Math.max(0, Math.min(1000, Number(netSim.jitterMs) || 0)),
        spikeProb: Math.max(0, Math.min(1, Number(netSim.spikeProb) || 0)),
        seed: (Math.floor(Number(netSim.seed) || 20260501) >>> 0),
        enabled: false,
      }
    : parseNetSimParams();
  initNetSim.enabled = initNetSim.lagMs > 0 || initNetSim.jitterMs > 0 || initNetSim.spikeProb > 0;
  let netSimEnabled = initNetSim.enabled;
  let netSimRng = createMulberry32(initNetSim.seed);
  const netSimQueue = [];
  let netSimQueueHead = 0;
  let netSimLastDeliverAt = 0;
  let netSimDelayedCount = 0;
  let netSimSpikeCount = 0;

  // 平滑度与弱网可观测遥测（全标量 O(1) 更新，热循环 0 分配）
  const smoothnessTelemetry = {
    totalSnapshotsIngested: 0,
    totalExtrapolationFrames: 0,
    totalCorrectionInjects: 0,
    totalTeleportCuts: 0,
    floorClampsApplied: 0,
    kinkSamples: 0,
    kinkSumDeg: 0,
    maxKinkDeg: 0,
    dtNormKinkSumDeg: 0,
    maxDtNormKinkDeg: 0,
    maxFrameStepM: 0,
    maxCorrMagM: 0,
  };

  function makeEvalScratch() {
    return {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      omega: 0,
      grounded: true,
      yFloor: 0,
      floorClamped: false,
      extrapolating: false,
      extraMs: 0,
      snapVy: 0,
      spd: 0,
      act: 'idle',
      veh: null,
      f: 0,
    };
  }
  const _preSnapEval = makeEvalScratch();
  const _postSnapEval = makeEvalScratch();
  const _frameEval = makeEvalScratch();
  const _dampOut = { offset: 0, vel: 0 };

  function setNetSimConfig({ lagMs = 0, jitterMs = 0, spikeProb = 0, seed = 20260501 } = {}) {
    initNetSim.lagMs = Math.max(0, Math.min(2000, Number(lagMs) || 0));
    initNetSim.jitterMs = Math.max(0, Math.min(1000, Number(jitterMs) || 0));
    initNetSim.spikeProb = Math.max(0, Math.min(1, Number(spikeProb) || 0));
    initNetSim.seed = (Math.floor(Number(seed) || 20260501) >>> 0);
    netSimEnabled = initNetSim.lagMs > 0 || initNetSim.jitterMs > 0 || initNetSim.spikeProb > 0;
    initNetSim.enabled = netSimEnabled;
    netSimRng = createMulberry32(initNetSim.seed);
    netSimQueue.length = 0;
    netSimQueueHead = 0;
    netSimLastDeliverAt = 0;
    netSimDelayedCount = 0;
    netSimSpikeCount = 0;
    return getNetSimConfig();
  }

  function getNetSimConfig() {
    return {
      enabled: netSimEnabled,
      lagMs: initNetSim.lagMs,
      jitterMs: initNetSim.jitterMs,
      spikeProb: initNetSim.spikeProb,
      seed: initNetSim.seed,
      queuedCount: Math.max(0, netSimQueue.length - netSimQueueHead),
      delayedCount: netSimDelayedCount,
      spikeCount: netSimSpikeCount,
    };
  }

  function zeroPeerCorrection(peer) {
    peer.corrOffsetX = 0;
    peer.corrOffsetY = 0;
    peer.corrOffsetZ = 0;
    peer.corrOffsetYaw = 0;
    peer.corrVelX = 0;
    peer.corrVelY = 0;
    peer.corrVelZ = 0;
    peer.corrVelYaw = 0;
  }

  function injectPeerCorrection(peer, dx, dy, dz, dyaw, omega) {
    const nextX = peer.corrOffsetX + dx;
    const nextY = peer.corrOffsetY + dy;
    const nextZ = peer.corrOffsetZ + dz;
    if (nextX * nextX + nextZ * nextZ > TELEPORT_SNAP_DIST_SQ || Math.abs(nextY) > TELEPORT_SNAP_VERT_DIST) {
      zeroPeerCorrection(peer);
      return false;
    }
    injectCriticallyDampedCorrection(peer.corrOffsetX, peer.corrVelX, dx, omega, _dampOut);
    peer.corrOffsetX = _dampOut.offset;
    peer.corrVelX = _dampOut.vel;
    injectCriticallyDampedCorrection(peer.corrOffsetY, peer.corrVelY, dy, omega, _dampOut);
    peer.corrOffsetY = _dampOut.offset;
    peer.corrVelY = _dampOut.vel;
    injectCriticallyDampedCorrection(peer.corrOffsetZ, peer.corrVelZ, dz, omega, _dampOut);
    peer.corrOffsetZ = _dampOut.offset;
    peer.corrVelZ = _dampOut.vel;
    const wrappedYawDelta = shortestAngleDiff(peer.corrOffsetYaw, shortestAngleDiff(0, peer.corrOffsetYaw + dyaw));
    injectCriticallyDampedCorrection(peer.corrOffsetYaw, peer.corrVelYaw, wrappedYawDelta, omega, _dampOut);
    peer.corrOffsetYaw = shortestAngleDiff(0, _dampOut.offset);
    peer.corrVelYaw = _dampOut.vel;
    smoothnessTelemetry.totalCorrectionInjects++;
    const mag = Math.hypot(peer.corrOffsetX, peer.corrOffsetY, peer.corrOffsetZ);
    if (mag > smoothnessTelemetry.maxCorrMagM) smoothnessTelemetry.maxCorrMagM = mag;
    return true;
  }

  const peers = new Map();
  const gracePool = new Map(); // id -> { peer, expireAt }
  const buskingStates = new Map(); // peerId -> { style, startedAt }
  const pendingBuildQueue = [];
  const pendingBuildSet = new Set();
  const pendingChatBubbles = [];
  const pendingChatSet = new Set();
  let indoorsHidden = false;
  let activeLocalHomeKey = '';
  let priorityHostId = null;
  let yachtHostId = null;
  let weatherRainIntensity = 0;
  let weatherIsNight = false;
  let weatherNightFactor = 0;
  let qualityTier =
    initialQuality === 'mobile' || initialQuality === 'balanced' || initialQuality === 'high'
      ? initialQuality
      : detectDefaultQualityTier();
  let lastViewerPos = null;
  let lastRealVehRebalanceAt = 0;
  let realVehRebalanceRequested = false;
  const _peerSortList = [];
  const _realSlotScratch = [];
  const _compactCandidateScratch = [];
  const remoteSummonVfxBursts = [];

  function triggerRemoteSummonVfx(peer, x, y, z, radius = 1.8) {
    if (!peer || indoorsHidden) return;
    const vfxId = String(peer.cosmetics?.summonVfx || '').trim();
    if (!vfxId) return;
    const def = getSummonVfxDef(vfxId);
    if (!def || !def.colorHex) return;
    while (remoteSummonVfxBursts.length >= 12) {
      const oldest = remoteSummonVfxBursts.shift();
      if (oldest?.mesh?.parent) oldest.mesh.parent.remove(oldest.mesh);
      oldest?.mat?.dispose?.();
    }
    const mat = new THREE.MeshBasicMaterial({
      color: def.colorHex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(getSharedSummonVfxRingGeo(), mat);
    mesh.name = `RemoteSummonVfx_${peer.id}`;
    mesh.position.set(x, y + 0.09, z);
    const baseRadius = Math.max(1.1, Number(radius) || 1.8);
    mesh.scale.setScalar(baseRadius * 0.5);
    mesh.userData.obstacle = false; // collision-allow-passthrough: remote vehicle summon vfx
    mesh.userData.skipAnimeOutline = true;
    mesh.userData.skipPlanarReflection = true;
    rootGroup.add(mesh);
    remoteSummonVfxBursts.push({ mesh, mat, baseRadius, timer: 0.85 });
  }

  function clearRemoteSummonVfxBursts() {
    for (let i = 0; i < remoteSummonVfxBursts.length; i++) {
      const b = remoteSummonVfxBursts[i];
      if (b?.mesh?.parent) b.mesh.parent.remove(b.mesh);
      b?.mat?.dispose?.();
    }
    remoteSummonVfxBursts.length = 0;
  }

  function demotePeerActiveVehicleImmediate(peer) {
    if (!peer || !peer.vehicle || !peer.vehicle.isRealModel) return false;
    const vid = peer.vehId;
    disposeVehicleMods3D(peer.vehicle);
    if (peer.vehicle.group?.parent) peer.vehicle.group.parent.remove(peer.vehicle.group);
    peer.vehicle.dispose?.();
    peer.vehicle = null;
    peer.lastVehHeadlights = null;
    peer.lastVehHazards = null;
    peer.forceCompactVeh = false;
    peer.vehDirty = false;
    if (vid) {
      const hull = buildCompactVehicleHull(vid, materials);
      peer.root.add(hull.group);
      peer.vehicle = hull;
    }
    return true;
  }

  function demotePeerParkedVehicleImmediate(peer, parkedIdx) {
    const list = peer?.parkedInstances;
    if (!Array.isArray(list) || parkedIdx < 0 || parkedIdx >= list.length) return false;
    const entry = list[parkedIdx];
    if (!entry?.inst || !entry.inst.isRealModel) return false;
    const prevVisible = Boolean(entry.inst.group?.visible);
    disposeVehicleMods3D(entry.inst);
    if (entry.inst.group?.parent) entry.inst.group.parent.remove(entry.inst.group);
    entry.inst.dispose?.();
    const hull = buildCompactVehicleHull(entry.id, materials);
    hull.group.name = `RemoteParkedVehicle_${peer.id}_${entry.id}`;
    hull.group.userData.skipAnimeOutline = true;
    hull.group.userData.skipPlanarReflection = true;
    hull.group.position.set(entry.x, entry.y, entry.z);
    hull.group.rotation.set(0, entry.yaw, 0);
    hull.group.visible = prevVisible;
    rootGroup.add(hull.group);
    entry.inst = hull;
    entry.appliedPf = -1;
    entry.animSettleTimer = 0;
    entry.lastNightKey = -1;
    peer.forceCompactParkedIds?.delete?.(entry.id);
    return true;
  }

  function demoteRealSlotImmediate(slot) {
    if (!slot) return false;
    if (slot.kind === 'active') {
      return demotePeerActiveVehicleImmediate(slot.peer);
    }
    return demotePeerParkedVehicleImmediate(slot.peer, slot.parkedIdx);
  }

  // 距离优先动态重平衡真车配额：
  // 1) 立即回收被隐藏（超人数上限/重复停放）或驶出滞回距离的远端真车名额
  // 2) 若当前真车数超出画质上限，按距离淘汰最远车辆
  // 3) 若眼前近距车辆仍是轻量占位壳，空闲名额直接补齐；满额时若比最远真车近 >= 8m 则抢占替换，杜绝“近处卡方块车”
  function rebalanceRealVehicleSlots(viewerPos = lastViewerPos, { forceStrictDist = false } = {}) {
    const maxReal = MAX_REAL_VEHICLES_BY_TIER[qualityTier] || MAX_REAL_VEHICLES_BY_TIER.high;
    const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;
    const demoteDistSq = forceStrictDist
      ? highDistSq
      : (REAL_VEH_DEMOTE_DIST_SQ_BY_TIER[qualityTier] || REAL_VEH_DEMOTE_DIST_SQ_BY_TIER.high);

    _realSlotScratch.length = 0;
    _compactCandidateScratch.length = 0;

    for (const peer of peers.values()) {
      const isHost = Boolean(priorityHostId && peer.id === priorityHostId);
      const peerVisible = peer.renderAllowed !== false;
      if (peer.vehId && peer.vehicle) {
        const dx = viewerPos ? peer.x - viewerPos.x : 0;
        const dz = viewerPos ? peer.z - viewerPos.z : 0;
        const distSq = isHost ? -1 : (dx * dx + dz * dz);
        if (peer.vehicle.isRealModel) {
          if (!isHost && (!peerVisible || (viewerPos && distSq > demoteDistSq))) {
            demotePeerActiveVehicleImmediate(peer);
          } else {
            _realSlotScratch.push({ peer, kind: 'active', parkedIdx: -1, distSq, isHost });
          }
        } else if ((isHost || peerVisible) && hasRealVehicleFactory(peer.vehId) && (!viewerPos || distSq <= highDistSq)) {
          _compactCandidateScratch.push({ peer, kind: 'active', parkedIdx: -1, distSq, isHost });
        }
      }
      if (Array.isArray(peer.parkedInstances)) {
        for (let i = 0; i < peer.parkedInstances.length; i++) {
          const entry = peer.parkedInstances[i];
          if (!entry?.inst) continue;
          const dupWithActive = Boolean(peer.desiredVehId && peer.desiredVehId === entry.id);
          const entryVisible = peerVisible && !dupWithActive;
          const dx = viewerPos ? entry.x - viewerPos.x : 0;
          const dz = viewerPos ? entry.z - viewerPos.z : 0;
          const distSq = isHost ? -1 : (dx * dx + dz * dz);
          if (entry.inst.isRealModel) {
            if (!isHost && (!entryVisible || (viewerPos && distSq > demoteDistSq))) {
              demotePeerParkedVehicleImmediate(peer, i);
            } else {
              _realSlotScratch.push({ peer, kind: 'parked', parkedIdx: i, distSq, isHost });
            }
          } else if (entryVisible && hasRealVehicleFactory(entry.id) && (!viewerPos || distSq <= highDistSq)) {
            _compactCandidateScratch.push({ peer, kind: 'parked', parkedIdx: i, distSq, isHost });
          }
        }
      }
    }

    if (_realSlotScratch.length > 1) {
      _realSlotScratch.sort((a, b) => a.distSq - b.distSq);
    }

    // 超出配额上限时，优先淘汰最远的非宿主真车
    while (_realSlotScratch.length > maxReal) {
      let evictIdx = _realSlotScratch.length - 1;
      while (evictIdx >= 0 && _realSlotScratch[evictIdx].isHost) evictIdx--;
      if (evictIdx < 0) break;
      const far = _realSlotScratch.splice(evictIdx, 1)[0];
      demoteRealSlotImmediate(far);
    }

    if (_compactCandidateScratch.length > 0) {
      if (_compactCandidateScratch.length > 1) {
        _compactCandidateScratch.sort((a, b) => a.distSq - b.distSq);
      }
      let reservedCount = _realSlotScratch.length;
      for (let i = 0; i < _compactCandidateScratch.length; i++) {
        const cand = _compactCandidateScratch[i];
        if (cand.isHost || reservedCount < maxReal) {
          if (cand.kind === 'active') {
            cand.peer.forceCompactVeh = false;
            cand.peer.vehDirty = true;
          } else {
            cand.peer.forceCompactParkedIds?.delete?.(cand.peer.parkedInstances[cand.parkedIdx]?.id);
            cand.peer.parkedDirty = true;
          }
          enqueuePeerBuild(cand.peer);
          reservedCount++;
          continue;
        }
        if (!viewerPos || _realSlotScratch.length === 0) break;
        let farIdx = _realSlotScratch.length - 1;
        while (farIdx >= 0 && _realSlotScratch[farIdx].isHost) farIdx--;
        if (farIdx < 0) break;
        const far = _realSlotScratch[farIdx];
        const candDist = Math.sqrt(Math.max(0, cand.distSq));
        const farDist = Math.sqrt(Math.max(0, far.distSq));
        if (farDist - candDist < REAL_VEH_SWAP_HYSTERESIS_M) {
          break;
        }
        _realSlotScratch.splice(farIdx, 1);
        demoteRealSlotImmediate(far);
        if (cand.kind === 'active') {
          cand.peer.forceCompactVeh = false;
          cand.peer.vehDirty = true;
        } else {
          cand.peer.forceCompactParkedIds?.delete?.(cand.peer.parkedInstances[cand.parkedIdx]?.id);
          cand.peer.parkedDirty = true;
        }
        enqueuePeerBuild(cand.peer);
      }
    }

    _realSlotScratch.length = 0;
    _compactCandidateScratch.length = 0;
  }

  function setQualityTier(tier) {
    if (tier !== 'mobile' && tier !== 'balanced' && tier !== 'high') return;
    if (qualityTier === tier) return;
    const prevRank = QUALITY_TIER_RANK[qualityTier] ?? 2;
    const nextRank = QUALITY_TIER_RANK[tier] ?? 2;
    qualityTier = tier;
    if (nextRank < prevRank) {
      // 降级画质时立即清空宽限池中的旧高模残留，并把超出新上限/距离的远端真车立即退回轻量壳
      for (const entry of gracePool.values()) {
        hardDisposePeer(entry.peer);
      }
      gracePool.clear();
      rebalanceRealVehicleSlots(lastViewerPos, { forceStrictDist: true });
      lastRealVehRebalanceAt = performance.now();
      if ((MAX_VISIBLE_REMOTE_PETS_BY_TIER[tier] ?? 0) <= 0) {
        for (const p of peers.values()) {
          p.petAllowed = false;
          disposePeerPet(p);
        }
      }
    } else if (nextRank > prevRank) {
      // 升档画质时下一帧立刻触发近距轻量壳升级为真车
      realVehRebalanceRequested = true;
    }
  }

  function getQualityTier() {
    return qualityTier;
  }

  function countActiveRealVehicles() {
    let cnt = 0;
    for (const p of peers.values()) {
      if (p.vehicle?.isRealModel) cnt++;
      if (Array.isArray(p.parkedInstances)) {
        for (let i = 0; i < p.parkedInstances.length; i++) {
          if (p.parkedInstances[i]?.inst?.isRealModel) cnt++;
        }
      }
    }
    return cnt;
  }

  function shouldUseRealVehicleModel(peer, x, z, viewerPos = lastViewerPos, vehicleId = null, extraCount = 0) {
    if (vehicleId != null && !hasRealVehicleFactory(vehicleId)) return false;
    const isHost = Boolean(priorityHostId && peer.id === priorityHostId);
    if (isHost) return true;
    if (peer.renderAllowed === false) return false;
    const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;
    if (viewerPos) {
      const dx = x - viewerPos.x;
      const dz = z - viewerPos.z;
      if (dx * dx + dz * dz > highDistSq) return false;
    }
    const maxReal = MAX_REAL_VEHICLES_BY_TIER[qualityTier] || MAX_REAL_VEHICLES_BY_TIER.high;
    return countActiveRealVehicles() + (Number(extraCount) || 0) < maxReal;
  }

  function setWeatherState({ rainIntensity = 0, isNight = false, nightFactor = 0 } = {}) {
    weatherRainIntensity = Math.max(0, Math.min(1, Number(rainIntensity) || 0));
    weatherNightFactor = Math.max(0, Math.min(1, Number(nightFactor) || 0));
    weatherIsNight = Boolean(isNight) || weatherNightFactor > 0.32;
  }

  function setRideHostId(hostId) {
    priorityHostId = hostId ? String(hostId).trim() || null : null;
  }

  function setYachtHostId(hostId) {
    yachtHostId = hostId ? String(hostId).trim() || null : null;
  }

  function isPriorityHostPeerId(id) {
    return Boolean(id && ((priorityHostId && id === priorityHostId) || (yachtHostId && id === yachtHostId)));
  }

  // 零每帧 GC 暂存对象（视锥剔除 + 角色/载具动画参数）
  const _projScreenMatrix = new THREE.Matrix4();
  const _frustum = new THREE.Frustum();
  const _peerSphere = new THREE.Sphere(new THREE.Vector3(), 2.2);
  const _parkedSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
  const _vehUpdateOpts = {
    parked: false,
    speed: 0,
    steer: 0,
    lean: 0,
    headlightsOn: false,
    braking: false,
    hazardsOn: false,
    reversing: false,
    engineRunning: true,
    isNight: false,
    nightFactor: 0,
    rpmRatio: 0.15,
    drifting: false,
    wheelie: 0,
  };
  const _animCarOpts = { carDriver: true, speed: 0, steer: 0 };
  const _animCarPassOpts = { carPassenger: true, speed: 0 };
  const _animPillionOpts = { pillion: true, speed: 0, steer: 0 };
  const _animRideOpts = { ride: true, speed: 0, steer: 0, wheelie: 0, riderPose: null };
  const _restOpts = { rest: 0, speed: 0, grounded: true };
  const _animFootOpts = { speed: 0, grounded: true, velY: 0, turnRate: 0, crouch: 0, emote: null, parkour: null, swim: false, swimSpeed: 0, swimSprint: false };
  let remoteSwimRippleHandler = null;
  function setRemoteSwimRippleHandler(fn) {
    remoteSwimRippleHandler = typeof fn === 'function' ? fn : null;
  }
  const _remoteSmokeOpts = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    moveHeading: 0,
    speed: 0,
    intensity: 0.65,
    rearAxleZ: -1.17,
    halfTrack: 0.72,
    nightFactor: 0,
  };
  const _seatWorldTmp = new THREE.Vector3();
  const _parkedUpdateOpts = {
    parked: true,
    speed: 0,
    steer: 0,
    lean: 0.06,
    headlightsOn: false,
    braking: false,
    hazardsOn: false,
    isNight: false,
    nightFactor: 0,
  };

  function disposePeerParkedVehicles(peer) {
    if (!peer || !Array.isArray(peer.parkedInstances)) return;
    for (let i = 0; i < peer.parkedInstances.length; i++) {
      const entry = peer.parkedInstances[i];
      if (entry?.inst) {
        disposeVehicleMods3D(entry.inst);
        if (entry.inst.group.parent) entry.inst.group.parent.remove(entry.inst.group);
        entry.inst.dispose?.();
      }
    }
    peer.parkedInstances.length = 0;
  }

  function hidePeerParkedVehicles(peer) {
    if (!peer || !Array.isArray(peer.parkedInstances)) return;
    for (let i = 0; i < peer.parkedInstances.length; i++) {
      const g = peer.parkedInstances[i]?.inst?.group;
      if (g) g.visible = false;
    }
  }

  function disposeSprite(sprite) {
    if (!sprite) return;
    if (sprite.parent) sprite.parent.remove(sprite);
    const mat = sprite.material;
    if (mat && !mat.userData?.__lzShared) {
      if (mat.map && !mat.map.userData?.__lzShared) {
        const img = mat.map.image;
        if (img && typeof img === 'object' && typeof img.getContext === 'function') {
          img.width = 0;
          img.height = 0;
        }
        mat.map.dispose();
      }
      mat.dispose();
    }
  }

  function clearPeerTransientSprites(peer) {
    if (peer.chatBubble) {
      disposeSprite(peer.chatBubble);
      peer.chatBubble = null;
    }
    peer.chatTimer = 0;
    if (peer.tipBanner) {
      disposeSprite(peer.tipBanner);
      peer.tipBanner = null;
    }
    peer.tipBannerTimer = 0;
    for (let i = 0; i < peer.bursts.length; i++) {
      disposeSprite(peer.bursts[i].sprite);
    }
    peer.bursts.length = 0;
    peer.emote = null;
    peer.buskEmote = null;
  }

  function syncPeerBuskBadge(peer) {
    if (!peer) return;
    if (!peer.busking) {
      if (peer.buskBadge) {
        disposeSprite(peer.buskBadge);
        peer.buskBadge = null;
      }
      return;
    }
    const asset = getCachedBuskBadgeAsset(peer.buskStyle);
    if (!asset) return;
    if (peer.buskBadge && peer.buskBadge.material === asset.material) {
      peer.buskBadge.visible = true;
      return;
    }
    if (peer.buskBadge) {
      disposeSprite(peer.buskBadge);
      peer.buskBadge = null;
    }
    const sprite = new THREE.Sprite(asset.material);
    sprite.name = `RemoteBuskBadge_${peer.id}`;
    const h = 0.36;
    sprite.scale.set(h * asset.aspect, h, 1);
    const headBaseY = peer.vehicle ? peer.vehicle.height + 0.48 : 2.18;
    sprite.position.set(0, headBaseY + 0.44, 0);
    sprite.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer busking badge
    sprite.userData.skipAnimeOutline = true;
    sprite.userData.skipPlanarReflection = true;
    peer.root.add(sprite);
    peer.buskBadge = sprite;
  }

  function disposePeerWatercraft(peer) {
    if (!peer) return;
    if (peer.wcInst) {
      if (peer.wcInst.group?.parent) peer.wcInst.group.parent.remove(peer.wcInst.group);
      peer.wcInst.dispose?.();
      peer.wcInst = null;
    }
  }

  function applyPeerWatercraftData(peer, rawWc) {
    if (!peer) return;
    if (!rawWc || typeof rawWc !== 'object' || !rawWc.id) {
      if (peer.wc) peer.wc.active = false;
      peer.wc = null;
      disposePeerWatercraft(peer);
      return;
    }
    const cid = String(rawWc.id || rawWc.craftId || '').trim().slice(0, 24);
    if (!cid || rawWc.active === false) {
      peer.wc = null;
      disposePeerWatercraft(peer);
      return;
    }
    const wx = Number.isFinite(Number(rawWc.x)) ? Number(rawWc.x) : peer.x;
    const wy = Number.isFinite(Number(rawWc.y)) ? Number(rawWc.y) : peer.y;
    const wz = Number.isFinite(Number(rawWc.z)) ? Number(rawWc.z) : peer.z;
    const wyaw = Number.isFinite(Number(rawWc.yaw)) ? Number(rawWc.yaw) : peer.yaw;
    const wspd = Number.isFinite(Number(rawWc.spd ?? rawWc.speed)) ? Math.max(0, Number(rawWc.spd ?? rawWc.speed)) : 0;
    const wap = Boolean(rawWc.ap ?? rawWc.autopilot);
    if (!peer.wc || peer.wc.id !== cid) {
      disposePeerWatercraft(peer);
      peer.wc = {
        active: true,
        id: cid,
        x: wx,
        y: wy,
        z: wz,
        yaw: wyaw,
        tx: wx,
        ty: wy,
        tz: wz,
        tyaw: wyaw,
        spd: wspd,
        ap: wap,
      };
    } else {
      peer.wc.active = true;
      peer.wc.tx = wx;
      peer.wc.ty = wy;
      peer.wc.tz = wz;
      peer.wc.tyaw = wyaw;
      peer.wc.spd = wspd;
      peer.wc.ap = wap;
    }
  }

  function setPeerWatercraft(id, rawWc) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer) return false;
    applyPeerWatercraftData(peer, rawWc);
    return true;
  }

  function getRemoteWatercraftPose(hostId) {
    const key = String(hostId || '').trim();
    if (!key) return null;
    let peer = peers.get(key) || null;
    if (!peer) {
      for (const cand of peers.values()) {
        if (cand.userId && cand.userId === key) {
          peer = cand;
          break;
        }
      }
    }
    if (!peer || !peer.wc || !peer.wc.active) return null;
    const isBoardedYachtHost = Boolean(yachtHostId && peer.id === yachtHostId);
    if (!isBoardedYachtHost && peer.wcInst?.group) {
      peer.wcInst.group.updateMatrixWorld(true);
    }
    return {
      hostId: peer.id,
      userId: peer.userId || '',
      id: peer.wc.id,
      craftId: peer.wc.id,
      x: peer.wc.x,
      y: peer.wc.y,
      z: peer.wc.z,
      yaw: peer.wc.yaw,
      speed: peer.wc.spd,
      spd: peer.wc.spd,
      autopilot: Boolean(peer.wc.ap),
      ap: Boolean(peer.wc.ap),
      group: isBoardedYachtHost ? null : (peer.wcInst?.group || null),
      matrixWorld: isBoardedYachtHost ? null : (peer.wcInst?.group?.matrixWorld || null),
    };
  }

  function hardDisposePeer(peer) {
    if (!peer) return;
    disposePeerWatercraft(peer);
    peer.wc = null;
    peer.homeKey = '';
    peer.pendingLook = null;
    peer.pendingLookSig = '';
    peer.nameplateDirty = false;
    peer.vehDirty = false;
    peer.parkedDirty = false;
    peer.desiredParked = [];
    peer.riding = null;

    if (peer.umbrella) {
      if (peer.umbrella.parent) peer.umbrella.parent.remove(peer.umbrella);
      peer.umbrella = null;
    }
    if (peer.fishingRod) {
      if (peer.fishingRod.parent) peer.fishingRod.parent.remove(peer.fishingRod);
      peer.fishingRod = null;
    }
    if (peer.guitar) {
      if (peer.guitar.parent) peer.guitar.parent.remove(peer.guitar);
      peer.guitar = null;
    }
    if (peer.sparklerWand) {
      peer.sparklerWand.traverse((obj) => {
        if (!obj || !obj.isMesh) return;
        if (obj.geometry && !obj.geometry.userData?.__lzShared) {
          obj.geometry.dispose?.();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          if (mats[i] && !mats[i].userData?.__lzShared) {
            mats[i].dispose?.();
          }
        }
      });
      if (peer.sparklerWand.parent) peer.sparklerWand.parent.remove(peer.sparklerWand);
      peer.sparklerWand = null;
    }
    peer.pendingChatText = '';
    peer.pendingChatAt = 0;
    pendingChatSet.delete(peer.id);
    peer.forceCompactVeh = false;
    peer.forceCompactParkedIds?.clear?.();
    peer.sparklerUntilMs = 0;
    peer.umbrellaOpenAmt = 0;

    if (peer.avatar) {
      if (peer.avatar.parent) peer.avatar.parent.remove(peer.avatar);
      peer.avatar.dispose?.();
      peer.avatar = null;
    }
    if (peer.vehicle) {
      disposeVehicleMods3D(peer.vehicle);
      if (peer.vehicle.group.parent) peer.vehicle.group.parent.remove(peer.vehicle.group);
      peer.vehicle.dispose();
      peer.vehicle = null;
    }
    if (peer.petInst) {
      if (peer.petInst.group?.parent) peer.petInst.group.parent.remove(peer.petInst.group);
      peer.petInst.dispose?.();
      peer.petInst = null;
      peer.petSig = '';
    }
    disposePeerParkedVehicles(peer);
    disposeSprite(peer.nameplate);
    peer.nameplate = null;
    if (peer.buskBadge) {
      disposeSprite(peer.buskBadge);
      peer.buskBadge = null;
    }
    peer.busking = false;
    peer.buskStyle = '';
    clearPeerTransientSprites(peer);
    if (peer.root.parent) peer.root.parent.remove(peer.root);
  }

  function sweepGracePool(now) {
    if (gracePool.size === 0) return;
    for (const [id, entry] of gracePool) {
      if (now >= entry.expireAt) {
        gracePool.delete(id);
        hardDisposePeer(entry.peer);
      }
    }
  }

  function enqueuePeerBuild(peer) {
    if (!peer) return;
    if (!pendingBuildSet.has(peer.id)) {
      pendingBuildSet.add(peer.id);
      pendingBuildQueue.push(peer.id);
    }
  }

  function rebuildNameplate(peer) {
    peer.nameplateDirty = false;
    if (peer.nameplate) {
      disposeSprite(peer.nameplate);
      peer.nameplate = null;
    }
    const { texture, aspect } = createNameplateTexture(
      peer.nick,
      peer.residentNo,
      peer.cosmetics?.titleFrame || '',
      peer.cosmetics?.journeyTitle
    );
    if (!texture) return;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.name = `RemoteNameplate_${peer.id}`;
    const h = 0.42;
    sprite.scale.set(h * aspect, h, 1);
    const headBaseY = peer.vehicle ? peer.vehicle.height + 0.48 : 2.18;
    sprite.position.set(0, headBaseY, 0);
    sprite.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
    sprite.userData.skipAnimeOutline = true;
    peer.root.add(sprite);
    peer.nameplate = sprite;
  }

  function rebuildAvatar(peer, look) {
    const resolvedLook = look && typeof look === 'object' ? look : pickFallbackLook(peer.id);
    const sig = serializeLookSig(resolvedLook, peer.cosmetics);
    if (peer.avatar && peer.lookSig === sig) {
      peer.pendingLook = null;
      peer.pendingLookSig = '';
      return;
    }

    if (peer.umbrella && peer.umbrella.parent) {
      peer.umbrella.parent.remove(peer.umbrella);
    }
    if (peer.fishingRod && peer.fishingRod.parent) {
      peer.fishingRod.parent.remove(peer.fishingRod);
    }
    if (peer.guitar && peer.guitar.parent) {
      peer.guitar.parent.remove(peer.guitar);
    }
    if (peer.avatar) {
      if (peer.avatar.parent) peer.avatar.parent.remove(peer.avatar);
      peer.avatar.dispose?.();
      peer.avatar = null;
    }

    const avatar = createStreetAvatar(materials, resolvedLook, {
      lod: peer.lodLevel || 0,
      isRemote: true,
      cosmetics: peer.cosmetics || undefined,
    });
    markPassthrough(avatar);
    peer.root.add(avatar);
    peer.avatar = avatar;
    if (!peer.umbrella) {
      peer.umbrella = createRemoteUmbrella(materials);
    }
    attachRemoteUmbrellaToAvatar(peer.umbrella, avatar);
    if (!peer.fishingRod) {
      peer.fishingRod = createRemoteFishingRod(materials);
    }
    attachRemoteRodToAvatar(peer.fishingRod, avatar);
    if (!peer.guitar) {
      peer.guitar = createRemoteGuitar(materials);
    }
    attachRemoteGuitarToAvatar(peer.guitar, avatar);
    applyBarStateToPeerAvatar(peer);
    // 新建 Avatar 后清空 DJ / 热舞叠层缓存，确保下一帧按联机标志位完整重放
    peer.appliedDjMode = undefined;
    peer.appliedClubDance = undefined;
    peer.lookSig = sig;
    peer.avatarLook = { ...resolvedLook };
    peer.pendingLook = null;
    peer.pendingLookSig = '';
  }

  function queueAvatarBuild(peer, look) {
    const resolvedLook = look && typeof look === 'object' ? look : pickFallbackLook(peer.id);
    const sig = serializeLookSig(resolvedLook, peer.cosmetics);
    if (peer.avatar && peer.lookSig === sig) {
      peer.pendingLook = null;
      peer.pendingLookSig = '';
      return;
    }
    if (peer.pendingLook && peer.pendingLookSig === sig && pendingBuildSet.has(peer.id)) {
      return;
    }
    peer.pendingLook = { ...resolvedLook };
    peer.pendingLookSig = sig;
    enqueuePeerBuild(peer);
  }

  function queueNameplateBuild(peer) {
    peer.nameplateDirty = true;
    enqueuePeerBuild(peer);
  }

  function applyPeerVehicleModsToInst(peer, vehId, vehInst, stallOpen = false) {
    if (!peer || !vehId || !vehInst || !vehInst.isRealModel) return;
    const mods = peer.vehicleModsById?.[vehId] || null;
    if (!mods) return;
    try {
      applyVehicleMods3D(vehInst, vehId, mods, {
        plateText: mods.plate || '',
        plateStyle: mods.plateStyle || 'blue',
        stallLevel: Number(mods.stallLevel) || 1,
        stallOpen: Boolean(stallOpen),
        ninebotMods: vehId === 'ninebot' ? peer.ninebotMods : null,
      });
    } catch {
      /* ignore remote mod apply error */
    }
  }

  function disposePeerPet(peer) {
    if (!peer?.petInst) return;
    if (peer.petInst.group?.parent) peer.petInst.group.parent.remove(peer.petInst.group);
    peer.petInst.dispose?.();
    peer.petInst = null;
    peer.petSig = '';
    peer.petGroundOffsetY = 0;
  }

  function syncPeerCompanionPet(peer, { allowBuild = true } = {}) {
    if (!peer) return;
    const petId = resolvePeerPetId(peer.cosmetics);
    const accId = resolvePeerPetAcc(peer.cosmetics);
    const nextSig = petId ? `${petId}:${accId}` : '';
    peer.desiredPetSig = nextSig;
    if (!nextSig) {
      disposePeerPet(peer);
      return;
    }
    if (peer.petInst && peer.petSig === nextSig) return;
    if (peer.petInst) disposePeerPet(peer);
    const maxRemotePets = MAX_VISIBLE_REMOTE_PETS_BY_TIER[qualityTier] ?? MAX_VISIBLE_REMOTE_PETS_BY_TIER.high;
    if (!allowBuild || maxRemotePets <= 0 || !peer.petAllowed) return;
    try {
      const inst = createCompanionPetInstance(petId, {
        accessoryId: accId,
        isRemote: true,
        showName: false,
      });
      if (inst?.group) {
        markPassthrough(inst.group);
        inst.group.userData.skipAnimeOutline = true;
        inst.group.userData.skipPlanarReflection = true;
        inst.group.traverse((obj) => {
          if (!obj) return;
          if (obj.isMesh) obj.castShadow = false;
          if (!obj.userData) obj.userData = {};
          obj.userData.skipAnimeOutline = true;
          obj.userData.skipPlanarReflection = true;
        });
        inst.group.position.set(REMOTE_PET_LOCAL_X, 0, REMOTE_PET_LOCAL_Z);
        peer.root.add(inst.group);
        peer.petInst = inst;
        peer.petSig = nextSig;
        peer.petGroundOffsetY = 0;
      }
    } catch {
      /* ignore remote pet spawn error */
    }
  }

  function applyVehicleBuild(peer, cleanVeh, viewerPos = lastViewerPos, { allowRealBuild = true } = {}) {
    const forceCompact = Boolean(peer.forceCompactVeh);
    peer.forceCompactVeh = false;
    const eligibleReal = Boolean(
      !forceCompact &&
      cleanVeh &&
      shouldUseRealVehicleModel(peer, peer.x, peer.z, viewerPos, cleanVeh)
    );
    if (eligibleReal && !allowRealBuild) {
      // 本帧已达真车构建上限：延后 1 帧直接生成真车，不闪现轻量占位壳
      peer.vehDirty = true;
      return 'deferred';
    }
    peer.vehDirty = false;
    const wantReal = eligibleReal;
    if (!wantReal && !forceCompact && cleanVeh && peer.renderAllowed !== false && hasRealVehicleFactory(cleanVeh) && viewerPos) {
      const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;
      const dx = peer.x - viewerPos.x;
      const dz = peer.z - viewerPos.z;
      if (dx * dx + dz * dz <= highDistSq) {
        realVehRebalanceRequested = true;
      }
    }
    if (peer.vehId === cleanVeh && (!cleanVeh || Boolean(peer.vehicle?.isRealModel) === wantReal)) {
      return 'none';
    }

    const prevVehId = peer.vehId;
    if (peer.vehicle) {
      disposeVehicleMods3D(peer.vehicle);
      if (peer.vehicle.group.parent) peer.vehicle.group.parent.remove(peer.vehicle.group);
      peer.vehicle.dispose();
      peer.vehicle = null;
    }
    peer.vehId = cleanVeh;
    peer.lastVehHeadlights = null;
    peer.lastVehHazards = null;
    if (cleanVeh) {
      const distSq = viewerPos ? (peer.x - viewerPos.x) ** 2 + (peer.z - viewerPos.z) ** 2 : 0;
      peer.vehicleLodLevel = roadDetailLevel(cleanVeh, qualityTier, distSq);
      const vehInst = wantReal
        ? buildRealRemoteVehicle(cleanVeh, materials, peer.vehicleLodLevel)
        : buildCompactVehicleHull(cleanVeh, materials);
      if (vehInst.isRealModel && cleanVeh === 'ninebot' && peer.ninebotMods) {
        vehInst.applyMods?.(peer.ninebotMods);
      }
      if (vehInst.isRealModel) {
        applyPeerVehicleModsToInst(peer, cleanVeh, vehInst, false);
      }
      peer.root.add(vehInst.group);
      peer.vehicle = vehInst;
      if (prevVehId !== cleanVeh && peer.root.visible) {
        const rad = isTwoWheelerVehicle(cleanVeh) ? 1.4 : 2.3;
        triggerRemoteSummonVfx(peer, peer.x, peer.y, peer.z, rad);
      }
      return vehInst.isRealModel ? 'real' : 'compact';
    }
    return 'none';
  }

  function normalizeParkedList(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) return [];
    const out = [];
    for (let i = 0; i < rawList.length && out.length < 2; i++) {
      const item = rawList[i];
      if (Array.isArray(item) && item.length >= 5) {
        const id = typeof item[0] === 'string' && item[0].trim() ? item[0].trim() : '';
        const x = Number(item[1]);
        const y = Number(item[2]);
        const z = Number(item[3]);
        const yaw = Number(item[4]);
        const pf = item.length >= 6 && Number.isFinite(Number(item[5])) ? (Math.floor(Number(item[5])) >>> 0) & 0xff : 0;
        if (id && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(yaw)) {
          out.push({ id, x, y, z, yaw, pf });
        }
      } else if (item && typeof item === 'object') {
        const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
        const x = Number(item.x);
        const y = Number(item.y);
        const z = Number(item.z);
        const yaw = Number(item.yaw);
        const pf = Number.isFinite(Number(item.pf)) ? (Math.floor(Number(item.pf)) >>> 0) & 0xff : 0;
        if (id && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(yaw)) {
          out.push({ id, x, y, z, yaw, pf });
        }
      }
    }
    return out;
  }

  function applyParkedVehiclesBuild(peer, viewerPos = lastViewerPos, { allowRealBuild = true, maxRealBuilds = 1 } = {}) {
    peer.parkedDirty = false;
    const desired = Array.isArray(peer.desiredParked) ? peer.desiredParked : [];
    const existing = peer.parkedInstances;
    const nextList = [];
    const realBudget = allowRealBuild ? Math.max(0, Number(maxRealBuilds) || 0) : 0;
    let builtRealCount = 0;
    let needsMoreFrames = false;

    // 复用同车型已建实例，避免玩家微调车位时反复重建
    const reusable = new Map();
    for (let i = 0; i < existing.length; i++) {
      const e = existing[i];
      if (!e?.inst) continue;
      if (!reusable.has(e.id)) reusable.set(e.id, []);
      reusable.get(e.id).push(e);
    }

    const forceCompactIds = peer.forceCompactParkedIds && peer.forceCompactParkedIds.size > 0
      ? new Set(peer.forceCompactParkedIds)
      : null;
    if (peer.forceCompactParkedIds) peer.forceCompactParkedIds.clear();
    const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;

    for (let i = 0; i < desired.length; i++) {
      const d = desired[i];
      const bucket = reusable.get(d.id);
      let entry = bucket && bucket.length > 0 ? bucket.pop() : null;
      const forceCompact = Boolean(forceCompactIds && forceCompactIds.has(d.id));
      const dupWithActive = Boolean(peer.desiredVehId && peer.desiredVehId === d.id);
      const alreadyReal = Boolean(entry && entry.inst.isRealModel && !forceCompact && !dupWithActive);
      const eligibleReal = Boolean(
        !forceCompact &&
        !dupWithActive &&
        !alreadyReal &&
        shouldUseRealVehicleModel(peer, d.x, d.z, viewerPos, d.id, builtRealCount)
      );

      if (eligibleReal && builtRealCount >= realBudget) {
        // 本帧真车构建额度已用完：延后 1 帧直接生成真车，不闪现轻量占位壳
        needsMoreFrames = true;
        if (entry) {
          entry.x = d.x;
          entry.y = d.y;
          entry.z = d.z;
          entry.yaw = d.yaw;
          entry.pf = d.pf || 0;
          entry.inst.group.position.set(d.x, d.y, d.z);
          entry.inst.group.rotation.set(0, d.yaw, 0);
          entry.inst.group.visible =
            peer.renderAllowed !== false &&
            !dupWithActive &&
            !shouldHideParkedEntryBySightline(peer, entry);
          nextList.push(entry);
        }
        continue;
      }

      const wantReal = alreadyReal || (eligibleReal && builtRealCount < realBudget);
      if (!wantReal && !forceCompact && !dupWithActive && peer.renderAllowed !== false && hasRealVehicleFactory(d.id) && viewerPos) {
        const pdx = d.x - viewerPos.x;
        const pdz = d.z - viewerPos.z;
        if (pdx * pdx + pdz * pdz <= highDistSq) {
          realVehRebalanceRequested = true;
        }
      }

      if (entry && ((wantReal && !entry.inst.isRealModel) || (forceCompact && entry.inst.isRealModel))) {
        // 近距升级为高模真车，或画质自动降级时主动退回共享轻量壳并释放改装附件
        disposeVehicleMods3D(entry.inst);
        if (entry.inst.group.parent) entry.inst.group.parent.remove(entry.inst.group);
        entry.inst.dispose?.();
        entry = null;
      }
      if (!entry) {
        const distSq = viewerPos ? (d.x - viewerPos.x) ** 2 + (d.z - viewerPos.z) ** 2 : 0;
        const lodLevel = roadDetailLevel(d.id, qualityTier, distSq);
        const inst = wantReal
          ? buildRealRemoteVehicle(d.id, materials, lodLevel)
          : buildCompactVehicleHull(d.id, materials);
        if (inst.isRealModel) builtRealCount++;
        inst.group.name = `RemoteParkedVehicle_${peer.id}_${d.id}`;
        inst.group.userData.skipAnimeOutline = true;
        inst.group.userData.skipPlanarReflection = true;
        if (inst.isRealModel && d.id === 'ninebot' && peer.ninebotMods) {
          inst.applyMods?.(peer.ninebotMods);
        }
        inst.update?.(0, _parkedUpdateOpts);
        rootGroup.add(inst.group);
        if (peer.root.visible && !dupWithActive && !shouldHideParkedEntryBySightline(peer, d)) {
          triggerRemoteSummonVfx(peer, d.x, d.y, d.z, isTwoWheelerVehicle(d.id) ? 1.4 : 2.3);
        }
        entry = {
          id: d.id,
          x: d.x,
          y: d.y,
          z: d.z,
          yaw: d.yaw,
          pf: d.pf || 0,
          appliedPf: -1,
          animSettleTimer: 0.4,
          lastNightKey: -1,
          inst,
          lodLevel,
        };
      } else {
        entry.x = d.x;
        entry.y = d.y;
        entry.z = d.z;
        entry.yaw = d.yaw;
        entry.pf = d.pf || 0;
      }
      entry.inst.group.position.set(d.x, d.y, d.z);
      entry.inst.group.rotation.set(0, d.yaw, 0);
      if (entry.inst.isRealModel) {
        const stallOpen = Boolean((d.pf || 0) & PV_FLAG_ACCESSORY_OPEN);
        applyPeerVehicleModsToInst(peer, d.id, entry.inst, stallOpen);
      }
      entry.inst.group.visible =
        peer.renderAllowed !== false &&
        !dupWithActive &&
        !shouldHideParkedEntryBySightline(peer, entry);
      nextList.push(entry);
    }

    // 释放不再需要的停放车辆实例
    for (const bucket of reusable.values()) {
      for (let i = 0; i < bucket.length; i++) {
        const unused = bucket[i];
        if (unused?.inst) {
          disposeVehicleMods3D(unused.inst);
          if (unused.inst.group.parent) unused.inst.group.parent.remove(unused.inst.group);
          unused.inst.dispose?.();
        }
      }
    }
    peer.parkedInstances = nextList;
    if (needsMoreFrames) {
      peer.parkedDirty = true;
    }
    return builtRealCount;
  }

  function setParkedVehicles(id, rawList) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer) return false;
    const next = normalizeParkedList(rawList);
    peer.desiredParked = next;
    // 清空停放车极轻量，立刻卸载避免幽灵残车；新增/切换进入时间预算队列防峰值掉帧
    if (next.length === 0) {
      applyParkedVehiclesBuild(peer);
      return true;
    }
    peer.parkedDirty = true;
    enqueuePeerBuild(peer);
    return true;
  }

  function syncVehicle(peer, vehId) {
    const cleanVeh = typeof vehId === 'string' && vehId.trim() ? vehId.trim() : null;
    peer.desiredVehId = cleanVeh;
    if (isHeadlessEnv) {
      peer.vehId = cleanVeh;
      peer.vehDirty = false;
      return;
    }
    if (peer.vehId === cleanVeh) {
      // 严禁误清正在排队的真车升级/降级任务（此前每帧置 false 会导致方块车永远无法升级！）
      const awaitingDowngrade = Boolean(peer.forceCompactVeh && peer.vehicle?.isRealModel);
      const awaitingUpgrade = Boolean(cleanVeh && (!peer.vehicle || !peer.vehicle.isRealModel));
      if (!awaitingDowngrade && !awaitingUpgrade) {
        peer.vehDirty = false;
      }
      return;
    }
    peer.forceCompactVeh = false;
    // 下车拆壳极轻量，立即移除避免残留幽灵车；上车建壳进入时间预算队列防峰值掉帧
    if (!cleanVeh) {
      applyVehicleBuild(peer, null);
      return;
    }
    peer.vehDirty = true;
    enqueuePeerBuild(peer);
  }

  function peerHasPendingWork(peer) {
    return Boolean(peer && (peer.pendingLook || peer.nameplateDirty || peer.vehDirty || peer.parkedDirty));
  }

  function drainBuildQueue(viewerPos = null) {
    if (isHeadlessEnv || pendingBuildQueue.length === 0) return;
    const startMs = performance.now();
    let workDone = 0;
    let realVehiclesBuiltThisFrame = 0;

    while (pendingBuildQueue.length > 0) {
      if (workDone > 0 && performance.now() - startMs >= BUILD_BUDGET_MS) {
        break;
      }

      let pickIdx = 0;
      if (pendingBuildQueue.length > 1) {
        let bestDistSq = Infinity;
        for (let i = 0; i < pendingBuildQueue.length; i++) {
          const candId = pendingBuildQueue[i];
          if (isPriorityHostPeerId(candId)) {
            pickIdx = i;
            break;
          }
          const cand = peers.get(candId);
          if (!cand || !peerHasPendingWork(cand)) {
            pickIdx = i;
            break;
          }
          if (viewerPos) {
            const dx = cand.x - viewerPos.x;
            const dz = cand.z - viewerPos.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              pickIdx = i;
            }
          }
        }
      }

      const [peerId] = pendingBuildQueue.splice(pickIdx, 1);
      pendingBuildSet.delete(peerId);
      const peer = peers.get(peerId);
      if (!peer || !peerHasPendingWork(peer)) continue;

      if (peer.pendingLook) {
        rebuildAvatar(peer, peer.pendingLook);
        workDone++;
      }
      if (peer.vehDirty && (workDone === 0 || performance.now() - startMs < BUILD_BUDGET_MS)) {
        const vehRes = applyVehicleBuild(peer, peer.desiredVehId, viewerPos, {
          allowRealBuild: realVehiclesBuiltThisFrame < MAX_REAL_VEHICLES_PER_FRAME,
        });
        if (vehRes === 'real') realVehiclesBuiltThisFrame++;
        workDone++;
      }
      if (peer.parkedDirty && (workDone === 0 || performance.now() - startMs < BUILD_BUDGET_MS)) {
        const remainReal = Math.max(0, MAX_REAL_VEHICLES_PER_FRAME - realVehiclesBuiltThisFrame);
        const builtCount = applyParkedVehiclesBuild(peer, viewerPos, {
          allowRealBuild: remainReal > 0,
          maxRealBuilds: remainReal,
        });
        realVehiclesBuiltThisFrame += builtCount;
        workDone++;
      }
      if (peer.nameplateDirty && (workDone === 0 || performance.now() - startMs < BUILD_BUDGET_MS)) {
        rebuildNameplate(peer);
        workDone++;
      }
      // 若预算已耗尽且该玩家仍有剩余待建部件，放回队列下一帧继续
      if (peerHasPendingWork(peer)) {
        enqueuePeerBuild(peer);
        break;
      }
    }
  }

  function mergeAvatarLook(avatar, gender) {
    if (!avatar || typeof avatar !== 'object' || Object.keys(avatar).length === 0) {
      if (gender === 'female') return { ...FEMALE_DEFAULT_LOOK };
      if (gender === 'male') return { ...DEFAULT_LOOK };
      return null;
    }
    const resolvedGender =
      gender === 'female' || gender === 'male'
        ? gender
        : avatar.gender === 'female'
          ? 'female'
          : avatar.gender === 'male'
            ? 'male'
            : 'male';
    const base = resolvedGender === 'female' ? FEMALE_DEFAULT_LOOK : DEFAULT_LOOK;
    const merged = { ...base, ...avatar, gender: resolvedGender };
    if (avatar.showBag !== undefined) merged.showBag = Boolean(avatar.showBag);
    return merged;
  }

  function ensurePeer(id, initialData = {}, nowOverride = undefined) {
    const key = String(id || '').trim();
    if (!key) return null;
    let peer = peers.get(key);
    if (peer) return peer;

    const now = Number.isFinite(nowOverride) ? nowOverride : performance.now();
    const isPriority = isPriorityHostPeerId(key);
    const rawSt = Number(initialData.st);
    const hasSt = Number.isFinite(rawSt) && rawSt > 0;
    const initClock = createAdaptiveClockState({
      arrivalNowMs: now,
      serverStMs: hasSt ? rawSt : null,
      isPriorityHost: isPriority,
    });
    const initSnapTime = hasSt ? rawSt : now;
    const x = Number.isFinite(Number(initialData.x)) ? Number(initialData.x) : 0;
    const y = Number.isFinite(Number(initialData.y)) ? Number(initialData.y) : 0;
    const z = Number.isFinite(Number(initialData.z)) ? Number(initialData.z) : 0;
    const yaw = Number.isFinite(Number(initialData.yaw)) ? Number(initialData.yaw) : 0;
    const initVy = Number.isFinite(Number(initialData.vy)) ? Number(initialData.vy) : 0;
    const initSpd = Number.isFinite(Number(initialData.spd)) ? Math.max(0, Number(initialData.spd)) : 0;
    const initAct = String(initialData.act || 'idle');
    const initVeh = typeof initialData.veh === 'string' && initialData.veh.trim() ? initialData.veh.trim() : null;
    const initSeat = Number.isFinite(Number(initialData.seat)) ? Number(initialData.seat) : 0;
    const initFlags = Number.isFinite(Number(initialData.f))
      ? (Math.floor(Number(initialData.f)) >>> 0) & 0x3fffffff
      : 0;

    // 优先命中 3.5s 短暂宽限池，AOI 边界回弹零重建卡顿
    const savedBusk = buskingStates.get(key) || null;
    const pooled = gracePool.get(key);
    if (pooled) {
      gracePool.delete(key);
      peer = pooled.peer;
      peer.root.visible = true;
      peer.x = x;
      peer.y = y;
      peer.z = z;
      peer.yaw = yaw;
      peer.vy = initVy;
      peer.spd = initSpd;
      peer.act = initAct;
      peer.seat = initSeat;
      peer.flags = initFlags;
      if (peer.clock) {
        resetAdaptiveClockState(peer.clock, {
          arrivalNowMs: now,
          serverStMs: hasSt ? rawSt : null,
          isPriorityHost: isPriority,
        });
      } else {
        peer.clock = initClock;
      }
      peer.clockOffsetMs = peer.clock.clockOffsetMs;
      zeroPeerCorrection(peer);
      peer.hasDisplayedPose = false;
      peer.wasRiding = false;
      peer.justTeleported = false;
      peer.footYawOverrideOffset = 0;
      peer.extrapolating = false;
      peer.prevStepAngle = 0;
      peer.prevStepValid = false;
      peer.prevSignedTurnDeg = 0;
      peer.prevDtNormTurnDeg = 0;
      peer.prevTurnValid = false;
      peer.lastKinkDeg = 0;
      peer.maxKinkDeg = 0;
      peer.teleportCuts = 0;
      peer.lastSnapAt = now;
      peer.smoothVx = 0;
      peer.smoothVz = 0;
      peer.inferredFootYaw = null;
      peer.sidewaysTimer = 0;
      peer.prevSpd = 0;
      peer.brakeHoldTimer = 0;
      peer.wheelieAmt = 0;
      peer.crouchW = 0;
      peer.crashTumbleT = 0;
      peer.fishAnimT = 0;
      peer.busking = Boolean(savedBusk);
      peer.buskStyle = savedBusk ? savedBusk.style : '';
      peer.buskAnimT = 0;
      peer.buskNoteTimer = 1.0;
      peer.buskEmote = null;
      peer.remoteParkour = null;
      peer.lastVehHeadlights = null;
      peer.lastVehHazards = null;
      peer.homeKey = typeof initialData.homeKey === 'string' ? initialData.homeKey.trim() : '';
      applyPeerWatercraftData(peer, initialData.wc || null);
      if (initialData.cosmetics !== undefined) {
        peer.cosmetics = normalizeRemoteCosmetics(initialData.cosmetics);
      }
      if (initialData.vehicleMods && typeof initialData.vehicleMods === 'object') {
        const vmVid = String(initialData.vehicleMods.vehicleId || initVeh || 'default');
        if (!peer.vehicleModsById) peer.vehicleModsById = {};
        peer.vehicleModsById[vmVid] = { ...initialData.vehicleMods };
      }
      peer.umbrellaOpenAmt = 0;
      if (peer.umbrella) peer.umbrella.visible = false;
      if (peer.fishingRod) peer.fishingRod.visible = false;
      if (peer.guitar) peer.guitar.visible = false;
      syncPeerBuskBadge(peer);
      peer.snapshots.length = 0;
      peer.snapHead = 0;
      peer.snapshots.push({
        t: initSnapTime,
        x,
        y,
        z,
        yaw,
        vy: peer.vy,
        spd: peer.spd,
        act: initAct,
        veh: initVeh,
        seat: initSeat,
        f: initFlags,
      });
      peer.root.position.set(x, y, z);
      peer.root.rotation.y = yaw;
      if (priorityHostId && key === priorityHostId) {
        peer.root.updateMatrixWorld(true);
      }
      peers.set(key, peer);

      if (
        typeof initialData.nick === 'string' ||
        typeof initialData.nickname === 'string' ||
        typeof initialData.residentNo === 'string' ||
        typeof initialData.userId === 'string' ||
        typeof initialData.uid === 'string' ||
        initialData.ninebotMods
      ) {
        updateProfile(key, initialData);
      } else if (!peer.nameplate && !isHeadlessEnv) {
        queueNameplateBuild(peer);
      }
      const nextLook = mergeAvatarLook(initialData.avatar || initialData.avatarLook, initialData.gender);
      if (!isHeadlessEnv && (nextLook || !peer.avatar || initialData.cosmetics !== undefined)) {
        queueAvatarBuild(peer, nextLook || peer.avatarLook);
      }
      if (initialData.cosmetics !== undefined) {
        if (!isHeadlessEnv) queueNameplateBuild(peer);
        syncPeerCompanionPet(peer, { allowBuild: false });
      }
      syncVehicle(peer, initVeh);
      if (initialData.riding !== undefined) {
        peer.riding = initialData.riding && initialData.riding.hostId ? { ...initialData.riding } : null;
      }
      if (Array.isArray(initialData.pv)) {
        setParkedVehicles(key, initialData.pv);
      } else if (peer.parkedInstances?.length) {
        applyParkedVehiclesBuild(peer);
      }
      return peer;
    }

    const root = new THREE.Group();
    root.name = `RemotePlayer_${key}`;
    root.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
    rootGroup.add(root);

    root.position.set(x, y, z);
    root.rotation.y = yaw;
    if (priorityHostId && key === priorityHostId) {
      root.updateMatrixWorld(true);
    }

    const initLook = mergeAvatarLook(initialData.avatar || initialData.avatarLook, initialData.gender);

    peer = {
      id: key,
      userId: String(initialData.userId || initialData.uid || '').trim(),
      nick: String(initialData.nick || initialData.nickname || '柳州市民').trim() || '柳州市民',
      residentNo: String(initialData.residentNo || '').trim(),
      avatarLook: initLook,
      lookSig: '',
      pendingLook: null,
      pendingLookSig: '',
      nameplateDirty: false,
      vehDirty: false,
      forceCompactVeh: false,
      desiredVehId: null,
      parkedDirty: false,
      forceCompactParkedIds: new Set(),
      desiredParked: [],
      parkedInstances: [],
      riding: initialData.riding && initialData.riding.hostId ? { ...initialData.riding } : null,
      lodLevel: 0,
      vehicleLodLevel: 0,
      outlineSkipped: false,
      outlineAllowed: true,
      pendingChatText: '',
      pendingChatAt: 0,
      root,
      avatar: null,
      umbrella: null,
      fishingRod: null,
      guitar: null,
      sparklerWand: null,
      sparklerUntilMs: 0,
      umbrellaOpenAmt: 0,
      stepPhase: 0,
      ninebotMods: initialData.ninebotMods && typeof initialData.ninebotMods === 'object' ? { ...initialData.ninebotMods } : null,
      cosmetics: normalizeRemoteCosmetics(initialData.cosmetics),
      vehicleModsById:
        initialData.vehicleMods && typeof initialData.vehicleMods === 'object'
          ? { [String(initialData.vehicleMods.vehicleId || initVeh || 'default')]: { ...initialData.vehicleMods } }
          : {},
      petInst: null,
      petSig: '',
      desiredPetSig: '',
      petAllowed: false,
      petGroundOffsetY: 0,
      vehicle: null,
      vehId: null,
      homeKey: typeof initialData.homeKey === 'string' ? initialData.homeKey.trim() : '',
      wc: null,
      wcInst: null,
      wcPhase: Math.random() * Math.PI * 2,
      lastVehHeadlights: null,
      lastVehHazards: null,
      nameplate: null,
      busking: Boolean(savedBusk),
      buskStyle: savedBusk ? savedBusk.style : '',
      buskBadge: null,
      buskAnimT: 0,
      buskNoteTimer: 1.0,
      buskEmote: null,
      chatBubble: null,
      chatTimer: 0,
      tipBanner: null,
      tipBannerTimer: 0,
      bursts: [],
      emote: null,
      x,
      y,
      z,
      yaw,
      smoothVx: 0,
      smoothVz: 0,
      inferredFootYaw: null,
      sidewaysTimer: 0,
      footYawOverrideOffset: 0,
      prevSpd: initSpd,
      brakeHoldTimer: 0,
      wheelieAmt: 0,
      crouchW: 0,
      crashTumbleT: 0,
      fishAnimT: 0,
      remoteParkour: null,
      vy: initVy,
      spd: initSpd,
      act: initAct,
      seat: initSeat,
      flags: initFlags,
      clock: initClock,
      clockOffsetMs: initClock.clockOffsetMs,
      corrOffsetX: 0,
      corrOffsetY: 0,
      corrOffsetZ: 0,
      corrOffsetYaw: 0,
      corrVelX: 0,
      corrVelY: 0,
      corrVelZ: 0,
      corrVelYaw: 0,
      hasDisplayedPose: false,
      wasRiding: false,
      justTeleported: false,
      extrapolating: false,
      prevStepAngle: 0,
      prevStepValid: false,
      prevSignedTurnDeg: 0,
      prevDtNormTurnDeg: 0,
      prevTurnValid: false,
      lastKinkDeg: 0,
      maxKinkDeg: 0,
      teleportCuts: 0,
      lastSnapAt: now,
      snapHead: 0,
      snapshots: [
        {
          t: initSnapTime,
          x,
          y,
          z,
          yaw,
          vy: initVy,
          spd: initSpd,
          act: initAct,
          veh: initVeh,
          seat: initSeat,
          f: initFlags,
        },
      ],
    };

    peers.set(key, peer);
    if (!isHeadlessEnv) {
      queueAvatarBuild(peer, peer.avatarLook);
      queueNameplateBuild(peer);
      if (peer.busking) syncPeerBuskBadge(peer);
      if (resolvePeerPetId(peer.cosmetics)) syncPeerCompanionPet(peer, { allowBuild: false });
      if (initVeh) syncVehicle(peer, initVeh);
    } else {
      peer.desiredVehId = initVeh;
    }
    if (initialData.wc) applyPeerWatercraftData(peer, initialData.wc);
    if (Array.isArray(initialData.pv) && initialData.pv.length > 0 && !isHeadlessEnv) {
      setParkedVehicles(key, initialData.pv);
    }

    return peer;
  }

  function drainNetSimQueue(now) {
    if (netSimQueueHead >= netSimQueue.length) return;
    while (netSimQueueHead < netSimQueue.length && netSimQueue[netSimQueueHead].deliverAt <= now) {
      const item = netSimQueue[netSimQueueHead++];
      ingestSnapshotNow(item.id, item.data, now);
    }
    if (netSimQueueHead >= 32 || netSimQueueHead >= netSimQueue.length) {
      if (netSimQueueHead >= netSimQueue.length) {
        netSimQueue.length = 0;
        netSimQueueHead = 0;
      } else {
        netSimQueue.splice(0, netSimQueueHead);
        netSimQueueHead = 0;
      }
    }
  }

  function ingestSnapshotNow(id, data = {}, nowOverride = undefined) {
    const key = String(id || '').trim();
    if (!key) return null;
    const now = Number.isFinite(nowOverride) ? nowOverride : performance.now();
    const existed = peers.has(key);
    const peer = ensurePeer(key, data, now);
    if (!peer) return null;
    if (!existed) {
      smoothnessTelemetry.totalSnapshotsIngested++;
      return peer;
    }

    const x = Number.isFinite(Number(data.x)) ? Number(data.x) : peer.x;
    const y = Number.isFinite(Number(data.y)) ? Number(data.y) : peer.y;
    const z = Number.isFinite(Number(data.z)) ? Number(data.z) : peer.z;
    const yaw = Number.isFinite(Number(data.yaw)) ? Number(data.yaw) : peer.yaw;
    const vy = Number.isFinite(Number(data.vy)) ? Number(data.vy) : 0;
    const spd = Number.isFinite(Number(data.spd)) ? Math.max(0, Number(data.spd)) : 0;
    const act = typeof data.act === 'string' && data.act ? data.act : 'idle';
    const veh = typeof data.veh === 'string' && data.veh ? data.veh : null;
    const seat = Number.isFinite(Number(data.seat)) ? Number(data.seat) : 0;
    const f =
      data.f !== undefined && Number.isFinite(Number(data.f))
        ? (Math.floor(Number(data.f)) >>> 0) & 0x3fffffff
        : peer.flags || 0;

    if (
      typeof data.nick === 'string' ||
      typeof data.nickname === 'string' ||
      typeof data.residentNo === 'string' ||
      typeof data.userId === 'string' ||
      typeof data.uid === 'string' ||
      data.ninebotMods
    ) {
      updateProfile(peer.id, data);
    }
    if (Array.isArray(data.pv) && !isHeadlessEnv) {
      setParkedVehicles(peer.id, data.pv);
    }
    if (data.riding !== undefined) {
      peer.riding = data.riding && data.riding.hostId ? { ...data.riding } : null;
    }
    if (data.homeKey !== undefined) {
      peer.homeKey = typeof data.homeKey === 'string' ? data.homeKey.trim() : '';
    }
    if (data.wc !== undefined) {
      applyPeerWatercraftData(peer, data.wc);
    }
    if (!isHeadlessEnv && (data.avatar || data.avatarLook)) {
      const nextLook = mergeAvatarLook(data.avatar || data.avatarLook, data.gender);
      if (nextLook) queueAvatarBuild(peer, nextLook);
    }

    const isPriority = isPriorityHostPeerId(peer.id);
    const rawSt = Number(data.st);
    const hasSt = Number.isFinite(rawSt) && rawSt > 0;
    const snaps = peer.snapshots;
    let last = snaps.length > peer.snapHead ? snaps[snaps.length - 1] : null;
    let isTeleport = false;
    if (last) {
      const dx = x - last.x;
      const dy = y - last.y;
      const dz = z - last.z;
      if (dx * dx + dz * dz > TELEPORT_SNAP_DIST_SQ || Math.abs(dy) > TELEPORT_SNAP_VERT_DIST) {
        isTeleport = true;
      }
    }

    if (isTeleport) {
      // 瞬移直切保护：快速传送 / 进出 1802 室 / 重生大跳变立即清空缓冲与修正偏移，绝不跨城滑行
      snaps.length = 0;
      peer.snapHead = 0;
      last = null;
      zeroPeerCorrection(peer);
      resetAdaptiveClockState(peer.clock, {
        arrivalNowMs: now,
        serverStMs: hasSt ? rawSt : null,
        isPriorityHost: isPriority,
      });
      peer.clockOffsetMs = peer.clock.clockOffsetMs;
      const tpSnapTime = hasSt ? rawSt : now;
      snaps.push({ t: tpSnapTime, x, y, z, yaw, vy, spd, act, veh, seat, f });
      peer.x = x;
      peer.y = y;
      peer.z = z;
      peer.yaw = yaw;
      peer.vy = vy;
      peer.spd = spd;
      peer.act = act;
      peer.flags = f;
      peer.smoothVx = 0;
      peer.smoothVz = 0;
      peer.inferredFootYaw = null;
      peer.sidewaysTimer = 0;
      peer.footYawOverrideOffset = 0;
      peer.prevStepValid = false;
      peer.prevTurnValid = false;
      peer.justTeleported = true;
      peer.teleportCuts++;
      smoothnessTelemetry.totalTeleportCuts++;
      peer.root.position.set(x, y, z);
      peer.root.rotation.y = yaw;
      if (priorityHostId && peer.id === priorityHostId) {
        peer.root.updateMatrixWorld(true);
      }
      peer.lastSnapAt = now;
      smoothnessTelemetry.totalSnapshotsIngested++;
      return peer;
    }

    // 在写入新快照前记录当前播放时刻的路径求值，用于捕获外推退出/迟到包改写当前轨迹的精确差值
    const canTrackRewrite = Boolean(peer.hasDisplayedPose && snaps.length >= 1 && !peer.riding);
    if (canTrackRewrite) {
      evaluatePeerPathAt(peer, peer.clock.playClockMs, _preSnapEval);
    }

    const clkRes = updateAdaptiveClockOnPacket(peer.clock, now, hasSt ? rawSt : null, isPriority);
    peer.clockOffsetMs = peer.clock.clockOffsetMs;
    if (clkRes.rebaseDeltaMs !== 0) {
      for (let i = 0; i < snaps.length; i++) {
        snaps[i].t += clkRes.rebaseDeltaMs;
      }
      peer.clock.playClockMs += clkRes.rebaseDeltaMs;
    }

    let snapTime = clkRes.snapTime;
    if (last && snapTime < last.t + MIN_SNAP_STEP_MS) {
      snapTime = last.t + MIN_SNAP_STEP_MS;
    }

    const sample = { t: snapTime, x, y, z, yaw, vy, spd, act, veh, seat, f };
    resumeAfterIdle(peer, last, sample);
    sample.takeoffY = stationaryJumpFloor(last, sample);
    snaps.push(sample);
    const activeCount = snaps.length - peer.snapHead;
    if (activeCount > 20) {
      peer.snapHead = snaps.length - 20;
    }
    if (peer.snapHead >= 17) {
      const dropCount = peer.snapHead - 1;
      snaps.splice(0, dropCount);
      peer.snapHead -= dropCount;
    }

    if (canTrackRewrite) {
      evaluatePeerPathAt(peer, peer.clock.playClockMs, _postSnapEval);
      const cdx = _preSnapEval.x - _postSnapEval.x;
      const cdy = _preSnapEval.y - _postSnapEval.y;
      const cdz = _preSnapEval.z - _postSnapEval.z;
      const cdyaw = shortestAngleDiff(_postSnapEval.yaw, _preSnapEval.yaw);
      if (cdx * cdx + cdy * cdy + cdz * cdz > 1e-8 || Math.abs(cdyaw) > 1e-4) {
        const corrOmega = isPriority ? PRIORITY_CRIT_DAMP_OMEGA : CRIT_DAMP_OMEGA;
        injectPeerCorrection(peer, cdx, cdy, cdz, cdyaw, corrOmega);
      }
    }

    peer.lastSnapAt = now;
    smoothnessTelemetry.totalSnapshotsIngested++;
    return peer;
  }

  function pushSnapshot(id, data = {}, nowOverride = undefined) {
    if (!netSimEnabled) {
      return ingestSnapshotNow(id, data, nowOverride);
    }
    const key = String(id || '').trim();
    if (!key) return null;
    const now = Number.isFinite(nowOverride) ? nowOverride : performance.now();
    // 首次建档立即入池，后续所有状态快照均经过可复现弱网延迟/抖动/尖峰 FIFO 队列
    if (!peers.has(key)) {
      return ingestSnapshotNow(key, data, now);
    }
    let delayMs = initNetSim.lagMs;
    if (initNetSim.jitterMs > 0) {
      delayMs += (netSimRng() * 2 - 1) * initNetSim.jitterMs;
    }
    if (initNetSim.spikeProb > 0 && netSimRng() < initNetSim.spikeProb) {
      delayMs += 150 + netSimRng() * 170;
      netSimSpikeCount++;
    }
    if (delayMs < 0) delayMs = 0;
    // WebSocket 基于 TCP，保留严格 FIFO 顺序（尖峰自然形成真实队头阻塞成团到达）
    const deliverAt = Math.max(now + delayMs, netSimLastDeliverAt);
    netSimLastDeliverAt = deliverAt;
    netSimDelayedCount++;
    netSimQueue.push({
      deliverAt,
      id: key,
      data: data && typeof data === 'object' ? { ...data } : {},
    });
    return peers.get(key) || null;
  }

  function updateProfile(id, profile = {}) {
    const peer = peers.get(String(id || '').trim());
    if (!peer || !profile || typeof profile !== 'object') return;
    let nameplateDirty = false;
    const nextNick = typeof profile.nick === 'string'
      ? profile.nick.trim()
      : typeof profile.nickname === 'string'
        ? profile.nickname.trim()
        : '';
    if (nextNick && nextNick !== peer.nick) {
      peer.nick = nextNick;
      nameplateDirty = true;
    }
    if (typeof profile.residentNo === 'string') {
      const nextRes = profile.residentNo.trim();
      if (nextRes !== peer.residentNo) {
        peer.residentNo = nextRes;
        nameplateDirty = true;
      }
    }
    if (typeof profile.userId === 'string' || typeof profile.uid === 'string') {
      const nextUid = String(profile.userId || profile.uid || '').trim();
      if (nextUid) {
        peer.userId = nextUid;
      }
    }
    if (nameplateDirty) {
      queueNameplateBuild(peer);
    }
    const nextAvatar = mergeAvatarLook(profile.avatar || profile.avatarLook, profile.gender);
    if (nextAvatar) {
      queueAvatarBuild(peer, nextAvatar);
    }
    if (profile.ninebotMods && typeof profile.ninebotMods === 'object') {
      peer.ninebotMods = { ...profile.ninebotMods };
      if (peer.vehicle && peer.vehId === 'ninebot') {
        peer.vehicle.applyMods?.(peer.ninebotMods);
      }
      if (Array.isArray(peer.parkedInstances)) {
        for (let i = 0; i < peer.parkedInstances.length; i++) {
          const e = peer.parkedInstances[i];
          if (e?.id === 'ninebot' && e.inst) {
            e.inst.applyMods?.(peer.ninebotMods);
          }
        }
      }
    }
  }

  function triggerEmote(id, emoteId) {
    const peer = peers.get(String(id || '').trim());
    if (!peer) return;
    const def = EMOTE_BY_ID.get(String(emoteId || '').trim());
    if (!def) return;
    peer.emote = { def, t: 0, w: 0, stopping: false };
    if (def.icon) {
      showInteractionBurst(peer.id, def.icon);
    }
  }

  function applyPeerChatBubbleNow(peer, clean) {
    if (!peer || !clean) return;
    if (peer.chatBubble) {
      disposeSprite(peer.chatBubble);
      peer.chatBubble = null;
    }
    const tex = createChatBubbleTexture(clean, peer.cosmetics?.chatBubble || '');
    if (!tex) return;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 1,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.name = `RemoteChatBubble_${peer.id}`;
    sprite.scale.set(2.55, 0.8, 1);
    const headBaseY = peer.vehicle ? peer.vehicle.height + 0.48 : 2.18;
    sprite.position.set(0, headBaseY + 0.68, 0);
    sprite.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
    sprite.userData.skipAnimeOutline = true;
    sprite.userData.skipPlanarReflection = true;
    peer.root.add(sprite);
    peer.chatBubble = sprite;
    peer.chatTimer = CHAT_BUBBLE_DURATION;
  }

  function drainChatBubbleQueue(viewerPos, now) {
    if (isHeadlessEnv || pendingChatBubbles.length === 0) return;
    let built = 0;
    while (pendingChatBubbles.length > 0 && built < MAX_CHAT_BUBBLES_PER_FRAME) {
      let pickIdx = 0;
      if (pendingChatBubbles.length > 1 && viewerPos) {
        let bestDistSq = Infinity;
        for (let i = 0; i < pendingChatBubbles.length; i++) {
          const cand = peers.get(pendingChatBubbles[i]);
          if (!cand || !cand.pendingChatText || cand.renderAllowed === false || now - (cand.pendingChatAt || 0) > CHAT_BUBBLE_QUEUE_STALE_MS) {
            pickIdx = i;
            break;
          }
          const dx = cand.x - viewerPos.x;
          const dz = cand.z - viewerPos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            pickIdx = i;
          }
        }
      }
      const [peerId] = pendingChatBubbles.splice(pickIdx, 1);
      pendingChatSet.delete(peerId);
      const peer = peers.get(peerId);
      if (!peer) continue;
      const text = peer.pendingChatText;
      const queuedAt = peer.pendingChatAt || 0;
      peer.pendingChatText = '';
      peer.pendingChatAt = 0;
      if (!text || peer.renderAllowed === false || now - queuedAt > CHAT_BUBBLE_QUEUE_STALE_MS) {
        continue;
      }
      applyPeerChatBubbleNow(peer, text);
      built++;
    }
  }

  function showChatBubble(id, text) {
    const peer = peers.get(String(id || '').trim());
    if (!peer) return;
    const clean = String(text || '').trim();
    if (!clean) return;
    if (peer.renderAllowed === false) return;

    // 按帧预算分批绘制 Canvas2D 气泡贴图（每帧至多 2 个），同一玩家连续发言直接覆盖合批，杜绝百人刷屏单帧卡顿
    peer.pendingChatText = clean;
    peer.pendingChatAt = performance.now();
    if (!pendingChatSet.has(peer.id)) {
      while (pendingChatBubbles.length >= MAX_PENDING_CHAT_BUBBLES) {
        const droppedId = pendingChatBubbles.shift();
        pendingChatSet.delete(droppedId);
        const droppedPeer = peers.get(droppedId);
        if (droppedPeer) {
          droppedPeer.pendingChatText = '';
          droppedPeer.pendingChatAt = 0;
        }
      }
      pendingChatBubbles.push(peer.id);
      pendingChatSet.add(peer.id);
    }
  }

  function showInteractionBurst(id, kindOrIcon) {
    const peer = peers.get(String(id || '').trim());
    if (!peer) return;
    const icon = INTERACT_ICON_MAP[kindOrIcon] || String(kindOrIcon || '👋');
    const cached = getCachedBurstAsset(icon);
    if (!cached) return;
    const sprite = new THREE.Sprite(cached.material);
    sprite.name = `RemoteBurst_${peer.id}`;
    sprite.scale.set(0.55, 0.55, 1);
    const offsetX = (Math.random() - 0.5) * 0.45;
    sprite.position.set(offsetX, 2.35, 0);
    sprite.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer player avatar (anti-griefing)
    sprite.userData.skipAnimeOutline = true;
    peer.root.add(sprite);
    peer.bursts.push({
      sprite,
      asset: cached,
      age: 0,
      startX: offsetX,
      startY: 2.35,
    });
    // Cap burst sprites per peer
    while (peer.bursts.length > 5) {
      const old = peer.bursts.shift();
      disposeSprite(old.sprite);
    }
  }

  function setPeerBusking(peerId, active, style = 'folk') {
    const key = String(peerId || '').trim();
    if (!key) return false;
    const isActive = Boolean(active);
    const cleanStyle = String(style || 'folk').trim().slice(0, 24) || 'folk';

    if (isActive) {
      buskingStates.set(key, { style: cleanStyle, startedAt: performance.now() });
      while (buskingStates.size > MAX_BUSK_STATES) {
        const oldestKey = buskingStates.keys().next().value;
        buskingStates.delete(oldestKey);
      }
    } else {
      buskingStates.delete(key);
    }

    const peer = peers.get(key) || gracePool.get(key)?.peer || null;
    if (!peer) return isActive;
    peer.busking = isActive;
    peer.buskStyle = isActive ? cleanStyle : '';
    if (isActive) {
      peer.buskAnimT = 0;
      peer.buskNoteTimer = 0.8;
    } else {
      peer.buskAnimT = 0;
      if (peer.buskEmote) peer.buskEmote.stopping = true;
      if (peer.guitar) peer.guitar.visible = false;
    }
    syncPeerBuskBadge(peer);
    return true;
  }

  function showPeerTipEffect(targetId, fromName, amount) {
    const key = String(targetId || '').trim();
    const peer = peers.get(key);
    if (!peer) return false;
    const amt = Math.max(1, Math.round(Number(amount) || 10));
    const giver = String(fromName || '热心市民').trim().slice(0, 14) || '热心市民';

    showInteractionBurst(peer.id, '💰');
    if (amt >= 50) {
      showInteractionBurst(peer.id, '🎉');
    } else {
      showInteractionBurst(peer.id, '✨');
    }

    if (peer.tipBanner) {
      disposeSprite(peer.tipBanner);
      peer.tipBanner = null;
    }
    const tex = createTipBannerTexture(giver, amt);
    if (tex) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        opacity: 1,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.name = `RemoteTipBanner_${peer.id}`;
      sprite.scale.set(2.3, 0.44, 1);
      sprite.renderOrder = 6;
      const headBaseY = peer.vehicle ? peer.vehicle.height + 0.48 : 2.18;
      sprite.position.set(0, headBaseY + (peer.busking ? 0.96 : 0.64), 0);
      sprite.userData.obstacle = false; // collision-allow-passthrough: remote multiplayer tip toast
      sprite.userData.skipAnimeOutline = true;
      sprite.userData.skipPlanarReflection = true;
      peer.root.add(sprite);
      peer.tipBanner = sprite;
      peer.tipBannerTimer = TIP_BANNER_DURATION;
    }

    if (!peer.busking && !peer.emote && !peer.vehicle && !peer.riding && peer.spd <= 0.8) {
      const happyDef = EMOTE_BY_ID.get('happy');
      if (happyDef) {
        peer.emote = { def: happyDef, t: 0, w: 0, stopping: false };
      }
    }
    return true;
  }

  function removePeer(id, { immediate = false } = {}) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer) {
      if (immediate && gracePool.has(key)) {
        const entry = gracePool.get(key);
        gracePool.delete(key);
        hardDisposePeer(entry.peer);
        return true;
      }
      return false;
    }
    peers.delete(key);
    pendingBuildSet.delete(key);
    pendingChatSet.delete(key);
    peer.pendingLook = null;
    peer.pendingLookSig = '';
    peer.pendingChatText = '';
    peer.pendingChatAt = 0;
    peer.nameplateDirty = false;
    peer.vehDirty = false;
    peer.forceCompactVeh = false;
    peer.parkedDirty = false;
    peer.forceCompactParkedIds?.clear?.();

    if (immediate) {
      hardDisposePeer(peer);
      return true;
    }

    // 放入 3.5s 宽限池保留骨骼与昵称牌，但离场立即回收停放车辆与游艇释放显存（gracePool 上限 8）
    peer.root.visible = false;
    disposePeerParkedVehicles(peer);
    disposePeerWatercraft(peer);
    peer.wc = null;
    peer.desiredParked = [];
    clearPeerTransientSprites(peer);
    peer.snapshots.length = 0;
    peer.snapHead = 0;
    peer.clockOffsetMs = null;
    zeroPeerCorrection(peer);
    peer.hasDisplayedPose = false;
    peer.wasRiding = false;
    peer.justTeleported = false;
    peer.extrapolating = false;
    peer.prevStepValid = false;
    peer.prevTurnValid = false;
    gracePool.set(key, { peer, expireAt: performance.now() + GRACE_POOL_MS });
    while (gracePool.size > MAX_GRACE_POOL) {
      const oldestKey = gracePool.keys().next().value;
      const oldest = gracePool.get(oldestKey);
      gracePool.delete(oldestKey);
      hardDisposePeer(oldest?.peer);
    }
    return true;
  }

  function setPeerRiding(id, riding) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer) return false;
    peer.riding = riding && riding.hostId ? { ...riding } : null;
    if (peer.riding) {
      syncVehicle(peer, null);
    }
    return true;
  }

  function getPeerVehicleSeatWorldTransform(hostId, vehId, seatIndex = 1) {
    const host = peers.get(String(hostId || '').trim());
    if (!host || !host.root || !host.root.visible) return null;
    let vehInst = null;
    let carX = host.x;
    let carY = host.y;
    let carZ = host.z;
    let yaw = host.yaw;
    let speed = host.spd || 0;
    let steer = 0;

    if (host.vehicle && (!vehId || host.vehId === vehId)) {
      vehInst = host.vehicle;
    } else if (Array.isArray(host.parkedInstances)) {
      for (let i = 0; i < host.parkedInstances.length; i++) {
        const e = host.parkedInstances[i];
        if (e?.inst && (!vehId || e.id === vehId)) {
          vehInst = e.inst;
          carX = e.x;
          carY = e.y;
          carZ = e.z;
          yaw = e.yaw;
          speed = 0;
          break;
        }
      }
    }
    if (!vehInst || !vehInst.group) {
      // 载具壳仍在分帧构建中时，回退至车主/车位锚点防闪烁
      const parked = Array.isArray(host.desiredParked)
        ? host.desiredParked.find((p) => !vehId || p.id === vehId)
        : null;
      const ax = parked ? parked.x : host.x;
      const ay = parked ? parked.y : host.y;
      const az = parked ? parked.z : host.z;
      const ayaw = parked ? parked.yaw : host.yaw;
      const isTwo = Boolean(vehId && isTwoWheelerVehicle(vehId));
      return {
        x: ax,
        y: ay + (isTwo ? 0.12 : 0.35),
        z: az,
        yaw: ayaw,
        seatPitch: 0,
        exitSide: -1,
        isTwoWheeler: isTwo,
        riderPose: null,
        speed: parked ? 0 : host.spd || 0,
        steer: 0,
        carX: ax,
        carY: ay,
        carZ: az,
        height: isTwo ? 1.55 : 1.75,
        ready: false,
      };
    }

    host.root.updateMatrixWorld(true);
    vehInst.group.updateMatrixWorld(true);
    const isTwo = Boolean(vehInst.isTwoWheeler);
    const rawSeats = Array.isArray(vehInst.rawSeats) ? vehInst.rawSeats : [];
    const layouts = Array.isArray(vehInst.seatLayouts) ? vehInst.seatLayouts : [];
    const idx = Math.max(0, Math.min(Math.max(rawSeats.length, layouts.length) - 1, Number(seatIndex) || 1));
    const rawSeat = rawSeats[idx] || rawSeats[0] || null;
    const layout = layouts[idx] || layouts[0] || null;

    let seatPitch = 0;
    let exitSide = idx % 2 === 1 ? -1 : 1;
    if (rawSeat?.mount) {
      const defaultY = isTwo && vehInst.riderPose ? (Number(vehInst.riderPose.seatY) || 0.78) - 0.78 : 0;
      _seatWorldTmp
        .set(0, rawSeat.occupantOffsetY ?? defaultY, rawSeat.occupantOffsetZ ?? 0)
        .applyMatrix4(rawSeat.mount.matrixWorld);
      seatPitch = Number(rawSeat.occupantPitch) || 0;
      exitSide = Number(rawSeat.exitSide) || exitSide;
    } else if (layout) {
      _seatWorldTmp.set(layout.x, layout.y, layout.z).applyMatrix4(vehInst.group.matrixWorld);
      seatPitch = Number(layout.pitch) || 0;
      exitSide = Number(layout.exitSide) || exitSide;
    } else {
      _seatWorldTmp.set(isTwo ? 0 : -0.36, isTwo ? 0.08 : 0.35, isTwo ? -0.45 : 0.0).applyMatrix4(vehInst.group.matrixWorld);
    }

    return {
      x: _seatWorldTmp.x,
      y: _seatWorldTmp.y,
      z: _seatWorldTmp.z,
      yaw,
      seatPitch,
      exitSide,
      isTwoWheeler: isTwo,
      riderPose: vehInst.riderPose || null,
      speed,
      steer,
      carX,
      carY,
      carZ,
      height: vehInst.height || (isTwo ? 1.55 : 1.75),
      ready: true,
    };
  }

  function clear() {
    netSimQueue.length = 0;
    netSimQueueHead = 0;
    netSimLastDeliverAt = 0;
    pendingBuildQueue.length = 0;
    pendingBuildSet.clear();
    pendingChatBubbles.length = 0;
    pendingChatSet.clear();
    for (const id of [...peers.keys()]) {
      removePeer(id, { immediate: true });
    }
    for (const entry of gracePool.values()) {
      hardDisposePeer(entry.peer);
    }
    gracePool.clear();
    buskingStates.clear();
    clearRemoteSummonVfxBursts();
  }

  function syncPeerSet(activeIds) {
    const keep = new Set(activeIds);
    for (const id of [...peers.keys()]) {
      if (!keep.has(id)) {
        removePeer(id);
      }
    }
  }

  // ---------- 摊位净空保护与小游戏视线防遮挡（彻底收口至 RemotePlayerManager，永不被跨帧覆盖） ----------
  const sightlineFilter = {
    staticZones: null,
    hasActiveZone: false,
    zoneX: 0,
    zoneZ: 0,
    zoneRadius: 0,
    hidePeersInZone: false,
    hasRay: false,
    camX: 0,
    camY: 0,
    camZ: 0,
    tgtX: 0,
    tgtY: 0,
    tgtZ: 0,
  };
  let lastHiddenPeerCount = 0;
  let lastHiddenParkedCount = 0;
  let lastHiddenDrivenCount = 0;

  function setSightlineFilter(opts = null) {
    if (!opts || typeof opts !== 'object') {
      sightlineFilter.staticZones = null;
      sightlineFilter.hasActiveZone = false;
      sightlineFilter.hidePeersInZone = false;
      sightlineFilter.hasRay = false;
      return;
    }
    sightlineFilter.staticZones = Array.isArray(opts.staticZones) ? opts.staticZones : null;

    const cz = opts.clearZone;
    if (cz && Number.isFinite(cz.x) && Number.isFinite(cz.z) && Number.isFinite(cz.radius) && cz.radius > 0) {
      sightlineFilter.hasActiveZone = true;
      sightlineFilter.zoneX = cz.x;
      sightlineFilter.zoneZ = cz.z;
      sightlineFilter.zoneRadius = cz.radius;
      sightlineFilter.hidePeersInZone = Boolean(opts.hidePeersInZone ?? cz.hidePeers ?? true);
    } else {
      sightlineFilter.hasActiveZone = false;
      sightlineFilter.hidePeersInZone = false;
    }

    const cam = opts.camPos;
    const tgt = opts.targetPos;
    if (
      cam &&
      tgt &&
      Number.isFinite(cam.x) &&
      Number.isFinite(cam.y) &&
      Number.isFinite(cam.z) &&
      Number.isFinite(tgt.x) &&
      Number.isFinite(tgt.y) &&
      Number.isFinite(tgt.z)
    ) {
      const dx = tgt.x - cam.x;
      const dy = tgt.y - cam.y;
      const dz = tgt.z - cam.z;
      if (dx * dx + dy * dy + dz * dz > 0.0625) {
        sightlineFilter.hasRay = true;
        sightlineFilter.camX = cam.x;
        sightlineFilter.camY = cam.y;
        sightlineFilter.camZ = cam.z;
        sightlineFilter.tgtX = tgt.x;
        sightlineFilter.tgtY = tgt.y;
        sightlineFilter.tgtZ = tgt.z;
      } else {
        sightlineFilter.hasRay = false;
      }
    } else {
      sightlineFilter.hasRay = false;
    }
  }

  function isVehicleOBBHiddenBySightline(cx, cy, cz, yaw, vehId, dims, accessoryOpen) {
    const fp = getVehicleFootprintById(vehId, { dims, accessoryOpen });
    const staticZones = sightlineFilter.staticZones;
    if (staticZones && staticZones.length > 0) {
      for (let i = 0; i < staticZones.length; i++) {
        if (isOBBIntersectingProtectionZone(cx, cz, fp.halfW, fp.halfL, yaw, staticZones[i], cy, 0.08)) {
          return true;
        }
      }
    }
    if (sightlineFilter.hasActiveZone) {
      const dx = cx - sightlineFilter.zoneX;
      const dz = cz - sightlineFilter.zoneZ;
      const lim = sightlineFilter.zoneRadius + fp.boundR;
      if (dx * dx + dz * dz <= lim * lim) {
        return true;
      }
    }
    if (sightlineFilter.hasRay) {
      if (
        isSegmentIntersectingOBB3D(
          sightlineFilter.camX,
          sightlineFilter.camY,
          sightlineFilter.camZ,
          sightlineFilter.tgtX,
          sightlineFilter.tgtY,
          sightlineFilter.tgtZ,
          cx,
          cy + fp.halfH,
          cz,
          yaw,
          fp.halfW,
          fp.halfL,
          fp.halfH,
          0.95,
          0.75
        )
      ) {
        return true;
      }
    }
    return false;
  }

  function shouldHideParkedEntryBySightline(peer, entry) {
    if (!entry) return false;
    // 正在乘坐的房主车绝不误隐
    if (priorityHostId && peer && peer.id === priorityHostId) return false;
    const accessoryOpen = Boolean((entry.pf || 0) & PV_FLAG_ACCESSORY_OPEN);
    return isVehicleOBBHiddenBySightline(
      entry.x,
      entry.y,
      entry.z,
      entry.yaw || 0,
      entry.id,
      entry.inst?.dims || null,
      accessoryOpen
    );
  }

  function shouldHideRemotePeerBySightline(peer, activeVehId) {
    if (!peer) return false;
    // 本地玩家正作为乘客搭乘该房主的顺风车/游艇时，永不隐藏当前座驾
    if (priorityHostId && peer.id === priorityHostId) return false;
    if (yachtHostId && peer.id === yachtHostId) return false;

    const vehId = activeVehId || peer.vehId || peer.desiredVehId || null;

    // 1) 对方正在驾驶/骑行载具：无论是否在玩小游戏，只要车身侵入任意摊位净空区、小游戏净空圈或镜头视线段，一律隐藏整车与车内人
    if (vehId) {
      const dims = peer.vehicle?.dims || null;
      const accessoryOpen = Boolean(peer.vehicle?.getStallOpen?.() || peer.vehicle?.getAwningOpen?.());
      if (isVehicleOBBHiddenBySightline(peer.x, peer.y, peer.z, peer.yaw || 0, vehId, dims, accessoryOpen)) {
        return true;
      }
    }

    // 2) 对方作为乘客坐在其他玩家车里：若车主车被净空隐藏，乘客同步隐藏避免悬空
    if (peer.riding && peer.riding.hostId) {
      const hostPeer = peers.get(String(peer.riding.hostId));
      if (hostPeer && hostPeer !== peer) {
        const hostVeh = hostPeer.vehId || hostPeer.desiredVehId || peer.riding.vehId || null;
        if (hostVeh && isVehicleOBBHiddenBySightline(hostPeer.x, hostPeer.y, hostPeer.z, hostPeer.yaw || 0, hostVeh, hostPeer.vehicle?.dims || null, false)) {
          return true;
        }
      }
    }

    // 3) 小游戏/摊位游玩期间：连同摊位前及镜头视线内站着/走动的其他玩家人物、宠物与名牌一起隐藏
    if (sightlineFilter.hasActiveZone && sightlineFilter.hidePeersInZone) {
      const dx = peer.x - sightlineFilter.zoneX;
      const dz = peer.z - sightlineFilter.zoneZ;
      const lim = sightlineFilter.zoneRadius + 1.2;
      if (dx * dx + dz * dz <= lim * lim) {
        return true;
      }
      if (
        sightlineFilter.hasRay &&
        isSegmentIntersectingOBB3D(
          sightlineFilter.camX,
          sightlineFilter.camY,
          sightlineFilter.camZ,
          sightlineFilter.tgtX,
          sightlineFilter.tgtY,
          sightlineFilter.tgtZ,
          peer.x,
          peer.y + 0.95,
          peer.z,
          peer.yaw || 0,
          0.65,
          0.65,
          1.15,
          0.7,
          0.55
        )
      ) {
        return true;
      }
      const staticZones = sightlineFilter.staticZones;
      if (staticZones && staticZones.length > 0) {
        for (let i = 0; i < staticZones.length; i++) {
          const z = staticZones[i];
          const zdx = z.cx - sightlineFilter.zoneX;
          const zdz = z.cz - sightlineFilter.zoneZ;
          const zLim = sightlineFilter.zoneRadius + z.boundR + 2.0;
          if (zdx * zdx + zdz * zdz <= zLim * zLim && isPointInProtectionZone(peer.x, peer.z, 0.85, z, peer.y)) {
            return true;
          }
        }
      }
    }

    return false;
  }

  function applySightlineVisibilityNow() {
    if (indoorsHidden && !activeLocalHomeKey) {
      lastHiddenPeerCount = 0;
      lastHiddenParkedCount = 0;
      lastHiddenDrivenCount = 0;
      return;
    }
    let hPeers = 0;
    let hParked = 0;
    let hDriven = 0;
    for (const peer of peers.values()) {
      const allowed = peer.renderAllowed !== false;
      if (!allowed) {
        peer.root.visible = false;
        hidePeerParkedVehicles(peer);
        continue;
      }
      const activeVeh = peer.vehId || peer.desiredVehId || null;
      const hidePeer = shouldHideRemotePeerBySightline(peer, activeVeh);
      peer.sightlineHidden = hidePeer;
      peer.root.visible = !hidePeer;
      if (hidePeer) {
        hPeers++;
        if (activeVeh) hDriven++;
      }
      if (peer.parkedInstances && peer.parkedInstances.length > 0) {
        for (let pi = 0; pi < peer.parkedInstances.length; pi++) {
          const entry = peer.parkedInstances[pi];
          if (!entry?.inst?.group) continue;
          const dupWithActive = Boolean(activeVeh && activeVeh === entry.id);
          const hideParked = !dupWithActive && shouldHideParkedEntryBySightline(peer, entry);
          entry.inst.group.visible = !dupWithActive && !hideParked;
          if (hideParked) hParked++;
        }
      }
    }
    lastHiddenPeerCount = hPeers;
    lastHiddenParkedCount = hParked;
    lastHiddenDrivenCount = hDriven;
  }

  function setIndoorsHidden(hidden, localHomeKey = '') {
    const nextHidden = Boolean(hidden);
    const nextHomeKey = nextHidden && typeof localHomeKey === 'string' ? localHomeKey.trim() : '';
    if (indoorsHidden === nextHidden && activeLocalHomeKey === nextHomeKey) return;
    indoorsHidden = nextHidden;
    activeLocalHomeKey = nextHomeKey;
    rootGroup.visible = !indoorsHidden || Boolean(activeLocalHomeKey);
    if (indoorsHidden && activeLocalHomeKey) {
      // 仅保留同屋做客/同居玩家可见，隐藏所有室外或他屋玩家、停放车辆与船只
      for (const peer of peers.values()) {
        const sameHome = Boolean(peer.homeKey && peer.homeKey === activeLocalHomeKey);
        peer.root.visible = sameHome;
        if (!sameHome) {
          hidePeerParkedVehicles(peer);
        }
        if (peer.wcInst?.group) peer.wcInst.group.visible = false;
      }
    }
  }

  function update(dt, viewerPos = null, camera = null, nowOverride = undefined) {
    const now = Number.isFinite(nowOverride) ? nowOverride : performance.now();
    const nowMs = Date.now();
    lastViewerPos = viewerPos || lastViewerPos;
    sweepGracePool(now);
    if (netSimEnabled) {
      drainNetSimQueue(now);
    }

    // 玩家位于无联机共享房间（私密 1802 / 未携带 homeKey）时直接跳过全部远端动画与构建开销
    if (indoorsHidden && !activeLocalHomeKey) return;
    const indoorsSharedHome = Boolean(indoorsHidden && activeLocalHomeKey);

    const clampedDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));

    // 画质档位同屏可见人数上限（mobile: 14, balanced: 24, high: 40）、AnimeOutlinePass 描边人数上限（mobile: 0, balanced: 8, high: 12）
    // 以及近距伴随萌宠上限（mobile: 0, balanced: 6, high: 10，30m 内按最近优先）
    const maxVisiblePeers = MAX_VISIBLE_PEERS_BY_TIER[qualityTier] || MAX_VISIBLE_PEERS_BY_TIER.high;
    const maxOutlinePeers = MAX_OUTLINE_PEERS_BY_TIER[qualityTier] ?? MAX_OUTLINE_PEERS_BY_TIER.high;
    const maxRemotePets = MAX_VISIBLE_REMOTE_PETS_BY_TIER[qualityTier] ?? MAX_VISIBLE_REMOTE_PETS_BY_TIER.high;
    if (viewerPos && peers.size > 0) {
      _peerSortList.length = 0;
      for (const peer of peers.values()) {
        const isHost = isPriorityHostPeerId(peer.id);
        const dx = peer.x - viewerPos.x;
        const dz = peer.z - viewerPos.z;
        peer._sortDistSq = isHost ? -1 : dx * dx + dz * dz;
        _peerSortList.push(peer);
      }
      if (_peerSortList.length > 1) {
        _peerSortList.sort((a, b) => a._sortDistSq - b._sortDistSq);
      }
      let petSlotsUsed = 0;
      for (let i = 0; i < _peerSortList.length; i++) {
        const p = _peerSortList[i];
        const homeMatch = !indoorsSharedHome || Boolean(p.homeKey && p.homeKey === activeLocalHomeKey);
        p.renderAllowed = homeMatch && i < maxVisiblePeers;
        p.outlineAllowed = homeMatch && i < maxOutlinePeers && p._sortDistSq <= OUTLINE_DIST_SQ;
        const canShowPet = Boolean(
          homeMatch &&
          maxRemotePets > 0 &&
          p.renderAllowed &&
          p.desiredPetSig &&
          petSlotsUsed < maxRemotePets &&
          !p.vehicle &&
          !p.riding &&
          p._sortDistSq <= REMOTE_PET_DIST_SQ
        );
        p.petAllowed = canShowPet;
        if (canShowPet) petSlotsUsed++;
      }
      _peerSortList.length = 0;
    } else {
      for (const peer of peers.values()) {
        const homeMatch = !indoorsSharedHome || Boolean(peer.homeKey && peer.homeKey === activeLocalHomeKey);
        peer.renderAllowed = homeMatch;
        peer.outlineAllowed = homeMatch && maxOutlinePeers > 0;
        peer.petAllowed = false;
      }
    }
    let remotePetsBuiltThisFrame = 0;

    // 定期（或刚出现近距满额车辆时）按距离动态重平衡真车配额：释放远距/隐藏名额并让眼前车辆优先升级真车
    if (
      peers.size > 0 &&
      (realVehRebalanceRequested || now - lastRealVehRebalanceAt >= REAL_VEH_REBALANCE_INTERVAL_MS)
    ) {
      realVehRebalanceRequested = false;
      lastRealVehRebalanceAt = now;
      rebalanceRealVehicleSlots(viewerPos);
    }

    // 统一时间预算（<= 2.5ms/帧）分帧调度角色、昵称牌与载具外壳构建，以及每帧上限 2 条聊天气泡贴图上传
    drainBuildQueue(viewerPos);
    drainChatBubbleQueue(viewerPos, now);

    // 每帧仅构建一次视锥，跳过屏幕外背向玩家的骨骼与载具动画计算（仍保持坐标/朝向平滑插值）
    let hasFrustum = false;
    if (camera && camera.projectionMatrix && camera.matrixWorldInverse) {
      camera.updateMatrixWorld?.();
      _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projScreenMatrix);
      hasFrustum = true;
    }

    const normalPosAlpha = 1 - Math.exp(-18 * clampedDt);
    const normalYawAlpha = 1 - Math.exp(-16 * clampedDt);
    const priorityAlpha = 1 - Math.exp(-36 * clampedDt);
    let smokePeer = null;
    let smokePeerDistSq = 65 * 65;

    for (const peer of peers.values()) {
      const isPriorityHost = isPriorityHostPeerId(peer.id);
      const corrOmega = isPriorityHost ? PRIORITY_CRIT_DAMP_OMEGA : CRIT_DAMP_OMEGA;
      const snaps = peer.snapshots;
      const snapCount = snaps.length - peer.snapHead;
      const latestSnapTime = snaps.length > 0 ? snaps[snaps.length - 1].t : now;

      const prevX = peer.x;
      const prevY = peer.y;
      const prevZ = peer.z;
      const prevYaw = peer.yaw;
      const justExitedRide = Boolean(peer.wasRiding && !peer.riding);

      // 自适应播放时钟推进（动态抖动延迟 85–280ms + ±22~25% 平缓纠偏 + 临近最新样本 0.35× 缓冲减速）
      const clkStep = advanceAdaptivePlaybackClock(
        peer.clock,
        now,
        clampedDt,
        latestSnapTime,
        snapCount,
        isPriorityHost
      );
      peer.clockOffsetMs = peer.clock.clockOffsetMs;
      const playT = peer.clock.playClockMs;

      // 头指针推进快照窗口（保留 snapHead - 1 作为 prev 以支撑 C1 埃尔米特样条切线计算）
      if (snaps.length >= 2) {
        while (peer.snapHead > 0 && snaps[peer.snapHead].t > playT) {
          peer.snapHead--;
        }
        while (snaps.length - peer.snapHead > 2 && snaps[peer.snapHead + 1].t <= playT) {
          peer.snapHead++;
        }
        if (peer.snapHead >= 17) {
          const dropCount = peer.snapHead - 1;
          snaps.splice(0, dropCount);
          peer.snapHead -= dropCount;
        }
      }

      // C1 三次埃尔米特样条求值 / 有界弹道外推
      evaluatePeerPathAt(peer, playT, _frameEval);
      if (_frameEval.floorClamped) {
        smoothnessTelemetry.floorClampsApplied++;
      }
      peer.extrapolating = Boolean(_frameEval.extrapolating);
      if (peer.extrapolating) {
        smoothnessTelemetry.totalExtrapolationFrames++;
      }

      const targetX = _frameEval.x;
      const targetY = _frameEval.y;
      const targetZ = _frameEval.z;
      const targetYaw = _frameEval.yaw;
      const vy = _frameEval.snapVy;
      const spd = _frameEval.spd;
      const act = _frameEval.act;
      const veh = _frameEval.veh;
      const flags = _frameEval.f || 0;
      const segDx = _frameEval.extraMs < 260 ? _frameEval.vx : 0;
      const segDz = _frameEval.extraMs < 260 ? _frameEval.vz : 0;
      const segSpanSec = _frameEval.extraMs < 260 ? 1.0 : 0;
      peer.flags = flags;

      // 切后台恢复大时钟重锚或下车脱离乘客位：将旧显示位与新路径求值差值平稳注入临界阻尼修正偏移（超瞬移阈值则直切）
      if ((clkStep.snapped || justExitedRide) && peer.hasDisplayedPose && !peer.justTeleported) {
        const sdx = prevX - targetX;
        const sdy = prevY - targetY;
        const sdz = prevZ - targetZ;
        if (sdx * sdx + sdz * sdz > TELEPORT_SNAP_DIST_SQ || Math.abs(sdy) > TELEPORT_SNAP_VERT_DIST) {
          zeroPeerCorrection(peer);
          peer.justTeleported = true;
          peer.teleportCuts++;
          smoothnessTelemetry.totalTeleportCuts++;
        } else {
          zeroPeerCorrection(peer);
          injectPeerCorrection(peer, sdx, sdy, sdz, shortestAngleDiff(targetYaw, prevYaw), corrOmega);
        }
      }

      // 临界阻尼误差平滑衰减（ω = 13 rad/s，零过冲、帧率无关）
      if (
        peer.corrOffsetX !== 0 ||
        peer.corrVelX !== 0 ||
        peer.corrOffsetY !== 0 ||
        peer.corrVelY !== 0 ||
        peer.corrOffsetZ !== 0 ||
        peer.corrVelZ !== 0 ||
        peer.corrOffsetYaw !== 0 ||
        peer.corrVelYaw !== 0
      ) {
        decayCriticallyDampedOffset(peer.corrOffsetX, peer.corrVelX, clampedDt, corrOmega, _dampOut);
        peer.corrOffsetX = _dampOut.offset;
        peer.corrVelX = _dampOut.vel;
        decayCriticallyDampedOffset(peer.corrOffsetY, peer.corrVelY, clampedDt, corrOmega, _dampOut);
        peer.corrOffsetY = _dampOut.offset;
        peer.corrVelY = _dampOut.vel;
        decayCriticallyDampedOffset(peer.corrOffsetZ, peer.corrVelZ, clampedDt, corrOmega, _dampOut);
        peer.corrOffsetZ = _dampOut.offset;
        peer.corrVelZ = _dampOut.vel;
        decayCriticallyDampedOffset(peer.corrOffsetYaw, peer.corrVelYaw, clampedDt, corrOmega, _dampOut);
        peer.corrOffsetYaw = _dampOut.offset;
        peer.corrVelYaw = _dampOut.vel;
      }

      peer.x = targetX + peer.corrOffsetX;
      peer.y = targetY + peer.corrOffsetY;
      if (
        !_frameEval.grounded && peer.hasDisplayedPose && !peer.justTeleported && !peer.riding &&
        !justExitedRide && !clkStep.snapped && snaps.length - peer.snapHead >= 2 && playT > snaps[peer.snapHead].t
      ) {
        // 丢包时使用与外推一致的衰减，达到上限后停止预测，收敛到最后可显示的位置。
        const motionScale = Math.max(0, 1 - _frameEval.extraMs / MAX_EXTRAPOLATE_MS);
        peer.y = smoothAirborneHeight(prevY, peer.y, peer.vy, vy, clampedDt, motionScale);
      }
      peer.z = targetZ + peer.corrOffsetZ;

      // 二次地面防下陷保护：着地状态下修正偏移绝不允许穿透路面/桥面
      if ((_frameEval.grounded || _frameEval.hasFloor) && peer.y < _frameEval.yFloor) {
        peer.y = _frameEval.yFloor;
        if (peer.corrOffsetY < 0) {
          peer.corrOffsetY = 0;
          peer.corrVelY = 0;
        }
        smoothnessTelemetry.floorClampsApplied++;
      }

      const stepDx = peer.x - prevX;
      const stepDy = peer.y - prevY;
      const stepDz = peer.z - prevZ;
      const instVx = stepDx / clampedDt;
      const instVz = stepDz / clampedDt;
      const velAlpha = 1 - Math.exp(-14 * clampedDt);
      peer.smoothVx += (instVx - peer.smoothVx) * velAlpha;
      peer.smoothVz += (instVz - peer.smoothVz) * velAlpha;
      const measuredSpd = Math.hypot(instVx, instVz);
      const smoothMoveSpd = Math.hypot(peer.smoothVx, peer.smoothVz);

      // 实时平滑度遥测：记录每帧拐角突变（kinkDeg）与单帧步长
      if (peer.hasDisplayedPose && !peer.justTeleported && !peer.riding) {
        const stepLen2D = Math.hypot(stepDx, stepDz);
        const stepLen3D = Math.hypot(stepLen2D, stepDy);
        if (stepLen3D > smoothnessTelemetry.maxFrameStepM) {
          smoothnessTelemetry.maxFrameStepM = stepLen3D;
        }
        if (stepLen2D > 0.015) {
          const curStepAngle = Math.atan2(stepDx, stepDz);
          if (peer.prevStepValid) {
            const signedTurnDeg = shortestAngleDiff(peer.prevStepAngle, curStepAngle) * (180 / Math.PI);
            const dtNormTurnDeg = signedTurnDeg * ((1 / 60) / clampedDt);
            if (peer.prevTurnValid) {
              const kinkDeg = Math.abs(signedTurnDeg - peer.prevSignedTurnDeg);
              const dtNormKinkDeg = Math.abs(dtNormTurnDeg - peer.prevDtNormTurnDeg);
              peer.lastKinkDeg = kinkDeg;
              if (kinkDeg > peer.maxKinkDeg) peer.maxKinkDeg = kinkDeg;
              smoothnessTelemetry.kinkSamples++;
              smoothnessTelemetry.kinkSumDeg += kinkDeg;
              if (kinkDeg > smoothnessTelemetry.maxKinkDeg) smoothnessTelemetry.maxKinkDeg = kinkDeg;
              smoothnessTelemetry.dtNormKinkSumDeg += dtNormKinkDeg;
              if (dtNormKinkDeg > smoothnessTelemetry.maxDtNormKinkDeg) {
                smoothnessTelemetry.maxDtNormKinkDeg = dtNormKinkDeg;
              }
            }
            peer.prevSignedTurnDeg = signedTurnDeg;
            peer.prevDtNormTurnDeg = dtNormTurnDeg;
            peer.prevTurnValid = true;
          }
          peer.prevStepAngle = curStepAngle;
          peer.prevStepValid = true;
        } else {
          peer.prevStepValid = false;
          peer.prevTurnValid = false;
        }
      } else {
        peer.prevStepValid = false;
        peer.prevTurnValid = false;
      }
      peer.hasDisplayedPose = true;
      peer.wasRiding = Boolean(peer.riding);
      peer.justTeleported = false;

      // 步行朝向兜底对齐：
      // 1) 未刷新旧版客户端步行恒发 yaw=0 时，自动按真实位移方向朝前跑并记住停步朝向，彻底消灭侧面螃蟹跑
      // 2) 第一人称横移或卡角导致身体与奔跑方向夹角 > 31° 时平滑对齐奔跑方向（StreetAvatar 仅有正跑步态）
      let effectiveTargetYaw = targetYaw;
      const onFootNow = !veh && !peer.riding;
      if (!onFootNow) {
        peer.inferredFootYaw = null;
        peer.sidewaysTimer = 0;
      } else {
        const segSpd = segSpanSec > 0.01 ? Math.hypot(segDx, segDz) / segSpanSec : 0;
        let dirX = 0;
        let dirZ = 0;
        let dirSpd = 0;
        if (segSpd > 0.45 && segSpd < 25) {
          // 优先使用样条实时速度切线，杜绝外推回拉导致停步瞬间 180° 反向翻转
          dirX = segDx / segSpanSec;
          dirZ = segDz / segSpanSec;
          dirSpd = segSpd;
        } else if (snapCount < 2 && spd > 0.45 && smoothMoveSpd > 0.45) {
          dirX = peer.smoothVx;
          dirZ = peer.smoothVz;
          dirSpd = smoothMoveSpd;
        }
        if (segSpd < 0.25 && spd < 0.25) {
          peer.smoothVx = 0;
          peer.smoothVz = 0;
        }
        const yawStuckZero = Math.abs(targetYaw) < 0.004;
        if (dirSpd > 0.45) {
          const moveYaw = Math.atan2(dirX, dirZ);
          const mismatch = Math.abs(shortestAngleDiff(targetYaw, moveYaw));
          if (yawStuckZero) {
            if (peer.inferredFootYaw !== null || mismatch > 0.22) {
              peer.inferredFootYaw = moveYaw;
              effectiveTargetYaw = moveYaw;
            }
            peer.sidewaysTimer = 0;
          } else if (dirSpd > 1.1 && mismatch > 0.55) {
            peer.sidewaysTimer += clampedDt;
            if (peer.sidewaysTimer >= 0.12) {
              effectiveTargetYaw = moveYaw;
            }
          } else {
            peer.inferredFootYaw = null;
            peer.sidewaysTimer = 0;
          }
        } else {
          peer.sidewaysTimer = 0;
          if (yawStuckZero && peer.inferredFootYaw !== null) {
            effectiveTargetYaw = peer.inferredFootYaw;
          } else if (!yawStuckZero) {
            peer.inferredFootYaw = null;
          }
        }
      }

      const desiredFootYawOffset = shortestAngleDiff(targetYaw, effectiveTargetYaw);
      if (Math.abs(desiredFootYawOffset) > 1e-4 || Math.abs(peer.footYawOverrideOffset) > 1e-4) {
        const footYawAlpha = 1 - Math.exp(-14 * clampedDt);
        peer.footYawOverrideOffset += (desiredFootYawOffset - peer.footYawOverrideOffset) * footYawAlpha;
        if (Math.abs(peer.footYawOverrideOffset) < 1e-4 && Math.abs(desiredFootYawOffset) <= 1e-4) {
          peer.footYawOverrideOffset = 0;
        }
      }
      peer.yaw = targetYaw + peer.corrOffsetYaw + peer.footYawOverrideOffset;
      peer.vy = vy;
      peer.act = act;

      peer.spd = spd > 0.05 ? spd : measuredSpd;
      const decel = (peer.prevSpd - peer.spd) / clampedDt;
      peer.prevSpd = peer.spd;
      if (veh && ((peer.spd > 1.0 && decel > 2.4) || (peer.spd < 0.7 && decel > 1.8))) {
        peer.brakeHoldTimer = 0.28;
      } else if (peer.brakeHoldTimer > 0) {
        peer.brakeHoldTimer = Math.max(0, peer.brakeHoldTimer - clampedDt);
      }
      const turnRate = Math.max(-6, Math.min(6, shortestAngleDiff(prevYaw, peer.yaw) / clampedDt));

      peer.root.position.set(peer.x, peer.y, peer.z);
      peer.root.rotation.y = peer.yaw;
      const peerRenderAllowed = peer.renderAllowed !== false;
      if (!peerRenderAllowed) {
        if (peer.root.visible) peer.root.visible = false;
        hidePeerParkedVehicles(peer);
        if (peer.wcInst?.group) peer.wcInst.group.visible = false;
        continue;
      }
      const peerSightlineHidden = shouldHideRemotePeerBySightline(peer, veh);
      peer.sightlineHidden = peerSightlineHidden;
      const peerVisibleNow = !peerSightlineHidden;
      if (peer.root.visible !== peerVisibleNow) {
        peer.root.visible = peerVisibleNow;
      }
      if (isPriorityHost) {
        peer.root.updateMatrixWorld(true);
      }

      // 同步远端水面载具（游艇/画舫/摩托艇/水翼板）—— 100% 复用真实 createWatercraftModel（0 方盒子占位艇，0 动态光源）
      if (peer.wc && peer.wc.active && !indoorsHidden) {
        const wc = peer.wc;
        const isBoardedYachtHost = Boolean(yachtHostId && peer.id === yachtHostId);
        const wcDistSq = viewerPos ? (wc.tx - viewerPos.x) ** 2 + (wc.tz - viewerPos.z) ** 2 : 0;
        const wcPosAlpha = isBoardedYachtHost ? priorityAlpha : normalPosAlpha;
        const wcYawAlpha = isBoardedYachtHost ? priorityAlpha : normalYawAlpha;
        if (Math.hypot(wc.tx - wc.x, wc.tz - wc.z) > 40) {
          wc.x = wc.tx;
          wc.y = wc.ty;
          wc.z = wc.tz;
          wc.yaw = wc.tyaw;
        } else {
          wc.x += (wc.tx - wc.x) * wcPosAlpha;
          wc.y += (wc.ty - wc.y) * wcPosAlpha;
          wc.z += (wc.tz - wc.z) * wcPosAlpha;
          wc.yaw += shortestAngleDiff(wc.yaw, wc.tyaw) * wcYawAlpha;
        }
        // 本地已登上该房主游艇/画舫时，由 WatercraftSystem 渲染 1:1 同步船体镜像，此处隐藏避免双船重叠
        const showWc = !isBoardedYachtHost && wcDistSq <= REMOTE_WATERCRAFT_CULL_DIST_SQ;
        if (showWc) {
          if (!peer.wcInst || peer.wcInst.id !== wc.id) {
            disposePeerWatercraft(peer);
            peer.wcInst = buildRealRemoteWatercraftInstance(wc.id, weatherNightFactor);
            rootGroup.add(peer.wcInst.group);
          }
          peer.wcInst.group.visible = true;
          peer.wcInst.group.rotation.order = 'YXZ';
          peer.wcInst.group.position.set(wc.x, wc.y, wc.z);
          peer.wcInst.group.rotation.set(0, wc.yaw, 0);
          const smallCraft = peer.wcInst.def?.length < 10;
          const edge =
            (smallCraft ? 38 : 84) * (qualityTier === 'mobile' ? 0.72 : 1) + (peer.wcInst.getLod() ? -4 : 4);
          peer.wcInst.setLod(wcDistSq > edge * edge ? 1 : 0);
          peer.wcInst.setNightMix?.(weatherNightFactor);
          peer.wcInst.setCaptainVisible?.(Boolean(wc.ap));
          const maxSpd = Number(peer.wcInst.def?.maxSpeed) || 15;
          peer.wcInst.updateWake?.(clampedDt, Math.min(1, Math.abs(wc.spd || 0) / maxSpd), weatherNightFactor);
        } else if (peer.wcInst?.group) {
          peer.wcInst.group.visible = false;
        }
      } else if (peer.wcInst?.group) {
        peer.wcInst.group.visible = false;
      }

      // Sync vehicle hull if changed
      syncVehicle(peer, veh);

      // Update LOD & outline distance gate (> 22m 跳过动漫描边，近距保留锐利轮廓)
      let distSq = Infinity;
      if (viewerPos) {
        const dx = peer.x - viewerPos.x;
        const dz = peer.z - viewerPos.z;
        distSq = dx * dx + dz * dz;
        const lodLevel = distSq > LOD0_DIST_SQ ? 1 : 0;
        if (peer.lodLevel !== lodLevel) {
          peer.lodLevel = lodLevel;
          peer.avatar?.setLod?.(lodLevel);
        }
        if (peer.vehicle?.isRealModel) {
          const level = roadDetailLevel(peer.vehId, qualityTier, distSq, peer.vehicleLodLevel);
          if (level !== peer.vehicleLodLevel) {
            peer.vehicleLodLevel = level;
            peer.vehicle.setLod?.(level);
          }
        }
        const skipOutline = maxOutlinePeers <= 0 || peer.outlineAllowed === false || distSq > OUTLINE_DIST_SQ;
        if (peer.outlineSkipped !== skipOutline) {
          peer.outlineSkipped = skipOutline;
          peer.root.userData.skipAnimeOutline = skipOutline;
        }
        // 远距轻量占位车驶近时按帧预算异步升级为高模真车（超滞回距离后由 rebalanceRealVehicleSlots 回收释放名额）
        const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;
        if (
          peer.vehId &&
          peer.vehicle &&
          !peer.vehicle.isRealModel &&
          !peer.vehDirty &&
          distSq <= highDistSq &&
          shouldUseRealVehicleModel(peer, peer.x, peer.z, viewerPos, peer.vehId)
        ) {
          peer.vehDirty = true;
          enqueuePeerBuild(peer);
        }
      }

      // 同步停放/已召唤载具显隐、距离 LOD 与视锥裁剪后的动态机关（静止停放车跳过每帧轮毂/车身动画）
      if (peer.parkedInstances && peer.parkedInstances.length > 0) {
        const highDistSq = HIGH_DETAIL_VEH_DIST_SQ_BY_TIER[qualityTier] || HIGH_DETAIL_VEH_DIST_SQ_BY_TIER.high;
        const nightKeyNow = weatherIsNight ? 1 : 0;
        for (let pi = 0; pi < peer.parkedInstances.length; pi++) {
          const entry = peer.parkedInstances[pi];
          if (!entry?.inst?.group) continue;
          const dupWithActive = Boolean(veh && veh === entry.id);
          const hideParked = !dupWithActive && shouldHideParkedEntryBySightline(peer, entry);
          entry.inst.group.visible = !dupWithActive && !hideParked;
          if (!dupWithActive && !hideParked) {
            let pDistSq = 0;
            if (viewerPos) {
              const pdx = entry.x - viewerPos.x;
              const pdz = entry.z - viewerPos.z;
              pDistSq = pdx * pdx + pdz * pdz;
              const pLod = roadDetailLevel(entry.id, qualityTier, pDistSq, entry.lodLevel);
              if (entry.lodLevel !== pLod) {
                entry.lodLevel = pLod;
                entry.inst.setLod?.(pLod);
              }
              if (
                !entry.inst.isRealModel &&
                !peer.parkedDirty &&
                pDistSq <= highDistSq &&
                shouldUseRealVehicleModel(peer, entry.x, entry.z, viewerPos, entry.id)
              ) {
                peer.parkedDirty = true;
                enqueuePeerBuild(peer);
              }
            }
            // 先视锥与距离检查，视锥外/远距停放车直接跳过 inst.update()
            let parkedInFrustum = true;
            if (hasFrustum && pDistSq > FRUSTUM_ALWAYS_ANIMATE_DIST_SQ) {
              _parkedSphere.center.set(entry.x, entry.y + 1.0, entry.z);
              parkedInFrustum = _frustum.intersectsSphere(_parkedSphere);
            }
            if (!parkedInFrustum || pDistSq > 85 * 85) continue;

            const pf = entry.pf || 0;
            const pvHeadlights = Boolean(pf & PV_FLAG_HEADLIGHTS);
            const pvHazards = Boolean(pf & PV_FLAG_HAZARDS);
            const pvAccOpen = Boolean(pf & PV_FLAG_ACCESSORY_OPEN);
            const pvMotoOut = Boolean(pf & PV_FLAG_MOTO_OUT);
            const pvTipped = Boolean(entry.inst.isTwoWheeler && (pf & PV_FLAG_TIPPED));
            const pvTipDir = (pf & PV_FLAG_TIP_NEG) ? -1 : 1;
            const pfChanged = entry.appliedPf !== pf;
            const nightChanged = entry.lastNightKey !== nightKeyNow;
            if (pfChanged) {
              entry.appliedPf = pf;
              entry.animSettleTimer = 1.6;
              entry.inst.setHeadlights?.(pvHeadlights);
              entry.inst.setHazards?.(pvHazards);
              entry.inst.setStallOpen?.(pvAccOpen);
              entry.inst.setAwningOpen?.(pvAccOpen);
              entry.inst.setBootOpen?.(pvAccOpen);
              if (entry.id === 'citymoto') entry.inst.setMotoStowed?.(!pvMotoOut);
              if (entry.inst.isTwoWheeler && entry.inst.parts?.lean) {
                entry.inst.parts.lean.rotation.z = pvTipped ? pvTipDir * 1.18 : 0.07;
              }
              if (entry.inst.isTwoWheeler && entry.inst.parts?.kickstand) {
                entry.inst.parts.kickstand.visible = !pvTipped;
              }
            }
            if (nightChanged) {
              entry.lastNightKey = nightKeyNow;
            }
            if (entry.animSettleTimer > 0) {
              entry.animSettleTimer = Math.max(0, entry.animSettleTimer - clampedDt);
            }
            // 仅双闪/状态切换过渡期/昼夜变化时更新机关，完全静止停放车跳过轮毂/车身动画
            if (pfChanged || nightChanged || pvHazards || entry.animSettleTimer > 0) {
              _parkedUpdateOpts.parked = !pvTipped;
              _parkedUpdateOpts.speed = 0;
              _parkedUpdateOpts.steer = 0;
              _parkedUpdateOpts.lean = pvTipped ? pvTipDir * 1.18 : 0.07;
              _parkedUpdateOpts.headlightsOn = pvHeadlights;
              _parkedUpdateOpts.braking = false;
              _parkedUpdateOpts.hazardsOn = pvHazards;
              _parkedUpdateOpts.isNight = weatherIsNight;
              _parkedUpdateOpts.nightFactor = weatherNightFactor;
              entry.inst.update?.(clampedDt, _parkedUpdateOpts);
            }
          }
        }
      }

      // Advance emote state timers even off-screen so emotes expire accurately
      if (peer.emote) {
        const em = peer.emote;
        em.t += clampedDt;
        if (!em.def.loop && em.t >= (em.def.duration || 2.4)) {
          em.stopping = true;
        }
        if (peer.spd > 0.8 || veh) {
          em.stopping = true;
        }
        em.w = em.stopping ? Math.max(0, em.w - clampedDt * 4.5) : Math.min(1, em.w + clampedDt * 5.0);
        if (em.stopping && em.w <= 0.01) {
          peer.emote = null;
        }
      }

      // 解码玩家主动交互标志位（雨伞显式开关 / 钓鱼持杆 / 蹲下 / 跑酷 / 撞飞 / 翘头 / 漂移烟）
      const isFishing = Boolean(!peer.vehicle && !peer.riding && (flags & NET_FLAG_FISHING));
      const isFishingCast = Boolean(isFishing && (flags & NET_FLAG_FISHING_CAST));
      const isCrashed = Boolean(!peer.vehicle && !peer.riding && (flags & NET_FLAG_CRASHED));
      const isSwimming = Boolean(!peer.vehicle && !peer.riding && !isFishing && !isCrashed && (flags & NET_FLAG_SWIMMING));
      const swimSprint = Boolean(isSwimming && (flags & NET_FLAG_SWIM_SPRINT));
      const isBarDj = Boolean(!peer.vehicle && !peer.riding && (flags & NET_FLAG_BAR_DJ));
      const isBarDance = Boolean(!peer.vehicle && !peer.riding && !isSwimming && !isBarDj && (flags & NET_FLAG_BAR_DANCE));
      const isBarSitting = Boolean(!peer.vehicle && !peer.riding && !isSwimming && !isBarDj && (flags & NET_FLAG_BAR_SITTING));
      const barTipsyStage = decodeBarTipsyStage(flags);
      const isBarSip = Boolean(flags & NET_FLAG_BAR_SIP);
      const isBarToast = Boolean(flags & NET_FLAG_BAR_TOAST);
      const justBarSip = isBarSip && !peer.wasBarSip;
      const justBarToast = isBarToast && !peer.wasBarToast;
      peer.wasBarSip = isBarSip;
      peer.wasBarToast = isBarToast;
      if (peer.avatar?.userData) {
        if (peer.appliedDjMode !== isBarDj) {
          peer.appliedDjMode = isBarDj;
          peer.avatar.userData.setDjMode?.(isBarDj);
        }
        if (isBarDance || isBarDj || peer.appliedClubDance) {
          peer.appliedClubDance = isBarDance;
          peer.avatar.userData.setClubDance?.(isBarDance, clubBeatPhase, clubKickPulse);
        }
        const stageTipsy = barTipsyStage === 3 ? 90 : barTipsyStage === 2 ? 68 : barTipsyStage === 1 ? 36 : 0;
        const nextTipsy = Math.max(stageTipsy, Number(peer.barTipsyLevel) || 0);
        if (peer.appliedTipsyLevel !== nextTipsy) {
          peer.appliedTipsyLevel = nextTipsy;
          peer.avatar.userData.setTipsyLevel?.(nextTipsy);
        }
        if (justBarSip) {
          peer.avatar.userData.triggerDrinkSip?.();
        }
        if (justBarToast) {
          peer.avatar.userData.triggerDrinkToast?.();
          spawnBarToastVfx(peer.x, peer.y + 1.55, peer.z);
        }
      }
      const justEnteredSwim = isSwimming && !peer.wasSwimming;
      peer.wasSwimming = isSwimming;
      peer.wasSwimSprint = swimSprint;
      const pkStateName = !peer.vehicle && !peer.riding && !isFishing && !isCrashed && !isSwimming ? decodeParkourState(flags) : null;
      if (pkStateName) {
        if (!peer.remoteParkour || peer.remoteParkour.state !== pkStateName) {
          peer.remoteParkour = {
            state: pkStateName,
            t: 0,
            dur: PARKOUR_DEFAULT_DURS[pkStateName] || 0.5,
            side: 1,
          };
        } else {
          peer.remoteParkour.t = Math.min(peer.remoteParkour.dur, peer.remoteParkour.t + clampedDt);
        }
      } else {
        peer.remoteParkour = null;
      }

      const targetCrouch =
        !peer.vehicle && !peer.riding && !isFishing && !isCrashed && !isSwimming && !pkStateName
          ? isBarSitting
            ? 0.68
            : (flags & NET_FLAG_CROUCH)
              ? 1
              : 0
          : 0;
      peer.crouchW += (targetCrouch - peer.crouchW) * (1 - Math.exp(-10 * clampedDt));
      if (Math.abs(peer.crouchW - targetCrouch) < 0.005) peer.crouchW = targetCrouch;

      const targetWheelie = peer.vehicle?.isTwoWheeler && (flags & NET_FLAG_WHEELIE) ? 0.42 : 0;
      peer.wheelieAmt += (targetWheelie - peer.wheelieAmt) * (1 - Math.exp(-10 * clampedDt));
      if (Math.abs(peer.wheelieAmt - targetWheelie) < 0.005) peer.wheelieAmt = targetWheelie;

      if (isCrashed) peer.crashTumbleT += clampedDt;
      else peer.crashTumbleT = 0;

      if (isFishing) peer.fishAnimT += clampedDt;
      else peer.fishAnimT = 0;

      if (peer.fishingRod) {
        peer.fishingRod.visible = isFishing;
      }
      if (peer.sparklerUntilMs > 0) {
        const sparklerActive = nowMs < peer.sparklerUntilMs && !peer.vehicle && !peer.riding && !isFishing;
        if (sparklerActive && !peer.sparklerWand && peer.avatar) {
          const spAssets = getSharedRemoteSparklerAssets();
          const wandGroup = new THREE.Group();
          wandGroup.name = 'RemoteSparklerWand';
          wandGroup.userData.obstacle = false;
          wandGroup.userData.walkable = false;
          wandGroup.userData.skipAnimeOutline = true;
          wandGroup.userData.skipPlanarReflection = true;
          const stick = new THREE.Mesh(spAssets.stickGeo, spAssets.stickMat);
          stick.position.y = 0.18;
          stick.userData.obstacle = false;
          stick.userData.skipAnimeOutline = true;
          stick.userData.skipPlanarReflection = true;
          const tip = new THREE.Mesh(spAssets.tipGeo, spAssets.tipMat);
          tip.position.y = 0.37;
          tip.userData.obstacle = false;
          tip.userData.skipAnimeOutline = true;
          tip.userData.skipPlanarReflection = true;
          wandGroup.add(stick, tip);
          wandGroup.userData.tip = tip;
          const hand = peer.avatar?.userData?.parts?.rightHand || peer.avatar?.userData?.parts?.handR || null;
          if (hand) {
            hand.add(wandGroup);
            wandGroup.position.set(0.02, -0.05, 0.05);
            wandGroup.rotation.set(0.95, 0, -0.18);
          } else {
            peer.avatar.add(wandGroup);
            wandGroup.position.set(0.32, 1.15, 0.22);
            wandGroup.rotation.set(0.55, 0, -0.2);
          }
          peer.sparklerWand = wandGroup;
        }
        if (peer.sparklerWand) {
          peer.sparklerWand.visible = sparklerActive;
          const tip = peer.sparklerWand.userData?.tip;
          if (sparklerActive && tip) {
            const pulse = 0.78 + 0.45 * Math.abs(Math.sin(nowMs * 0.022));
            tip.scale.setScalar(pulse);
            tip.rotation.y += clampedDt * 8.0;
          }
        }
        if (nowMs >= peer.sparklerUntilMs) {
          peer.sparklerUntilMs = 0;
        }
      } else if (peer.sparklerWand && peer.sparklerWand.visible) {
        peer.sparklerWand.visible = false;
      }

      // 街头卖艺状态：柔和吉他弹唱/律动动作 + 音符气泡
      const wantBuskAnim = Boolean(
        peer.busking &&
        !peer.vehicle &&
        !peer.riding &&
        !isFishing &&
        !isCrashed &&
        !pkStateName &&
        peer.spd <= 0.8
      );
      if (peer.busking) {
        peer.buskAnimT += clampedDt;
      } else {
        peer.buskAnimT = 0;
      }
      if (wantBuskAnim) {
        const wantedBuskEmoteId = /sing|vocal|shange/i.test(peer.buskStyle) ? 'sway' : 'guitar';
        const buskDef = EMOTE_BY_ID.get(wantedBuskEmoteId) || EMOTE_BY_ID.get('guitar') || EMOTE_BY_ID.get('sway');
        if (buskDef) {
          if (!peer.buskEmote || peer.buskEmote.def !== buskDef) {
            peer.buskEmote = { def: buskDef, t: 0, w: 0, stopping: false };
          }
          peer.buskEmote.stopping = false;
          peer.buskEmote.t += clampedDt;
          peer.buskEmote.w = Math.min(1, peer.buskEmote.w + clampedDt * 4.5);
        }
      } else if (peer.buskEmote) {
        peer.buskEmote.stopping = true;
        peer.buskEmote.t += clampedDt;
        peer.buskEmote.w = Math.max(0, peer.buskEmote.w - clampedDt * 5.0);
        if (peer.buskEmote.w <= 0.01) {
          peer.buskEmote = null;
        }
      }
      if (peer.guitar) {
        peer.guitar.visible = Boolean(wantBuskAnim && !/sing|vocal/i.test(peer.buskStyle));
      }

      // 雨天/手动 U 手持晴空蓝半透明雨伞平滑展开/收起（钓鱼/卖艺/跑酷/撞飞/坐车/表情/跳跃/端酒自动收伞）
      const canHoldUmbrella =
        !peer.vehicle &&
        !peer.riding &&
        !peer.emote &&
        !peer.busking &&
        !peer.barDrinkId &&
        !isFishing &&
        !isCrashed &&
        !pkStateName &&
        act !== 'jump' &&
        Math.abs(vy) < 0.8;
      const umbExplicit = Boolean(flags & NET_FLAG_UMBRELLA_EXPLICIT);
      const wantUmbrella = canHoldUmbrella && (umbExplicit ? Boolean(flags & NET_FLAG_UMBRELLA_OPEN) : weatherRainIntensity >= 0.25);
      const umbTarget = wantUmbrella ? 1 : 0;
      peer.umbrellaOpenAmt += (umbTarget - peer.umbrellaOpenAmt) * (1 - Math.exp(-10.5 * clampedDt));
      if (Math.abs(peer.umbrellaOpenAmt - umbTarget) < 0.004) peer.umbrellaOpenAmt = umbTarget;
      if (peer.spd > 0.45 && canHoldUmbrella) {
        peer.stepPhase += clampedDt * (peer.spd > 3.2 ? 4.4 : 2.9);
      }
      if (peer.umbrella) {
        const showUmbrella = peer.umbrellaOpenAmt > 0.02 && !peer.vehicle && !peer.riding && !isFishing;
        peer.umbrella.visible = showUmbrella;
        if (showUmbrella) {
          const u = peer.umbrellaOpenAmt;
          const smooth = u * u * (3 - 2 * u);
          const openScale = 0.22 + 0.78 * smooth;
          peer.umbrella.scale.set(openScale, 0.65 + 0.35 * u, openScale);
        }
      }

      // Frustum check: skip heavy skeletal/vehicle animation for off-screen peers behind camera (always animate ride host)
      let inFrustum = true;
      if (!isPriorityHost && hasFrustum && distSq > FRUSTUM_ALWAYS_ANIMATE_DIST_SQ) {
        _peerSphere.center.set(peer.x, peer.y + 1.1, peer.z);
        _peerSphere.radius = peer.vehicle && !peer.vehicle.isTwoWheeler ? 3.8 : 2.1;
        inFrustum = _frustum.intersectsSphere(_peerSphere);
      }

      if (inFrustum) {
        // Advance vehicle animation (wheels / steering / scissor doors / explicit or auto headlights & popups / hazards / brake & reverse lights / wheelie / drift smoke)
        if (peer.vehicle?.update) {
          const lightsExplicit = Boolean(flags & NET_FLAG_LIGHTS_EXPLICIT);
          const headlightsOn = lightsExplicit
            ? Boolean(flags & NET_FLAG_HEADLIGHTS)
            : weatherIsNight || weatherRainIntensity >= 0.45;
          const hazardsOn = Boolean(flags & NET_FLAG_HAZARDS);
          const braking = Boolean(flags & NET_FLAG_BRAKING) || peer.brakeHoldTimer > 0;
          const reversing = Boolean(flags & NET_FLAG_REVERSING);
          const drifting = Boolean(!peer.vehicle.isTwoWheeler && (flags & NET_FLAG_DRIFTING) && peer.spd > 3.5);
          if (peer.lastVehHeadlights !== headlightsOn) {
            peer.lastVehHeadlights = headlightsOn;
            peer.vehicle.setHeadlights?.(headlightsOn);
          }
          if (peer.lastVehHazards !== hazardsOn) {
            peer.lastVehHazards = hazardsOn;
            peer.vehicle.setHazards?.(hazardsOn);
          }
          _vehUpdateOpts.parked = false;
          _vehUpdateOpts.speed = peer.spd;
          _vehUpdateOpts.steer = Math.max(-0.5, Math.min(0.5, turnRate * 0.35));
          _vehUpdateOpts.lean = Math.max(-0.35, Math.min(0.35, -turnRate * 0.25));
          _vehUpdateOpts.headlightsOn = headlightsOn;
          _vehUpdateOpts.braking = braking;
          _vehUpdateOpts.hazardsOn = hazardsOn;
          _vehUpdateOpts.reversing = reversing;
          _vehUpdateOpts.engineRunning = true;
          _vehUpdateOpts.isNight = weatherIsNight;
          _vehUpdateOpts.nightFactor = weatherNightFactor;
          _vehUpdateOpts.rpmRatio = Math.min(1, 0.12 + peer.spd / 28);
          _vehUpdateOpts.drifting = drifting;
          _vehUpdateOpts.wheelie = peer.wheelieAmt;
          if (peer.vehicle.isTwoWheeler && peer.vehicle.parts?.pitch) {
            peer.vehicle.parts.pitch.rotation.x = -peer.wheelieAmt;
          }
          peer.vehicle.update(clampedDt, _vehUpdateOpts);
          if (peer.vehicle.isRealModel) {
            updateVehicleMods3D(peer.vehicle, clampedDt, {
              isNight: weatherIsNight,
              nightFactor: weatherNightFactor,
              speed: peer.spd,
            });
          }
          if (drifting && distSq < smokePeerDistSq) {
            smokePeer = peer;
            smokePeerDistSq = distSq;
          }
        }

        if (
          peer.petAllowed &&
          peer.desiredPetSig &&
          peer.petSig !== peer.desiredPetSig &&
          inFrustum &&
          remotePetsBuiltThisFrame < MAX_REMOTE_PETS_BUILT_PER_FRAME
        ) {
          syncPeerCompanionPet(peer, { allowBuild: true });
          remotePetsBuiltThisFrame++;
        }
        if (peer.petInst?.group) {
          const showPet = Boolean(
            peer.petAllowed && !peer.vehicle && !peer.riding && inFrustum && distSq <= REMOTE_PET_DIST_SQ
          );
          peer.petInst.group.visible = showPet;
          if (showPet) {
            let targetPetOffsetY = 0;
            if (
              collision &&
              typeof collision.sampleWalkableY === 'function' &&
              !indoorsHidden &&
              !peer.homeKey &&
              !(peer.wc && peer.wc.active)
            ) {
              const cosY = Math.cos(peer.yaw);
              const sinY = Math.sin(peer.yaw);
              const petX = peer.x + REMOTE_PET_LOCAL_X * cosY + REMOTE_PET_LOCAL_Z * sinY;
              const petZ = peer.z - REMOTE_PET_LOCAL_X * sinY + REMOTE_PET_LOCAL_Z * cosY;
              const surf = collision.sampleWalkableY(petX, petZ, peer.y + 0.45, _remotePetWalkOpts);
              if (surf && !surf.inWaterBlocked && Number.isFinite(surf.y) && Math.abs(surf.y - peer.y) < 3.5) {
                targetPetOffsetY = surf.y - peer.y;
              }
            }
            const curOffsetY = Number.isFinite(peer.petGroundOffsetY) ? peer.petGroundOffsetY : 0;
            peer.petGroundOffsetY = curOffsetY + (targetPetOffsetY - curOffsetY) * Math.min(1, clampedDt * 14);
            peer.petInst.group.position.set(REMOTE_PET_LOCAL_X, peer.petGroundOffsetY, REMOTE_PET_LOCAL_Z);
            _remotePetAnimOpts.speed = peer.spd;
            _remotePetAnimOpts.sitting = peer.spd < 0.15;
            _remotePetAnimOpts.seatedInCar = false;
            _remotePetAnimOpts.distToCam = Math.sqrt(distSq);
            peer.petInst.animate?.(clampedDt, _remotePetAnimOpts);
          }
        }

        // Animate StreetAvatar (zero-GC scratch option objects)
        if (peer.avatar?.userData?.animate) {
          const ridingInfo = peer.riding;
          if (ridingInfo && ridingInfo.hostId) {
            const selfIdNow = typeof getSelfId === 'function' ? getSelfId() : null;
            const seatTf =
              selfIdNow && ridingInfo.hostId === selfIdNow && typeof getLocalHostSeatTransform === 'function'
                ? getLocalHostSeatTransform(ridingInfo.vehId, ridingInfo.seatIndex)
                : getPeerVehicleSeatWorldTransform(ridingInfo.hostId, ridingInfo.vehId, ridingInfo.seatIndex);
            if (seatTf) {
              peer.x = seatTf.x;
              peer.y = seatTf.y;
              peer.z = seatTf.z;
              peer.yaw = seatTf.yaw;
              peer.root.position.set(seatTf.x, seatTf.y, seatTf.z);
              peer.root.rotation.y = seatTf.yaw;
              peer.avatar.position.set(0, 0, 0);
              peer.avatar.rotation.set(seatTf.seatPitch || 0, 0, 0);
              if (seatTf.isTwoWheeler) {
                _animPillionOpts.speed = seatTf.speed || 0;
                _animPillionOpts.steer = seatTf.steer || 0;
                peer.avatar.userData.animate(clampedDt, _animPillionOpts);
              } else {
                _animCarPassOpts.speed = seatTf.speed || 0;
                peer.avatar.userData.animate(clampedDt, _animCarPassOpts);
              }
            }
          } else {
            const inTwoWheeler = Boolean(peer.vehicle && peer.vehicle.isTwoWheeler);
            const inCar = Boolean(peer.vehicle && !peer.vehicle.isTwoWheeler);
            if (inCar) {
              peer.avatar.position.set(
                peer.vehicle.seatOffsetX ?? 0,
                peer.vehicle.seatOffsetY ?? 0.35,
                peer.vehicle.seatOffsetZ ?? 0.05
              );
              peer.avatar.rotation.set(peer.vehicle.seatPitch ?? 0, 0, 0);
              _animCarOpts.speed = peer.spd;
              _animCarOpts.steer = Math.max(-1, Math.min(1, turnRate * 0.4));
              peer.avatar.userData.animate(clampedDt, _animCarOpts);
            } else if (inTwoWheeler) {
              peer.avatar.position.set(
                peer.vehicle.seatOffsetX ?? 0,
                peer.vehicle.seatOffsetY ?? 0.01,
                peer.vehicle.seatOffsetZ ?? -0.18
              );
              peer.avatar.rotation.set(peer.vehicle.seatPitch ?? 0, 0, 0);
              _animRideOpts.speed = peer.spd;
              _animRideOpts.steer = Math.max(-1, Math.min(1, turnRate * 0.4));
              _animRideOpts.wheelie = peer.wheelieAmt / 0.42;
              _animRideOpts.riderPose = peer.vehicle.riderPose || null;
              peer.avatar.userData.animate(clampedDt, _animRideOpts);
            } else if (restFromFlags(flags)) {
              peer.avatar.position.set(0, 0, 0);
              peer.avatar.rotation.set(0, 0, 0);
              _restOpts.rest = restFromFlags(flags);
              peer.avatar.userData.animate(clampedDt, _restOpts);
            } else if (isFishing) {
              // 柳江精钓坐姿 + 持杆/抛竿动作
              peer.avatar.position.set(0, 0, 0);
              peer.avatar.rotation.set(0, 0, 0);
              const rig = peer.avatar?.userData?.rig;
              if (rig) {
                if (rig.hips) {
                  rig.hips.position.set(0, Math.max(0.5, (rig.HIP_Y || 0.88) - 0.31), -0.02);
                  rig.hips.rotation.set(0, 0, 0);
                }
                rig.legL?.hip?.rotation?.set(-1.38, 0.09, 0.04);
                rig.legL?.knee?.rotation?.set(1.42, 0, 0);
                rig.legR?.hip?.rotation?.set(-1.38, -0.09, -0.04);
                rig.legR?.knee?.rotation?.set(1.42, 0, 0);
                const sway = isFishingCast ? Math.sin(peer.fishAnimT * 7.5) * 0.28 : Math.sin(peer.fishAnimT * 1.4) * 0.03;
                rig.spine?.rotation?.set(0.12 - sway * 0.25, 0, 0);
                rig.chest?.rotation?.set(0.06, 0, 0);
                rig.armR?.shoulder?.rotation?.set(-0.92 - sway, -0.08, -0.06);
                rig.armR?.elbow?.rotation?.set(-0.55 + sway * 0.35, 0, 0);
                rig.armR?.hand?.rotation?.set(0.1, 0, 0);
                rig.armL?.shoulder?.rotation?.set(-0.68, 0.24, 0.12);
                rig.armL?.elbow?.rotation?.set(-0.92, 0, 0);
              }
            } else if (isCrashed) {
              // 两轮车高速撞飞空中/滑行翻滚姿态
              peer.avatar.position.set(0, 0.22, 0);
              peer.avatar.rotation.set(Math.PI * 0.45 + Math.sin(peer.crashTumbleT * 9) * 0.35, 0, 0.14);
              _animFootOpts.speed = 0;
              _animFootOpts.grounded = false;
              _animFootOpts.velY = vy;
              _animFootOpts.turnRate = 0;
              _animFootOpts.crouch = 0;
              _animFootOpts.emote = null;
              _animFootOpts.parkour = null;
              _animFootOpts.swim = false;
              _animFootOpts.swimSpeed = 0;
              _animFootOpts.swimSprint = false;
              peer.avatar.userData.animate(clampedDt, _animFootOpts);
            } else {
              peer.avatar.position.set(0, 0, 0);
              peer.avatar.rotation.set(0, 0, 0);
              _animFootOpts.speed = peer.spd;
              _animFootOpts.grounded = !isSwimming && act !== 'jump' && Math.abs(vy) < 0.8;
              _animFootOpts.velY = isSwimming ? 0 : vy;
              _animFootOpts.turnRate = turnRate;
              _animFootOpts.crouch = isSwimming ? 0 : peer.crouchW;
              _animFootOpts.emote = isSwimming ? null : (peer.emote || peer.buskEmote);
              _animFootOpts.parkour = isSwimming ? null : peer.remoteParkour;
              _animFootOpts.swim = isSwimming;
              _animFootOpts.swimSpeed = isSwimming ? peer.spd : 0;
              _animFootOpts.swimSprint = swimSprint;
              peer.avatar.userData.animate(clampedDt, _animFootOpts);
              if (isSwimming && inFrustum && remoteSwimRippleHandler) {
                remoteSwimRippleHandler(peer.id, peer.root.position, peer.spd, swimSprint, justEnteredSwim, clampedDt);
              }
              // 雨天右手托伞臂姿平滑叠加（完全对齐本机 PlayerController 持伞手势；游泳时自动收起）
              if (!isSwimming && peer.umbrellaOpenAmt > 0.01) {
                const rig = peer.avatar?.userData?.rig;
                if (rig?.armR?.shoulder && rig?.armR?.elbow) {
                  const u = peer.umbrellaOpenAmt;
                  const w = u * u * (3 - 2 * u);
                  const walkSway = Math.sin(peer.stepPhase * Math.PI) * Math.min(1, peer.spd / 4.2) * 0.035;
                  rig.armR.shoulder.rotation.x = THREE.MathUtils.lerp(rig.armR.shoulder.rotation.x, -0.5 + walkSway, w);
                  rig.armR.shoulder.rotation.y = THREE.MathUtils.lerp(rig.armR.shoulder.rotation.y, 0.08, w);
                  rig.armR.shoulder.rotation.z = THREE.MathUtils.lerp(rig.armR.shoulder.rotation.z, -0.14, w);
                  rig.armR.elbow.rotation.x = THREE.MathUtils.lerp(rig.armR.elbow.rotation.x, -1.08 - walkSway * 0.5, w);
                  rig.armR.elbow.rotation.y = THREE.MathUtils.lerp(rig.armR.elbow.rotation.y, 0.0, w);
                  rig.armR.elbow.rotation.z = THREE.MathUtils.lerp(rig.armR.elbow.rotation.z, 0.06, w);
                  if (rig.armR.hand) {
                    rig.armR.hand.rotation.x = THREE.MathUtils.lerp(rig.armR.hand.rotation.x, 0.0, w);
                    rig.armR.hand.rotation.z = THREE.MathUtils.lerp(rig.armR.hand.rotation.z, 0.0, w);
                  }
                }
              }
            }
          }
        }
      }

      if (wantBuskAnim && inFrustum) {
        peer.buskNoteTimer -= clampedDt;
        if (peer.buskNoteTimer <= 0) {
          peer.buskNoteTimer = BUSK_NOTE_INTERVAL;
          showInteractionBurst(peer.id, (Math.floor(peer.buskAnimT) & 1) ? '🎶' : '🎵');
        }
      }

      // Position nameplate, busking badge, chat bubble & tip toast cleanly above avatar, open umbrella, or vehicle
      const headBaseY = peer.vehicle
        ? peer.vehicle.height + 0.48
        : isSwimming
          ? 1.72
          : 2.18 + 0.34 * (peer.umbrellaOpenAmt || 0);
      if (peer.nameplate) {
        peer.nameplate.position.y = headBaseY;
      }
      if (peer.buskBadge) {
        peer.buskBadge.visible = Boolean(peer.busking);
        if (peer.busking) {
          peer.buskBadge.position.y = headBaseY + 0.44 + Math.sin(peer.buskAnimT * 3.2) * 0.03;
        }
      }
      if (peer.chatBubble) {
        peer.chatTimer -= clampedDt;
        if (peer.chatTimer <= 0) {
          disposeSprite(peer.chatBubble);
          peer.chatBubble = null;
          peer.chatTimer = 0;
        } else {
          peer.chatBubble.position.y = headBaseY + (peer.busking ? 1.04 : 0.68);
          const alpha = peer.chatTimer < CHAT_BUBBLE_FADE ? peer.chatTimer / CHAT_BUBBLE_FADE : 1;
          peer.chatBubble.material.opacity = alpha;
        }
      }
      if (peer.tipBanner) {
        peer.tipBannerTimer -= clampedDt;
        if (peer.tipBannerTimer <= 0) {
          disposeSprite(peer.tipBanner);
          peer.tipBanner = null;
          peer.tipBannerTimer = 0;
        } else {
          const elapsed = TIP_BANNER_DURATION - peer.tipBannerTimer;
          const progress = Math.min(1, Math.max(0, elapsed / TIP_BANNER_DURATION));
          const pop = progress < 0.12 ? 0.75 + 0.3 * (progress / 0.12) : 1.0;
          peer.tipBanner.scale.set(2.3 * pop, 0.44 * pop, 1);
          peer.tipBanner.position.y = headBaseY + (peer.busking ? 0.96 : 0.64) + progress * 0.55;
          const alpha = peer.tipBannerTimer < TIP_BANNER_FADE ? peer.tipBannerTimer / TIP_BANNER_FADE : 1;
          peer.tipBanner.material.opacity = alpha;
        }
      }

      // Update floating interaction bursts (shared cached materials — never mutate shared opacity)
      for (let i = peer.bursts.length - 1; i >= 0; i--) {
        const b = peer.bursts[i];
        b.age += clampedDt;
        const p = b.age / BURST_DURATION;
        if (p >= 1) {
          disposeSprite(b.sprite);
          peer.bursts.splice(i, 1);
        } else if (inFrustum) {
          const pop = p < 0.16 ? p / 0.16 : 1;
          const fadeScale = p > 0.65 ? Math.max(0.55, 1 - ((p - 0.65) / 0.35) * 0.45) : 1;
          const scale = 0.56 * (pop < 1 ? 0.5 + 0.65 * pop : (1 + Math.sin(p * Math.PI) * 0.12) * fadeScale);
          b.sprite.scale.set(scale, scale, 1);
          b.sprite.position.set(
            b.startX + Math.sin(b.age * 4.5) * 0.08,
            headBaseY + 0.3 + p * 1.15,
            0
          );
          const alpha = p > 0.65 ? Math.max(0, (1 - p) / 0.35) : 1;
          const nextMat = getBurstFadeMaterial(b.asset, alpha);
          if (b.sprite.material !== nextMat) b.sprite.material = nextMat;
        }
      }
    }

    // 更新远端玩家召唤载具特效环（与本地 PlayerController.triggerSummonVfx 1:1 同步）
    for (let i = remoteSummonVfxBursts.length - 1; i >= 0; i--) {
      const b = remoteSummonVfxBursts[i];
      b.timer -= clampedDt;
      if (b.timer <= 0) {
        if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
        b.mat.dispose();
        remoteSummonVfxBursts.splice(i, 1);
      } else {
        const t = 1 - b.timer / 0.85;
        b.mesh.scale.setScalar(b.baseRadius * (0.5 + t * 1.35));
        b.mesh.rotation.y += clampedDt * 2.4;
        b.mat.opacity = Math.max(0, (1 - t) * 0.88);
      }
    }

    // 驱动全场共享远端汽车漂移白烟对象池（有漂移车才发射，静止 0 Draw Call）
    if (remoteDriftSmoke?.update) {
      if (smokePeer && camera) {
        _remoteSmokeOpts.active = true;
        _remoteSmokeOpts.x = smokePeer.x;
        _remoteSmokeOpts.y = smokePeer.y;
        _remoteSmokeOpts.z = smokePeer.z;
        _remoteSmokeOpts.heading = smokePeer.yaw;
        _remoteSmokeOpts.moveHeading = smokePeer.yaw;
        _remoteSmokeOpts.speed = smokePeer.spd;
        const rear = smokePeer.vehicle?.parts?.rearLeftWheel?.position;
        _remoteSmokeOpts.rearAxleZ = rear?.z ?? -1.17;
        _remoteSmokeOpts.halfTrack = Math.abs(rear?.x ?? 0.7);
        _remoteSmokeOpts.intensity = 0.68;
        _remoteSmokeOpts.nightFactor = weatherNightFactor;
        _remoteSmokeOpts.smokeId = getVehicleSmokeId(
          smokePeer.vehicleModsById?.[smokePeer.vehId] || null
        );
        remoteDriftSmoke.update(clampedDt, camera, _remoteSmokeOpts);
      } else {
        _remoteSmokeOpts.active = false;
        remoteDriftSmoke.update(clampedDt, camera, _remoteSmokeOpts);
      }
    }
    updateBarToastVfx(clampedDt);
  }

  function resolvePeerBoardableVehicle(peer, px, pz) {
    const activeId = peer.desiredVehId ?? peer.vehId;
    if (activeId) {
      const def = getVehicleDef(activeId);
      const maxSeats = Number(def?.seats) || (activeId === 'motocompo' ? 1 : 2);
      if (maxSeats >= 2) {
        return {
          vehId: activeId,
          vehName: def?.name || activeId,
          isTwoWheeler: Boolean(def?.isTwoWheeler || isTwoWheelerVehicle(activeId)),
          maxSeats,
          distSq: (peer.x - px) ** 2 + (peer.z - pz) ** 2,
        };
      }
    }
    if (Array.isArray(peer.desiredParked) && peer.desiredParked.length > 0) {
      let bestParked = null;
      for (let i = 0; i < peer.desiredParked.length; i++) {
        const pv = peer.desiredParked[i];
        const def = getVehicleDef(pv.id);
        const maxSeats = Number(def?.seats) || (pv.id === 'motocompo' ? 1 : 2);
        if (maxSeats < 2) continue;
        const dSq = (pv.x - px) ** 2 + (pv.z - pz) ** 2;
        if (!bestParked || dSq < bestParked.distSq) {
          bestParked = {
            vehId: pv.id,
            vehName: def?.name || pv.id,
            isTwoWheeler: Boolean(def?.isTwoWheeler || isTwoWheelerVehicle(pv.id)),
            maxSeats,
            distSq: dSq,
          };
        }
      }
      if (bestParked) return bestParked;
    }
    return null;
  }

  function getNearestPeer(x, z, maxDist = 7) {
    if (indoorsHidden && !activeLocalHomeKey) return null;
    const limitSq = maxDist * maxDist;
    let best = null;
    let bestDistSq = limitSq;
    for (const peer of peers.values()) {
      if (indoorsHidden && (!peer.homeKey || peer.homeKey !== activeLocalHomeKey)) continue;
      const dx = peer.x - x;
      const dz = peer.z - z;
      let dSq = dx * dx + dz * dz;
      const boardable = resolvePeerBoardableVehicle(peer, x, z);
      if (boardable && boardable.distSq < dSq) {
        dSq = boardable.distSq;
      }
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = {
          id: peer.id,
          userId: peer.userId || '',
          nick: peer.nick,
          residentNo: peer.residentNo,
          dist: Math.sqrt(dSq),
          x: peer.x,
          y: peer.y,
          z: peer.z,
          veh: peer.desiredVehId ?? peer.vehId,
          riding: peer.riding ? { ...peer.riding } : null,
          boardableVehId: boardable ? boardable.vehId : null,
          boardableVehName: boardable ? boardable.vehName : null,
          boardableIsTwoWheeler: boardable ? boardable.isTwoWheeler : false,
          act: peer.act,
        };
      }
    }
    return best;
  }

  function getNearestBusker(px, pz, maxDist = 7) {
    if (indoorsHidden) return null;
    const x = Number(px);
    const z = Number(pz);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const limitSq = maxDist * maxDist;
    let best = null;
    let bestDistSq = limitSq;
    for (const peer of peers.values()) {
      if (!peer.busking || !peer.root.visible) continue;
      const dx = peer.x - x;
      const dz = peer.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = {
          id: peer.id,
          userId: peer.userId || '',
          nick: peer.nick,
          name: peer.nick,
          residentNo: peer.residentNo,
          style: peer.buskStyle || 'folk',
          dist: Math.sqrt(dSq),
          x: peer.x,
          y: peer.y,
          z: peer.z,
        };
      }
    }
    return best;
  }

  function getPeer(id) {
    const peer = peers.get(String(id || '').trim());
    if (!peer) return null;
    return {
      id: peer.id,
      userId: peer.userId || '',
      nick: peer.nick,
      residentNo: peer.residentNo,
      x: peer.x,
      y: peer.y,
      z: peer.z,
      yaw: peer.yaw,
      veh: peer.desiredVehId ?? peer.vehId,
      act: peer.act,
      flags: peer.flags || 0,
      homeKey: peer.homeKey || '',
      wc: peer.wc && peer.wc.active ? { id: peer.wc.id, x: peer.wc.x, y: peer.wc.y, z: peer.wc.z, yaw: peer.wc.yaw, spd: peer.wc.spd, ap: peer.wc.ap } : null,
      hasChatBubble: Boolean(peer.chatBubble),
      umbrellaOpen: Boolean(peer.umbrella?.visible && peer.umbrellaOpenAmt > 0.5),
      umbrellaOpenAmt: Number((peer.umbrellaOpenAmt || 0).toFixed(3)),
      fishingRodVisible: Boolean(peer.fishingRod?.visible),
      wheelieAmt: Number((peer.wheelieAmt || 0).toFixed(3)),
      crouchW: Number((peer.crouchW || 0).toFixed(3)),
      parkourState: peer.remoteParkour?.state || null,
      busking: Boolean(peer.busking),
      buskStyle: peer.buskStyle || '',
      ninebotMods: peer.ninebotMods ? { ...peer.ninebotMods } : null,
      renderDelayMs: Number((peer.clock?.renderDelayMs || INTERP_DELAY_MS).toFixed(1)),
      jitterMs: Number((peer.clock?.jitterMs || 0).toFixed(1)),
      extrapolating: Boolean(peer.extrapolating),
      corrMagM: Number(Math.hypot(peer.corrOffsetX || 0, peer.corrOffsetY || 0, peer.corrOffsetZ || 0).toFixed(4)),
    };
  }

  function resetSmoothnessTelemetry() {
    smoothnessTelemetry.totalSnapshotsIngested = 0;
    smoothnessTelemetry.totalExtrapolationFrames = 0;
    smoothnessTelemetry.totalCorrectionInjects = 0;
    smoothnessTelemetry.totalTeleportCuts = 0;
    smoothnessTelemetry.floorClampsApplied = 0;
    smoothnessTelemetry.kinkSamples = 0;
    smoothnessTelemetry.kinkSumDeg = 0;
    smoothnessTelemetry.maxKinkDeg = 0;
    smoothnessTelemetry.dtNormKinkSumDeg = 0;
    smoothnessTelemetry.maxDtNormKinkDeg = 0;
    smoothnessTelemetry.maxFrameStepM = 0;
    smoothnessTelemetry.maxCorrMagM = 0;
    for (const peer of peers.values()) {
      peer.prevStepValid = false;
      peer.prevTurnValid = false;
      peer.lastKinkDeg = 0;
      peer.maxKinkDeg = 0;
      peer.teleportCuts = 0;
    }
  }

  function getSmoothnessTelemetry() {
    const peerSummaries = [];
    for (const peer of peers.values()) {
      peerSummaries.push({
        id: peer.id,
        renderDelayMs: Number((peer.clock?.renderDelayMs || INTERP_DELAY_MS).toFixed(2)),
        jitterMs: Number((peer.clock?.jitterMs || 0).toFixed(2)),
        tickIntervalMs: Number((peer.clock?.tickIntervalMs || DEFAULT_TICK_INTERVAL_MS).toFixed(2)),
        clockRate: Number((peer.clock?.lastRate || 1).toFixed(3)),
        headroomMs: Number((peer.clock?.lastHeadroomMs || 0).toFixed(2)),
        bufferDepth: Math.max(0, peer.snapshots.length - peer.snapHead),
        extrapolating: Boolean(peer.extrapolating),
        corrMagM: Number(Math.hypot(peer.corrOffsetX || 0, peer.corrOffsetY || 0, peer.corrOffsetZ || 0).toFixed(4)),
        lastKinkDeg: Number((peer.lastKinkDeg || 0).toFixed(3)),
        maxKinkDeg: Number((peer.maxKinkDeg || 0).toFixed(3)),
        teleportCuts: peer.teleportCuts || 0,
      });
    }
    const samples = smoothnessTelemetry.kinkSamples;
    return {
      peerCount: peers.size,
      netSim: getNetSimConfig(),
      totalSnapshotsIngested: smoothnessTelemetry.totalSnapshotsIngested,
      totalExtrapolationFrames: smoothnessTelemetry.totalExtrapolationFrames,
      totalCorrectionInjects: smoothnessTelemetry.totalCorrectionInjects,
      totalTeleportCuts: smoothnessTelemetry.totalTeleportCuts,
      floorClampsApplied: smoothnessTelemetry.floorClampsApplied,
      kinkSamples: samples,
      avgKinkDeg: samples > 0 ? Number((smoothnessTelemetry.kinkSumDeg / samples).toFixed(3)) : 0,
      maxKinkDeg: Number(smoothnessTelemetry.maxKinkDeg.toFixed(3)),
      avgDtNormKinkDeg: samples > 0 ? Number((smoothnessTelemetry.dtNormKinkSumDeg / samples).toFixed(3)) : 0,
      maxDtNormKinkDeg: Number(smoothnessTelemetry.maxDtNormKinkDeg.toFixed(3)),
      maxFrameStepM: Number(smoothnessTelemetry.maxFrameStepM.toFixed(4)),
      maxCorrMagM: Number(smoothnessTelemetry.maxCorrMagM.toFixed(4)),
      peers: peerSummaries,
    };
  }

  function isSeatTaken(p) {
    if (indoorsHidden && !activeLocalHomeKey) return false;
    for (const peer of peers.values()) {
      if ((peer.homeKey || '') !== (activeLocalHomeKey || '')) continue;
      if (!restFromFlags(peer.flags) || Math.abs(p.y - peer.y) >= 0.38) continue;
      const dx = p.x - peer.x,
        dz = p.z - peer.z;
      if (dx * dx + dz * dz < 0.41 * 0.41) return true;
    }
    return false;
  }

  function getPeers() {
    const list = [];
    for (const peer of peers.values()) {
      list.push({
        id: peer.id,
        userId: peer.userId || '',
        nick: peer.nick,
        residentNo: peer.residentNo,
        x: peer.x,
        y: peer.y,
        z: peer.z,
        yaw: peer.yaw,
        veh: peer.desiredVehId ?? peer.vehId,
        pv: Array.isArray(peer.desiredParked) ? peer.desiredParked : [],
        riding: peer.riding ? { ...peer.riding } : null,
        cosmetics: peer.cosmetics ? { ...peer.cosmetics } : null,
        homeKey: peer.homeKey || '',
        wc: peer.wc && peer.wc.active ? { id: peer.wc.id, x: peer.wc.x, y: peer.wc.y, z: peer.wc.z, yaw: peer.wc.yaw, spd: peer.wc.spd, ap: peer.wc.ap } : null,
        act: peer.act,
        swimming: Boolean(peer.wasSwimming),
        swimSprint: Boolean(peer.wasSwimSprint),
        barDrinkId: peer.barDrinkId || null,
        bartenderActive: Boolean(peer.appliedBartenderApron),
        tipsyLevel: Number(peer.appliedTipsyLevel) || 0,
        busking: Boolean(peer.busking),
        buskStyle: peer.buskStyle || '',
        hasChatBubble: Boolean(peer.chatBubble),
      });
    }
    return list;
  }

  // ---------- 萝卜洲酒吧联机状态缓存与 3D 香槟金干杯扩散环 VFX（0 动态光源、0 碰撞、复用共享几何） ----------
  const pendingBarStateByKey = new Map();
  const activeBarToastVfx = [];
  let barToastRingGeo = null;
  let barToastSparkGeo = null;

  function ensureBarToastAssets() {
    if (!barToastRingGeo) {
      barToastRingGeo = new THREE.TorusGeometry(0.45, 0.036, 8, 28);
      barToastRingGeo.rotateX(Math.PI * 0.5);
    }
    if (!barToastSparkGeo) {
      barToastSparkGeo = new THREE.OctahedronGeometry(0.068, 0);
    }
  }

  function spawnBarToastVfx(x, y, z) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    ensureBarToastAssets();
    const grp = new THREE.Group();
    grp.name = 'BarCheersToastRingVfx';
    grp.position.set(x, y, z);
    grp.userData.obstacle = false; // collision-allow-passthrough: transient cheers ring VFX
    grp.userData.skipAnimeOutline = true;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe07a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(barToastRingGeo, ringMat);
    ring.userData.obstacle = false; // collision-allow-passthrough: transient cheers ring mesh
    ring.userData.skipAnimeOutline = true;
    grp.add(ring);

    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const sparks = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(barToastSparkGeo, sparkMat);
      sp.position.set(Math.cos(a) * 0.32, 0.05, Math.sin(a) * 0.32);
      sp.userData.obstacle = false; // collision-allow-passthrough: transient cheers sparkle
      sp.userData.skipAnimeOutline = true;
      grp.add(sp);
      sparks.push({ mesh: sp, angle: a });
    }
    rootGroup.add(grp);
    activeBarToastVfx.push({ grp, ring, ringMat, sparkMat, sparks, age: 0, dur: 1.35 });
    while (activeBarToastVfx.length > 10) {
      const old = activeBarToastVfx.shift();
      old.grp.removeFromParent();
      old.ringMat.dispose();
      old.sparkMat.dispose();
    }
  }

  function updateBarToastVfx(dt) {
    if (activeBarToastVfx.length === 0) return;
    for (let i = activeBarToastVfx.length - 1; i >= 0; i--) {
      const fx = activeBarToastVfx[i];
      fx.age += dt;
      const t = fx.age / fx.dur;
      if (t >= 1) {
        fx.grp.removeFromParent();
        fx.ringMat.dispose();
        fx.sparkMat.dispose();
        activeBarToastVfx.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const sc = 0.65 + ease * 2.55;
      fx.ring.scale.set(sc, 1, sc);
      fx.ring.position.y = ease * 0.42;
      fx.ringMat.opacity = (1 - t) * 0.9;
      fx.sparkMat.opacity = (1 - t) * 0.95;
      for (let k = 0; k < fx.sparks.length; k++) {
        const s = fx.sparks[k];
        const r = 0.28 + ease * 1.15;
        s.mesh.position.set(Math.cos(s.angle + t * 1.4) * r, ease * 0.85 + Math.sin(t * Math.PI) * 0.22, Math.sin(s.angle + t * 1.4) * r);
        s.mesh.rotation.y += dt * 5.0;
        const ss = Math.max(0.1, 1 - t * 0.75);
        s.mesh.scale.setScalar(ss);
      }
    }
  }

  function findPeerByAnyId(id, userId) {
    const cid = String(id || '').trim();
    if (cid && peers.has(cid)) return peers.get(cid);
    const uid = String(userId || '').trim();
    if (uid) {
      if (peers.has(uid)) return peers.get(uid);
      for (const cand of peers.values()) {
        if (cand && (cand.userId === uid || cand.id === uid)) return cand;
      }
    }
    return null;
  }

  function applyBarStateToPeerAvatar(peer) {
    if (!peer || !peer.avatar?.userData) return;
    const cached =
      (peer.userId && pendingBarStateByKey.get(peer.userId)) ||
      (peer.id && pendingBarStateByKey.get(peer.id)) ||
      null;
    if (cached && peer.barDrinkId === undefined) {
      peer.barDrinkId = cached.drinkId || null;
      peer.barSipsRatio = Number.isFinite(cached.sipsRatio) ? cached.sipsRatio : 1;
      if (Number.isFinite(cached.tipsyLevel)) peer.barTipsyLevel = cached.tipsyLevel;
      if (typeof cached.bartenderActive === 'boolean') peer.barBartenderActive = cached.bartenderActive;
    }
    if (peer.barDrinkId && (peer.barSipsRatio ?? 1) > 0) {
      peer.avatar.userData.setHeldDrink?.(peer.barDrinkId, peer.barSipsRatio ?? 1);
    } else {
      peer.avatar.userData.setHeldDrink?.(null, 0);
    }
    if (typeof peer.barBartenderActive === 'boolean') {
      peer.appliedBartenderApron = peer.barBartenderActive;
      peer.avatar.userData.setBartenderApron?.(peer.barBartenderActive);
    }
    if (Number.isFinite(peer.barTipsyLevel)) {
      peer.appliedTipsyLevel = peer.barTipsyLevel;
      peer.avatar.userData.setTipsyLevel?.(peer.barTipsyLevel);
    }
  }

  function setPeerBarDrink({ id = '', userId = '', drinkId = null, sipsLeft = 0, sipsMax = 5, tipsyLevel, bartenderActive } = {}) {
    const cleanDrink = typeof drinkId === 'string' && drinkId ? drinkId : null;
    const maxS = Math.max(1, Number(sipsMax) || 5);
    const ratio = cleanDrink ? Math.max(0, Math.min(1, (Number(sipsLeft) || 0) / maxS)) : 0;
    const entry = {
      drinkId: ratio > 0 ? cleanDrink : null,
      sipsRatio: ratio,
      tipsyLevel: Number.isFinite(Number(tipsyLevel)) ? Number(tipsyLevel) : undefined,
      bartenderActive: typeof bartenderActive === 'boolean' ? bartenderActive : undefined,
    };
    const cid = String(id || '').trim();
    const uid = String(userId || '').trim();
    if (uid) {
      if (entry.drinkId || entry.bartenderActive) pendingBarStateByKey.set(uid, entry);
      else pendingBarStateByKey.delete(uid);
    }
    if (cid) {
      if (entry.drinkId || entry.bartenderActive) pendingBarStateByKey.set(cid, entry);
      else pendingBarStateByKey.delete(cid);
    }
    const peer = findPeerByAnyId(cid, uid);
    if (!peer) return false;
    peer.barDrinkId = entry.drinkId;
    peer.barSipsRatio = entry.sipsRatio;
    if (entry.tipsyLevel !== undefined) peer.barTipsyLevel = entry.tipsyLevel;
    if (entry.bartenderActive !== undefined) peer.barBartenderActive = entry.bartenderActive;
    if (peer.avatar?.userData) {
      peer.avatar.userData.setHeldDrink?.(peer.barDrinkId, peer.barSipsRatio);
      if (entry.bartenderActive !== undefined) {
        peer.appliedBartenderApron = entry.bartenderActive;
        peer.avatar.userData.setBartenderApron?.(entry.bartenderActive);
      }
      if (entry.tipsyLevel !== undefined) {
        peer.appliedTipsyLevel = entry.tipsyLevel;
        peer.avatar.userData.setTipsyLevel?.(entry.tipsyLevel);
      }
    }
    return true;
  }

  function syncActiveBarDrinks(activeDrinksList) {
    if (!Array.isArray(activeDrinksList)) return;
    for (let i = 0; i < activeDrinksList.length; i++) {
      const d = activeDrinksList[i];
      if (!d) continue;
      setPeerBarDrink({
        id: d.clientId || d.id || '',
        userId: d.userId || d.playerId || '',
        drinkId: d.drinkId || null,
        sipsLeft: d.sipsLeft ?? 5,
        sipsMax: d.sipsMax ?? 5,
      });
    }
  }

  let clubBeatPhase = 0;
  let clubKickPulse = 0;

  function setClubBeatState(beatState) {
    if (!beatState) return;
    if (Number.isFinite(Number(beatState.beatPhase))) clubBeatPhase = Number(beatState.beatPhase);
    if (Number.isFinite(Number(beatState.kickPulse))) clubKickPulse = Math.max(0, Math.min(1, Number(beatState.kickPulse)));
  }

  function setPeerBarBanter({ id = '', userId = '', text = '', durationSec = 4.2 } = {}) {
    const peer = findPeerByAnyId(id, userId);
    if (!peer || !peer.avatar?.userData) return false;
    return Boolean(peer.avatar.userData.setDrunkBanter?.(text, durationSec));
  }

  function triggerPeerDjScratch({ id = '', userId = '', deck = 'A', velocity = 1.2 } = {}) {
    const peer = findPeerByAnyId(id, userId);
    if (!peer || !peer.avatar?.userData) return false;
    return Boolean(peer.avatar.userData.triggerDjScratch?.(deck, velocity));
  }

  function triggerPeerDjFistPump({ id = '', userId = '', durationSec = 1.65 } = {}) {
    const peer = findPeerByAnyId(id, userId);
    if (!peer || !peer.avatar?.userData) return false;
    return Boolean(peer.avatar.userData.triggerDjFistPump?.(durationSec));
  }

  function triggerPeerBarToast({ id = '', userId = '', drinkId = null, x, y, z } = {}) {
    const peer = findPeerByAnyId(id, userId);
    if (peer) {
      if (drinkId && !peer.barDrinkId) {
        setPeerBarDrink({ id: peer.id, userId: peer.userId, drinkId, sipsLeft: 5, sipsMax: 5 });
      }
      peer.avatar?.userData?.triggerDrinkToast?.();
      spawnBarToastVfx(peer.x, peer.y + 1.55, peer.z);
      return true;
    }
    if (Number.isFinite(x) && Number.isFinite(z)) {
      spawnBarToastVfx(x, (Number.isFinite(y) ? y : 0) + 1.55, z);
      return true;
    }
    return false;
  }

  function dispose() {
    clear();
    for (let i = 0; i < activeBarToastVfx.length; i++) {
      activeBarToastVfx[i].grp.removeFromParent();
      activeBarToastVfx[i].ringMat.dispose();
      activeBarToastVfx[i].sparkMat.dispose();
    }
    activeBarToastVfx.length = 0;
    barToastRingGeo?.dispose?.();
    barToastRingGeo = null;
    barToastSparkGeo?.dispose?.();
    barToastSparkGeo = null;
    pendingBarStateByKey.clear();
    remoteDriftSmoke?.dispose?.();
    if (rootGroup.parent) {
      rootGroup.parent.remove(rootGroup);
    }
  }

  function triggerRemoteSparkler(peerId, durationSec = 45) {
    const peer = peers.get(String(peerId || ''));
    if (!peer) return false;
    const dur = Math.max(3, Math.min(90, Number(durationSec) || 45));
    peer.sparklerUntilMs = Date.now() + dur * 1000;
    return true;
  }

  function setPeerHomeKey(id, homeKey) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer) return false;
    peer.homeKey = typeof homeKey === 'string' ? homeKey.trim() : '';
    if (indoorsHidden && activeLocalHomeKey) {
      const sameHome = Boolean(peer.homeKey && peer.homeKey === activeLocalHomeKey);
      peer.root.visible = sameHome;
      if (!sameHome) {
        hidePeerParkedVehicles(peer);
      }
      if (peer.wcInst?.group) peer.wcInst.group.visible = false;
    }
    return true;
  }

  function setPeerCosmetics(id, cosmetics) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer || (cosmetics !== null && typeof cosmetics !== 'object')) return false;
    const prev = peer.cosmetics || {};
    const next = normalizeRemoteCosmetics(cosmetics);
    const nextSafe = next || {};
    peer.cosmetics = next;
    const outfitChanged =
      String(prev.outfit || '') !== String(nextSafe.outfit || '') ||
      String(prev.homeSchool || '') !== String(nextSafe.homeSchool || '');
    if (outfitChanged) {
      queueAvatarBuild(peer, peer.avatarLook);
    } else if (peer.avatar?.userData?.setCosmetics) {
      peer.avatar.userData.setCosmetics({
        backpack: nextSafe.backpack || '',
        handheld: nextSafe.handheld || '',
      });
    }
    if (String(prev.titleFrame || '') !== String(nextSafe.titleFrame || '') ||
        prev.journeyTitle !== nextSafe.journeyTitle) {
      queueNameplateBuild(peer);
    }
    syncPeerCompanionPet(peer, { allowBuild: Boolean(peer.petAllowed) });
    return true;
  }

  function setPeerVehicleMods(id, vehicleId, vehicleMods) {
    const key = String(id || '').trim();
    const peer = peers.get(key);
    if (!peer || (vehicleMods !== null && typeof vehicleMods !== 'object')) return false;
    const modsObj = vehicleMods && typeof vehicleMods === 'object' ? vehicleMods : {};
    const vid = String(vehicleId || modsObj.vehicleId || peer.vehId || peer.desiredVehId || '').trim();
    if (!vid) return false;
    if (!peer.vehicleModsById) peer.vehicleModsById = {};
    peer.vehicleModsById[vid] = { ...modsObj };
    if (peer.vehicle && peer.vehId === vid && peer.vehicle.isRealModel) {
      applyPeerVehicleModsToInst(peer, vid, peer.vehicle, false);
    }
    if (Array.isArray(peer.parkedInstances)) {
      for (let i = 0; i < peer.parkedInstances.length; i++) {
        const p = peer.parkedInstances[i];
        if (p && p.id === vid && p.inst?.isRealModel) {
          applyPeerVehicleModsToInst(peer, vid, p.inst, Boolean((p.pf || 0) & PV_FLAG_ACCESSORY_OPEN));
        }
      }
    }
    return true;
  }

  return {
    group: rootGroup,
    ensurePeer,
    pushSnapshot,
    setRideHostId,
    getRideHostId: () => priorityHostId,
    setYachtHostId,
    getYachtHostId: () => yachtHostId,
    setParkedVehicles,
    setPeerRiding,
    setPeerWatercraft,
    setPeerHomeKey,
    getRemoteWatercraftPose,
    setPeerCosmetics,
    setPeerVehicleMods,
    getPeerVehicleSeatWorldTransform,
    updateProfile,
    triggerEmote,
    showChatBubble,
    getChatBubbleState(id) {
      const peer = peers.get(id);
      return {
        pendingCount: pendingChatBubbles.length,
        queuedAt: peer?.pendingChatAt || 0,
        visible: Boolean(peer?.chatBubble?.visible && peer.root.visible && peer.renderAllowed !== false),
      };
    },
    showInteractionBurst,
    setPeerBusking,
    showPeerTipEffect,
    triggerRemoteSparkler,
    setPeerBarDrink,
    syncActiveBarDrinks,
    triggerPeerBarToast,
    setPeerBarBanter,
    triggerPeerDjScratch,
    triggerPeerDjFistPump,
    setClubBeatState,
    spawnBarToastVfx,
    removePeer,
    syncPeerSet,
    setIndoorsHidden,
    isIndoorsHidden: () => indoorsHidden,
    getActiveHomeKey: () => activeLocalHomeKey,
    setQualityTier,
    getQualityTier,
    setWeatherState,
    setSightlineFilter,
    setRemoteSwimRippleHandler,
    applySightlineVisibilityNow,
    getSightlineHiddenStats: () => ({
      hiddenPeers: lastHiddenPeerCount,
      hiddenParkedVehicles: lastHiddenParkedCount,
      hiddenDrivenVehicles: lastHiddenDrivenCount,
    }),
    clear,
    update,
    getNearestPeer,
    getNearestBusker,
    getPeer,
    getPeers,
    isSeatTaken,
    // 只读已插值的位置。广场音乐无需创建全量人物、服装或载具快照。
    forEachOutdoorWalker(visit) {
      if(indoorsHidden)return;
      for(const p of peers.values()) {
        if(!p.homeKey&&!p.riding&&!p.wasSwimming&&!p.wc?.active&&!(p.desiredVehId??p.vehId))visit(p);
      }
    },
    getPeerCount: () => peers.size,
    getGracePoolCount: () => gracePool.size,
    getSmoothnessTelemetry,
    resetSmoothnessTelemetry,
    getNetSimConfig,
    setNetSimConfig,
    dispose,
  };
}
