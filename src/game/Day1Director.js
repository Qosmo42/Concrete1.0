import { ARCADE } from './arcade/ArcadePlan.js';
import { earningRoute } from './EarningRoutes.js';
import { rushParticipation } from './RushParticipation.js';
import * as THREE from 'three';
import { deliveryBuddyPosition, starterBikePad } from './ApartmentArrival.js';
import { BAYVIEW_GOAL } from '../map/transit/BayviewAccess.js';
import { createDay1JournalCard } from '../ui/Day1JournalCard.js';
import { createStreetAvatar, DEFAULT_LOOK } from '../player/StreetAvatar.js';
import { VEHICLE_CATALOG, isTwoWheelerVehicle, getVehicleDef } from '../player/VehicleRegistry.js';
import { SPEED_TRAP_SITES } from './StreetSpeedTraps.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 4 阶段持久化「柳州生活指南」与空间指引（Day1Director）
 *
 * 彻底零外卖/零出租车/零地标 NPC 寻人卡点，4 阶段持续引导玩家从初游柳州一路成长为龙城大亨：
 *   - 阶段 1/4 · 初来乍到（赚第一桶金）：下楼骑九号(+¥90) / 坐龙城云轨(+¥120) / 体验小游戏(+¥180) / 冲过 1 座测速门(+¥150)
 *   - 阶段 2/4 · 钱滚钱起步（开启资产增值）：进车库改装九号或买车(+¥180) / 冲过 3 座不同沿江测速门(+¥210) / 前往此刻全城热点(+¥180)
 *   - 阶段 3/4 · 柳州主理人（滚雪球致富）：买摆摊车或四轮车(+¥300) / 钓鱼图鉴收 3 种鱼(+¥240) / 体验私家游艇或无人机航拍(+¥270)
 *   - 阶段 4/4 · 龙城大亨（每日悬赏与身价冲刺）：常驻身价阶层进度 + 每日 3 条悬赏 + 下一台梦想座驾 + 一键导航此刻全城热点
 * - 持久化完全复用 `progressStore.getFirstOuting()` + `progressStore.setDay1State({ subFlags })`，100% 兼容历史存档
 * - 3D 空间指引严格 0 动态光源、全员 obstacle = false
 */

export const LIFE_GUIDE_STAGES = Object.freeze([
  Object.freeze({
    stage: 1,
    title: '初来乍到',
    subtitle: '赚第一桶金',
    items: Object.freeze([
      Object.freeze({
        key: 'rodeNinebot',
        title: '下楼骑九号兜风',
        rewardCoins: 90,
        targetType: 'delivery_pad',
        target: Object.freeze({ x: -53.4, y: -2.2, z: 361.4, name: '1802 楼下九号交付点' }),
      }),
      Object.freeze({
        key: 'rodeMonorail',
        title: '坐一次龙城云轨',
        rewardCoins: 120,
        targetType: 'monorail_station',
        target: BAYVIEW_GOAL,
      }),
      Object.freeze({
        key: 'playedFengqing',
        title: '体验一局小游戏',
        rewardCoins: 180,
        targetType: 'fengqing_fun',
        target: Object.freeze({ ...ARCADE.street, name: '万象城北门 · 龙城电玩城' }),
        hint: '到万象城北门进电玩城挑战投篮、套圈或对弈，也可在风情港钓鱼、玩水上冲冲冲',
      }),
      Object.freeze({
        key: 'passedSpeedTrap',
        title: '冲过 1 座沿江测速门',
        rewardCoins: 150,
        targetType: 'speed_trap',
        target: Object.freeze({ x: -136.0, y: -2.0, z: 434.2, name: '东门滨江起点测速门' }),
      }),
    ]),
  }),
  Object.freeze({
    stage: 2,
    title: '钱滚钱起步',
    subtitle: '开启资产增值',
    items: Object.freeze([
      Object.freeze({
        key: 'modOrBuy',
        title: '进车库改装九号或买车',
        rewardCoins: 180,
        targetType: 'garage_mod_or_buy',
        hint: '点击打开柳州车库，给九号改装外观/ECU 或购买第一台新车',
      }),
      Object.freeze({
        key: 'radarOrStamp',
        title: '冲过 3 座沿江测速门',
        rewardCoins: 210,
        targetType: 'nearest_speed_trap',
        target: Object.freeze({ x: -318.0, y: -2.0, z: 438.7, name: '风情港滨江大道测速门' }),
        hint: '点击自动指引最近的未冲过沿江测速门，累计冲过 3 座不同测速门即可达成',
      }),
      Object.freeze({
        key: 'hotspotVisit',
        title: '前往此刻全城热点打卡',
        rewardCoins: 180,
        targetType: 'city_pulse_hotspot',
        target: Object.freeze({ x: -460.0, y: -2.2, z: 444.0, name: '此刻全城热点' }),
      }),
    ]),
  }),
  Object.freeze({
    stage: 3,
    title: '柳州主理人',
    subtitle: '滚雪球致富',
    items: Object.freeze([
      Object.freeze({
        key: 'buyFourOrStall',
        title: '买摆摊车或四轮车',
        rewardCoins: 300,
        targetType: 'garage_stall_or_car',
        hint: '点击打开车库购入夜宵车/花铺/四轮座驾，停稳下车车旁按 G 开摊自动生钱',
      }),
      Object.freeze({
        key: 'fish3',
        title: '钓鱼收集 3 种鱼获',
        rewardCoins: 240,
        targetType: 'fishing_club',
        target: Object.freeze({ x: -444.5, y: -2.0, z: 518.0, name: '龙城大钓场' }),
      }),
      Object.freeze({
        key: 'radar3',
        title: '体验私家游艇或无人机航拍',
        rewardCoins: 270,
        targetType: 'watercraft_or_drone',
        target: Object.freeze({ x: -418.0, y: -2.18, z: 536.0, name: '风情港私家游艇码头' }),
        hint: '点击前往风情港游艇码头解锁水上载具/跑水上竞速，或在空中起飞无人机航拍',
      }),
    ]),
  }),
  Object.freeze({
    stage: 4,
    title: '龙城大亨',
    subtitle: '每日悬赏与身价冲刺',
    items: Object.freeze([]),
  }),
]);

export const FIRST_OUTING_ITEMS = LIFE_GUIDE_STAGES[0].items;
// 兼容旧导出名
export const DAY1_STEPS = FIRST_OUTING_ITEMS;

const FIRST_OUTING_NATIVE_KEYS = new Set(['rodeNinebot', 'rodeMonorail', 'playedFengqing']);
const ALL_GUIDE_ITEMS = LIFE_GUIDE_STAGES.flatMap((s) => s.items);
const GUIDE_ITEM_BY_KEY = new Map(ALL_GUIDE_ITEMS.map((it) => [it.key, it]));
const STALL_VEHICLE_IDS = new Set(['nightvan', 'flowertruck', 'yepcamp']);

const DELIVERY_WAVE_EMOTE_DEF = Object.freeze({
  face: 'happy',
  bubble: null,
  props: null,
  pose(t) {
    const wave = Math.sin(t * 7.2);
    return {
      armR: [-2.5, 0, -0.34 - wave * 0.34],
      elbowR: [-0.32 + wave * 0.22, 0, 0],
      armL: [0.12, 0, 0.16],
      head: [-0.04, Math.sin(t * 3.2) * 0.08, 0.05 * wave],
    };
  },
});

const DELIVERY_BUDDY_LOOK = Object.freeze({
  ...DEFAULT_LOOK,
  gender: 'male',
  hairStyle: 'cap_back',
  bottomStyle: 'cargo',
  cap: 0x14181f,
  capBrim: 0xccf73a,
  capLogo: 0xccf73a,
  hoodie: 0xffffff,
  hoodieTrim: 0xe6ebf2,
  vest: 0x14181f,
  vestTrim: 0xccf73a,
  pants: 0x262d38,
  pantsPocket: 0x1a2029,
  shoe: 0xffffff,
  shoeAccent: 0xccf73a,
});

const DEDUPE_MS = 50;
const DELIVERY_TRIGGER_RADIUS = 6.0;
const WAYFINDER_MIN_DIST = 12.0;
const HOTSPOT_ARRIVE_RADIUS = 68.0;

function nowMs() {
  return Date.now();
}

function dist2D(ax, az, bx, bz) {
  return Math.hypot((Number(ax) || 0) - (Number(bx) || 0), (Number(az) || 0) - (Number(bz) || 0));
}

function toVec3Coords(arrOrObj, fallback) {
  if (Array.isArray(arrOrObj) && arrOrObj.length >= 3) {
    const x = Number(arrOrObj[0]);
    const y = Number(arrOrObj[1]);
    const z = Number(arrOrObj[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return { x, y, z };
    }
  } else if (arrOrObj && typeof arrOrObj === 'object') {
    const x = Number(arrOrObj.x);
    const y = Number(arrOrObj.y);
    const z = Number(arrOrObj.z);
    if (Number.isFinite(x) && Number.isFinite(z)) {
      return { x, y: Number.isFinite(y) ? y : fallback.y, z };
    }
  }
  return { x: fallback.x, y: fallback.y, z: fallback.z };
}

function markPassThrough(root, reason = 'day1 spatial guide') {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.obstacle = false; // collision-allow-passthrough: day1 spatial guide / delivery npc
      o.userData.skipAnimeOutline = true;
      o.userData.day1Tag = reason;
    }
  });
}

// ---------- 内置 3D 空间指引系统（目标呼吸光环 + 交付圈与小哥 + 室外悬浮箭头，严格 0 动态光源） ----------
function createDay1SpatialGuide({ scene, materials }) {
  const root = new THREE.Group();
  root.name = 'Day1SpatialGuide';
  if (scene) scene.add(root);

  const ownedGeos = [];
  const ownedMats = [];
  const trackGeo = (g) => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = (m) => {
    ownedMats.push(m);
    return m;
  };

  // 1. 可复用目的地 3D 呼吸光环 + 悬浮棱钻箭头
  const targetHaloGroup = new THREE.Group();
  targetHaloGroup.name = 'Day1TargetHalo';
  targetHaloGroup.visible = false;

  const outerRingGeo = trackGeo(new THREE.RingGeometry(0.82, 1.12, 28));
  outerRingGeo.rotateX(-Math.PI * 0.5);
  const innerRingGeo = trackGeo(new THREE.RingGeometry(0.32, 0.66, 24));
  innerRingGeo.rotateX(-Math.PI * 0.5);
  const curtainGeo = trackGeo(new THREE.CylinderGeometry(0.86, 0.98, 1.35, 20, 1, true));
  curtainGeo.translate(0, 0.675, 0);
  const coneGeo = trackGeo(new THREE.ConeGeometry(0.24, 0.42, 6));
  coneGeo.rotateX(Math.PI);
  const gemGeo = trackGeo(new THREE.OctahedronGeometry(0.18, 0));

  const limeRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const softDiscMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xeaff96,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const curtainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const markerSolidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
    })
  );
  const markerAccentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    })
  );

  const outerRing = new THREE.Mesh(outerRingGeo, limeRingMat);
  outerRing.position.y = 0.04;
  const innerRing = new THREE.Mesh(innerRingGeo, softDiscMat);
  innerRing.position.y = 0.03;
  const curtain = new THREE.Mesh(curtainGeo, curtainMat);
  curtain.position.y = 0.02;

  const bobArrow = new THREE.Group();
  bobArrow.position.y = 1.65;
  const arrowTip = new THREE.Mesh(coneGeo, markerSolidMat);
  const arrowGem = new THREE.Mesh(gemGeo, markerAccentMat);
  arrowGem.position.y = 0.32;
  bobArrow.add(arrowTip, arrowGem);

  targetHaloGroup.add(outerRing, innerRing, curtain, bobArrow);
  markPassThrough(targetHaloGroup, 'target-halo');
  root.add(targetHaloGroup);

  // 2. 九号门厅发光交付圈 + 1.5s 贴地脉冲 + 招手交付小哥 NPC（阿龙）
  const deliveryGroup = new THREE.Group();
  deliveryGroup.name = 'Day1NinebotDeliveryCeremony';
  deliveryGroup.visible = false;

  const delivOuterGeo = trackGeo(new THREE.RingGeometry(1.33, 1.418, 48));
  delivOuterGeo.rotateX(-Math.PI * 0.5);
  const delivInnerGeo = trackGeo(new THREE.RingGeometry(0, 2.52, 36, 6));
  delivInnerGeo.rotateX(-Math.PI * 0.5);
  const pad = delivInnerGeo.getAttribute('position'), lightLevels = [];
  for (let i = 0; i < pad.count; i++) {
    const r = Math.hypot(pad.getX(i), pad.getZ(i));
    const level = (1 - THREE.MathUtils.smoothstep(r, .3, 2.52)) * (.41 + .59 * Math.min(1, r));
    lightLevels.push(level, level, level);
  }
  delivInnerGeo.setAttribute('color', new THREE.Float32BufferAttribute(lightLevels, 3));
  const delivPadMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0xffda92, vertexColors: true, transparent: true, opacity: .28,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  // 近处只留轮胎边缘的渐隐光，远处逐渐升高以便从街上认出停车位。
  const spotlightBeamGeo = trackGeo(new THREE.CylinderGeometry(1.21, 1.39, 1, 40, 1, true));
  spotlightBeamGeo.translate(0, 0.50, 0);
  const beamPositions = spotlightBeamGeo.getAttribute('position');
  const fade = [];
  for (let i = 0; i < beamPositions.count; i++) {
    const level = 1 - beamPositions.getY(i);
    fade.push(level, level, level);
  }
  spotlightBeamGeo.setAttribute('color', new THREE.Float32BufferAttribute(fade, 3));

  const delivRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const delivBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdfff6b,
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const delivPadGroup = new THREE.Group();
  const delivOuter = new THREE.Mesh(delivOuterGeo, delivRingMat);
  delivOuter.position.y = 0.05;
  const delivInner = new THREE.Mesh(delivInnerGeo, delivPadMat);
  delivInner.position.y = 0.04;
  const delivBeam = new THREE.Mesh(spotlightBeamGeo, delivBeamMat);
  delivBeam.position.y = 0.03;
  delivPadGroup.add(delivOuter, delivInner, delivBeam);
  markPassThrough(delivPadGroup, 'delivery-pad');
  deliveryGroup.add(delivPadGroup);

  const buddyHolder = new THREE.Group();
  buddyHolder.name = 'Day1DeliveryBuddy_ALong';
  const buddyAvatar = createStreetAvatar(DELIVERY_BUDDY_LOOK, { materials, lod: 0 });
  markPassThrough(buddyAvatar, 'delivery-buddy-npc');
  const buddyMarker = new THREE.Mesh(gemGeo, markerSolidMat);
  buddyMarker.position.y = 2.22;
  markPassThrough(buddyMarker, 'delivery-buddy-marker');
  buddyHolder.add(buddyAvatar, buddyMarker);
  deliveryGroup.add(buddyHolder);
  root.add(deliveryGroup);

  // 3. 室外双层清晰指引：脚下贴地罗盘+双流动V箭头 + 前方实时距离牌（指向 +Z，0 动态光源）
  const wayfinderGroup = new THREE.Group();
  wayfinderGroup.name = 'Day1WayfinderArrow';
  wayfinderGroup.visible = false;
  wayfinderGroup.userData.skipPlanarReflection = true;

  const groundGuideGroup = new THREE.Group();
  groundGuideGroup.name = 'Day1GroundCompass';

  const groundRingGeo = trackGeo(new THREE.RingGeometry(0.84, 0.94, 36));
  groundRingGeo.rotateX(-Math.PI * 0.5);
  const groundRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x14181f,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const groundRingMesh = new THREE.Mesh(groundRingGeo, groundRingMat);
  groundRingMesh.position.y = 0.065;
  groundRingMesh.renderOrder = 4;

  const groundArcGeo = trackGeo(new THREE.RingGeometry(0.84, 0.96, 20, 1, -Math.PI * 0.5 - 0.56, 1.12));
  groundArcGeo.rotateX(-Math.PI * 0.5);
  const groundArcMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const groundArcMesh = new THREE.Mesh(groundArcGeo, groundArcMat);
  groundArcMesh.position.y = 0.075;
  groundArcMesh.renderOrder = 5;

  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 0.44);
  chevShape.lineTo(0.46, -0.06);
  chevShape.lineTo(0.32, -0.22);
  chevShape.lineTo(0, 0.13);
  chevShape.lineTo(-0.32, -0.22);
  chevShape.lineTo(-0.46, -0.06);
  chevShape.closePath();

  const groundChevGeo = trackGeo(new THREE.ShapeGeometry(chevShape));
  groundChevGeo.rotateX(Math.PI * 0.5);

  const groundInkMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x14181f,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const groundLimeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xccf73a,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  const groundPulseMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xeaff8c,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );

  const mainGroundChevGroup = new THREE.Group();
  const mainChevInk = new THREE.Mesh(groundChevGeo, groundInkMat);
  mainChevInk.position.y = 0.078;
  mainChevInk.scale.set(1.14, 1, 1.14);
  mainChevInk.renderOrder = 5;
  const mainChevFill = new THREE.Mesh(groundChevGeo, groundLimeMat);
  mainChevFill.position.y = 0.088;
  mainChevFill.renderOrder = 6;
  mainGroundChevGroup.add(mainChevInk, mainChevFill);
  mainGroundChevGroup.position.set(0, 0, 1.24);

  const leadGroundChev = new THREE.Mesh(groundChevGeo, groundPulseMat);
  leadGroundChev.position.set(0, 0.084, 1.72);
  leadGroundChev.scale.set(0.76, 1, 0.76);
  leadGroundChev.renderOrder = 6;

  groundGuideGroup.add(groundRingMesh, groundArcMesh, mainGroundChevGroup, leadGroundChev);

  const dartPivot = new THREE.Group();
  dartPivot.name = 'Day1OrbitalDart';

  let distCanvas = null;
  let distCtx = null;
  let distTex = null;
  let distSprite = null;
  let lastDistText = '';
  if (typeof document !== 'undefined') {
    distCanvas = document.createElement('canvas');
    distCanvas.width = 256;
    distCanvas.height = 68;
    distCtx = distCanvas.getContext('2d');
    distTex = new THREE.CanvasTexture(distCanvas);
    distTex.colorSpace = THREE.SRGBColorSpace;
    const distMat = trackMat(
      new THREE.SpriteMaterial({
        map: distTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      })
    );
    distSprite = new THREE.Sprite(distMat);
    distSprite.name = 'Day1WayfinderDistTag';
    distSprite.scale.set(1.12, 0.30, 1);
    distSprite.position.set(0, 0, 0);
    distSprite.renderOrder = 10;
    distSprite.userData.skipAnimeOutline = true;
    distSprite.userData.skipPlanarReflection = true;
    dartPivot.add(distSprite);
  }

  function updateDistanceTag(label, meters) {
    if (!distCtx || !distCanvas || !distTex) return;
    const rounded = Math.max(0, Math.round(meters));
    const distStr = rounded >= 1000 ? `${(rounded / 1000).toFixed(1)}km` : `${rounded}m`;
    const shortLbl = String(label || '').trim().slice(0, 5);
    const fullStr = shortLbl ? `${shortLbl} · ${distStr}` : distStr;
    if (fullStr === lastDistText) return;
    lastDistText = fullStr;

    const w = distCanvas.width;
    const h = distCanvas.height;
    distCtx.clearRect(0, 0, w, h);
    distCtx.font = '800 24px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
    const textW = Math.min(224, Math.max(84, distCtx.measureText(fullStr).width + 38));
    const px = (w - textW) * 0.5;
    const py = 10;
    const ph = 46;
    const r = 23;

    distCtx.beginPath();
    distCtx.moveTo(px + r, py);
    distCtx.arcTo(px + textW, py, px + textW, py + ph, r);
    distCtx.arcTo(px + textW, py + ph, px, py + ph, r);
    distCtx.arcTo(px, py + ph, px, py, r);
    distCtx.arcTo(px, py, px + textW, py, r);
    distCtx.closePath();
    distCtx.fillStyle = 'rgba(20, 24, 31, 0.88)';
    distCtx.fill();
    distCtx.lineWidth = 3;
    distCtx.strokeStyle = '#ccf73a';
    distCtx.stroke();

    distCtx.fillStyle = '#ccf73a';
    distCtx.textAlign = 'center';
    distCtx.textBaseline = 'middle';
    distCtx.fillText(fullStr, w * 0.5, py + ph * 0.5 + 1, textW - 22);
    distTex.needsUpdate = true;
  }

  wayfinderGroup.add(groundGuideGroup, dartPivot);
  markPassThrough(wayfinderGroup, 'wayfinder-arrow');
  root.add(wayfinderGroup);

  let animTime = 0;
  let buddyLod = 0;

  function updateVisuals({
    dt,
    showTargetHalo,
    targetPos,
    showDelivery,
    deliveryPadPos,
    deliveryYaw,
    spotlightPulseT,
    showWayfinder,
    playerPos,
    playerMode,
    wayfinderTarget,
  }) {
    animTime += dt;

    targetHaloGroup.visible = Boolean(showTargetHalo && targetPos);
    if (targetHaloGroup.visible) {
      targetHaloGroup.position.set(targetPos.x, targetPos.y, targetPos.z);
      const breath = 1 + Math.sin(animTime * 3.0) * 0.09;
      targetHaloGroup.scale.set(1.15, 1.15, 1.15);
      outerRing.scale.set(breath, 1, breath);
      innerRing.rotation.y = animTime * 1.1;
      curtainMat.opacity = 0.16 + Math.sin(animTime * 3.0) * 0.06;
      bobArrow.position.y = 1.95 + Math.sin(animTime * 3.4) * 0.14;
      bobArrow.rotation.y = animTime * 1.85;
    }

    const distBuddy =
      playerPos && deliveryPadPos ? dist2D(playerPos.x, playerPos.z, deliveryPadPos.x, deliveryPadPos.z) : 999;
    deliveryGroup.visible = Boolean(showDelivery && deliveryPadPos && distBuddy <= 90);
    if (deliveryGroup.visible) {
      delivPadGroup.position.set(deliveryPadPos.x, deliveryPadPos.y, deliveryPadPos.z);
      const pulseBoost = Math.max(0, Math.min(1, Number(spotlightPulseT) || 0));
      const wave = Math.sin(animTime * 3.2);
      const far = THREE.MathUtils.smoothstep(distBuddy, 7, 28);
      const padScale = 1 + wave * 0.037 + pulseBoost * 0.12;
      delivOuter.scale.set(padScale, 1, padScale);
      delivInner.scale.setScalar(1 + wave * 0.019);
      delivBeam.scale.set(padScale, 0.21 + 0.34 * pulseBoost + far * 3.65, padScale);
      delivBeamMat.opacity = 0.17 + pulseBoost * 0.24 + wave * 0.035;
      delivRingMat.opacity = 0.7 + pulseBoost * 0.23;

      const { x: bx, z: bz } = deliveryBuddyPosition(deliveryPadPos, Number(deliveryYaw) || 0, buddyHolder.position);
      buddyHolder.position.y = deliveryPadPos.y;

      const wantLod = distBuddy > 35 ? 1 : 0;
      if (wantLod !== buddyLod) {
        buddyLod = wantLod;
        buddyAvatar.setLod?.(wantLod);
      }
      if (playerPos) {
        buddyHolder.rotation.y = Math.atan2(playerPos.x - bx, playerPos.z - bz);
      }
      buddyMarker.position.y = 2.2 + Math.sin(animTime * 3.5) * 0.1;
      buddyMarker.rotation.y = animTime * 2.1;

      buddyAvatar.userData?.animate?.(dt, {
        speed: 0,
        grounded: true,
        contactShadow: true,
        emote: distBuddy <= 18 ? { def: DELIVERY_WAVE_EMOTE_DEF, t: animTime, w: 0.95 } : null,
        face: 'happy',
      });
    }

    wayfinderGroup.visible = Boolean(showWayfinder && playerPos && wayfinderTarget);
    if (wayfinderGroup.visible) {
      const dx = wayfinderTarget.x - playerPos.x;
      const dz = wayfinderTarget.z - playerPos.z;
      const len = Math.hypot(dx, dz) || 1;
      const dirX = dx / len;
      const dirZ = dz / len;

      wayfinderGroup.position.set(playerPos.x, playerPos.y, playerPos.z);
      wayfinderGroup.rotation.set(0, Math.atan2(dirX, dirZ), 0);

      const gScale = playerMode === 'drive' ? 2.15 : playerMode === 'ride' ? 1.32 : 1.0;
      groundGuideGroup.scale.set(gScale, 1, gScale);
      const pulsePhase = (animTime * 1.45) % 1;
      const mainKick = Math.sin(animTime * 4.2) * 0.07;
      mainGroundChevGroup.position.z = 1.24 + mainKick;
      leadGroundChev.position.z = 1.56 + pulsePhase * 0.68;
      const leadFade = Math.sin(pulsePhase * Math.PI);
      groundPulseMat.opacity = 0.88 * leadFade;
      const leadScale = 0.72 + pulsePhase * 0.16;
      leadGroundChev.scale.set(leadScale, 1, leadScale);

      const dartZ = playerMode === 'drive' ? 3.05 : playerMode === 'ride' ? 1.98 : 1.56;
      const dartY = playerMode === 'drive' ? 1.32 : playerMode === 'ride' ? 0.96 : 0.68;
      const bob = Math.sin(animTime * 3.8) * 0.045;
      dartPivot.position.set(0, dartY + bob, dartZ + mainKick * 0.6);

      updateDistanceTag(wayfinderTarget.label || '', len);
    }
  }

  function dispose() {
    buddyAvatar.dispose?.();
    if (distTex) {
      distTex.dispose();
      distTex = null;
    }
    for (const g of ownedGeos) g.dispose?.();
    for (const m of ownedMats) m.dispose?.();
    ownedGeos.length = 0;
    ownedMats.length = 0;
    if (root.parent) root.parent.remove(root);
  }

  return {
    root,
    targetHaloGroup,
    deliveryGroup,
    wayfinderGroup,
    buddyHolder,
    updateVisuals,
    dispose,
  };
}

function buildFallbackNetWorth(progressStore) {
  const profile = progressStore?.getProfile?.() || {};
  const coins = Math.max(0, Math.round(Number(progressStore?.getCoins?.() ?? profile.coins) || 0));
  const unlocked = Array.isArray(profile.unlockedVehicles) ? profile.unlockedVehicles : ['ninebot'];
  let garageValue = 0;
  for (const id of unlocked) {
    garageValue += Math.max(0, Number(getVehicleDef(id)?.price) || 0);
  }
  const inv = profile.inventory && typeof profile.inventory === 'object' ? profile.inventory : {};
  let decorValue = 0;
  for (const [k, cnt] of Object.entries(inv)) {
    if ((k.startsWith('decor_') || k.startsWith('trophy_')) && Number(cnt) > 0) {
      decorValue += 120 * Math.floor(Number(cnt));
    }
  }
  const totalNetWorth = coins + garageValue + decorValue;
  const level = Math.max(1, Math.floor(Number(profile.level) || 1));
  const earningsMult =
    Number(progressStore?.getEarningsMultiplier?.()) ||
    Number((1 + Math.min(0.45, Math.max(0, (level - 1) * 0.03))).toFixed(2));

  const tiers = [
    { min: 0, title: '柳州新市民', nextName: '街头主理人', nextTarget: 3000 },
    { min: 3000, title: '街头主理人', nextName: '龙城合伙人', nextTarget: 12000 },
    { min: 12000, title: '龙城合伙人', nextName: '百里柳江大亨', nextTarget: 35000 },
    { min: 35000, title: '百里柳江大亨', nextName: '龙城首席资本家', nextTarget: 80000 },
    { min: 80000, title: '龙城首席资本家', nextName: '', nextTarget: 80000 },
  ];
  let cur = tiers[0];
  for (const t of tiers) {
    if (totalNetWorth >= t.min) cur = t;
  }
  const nextTierPct = cur.nextName
    ? Math.max(0, Math.min(100, Math.round(((totalNetWorth - cur.min) / Math.max(1, cur.nextTarget - cur.min)) * 100)))
    : 100;

  return {
    coins,
    garageValue,
    decorValue,
    totalNetWorth,
    level,
    xp: Math.max(0, Math.floor(Number(profile.xp) || 0)),
    earningsMult,
    tierTitle: cur.title,
    tierBadge: cur.title,
    nextTierName: cur.nextName,
    nextTierTarget: cur.nextTarget,
    nextTierPct,
  };
}

const SORTED_PRICED_VEHICLES = Object.freeze(
  [...VEHICLE_CATALOG]
    .filter((v) => v && Number(v.price) > 0)
    .sort((a, b) => Number(a.price) - Number(b.price))
);

function findNextDreamCar(progressStore) {
  const unlockedList =
    typeof progressStore?.getOwnedVehicleIds === 'function'
      ? progressStore.getOwnedVehicleIds()
      : progressStore?.getProfile?.()?.unlockedVehicles || ['ninebot'];
  const unlockedSet = new Set(Array.isArray(unlockedList) ? unlockedList : ['ninebot']);
  const coins = Math.max(0, Math.round(Number(progressStore?.getCoins?.()) || 0));
  let next = null;
  for (let i = 0; i < SORTED_PRICED_VEHICLES.length; i++) {
    const v = SORTED_PRICED_VEHICLES[i];
    if (!unlockedSet.has(v.id)) {
      next = v;
      break;
    }
  }
  if (!next) return null;
  const price = Math.max(1, Math.round(Number(next.price) || 0));
  const shortName = String(next.name || next.id).split('·').pop().trim();
  return {
    id: next.id,
    name: next.name,
    shortName: shortName || next.name,
    price,
    coins,
    canAfford: coins >= price,
    pct: Math.max(0, Math.min(100, Math.round((coins / price) * 100))),
    earnTag: next.earnTag || '',
    stallIncomePerMin: Number(next.stallIncomePerMin) || 0,
  };
}

export function createDay1Director({
  engine = null,
  scene = null,
  apt = null,
  indoorManager = null,
  collision = null,
  mapCtx = null,
  progressStore = null,
  player = null,
  roadNav = null,
  hud = null,
  sound = null,
  speedTraps = null,
  opsManager = null,
  monorail = null,
  riverRush = null,
  fishing = null,
  ringToss = null,
  streetGames = null,
  cityPulse: initialCityPulse = null,
  stallBusiness = null,
  onNinebotModsChange = null,
  onOpenGarage = null,
} = {}) {
  let activeCityPulse = initialCityPulse;
  let disposed = false;
  let visible = true;
  let deliveryCeremonyPlayed = false;
  let deliverySpotlightTimer = 0;
  let activeGuideKey = '';
  let navBeacon = null; // { x, y, z, label, outingKey? }
  const rushProgress=rushParticipation(notifyRiverRushRun,()=>recordDailyBounty('water_race',1));
  let windowPan = null;
  let uiTickAcc = 0;

  const lastEventAt = Object.create(null);
  function allowEvent(key, windowMs = DEDUPE_MS) {
    const t = nowMs();
    const prev = lastEventAt[key];
    if (Number.isFinite(prev) && t - prev < windowMs) return false;
    lastEventAt[key] = t;
    return true;
  }

  const localFlags = Object.create(null);
  let localDismissed = false;

  function readGuideState() {
    const outing = progressStore?.getFirstOuting?.() || {};
    const d1 = progressStore?.getDay1State?.() || {};
    const sub = d1.subFlags && typeof d1.subFlags === 'object' ? d1.subFlags : {};
    const flags = {
      rodeNinebot: Boolean(outing.rodeNinebot || sub.rodeNinebot || localFlags.rodeNinebot),
      rodeMonorail: Boolean(outing.rodeMonorail || sub.rodeMonorail || localFlags.rodeMonorail),
      playedFengqing: Boolean(outing.playedFengqing || sub.playedFengqing || localFlags.playedFengqing),
      passedSpeedTrap: Boolean(sub.passedSpeedTrap || localFlags.passedSpeedTrap),
      modOrBuy: Boolean(sub.modOrBuy || localFlags.modOrBuy),
      radarOrStamp: Boolean(sub.radarOrStamp || localFlags.radarOrStamp),
      hotspotVisit: Boolean(sub.hotspotVisit || localFlags.hotspotVisit),
      buyFourOrStall: Boolean(sub.buyFourOrStall || localFlags.buyFourOrStall),
      fish3: Boolean(sub.fish3 || localFlags.fish3),
      radar3: Boolean(sub.radar3 || localFlags.radar3),
    };
    const dismissed = Boolean(outing.dismissed || d1.dismissed || localDismissed);
    return { flags, dismissed, outing };
  }

  function computeActiveStageIndex(flags) {
    for (let i = 0; i < 3; i++) {
      const st = LIFE_GUIDE_STAGES[i];
      const allDone = st.items.every((it) => Boolean(flags[it.key]));
      if (!allDone) return st.stage;
    }
    return 4;
  }

  function sampleOutdoorY(x, z, fallbackY = -2.2) {
    if (collision && typeof collision.sampleWalkableY === 'function') {
      const s = collision.sampleWalkableY(x, z, null, { stepUp: 1.5 });
      if (s && Number.isFinite(s.y) && !s.inWaterBlocked) return s.y;
    }
    const ctx = mapCtx || engine?.mapCtx || null;
    if (ctx && typeof ctx.sampleHeight === 'function') {
      const h = ctx.sampleHeight(x, z);
      if (Number.isFinite(h)) return h;
    }
    if (Array.isArray(apt?.lobbySpawnPos) && Number.isFinite(Number(apt.lobbySpawnPos[1]))) {
      return Number(apt.lobbySpawnPos[1]);
    }
    return fallbackY;
  }

  function getDeliveryPadAnchor() {
    const bs = player?.bikeState;
    if (bs && bs.deployed && Number.isFinite(bs.x) && Number.isFinite(bs.z)) {
      return {
        x: bs.x,
        y: Number.isFinite(bs.y) ? bs.y : sampleOutdoorY(bs.x, bs.z, -2.2),
        z: bs.z,
        yaw: Number.isFinite(bs.heading) ? bs.heading : 0,
      };
    }
    const lobby = toVec3Coords(apt?.lobbySpawnPos, { x: -56, y: -2.2, z: 358.2 });
    const lobbyYaw = Number.isFinite(Number(apt?.lobbySpawnYaw)) ? Number(apt.lobbySpawnYaw) : 0;
    const pad = starterBikePad([lobby.x, lobby.y, lobby.z], lobbyYaw);
    pad.y = sampleOutdoorY(pad.x, pad.z, lobby.y);
    return pad;
  }

  function isPlayerRidingMonorail() {
    const ms = monorail?.getState?.();
    return Boolean(ms && (ms.state === 'riding-walk' || ms.state === 'riding-seat'));
  }

  function setNavigationBeacon(x, y, z, label = '目的地', outingKey = '') {
    const nx = Number(x);
    const nz = Number(z);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) return null;
    const ny = Number.isFinite(Number(y)) ? Number(y) : sampleOutdoorY(nx, nz, -2.2);
    navBeacon = {
      x: nx,
      y: ny,
      z: nz,
      label: String(label || '目的地').trim() || '目的地',
      outingKey: String(outingKey || ''),
    };
    activeGuideKey = navBeacon.outingKey;
    renderCard();
    return { x: navBeacon.x, y: navBeacon.y, z: navBeacon.z, label: navBeacon.label };
  }

  function clearNavigationBeacon() {
    const had = Boolean(navBeacon);
    navBeacon = null;
    activeGuideKey = '';
    renderCard();
    return had;
  }

  function getNavigationBeacon() {
    return navBeacon
      ? { x: navBeacon.x, y: navBeacon.y, z: navBeacon.z, label: navBeacon.label }
      : null;
  }

  function findNearestUnvisitedSpeedTrapTarget() {
    const bests = progressStore?.getSpeedTrapBests?.() || {};
    const pPos = player?.position || { x: -53, z: 361 };
    const px = Number.isFinite(Number(pPos.x)) ? Number(pPos.x) : -53;
    const pz = Number.isFinite(Number(pPos.z)) ? Number(pPos.z) : 361;
    const sites = Array.isArray(SPEED_TRAP_SITES) ? SPEED_TRAP_SITES : [];
    let bestUnvisited = null;
    let bestUnvisitedDist = Infinity;
    let bestAny = null;
    let bestAnyDist = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const s = sites[i];
      if (!s || !Number.isFinite(Number(s.x)) || !Number.isFinite(Number(s.z))) continue;
      const d = dist2D(px, pz, s.x, s.z);
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAny = s;
      }
      if (!bests[s.id] && d < bestUnvisitedDist) {
        bestUnvisitedDist = d;
        bestUnvisited = s;
      }
    }
    const chosen = bestUnvisited || bestAny;
    if (!chosen) return null;
    return {
      x: chosen.x,
      y: sampleOutdoorY(chosen.x, chosen.z, Number.isFinite(chosen.refY) ? chosen.refY : -2.0),
      z: chosen.z,
      name: chosen.name || '沿江测速门',
    };
  }

  function resolveItemTarget(item) {
    if (!item) return null;
    if (item.targetType === 'fishing_club') {
      const entrance = fishing?.getClubEntrancePos?.() || fishing?.clubInfo?.entrancePos;
      if (Number.isFinite(entrance?.x) && Number.isFinite(entrance?.z)) {
        return { ...entrance, name: item.target.name };
      }
    }
    if (item.targetType === 'delivery_pad') {
      const pad = getDeliveryPadAnchor();
      return { x: pad.x, y: pad.y, z: pad.z, name: item.target.name };
    }
    if (item.targetType === 'monorail_station') {
      const elevPos = monorail?.stations?.stationsMeta?.[0]?.elevatorGroundPos;
      const p = toVec3Coords(elevPos, item.target);
      return {
        x: p.x,
        y: Number.isFinite(elevPos?.y) ? elevPos.y : sampleOutdoorY(p.x, p.z, p.y),
        z: p.z,
        name: item.target.name,
      };
    }
    if (item.targetType === 'nearest_speed_trap') {
      const trap = findNearestUnvisitedSpeedTrapTarget();
      if (trap) return trap;
    }
    if (item.targetType === 'city_pulse_hotspot') {
      const pulse = activeCityPulse?.getCurrentPulse?.() || null;
      if (pulse && Number.isFinite(Number(pulse.x)) && Number.isFinite(Number(pulse.z))) {
        return {
          x: Number(pulse.x),
          y: Number.isFinite(Number(pulse.y)) ? Number(pulse.y) : sampleOutdoorY(pulse.x, pulse.z, -2.2),
          z: Number(pulse.z),
          name: `${pulse.area} · 全城热点`,
        };
      }
    }
    if (item.target) {
      return {
        x: item.target.x,
        y: sampleOutdoorY(item.target.x, item.target.z, item.target.y),
        z: item.target.z,
        name: item.target.name,
      };
    }
    return null;
  }

  function guideToTarget(tgt, guideKey) {
    if (!tgt) return;
    setNavigationBeacon(tgt.x, tgt.y, tgt.z, tgt.name, guideKey);
    if (hud && typeof hud.setWaypoint === 'function') {
      hud.setWaypoint({ x: tgt.x, z: tgt.z, name: tgt.name });
    } else {
      roadNav?.setDestination?.({
        x: tgt.x,
        z: tgt.z,
        name: tgt.name,
        colorHex: 0xccf73a,
        mode: 'waypoint',
      });
    }
    hud?.toast?.(`已开启指引 · ${tgt.name}`, 2200);
  }

  function handleSelectGuideItem(item) {
    if (!item) return;

    if (item.targetType === 'garage_mod_or_buy') {
      if (typeof onOpenGarage === 'function') {
        onOpenGarage('ninebot');
        hud?.toast?.('改装九号外观/ECU 或购入新车即可完成本项', 2600);
      } else {
        card.showSubtitle('按 [U] 打开柳州车库：给九号装 ECU(¥380) 冲 74km/h，或提你的第一台新车！', 4600, '车库指引');
        hud?.toast?.('按 U 打开车库：改装九号或购入新车即可完成本项', 2600);
      }
      return;
    }
    if (item.targetType === 'garage_stall_or_car') {
      if (typeof onOpenGarage === 'function') {
        onOpenGarage('nightvan');
        hud?.toast?.('购入摆摊车或四轮车即可完成（停稳下车车旁开摊自动生钱）', 2800);
      } else {
        card.showSubtitle('按 [U] 打开车库提夜宵车(¥2,400)/花铺(¥3,000)/四轮车，停稳按 [E] 下车、车旁按 [G] 开摊产币！', 4800, '钱滚钱指引');
        hud?.toast?.('按 U 购买摆摊车或四轮车（停稳下车按 G 开摊自动生钱）', 2800);
      }
      return;
    }

    if (activeGuideKey === item.key && navBeacon) {
      clearNavigationBeacon();
      hud?.setWaypoint?.(null);
      roadNav?.clearDestination?.();
      hud?.toast?.('已取消指引', 1600);
      return;
    }

    const tgt = resolveItemTarget(item);
    if (!tgt) return;
    guideToTarget(tgt, item.key);
  }

  function selectIncomeRoute() {
    const van = getVehicleDef('nightvan');
    if (progressStore?.getCoins?.() >= van.price) {
      handleSelectGuideItem(GUIDE_ITEM_BY_KEY.get('buyFourOrStall'));
      return;
    }
    // 每日有限额，玩家可选择回收、收藏或放流。
    const item = GUIDE_ITEM_BY_KEY.get('fish3');
    handleSelectGuideItem({ ...item, key: 'earnAtPier', target: { ...item.target, name: '龙城大钓场 · 单尾挑战' } });
  }

  function handleSelectTycoonHotspot() {
    if (activeGuideKey === 'tycoon_hotspot' && navBeacon) {
      clearNavigationBeacon();
      hud?.setWaypoint?.(null);
      roadNav?.clearDestination?.();
      hud?.toast?.('已取消热点指引', 1600);
      return;
    }
    const pulse = activeCityPulse?.getCurrentPulse?.() || null;
    const tgt =
      pulse && Number.isFinite(Number(pulse.x)) && Number.isFinite(Number(pulse.z))
        ? {
            x: Number(pulse.x),
            y: Number.isFinite(Number(pulse.y)) ? Number(pulse.y) : sampleOutdoorY(pulse.x, pulse.z, -2.2),
            z: Number(pulse.z),
            name: `${pulse.area} · ${pulse.bonusLabel || '全城热点'}`,
          }
        : { x: -460, y: -2.2, z: 444, name: '风情港 · 全城热点' };
    guideToTarget(tgt, 'tycoon_hotspot');
  }

  function handleSelectDreamCar(dreamCar) {
    if (!dreamCar) return;
    if (typeof onOpenGarage === 'function') {
      onOpenGarage(dreamCar.id);
      return;
    }
    const msg = dreamCar.canAfford
      ? `柳币已攒齐！按 [U] 打开车库立即提走「${dreamCar.shortName}」`
      : `按 [U] 打开车库预览「${dreamCar.shortName}」（还差 ¥${Math.max(0, dreamCar.price - dreamCar.coins).toLocaleString('en-US')}）`;
    card.showSubtitle(msg, 4000, '车库目标');
  }

  function isDismissed() {
    return readGuideState().dismissed;
  }

  function dismissCard() {
    localDismissed = true;
    progressStore?.setFirstOutingDismissed?.(true);
    progressStore?.markFirstOuting?.('dismissed', 0);
    progressStore?.setDay1State?.({ dismissed: true });
    if (activeGuideKey) {
      clearNavigationBeacon();
      hud?.setWaypoint?.(null);
      roadNav?.clearDestination?.();
    }
    card.setVisible(false);
    hud?.toast?.('已收起柳州生活指南（可在 Esc 菜单中随时重新打开）', 2800);
  }

  function reopenCard({ silent = false } = {}) {
    if (disposed) return false;
    localDismissed = false;
    progressStore?.setFirstOutingDismissed?.(false);
    progressStore?.setDay1State?.({ dismissed: false });
    visible = true;
    card.setCollapsed(false);
    card.setVisible(true);
    renderCard();
    if (!silent) {
      hud?.toast?.('已重新打开柳州生活指南', 2200);
    }
    return true;
  }

  function toggleCard() {
    if (isDismissed()) {
      reopenCard();
      return true;
    }
    dismissCard();
    return false;
  }

  const card = createDay1JournalCard({
    defaultVisible: true,
    onSelectItem: handleSelectGuideItem,
    onSelectIncomeRoute: selectIncomeRoute,
    onSelectHotspot: handleSelectTycoonHotspot,
    onSelectDreamCar: handleSelectDreamCar,
    onSelectBounty: (bountyId) => navigateToBounty(bountyId),
    onDismiss: dismissCard,
  });

  const targetScene = scene || engine?.scene || null;
  const spatialGuide = createDay1SpatialGuide({
    scene: targetScene,
    materials: engine?.materials || null,
  });

  function markMilestoneComplete(key) {
    if (disposed) return false;
    const item = GUIDE_ITEM_BY_KEY.get(key);
    if (!item) return false;

    const beforeState = readGuideState();
    if (beforeState.flags[key]) return false;

    const stageBefore = computeActiveStageIndex(beforeState.flags);
    localFlags[key] = true;

    const awarded = Math.max(0, Math.round(Number(item.rewardCoins) || 0));
    if (FIRST_OUTING_NATIVE_KEYS.has(key) && typeof progressStore?.markFirstOuting === 'function') {
      const res = progressStore.markFirstOuting(key, awarded);
      if (res && res.alreadyDone) return false;
      progressStore?.setDay1State?.({ subFlags: { [key]: true } });
    } else {
      progressStore?.setDay1State?.({ subFlags: { [key]: true } });
      if (awarded > 0) {
        progressStore?.addCoins?.(awarded, `guide:${key}`);
      }
    }
    progressStore?.addXp?.(30);

    if (activeGuideKey === key) {
      clearNavigationBeacon();
      hud?.setWaypoint?.(null);
      roadNav?.clearDestination?.();
    }

    sound?.playQuestStepDone?.();
    const afterState = readGuideState();
    const stageAfter = computeActiveStageIndex(afterState.flags);

    if (stageAfter > stageBefore) {
      progressStore?.setDay1State?.({
        step: stageAfter,
        completed: stageAfter >= 4,
      });
      const nextDef = LIFE_GUIDE_STAGES[stageAfter - 1];
      card.showStepComplete({
        kicker: `阶段 ${stageBefore}/4 全部达成`,
        title:
          stageAfter >= 4
            ? '晋升阶段 4/4 · 龙城大亨！'
            : `解锁阶段 ${stageAfter}/4 · ${nextDef.title}`,
        rewardCoins: awarded,
        extraNote:
          stageAfter >= 4
            ? '自由目标循环已开启：追逐梦想超跑与全城脉冲热点！'
            : `${nextDef.subtitle} · 跟着新目标继续滚雪球赚柳币`,
        isGraduation: true,
      });
      hud?.toast?.(
        stageAfter >= 4
          ? `阶段 3 完成 +¥${awarded}！晋升「龙城大亨」，自由冲击梦想车库！`
          : `阶段 ${stageBefore} 完成 +¥${awarded}！解锁阶段 ${stageAfter}「${nextDef.title}」`,
        4200
      );
    } else {
      const curStageDef = LIFE_GUIDE_STAGES[stageAfter - 1];
      const doneCount = curStageDef.items.filter((it) => afterState.flags[it.key]).length;
      card.showStepComplete({
        kicker: `阶段 ${stageAfter}/4 · ${curStageDef.title} (${doneCount}/${curStageDef.items.length})`,
        title: `${item.title} · 达成`,
        rewardCoins: awarded,
      });
    }

    renderCard();
    return true;
  }

  function hasNinebotModOrNewVehicle() {
    const mods = progressStore?.getNinebotMods?.() || {};
    const ownedMods = Array.isArray(mods.owned) ? mods.owned : [];
    const hasMod = Boolean(
      ownedMods.length > 2 ||
        mods.speedUnlock ||
        mods.windscreen ||
        mods.spoiler ||
        (mods.paint && mods.paint !== 'cloud_white') ||
        (mods.underglow && mods.underglow !== 'none')
    );
    const unlocked =
      typeof progressStore?.getOwnedVehicleIds === 'function'
        ? progressStore.getOwnedVehicleIds()
        : progressStore?.getProfile?.()?.unlockedVehicles || [];
    return hasMod || unlocked.length >= 2;
  }

  function hasFourWheelerOrStallVehicle() {
    const stall = stallBusiness?.getState?.();
    if (stall?.open && !stall.borrowed) return true;
    const unlocked =
      typeof progressStore?.getOwnedVehicleIds === 'function'
        ? progressStore.getOwnedVehicleIds()
        : progressStore?.getProfile?.()?.unlockedVehicles || [];
    for (const id of unlocked) {
      if (!id || id === 'ninebot') continue;
      if (STALL_VEHICLE_IDS.has(id)) return true;
      const def = getVehicleDef(id);
      if (def && (Number(def.stallIncomePerMin) > 0 || !isTwoWheelerVehicle(id))) {
        return true;
      }
    }
    return false;
  }

  function getDistinctFishCount() {
    if (typeof progressStore?.getDistinctFishCount === 'function') {
      return progressStore.getDistinctFishCount();
    }
    const catalog = progressStore?.getFishingState?.()?.catalog || {};
    return Object.keys(catalog).filter((k) => Number(catalog[k]) > 0).length;
  }

  function getSpeedTrapDistinctCount() {
    if (typeof progressStore?.getSpeedTrapCount === 'function') {
      return progressStore.getSpeedTrapCount();
    }
    return Object.keys(progressStore?.getSpeedTrapBests?.() || {}).length;
  }

  function hasWatercraftOrDroneExperience() {
    const wc = progressStore?.getWatercraftState?.();
    if (Array.isArray(wc?.owned) && wc.owned.length >= 1) return true;
    const wr = progressStore?.getWaterRaceState?.();
    if (Number(wr?.totalRuns) >= 1 || Number(wr?.bestTimeSec) > 0) return true;
    const dr = progressStore?.getDroneState?.();
    if (Array.isArray(dr?.owned) && dr.owned.length >= 1) return true;
    const dm = progressStore?.getDroneMissionsState?.();
    if (Number(dm?.completedCount) >= 1) return true;
    return false;
  }

  let evaluatingStoreProgress = false;

  // 存档驱动的被动目标评估（事件触发 + 跨阶段连续结算，彻底消除 60Hz 深拷贝与跨阶段漏勾）
  function evaluateStorePassiveProgress() {
    if (disposed || evaluatingStoreProgress) return;
    evaluatingStoreProgress = true;
    try {
      let guard = 0;
      while (guard++ < 10) {
        let progressed = false;
        const { flags } = readGuideState();
        const activeStage = computeActiveStageIndex(flags);

        // Stage 1 自动同步（若档案已有记录）
        if (!flags.passedSpeedTrap && getSpeedTrapDistinctCount() >= 1) {
          if (markMilestoneComplete('passedSpeedTrap')) progressed = true;
        }

        // Stage 2 自动同步
        if (activeStage === 2) {
          if (!flags.modOrBuy && hasNinebotModOrNewVehicle()) {
            if (markMilestoneComplete('modOrBuy')) progressed = true;
          }
          if (!flags.radarOrStamp && getSpeedTrapDistinctCount() >= 3) {
            if (markMilestoneComplete('radarOrStamp')) progressed = true;
          }
        }

        // Stage 3 自动同步
        if (activeStage === 3) {
          if (!flags.buyFourOrStall && hasFourWheelerOrStallVehicle()) {
            if (markMilestoneComplete('buyFourOrStall')) progressed = true;
          }
          if (!flags.fish3 && getDistinctFishCount() >= 3) {
            if (markMilestoneComplete('fish3')) progressed = true;
          }
          if (!flags.radar3 && hasWatercraftOrDroneExperience()) {
            if (markMilestoneComplete('radar3')) progressed = true;
          }
        }

        if (!progressed) break;
      }
    } finally {
      evaluatingStoreProgress = false;
    }
  }

  // 仅负责空间位置触发与实时摆摊状态（按 4Hz 节流调用，零深拷贝）
  function evaluateSpatialPassiveProgress(flags, pPos, playerIndoors) {
    const activeStage = computeActiveStageIndex(flags);
    if (activeStage === 2 && !flags.hotspotVisit && pPos && !playerIndoors) {
      const pulse = activeCityPulse?.getCurrentPulse?.() || null;
      if (pulse && Number.isFinite(Number(pulse.x)) && Number.isFinite(Number(pulse.z))) {
        if (dist2D(pPos.x, pPos.z, pulse.x, pulse.z) <= HOTSPOT_ARRIVE_RADIUS) {
          markMilestoneComplete('hotspotVisit');
        }
      }
    } else if (activeStage === 3 && !flags.buyFourOrStall && stallBusiness?.getState?.()?.open && hasFourWheelerOrStallVehicle()) {
      markMilestoneComplete('buyFourOrStall');
    }
  }

  function startGentleWindowPan() {
    if (!player || typeof player.setLookAngles !== 'function') return;
    const viewPos = toVec3Coords(apt?.windowViewPos || apt?.windowInteractPos, { x: -54.2, y: 55.94, z: 353.0 });
    const lookTarget = toVec3Coords(apt?.windowLookTarget, { x: 55, y: viewPos.y - 26, z: 520 });
    const dx = lookTarget.x - viewPos.x;
    const dz = lookTarget.z - viewPos.z;
    const centerYaw = Math.atan2(dx, dz);
    const curYaw = Number.isFinite(player.camYaw) ? player.camYaw : centerYaw - 0.24;
    const curPitch = Number.isFinite(player.camPitch) ? player.camPitch : 0.08;
    windowPan = {
      elapsed: 0,
      duration: 2.2,
      startYaw: curYaw - 0.14,
      endYaw: centerYaw + 0.22,
      startPitch: Math.max(-0.08, Math.min(0.28, curPitch)),
      endPitch: 0.16,
    };
  }

  function triggerDeliveryCeremony() {
    if (deliveryCeremonyPlayed) return;
    deliveryCeremonyPlayed = true;
    deliverySpotlightTimer = 1.5;
    sound?.playNinebotUnlock?.();
    player?.pulseNinebotUnlock?.();
    player?.bikeState?.vehicle?.pulseUnlock?.();
    // 同一条字幕说明如何上车和首骑奖励。交给任务卡按当前设备转换按键，避免横屏时遮住角色。
    card.showSubtitle(
      `走近九号，按 [E] 骑行。首骑 +${FIRST_OUTING_ITEMS[0].rewardCoins} 柳币，再去钓鱼！`,
      5200,
      '阿龙'
    );
  }

  // ---------- 每日龙城悬赏（Daily Bounties）与等级里程碑庆祝 ----------
  const lastDirectBountyMs = new Map();
  const celebratedBountyKeys = new Set();

  function getDailyBounties() {
    if (typeof progressStore?.getDailyBounties === 'function') {
      return progressStore.getDailyBounties();
    }
    return { dateKey: '', items: [], completedCount: 0, totalCount: 0 };
  }

  function celebrateDailyBounty(bounty, dateKey = '') {
    if (disposed || !bounty || !bounty.id) return false;
    const dedupeKey = `${dateKey || ''}:${bounty.id}`;
    if (celebratedBountyKeys.has(dedupeKey)) return false;
    celebratedBountyKeys.add(dedupeKey);
    sound?.playQuestStepDone?.();
    card.showStepComplete({
      kicker: '每日龙城悬赏达成',
      title: bounty.title,
      extraNote: `${bounty.desc || ''} · +${bounty.rewardXp || 0} XP`,
      rewardCoins: bounty.rewardCoins || 0,
    });
    hud?.toast?.(`悬赏完成「${bounty.title}」+¥${bounty.rewardCoins || 0} · +${bounty.rewardXp || 0} XP`, 3400);
    renderCard();
    return true;
  }

  function recordDailyBounty(categoryOrId, delta = 1, { passive = false } = {}) {
    if (disposed || typeof progressStore?.recordDailyBountyProgress !== 'function') {
      return { ok: false, updated: [], completed: [], rewardCoins: 0, rewardXp: 0, bounties: getDailyBounties() };
    }
    const key = String(categoryOrId || '').trim();
    if (!key) {
      return { ok: false, updated: [], completed: [], rewardCoins: 0, rewardXp: 0, bounties: getDailyBounties() };
    }
    const now = nowMs();
    if (passive) {
      const lastDirect = lastDirectBountyMs.get(key) || 0;
      if (now - lastDirect < 250) {
        return { ok: true, skippedDuplicate: true, updated: [], completed: [], rewardCoins: 0, rewardXp: 0, bounties: getDailyBounties() };
      }
    } else {
      lastDirectBountyMs.set(key, now);
    }
    const res = progressStore.recordDailyBountyProgress(key, delta);
    if (res?.completed?.length > 0) {
      const dKey = res.bounties?.dateKey || '';
      for (const b of res.completed) {
        celebrateDailyBounty(b, dKey);
      }
    }
    if (res?.updated?.length > 0) {
      renderCard();
    }
    return res;
  }

  function navigateToBounty(bountyId) {
    if (disposed) return false;
    const bid = String(bountyId || '').trim();
    const bounties = getDailyBounties();
    const targetBounty = bounties.items.find((it) => it && (it.id === bid || it.category === bid));
    if (!targetBounty || !targetBounty.navTarget) return false;
    if (activeGuideKey === targetBounty.id && navBeacon) {
      clearNavigationBeacon();
      hud?.setWaypoint?.(null);
      roadNav?.clearDestination?.();
      hud?.toast?.('已取消悬赏指引', 1600);
      return true;
    }
    const action=earningRoute(targetBounty.category,
      {player,fishing,ringToss,progressStore,speedTraps,opsManager},targetBounty.navTarget);
    if (!action || action.locked) {
      hud?.toast?.('这项活动暂不可用，请稍后再试',2200);
      return false;
    }
    if (action.vehicle) {
      onOpenGarage?.(action.vehicle);
      return true;
    }
    const nav = action.target;
    const tgt = {
      x: nav.x,
      y: Number.isFinite(Number(nav.y)) ? Number(nav.y) : sampleOutdoorY(nav.x, nav.z, -2.0),
      z: nav.z,
      name: nav.name || targetBounty.title,
    };
    guideToTarget(tgt, targetBounty.id);
    card.showSubtitle(`${targetBounty.title}（${targetBounty.progress}/${targetBounty.target}）：${targetBounty.desc}`, 4200, '每日龙城悬赏');
    return true;
  }

  // ---------- 全部事件钩子 ----------
  function notifyWindowViewed() {
    if (disposed || !allowEvent('window_view')) return false;
    startGentleWindowPan();
    card.showSubtitle('窗外就是文惠桥与百里柳江 · 下楼骑九号出门玩吧', 4400, '1802 窗景');
    return true;
  }

  function notifyApartmentExited() {
    if (disposed || !allowEvent('apartment_exit')) return false;
    return true;
  }

  function notifyNinebotMounted() {
    if (disposed || !allowEvent('ninebot_mount')) return false;
    card.hideSubtitle('阿龙');
    return markMilestoneComplete('rodeNinebot');
  }

  function notifySpeedTrapPassed() {
    if (disposed || !allowEvent('speed_trap', 50)) return false;
    const hit1 = markMilestoneComplete('passedSpeedTrap');
    evaluateStorePassiveProgress();
    renderCard();
    return hit1;
  }

  function notifyMonorailBoarded() {
    if (disposed || !isPlayerRidingMonorail() || !allowEvent('monorail_board', 50)) return false;
    return markMilestoneComplete('rodeMonorail');
  }

  function notifyRiverRushRun() {
    if (disposed || !allowEvent('river_rush', 50)) return false;
    return markMilestoneComplete('playedFengqing');
  }

  function notifyFishingCatch() {
    if (disposed || !allowEvent('fishing_catch', 50)) return false;
    const hit1 = markMilestoneComplete('playedFengqing');
    evaluateStorePassiveProgress();
    renderCard();
    return hit1;
  }

  function notifyRingTossPlayed() {
    if (disposed || !allowEvent('ring_toss', 50)) return false;
    return markMilestoneComplete('playedFengqing');
  }

  function notifyMinigamePlayed() {
    if (disposed || !allowEvent('minigame_played', 50)) return false;
    return markMilestoneComplete('playedFengqing');
  }

  function notifyDronePhoto() {
    if (disposed || !allowEvent('drone_photo', 50)) return false;
    evaluateStorePassiveProgress();
    renderCard();
    return true;
  }

  function notifyWaterRace() {
    if (disposed || !allowEvent('water_race', 50)) return false;
    evaluateStorePassiveProgress();
    renderCard();
    return true;
  }

  function notifyStallServe() {
    if (disposed || !allowEvent('stall_serve', 50)) return false;
    renderCard();
    return true;
  }

  function notifyNinebotModded() {
    if (disposed || !allowEvent('ninebot_mod', 50)) return false;
    evaluateStorePassiveProgress();
    return true;
  }

  // 自动挂接玩法回调（带 50ms 去重，防止与 main.js 双重触发）
  const unsubscribers = [];
  if (speedTraps && typeof speedTraps.onTrigger === 'function') {
    const u = speedTraps.onTrigger(() => notifySpeedTrapPassed());
    if (typeof u === 'function') unsubscribers.push(u);
  }
  if (fishing && typeof fishing.onCatch === 'function') {
    const u = fishing.onCatch(() => notifyFishingCatch());
    if (typeof u === 'function') unsubscribers.push(u);
  }
  if (ringToss && typeof ringToss.onPlayComplete === 'function') {
    const u = ringToss.onPlayComplete(() => notifyRingTossPlayed());
    if (typeof u === 'function') unsubscribers.push(u);
  }
  if (riverRush && typeof riverRush.onStateChange === 'function') {
    const u = riverRush.onStateChange(rushProgress.observe);
    if (typeof u === 'function') unsubscribers.push(u);
  }
  // 订阅 progressStore 变更事件驱动阶段 1–3 被动进度判定（替代 60Hz 轮询）
  const subscribeStore =
    typeof progressStore?.subscribe === 'function'
      ? progressStore.subscribe
      : typeof progressStore?.onChange === 'function'
        ? progressStore.onChange
        : null;
  if (subscribeStore) {
    let resident = progressStore?.getProfile?.()?.idCard?.residentNo || '';
    const u = subscribeStore((snap, meta) => {
      const reason = typeof meta?.reason === 'string' ? meta.reason : '';
      const nextResident = snap?.idCard?.residentNo || '';
      if (reason === 'logout' || reason === 'reset' || (reason === 'hydrateFromServer' && nextResident !== resident)) {
        resident = nextResident;
        for (const key of Object.keys(localFlags)) delete localFlags[key];
        for (const key of Object.keys(lastEventAt)) delete lastEventAt[key];
        lastDirectBountyMs.clear();
        celebratedBountyKeys.clear();
        localDismissed = false;
        deliveryCeremonyPlayed = false;
        deliverySpotlightTimer = 0;
        rushProgress.reset();
        windowPan = null;
        uiTickAcc = 0;
        if (navBeacon) {
          hud?.setWaypoint?.(null);
          roadNav?.clearDestination?.();
        }
        navBeacon = null;
        activeGuideKey = '';
        card.resetSession();
        renderCard();
        if (reason === 'logout') return;
      }
      evaluateStorePassiveProgress();
      if (reason.startsWith('dailyBounty:complete:')) {
        const bid = reason.slice('dailyBounty:complete:'.length).trim();
        const bounties = getDailyBounties();
        const hit = bounties.items.find((it) => it && it.id === bid);
        if (hit) celebrateDailyBounty(hit, bounties.dateKey);
        else renderCard();
      } else if (reason.startsWith('dailyBounty:') || reason.startsWith('speedTrap:') || reason === 'fishing' ||
                 reason.startsWith('coins:') || reason.startsWith('spend:')) {
        renderCard();
      }
    });
    if (typeof u === 'function') unsubscribers.push(u);
  }
  if (typeof progressStore?.onLevelMilestone === 'function') {
    const u = progressStore.onLevelMilestone((ev) => {
      if (disposed || !ev?.milestone) return;
      const m = ev.milestone;
      sound?.playQuestStepDone?.();
      card.showStepComplete({
        kicker: `等级里程碑 · ${m.badge || `LV.${ev.level}`}`,
        title: `晋升 Lv.${ev.level} · 解锁头衔「${m.title}」`,
        extraNote: m.desc || '',
        rewardCoins: m.rewardCoins || 0,
        isGraduation: true,
      });
      hud?.toast?.(`恭喜达成 Lv.${ev.level}！解锁头衔「${m.title}」+¥${m.rewardCoins}`, 4200);
      renderCard();
    });
    if (typeof u === 'function') unsubscribers.push(u);
  }
  evaluateStorePassiveProgress();

  // 缓存 #lz-hud DOM 引用，消除 60Hz document.getElementById 查询
  let cachedHudRoot = null;
  function getHudRootCached() {
    if (typeof document === 'undefined') return null;
    if (!cachedHudRoot || !cachedHudRoot.isConnected) {
      cachedHudRoot = document.getElementById('lz-hud');
    }
    return cachedHudRoot;
  }

  function shouldAutoHide() {
    if (fishing?.isActive?.()) return true;
    if (ringToss?.isActive?.()) return true;
    if (streetGames?.isActive?.()) return true;
    if (riverRush) {
      // 零分配查询冲关状态，绝不 60Hz 调用 riverRush.getState() 分配对象数组
      const rsPhase =
        typeof riverRush.getPhase === 'function'
          ? riverRush.getPhase()
          : typeof riverRush.isActive === 'function'
            ? (riverRush.isActive() ? 'active' : 'idle')
            : riverRush.getState?.()?.phase;
      if (rsPhase && rsPhase !== 'idle') return true;
    }
    if (player?.isInputLocked) return true;
    if (player?.photo) return true;
    const hudRoot = getHudRootCached();
    if (
      hudRoot &&
      (hudRoot.hidden ||
        hudRoot.classList.contains('hidden') ||
        hudRoot.classList.contains('hud-off') ||
        hudRoot.classList.contains('hud-collapsed') ||
        hudRoot.getAttribute('data-hidden') === '1')
    ) {
      return true;
    }
    return false;
  }

  function renderCard() {
    if (disposed) return;
    const { flags, dismissed } = readGuideState();
    const shouldShow = visible && !dismissed;
    card.setVisible(shouldShow);
    if (!shouldShow) return;

    const stageIdx = computeActiveStageIndex(flags);
    const stageDef = LIFE_GUIDE_STAGES[stageIdx - 1];

    if (stageIdx >= 4) {
      const netWorth = progressStore?.getNetWorthSummary?.() || buildFallbackNetWorth(progressStore);
      const dreamCar = findNextDreamCar(progressStore);
      const pulse = activeCityPulse?.getCurrentPulse?.() || null;
      const dailyBounties = getDailyBounties();
      const levelMilestones = progressStore?.getLevelMilestonesState?.() || null;
      const bountyItems = dailyBounties.items.map((b) => ({
        ...b,
        key: b.id,
        title: `${b.title} (${b.progress}/${b.target})`,
        done: b.completed,
        target: b.navTarget,
      }));
      card.render({
        mode: 'tycoon',
        stageIndex: 4,
        totalStages: 4,
        stageTitle: stageDef.title,
        stageSubtitle: stageDef.subtitle,
        items: bountyItems,
        dailyBounties,
        levelMilestones,
        netWorth,
        dreamCar,
        totalVehicles: VEHICLE_CATALOG.length,
        hotspot: pulse
          ? {
              id: pulse.id,
              area: pulse.area,
              name: pulse.name,
              badge: pulse.badge,
              bonusLabel: pulse.bonusLabel,
              countdownText: pulse.countdownText,
              x: pulse.x,
              y: pulse.y,
              z: pulse.z,
            }
          : null,
        activeGuideKey,
      });
      return;
    }

    const trapCount = stageIdx === 2 ? Math.min(3, getSpeedTrapDistinctCount()) : 0;
    const fishCount = stageIdx === 3 ? Math.min(3, getDistinctFishCount()) : 0;
    const incomeGoal = !flags.buyFourOrStall && flags.rodeNinebot
      ? { price: getVehicleDef('nightvan').price, coins: progressStore?.getCoins?.() || 0 }
      : null;
    card.render({
      mode: 'checklist',
      incomeGoal,
      stageIndex: stageDef.stage,
      totalStages: 4,
      stageTitle: stageDef.title,
      stageSubtitle: stageDef.subtitle,
      items: stageDef.items.map((it) => {
        const done = Boolean(flags[it.key]);
        let title = it.title;
        if (!done && it.key === 'radarOrStamp') {
          title = `${it.title} (${trapCount}/3)`;
        } else if (!done && it.key === 'fish3') {
          title = `${it.title} (${fishCount}/3)`;
        }
        return {
          ...it,
          title,
          done,
        };
      }),
      activeGuideKey,
    });
  }

  function update(dt) {
    if (disposed) return;
    const safeDt = Math.min(0.2, Math.max(0, Number(dt) || 0));
    const autoHidden = shouldAutoHide();
    card.setAutoHidden(autoHidden);

    if (windowPan) {
      windowPan.elapsed += safeDt;
      const rawT = Math.min(1, windowPan.elapsed / windowPan.duration);
      const easeT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      const yaw = windowPan.startYaw + (windowPan.endYaw - windowPan.startYaw) * easeT;
      const pitch = windowPan.startPitch + (windowPan.endPitch - windowPan.startPitch) * easeT;
      player?.setLookAngles?.(yaw, pitch);
      if (rawT >= 1) windowPan = null;
    }

    if (deliverySpotlightTimer > 0) {
      deliverySpotlightTimer = Math.max(0, deliverySpotlightTimer - safeDt);
    }

    // 单帧仅读取 1 次 guideState，避免原每帧 3 次重复构造 flags 对象
    let guideState = readGuideState();
    let { flags } = guideState;
    const pPos = player?.position || null;
    const hasPos = Boolean(pPos && Number.isFinite(pPos.x) && Number.isFinite(pPos.z));
    const playerIndoors = Boolean(indoorManager?.isIndoors?.());

    // 1. 检测九号骑乘与门厅小哥阿龙迎宾仪式
    if (!flags.rodeNinebot) {
      const activeBike = player?.getActiveTwoWheelerId?.() || player?.activeBikeId;
      if (player?.mode === 'ride' && (!activeBike || activeBike === 'ninebot')) {
        if (notifyNinebotMounted()) {
          guideState = readGuideState();
          flags = guideState.flags;
        }
      } else if (hasPos && !playerIndoors && !deliveryCeremonyPlayed) {
        const pad = getDeliveryPadAnchor();
        if (dist2D(pPos.x, pPos.z, pad.x, pad.z) <= DELIVERY_TRIGGER_RADIUS) {
          triggerDeliveryCeremony();
        }
      }
    }

    // 2. 检测乘坐龙城云轨
    if (!flags.rodeMonorail && isPlayerRidingMonorail()) {
      if (notifyMonorailBoarded()) {
        guideState = readGuideState();
        flags = guideState.flags;
      }
    }

    // 3. 检测「去现场」/ 游玩指引 3D 光环到达自动熄灭
    if (navBeacon && hasPos && !playerIndoors) {
      const dBeacon = dist2D(pPos.x, pPos.z, navBeacon.x, navBeacon.z);
      if (dBeacon <= 10.0) {
        const arrivedName = navBeacon.label;
        const arrivedKey = navBeacon.outingKey;
        clearNavigationBeacon();
        hud?.setWaypoint?.(null);
        roadNav?.clearDestination?.();
        sound?.playQuestStepDone?.();
        hud?.toast?.(`已到达 · ${arrivedName}`, 2200);
        if (arrivedKey === 'hotspotVisit') {
          if (markMilestoneComplete('hotspotVisit')) {
            guideState = readGuideState();
            flags = guideState.flags;
          }
        }
      }
    }

    // 4. 更新 3D 空间指引（九号交付小哥 + 可复用目的地光环与悬浮箭头）
    const showDelivery = Boolean(visible && !flags.rodeNinebot && !playerIndoors);
    const deliveryPad = showDelivery ? getDeliveryPadAnchor() : null;

    const showTargetHalo = Boolean(visible && navBeacon && !playerIndoors);
    const distToBeacon =
      navBeacon && hasPos ? dist2D(pPos.x, pPos.z, navBeacon.x, navBeacon.z) : 0;
    const showWayfinder = Boolean(
      visible &&
        navBeacon &&
        !playerIndoors &&
        !autoHidden &&
        !isPlayerRidingMonorail() &&
        distToBeacon > WAYFINDER_MIN_DIST
    );

    spatialGuide.updateVisuals({
      dt: safeDt,
      showTargetHalo,
      targetPos: navBeacon,
      showDelivery,
      deliveryPadPos: deliveryPad,
      deliveryYaw: deliveryPad?.yaw || 0,
      spotlightPulseT: deliverySpotlightTimer / 1.5,
      showWayfinder,
      playerPos: pPos,
      playerMode: player?.mode || 'foot',
      wayfinderTarget: navBeacon,
    });

    uiTickAcc += safeDt;
    if (uiTickAcc >= 0.25) {
      uiTickAcc = 0;
      evaluateSpatialPassiveProgress(flags, hasPos ? pPos : null, playerIndoors);
      if (!autoHidden) renderCard();
    }
  }

  function getState() {
    const { flags, dismissed, outing } = readGuideState();
    const stageIndex = computeActiveStageIndex(flags);
    const stageDef = LIFE_GUIDE_STAGES[stageIndex - 1];
    const dailyBounties = getDailyBounties();
    const levelMilestones = progressStore?.getLevelMilestonesState?.() || null;
    const doneCount = stageIndex >= 4 ? dailyBounties.completedCount : stageDef.items.filter((it) => flags[it.key]).length;
    const totalCount = stageIndex >= 4 ? dailyBounties.totalCount : stageDef.items.length;
    return {
      stage: stageIndex,
      stageIndex,
      totalStages: 4,
      stageTitle: stageDef.title,
      stageSubtitle: stageDef.subtitle,
      flags,
      dailyBounties,
      levelMilestones,
      firstOuting: {
        rodeNinebot: flags.rodeNinebot,
        rodeMonorail: flags.rodeMonorail,
        playedFengqing: flags.playedFengqing,
        dismissed,
        ...outing,
      },
      doneCount,
      totalCount,
      completed: stageIndex >= 4,
      dismissed,
      visible: visible && !dismissed,
      collapsed: card.isCollapsed(),
      activeGuideKey,
      deliveryCeremonyPlayed,
      navigationBeacon: getNavigationBeacon(),
      spatialGuideVisible: Boolean(
        spatialGuide.targetHaloGroup.visible ||
          spatialGuide.deliveryGroup.visible ||
          spatialGuide.wayfinderGroup.visible
      ),
    };
  }

  function setVisible(v) {
    visible = Boolean(v);
    renderCard();
  }

  function setCityPulse(cp) {
    activeCityPulse = cp || null;
    renderCard();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    windowPan = null;
    navBeacon = null;
    for (const u of unsubscribers) {
      try {
        u();
      } catch {
        /* ignore */
      }
    }
    unsubscribers.length = 0;
    spatialGuide.dispose();
    card.dispose();
  }

  renderCard();

  return {
    stages: LIFE_GUIDE_STAGES,
    steps: FIRST_OUTING_ITEMS,
    items: FIRST_OUTING_ITEMS,
    spatialGuide,
    setCityPulse,
    setNavigationBeacon,
    clearNavigationBeacon,
    getNavigationBeacon,
    notifyWindowViewed,
    notifyApartmentExited,
    notifyNinebotMounted,
    notifySpeedTrapPassed,
    notifyMonorailBoarded,
    notifyRiverRushRun,
    notifyFishingCatch,
    notifyNinebotModded,
    notifyRingTossPlayed,
    notifyMinigamePlayed,
    notifyDronePhoto,
    notifyWaterRace,
    notifyStallServe,
    getDailyBounties,
    recordDailyBounty,
    navigateToBounty,
    update,
    getState,
    setVisible,
    dismissCard,
    reopenCard,
    toggleCard,
    isDismissed,
    dispose,
  };
}
