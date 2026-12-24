import * as THREE from 'three';
import { assetUrl } from '../engine/AssetUrl.js';
import { createStreetAvatar, DEFAULT_LOOK } from '../player/StreetAvatar.js';
import {
  WATER_Y,
  DECK_Y,
  hToY,
  VENUE_CENTER,
  FAR_SLEEP_DIST,
  SURFACE_BOUNDS,
  PIER_CFG,
  Z_CENTER,
  START_PLAZA,
  STAGES,
  TRACK_MEDALS,
  CHECKPOINTS,
  STAGE1_PADS,
  STAGE1_CFG,
  sampleStage1RampH,
  STAGE2_CFG,
  STAGE3_CFG,
  sampleStage3RunwayH,
  STAGE4_CFG,
  sampleStage4SlideH,
  STAGE5_CFG,
  sampleStage5RampH,
  FINISH_PODIUM,
  sampleVictoryDropH,
  COURSE_PHYSICS_PROFILE,
  ARENA_LIGHT_ANCHORS,
  REWARDS,
  STORAGE_KEYS,
} from './river-rush/RiverRushConfig.js';
import { createRiverRushMaterials } from './river-rush/RiverRushMaterials.js';
import { buildArena } from './river-rush/RiverRushArenaBuilder.js';
import { buildObstacles } from './river-rush/RiverRushObstacles.js';
import { createVfx } from './river-rush/RiverRushVfx.js';

/**
 * 《男生女生向前冲 × 百里柳江水上超级冲关》核心玩法、街机物理、多人同频联机与导演运镜引擎 (v3)
 *
 * - 统一单一超级宽幅赛道：单人爽玩冲榜 + PB 幽灵陪跑，多人好友踩发光集结圈无缝同步发枪！
 * - 平时大门开放为自由水上乐园（可随时带好友免费试机关/滑螺旋水滑梯）；开赛 3-2-1 瞬间落闸。
 * - 全场机关 100% 绑定服务端世界时钟 `serverNowMs`，好友同屏看到的摆锤/拳套/螺蛳粉碗/水炮/瀑布完全同步零错位！
 * - 专属街机流体冲关手感 + 五声音阶连弹 Combo + 极限闪避加速 + 0.065s 顿帧喜剧高抛轰飞 + 1.8s 电影级撞钟慢镜 + 淘汰导播观战整活！
 */

const DANMAKU_COLORS = Object.freeze(['#ccf73a', '#38bdf8', '#ff5fa2', '#ffd426', '#ffffff', '#00e0a8']);
const START_RUN_X = START_PLAZA.startRunX;
const FINISH_BELL_X = STAGE5_CFG.bell.x;
const COURSE_RUN_SPAN = FINISH_BELL_X - START_RUN_X;
const CLOCK_EPOCH_MS = Date.UTC(2026, 0, 1);

const SPECTATE_TAUNTS = [
  '前面那位小心拳套糊脸哈哈哈！',
  '水花压得好，明天国家队报道！',
  '冲啊！1802 室的双开门大冰箱等着你！',
  '这身法稳得像五菱宏光漂移！',
  '导播给个特写，全场人浪燥起来！',
];

function safeReadJson(key, fallback = null) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, val) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(val));
    }
  } catch {
    /* ignore */
  }
}

function readBestRecord() {
  const rec = safeReadJson(STORAGE_KEYS.best, null);
  if (rec && Number.isFinite(Number(rec.timeSec)) && Number(rec.timeSec) > 1) {
    return {
      timeSec: Number(Number(rec.timeSec).toFixed(2)),
      splits: Array.isArray(rec.splits) ? rec.splits : null,
    };
  }
  return { timeSec: null, splits: null };
}

function saveBestRecord(timeSec, splits) {
  safeWriteJson(STORAGE_KEYS.best, { timeSec: Number(timeSec.toFixed(2)), splits });
}

function getTodayDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readRushStats() {
  const raw = safeReadJson(STORAGE_KEYS.stats, null);
  return {
    totalClears: Math.max(0, Math.floor(Number(raw?.totalClears) || 0)),
    goldClears: Math.max(0, Math.floor(Number(raw?.goldClears) || 0)),
    lastDailyBonusDate: typeof raw?.lastDailyBonusDate === 'string' ? raw.lastDailyBonusDate : '',
  };
}

function saveRushStats(stats) {
  safeWriteJson(STORAGE_KEYS.stats, stats);
}

function readGhostSamples() {
  const raw = safeReadJson(STORAGE_KEYS.ghost, null);
  return Array.isArray(raw) && raw.length >= 2 ? raw : [];
}

function saveGhostSamples(samples) {
  if (!Array.isArray(samples) || samples.length < 2) return;
  safeWriteJson(STORAGE_KEYS.ghost, samples);
}

function awardInventoryItem(progressStore, itemId, qty = 1) {
  if (!progressStore || !itemId) return;
  if (typeof progressStore.addInventoryItem === 'function') {
    progressStore.addInventoryItem(itemId, qty);
  } else if (typeof progressStore.buyItem === 'function') {
    progressStore.buyItem(itemId, 0, qty);
  }
}

export function createRiverRushCourse({
  engine = null,
  player = null,
  collision = null,
  obstacleGrid = null,
  mapCtx = null,
  sound = null,
  progressStore = null,
  hud = null,
  cityPulse = null,
  leaderboardClient: initialLeaderboardClient = null,
  onLeaderboardUpdated = null,
  multiplayer: initialMultiplayer = null,
  remotePlayers: initialRemotePlayers = null,
  onGoHome = null,
  onDecorUnlocked = null,
  onShowTutorial = null,
  getLuckBuffMult = null,
} = {}) {
  const scene = engine?.scene || null;
  const waterY = Number.isFinite(mapCtx?.waterY) ? mapCtx.waterY : WATER_Y;
  const deckY = waterY + 0.65;
  const deckOffset = deckY - DECK_Y;
  const stageY = (h) => hToY(h) + deckOffset;

  let lbClient = initialLeaderboardClient;
  let mpClient = initialMultiplayer;
  let remoteMgr = initialRemotePlayers;
  let luckBuffProvider = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;
  let unsubRushState = null;
  let unsubRushEvent = null;

  function getGlobalLuckMult() {
    let m = 1.0;
    try {
      const v = Number(luckBuffProvider?.());
      if (Number.isFinite(v) && v > 1) m = v;
    } catch {}
    return Math.max(1.0, Math.min(3.0, m));
  }

  // 真实联机榜单缓存（绝无假 NPC，服务端返回真实数据前保持空数组）
  let cachedLeaderboard = {
    all: [],
    weekly: [],
    myAllRank: null,
    myWeeklyRank: null,
    isNewAllBest: false,
    isNewWeeklyBest: false,
    loaded: false,
  };
  const leaderboardListeners = new Set();

  function snapshotLeaderboardMeta() {
    return {
      all: cachedLeaderboard.all.slice(),
      weekly: cachedLeaderboard.weekly.slice(),
      myAllRank: cachedLeaderboard.myAllRank,
      myWeeklyRank: cachedLeaderboard.myWeeklyRank,
      isNewAllBest: cachedLeaderboard.isNewAllBest,
      isNewWeeklyBest: cachedLeaderboard.isNewWeeklyBest,
      loaded: cachedLeaderboard.loaded,
    };
  }

  function notifyLeaderboardUpdated(meta, rawResponse = null) {
    if (typeof onLeaderboardUpdated === 'function') {
      try {
        onLeaderboardUpdated(meta, rawResponse);
      } catch (err) {
        console.warn('[RiverRushCourse] onLeaderboardUpdated error:', err);
      }
    }
    for (const fn of leaderboardListeners) {
      try {
        fn(meta, rawResponse);
      } catch (err) {
        console.warn('[RiverRushCourse] leaderboard listener error:', err);
      }
    }
  }

  function setLeaderboardClient(client) {
    lbClient = client || null;
  }

  function onLeaderboardChange(fn) {
    if (typeof fn !== 'function') return () => {};
    leaderboardListeners.add(fn);
    return () => leaderboardListeners.delete(fn);
  }

  const root = new THREE.Group();
  root.name = 'RiverRushCourse';
  if (scene) scene.add(root);

  // ---------- 1. 接入全新模块化奇观视觉管线 ----------
  const isMobileClient = Boolean(
    engine?._isMobileClient ||
    (typeof navigator !== 'undefined' && (
      /Android|iPhone|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent || '') ||
      (/Macintosh/i.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1)
    ))
  );
  const materials = createRiverRushMaterials(engine?.materials || null);
  const arena = buildArena(materials, { isMobile: isMobileClient });
  const obstacles = buildObstacles(materials, { isMobile: isMobileClient });
  const vfx = createVfx(materials);

  if (arena?.root) root.add(arena.root);
  if (obstacles?.root) root.add(obstacles.root);
  if (vfx?.root) root.add(vfx.root);

  // ---------- 2. 严格 4 桶碰撞注册（仅 staticSolids 与 thinRailings 入 obstacleGrid） ----------
  if (obstacleGrid) {
    root.updateMatrixWorld(true);
    const registerBucket = (bucket) => {
      if (!bucket) return;
      if (typeof obstacleGrid.addStaticLayer === 'function') {
        obstacleGrid.addStaticLayer(bucket);
      } else if (typeof obstacleGrid.addStaticMesh === 'function') {
        if (bucket.isMesh) {
          obstacleGrid.addStaticMesh(bucket);
        } else if (typeof bucket.traverse === 'function') {
          bucket.traverse((o) => {
            if (o.isMesh) obstacleGrid.addStaticMesh(o);
          });
        }
      }
    };
    registerBucket(arena?.staticSolids);
    registerBucket(arena?.thinRailings);
  }

  // 动态碰撞体：起跑液压挡栏（平时开放！仅倒计时升起）、Stage 2 弹簧巨拳、终点冠军大冰箱
  let startGateColliderActive = false;
  function syncStartGateCollider(closed) {
    if (!collision || typeof collision.setDynamicOBB !== 'function') return;
    if (closed) {
      if (!startGateColliderActive) {
        collision.setDynamicOBB('river-rush-start-gate', {
          cx: START_PLAZA.startGateX,
          cz: Z_CENTER,
          halfW: 0.28,
          halfL: 6.4,
          yaw: 0,
          yMin: deckY,
          yMax: deckY + 2.0,
          tag: 'river-rush',
        });
        startGateColliderActive = true;
      }
    } else if (startGateColliderActive) {
      collision.removeDynamicOBB?.('river-rush-start-gate');
      startGateColliderActive = false;
    }
  }
  // 平时开放为自由水上乐园！
  syncStartGateCollider(false);

  const fridgeSpec = FINISH_PODIUM.fridge;
  collision?.setDynamicCircle?.('river-rush-fridge', {
    cx: fridgeSpec.x,
    cz: fridgeSpec.z,
    r: fridgeSpec.colliderRadius,
    yMin: fridgeSpec.colliderYMin + deckOffset,
    yMax: fridgeSpec.colliderYMax + deckOffset,
    tag: 'river-rush',
  });

  const activeGloveColliderIds = new Set();
  function syncGloveCollider(id, active, cx, cz, halfX, halfZ, yMin, yMax) {
    if (!collision || typeof collision.setDynamicOBB !== 'function') return;
    if (active) {
      collision.setDynamicOBB(id, { cx, cz, halfW: halfX, halfL: halfZ, yaw: 0, yMin, yMax, tag: 'river-rush-glove' });
      activeGloveColliderIds.add(id);
    } else if (activeGloveColliderIds.has(id)) {
      collision.removeDynamicOBB?.(id);
      activeGloveColliderIds.delete(id);
    }
  }

  // ---------- 3. 主持人 NPC 与 PB 全息青柠幽灵 ----------
  const hostAvatar = createStreetAvatar(
    { ...DEFAULT_LOOK, hoodie: 0x14181f, vest: 0xccf73a, cap: 0xff4757, hairStyle: 'short_spiky' },
    { lod: 1 }
  );
  hostAvatar.name = 'RiverRush_HostNpc';
  hostAvatar.position.set(START_PLAZA.hostPos.x, stageY(START_PLAZA.hostPos.h), START_PLAZA.hostPos.z);
  hostAvatar.rotation.y = Math.PI * 0.35;
  hostAvatar.traverse((o) => {
    if (!o.userData) o.userData = {};
    o.userData.obstacle = false; // collision-allow-passthrough: host behind solid desk
  });
  root.add(hostAvatar);

  const ghostAvatar = createStreetAvatar(
    { ...DEFAULT_LOOK, hoodie: 0xccf73a, vest: 0x00e0a8, cap: 0xccf73a },
    { lod: 1 }
  );
  ghostAvatar.name = 'RiverRush_PbGhost';
  ghostAvatar.visible = false;
  ghostAvatar.traverse((o) => {
    if (o.isMesh) {
      if (materials?.mats?.pbGhostMat) o.material = materials.mats.pbGhostMat;
      o.castShadow = false;
      o.receiveShadow = false;
      o.userData.skipAnimeOutline = true;
      o.userData.obstacle = false;
    }
  });
  root.add(ghostAvatar);

  // ---------- 4. 服务端统一机关时钟 & 实时动态机关状态 ----------
  let simTime = 0;
  let worldClockSec = 0;
  let disposed = false;

  const stage1Sinks = STAGE1_PADS.map(() => 0);
  const stage1StandSec = STAGE1_PADS.map(() => 0);
  const stage1BouncePulse = STAGE1_PADS.map(() => 0);
  const stage2BowlAngles = STAGE2_CFG.bowls.map(() => 0);
  const stage2Gloves = STAGE2_CFG.gloves.map(() => ({ extend: 0, warn: 0, warning: false, punching: false }));
  const stage3SweeperAngles = STAGE3_CFG.sweepers.map(() => 0);
  const stage3BoostActive = STAGE3_CFG.boostStrips.map(() => false);
  const stage3RollerAngles = STAGE3_CFG.rollers.map(() => 0);
  const stage3Cannons = STAGE3_CFG.cannons.map(() => ({ warn: false, firing: false, prevFiring: false }));
  let stage4TrampolinePulse = 0;
  const stage4BagAngles = STAGE4_CFG.pendulumBags.map(() => 0);
  let stage5FloodActive = false;
  let stage5FloodAlpha = 0.28;
  let bellSwing = 0;
  let bellSwingVel = 0;
  let gateDropT = 1; // 1 = 敞开，0 = 升起阻挡

  // ---------- 5. 统一赛事状态机（单人爽玩 + 多人同频开黑 + 淘汰导播整活） ----------
  // 'idle' | 'flyover' | 'countdown' | 'running' | 'wipeout' | 'celebration' | 'spectating' | 'podium_wait' | 'finished' | 'eliminated'
  let phase = 'idle';
  let modeId = 'party'; // 'party' (欢乐派对 · 落水秒回) | 'tv' (电视一命 · 0落水搬大冰箱)
  let sloganText = '今天必须把双门大冰箱搬回1802！';
  let ghostEnabled = true;
  let coursePhysicsApplied = false;

  // 多人同步开赛状态
  let mpRoomState = null;
  let localInRallyCircle = false;
  let rallyReentryCooldown = 0; // 退出/淘汰后 1.8s 集结防重入冷却
  let activeRaceId = 0;
  let syncedStartMs = 0;
  let podiumDeadlineMs = 0;
  let mpFinishers = [];
  let spectateIdx = 0;
  let spectateFxCooldown = 0;
  let midDistAnimAccum = 0; // >90m 闲置降频至 ~12Hz 累加器

  // 单声道激情电视主持语音播报器
  const HOST_VOICE_CLIPS = Object.freeze({
    start: '/public/audio/rush-start.mp3',
    stage: '/public/audio/rush-stage.mp3',
    wipeout: '/public/audio/rush-wipeout.mp3',
    win: '/public/audio/rush-win.mp3',
  });
  const hostVoicePool = new Map();
  let activeHostVoice = null;
  let lastStageVoiceMs = 0;

  function stopHostVoice() {
    if (!activeHostVoice) return;
    try {
      activeHostVoice.pause();
      activeHostVoice.currentTime = 0;
    } catch {}
    activeHostVoice = null;
  }

  function playHostVoice(clipKey, { volume = 0.88 } = {}) {
    if (disposed || typeof Audio === 'undefined') return;
    const url = HOST_VOICE_CLIPS[clipKey];
    if (!url) return;
    if (clipKey === 'stage') {
      const now = Date.now();
      if (now - lastStageVoiceMs < 8000) return;
      lastStageVoiceMs = now;
    }
    stopHostVoice();
    try {
      let audio = hostVoicePool.get(clipKey);
      if (!audio) {
        audio = new Audio(assetUrl(url));
        audio.preload = 'auto';
        hostVoicePool.set(clipKey, audio);
      }
      audio.volume = volume;
      audio.currentTime = 0;
      activeHostVoice = audio;
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }

  let flyoverTimer = 0;
  const FLYOVER_DURATION = 1.8;
  let countdown = 0;
  const COUNTDOWN_DURATION = 2.1;
  let lastCountdownInt = 0;

  const TV_MAX_HEARTS = 3;
  let elapsedSec = 0;
  let penaltySec = 0;
  let falls = 0;
  let activeCheckpoint = 0;
  let maxStageReached = 1;
  let lastAnnouncedStage = 0;

  let wipeoutTimer = 0;
  const WIPEOUT_DURATION = 0.45;
  const wipeoutPos = new THREE.Vector3();

  let celebrationTimer = 0;
  let stageCelebrateLightTimer = 0;
  let stageShowIntensity = 0;
  const CELEBRATION_DURATION = 1.85; // 1.85 秒电影级黄金慢镜拍钟环绕！
  const celebrationBellPos = new THREE.Vector3();

  // 街机爽感反馈：Combo 心流、Near-Miss、0.065s 顿帧、加速、相机震动
  let flowCombo = 0;
  let flowComboTimer = 0;
  let hitStopTimer = 0;
  let wulingBoostTimer = 0;
  let trampolineFlightTimer = 0;
  let hitCooldown = 0;
  let nearMissCooldown = 0;
  let bumpCooldown = 0;
  let wetSlipSfxCd = 0;
  let cheerBoostTimer = 0;
  let shakeIntensity = 0;
  let wasOnStage1Pad = false;
  let lastStage1PadIdx = -1;
  let wulingRampLaunched = false;
  let highSweeperCleared = false;
  let onHydroSlideNow = false;
  let lastPlayerX = START_RUN_X;
  let lastRank = 1;

  // 成绩与幽灵
  let bestRecord = readBestRecord();
  const rushStats = readRushStats();
  let sessionFirstClearClaimed = false;
  let stageEntryTimes = [];
  let stageSplits = [];
  let ghostRecording = [];
  let ghostRecordAccum = 0;
  let ghostPlayback = [];
  let ghostProgress = null;
  let lastResult = null;
  let fridgeUnlocked = Boolean((progressStore?.getInventoryCount?.('decor_champion_fridge') || 0) > 0);

  // 解说、浮字、胶囊、弹幕
  let commentarySeq = 0;
  let commentary = null;
  let calloutSeq = 0;
  let callout = null;
  let calloutTimer = 0;
  let contextHint = null;
  let danmakuSeq = 0;
  let danmaku = [];
  let danmakuTimer = 0;
  let stateEmitAccum = 0;

  const _camPos = new THREE.Vector3();
  const _camLook = new THREE.Vector3();

  // 震撼 2.6s 无人机高速俯冲巡航（从 22m 黄金大钟巨塔倒掠高空滑梯、螺蛳粉大碗直抵起跑线！）
  const flyoverCamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-172.0, stageY(15.2), Z_CENTER + 12.0),
    new THREE.Vector3(-198.0, stageY(16.5), Z_CENTER - 10.5),
    new THREE.Vector3(-238.0, stageY(15.0), Z_CENTER + 11.5),
    new THREE.Vector3(-290.0, stageY(11.0), Z_CENTER - 10.0),
    new THREE.Vector3(-344.0, stageY(10.0), Z_CENTER + 10.0),
    new THREE.Vector3(-384.0, stageY(7.8), Z_CENTER - 7.5),
    new THREE.Vector3(-413.0, stageY(3.6), Z_CENTER),
  ]);
  const flyoverLookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-188.0, stageY(9.8), Z_CENTER),
    new THREE.Vector3(-198.0, stageY(6.5), Z_CENTER),
    new THREE.Vector3(-236.0, stageY(8.2), Z_CENTER),
    new THREE.Vector3(-294.0, stageY(2.6), Z_CENTER),
    new THREE.Vector3(-340.0, stageY(2.2), Z_CENTER),
    new THREE.Vector3(-378.0, stageY(1.6), Z_CENTER),
    new THREE.Vector3(-394.0, stageY(1.4), Z_CENTER),
  ]);

  const listeners = new Set();

  function getServerNowMs() {
    if (mpClient && typeof mpClient.getServerNowMs === 'function' && mpClient.isConnected?.()) {
      return mpClient.getServerNowMs();
    }
    return Date.now();
  }

  function emitState() {
    const snap = getState();
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[RiverRushCourse] listener error:', err);
      }
    }
  }

  function pushCommentary(text, speaker = '现场主持 · 阿飞') {
    commentarySeq++;
    commentary = { speaker, text, seq: commentarySeq };
  }

  function pushCallout(text, accent = '#ccf73a') {
    calloutSeq++;
    callout = { id: calloutSeq, text, accent };
    calloutTimer = 1.5;
  }

  function pushDanmaku(text, color = null) {
    danmakuSeq++;
    const col = color || DANMAKU_COLORS[danmakuSeq % DANMAKU_COLORS.length];
    danmaku.push({ id: danmakuSeq, text, color: col });
    if (danmaku.length > 16) danmaku.shift();
  }

  function addFlowCombo(label = null, accent = '#ccf73a') {
    flowCombo = Math.min(6, flowCombo + 1);
    flowComboTimer = 4.6;
    if (label) pushCallout(`${label} ×${flowCombo}`, accent);
  }

  function clearCameraEffects() {
    player?.setCameraEffects?.({ fovOffset: 0, rollRad: 0, speedBlur: 0, shake: 0 });
  }

  function restorePlayerControlBehind(yaw = Math.PI * 0.5) {
    if (!player) return;
    if (engine?.camera && player.position) {
      const p = player.position;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      engine.camera.position.set(p.x - dx * 5.6, p.y + 2.55, p.z - dz * 5.6);
      engine.camera.lookAt(p.x + dx * 4.5, p.y + 1.5, p.z + dz * 4.5);
    }
    player.setEnabled?.(true);
  }

  function teleportPlayer(x, y, z, yaw = Math.PI * 0.5) {
    if (!player) return;
    if (typeof player.teleport === 'function') {
      player.teleport(x, z, y, { exact: true, yaw, pitch: 0.34, silent: true });
    } else if (player.position) {
      player.position.set(x, y, z);
    }
  }

  function syncCoursePhysics(shouldEnable) {
    const want = Boolean(shouldEnable);
    if (want === coursePhysicsApplied) return;
    coursePhysicsApplied = want;
    player?.setCoursePhysics?.(want ? COURSE_PHYSICS_PROFILE : null);
  }

  function getStageByX(px) {
    const x = Number.isFinite(px) ? px : START_RUN_X;
    for (let i = 0; i < STAGES.length; i++) {
      if (x >= STAGES[i].minX && x < STAGES[i].maxX) return STAGES[i];
    }
    if (x >= FINISH_PODIUM.bellLandingMinX) return STAGES[STAGES.length - 1];
    return STAGES[0];
  }

  function getCurrentStage() {
    return getStageByX(Number(player?.position?.x));
  }

  function computeProgressAtX(px) {
    if (!Number.isFinite(px)) return 0;
    return THREE.MathUtils.clamp((px - START_RUN_X) / COURSE_RUN_SPAN, 0, 1);
  }

  function collectLiveStandings() {
    const list = [];
    const myNick = progressStore?.getDisplayName?.() || progressStore?.getProfile?.()?.name || mpClient?.getSelf?.()?.nick || '我';
    const px = Number(player?.position?.x);
    const myProg = phase === 'finished' || phase === 'podium_wait' ? 1 : computeProgressAtX(px);
    list.push({
      id: 'self',
      name: myNick,
      progress: myProg,
      isSelf: true,
      isFriend: false,
      x: Number.isFinite(px) ? px : START_RUN_X,
      y: Number(player?.position?.y) || deckY,
      z: Number(player?.position?.z) || Z_CENTER,
      finished: phase === 'finished' || phase === 'podium_wait' || phase === 'celebration',
      eliminated: phase === 'eliminated' || phase === 'spectating',
    });

    // 在线好友（处于赛场范围内的联机玩家）
    const peers = remoteMgr?.getPeers?.() || [];
    for (let i = 0; i < peers.length; i++) {
      const pr = peers[i];
      if (!pr || pr.x < SURFACE_BOUNDS.minX || pr.x > SURFACE_BOUNDS.maxX || pr.z < 588 || pr.z > 646) continue;
      const mpFin = mpFinishers.find((f) => f.id === pr.id);
      list.push({
        id: pr.id,
        name: pr.nick || '在线好友',
        progress: mpFin ? 1 : computeProgressAtX(pr.x),
        isSelf: false,
        isFriend: true,
        x: pr.x,
        y: pr.y,
        z: pr.z,
        finished: Boolean(mpFin),
        eliminated: false,
      });
    }

    list.sort((a, b) => {
      if (a.finished && !b.finished) return -1;
      if (!a.finished && b.finished) return 1;
      return b.progress - a.progress;
    });
    return list;
  }

  // ---------- 6. 单一宽幅超级赛道零空气墙物理表面采样 (sampleSurface + resolveHorizontal) ----------
  function sampleSingleTrackSurface(x, z, refY) {
    const hasRef = Number.isFinite(refY);

    // Stage 1: 紫荆弹跳阵 + 五菱涡轮飞跃坡 (-402..-355)
    if (x >= -402.5 && x <= -355.0) {
      // 5 座紫荆花弹跳气垫
      for (let i = 0; i < STAGE1_PADS.length; i++) {
        const pad = STAGE1_PADS[i];
        const pz = Z_CENTER + pad.dz;
        const d2 = (x - pad.x) ** 2 + (z - pz) ** 2;
        if (d2 <= (pad.r + 0.14) ** 2) {
          const sink = stage1Sinks[i];
          // 平滑沉降保底，永不 return null 瞬间蒸发地板
          const clampedSink = Math.min(0.42, sink);
          const wave = Math.sin(worldClockSec * 2.2 + i * 1.3) * 0.05;
          const coreR = pad.r * STAGE1_CFG.boostCoreRatio;
          const inCore = d2 <= coreR * coreR;
          const comboBounce = Math.min(STAGE1_CFG.bounceVyMax, STAGE1_CFG.bounceVyBase + flowCombo * STAGE1_CFG.bounceVyComboBonus);
          const sinkFactor = sink >= 0.52 ? 0.78 : 1.0;
          return {
            y: stageY(pad.h) - clampedSink + wave,
            surfaceType: 'inflatable',
            surfaceName: `RiverRush_S1Pad${i + 1}`,
            overrideWater: true,
            inWaterBlocked: false,
            friction: STAGE1_CFG.friction,
            bounceMode: 'jumpBoost',
            bounceVy: (inCore ? comboBounce + 1.0 : comboBounce) * sinkFactor,
          };
        }
      }
      // 五菱涡轮飞跃坡 (-370.5..-361.2) — 严格 refY 高度截断，杜绝滞空叠加 pushX
      const wr = STAGE1_CFG.wulingRamp;
      if (x >= wr.minX - 0.12 && x <= wr.maxX + 0.15 && Math.abs(z - Z_CENTER) <= wr.halfW + 0.15) {
        const rampY = stageY(sampleStage1RampH(x));
        if (!hasRef || Math.abs(refY - rampY) <= 1.65) {
          const onLaunchLip = x >= wr.launchMinX;
          const nearRampSurface = !hasRef || Math.abs(refY - rampY) <= 0.72;
          return {
            y: rampY,
            surfaceType: 'boost_strip',
            surfaceName: 'RiverRush_S1WulingRamp',
            overrideWater: true,
            inWaterBlocked: false,
            carryX: wr.carryX,
            bounceMode: onLaunchLip && nearRampSurface ? 'auto' : null,
            bounceVy: onLaunchLip && nearRampSurface ? wr.launchVy : 0,
            pushX: onLaunchLip && nearRampSurface ? 1.8 : 0,
            friction: 12.0,
          };
        }
      }
      return null;
    }

    // Stage 2: 3 座 11m 巨型青花瓷“螺蛳粉大碗”漩涡魔盘 + 碗内旋转配料弹跳岛 (-355..-316)
    if (x > -355.0 && x <= -316.0) {
      // 优先检测碗内高弹配料岛（炸腐竹 / 卤蛋）
      for (let i = 0; i < STAGE2_CFG.toppings.length; i++) {
        const tp = STAGE2_CFG.toppings[i];
        const b = STAGE2_CFG.bowls[tp.bowlIdx];
        const ang = stage2BowlAngles[tp.bowlIdx];
        const a = tp.localAng - ang;
        const tx = b.x + Math.cos(a) * tp.localR;
        const tz = Z_CENTER + Math.sin(a) * tp.localR;
        if ((x - tx) ** 2 + (z - tz) ** 2 <= (tp.r + 0.12) ** 2) {
          return {
            y: stageY(b.h + tp.dh),
            surfaceType: 'inflatable',
            surfaceName: `RiverRush_S2Topping${i + 1}`,
            overrideWater: true,
            inWaterBlocked: false,
            angularVel: -b.omega,
            pivotX: b.x,
            pivotZ: Z_CENTER,
            bounceMode: 'jumpBoost',
            bounceVy: 10.6,
            friction: 10.5,
          };
        }
      }
      // 3 座旋转螺蛳粉大碗
      for (let i = 0; i < STAGE2_CFG.bowls.length; i++) {
        const b = STAGE2_CFG.bowls[i];
        if ((x - b.x) ** 2 + (z - Z_CENTER) ** 2 <= (b.r + 0.14) ** 2) {
          return {
            y: stageY(b.h),
            surfaceType: 'dry_pvc',
            surfaceName: `RiverRush_S2LuosifenBowl${i + 1}`,
            overrideWater: true,
            inWaterBlocked: false,
            angularVel: -b.omega,
            pivotX: b.x,
            pivotZ: Z_CENTER,
            friction: 9.8,
          };
        }
      }
      return null;
    }

    // CP1: 螺蛳能量水雾站 (-316..-309)
    const cp1 = CHECKPOINTS[0];
    if (x > cp1.minX && x <= cp1.maxX && Math.abs(z - Z_CENTER) <= cp1.halfW + 0.15) {
      const onBoost = x >= cp1.boostMinX && x <= cp1.boostMaxX;
      return {
        y: stageY(cp1.h),
        surfaceType: onBoost ? 'boost_strip' : 'dry_pvc',
        surfaceName: 'RiverRush_CP1',
        overrideWater: true,
        inWaterBlocked: false,
        carryX: onBoost ? 2.6 : 0,
        friction: 11.5,
      };
    }

    // Stage 3: 9.6m 超宽大风车跑道 + 3 根爆辣糖果滚筒 (-309..-267)
    if (x > -309.0 && x <= -267.0) {
      const rw = STAGE3_CFG.runway;
      if (x <= rw.maxX + 0.12 && Math.abs(z - Z_CENTER) <= rw.halfW + 0.15) {
        let onBoost = false;
        for (let i = 0; i < STAGE3_CFG.boostStrips.length; i++) {
          if (!stage3BoostActive[i]) continue;
          const bs = STAGE3_CFG.boostStrips[i];
          if (x >= bs.minX && x <= bs.maxX && Math.abs(z - (Z_CENTER + bs.dz)) <= bs.halfW + 0.18) {
            onBoost = true;
            break;
          }
        }
        return {
          y: stageY(sampleStage3RunwayH(x)),
          surfaceType: onBoost ? 'boost_strip' : 'inflatable',
          surfaceName: 'RiverRush_S3WindmillRunway',
          overrideWater: true,
          inWaterBlocked: false,
          carryX: onBoost ? 3.2 : rw.treadmillCarryX,
          friction: onBoost ? 12.5 : 11.0,
        };
      }
      // 3 根超宽爆辣糖果滚筒
      for (let i = 0; i < STAGE3_CFG.rollers.length; i++) {
        const rl = STAGE3_CFG.rollers[i];
        const dx = x - rl.x;
        const dz = z - Z_CENTER;
        if (Math.abs(dx) <= rl.r + 0.20 && Math.abs(dz) <= rl.halfLenZ + 0.15) {
          const arcDrop = Math.min(0.45, (dx * dx) / (2 * rl.r));
          const onCenterGrip = Math.abs(dz) <= STAGE3_CFG.rollerCenterGripHalfZ;
          return {
            y: stageY(rl.hTop) - arcDrop,
            surfaceType: onCenterGrip ? 'dry_pvc' : 'wet_foam',
            surfaceName: `RiverRush_S3Roller${i + 1}`,
            overrideWater: true,
            inWaterBlocked: false,
            carryX: onCenterGrip ? rl.dir * rl.speed * 0.25 : rl.dir * rl.speed,
            friction: onCenterGrip ? 11.0 : STAGE3_CFG.rollerWetFriction,
          };
        }
      }
      return null;
    }

    // CP2: 五菱弹射起飞站 (-267..-260)
    const cp2 = CHECKPOINTS[1];
    if (x > cp2.minX && x <= cp2.maxX && Math.abs(z - Z_CENTER) <= cp2.halfW + 0.15) {
      const onBoost = x >= cp2.boostMinX && x <= cp2.boostMaxX;
      return {
        y: stageY(cp2.h),
        surfaceType: onBoost ? 'boost_strip' : 'dry_pvc',
        surfaceName: 'RiverRush_CP2',
        overrideWater: true,
        inWaterBlocked: false,
        carryX: onBoost ? 2.8 : 0,
        friction: 11.5,
      };
    }

    // Stage 4: 冲天超级弹簧弹射座 → +8.6m 辣椒沙包高空天桥 → 20m 过山车水滑梯 (-260..-214)
    if (x > -260.0 && x <= -214.0) {
      const s4 = STAGE4_CFG;
      const tr = s4.trampoline;
      if ((x - tr.x) ** 2 + (z - Z_CENTER) ** 2 <= (tr.r + 0.25) ** 2) {
        const trY = stageY(tr.h);
        // 严格 refY 高度截断：飞跃至高空时绝不再触发蹦床表面与 pushX！
        if (!hasRef || refY <= trY + 1.25) {
          const onTrampolinePad = !hasRef || refY <= trY + 0.58;
          return {
            y: trY,
            surfaceType: 'trampoline',
            surfaceName: 'RiverRush_S4SuperTrampoline',
            overrideWater: true,
            inWaterBlocked: false,
            bounceMode: onTrampolinePad ? tr.bounceMode : null,
            bounceVy: onTrampolinePad ? tr.bounceVy : 0,
            pushX: onTrampolinePad ? 2.2 : 0,
            friction: 10.5,
          };
        }
      }
      const sw = s4.skywalk;
      const swY = stageY(sw.h);
      if (x >= sw.minX - 0.3 && x <= sw.maxX + 0.2 && Math.abs(z - Z_CENTER) <= sw.halfW + 0.15 && (!hasRef || refY >= swY - 2.4)) {
        return {
          y: swY,
          surfaceType: 'dry_pvc',
          surfaceName: 'RiverRush_S4Skywalk',
          overrideWater: true,
          inWaterBlocked: false,
          friction: 11.2,
        };
      }
      const hs = s4.hydroSlide;
      if (x >= hs.minX - 0.2 && x <= hs.maxX + 0.2 && Math.abs(z - Z_CENTER) <= hs.halfW + 0.25) {
        const sy = stageY(sampleStage4SlideH(x));
        if (!hasRef || refY >= sy - 2.4) {
          return {
            y: sy,
            surfaceType: 'wet_foam',
            surfaceName: 'RiverRush_S4HydroSlide',
            overrideWater: true,
            inWaterBlocked: false,
            slopeSlideX: hs.slopeSlideX,
            carryX: hs.carryX,
            friction: 3.6,
          };
        }
      }
      return null;
    }

    // Stage 5: 助跑加速道 + 终极弧形瀑布英雄墙 (+1.6m -> +9.2m) (-214..-187.4)
    if (x > -214.0 && x < FINISH_PODIUM.bellLandingMinX) {
      const s5 = STAGE5_CFG;
      const ap = s5.approachDeck;
      if (x >= ap.minX - 0.15 && x <= ap.maxX + 0.15 && Math.abs(z - Z_CENTER) <= ap.halfW + 0.15) {
        const onBoost = x >= ap.boostMinX && x <= ap.boostMaxX;
        return {
          y: stageY(ap.h),
          surfaceType: onBoost ? 'boost_strip' : 'dry_pvc',
          surfaceName: 'RiverRush_S5Approach',
          overrideWater: true,
          inWaterBlocked: false,
          carryX: onBoost ? ap.carryX : 0,
          friction: 12.0,
        };
      }
      const rm = s5.ramp;
      if (x >= rm.minX - 0.15 && x <= rm.maxX + 0.18 && Math.abs(z - Z_CENTER) <= rm.halfW + 0.18) {
        const absDz = Math.abs(z - Z_CENTER);
        const onGripStrip = absDz <= rm.gripStripHalfW;
        const onSideStep = absDz >= rm.halfW - rm.sideStepWidth;
        const slideMag = stage5FloodActive
          ? (onSideStep ? -1.4 : onGripStrip ? rm.floodSlideX * 0.48 : rm.floodSlideX)
          : (onSideStep ? 0 : onGripStrip ? 0 : rm.drySlideX);
        return {
          y: stageY(sampleStage5RampH(x)),
          surfaceType: onGripStrip || onSideStep ? 'dry_pvc' : 'wet_foam',
          surfaceName: 'RiverRush_S5HeroWaterfallWall',
          overrideWater: true,
          inWaterBlocked: false,
          slopeSlideX: slideMag,
          friction: onGripStrip || onSideStep ? rm.gripFriction : rm.wetFriction,
        };
      }
      // -191.5..-187.4 为凌空飞跃撞钟峡谷！返回 null 走 water_void！
      return null;
    }

    return null;
  }

  function sampleReturnSlide(x, z, refY) {
    const rs = FINISH_PODIUM.returnSlide;
    const dx = x - rs.centerX;
    const dz = z - rs.centerZ;
    const dist = Math.hypot(dx, dz);
    if (Math.abs(x - rs.entryX) <= 1.35 && z >= rs.entryZ - 0.4 && z <= rs.entryZ + 1.6) {
      const t = THREE.MathUtils.clamp((z - rs.entryZ) / 1.6, 0, 1);
      const y = stageY(THREE.MathUtils.lerp(rs.entryH, rs.entryH - 0.55, t));
      if (!Number.isFinite(refY) || Math.abs(refY - y) <= 2.4) {
        return {
          y,
          surfaceType: 'wet_foam',
          surfaceName: 'RiverRush_ReturnSlideEntry',
          overrideWater: true,
          inWaterBlocked: false,
          slopeSlideZ: 5.0,
          friction: 3.0,
        };
      }
    }
    if (dist >= rs.radius - 1.55 && dist <= rs.radius + 1.55 && z >= rs.entryZ - 0.2) {
      const startAng = Math.atan2(rs.entryZ - rs.centerZ, rs.entryX - rs.centerX);
      let ang = Math.atan2(dz, dx) - startAng;
      while (ang < 0) ang += Math.PI * 2;
      const arcSpan = Math.PI * 1.45;
      if (ang <= arcSpan) {
        const t = ang / arcSpan;
        const y = stageY(THREE.MathUtils.lerp(rs.entryH - 0.35, rs.exitH, t));
        if (!Number.isFinite(refY) || Math.abs(refY - y) <= 2.5) {
          const tx = -Math.sin(startAng + ang);
          const tz = Math.cos(startAng + ang);
          return {
            y,
            surfaceType: 'wet_foam',
            surfaceName: 'RiverRush_ReturnWaterslide',
            overrideWater: true,
            inWaterBlocked: false,
            slopeSlideX: tx * 5.6,
            slopeSlideZ: tz * 5.6,
            friction: 3.0,
          };
        }
      }
    }
    return null;
  }

  function sampleSurface(x, z, refY, _opts) {
    if (x < SURFACE_BOUNDS.minX || x > SURFACE_BOUNDS.maxX || z < SURFACE_BOUNDS.minZ || z > SURFACE_BOUNDS.maxZ) {
      return null;
    }

    // 1. 风情港码头台阶 & 木栈桥
    if (x >= PIER_CFG.x - PIER_CFG.halfW - 0.15 && x <= PIER_CFG.x + PIER_CFG.halfW + 0.15 && z >= 517.0 && z <= PIER_CFG.zEnd + 0.4) {
      if (z <= PIER_CFG.zStart) {
        return { y: PIER_CFG.topY, surfaceType: 'dry_wood', surfaceName: 'RiverRush_PierEntry', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
      }
      if (z <= PIER_CFG.stairZEnd) {
        const t = (z - PIER_CFG.zStart) / (PIER_CFG.stairZEnd - PIER_CFG.zStart);
        return { y: THREE.MathUtils.lerp(PIER_CFG.topY, deckY, t), surfaceType: 'dry_wood', surfaceName: 'RiverRush_PierStairs', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
      }
      return { y: deckY, surfaceType: 'dry_wood', surfaceName: 'RiverRush_FloatingPier', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
    }

    // 2. 起点主舞台 (-426..-402, z: 601..629)
    if (x >= START_PLAZA.minX - 0.2 && x <= START_PLAZA.maxX + 0.2 && z >= START_PLAZA.minZ && z <= START_PLAZA.maxZ) {
      for (let i = 0; i < START_PLAZA.warmupPads.length; i++) {
        const wp = START_PLAZA.warmupPads[i];
        if ((x - wp.x) ** 2 + (z - wp.z) ** 2 <= wp.r * wp.r) {
          return {
            y: stageY(wp.h),
            surfaceType: 'inflatable',
            surfaceName: `RiverRush_WarmupPad_${i}`,
            overrideWater: true,
            inWaterBlocked: false,
            bounceMode: 'jumpBoost',
            bounceVy: 10.8,
            friction: 10.0,
          };
        }
      }
      return { y: stageY(START_PLAZA.h), surfaceType: 'dry_pvc', surfaceName: 'RiverRush_StartPlaza', overrideWater: true, inWaterBlocked: false, friction: 11.5 };
    }

    // 3. 终点上层拍钟落地台 + 红毯连接滑道 + 下层冠军大冰箱主舞台
    const fp = FINISH_PODIUM;
    if (x >= fp.bellLandingMinX && x <= fp.bellLandingMaxX && Math.abs(z - Z_CENTER) <= 5.5) {
      const y = stageY(fp.bellLandingH);
      if (!Number.isFinite(refY) || refY >= y - 2.6) {
        return { y, surfaceType: 'dry_pvc', surfaceName: 'RiverRush_BellLandingDeck', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
      }
    }
    if (x > fp.victoryDropMinX && x <= fp.victoryDropMaxX && Math.abs(z - Z_CENTER) <= 4.3) {
      const y = stageY(sampleVictoryDropH(x));
      if (!Number.isFinite(refY) || refY >= y - 2.6) {
        return { y, surfaceType: 'wet_foam', surfaceName: 'RiverRush_VictoryRedSlide', overrideWater: true, inWaterBlocked: false, slopeSlideX: 4.5, friction: 6.5 };
      }
    }
    if (x >= fp.minX - 0.2 && x <= fp.maxX && z >= fp.minZ && z <= fp.maxZ) {
      const podY = stageY(fp.h);
      if (!Number.isFinite(refY) || refY >= podY - 2.4) {
        const dFridge = Math.hypot(x - fridgeSpec.x, z - fridgeSpec.z);
        if (dFridge <= fridgeSpec.plinthRadius) {
          return { y: podY + fridgeSpec.plinthH, surfaceType: 'dry_pvc', surfaceName: 'RiverRush_FridgePlinthTop', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
        }
        return { y: podY, surfaceType: 'dry_pvc', surfaceName: 'RiverRush_FinishPodium', overrideWater: true, inWaterBlocked: false, friction: 11.0 };
      }
    }

    // 4. 终点南侧螺旋回程水滑梯
    if (x >= -184.0 && x <= -167.0 && z >= 628.0 && z <= 645.0) {
      const slideHit = sampleReturnSlide(x, z, refY);
      if (slideHit) return slideHit;
    }

    // 5. 单一宽幅超级赛道主体
    if (z >= 602.0 && z <= 628.0) {
      const trackHit = sampleSingleTrackSurface(x, z, refY);
      if (trackHit) return trackHit;
    }

    // 6. 开放水域一律返回 water_void
    return {
      y: waterY - 0.9,
      surfaceType: 'water_void',
      surfaceName: 'RiverRush_WaterVoid',
      overrideWater: true,
      inWaterBlocked: false,
      isWaterVoid: true,
    };
  }

  function resolveHorizontal(x, refY, z, radius = 0.35, _isVehicle = false) {
    if (z >= 518.5 && z <= 601.5 && x >= PIER_CFG.x - 4.2 && x <= PIER_CFG.x + 4.2) {
      const pad = Math.min(0.45, Math.max(0.2, Number(radius) || 0.35));
      const minX = PIER_CFG.x - PIER_CFG.halfW + 0.32 + pad;
      const maxX = PIER_CFG.x + PIER_CFG.halfW - 0.32 - pad;
      if (x < minX) return { x: minX, z, blocked: true, hitGuardrail: true, normalX: 1, normalZ: 0 };
      if (x > maxX) return { x: maxX, z, blocked: true, hitGuardrail: true, normalX: -1, normalZ: 0 };
    }
    return null;
  }

  if (collision && typeof collision.registerCustomSurfaceProvider === 'function') {
    collision.registerCustomSurfaceProvider('river-rush', { sampleSurface, resolveHorizontal });
  }

  // ---------- 7. 快捷键：跳过巡航 / 淘汰导播观战整活 (Q/E/1/2/3/Space) ----------
  function onKeyDown(e) {
    if (disposed) return;
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    // Escape 留给上层菜单/退出链路，仅 Space 跳过航拍
    if (phase === 'flyover' && e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      skipFlyover();
      return;
    }
    if (phase === 'spectating') {
      if (e.code === 'KeyQ') {
        e.preventDefault();
        cycleSpectateTarget(-1);
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        cycleSpectateTarget(1);
      } else if (e.code === 'Digit1') {
        e.preventDefault();
        triggerSpectateAction('cheer');
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        triggerSpectateAction('water');
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        triggerSpectateAction('taunt');
      } else if (e.code === 'Space') {
        e.preventDefault();
        completeElimination();
      }
      return;
    }
    if (phase === 'podium_wait' && e.code === 'Space') {
      e.preventDefault();
      finishWaitNow();
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, true);
  }

  // ---------- 8. 多人同步联机挂载 & 观战整活 ----------
  function attachMultiplayer({ multiplayer = null, remotePlayers = null } = {}) {
    if (unsubRushState) { unsubRushState(); unsubRushState = null; }
    if (unsubRushEvent) { unsubRushEvent(); unsubRushEvent = null; }
    mpClient = multiplayer || mpClient;
    remoteMgr = remotePlayers || remoteMgr;

    if (mpClient && typeof mpClient.onRushState === 'function') {
      unsubRushState = mpClient.onRushState((st) => {
        if (!st || disposed) return;
        mpRoomState = st;
        mpFinishers = Array.isArray(st.finishOrder) ? st.finishOrder : [];
        if (Number(st.finishDeadlineMs) > 0) podiumDeadlineMs = Number(st.finishDeadlineMs);

        const selfId = mpClient?.getSelfId?.();
        const amParticipant = Boolean(selfId && Array.isArray(st.participants) && st.participants.some((p) => p.id === selfId));

        // 集结圈人齐后服务端广播 countdown -> 所有在圈里的好友毫秒级同步落闸开冲！
        if (st.phase === 'countdown' && amParticipant && st.raceId !== activeRaceId) {
          activeRaceId = st.raceId;
          syncedStartMs = Number(st.startMs) || (getServerNowMs() + 3000);
          beginSyncedRaceLocally({ mode: st.mode === 'tv' ? 'tv' : 'party', synced: true });
        } else if (st.phase === 'rallying' && Array.isArray(st.rallied) && st.rallied.length > 0 && phase === 'idle') {
          const cnt = st.rallied.length;
          materials?.updateLedScreen?.(
            `集结中 · ${cnt} 位选手已进圈`,
            cnt >= 2 ? '全员即将同步发枪 · 冲刺搬大冰箱！' : '等待好友进圈或按 E 立刻开冲！',
            '#ffd426'
          );
        }
        emitState();
      });
    }

    if (mpClient && typeof mpClient.onRushEvent === 'function') {
      unsubRushEvent = mpClient.onRushEvent((ev) => {
        if (!ev || disposed) return;
        const selfId = mpClient?.getSelfId?.();
        if (ev.id && ev.id === selfId) return;

        if (ev.kind === 'wipeout') {
          pushDanmaku(`好友【${ev.nick}】${ev.reason || '扑通下江'}！水花 10 分！`, '#38bdf8');
          sound?.playSplash?.(0.9);
          materials?.updateLedScreen?.(`${ev.nick} 扑通落水!`, `止步 ${ev.stageName || '水上关卡'} · 全场欢笑`, '#ff4757');
        } else if (ev.kind === 'finish') {
          pushDanmaku(`好友【${ev.nick}】第 ${ev.rank || 1} 名撞响巨钟 (${Number(ev.timeSec || 0).toFixed(2)}s)！`, '#ffd426');
          vfx?.spawnBellShockwave?.(STAGE5_CFG.bell.x, stageY(STAGE5_CFG.bell.h), Z_CENTER);
          vfx?.spawnConfetti?.(FINISH_PODIUM.fridge.x, stageY(FINISH_PODIUM.h) + 3.0, Z_CENTER, 95);
          sound?.playFinishBell?.();
          bellSwingVel = 9.0;
          if (Number(ev.finishDeadlineMs) > 0) podiumDeadlineMs = Number(ev.finishDeadlineMs);
          materials?.updateLedScreen?.(`${ev.nick} 撞钟成功!`, `第 ${ev.rank || 1} 名 · 冲线倒计时开启！`, '#ccf73a');
        } else if (ev.kind === 'spectate_fx') {
          if (ev.fx === 'cheer') {
            vfx?.spawnConfetti?.(player?.position?.x ?? -300, (player?.position?.y ?? deckY) + 3.5, Z_CENTER, 70);
            sound?.playCrowdCheer?.();
            cheerBoostTimer = 4.0;
            pushDanmaku(`导播【${ev.nick}】放飞漫天礼炮应援！`, '#ccf73a');
          } else if (ev.fx === 'water') {
            vfx?.triggerPyroBurst?.(5.0);
            sound?.playWaterCannonJet?.();
            pushDanmaku(`导播【${ev.nick}】引爆全场 22m 冲天水幕起哄！`, '#38bdf8');
          } else if (ev.fx === 'taunt' && ev.text) {
            pushDanmaku(`【${ev.nick}】${ev.text}`, '#ffd426');
          }
        }
        emitState();
      });
    }
  }

  function getSpectateTargets() {
    const targets = [];
    const peers = remoteMgr?.getPeers?.() || [];
    for (const pr of peers) {
      if (pr && pr.x >= SURFACE_BOUNDS.minX && pr.x <= SURFACE_BOUNDS.maxX && pr.z >= 588 && pr.z <= 646) {
        targets.push({ id: pr.id, name: pr.nick || '在线好友', isFriend: true, x: pr.x, y: pr.y, z: pr.z });
      }
    }
    return targets;
  }

  function cycleSpectateTarget(delta = 1) {
    const list = getSpectateTargets();
    if (list.length === 0) return;
    spectateIdx = (spectateIdx + delta + list.length) % list.length;
    sound?.playUiClick?.();
    emitState();
  }

  function triggerSpectateAction(fx = 'cheer') {
    if (spectateFxCooldown > 0) return false;
    spectateFxCooldown = 2.4;
    const targets = getSpectateTargets();
    const tgt = targets.length ? targets[spectateIdx % targets.length] : null;
    const tx = tgt ? tgt.x : -260;
    const ty = tgt ? tgt.y + 3.0 : stageY(6.0);
    const tz = tgt ? tgt.z : Z_CENTER;

    if (fx === 'cheer') {
      vfx?.spawnConfetti?.(tx, ty, tz, 80);
      sound?.playCrowdCheer?.();
      cheerBoostTimer = 4.0;
      pushCallout('发射全场欢呼礼炮!', '#ccf73a');
      mpClient?.sendRush?.('spectate_fx', { fx: 'cheer' });
    } else if (fx === 'water') {
      vfx?.triggerPyroBurst?.(5.5);
      vfx?.spawnSplash?.(tx, tz, 1.8);
      sound?.playWaterCannonJet?.();
      pushCallout('触发冲天水幕起哄!', '#38bdf8');
      mpClient?.sendRush?.('spectate_fx', { fx: 'water' });
    } else {
      const line = SPECTATE_TAUNTS[Math.floor(Math.random() * SPECTATE_TAUNTS.length)];
      pushDanmaku(`导播吐槽：${line}`, '#ffd426');
      sound?.playUiClick?.();
      mpClient?.sendRush?.('spectate_fx', { fx: 'taunt', text: line });
    }
    emitState();
    return true;
  }

  // ---------- 9. 开赛、跳过巡航、退出与回 1802 公寓 ----------
  function beginCountdownFromFlyover() {
    phase = 'countdown';
    countdown = syncedStartMs > 0 ? Math.max(0.8, (syncedStartMs - getServerNowMs()) / 1000) : COUNTDOWN_DURATION;
    lastCountdownInt = Math.ceil(countdown) + 1;
    teleportPlayer(START_RUN_X, deckY + 0.08, Z_CENTER, Math.PI * 0.5);
    restorePlayerControlBehind(Math.PI * 0.5);
    syncCoursePhysics(true);
    arena?.setStartLights?.(0, false);
    materials?.updateLedScreen?.('3-2-1 准备冲刺!', sloganText, '#ffd426');
    pushCommentary('全员各就各位！液压挡栏即将落下，一起冲向 22m 黄金巨钟！', '现场主持 · 阿飞');
    emitState();
  }

  function skipFlyover() {
    if (disposed || phase !== 'flyover') return false;
    sound?.playUiClick?.();
    beginCountdownFromFlyover();
    return true;
  }

  function beginSyncedRaceLocally({ mode = 'party', slogan = null, skipFlyover: skipFly = false, synced = false } = {}) {
    modeId = mode === 'tv' ? 'tv' : 'party';
    if (typeof slogan === 'string' && slogan.trim()) {
      sloganText = slogan.trim().slice(0, 28);
    }
    lastStageVoiceMs = 0;
    stopHostVoice();

    if (player?.mode && player.mode !== 'foot') {
      player.dismount?.({ silent: true });
      player.recallAllVehicles?.({ silent: true });
    }

    // 重置全部赛局数据
    elapsedSec = 0;
    penaltySec = 0;
    falls = 0;
    activeCheckpoint = 0;
    maxStageReached = 1;
    lastAnnouncedStage = 0;
    flowCombo = 0;
    flowComboTimer = 0;
    hitStopTimer = 0;
    wulingBoostTimer = 0;
    trampolineFlightTimer = 0;
    hitCooldown = 0;
    nearMissCooldown = 0;
    bumpCooldown = 0;
    wetSlipSfxCd = 0;
    shakeIntensity = 0;
    wasOnStage1Pad = false;
    lastStage1PadIdx = -1;
    wulingRampLaunched = false;
    highSweeperCleared = false;
    onHydroSlideNow = false;
    lastResult = null;
    callout = null;
    calloutTimer = 0;
    contextHint = null;
    danmaku = [];
    danmakuTimer = 1.2;
    cheerBoostTimer = 4.0;
    podiumDeadlineMs = 0;
    stageEntryTimes = [0, null, null, null, null];
    stageSplits = [];
    ghostRecording = [];
    ghostRecordAccum = 0;
    ghostPlayback = readGhostSamples();
    ghostProgress = ghostEnabled && ghostPlayback.length >= 2 ? 0 : null;
    ghostAvatar.visible = Boolean(ghostEnabled && ghostPlayback.length >= 2);
    if (ghostAvatar.visible) {
      ghostAvatar.position.set(START_RUN_X, deckY + 0.08, Z_CENTER);
      ghostAvatar.rotation.y = Math.PI * 0.5;
    }

    for (let i = 0; i < STAGE1_PADS.length; i++) {
      stage1Sinks[i] = 0;
      stage1StandSec[i] = 0;
      stage1BouncePulse[i] = 0;
    }
    stage4TrampolinePulse = 0;

    arena?.setCheckpointLit?.(0, false);
    arena?.setCheckpointLit?.(1, false);
    arena?.setStartLights?.(0, false);

    const friendCount = Math.max(0, (mpRoomState?.participants?.length || 1) - 1);

    teleportPlayer(START_RUN_X, deckY + 0.08, Z_CENTER, Math.PI * 0.5);
    lastPlayerX = START_RUN_X;
    clearCameraEffects();
    syncCoursePhysics(true);
    player?.setWaterSplashState?.(false);

    if (skipFly || synced) {
      beginCountdownFromFlyover();
    } else {
      phase = 'flyover';
      flyoverTimer = 0;
      player?.setEnabled?.(false, { keepAvatarVisible: true });
      contextHint = { key: 'Space', label: '跳过航拍' };
    }

    sound?.setBgmMood?.('rush');
    sound?.playCrowdCheer?.();
    materials?.updateLedScreen?.('男生女生向前冲 · LIVE', sloganText, '#ccf73a');

    pushCommentary(
      friendCount > 0
        ? `好友同场开冲！共 ${friendCount + 1} 位好友同台抢搬 1802 双门大冰箱！`
        : `欢迎来到《男生女生向前冲 · 百里柳江超级冲关》！准备起跑，目标 22m 黄金大钟！`,
      '现场主持 · 阿飞'
    );
    pushDanmaku(`前方高能！「${sloganText}」`, '#ccf73a');
    emitState();
    return getState();
  }

  function startRun(opts = {}) {
    if (disposed) return getState();
    const reqMode = opts?.mode === 'tv' ? 'tv' : 'party';
    if (typeof opts?.ghostEnabled === 'boolean') ghostEnabled = opts.ghostEnabled;

    // 若联机且集结圈内有多位好友，广播全员同步开赛！
    const ralliedCount = mpRoomState?.rallied?.length || 0;
    if (mpClient?.isConnected?.() && ralliedCount >= 2 && !opts?.localOnly) {
      mpClient.sendRush('start_now', { mode: reqMode });
      return getState();
    }
    syncedStartMs = 0;
    return beginSyncedRaceLocally({
      mode: reqMode,
      slogan: opts?.slogan,
      skipFlyover: Boolean(opts?.skipFlyover),
      synced: false,
    });
  }

  function startFromRally(mode = null) {
    const reqMode = mode === 'tv' ? 'tv' : mode === 'party' ? 'party' : modeId;
    if (mpClient?.isConnected?.() && (mpRoomState?.rallied?.length || 0) >= 2) {
      mpClient.sendRush('start_now', { mode: reqMode });
      return true;
    }
    startRun({ mode: reqMode, skipFlyover: false });
    return true;
  }

  // 安全舞台退场落点（严格位于起点木平台 walkable 区域内，距集结圈心 (-410.5, 615.0) 约 11.4m > 10m，
  // 且远离热身蹦跳垫 (-418.0, 622.2 r=1.85)、主持台 (-417.5, 607.2) 与西侧护栏 (-425.92)）
  const SAFE_STAGE_EXIT_X = -421.5;
  const SAFE_STAGE_EXIT_Z = Z_CENTER + 3.0;
  const SAFE_SHORE_EXIT_X = PIER_CFG.x; // -422.0
  const SAFE_SHORE_EXIT_Z = 518.0;
  const RALLY_REENTRY_COOLDOWN_SEC = 1.8;

  function releasePointerLockSafely() {
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {}
    }
  }

  function resolveShoreExitY() {
    const sampled = collision?.sampleWalkableY?.(SAFE_SHORE_EXIT_X, SAFE_SHORE_EXIT_Z, PIER_CFG.topY);
    if (sampled && Number.isFinite(sampled.y) && !sampled.inWaterBlocked && !sampled.isWaterVoid) {
      return sampled.y + 0.08;
    }
    return PIER_CFG.topY + 0.08;
  }

  function abortRun(opts = {}) {
    if (disposed) return getState();
    const mode = typeof opts === 'string' ? (opts === 'shore' ? 'shore' : 'stage') : opts?.mode === 'shore' ? 'shore' : 'stage';
    const wasActive = phase !== 'idle';
    phase = 'idle';
    flyoverTimer = 0;
    countdown = 0;
    wipeoutTimer = 0;
    celebrationTimer = 0;
    wulingBoostTimer = 0;
    trampolineFlightTimer = 0;
    flowCombo = 0;
    flowComboTimer = 0;
    callout = null;
    contextHint = null;
    syncedStartMs = 0;
    podiumDeadlineMs = 0;
    localInRallyCircle = false;
    rallyReentryCooldown = RALLY_REENTRY_COOLDOWN_SEC;
    ghostAvatar.visible = false;
    vfx?.setLeaderPosition?.(0, 0, 0, false);
    clearCameraEffects();
    syncCoursePhysics(false);
    player?.setInputLocked?.(false);
    player?.setWaterSplashState?.(false);
    releasePointerLockSafely();
    arena?.setStartLights?.(5, true);
    arena?.setRallyVisual?.((mpRoomState?.rallied?.length || 0) >= 2, false);
    stopHostVoice();
    sound?.setBgmMood?.('auto');
    mpClient?.sendRush?.('leave_race', {});
    mpClient?.sendRush?.('leave_rally', {});
    materials?.updateLedScreen?.('男生女生向前冲 · 开放游乐场', '随时免费玩机关 · 踩发光圈即可开赛', '#38bdf8');

    if (mode === 'shore') {
      const shoreY = resolveShoreExitY();
      teleportPlayer(SAFE_SHORE_EXIT_X, shoreY, SAFE_SHORE_EXIT_Z, 0.24);
      restorePlayerControlBehind(0.24);
      hud?.toast?.('已退出《男生女生向前冲》，返回风情港岸边观景台！', 2400);
    } else if (wasActive) {
      teleportPlayer(SAFE_STAGE_EXIT_X, deckY + 0.08, SAFE_STAGE_EXIT_Z, Math.PI * 0.5);
      restorePlayerControlBehind(Math.PI * 0.5);
      hud?.toast?.('已退出本轮冲关！沿北侧「出口」木栈桥可步行返岸，或按 Esc 点「直接返回岸边」', 3600);
    }
    emitState();
    return getState();
  }

  function teleportToApartment() {
    if (disposed) return false;
    abortRun();
    syncCoursePhysics(false);
    if (typeof onGoHome === 'function') return Boolean(onGoHome());
    return false;
  }

  function isOnVenue(pos = null) {
    const p = pos || player?.position || null;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
    return (
      p.x >= SURFACE_BOUNDS.minX &&
      p.x <= SURFACE_BOUNDS.maxX &&
      p.z >= 522.0 &&
      p.z <= SURFACE_BOUNDS.maxZ
    );
  }

  function isNearKiosk(pos) {
    if (!pos) return false;
    const px = Number(pos.x) || 0;
    const pz = Number(pos.z) || 0;
    const dPierSq = (px - PIER_CFG.x) ** 2 + (pz - 516.5) ** 2;
    if (dPierSq <= 6.5 * 6.5) return true;
    const dRallySq = (px - START_PLAZA.rallyCenter.x) ** 2 + (pz - START_PLAZA.rallyCenter.z) ** 2;
    if (dRallySq <= (START_PLAZA.rallyCenter.r + 1.5) ** 2) return true;
    const dHostSq = (px - START_PLAZA.hostPos.x) ** 2 + (pz - START_PLAZA.hostPos.z) ** 2;
    return dHostSq <= 7.0 * 7.0;
  }

  // ---------- 10. 结算逻辑（5 大奇观分段 + 1802 室实体大冰箱/铜钟/车模奖励） ----------
  function finalizeStageSplits(finalTotalSec) {
    const pbSplits = bestRecord?.splits || null;
    const out = [];
    for (let i = 0; i < 5; i++) {
      const st = STAGES[i];
      const enter = stageEntryTimes[i];
      const exit = i < 4 ? stageEntryTimes[i + 1] : finalTotalSec;
      const splitSec = Number.isFinite(exit) ? Number(exit.toFixed(2)) : null;
      const durationSec = Number.isFinite(enter) && Number.isFinite(exit) ? Number(Math.max(0, exit - enter).toFixed(2)) : null;
      const prevPbDur = pbSplits && pbSplits[i] && Number.isFinite(pbSplits[i].durationSec) ? pbSplits[i].durationSec : null;
      const deltaPbSec = durationSec !== null && prevPbDur !== null ? Number((durationSec - prevPbDur).toFixed(2)) : null;
      out.push({ id: st.id, shortName: st.shortName, icon: st.icon, splitSec, durationSec, deltaPbSec });
    }
    stageSplits = out;
    return out;
  }

  function completeElimination() {
    if (disposed || phase === 'idle' || phase === 'finished' || phase === 'eliminated') return;
    const curStage = getCurrentStage();
    const totalSec = Number((elapsedSec + penaltySec).toFixed(2));
    const consolationEligible = maxStageReached >= REWARDS.consolationMinStage;
    const earningsMult = Number(progressStore?.getEarningsMultiplier?.()) || 1;
    const pulseBonus = cityPulse?.getActiveBonusFor?.('riverrush', VENUE_CENTER) || null;
    const pulseMult = Number(pulseBonus?.mult) > 1 ? Number(pulseBonus.mult) : 1;
    const luckMult = getGlobalLuckMult();
    const consolationCoins = consolationEligible
      ? Math.round(REWARDS.consolationCoins * earningsMult * pulseMult * luckMult)
      : 0;
    const luosifenCount = consolationEligible ? 1 : 0;

    if (consolationCoins > 0) {
      progressStore?.addCoins?.(consolationCoins, 'river_rush:consolation');
      progressStore?.addXp?.(15);
    }
    if (luosifenCount > 0) awardInventoryItem(progressStore, 'luosifen_gift', luosifenCount);

    phase = 'eliminated';
    localInRallyCircle = false;
    rallyReentryCooldown = RALLY_REENTRY_COOLDOWN_SEC;
    clearCameraEffects();
    syncCoursePhysics(false);
    player?.setInputLocked?.(false);
    player?.setWaterSplashState?.(false);
    releasePointerLockSafely();
    sound?.setBgmMood?.('auto');
    mpClient?.sendRush?.('leave_rally', {});
    arena?.setRallyVisual?.((mpRoomState?.rallied?.length || 0) >= 2, false);
    teleportPlayer(SAFE_STAGE_EXIT_X, deckY + 0.08, SAFE_STAGE_EXIT_Z, Math.PI * 0.5);
    restorePlayerControlBehind(Math.PI * 0.5);

    const standings = collectLiveStandings();
    const myRank = Math.max(1, standings.findIndex((s) => s.isSelf) + 1);
    const splits = finalizeStageSplits(totalSec);
    lastResult = {
      eliminated: true,
      elapsedSec: totalSec,
      timeSec: totalSec,
      penaltySec: Number(penaltySec.toFixed(2)),
      falls,
      rank: myRank,
      totalRacers: standings.length,
      standings: standings.slice(0, 7),
      stageIndex: curStage.index,
      stageName: curStage.name,
      stageSplits: splits,
      slogan: sloganText,
      mode: modeId,
      reward: consolationCoins,
      coins: consolationCoins,
      luosifenCount,
      fridgeUnlocked: false,
      unlockedAwards: [],
      leaderboard: cachedLeaderboard.all.slice(),
      leaderboardMeta: snapshotLeaderboardMeta(),
    };

    materials?.updateLedScreen?.(
      '三心耗尽 · 遗憾淘汰',
      consolationEligible ? `保底 +¥${consolationCoins} + 螺蛳粉×1` : `止步 ${curStage.shortName}`,
      '#ff4757'
    );
    pushCommentary(
      consolationEligible
        ? `扑通水花 10 分！止步「${curStage.shortName}」，送上保底 ¥${consolationCoins} + 螺蛳粉一碗压压惊！`
        : `哎呀扑通下柳江啦！止步「${curStage.shortName}」，大冰箱在终点等你二刷！`,
      '毒舌搭档 · 螺姐'
    );
    emitState();
  }

  function finalizeVictoryReport() {
    const totalSec = Number((elapsedSec + penaltySec).toFixed(2));
    const prevBestSec = bestRecord.timeSec;
    const isNewBest = prevBestSec === null || totalSec < prevBestSec;
    const ghostDeltaSec = prevBestSec !== null ? Number((totalSec - prevBestSec).toFixed(2)) : null;

    let medalTier = 'bronze';
    let medalLabel = '铜牌完赛';
    let reward = REWARDS.bronzeCoins;
    let luosifenCount = 0;
    let title = '';

    if (totalSec <= TRACK_MEDALS.goldSec) {
      medalTier = 'gold';
      medalLabel = '金牌冲关王';
      reward = REWARDS.goldCoins;
      luosifenCount = 1;
      title = '百里柳江飞鱼王';
    } else if (totalSec <= TRACK_MEDALS.silverSec) {
      medalTier = 'silver';
      medalLabel = '银牌飞毛腿';
      reward = REWARDS.silverCoins;
      luosifenCount = 1;
    }

    const oneLifeGold = modeId === 'tv' && falls === 0 && medalTier === 'gold';
    if (isNewBest || oneLifeGold) {
      reward = Math.max(reward, REWARDS.recordBonusCoins);
      title = '冰箱搬运总冠军';
    }

    const todayKey = getTodayDateKey();
    const isFirstDailyClear = !sessionFirstClearClaimed && rushStats.lastDailyBonusDate !== todayKey;
    const rawDailyBonus = isFirstDailyClear ? Number(REWARDS.firstDailyBonus || 0) : 0;
    if (isFirstDailyClear) {
      sessionFirstClearClaimed = true;
      rushStats.lastDailyBonusDate = todayKey;
    }

    const earningsMult = Number(progressStore?.getEarningsMultiplier?.()) || 1;
    const pulseBonus = cityPulse?.getActiveBonusFor?.('riverrush', VENUE_CENTER) || null;
    const pulseMult = Number(pulseBonus?.mult) > 1 ? Number(pulseBonus.mult) : 1;
    const luckMult = getGlobalLuckMult();
    const baseReward = reward + rawDailyBonus;
    reward = Math.max(1, Math.round(baseReward * earningsMult * pulseMult * luckMult));
    const dailyBonus = rawDailyBonus > 0 ? Math.round(rawDailyBonus * earningsMult * pulseMult * luckMult) : 0;

    const splits = finalizeStageSplits(totalSec);
    if (isNewBest) {
      bestRecord = { timeSec: totalSec, splits };
      saveBestRecord(totalSec, splits);
      if (ghostRecording.length >= 2) saveGhostSamples(ghostRecording);
    }

    rushStats.totalClears += 1;
    if (medalTier === 'gold') rushStats.goldClears += 1;
    saveRushStats(rushStats);

    const unlockedAwards = [];
    // 电视正赛 3 颗红心公平赛制：保有红心完赛即可抱走 1802 冠军大冰箱！
    const earnedFridge = modeId === 'tv' && falls < TV_MAX_HEARTS;
    if (earnedFridge) {
      fridgeUnlocked = true;
      if ((progressStore?.getInventoryCount?.('decor_champion_fridge') || 0) <= 0) {
        awardInventoryItem(progressStore, 'decor_champion_fridge', 1);
      }
      unlockedAwards.push('decor_champion_fridge');
      onDecorUnlocked?.('decor_champion_fridge');
    }
    if (rushStats.totalClears >= REWARDS.bellTrophyClears) {
      if ((progressStore?.getInventoryCount?.('trophy_river_bell') || 0) <= 0) {
        awardInventoryItem(progressStore, 'trophy_river_bell', 1);
        unlockedAwards.push('trophy_river_bell');
        onDecorUnlocked?.('trophy_river_bell');
      }
    }
    if (rushStats.goldClears >= 2) {
      if ((progressStore?.getInventoryCount?.('decor_rush_wuling_trophy') || 0) <= 0) {
        awardInventoryItem(progressStore, 'decor_rush_wuling_trophy', 1);
        unlockedAwards.push('decor_rush_wuling_trophy');
        onDecorUnlocked?.('decor_rush_wuling_trophy');
      }
    }

    progressStore?.addCoins?.(reward, 'river_rush:clear');
    progressStore?.addXp?.(35);
    if (luosifenCount > 0) awardInventoryItem(progressStore, 'luosifen_gift', luosifenCount);

    const standings = collectLiveStandings();
    const myRank = Math.max(1, standings.findIndex((s) => s.isSelf) + 1);

    phase = 'finished';
    cheerBoostTimer = 8.0;
    clearCameraEffects();
    syncCoursePhysics(false);
    releasePointerLockSafely();
    teleportPlayer(-178.4, stageY(FINISH_PODIUM.h) + 0.85, Z_CENTER, -Math.PI * 0.5);
    restorePlayerControlBehind(-Math.PI * 0.5);

    lastResult = {
      eliminated: false,
      elapsedSec: totalSec,
      timeSec: totalSec,
      penaltySec: Number(penaltySec.toFixed(2)),
      falls,
      rank: myRank,
      totalRacers: standings.length,
      standings: standings.slice(0, 7),
      stageIndex: 6,
      stageName: STAGES[5].name,
      stageSplits: splits,
      medal: medalTier,
      medalTier,
      medalLabel,
      reward,
      coins: reward,
      dailyBonus,
      pulseMult,
      earningsMult,
      luosifenCount,
      title,
      isNewBest,
      prevBestSec,
      ghostDeltaSec,
      slogan: sloganText,
      mode: modeId,
      fridgeUnlocked: earnedFridge,
      unlockedAwards,
      leaderboard: cachedLeaderboard.all.slice(),
      leaderboardMeta: snapshotLeaderboardMeta(),
    };

    vfx?.spawnConfetti?.(fridgeSpec.x, stageY(FINISH_PODIUM.h) + 3.2, Z_CENTER, 160);
    vfx?.triggerPyroBurst?.(8.0);
    sound?.playCrowdCheer?.();
    sound?.playMissionSuccess?.();
    sound?.setBgmMood?.('auto');

    materials?.updateLedScreen?.(
      earnedFridge ? '冠军诞生 · 抱走大冰箱!' : `第 ${myRank} 名撞钟 · ${totalSec.toFixed(2)}s`,
      `${medalLabel} · +¥${reward} 柳州币`,
      '#ccf73a'
    );
    pushCommentary(
      earnedFridge
        ? `凌空撞响 22m 黄金大钟！！零落水斩获豪华双门大冰箱，已火速送达 1802 室！`
        : `漂亮撞钟！全场第 ${myRank}/${standings.length} 名，用时 ${totalSec.toFixed(2)}s 荣获「${medalLabel}」，入账 +¥${reward}！`,
      '现场主持 · 阿飞'
    );
    emitState();

    // 异步上报真实全服榜单（离线或未登录游客安全静默，不影响本地结算与 PB 幽灵）
    const finalSec = totalSec;
    const runMode = modeId;
    const runFalls = falls;
    const resultRef = lastResult;
    if (lbClient && typeof lbClient.submitScore === 'function') {
      Promise.resolve()
        .then(() =>
          lbClient.submitScore({
            board: 'river_rush',
            score: Number(finalSec.toFixed(2)),
            tieBreaker: runFalls === 0 ? 1 : 0,
            meta: { mode: runMode, falls: runFalls },
          })
        )
        .then((res) => {
          if (disposed || !res || !res.ok) return;
          const top5All = Array.isArray(res.top5All) ? res.top5All : cachedLeaderboard.all;
          const top5Weekly = Array.isArray(res.top5Weekly) ? res.top5Weekly : cachedLeaderboard.weekly;
          cachedLeaderboard = {
            all: top5All.slice(),
            weekly: top5Weekly.slice(),
            myAllRank: Number.isFinite(Number(res.allRank)) ? Number(res.allRank) : null,
            myWeeklyRank: Number.isFinite(Number(res.weeklyRank)) ? Number(res.weeklyRank) : null,
            isNewAllBest: Boolean(res.isNewAllBest),
            isNewWeeklyBest: Boolean(res.isNewWeeklyBest),
            loaded: true,
          };
          const metaSnap = snapshotLeaderboardMeta();
          if (resultRef && lastResult === resultRef) {
            resultRef.leaderboard = metaSnap.all;
            resultRef.leaderboardMeta = metaSnap;
          }
          notifyLeaderboardUpdated(metaSnap, res);
          emitState();
        })
        .catch(() => {});
    }
  }

  function finishWaitNow() {
    if (phase !== 'podium_wait') return;
    finalizeVictoryReport();
  }

  // ---------- 11. PB 幽灵录制与回放 ----------
  function updatePbGhost(dt, pos) {
    if (pos) {
      ghostRecordAccum += dt;
      if (ghostRecordAccum >= 0.2 && ghostRecording.length < 700) {
        ghostRecordAccum -= 0.2;
        ghostRecording.push([
          Number(elapsedSec.toFixed(2)),
          Number(pos.x.toFixed(2)),
          Number(pos.y.toFixed(2)),
          Number(pos.z.toFixed(2)),
          Number((player?.facingYaw ?? Math.PI * 0.5).toFixed(2)),
        ]);
      }
    }
    if (!ghostEnabled || ghostPlayback.length < 2) {
      ghostAvatar.visible = false;
      ghostProgress = null;
      return;
    }
    ghostAvatar.visible = true;
    const t = elapsedSec;
    let hi = ghostPlayback.length - 1;
    for (let i = 1; i < ghostPlayback.length; i++) {
      if (ghostPlayback[i][0] >= t) {
        hi = i;
        break;
      }
    }
    const lo = Math.max(0, hi - 1);
    const a = ghostPlayback[lo];
    const b = ghostPlayback[hi];
    const alpha = THREE.MathUtils.clamp((t - a[0]) / Math.max(0.001, b[0] - a[0]), 0, 1);
    const gx = THREE.MathUtils.lerp(a[1], b[1], alpha);
    const gy = THREE.MathUtils.lerp(a[2], b[2], alpha);
    const gz = THREE.MathUtils.lerp(a[3], b[3], alpha);
    const turn = b[4] - a[4];
    const gyaw = a[4] + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
    ghostAvatar.position.set(gx, gy, gz);
    ghostAvatar.rotation.y = gyaw;
    ghostAvatar.userData?.animate?.(dt, { speed: t < b[0] ? 7.5 : 0, grounded: true });
    ghostProgress = computeProgressAtX(gx);
  }

  let lastAppliedTod = null;
  let lastAppliedNightGlow = -1;
  let wasFarSleeping = false;
  const _obsStateScratch = {
    gateDropT: 1,
    stage1Sinks,
    stage1BouncePulse,
    stage2BowlAngles,
    stage2Gloves,
    stage3SweeperAngles,
    stage3BoostActive,
    stage3RollerAngles,
    stage3Cannons,
    stage4TrampolinePulse: 0,
    stage4BagAngles,
    stage5FloodActive: false,
    stage5FloodAlpha: 0.28,
    bellSwing: { angle: 0, glow: 0 },
    isFarSleep: false,
  };

  function applyTimeOfDayIfDirty(tod, nightGlow) {
    const ng = Number.isFinite(nightGlow) ? nightGlow : -1;
    if (tod === lastAppliedTod && Math.abs(ng - lastAppliedNightGlow) < 0.002) return;
    lastAppliedTod = tod;
    lastAppliedNightGlow = ng;
    materials?.setTimeOfDay?.(tod, nightGlow);
    arena?.setTimeOfDay?.(tod, nightGlow);
  }

  // ---------- 12. 每帧主更新循环（服务端同频时钟 + 顿帧 + 物理交互 + 导演镜头） ----------
  function update(dt, env = null) {
    if (disposed) return;
    const safeDt = Math.min(0.1, Math.max(0.001, Number(dt) || 0.016));
    simTime += safeDt;

    // 100% 服务端对齐的世界机关时钟（多人好友看到的机关位置分毫不差！）
    worldClockSec = ((getServerNowMs() - CLOCK_EPOCH_MS) % 86400000) / 1000;

    let isFarSleep = false;
    let camDistToVenue = 0;
    if (engine?.camera?.position && phase === 'idle') {
      const cp = engine.camera.position;
      camDistToVenue = Math.hypot(cp.x - VENUE_CENTER.x, cp.z - VENUE_CENTER.z);
      isFarSleep = camDistToVenue > FAR_SLEEP_DIST;
    }

    if (rallyReentryCooldown > 0) {
      rallyReentryCooldown = Math.max(0, rallyReentryCooldown - safeDt);
    }

    if (env && typeof env.timeOfDay === 'string') {
      applyTimeOfDayIfDirty(env.timeOfDay, env.nightGlow);
    }

    const pos = player?.position || null;
    // 在水上乐园范围内自动启用丝滑街机冲关手感，离开即还原普通大世界步行手感！
    const insideWaterpark = Boolean(
      pos &&
      pos.x >= SURFACE_BOUNDS.minX &&
      pos.x <= SURFACE_BOUNDS.maxX &&
      pos.z >= 588 &&
      pos.z <= 646 &&
      (player?.mode === 'foot' || !player?.mode)
    );

    // 远距休眠（>300m 且非游玩态）：真正跳过全部 5 关机关运动学、动态碰撞体同步与粒子更新
    if (isFarSleep && !insideWaterpark) {
      syncStartGateCollider(false);
      syncCoursePhysics(false);
      if (!wasFarSleeping) {
        wasFarSleeping = true;
        if (activeGloveColliderIds.size > 0) {
          for (const id of activeGloveColliderIds) {
            collision?.removeDynamicOBB?.(id);
          }
          activeGloveColliderIds.clear();
        }
        for (let i = 0; i < STAGE3_CFG.cannons.length; i++) {
          vfx?.setCannonActive?.(i, false);
          stage3Cannons[i].firing = false;
          stage3Cannons[i].prevFiring = false;
        }
        if (localInRallyCircle) {
          localInRallyCircle = false;
          mpClient?.sendRush?.('leave_rally', {});
          emitState();
        }
        stageShowIntensity = 0;
        stageCelebrateLightTimer = 0;
        materials?.setShowIntensity?.(0);
        arena?.setShowIntensity?.(0);
        materials?.update?.(safeDt, worldClockSec, true);
        vfx?.update?.(safeDt, worldClockSec, true);
      }
      return;
    }
    wasFarSleeping = false;

    // 0.065s 漫画打击顿帧（被重拳/大风车/大沙包轰中那一瞬的爽脆停顿！）
    if (hitStopTimer > 0) {
      hitStopTimer = Math.max(0, hitStopTimer - safeDt);
      return;
    }

    let localTimeScale = 1.0;
    if (phase === 'wipeout') {
      localTimeScale = 0.65;
    } else if (phase === 'celebration') {
      localTimeScale = 0.28;
    }
    const effDt = safeDt * localTimeScale;

    if (hitCooldown > 0) hitCooldown = Math.max(0, hitCooldown - safeDt);
    if (nearMissCooldown > 0) nearMissCooldown = Math.max(0, nearMissCooldown - safeDt);
    if (bumpCooldown > 0) bumpCooldown = Math.max(0, bumpCooldown - safeDt);
    if (spectateFxCooldown > 0) spectateFxCooldown = Math.max(0, spectateFxCooldown - safeDt);
    if (wetSlipSfxCd > 0) wetSlipSfxCd = Math.max(0, wetSlipSfxCd - safeDt);
    if (cheerBoostTimer > 0) cheerBoostTimer = Math.max(0, cheerBoostTimer - safeDt);
    if (wulingBoostTimer > 0) wulingBoostTimer = Math.max(0, wulingBoostTimer - safeDt);
    if (trampolineFlightTimer > 0) trampolineFlightTimer = Math.max(0, trampolineFlightTimer - safeDt);
    if (shakeIntensity > 0) shakeIntensity = Math.max(0, shakeIntensity - safeDt * 1.6);
    if (flowComboTimer > 0) {
      flowComboTimer -= safeDt;
      if (flowComboTimer <= 0) flowCombo = 0;
    }
    if (calloutTimer > 0) {
      calloutTimer -= safeDt;
      if (calloutTimer <= 0) callout = null;
    }

    if (stageCelebrateLightTimer > 0) {
      stageCelebrateLightTimer = Math.max(0, stageCelebrateLightTimer - safeDt);
    }
    // 舞台扫空灯仅在开赛冲关 / 终点拍钟庆祝时柔和点亮，平时漫游完全关闭不抢江景！
    const isActiveRacePhase =
      phase === 'flyover' ||
      phase === 'countdown' ||
      phase === 'running' ||
      phase === 'wipeout' ||
      phase === 'spectating' ||
      phase === 'podium_wait';
    const isVictoryCelebration = phase === 'celebration' || stageCelebrateLightTimer > 0;
    const targetStageShow = isVictoryCelebration ? 1.0 : isActiveRacePhase ? 0.55 : 0.0;
    stageShowIntensity += (targetStageShow - stageShowIntensity) * Math.min(1, safeDt * 2.8);
    if (targetStageShow === 0 && stageShowIntensity < 0.005) stageShowIntensity = 0;
    materials?.setShowIntensity?.(stageShowIntensity);
    arena?.setShowIntensity?.(stageShowIntensity);

    materials?.update?.(effDt, worldClockSec, isFarSleep);

    // 1. 起跑液压挡栏：仅在 flyover / countdown 时升起阻挡，平时（idle）全开放给单人和好友自由试玩！
    const gateClosed = phase === 'flyover' || phase === 'countdown';
    gateDropT += ((gateClosed ? 0 : 1) - gateDropT) * Math.min(1, safeDt * 12);
    syncStartGateCollider(gateClosed);

    syncCoursePhysics(insideWaterpark || phase === 'running' || phase === 'countdown');

    // 2. 更新全部 5 大奇观机关（完全由 worldClockSec 确定性驱动！）
    // Stage 1 紫荆弹跳垫
    let onStage1PadNow = false;
    let curStage1PadIdx = -1;
    for (let i = 0; i < STAGE1_PADS.length; i++) {
      const pad = STAGE1_PADS[i];
      const pz = Z_CENTER + pad.dz;
      const standing =
        pos &&
        (pos.x - pad.x) ** 2 + (pos.z - pz) ** 2 <= (pad.r + 0.14) ** 2 &&
        Math.abs(pos.y - (stageY(pad.h) - stage1Sinks[i])) <= 0.72;
      if (standing) {
        onStage1PadNow = true;
        curStage1PadIdx = i;
        stage1StandSec[i] += effDt;
        const targetSink =
          stage1StandSec[i] > STAGE1_CFG.sinkLimitSec
            ? 0.92
            : Math.min(STAGE1_CFG.sinkMax, stage1StandSec[i] * 0.25);
        stage1Sinks[i] += (targetSink - stage1Sinks[i]) * Math.min(1, effDt * 8);
      } else {
        stage1StandSec[i] = Math.max(0, stage1StandSec[i] - effDt * 2.2);
        stage1Sinks[i] += (0 - stage1Sinks[i]) * Math.min(1, effDt * 6.5);
      }
      if (stage1BouncePulse[i] > 0) stage1BouncePulse[i] = Math.max(0, stage1BouncePulse[i] - effDt * 3.8);
    }
    if (wasOnStage1Pad && !onStage1PadNow && pos && pos.y > deckY + 0.45 && lastStage1PadIdx >= 0) {
      stage1BouncePulse[lastStage1PadIdx] = 1.0;
      const prevPad = STAGE1_PADS[lastStage1PadIdx];
      const coreHit = (pos.x - prevPad.x) ** 2 + (pos.z - (Z_CENTER + prevPad.dz)) ** 2 <= (prevPad.r * 0.65) ** 2;
      if (coreHit) addFlowCombo('紫荆连弹!', '#ccf73a');
      sound?.playInflatableBounce?.(flowCombo);
    }
    wasOnStage1Pad = onStage1PadNow;
    lastStage1PadIdx = curStage1PadIdx;

    // Stage 2 螺蛳粉旋转碗 & 4 记弹簧巨拳
    for (let i = 0; i < STAGE2_CFG.bowls.length; i++) {
      stage2BowlAngles[i] = worldClockSec * STAGE2_CFG.bowls[i].omega;
    }
    for (let i = 0; i < STAGE2_CFG.gloves.length; i++) {
      const gCfg = STAGE2_CFG.gloves[i];
      const cyc = (worldClockSec + gCfg.phase) % STAGE2_CFG.gloveCycleSec;
      let ext = 0;
      let warning = false;
      let punching = false;
      if (cyc < STAGE2_CFG.gloveWarnSec) {
        warning = true;
        ext = 0.08 * Math.sin((cyc / STAGE2_CFG.gloveWarnSec) * Math.PI * 6);
      } else if (cyc < STAGE2_CFG.gloveWarnSec + STAGE2_CFG.glovePunchSec) {
        punching = true;
        const p = (cyc - STAGE2_CFG.gloveWarnSec) / STAGE2_CFG.glovePunchSec;
        ext = p < 0.32 ? p / 0.32 : 1.0 - ((p - 0.32) / 0.68) * 0.22;
      } else if (cyc < STAGE2_CFG.gloveWarnSec + STAGE2_CFG.glovePunchSec + 0.55) {
        const r = (cyc - STAGE2_CFG.gloveWarnSec - STAGE2_CFG.glovePunchSec) / 0.55;
        ext = Math.max(0, 0.78 * (1 - r));
      }
      stage2Gloves[i].extend = ext;
      stage2Gloves[i].warn = warning ? 1 : 0;
      stage2Gloves[i].warning = warning;
      stage2Gloves[i].punching = punching;

      const punchDir = -gCfg.side;
      const wallZ = Z_CENTER + gCfg.side * 6.35;
      const headZ = wallZ + punchDir * (STAGE2_CFG.gloveRetractOffset + ext * STAGE2_CFG.gloveExtendDist);
      const gloveY = stageY(STAGE2_CFG.gloveH);
      syncGloveCollider(
        `river-rush-glove-${i}`,
        !isFarSleep && ext > 0.22,
        gCfg.x,
        headZ,
        STAGE2_CFG.gloveRadius,
        STAGE2_CFG.gloveRadius + 0.2,
        gloveY - STAGE2_CFG.gloveRadius,
        gloveY + STAGE2_CFG.gloveRadius
      );
    }

    // Stage 3 巨型旋转风车 + 五菱绿波带 + 爆辣糖果滚筒 + 双塔高压水炮
    for (let i = 0; i < STAGE3_CFG.sweepers.length; i++) {
      const sw = STAGE3_CFG.sweepers[i];
      stage3SweeperAngles[i] = worldClockSec * sw.omega * sw.dir + sw.phase;
    }
    for (let i = 0; i < STAGE3_CFG.boostStrips.length; i++) {
      const bs = STAGE3_CFG.boostStrips[i];
      stage3BoostActive[i] = ((worldClockSec + bs.phaseOffset) % STAGE3_CFG.boostCycleSec) < STAGE3_CFG.boostActiveSec;
    }
    for (let i = 0; i < STAGE3_CFG.rollers.length; i++) {
      const rl = STAGE3_CFG.rollers[i];
      stage3RollerAngles[i] = (worldClockSec * rl.dir * rl.speed) / rl.r;
    }
    for (let i = 0; i < STAGE3_CFG.cannons.length; i++) {
      const cn = STAGE3_CFG.cannons[i];
      const st = stage3Cannons[i];
      const cyc = (worldClockSec + cn.phaseOffset) % STAGE3_CFG.cannonCycleSec;
      st.warn = cyc < STAGE3_CFG.cannonWarnSec;
      st.firing = cyc >= STAGE3_CFG.cannonWarnSec && cyc < STAGE3_CFG.cannonWarnSec + STAGE3_CFG.cannonFireSec;
      const fireDirZ = -cn.side;
      vfx?.setCannonActive?.(i, st.firing && !isFarSleep, { x: cn.x, y: stageY(cn.nozzleH), z: cn.z }, { x: 0, y: -0.06, z: fireDirZ });
      if (st.firing && !st.prevFiring && pos && Math.abs(pos.x - cn.x) < 20) {
        sound?.playWaterCannonJet?.();
      }
      st.prevFiring = st.firing;
    }

    // Stage 4 超级蹦床 & 3 枚巨型辣椒沙包
    if (stage4TrampolinePulse > 0) stage4TrampolinePulse = Math.max(0, stage4TrampolinePulse - effDt * 3.4);
    for (let i = 0; i < STAGE4_CFG.pendulumBags.length; i++) {
      const bg = STAGE4_CFG.pendulumBags[i];
      const maxAng = Math.asin(Math.min(0.95, bg.ampZ / bg.ropeLen));
      stage4BagAngles[i] = Math.sin(worldClockSec * bg.freq + bg.phase) * maxAng;
    }

    // Stage 5 终极瀑布周期 & 2.4m 铸铜大钟阻尼单摆
    const rm5 = STAGE5_CFG.ramp;
    stage5FloodActive = (worldClockSec % rm5.floodPeriodSec) < rm5.floodDurationSec;
    const targetFloodAlpha = stage5FloodActive ? 0.94 : 0.30;
    stage5FloodAlpha += (targetFloodAlpha - stage5FloodAlpha) * Math.min(1, effDt * 5.5);

    const bellAccel = -16.0 * Math.sin(bellSwing) - 2.2 * bellSwingVel;
    bellSwingVel += bellAccel * effDt;
    bellSwing += bellSwingVel * effDt;
    if (Math.abs(bellSwing) < 0.0005 && Math.abs(bellSwingVel) < 0.0005) {
      bellSwing = 0;
      bellSwingVel = 0;
    }

    const bellGlow = phase === 'celebration' || phase === 'podium_wait' || phase === 'finished' ? 1.0 : Math.min(1, Math.abs(bellSwing) * 1.4);
    _obsStateScratch.gateDropT = gateDropT;
    _obsStateScratch.stage4TrampolinePulse = stage4TrampolinePulse;
    _obsStateScratch.stage5FloodActive = stage5FloodActive;
    _obsStateScratch.stage5FloodAlpha = stage5FloodAlpha;
    _obsStateScratch.bellSwing.angle = bellSwing;
    _obsStateScratch.bellSwing.glow = bellGlow;
    _obsStateScratch.isFarSleep = isFarSleep;

    // idle 且相机距赛场 > 90m（且玩家不在水上乐园内）时，观众与机关视觉更新降频至 12Hz（省 ~80% 实例矩阵上传）
    const isMidRangeIdle = phase === 'idle' && !insideWaterpark && camDistToVenue > 90.0;
    let runVisualStep = true;
    let visualDt = effDt;
    if (isMidRangeIdle) {
      midDistAnimAccum += effDt;
      if (midDistAnimAccum < 1 / 12) {
        runVisualStep = false;
      } else {
        visualDt = midDistAnimAccum;
        midDistAnimAccum = 0;
      }
    } else {
      midDistAnimAccum = 0;
    }

    if (runVisualStep) {
      obstacles?.updateVisuals?.(_obsStateScratch, visualDt, worldClockSec);
      arena?.updateAmbient?.(visualDt, worldClockSec, pos?.x ?? START_RUN_X, cheerBoostTimer, isFarSleep, stageShowIntensity);
      vfx?.update?.(visualDt, worldClockSec, isFarSleep);
      if (!isFarSleep && !isMidRangeIdle) {
        hostAvatar.userData?.animate?.(safeDt, { speed: 0, grounded: true, face: 'happy' });
      }
    }

    // 3. 自由游乐态 (idle)：检测多人发光集结圈 + 允许自由体验所有机关！
    if (phase === 'idle') {
      if (pos) {
        const rc = START_PLAZA.rallyCenter;
        const inCircle =
          rallyReentryCooldown <= 0 &&
          (pos.x - rc.x) ** 2 + (pos.z - rc.z) ** 2 <= rc.r * rc.r &&
          Math.abs(pos.y - deckY) < 1.5;
        if (inCircle !== localInRallyCircle) {
          localInRallyCircle = inCircle;
          if (inCircle) {
            mpClient?.sendRush?.('join_rally', { mode: modeId });
            sound?.playUiClick?.();
          } else {
            mpClient?.sendRush?.('leave_rally', {});
          }
          emitState();
        }
        arena?.setRallyVisual?.((mpRoomState?.rallied?.length || 0) >= 2, inCircle);

        // 自由玩耍时也支持弹簧蹦床与五菱飞坡弹射爽玩！
        if (insideWaterpark) {
          handleFreeplayTrampolineAndHazards(pos);
        }
      }
      return;
    }

    // 4. 2.6s 航拍巡航阶段
    if (phase === 'flyover') {
      flyoverTimer += safeDt;
      const u = THREE.MathUtils.clamp(flyoverTimer / FLYOVER_DURATION, 0, 1);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      if (engine?.camera) {
        flyoverCamCurve.getPoint(ease, _camPos);
        flyoverLookCurve.getPoint(ease, _camLook);
        engine.camera.position.copy(_camPos);
        engine.camera.lookAt(_camLook);
      }
      if (flyoverTimer >= FLYOVER_DURATION) {
        beginCountdownFromFlyover();
      } else {
        stateEmitAccum += safeDt;
        if (stateEmitAccum >= 0.12) { stateEmitAccum = 0; emitState(); }
      }
      return;
    }

    // 5. 3-2-1-GO 同步起跑倒计时
    if (phase === 'countdown') {
      if (syncedStartMs > 0) {
        countdown = Math.max(0, (syncedStartMs - getServerNowMs()) / 1000);
      } else {
        countdown = Math.max(0, countdown - safeDt);
      }
      if (pos && pos.x > START_PLAZA.startGateX - 0.85) {
        pos.x = START_PLAZA.startGateX - 0.85;
      }
      const litCount = Math.min(5, Math.max(1, Math.ceil(((COUNTDOWN_DURATION - countdown) / COUNTDOWN_DURATION) * 5)));
      arena?.setStartLights?.(litCount, false);
      const curInt = Math.ceil(countdown);
      if (curInt !== lastCountdownInt && curInt > 0) {
        lastCountdownInt = curInt;
        sound?.playCountdownBeep?.(false);
      }
      if (countdown <= 0) {
        countdown = 0;
        phase = 'running';
        contextHint = null;
        arena?.setStartLights?.(5, true);
        sound?.playCountdownBeep?.(true);
        playHostVoice('start');
        materials?.updateLedScreen?.('GO!! 全速冲锋!', '紫荆弹射 → 螺蛳大碗 → 22m 黄金大钟!', '#10b981');
        const racePeers = Math.max(1, mpRoomState?.participants?.length || 1);
        pushCommentary(
          racePeers >= 2
            ? `挡栏落下！${racePeers} 位好友齐头并进冲向紫荆花连环弹射阵！`
            : '挡栏落下！全速冲向紫荆花连环弹射阵，冲刺 22m 黄金大钟！',
          '现场主持 · 阿飞'
        );
        pushCallout('GO!! 全速冲锋!', '#ccf73a');
        emitState();
      } else {
        stateEmitAccum += safeDt;
        if (stateEmitAccum >= 0.1) { stateEmitAccum = 0; emitState(); }
      }
      return;
    }

    // 6. 0.45s 利落水花回弹重开（不拖泥带水强行绕拍）
    if (phase === 'wipeout') {
      wipeoutTimer += safeDt;
      if (player?.avatar?.userData?.animate) {
        player.avatar.userData.animate(safeDt, { speed: 0, grounded: false, inWater: true });
      }
      if (wipeoutTimer >= WIPEOUT_DURATION) {
        wipeoutTimer = 0;
        player?.setWaterSplashState?.(false);
        const tvOutOfHearts = modeId === 'tv' && falls >= TV_MAX_HEARTS;
        if (tvOutOfHearts) {
          // 电视正赛 3 颗红心全部耗尽：若场上还有好友则切导播观战，否则结算
          const targets = getSpectateTargets();
          if (targets.length > 0 && (mpRoomState?.participants?.length || 0) >= 2) {
            phase = 'spectating';
            spectateIdx = 0;
            contextHint = { key: '1/2/3', label: '导播整活 · Space 结算' };
            pushCommentary('三颗红心耗尽！已切换至【综艺导播无人机视角】，按 1 放礼炮、2 放水幕、3 发弹幕吐槽好友！', '毒舌搭档 · 螺姐');
            emitState();
          } else {
            completeElimination();
          }
        } else {
          // 欢乐模式或电视正赛仍有红心：0.45s 秒回最近存档点继续冲锋！
          const addPen = modeId === 'tv' ? 0.8 : REWARDS.partyRespawnPenaltySec;
          penaltySec += addPen;
          const cp =
            activeCheckpoint >= 2
              ? { x: CHECKPOINTS[1].centerX, h: CHECKPOINTS[1].h }
              : activeCheckpoint === 1
                ? { x: CHECKPOINTS[0].centerX, h: CHECKPOINTS[0].h }
                : { x: START_RUN_X, h: 0 };
          phase = 'running';
          flowCombo = 0;
          teleportPlayer(cp.x, stageY(cp.h) + 0.18, Z_CENTER, Math.PI * 0.5);
          restorePlayerControlBehind(Math.PI * 0.5);
          if (modeId === 'tv') {
            const leftHearts = Math.max(0, TV_MAX_HEARTS - falls);
            pushCallout(`剩余 ${leftHearts}/${TV_MAX_HEARTS} 颗红心 · 秒回存档点!`, '#ff5fa2');
          } else {
            pushCallout(`+${addPen.toFixed(1)}s 秒回存档点!`, '#38bdf8');
          }
          emitState();
        }
      }
      return;
    }

    // 7. 淘汰导播无人机观战整活阶段（可切换跟拍好友 + 放礼炮/水幕/吐槽）
    if (phase === 'spectating') {
      elapsedSec += safeDt;
      const targets = getSpectateTargets();
      if (targets.length === 0 || (podiumDeadlineMs > 0 && getServerNowMs() >= podiumDeadlineMs)) {
        completeElimination();
        return;
      }
      const tgt = targets[spectateIdx % targets.length];
      if (engine?.camera && tgt) {
        const ang = simTime * 0.45;
        _camPos.set(tgt.x - 8.5 + Math.cos(ang) * 2.2, tgt.y + 5.8, tgt.z + Math.sin(ang) * 5.2);
        engine.camera.position.lerp(_camPos, Math.min(1, safeDt * 5.0));
        engine.camera.lookAt(tgt.x + 2.5, tgt.y + 1.2, tgt.z);
      }
      stateEmitAccum += safeDt;
      if (stateEmitAccum >= 0.12) { stateEmitAccum = 0; emitState(); }
      return;
    }

    // 8. 1.85s 电影级黄金慢镜拍钟环绕阶段！
    if (phase === 'celebration') {
      celebrationTimer += safeDt;
      if (engine?.camera) {
        const u = THREE.MathUtils.clamp(celebrationTimer / CELEBRATION_DURATION, 0, 1);
        const ang = -1.05 + u * 2.25;
        const rad = THREE.MathUtils.lerp(6.8, 10.5, u);
        engine.camera.position.set(
          celebrationBellPos.x - rad * Math.cos(ang),
          celebrationBellPos.y + 1.8 + u * 2.4,
          celebrationBellPos.z + rad * Math.sin(ang)
        );
        engine.camera.lookAt(celebrationBellPos.x + 3.5 * u, celebrationBellPos.y - 0.6, celebrationBellPos.z);
      }
      if (celebrationTimer >= CELEBRATION_DURATION) {
        celebrationTimer = 0;
        const hasRacingFriends =
          mpClient?.isConnected?.() &&
          (mpRoomState?.participants?.length || 0) >= 2 &&
          podiumDeadlineMs > getServerNowMs() + 1500;
        if (hasRacingFriends) {
          // 好友仍在爬坡：落地冠军大冰箱主舞台自由跳舞围观 15 秒冲线倒计时！
          phase = 'podium_wait';
          clearCameraEffects();
          teleportPlayer(-178.4, stageY(FINISH_PODIUM.h) + 0.85, Z_CENTER, -Math.PI * 0.5);
          restorePlayerControlBehind(-Math.PI * 0.5);
          contextHint = { key: 'Space', label: '立刻看战报 · 或围观好友冲线' };
          pushCommentary('已登顶大冰箱冠军台！你可以做表情围观后面的好友爬瀑布英雄墙！', '现场主持 · 阿飞');
          emitState();
        } else {
          finalizeVictoryReport();
        }
      }
      return;
    }

    // 9. 多人赛后终点大冰箱主舞台围观等待（最多 15s，随时 Space 看战报）
    if (phase === 'podium_wait') {
      if (podiumDeadlineMs > 0 && getServerNowMs() >= podiumDeadlineMs) {
        finalizeVictoryReport();
        return;
      }
      stateEmitAccum += safeDt;
      if (stateEmitAccum >= 0.15) { stateEmitAccum = 0; emitState(); }
      return;
    }

    if (phase !== 'running' || !pos) return;

    // ---------- 13. 核心竞速运行阶段 (running) ----------
    elapsedSec += safeDt;
    updatePbGhost(safeDt, pos);

    // 实时全场排名 & 浮动 3D 领跑冠军皇冠（仅联机有多位好友同场时启用）
    const standings = collectLiveStandings();
    const myRank = Math.max(1, standings.findIndex((s) => s.isSelf) + 1);
    if (standings.length >= 2) {
      if (myRank === 1 && lastRank > 1 && elapsedSec > 3.0) {
        pushCallout('反超领跑全场第一!', '#ffd426');
        materials?.updateLedScreen?.('领跑易主!', `${standings[0].name} 霸气反超全场第一!`, '#ffd426');
      }
      const leader = standings[0];
      vfx?.setLeaderPosition?.(leader.x, leader.y + 2.55, leader.z, !leader.eliminated);
    } else {
      vfx?.setLeaderPosition?.(0, 0, 0, false);
    }
    lastRank = myRank;

    // 阶段推进、切 142 BPM 终极 BGM 与解说
    const curStage = getCurrentStage();
    if (curStage.index > maxStageReached) {
      maxStageReached = curStage.index;
      if (curStage.index <= 5 && stageEntryTimes[curStage.index - 1] === null) {
        stageEntryTimes[curStage.index - 1] = elapsedSec + penaltySec;
      }
    }
    if (curStage.index > lastAnnouncedStage) {
      lastAnnouncedStage = curStage.index;
      if (curStage.index === 2 || curStage.index === 4) playHostVoice('stage');
      if (curStage.index === 2) {
        pushCommentary('漂亮飞跃五菱大坡！进入【巨型螺蛳粉旋碗】，小心两侧红色激光瞄准的弹簧巨拳！', '毒舌搭档 · 螺姐');
        sound?.playCrowdCheer?.();
        cheerBoostTimer = 2.8;
      } else if (curStage.index === 3) {
        pushCommentary('冲上 9.6m 超宽大风车跑道！低锤跳、高锤按 C 滑铲，后面还有爆辣糖果滚筒和高压水炮！', '现场主持 · 阿飞');
      } else if (curStage.index === 4) {
        sound?.setBgmMood?.('rush_finale');
        pushCommentary('BGM 升调狂飙！！踩上冲天超级弹簧直飞 10m 高空，再俯冲 20m 水上过山车大滑梯！', '现场主持 · 阿飞');
        pushDanmaku('音乐提速升调啦！！10米高空俯冲太震撼了！！', '#ff5fa2');
        sound?.playCrowdCheer?.();
        cheerBoostTimer = 4.0;
      } else if (curStage.index === 5) {
        sound?.setBgmMood?.('rush_finale');
        pushCommentary('终极一战！！冲上 9.2m 弧形瀑布英雄墙，凌空跃起拍响 22m 巨塔黄金大钟！！', '现场主持 · 阿飞');
        pushDanmaku('大冰箱近在咫尺！！全员冲墙抢拍黄金大钟！！', '#ffd426');
        sound?.playCrowdCheer?.();
        cheerBoostTimer = 5.0;
      }
      materials?.updateLedScreen?.(
        curStage.shortName,
        standings.length >= 2
          ? `当前第 ${myRank}/${standings.length} 名 · ${(elapsedSec + penaltySec).toFixed(1)}s`
          : `冲关用时 ${(elapsedSec + penaltySec).toFixed(1)}s · 目标金牌 ≤${TRACK_MEDALS.goldSec}s`,
        '#ccf73a'
      );
      emitState();
    }

    // 滚动观众弹幕
    danmakuTimer -= safeDt;
    if (danmakuTimer <= 0) {
      danmakuTimer = 3.2 + Math.random() * 2.2;
      const pool = [
        '风情港南北看台 320 人浪燥起来！',
        '螺蛳粉大碗转得太上头了哈哈哈！',
        '擦着大拳套闪过去还能触发极速充能！',
        '1802 室双开门大冰箱虚位以待！',
        '20 米高空水上滑梯冲下来太爽啦！',
      ];
      pushDanmaku(pool[Math.floor(Math.random() * pool.length)]);
    }

    // 存档点 CP1 / CP2 激活
    if (activeCheckpoint < 1 && pos.x >= CHECKPOINTS[0].minX && pos.y >= stageY(CHECKPOINTS[0].h) - 0.6) {
      activeCheckpoint = 1;
      arena?.setCheckpointLit?.(0, true);
      sound?.playCheckpointChime?.();
      pushCallout('CP1 螺蛳能量站已点亮!', '#10b981');
    } else if (activeCheckpoint < 2 && pos.x >= CHECKPOINTS[1].minX && pos.y >= stageY(CHECKPOINTS[1].h) - 0.6) {
      activeCheckpoint = 2;
      arena?.setCheckpointLit?.(1, true);
      sound?.playCheckpointChime?.();
      pushCallout('CP2 五菱弹射站已点亮!', '#ccf73a');
    }

    // 特殊爽感区域：五菱飞坡 / 加速带 / 冲天超级蹦床 / 20m 过山车水滑梯
    const wr = STAGE1_CFG.wulingRamp;
    if (pos.x >= wr.minX && pos.x <= wr.maxX + 0.2 && Math.abs(pos.z - Z_CENTER) <= wr.halfW + 0.3) {
      if (wulingBoostTimer <= 0.2) {
        sound?.playCheckpointChime?.();
        addFlowCombo('五菱涡轮起飞!', '#ccf73a');
      }
      wulingBoostTimer = 2.0;
      if (pos.x >= wr.launchMinX && !wulingRampLaunched) {
        wulingRampLaunched = true;
        trampolineFlightTimer = 1.0;
        sound?.playTrampolineBoing?.();
      }
    } else if (pos.x < wr.minX - 2) {
      wulingRampLaunched = false;
    }

    const onCp1Boost = pos.x >= CHECKPOINTS[0].boostMinX && pos.x <= CHECKPOINTS[0].boostMaxX && Math.abs(pos.z - Z_CENTER) <= CHECKPOINTS[0].halfW;
    const onCp2Boost = pos.x >= CHECKPOINTS[1].boostMinX && pos.x <= CHECKPOINTS[1].boostMaxX && Math.abs(pos.z - Z_CENTER) <= CHECKPOINTS[1].halfW;
    const onS5Boost = pos.x >= STAGE5_CFG.approachDeck.boostMinX && pos.x <= STAGE5_CFG.approachDeck.boostMaxX && Math.abs(pos.z - Z_CENTER) <= STAGE5_CFG.approachDeck.halfW;
    let onS3Boost = false;
    if (pos.x >= STAGE3_CFG.runway.minX && pos.x <= STAGE3_CFG.runway.maxX) {
      for (let i = 0; i < STAGE3_CFG.boostStrips.length; i++) {
        if (!stage3BoostActive[i]) continue;
        const bs = STAGE3_CFG.boostStrips[i];
        if (pos.x >= bs.minX && pos.x <= bs.maxX && Math.abs(pos.z - (Z_CENTER + bs.dz)) <= bs.halfW + 0.2) {
          onS3Boost = true;
          break;
        }
      }
    }
    if (onCp1Boost || onCp2Boost || onS5Boost || onS3Boost) {
      if (wulingBoostTimer <= 0.25) {
        sound?.playCheckpointChime?.();
        addFlowCombo('五菱涡轮加速!', '#ccf73a');
      }
      wulingBoostTimer = 2.0;
    }

    // Stage 4 超级弹簧蹦床直飞 +9.5m 高空！
    const tr = STAGE4_CFG.trampoline;
    if ((pos.x - tr.x) ** 2 + (pos.z - Z_CENTER) ** 2 <= (tr.r + 0.3) ** 2 && pos.y >= stageY(tr.h) - 0.3 && pos.y <= stageY(tr.h) + 1.2 && trampolineFlightTimer <= 0.15) {
      stage4TrampolinePulse = 1.0;
      trampolineFlightTimer = 1.35;
      player?.setExternalImpulse?.(tr.forwardBoostX, 0, 0);
      sound?.playTrampolineBoing?.();
      addFlowCombo('冲天大弹射!', '#38bdf8');
    }

    // Stage 4 20m 高速水上过山车滑梯水花 + 加速雾效
    const hs4 = STAGE4_CFG.hydroSlide;
    onHydroSlideNow = pos.x >= hs4.minX && pos.x <= hs4.maxX && Math.abs(pos.z - Z_CENTER) <= hs4.halfW + 0.3 && pos.y <= stageY(sampleStage4SlideH(pos.x)) + 0.9;
    if (onHydroSlideNow && Math.random() < safeDt * 18) {
      vfx?.spawnFoamSpray?.(pos.x - 0.4, pos.y + 0.2, pos.z, -2.5, 1.8, (Math.random() - 0.5) * 2.5, 3);
    }

    // 好友轻度派对碰碰乐（不卡死、轻轻弹开增加欢笑！）
    if (bumpCooldown <= 0) {
      for (const s of standings) {
        if (s.isSelf || s.eliminated || s.finished) continue;
        const dx = pos.x - s.x;
        const dz = pos.z - s.z;
        const dy = Math.abs(pos.y - s.y);
        const d = Math.hypot(dx, dz);
        if (d > 0.05 && d < 0.84 && dy < 1.2) {
          bumpCooldown = 0.45;
          const nx = dx / d;
          const nz = dz / d;
          player?.setExternalImpulse?.(nx * 2.1, 0.8, nz * 2.1);
          sound?.playInflatableBounce?.(0);
          break;
        }
      }
    }

    // ---------- 14. 动态机关喜剧高抛击飞 + Near-Miss 极限闪避奖励 ----------
    const rawP = player?.getParkourState?.();
    const pState = typeof rawP === 'string' ? (rawP === 'none' ? null : rawP) : rawP?.state || null;
    evaluateObstacleHazardsAndNearMiss(pos, pState, true);

    // ---------- 15. 动态情境胶囊 + 电影相机特效 ----------
    contextHint = computeContextHint(pos);
    let targetFovOffset = flowCombo * 1.4;
    let targetRoll = 0;
    let targetBlur = flowCombo >= 3 ? 0.28 : 0;
    if (wulingBoostTimer > 0) {
      targetFovOffset += 8.5;
      targetBlur = Math.max(targetBlur, 0.58);
    }
    if (trampolineFlightTimer > 0) {
      targetFovOffset += 12.5;
      targetBlur = Math.max(targetBlur, 0.55);
    }
    if (onHydroSlideNow) {
      targetFovOffset += 11.0;
      targetBlur = Math.max(targetBlur, 0.68);
    }
    player?.setCameraEffects?.({
      fovOffset: Math.min(20, targetFovOffset),
      rollRad: targetRoll,
      speedBlur: Math.min(0.85, targetBlur),
      shake: shakeIntensity,
    });

    // ---------- 16. 落水喜剧慢镜触发 (y <= waterY + 0.48) ----------
    if (pos.y <= waterY + 0.48 && pos.x >= SURFACE_BOUNDS.minX && pos.x <= SURFACE_BOUNDS.maxX && pos.z >= 588 && pos.z <= 646) {
      falls++;
      flowCombo = 0;
      wipeoutPos.set(pos.x, waterY, pos.z);
      phase = 'wipeout';
      wipeoutTimer = 0;
      contextHint = null;
      clearCameraEffects();
      player?.setEnabled?.(false, { keepAvatarVisible: true });
      player?.setWaterSplashState?.(true);
      vfx?.spawnSplash?.(pos.x, pos.z, 2.35); // 6 米冲天巨浪！
      sound?.playWipeoutSlideWhistle?.();
      sound?.playSplash?.(1.8);
      playHostVoice('wipeout');
      mpClient?.sendRush?.('wipeout', { stageName: curStage.shortName, reason: '扑通扎进百里柳江' });

      const quips = ['水花压得10分!', '柳江畅游体验卡!', '稳住节奏马上返场!'];
      pushCallout(quips[falls % quips.length], '#38bdf8');
      pushDanmaku('扑通！！6米大水花裁判给 10 分！', '#38bdf8');
      const tvLeftHearts = Math.max(0, TV_MAX_HEARTS - falls);
      pushCommentary(
        modeId === 'tv'
          ? (tvLeftHearts > 0
              ? `哎哟扑通下柳江了！正赛还剩 ${tvLeftHearts}/${TV_MAX_HEARTS} 颗红心，秒回存档点继续冲大冰箱！`
              : '三颗红心全部耗尽！虽败犹荣，下局再冲大冰箱！')
          : `扑通落水啦！欢乐模式 +${REWARDS.partyRespawnPenaltySec.toFixed(1)}s 秒回检查点继续追！`,
        '毒舌搭档 · 螺姐'
      );
      emitState();
      return;
    }

    // ---------- 17. 凌空飞扑撞响 22m 巨塔黄金大钟判定！ ----------
    const bellCfg = STAGE5_CFG.bell;
    const bellY = stageY(bellCfg.h);
    const dxBell = pos.x - bellCfg.x;
    const dyBell = pos.y + 1.35 - bellY;
    const dzBell = Math.abs(pos.z - bellCfg.z);
    const struckBell =
      pos.x >= -191.4 &&
      pos.y >= stageY(8.2) &&
      dzBell <= 4.6 &&
      (Math.hypot(dxBell, dyBell) <= bellCfg.strikeRadius + 0.85 ||
        (lastPlayerX < FINISH_BELL_X && pos.x >= FINISH_BELL_X && pos.y >= stageY(8.4)));

    lastPlayerX = pos.x;

    if (struckBell) {
      celebrationBellPos.set(bellCfg.x, bellY, bellCfg.z);
      bellSwingVel = 11.5;
      phase = 'celebration';
      celebrationTimer = 0;
      stageCelebrateLightTimer = 9.0;
      contextHint = null;
      clearCameraEffects();
      player?.setEnabled?.(false, { keepAvatarVisible: true });
      vfx?.spawnBellShockwave?.(bellCfg.x, bellY, bellCfg.z);
      vfx?.spawnConfetti?.(bellCfg.x + 2.5, bellY + 1.2, bellCfg.z, 150);
      sound?.playFinishBell?.();
      sound?.playCrowdCheer?.();
      playHostVoice('win');
      const totalSec = Number((elapsedSec + penaltySec).toFixed(2));
      mpClient?.sendRush?.('finish', { timeSec: totalSec });
      pushCallout('咚——！！凌空撞钟成功!!', '#ffd426');
      emitState();
      return;
    }

    stateEmitAccum += safeDt;
    if (stateEmitAccum >= 0.08) {
      stateEmitAccum = 0;
      emitState();
    }
  }

  function handleFreeplayTrampolineAndHazards(pos) {
    const tr = STAGE4_CFG.trampoline;
    if ((pos.x - tr.x) ** 2 + (pos.z - Z_CENTER) ** 2 <= (tr.r + 0.3) ** 2 && pos.y >= stageY(tr.h) - 0.3 && pos.y <= stageY(tr.h) + 1.2 && trampolineFlightTimer <= 0.15) {
      stage4TrampolinePulse = 1.0;
      trampolineFlightTimer = 1.35;
      player?.setExternalImpulse?.(tr.forwardBoostX, 0, 0);
      sound?.playTrampolineBoing?.();
    }
    const rawP = player?.getParkourState?.();
    const pState = typeof rawP === 'string' ? (rawP === 'none' ? null : rawP) : rawP?.state || null;
    evaluateObstacleHazardsAndNearMiss(pos, pState, false);
    if (pos.y <= waterY + 0.4 && pos.x >= -402 && pos.x <= -175) {
      vfx?.spawnSplash?.(pos.x, pos.z, 1.8);
      sound?.playSplash?.(1.3);
      rallyReentryCooldown = Math.max(rallyReentryCooldown, 1.2);
      // 自由试玩落水就近回最近检查点，告别动辄倒退 200 米
      if (pos.x >= CHECKPOINTS[1].minX) {
        teleportPlayer(CHECKPOINTS[1].centerX, stageY(CHECKPOINTS[1].h) + 0.2, Z_CENTER, Math.PI * 0.5);
      } else if (pos.x >= CHECKPOINTS[0].minX) {
        teleportPlayer(CHECKPOINTS[0].centerX, stageY(CHECKPOINTS[0].h) + 0.2, Z_CENTER, Math.PI * 0.5);
      } else {
        teleportPlayer(SAFE_STAGE_EXIT_X, deckY + 0.2, SAFE_STAGE_EXIT_Z, Math.PI * 0.5);
      }
    }
  }

  function triggerComedicKO(vx, vy, vz, hitX, hitY, hitZ, color = 0xffd426) {
    hitCooldown = 0.85;
    hitStopTimer = 0.045;
    shakeIntensity = 0.48;
    flowCombo = 0;
    // 公平可救场弹飞：削减侧向死刑冲量至 0.65x，失衡时长降至 0.45s（配合 PlayerController 45% 空中微调可飞扑救场！）
    const fairVx = vx * 0.65;
    const fairVy = Math.min(5.6, vy * 0.82);
    const fairVz = vz * 0.65;
    if (typeof player?.triggerKnockoutLaunch === 'function') {
      player.triggerKnockoutLaunch(fairVx, fairVy, fairVz, 0.45);
    } else if (typeof player?.triggerStumble === 'function') {
      player.triggerStumble(fairVx, fairVy, fairVz, 0.45);
    } else {
      player?.setExternalImpulse?.(fairVx, fairVy, fairVz);
    }
    vfx?.spawnHitBurst?.(hitX, hitY, hitZ, color);
  }

  function triggerNearMiss(pos) {
    if (nearMissCooldown > 0) return;
    nearMissCooldown = 1.1;
    wulingBoostTimer = Math.max(wulingBoostTimer, 1.45);
    vfx?.spawnNearMissBurst?.(pos.x, pos.y + 1.0, pos.z);
    sound?.playNearMissWhoosh?.();
    addFlowCombo('极限擦肩闪避!', '#ccf73a');
  }

  function evaluateObstacleHazardsAndNearMiss(pos, pState, isRacing) {
    if (hitCooldown > 0) return;

    // A) Stage 2 弹簧巨拳（超夸张喜剧轰飞 + 擦肩闪避加速！）
    if (pos.x >= -341.0 && pos.x <= -327.0) {
      const gloveY = stageY(STAGE2_CFG.gloveH);
      for (let i = 0; i < STAGE2_CFG.gloves.length; i++) {
        const gl = stage2Gloves[i];
        if (!gl.punching && gl.extend < 0.35) continue;
        const gCfg = STAGE2_CFG.gloves[i];
        const punchDir = -gCfg.side;
        const wallZ = Z_CENTER + gCfg.side * 6.35;
        const headZ = wallZ + punchDir * (STAGE2_CFG.gloveRetractOffset + gl.extend * STAGE2_CFG.gloveExtendDist);
        const dXZ = Math.hypot(pos.x - gCfg.x, pos.z - headZ);
        const dy = Math.abs(pos.y + 0.9 - gloveY);
        if (dXZ <= STAGE2_CFG.gloveRadius + 0.45 && dy <= 1.1) {
          triggerComedicKO(-2.4, STAGE2_CFG.gloveKnockbackVy, punchDir * STAGE2_CFG.gloveKnockbackSpeed, pos.x, pos.y + 1.0, pos.z, 0xff4757);
          sound?.playBoxingWhooshHit?.();
          if (isRacing) {
            pushCallout('吃我一记弹簧重拳!', '#ff4757');
            pushDanmaku('一记弹簧重拳弹飞，空中快拉方向救场！', '#ff5fa2');
          }
          return;
        } else if (isRacing && gl.punching && dXZ <= STAGE2_CFG.gloveRadius + 1.35 && dy <= 1.2) {
          triggerNearMiss(pos);
        }
      }
    }

    // B) Stage 3 9.3m 巨型旋转海绵大风车（低跳高滑铲，失手直接扫飞！）
    if (pos.x >= STAGE3_CFG.runway.minX && pos.x <= STAGE3_CFG.runway.maxX) {
      const surfY = stageY(sampleStage3RunwayH(pos.x));
      const relY = pos.y - surfY;
      const isLowProfile = pState === 'slide' || pState === 'dive' || pState === 'crouch';
      for (let i = 0; i < STAGE3_CFG.sweepers.length; i++) {
        const sw = STAGE3_CFG.sweepers[i];
        if (Math.abs(pos.x - sw.x) > STAGE3_CFG.armLen + 0.7) continue;
        const cleared = sw.kind === 'low' ? relY >= sw.barLocalY + sw.barRadius - 0.06 : isLowProfile || relY >= sw.barLocalY + sw.barRadius;
        const theta = stage3SweeperAngles[i];
        const dirX = Math.cos(theta);
        const dirZ = -Math.sin(theta);
        const rx = pos.x - sw.x;
        const rz = pos.z - Z_CENTER;
        const along = rx * dirX + rz * dirZ;
        const perp = Math.abs(-rx * dirZ + rz * dirX);
        if (Math.abs(along) <= STAGE3_CFG.armLen + 0.25 && perp <= sw.barRadius + 0.34) {
          if (cleared) {
            if (isRacing && sw.kind === 'high' && isLowProfile && !highSweeperCleared) {
              highSweeperCleared = true;
              addFlowCombo('丝滑贴地滑铲!', '#ccf73a');
              sound?.playNearMissWhoosh?.();
            }
          } else {
            const sign = along >= 0 ? 1 : -1;
            const tanX = -dirZ * sw.dir * sign;
            const tanZ = dirX * sw.dir * sign;
            triggerComedicKO(tanX * 11.5, 6.2, tanZ * 11.5, pos.x, pos.y + 0.9, pos.z, 0xffd426);
            sound?.playBoxingWhooshHit?.();
            if (isRacing) {
              pushCallout(sw.kind === 'high' ? '记得按 C 滑铲!' : '大风车扫飞啦!', '#ff4757');
            }
            return;
          }
        }
      }
    }

    // C) Stage 3 双塔高压水炮冲击
    if (pos.x >= -283.5 && pos.x <= -267.5) {
      for (let i = 0; i < STAGE3_CFG.cannons.length; i++) {
        const cn = STAGE3_CFG.cannons[i];
        const st = stage3Cannons[i];
        if (!st.firing) continue;
        if (Math.abs(pos.x - cn.x) <= STAGE3_CFG.cannonHitHalfX && Math.abs(pos.z - Z_CENTER) <= 3.8) {
          const pushDir = -cn.side;
          triggerComedicKO(0, 4.4, pushDir * STAGE3_CFG.cannonPushZ, pos.x, pos.y + 0.9, pos.z, 0x38bdf8);
          vfx?.spawnFoamSpray?.(pos.x, pos.y + 0.9, pos.z, 0, 2.8, pushDir * 6.0, 20);
          sound?.playWaterCannonJet?.();
          if (isRacing) pushCallout('高压水炮糊脸!', '#38bdf8');
          return;
        }
      }
    }

    // D) Stage 4 高空巨型辣椒漫画沙包
    if (pos.x >= STAGE4_CFG.skywalk.minX && pos.x <= STAGE4_CFG.skywalk.maxX && pos.y >= stageY(7.4)) {
      for (let i = 0; i < STAGE4_CFG.pendulumBags.length; i++) {
        const bg = STAGE4_CFG.pendulumBags[i];
        const ang = stage4BagAngles[i];
        const bagZ = Z_CENTER + Math.sin(ang) * bg.ropeLen;
        const bagY = stageY(bg.pivotH) - Math.cos(ang) * bg.ropeLen;
        const dXZ = Math.hypot(pos.x - bg.x, pos.z - bagZ);
        if (dXZ <= bg.bagRadius + 0.38 && Math.abs(pos.y + 0.9 - bagY) <= 1.25) {
          const pushZ = Math.sign(Math.cos(worldClockSec * bg.freq + bg.phase)) || (pos.z >= bagZ ? 1 : -1);
          triggerComedicKO(-4.2, 6.4, pushZ * 12.2, pos.x, pos.y + 1.0, pos.z, 0xffd426);
          sound?.playBoxingWhooshHit?.();
          if (isRacing) pushCallout('被爆辣沙包撞飞!', '#ff4757');
          return;
        } else if (isRacing && dXZ <= bg.bagRadius + 1.15 && Math.abs(pos.y + 0.9 - bagY) <= 1.25) {
          triggerNearMiss(pos);
        }
      }
    }
  }

  function computeContextHint(pos) {
    if (!pos) return null;
    const x = pos.x;
    if (x >= -400.0 && x <= -374.0) return { key: 'Space', label: '踩中心连弹加 Combo!' };
    if (x >= -342.0 && x <= -326.0) return { key: 'C', label: '看红激光 · 滞空按 C 飞扑闪避' };
    if (x >= -303.0 && x <= -290.5) return { key: 'C', label: '前方高锤 · 按 C 贴地滑铲穿过!' };
    if (x >= -259.0 && x <= -252.0) return { key: 'W', label: '踩上巨型弹簧直飞 10m 高空!' };
    if (x >= -196.0 && x <= -190.5) return { key: 'Space / C', label: '凌空飞扑撞响 22m 黄金大钟!' };
    return null;
  }

  // ---------- 18. 外部集成 API ----------
  function getSpeedMultiplier() {
    if (phase !== 'running' && !coursePhysicsApplied) return 1.0;
    const comboMul = 1.0 + Math.min(0.24, flowCombo * 0.04);
    const boostMul = wulingBoostTimer > 0 ? 1.25 : 1.0;
    return Math.min(1.42, comboMul * boostMul);
  }

  function getLightSources(out = []) {
    return arena?.getLightSources ? arena.getLightSources(out) : out;
  }

  function setTimeOfDay(tod, nightGlow) {
    applyTimeOfDayIfDirty(tod, nightGlow);
  }

  function getPhase() {
    return phase;
  }

  function isActive() {
    return phase !== 'idle';
  }

  function getBgmMode() {
    if (phase === 'idle' || phase === 'finished' || phase === 'eliminated') return 'auto';
    const cur = getCurrentStage();
    return cur.index >= 4 ? 'rush_finale' : 'rush';
  }

  function getState() {
    const st = getCurrentStage();
    const standings = phase === 'idle' ? [] : collectLiveStandings();
    const myRank = standings.length ? Math.max(1, standings.findIndex((s) => s.isSelf) + 1) : 1;
    const leader = standings[0] || null;
    const pProg = computeProgressAtX(Number(player?.position?.x));
    const rallyPlayers = Array.isArray(mpRoomState?.rallied) ? mpRoomState.rallied : [];
    const rallyCountdownSec =
      mpRoomState?.phase === 'rallying' && mpRoomState.rallyEndMs > 0
        ? Math.max(0, Number(((mpRoomState.rallyEndMs - getServerNowMs()) / 1000).toFixed(1)))
        : 0;
    const podiumRemainSec =
      phase === 'podium_wait' && podiumDeadlineMs > 0
        ? Math.max(0, Math.ceil((podiumDeadlineMs - getServerNowMs()) / 1000))
        : 0;
    const specTargets = phase === 'spectating' ? getSpectateTargets() : [];
    const specTarget = specTargets.length ? specTargets[spectateIdx % specTargets.length] : null;

    return {
      phase,
      mode: modeId,
      slogan: sloganText,
      ghostEnabled,
      countdown: Math.max(0, Number(countdown.toFixed(2))),
      elapsedSec: Number((elapsedSec + penaltySec).toFixed(2)),
      penaltySec: Number(penaltySec.toFixed(2)),
      goldSec: TRACK_MEDALS.goldSec,
      silverSec: TRACK_MEDALS.silverSec,
      stageIndex: st.index,
      stageTotal: 5,
      stageName: st.name,
      stages: STAGES.slice(0, 5).map((s) => ({ id: s.id, shortName: s.shortName, icon: `0${s.id}` })),
      playerProgress: Number(pProg.toFixed(3)),
      leaderProgress: leader ? Number(leader.progress.toFixed(3)) : Number(pProg.toFixed(3)),
      ghostProgress: ghostProgress !== null ? Number(ghostProgress.toFixed(3)) : null,
      rank: myRank,
      totalRacers: Math.max(1, standings.length),
      standings: standings.slice(0, 7).map((s) => ({
        id: s.id,
        name: s.name,
        progress: Number(s.progress.toFixed(3)),
        isSelf: s.isSelf,
        isFriend: s.isFriend,
        finished: s.finished,
      })),
      flowCombo,
      falls,
      maxHearts: modeId === 'tv' ? TV_MAX_HEARTS : 0,
      heartsRemaining: modeId === 'tv' ? Math.max(0, TV_MAX_HEARTS - falls) : 0,
      bestSec: bestRecord.timeSec,
      localInRallyCircle,
      rallyPlayers,
      rallyCountdownSec,
      podiumRemainSec,
      spectateTargetName: specTarget ? specTarget.name : '',
      spectateTargetIsFriend: Boolean(specTarget?.isFriend),
      commentary,
      contextHint,
      callout,
      danmaku: danmaku.slice(-10),
      fridgeUnlocked,
      lastResult,
      leaderboard: cachedLeaderboard.all.slice(),
      leaderboardMeta: snapshotLeaderboardMeta(),
    };
  }

  function onStateChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function showTutorial() {
    if (typeof onShowTutorial === 'function') {
      onShowTutorial();
      return true;
    }
    return false;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopHostVoice();
    for (const audio of hostVoicePool.values()) {
      try {
        audio.pause();
        audio.removeAttribute?.('src');
        audio.src = '';
        audio.load?.();
      } catch {}
    }
    hostVoicePool.clear();
    if (unsubRushState) { unsubRushState(); unsubRushState = null; }
    if (unsubRushEvent) { unsubRushEvent(); unsubRushEvent = null; }
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true);
    syncCoursePhysics(false);
    clearCameraEffects();
    player?.setInputLocked?.(false);
    player?.setWaterSplashState?.(false);
    collision?.unregisterCustomSurfaceProvider?.('river-rush');
    syncStartGateCollider(false);
    collision?.removeDynamicCircle?.('river-rush-fridge');
    for (const id of activeGloveColliderIds) collision?.removeDynamicOBB?.(id);
    activeGloveColliderIds.clear();
    hostAvatar.dispose?.();
    ghostAvatar.dispose?.();
    vfx?.dispose?.();
    obstacles?.dispose?.();
    arena?.dispose?.();
    materials?.dispose?.();
    if (root.parent) root.parent.remove(root);
    listeners.clear();
    leaderboardListeners.clear();
  }

  if (mpClient || remoteMgr) {
    attachMultiplayer({ multiplayer: mpClient, remotePlayers: remoteMgr });
  }

  return {
    root,
    defaultMode: 'party',
    attachMultiplayer,
    setLeaderboardClient,
    setLuckBuffProvider(fn) {
      luckBuffProvider = typeof fn === 'function' ? fn : null;
    },
    getLeaderboardMeta: snapshotLeaderboardMeta,
    onLeaderboardChange,
    startRun,
    startFromRally,
    abortRun,
    completeElimination,
    skipFlyover,
    finishWaitNow,
    cycleSpectateTarget,
    triggerSpectateAction,
    showTutorial,
    playHostVoice,
    teleportToApartment,
    update,
    getPhase,
    isActive,
    isOnVenue,
    getState,
    onStateChange,
    isNearKiosk,
    getSpeedMultiplier,
    getLightSources,
    setTimeOfDay,
    getBgmMode,
    dispose,
  };
}
