import * as THREE from 'three';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import {
  getOrCreateCached,
  markShared,
  mergeWithVertexColors,
  safeDisposeInstance,
} from '../player/ProceduralAssetUtils.js';
import { createStreetGamesUI } from '../ui/StreetGamesUI.js';
import { BUSKING_GEAR_CATALOG } from './EconomyCatalog.js';


// 只有玩家开始演奏时才显示已购买的随身乐器和音箱。
const SG_GEO_CACHE = new Map();
const SG_MAT_CACHE = new Map();

const BUSK_TIP_LEDGER_KEY = 'lz_sg_busk_tip_ledger_v1';
export const BUSK_TIP_LIMITS = Object.freeze({
  sendCooldownMs: 10_000,   // 全局发赏冷却 10s（与 server/MultiplayerServer.mjs SG_TIP_COOLDOWN_MS 1:1 对齐）
  pairCooldownMs: 30_000,   // 同玩家对同一艺人发/收打赏冷却 30s（与 SG_TIP_PAIR_COOLDOWN_MS 1:1 对齐）
  dailyReceiveCap: 1500,    // 单日收到玩家打赏累计上限 ¥1,500（与 SG_TIP_DAILY_RECEIVER_CAP 1:1 对齐）
  dailySendCap: 500,        // 单日发出玩家打赏累计上限 ¥500（与 SG_TIP_DAILY_SENDER_CAP 1:1 对齐）
  pairDailyCap: 200,        // 同玩家对同一艺人单日打赏上限 ¥200（与 SG_TIP_DAILY_PAIR_CAP 1:1 对齐）
});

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

function getSharedToonVertexMat() {
  return getOrCreateCached(SG_MAT_CACHE, 'sg_toon_vcol_v1', () =>
    markShared(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        vertexColors: true,
        gradientMap: getAnimeToonGradient('crisp3'),
      })
    )
  );
}

function getGlowRingMat(colorHex) {
  return getOrCreateCached(SG_MAT_CACHE, `sg_glow_ring_${colorHex.toString(16)}`, () =>
    markShared(
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    )
  );
}

function getGlowRingGeo() {
  return getOrCreateCached(SG_GEO_CACHE, 'sg_glow_ring_geo_v1', () => {
    const geo = new THREE.RingGeometry(1.42, 1.56, 28);
    geo.rotateX(-Math.PI / 2);
    return markShared(geo);
  });
}

function getProBuskAmpGeo() {
  return getOrCreateCached(SG_GEO_CACHE, 'sg_pro_busk_amp_v1', () => {
    const ink = 0x161b24;
    const lime = 0xccf73a;
    const coral = 0xff4d5a;
    const gold = 0xf59e0b;
    const parts = [
      // 双层摇滚/爵士 Live 便携音箱塔
      boxPart(0.58, 0.72, 0.34, 0, 0.36, 0, ink),
      boxPart(0.52, 0.28, 0.04, 0, 0.52, 0.16, 0x2a3342),
      boxPart(0.52, 0.28, 0.04, 0, 0.18, 0.16, 0x2a3342),
      boxPart(0.60, 0.05, 0.36, 0, 0.72, 0, lime),
      // 侧旁发光电吉他 / 萨克斯立架
      cylPart(0.03, 0.035, 0.88, 6, 0.52, 0.44, 0.02, ink),
      boxPart(0.24, 0.34, 0.07, 0.52, 0.54, 0.06, coral, [0, 0, -0.14]),
      cylPart(0.05, 0.09, 0.34, 8, -0.52, 0.48, 0.04, gold, [0.15, 0, 0.12]),
    ];
    return markShared(mergeWithVertexColors(parts, { name: 'ProBuskingAmpRigThin' }));
  });
}

function getHoloStageMatGeo() {
  return getOrCreateCached(SG_GEO_CACHE, 'sg_holo_stage_mat_v1', () => {
    const g = new THREE.PlaneGeometry(2.95, 2.35);
    g.rotateX(-Math.PI / 2);
    return markShared(g);
  });
}

function getHoloStageMatMaterial() {
  return getOrCreateCached(SG_MAT_CACHE, 'sg_holo_stage_mat_tex_v1', () => {
    let tex = null;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const g = cv.getContext('2d');
      if (g) {
        g.fillStyle = '#14181f';
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = '#ccf73a';
        g.lineWidth = 10;
        g.strokeRect(8, 8, 240, 240);
        g.strokeStyle = '#38f2d8';
        g.lineWidth = 4;
        g.strokeRect(22, 22, 212, 212);
        // 频谱均衡柱装饰
        const cols = ['#ff4d5a', '#f59e0b', '#ccf73a', '#00b894', '#38bdf8'];
        for (let i = 0; i < 10; i++) {
          const h = 34 + ((i * 29) % 74);
          g.fillStyle = cols[i % cols.length];
          g.fillRect(36 + i * 19, 178 - h, 12, h);
        }
        g.fillStyle = '#ffffff';
        g.font = '900 18px "Barlow Condensed", "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.fillText('LIUZHOU HOLO LIVE STAGE', 128, 216);
        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
      }
    }
    return markShared(new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex }));
  });
}

function sampleGroundElevation(collision, x, z, refY) {
  if (!collision) return { ok: true, y: refY, surfaceName: '', surfaceType: '' };
  if (typeof collision.sampleWalkableY === 'function') {
    // 传 null 作为 refY 以获取该点真实户外地表（避免五星街 +2.5m 高台被 refY=-2.0 + stepUp=1.5 截断埋入地下！）
    const s = collision.sampleWalkableY(x, z, null, { stepUp: 12.0 });
    if (s && !s.inWaterBlocked && !s.isWaterVoid && Number.isFinite(s.y)) {
      return {
        ok: true,
        y: s.y,
        surfaceName: String(s.surfaceName || ''),
        surfaceType: String(s.surfaceType || ''),
      };
    }
    return { ok: false, y: refY, surfaceName: '', surfaceType: '' };
  }
  if (typeof collision.sampleGroundY === 'function') {
    const gy = collision.sampleGroundY(x, z);
    return { ok: Number.isFinite(gy), y: Number.isFinite(gy) ? gy : refY, surfaceName: '', surfaceType: '' };
  }
  if (typeof collision.getGroundY === 'function') {
    const gy = collision.getGroundY(x, z);
    return { ok: Number.isFinite(gy), y: Number.isFinite(gy) ? gy : refY, surfaceName: '', surfaceType: '' };
  }
  if (typeof collision.groundAt === 'function') {
    const gy = collision.groundAt(x, z);
    return { ok: Number.isFinite(gy), y: Number.isFinite(gy) ? gy : refY, surfaceName: '', surfaceType: '' };
  }
  return { ok: true, y: refY, surfaceName: '', surfaceType: '' };
}

export function createStreetGamesSystem({
  scene = null,
  collision = null,
  progressStore = null,
  sound = null,
  hud = null,
  player = null,
  mpClient = null,
  npcSystem = null,
  leaderboardClient = null,
  onOpenLeaderboard = null,
  getLuckBuffMult = null,
  onGameComplete = null,
} = {}) {
  let disposed = false;

  let luckGetter = typeof getLuckBuffMult === 'function' ? getLuckBuffMult : null;
  function setLuckBuffGetter(fn) {
    luckGetter = typeof fn === 'function' ? fn : null;
  }
  function getEffectiveLuckMult() {
    try {
      const val = Number(luckGetter?.());
      return Number.isFinite(val) && val > 1 ? val : 1;
    } catch {
      return 1;
    }
  }

  const group = new THREE.Group();
  group.name = 'StreetBoardGamesSystem';

  const toonMat = getSharedToonVertexMat();
  if (scene && typeof scene.add === 'function') {
    scene.add(group);
  }
  group.updateMatrixWorld(true);

  // -------------------------------------------------------------------------
  // 4B. 玩家演出高阶乐器音箱 & 全息 Live 舞台光环（仅开唱时激活，0 动态光源）
  // -------------------------------------------------------------------------
  const fallbackBuskGear = { owned: [], activeInstrumentId: '', activeStageId: '' };

  function getBuskingGearState() {
    if (typeof progressStore?.getBuskingGearState === 'function') {
      const st = progressStore.getBuskingGearState();
      if (st && typeof st === 'object') {
        return {
          owned: Array.isArray(st.owned) ? [...st.owned] : [],
          activeInstrumentId: typeof st.activeInstrumentId === 'string' ? st.activeInstrumentId : '',
          activeStageId: typeof st.activeStageId === 'string' ? st.activeStageId : '',
        };
      }
    }
    return {
      owned: [...fallbackBuskGear.owned],
      activeInstrumentId: fallbackBuskGear.activeInstrumentId,
      activeStageId: fallbackBuskGear.activeStageId,
    };
  }

  function buyBuskingGear(gearId) {
    const def = BUSKING_GEAR_CATALOG.find((g) => g.id === gearId);
    if (!def) return { ok: false, error: '无效演艺装备' };
    let res = null;
    if (typeof progressStore?.buyBuskingGear === 'function') {
      res = progressStore.buyBuskingGear(def.id);
    } else if (typeof progressStore?.spendCoins === 'function') {
      const spend = progressStore.spendCoins(def.price, `busking_gear_${def.id}`);
      if (!spend?.ok) return { ok: false, error: spend?.error || `柳币不足（需 ¥${def.price}）` };
      if (!fallbackBuskGear.owned.includes(def.id)) fallbackBuskGear.owned.push(def.id);
      if (def.slot === 'stage') fallbackBuskGear.activeStageId = def.id;
      else fallbackBuskGear.activeInstrumentId = def.id;
      res = { ok: true, coins: spend.coins };
    } else {
      if (!fallbackBuskGear.owned.includes(def.id)) fallbackBuskGear.owned.push(def.id);
      if (def.slot === 'stage') fallbackBuskGear.activeStageId = def.id;
      else fallbackBuskGear.activeInstrumentId = def.id;
      res = { ok: true };
    }
    if (!res?.ok) {
      hud?.toast?.(res?.error || `柳币不足（需 ¥${def.price}）`, 2200);
      return { ok: false, error: res?.error, buskingGear: getBuskingGearState() };
    }
    sound?.playModInstall?.();
    hud?.toast?.(`已装备演艺器材「${def.name}」！打赏收益大幅提升！`, 2600);
    syncPlayerBuskProps();
    return { ok: true, gear: def, buskingGear: getBuskingGearState() };
  }

  function equipBuskingGear(slot, gearId = '') {
    const gid = typeof gearId === 'string' ? gearId.trim() : '';
    if (typeof progressStore?.equipBuskingGear === 'function') {
      const res = progressStore.equipBuskingGear(slot, gid);
      if (!res?.ok) return res;
    } else {
      if (slot === 'stage') fallbackBuskGear.activeStageId = gid;
      else fallbackBuskGear.activeInstrumentId = gid;
    }
    syncPlayerBuskProps();
    return { ok: true, buskingGear: getBuskingGearState() };
  }

  const playerBuskRigGroup = new THREE.Group();
  playerBuskRigGroup.name = 'PlayerBuskingProStageRig';
  playerBuskRigGroup.visible = false;

  const proAmpMesh = new THREE.Mesh(getProBuskAmpGeo(), toonMat);
  proAmpMesh.name = 'PlayerBuskProAmpProp';
  proAmpMesh.position.set(0, 0, -1.05);
  proAmpMesh.castShadow = false;
  proAmpMesh.receiveShadow = true;
  proAmpMesh.userData.obstacle = true;
  proAmpMesh.userData.isThinBarrier = true;
  playerBuskRigGroup.add(proAmpMesh);

  const holoMatMesh = new THREE.Mesh(getHoloStageMatGeo(), getHoloStageMatMaterial());
  holoMatMesh.name = 'PlayerBuskHoloStageMat';
  holoMatMesh.position.set(0, 0.032, 0);
  holoMatMesh.userData.obstacle = false; // collision-allow-passthrough: busking holo stage mat
  holoMatMesh.userData.skipAnimeOutline = true;
  holoMatMesh.userData.skipPlanarReflection = true;
  playerBuskRigGroup.add(holoMatMesh);

  const buskAuraRing1 = new THREE.Mesh(getGlowRingGeo(), getGlowRingMat(0xccf73a));
  buskAuraRing1.name = 'PlayerBuskAuraRingPrimary';
  buskAuraRing1.position.set(0, 0.042, 0);
  buskAuraRing1.userData.obstacle = false; // collision-allow-passthrough: busking musical visual aura
  buskAuraRing1.userData.skipAnimeOutline = true;
  buskAuraRing1.userData.skipPlanarReflection = true;
  playerBuskRigGroup.add(buskAuraRing1);

  const buskAuraRing2 = new THREE.Mesh(getGlowRingGeo(), getGlowRingMat(0xff4d5a));
  buskAuraRing2.name = 'PlayerBuskAuraRingOuter';
  buskAuraRing2.position.set(0, 0.048, 0);
  buskAuraRing2.scale.set(1.38, 1, 1.38);
  buskAuraRing2.userData.obstacle = false; // collision-allow-passthrough: busking musical visual aura
  buskAuraRing2.userData.skipAnimeOutline = true;
  buskAuraRing2.userData.skipPlanarReflection = true;
  playerBuskRigGroup.add(buskAuraRing2);

  group.add(playerBuskRigGroup);

  const PLAYER_BUSK_AMP_OBB_ID = 'sg-player-busk-pro-amp';
  let buskAmpObbActive = false;

  function syncPlayerBuskProps() {
    if (!localBuskingActive) {
      playerBuskRigGroup.visible = false;
      if (buskAmpObbActive) {
        collision?.removeDynamicOBB?.(PLAYER_BUSK_AMP_OBB_ID);
        buskAmpObbActive = false;
      }
      return;
    }
    const gear = getBuskingGearState();
    const hasProInst = Boolean(gear.activeInstrumentId);
    const hasHoloStage = gear.activeStageId === 'busk_holo_stage';
    const pos = getPlayerXZ();
    const yaw = Number.isFinite(player?.avatar?.rotation?.y) ? player.avatar.rotation.y : 0;
    const gSample = sampleGroundElevation(collision, pos.x, pos.z, pos.y);
    const gy = gSample.ok ? gSample.y : pos.y;

    playerBuskRigGroup.position.set(pos.x, gy, pos.z);
    playerBuskRigGroup.rotation.y = yaw;
    playerBuskRigGroup.visible = true;
    proAmpMesh.visible = hasProInst || hasHoloStage;
    holoMatMesh.visible = hasHoloStage;
    buskAuraRing1.visible = true;
    buskAuraRing2.visible = hasProInst || hasHoloStage;

    // 仅在实体音箱道具显示时注册 Dynamic OBB，绝不留空气墙
    if (proAmpMesh.visible) {
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      collision?.setDynamicOBB?.(PLAYER_BUSK_AMP_OBB_ID, {
        cx: pos.x - 1.05 * sinY,
        cz: pos.z - 1.05 * cosY,
        halfW: 0.68,
        halfL: 0.28,
        yaw,
        yMin: gy - 0.1,
        yMax: gy + 0.95,
        tag: PLAYER_BUSK_AMP_OBB_ID,
      });
      buskAmpObbActive = true;
    } else if (buskAmpObbActive) {
      collision?.removeDynamicOBB?.(PLAYER_BUSK_AMP_OBB_ID);
      buskAmpObbActive = false;
    }
  }

  const remoteBuskersById = new Map();
  let localBuskingActive = false;
  let localBuskingStyle = 'liujiang_breeze';
  let localBuskingPos = { x: 0, z: 0 };
  let buskBeatEnergy = 0;
  let buskFeverActive = false;
  let animClock = 0;

  // 街头卖艺玩家互赏防刷冷却与每日上限账本（按自然日自动重置）
  function getTodayDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function createEmptyTipLedger(dayKey = getTodayDateKey()) {
    return {
      dayKey,
      receivedTotal: 0,
      sentTotal: 0,
      receivedBySender: {},
      sentByTarget: {},
      lastSendMs: 0,
      lastPairReceiveMs: {},
      lastPairSendMs: {},
    };
  }

  function loadTipLedger() {
    const today = getTodayDateKey();
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(BUSK_TIP_LEDGER_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.dayKey === today) {
            return {
              ...createEmptyTipLedger(today),
              ...parsed,
              receivedBySender: { ...(parsed.receivedBySender || {}) },
              sentByTarget: { ...(parsed.sentByTarget || {}) },
              lastPairReceiveMs: { ...(parsed.lastPairReceiveMs || {}) },
              lastPairSendMs: { ...(parsed.lastPairSendMs || {}) },
            };
          }
        }
      }
    } catch {
      /* ignore storage errors */
    }
    return createEmptyTipLedger(today);
  }

  let tipLedger = loadTipLedger();

  function ensureFreshTipLedger() {
    const today = getTodayDateKey();
    if (tipLedger.dayKey !== today) {
      tipLedger = createEmptyTipLedger(today);
      saveTipLedger();
    }
    return tipLedger;
  }

  function saveTipLedger() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BUSK_TIP_LEDGER_KEY, JSON.stringify(tipLedger));
      }
    } catch {
      /* ignore */
    }
  }

  function getBuskingTipCapStatus() {
    const l = ensureFreshTipLedger();
    return {
      dailyReceived: Math.max(0, Math.floor(Number(l.receivedTotal) || 0)),
      dailyReceiveCap: BUSK_TIP_LIMITS.dailyReceiveCap,
      dailySent: Math.max(0, Math.floor(Number(l.sentTotal) || 0)),
      dailySendCap: BUSK_TIP_LIMITS.dailySendCap,
      pairDailyCap: BUSK_TIP_LIMITS.pairDailyCap,
      pairCooldownSec: Math.round(BUSK_TIP_LIMITS.pairCooldownMs / 1000),
    };
  }

  function canSendBuskingTip(targetId, amount = 10) {
    const l = ensureFreshTipLedger();
    const tid = String(targetId || '').trim();
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    if (!tid || amt <= 0) return { ok: false, error: '无效打赏目标或金额' };
    const now = Date.now();
    if (now - (l.lastSendMs || 0) < BUSK_TIP_LIMITS.sendCooldownMs) {
      const waitSec = Math.ceil((BUSK_TIP_LIMITS.sendCooldownMs - (now - l.lastSendMs)) / 1000);
      return { ok: false, error: `打赏冷却中，请 ${waitSec} 秒后再试` };
    }
    const lastPair = Number(l.lastPairSendMs?.[tid]) || 0;
    if (now - lastPair < BUSK_TIP_LIMITS.pairCooldownMs) {
      const waitSec = Math.ceil((BUSK_TIP_LIMITS.pairCooldownMs - (now - lastPair)) / 1000);
      return { ok: false, error: `对同一艺人打赏需间隔 ${Math.round(BUSK_TIP_LIMITS.pairCooldownMs / 1000)} 秒（请 ${waitSec} 秒后再试）` };
    }
    const sentToTarget = Math.max(0, Number(l.sentByTarget?.[tid]) || 0);
    if (sentToTarget + amt > BUSK_TIP_LIMITS.pairDailyCap) {
      return { ok: false, error: `今日对该艺人打赏已达 ¥${BUSK_TIP_LIMITS.pairDailyCap} 上限` };
    }
    if ((l.sentTotal || 0) + amt > BUSK_TIP_LIMITS.dailySendCap) {
      return { ok: false, error: `今日街头打赏支出已达 ¥${BUSK_TIP_LIMITS.dailySendCap} 上限` };
    }
    return { ok: true };
  }

  function sendBuskingTip(targetId, amount = 10) {
    const check = canSendBuskingTip(targetId, amount);
    if (!check.ok) {
      hud?.toast?.(check.error, 2200);
      return check;
    }
    const tid = String(targetId).trim();
    const amt = Math.round(Number(amount) || 10);
    if (progressStore && typeof progressStore.spendCoins === 'function') {
      const spend = progressStore.spendCoins(amt, 'busk_tip');
      if (!spend?.ok) {
        hud?.toast?.(spend?.error || `柳币不足（打赏需 ¥${amt}）`, 2200);
        return { ok: false, error: spend?.error || '柳币不足' };
      }
    }
    const l = ensureFreshTipLedger();
    const now = Date.now();
    l.lastSendMs = now;
    l.lastPairSendMs[tid] = now;
    l.sentTotal = (l.sentTotal || 0) + amt;
    l.sentByTarget[tid] = (l.sentByTarget[tid] || 0) + amt;
    saveTipLedger();
    mpClient?.sendStreetGame?.({ op: 'tip', targetId: tid, amount: amt });
    return { ok: true, amount: amt, status: getBuskingTipCapStatus() };
  }

  function getPlayerXZ() {
    const p = player?.position;
    return {
      x: Number.isFinite(Number(p?.x)) ? Number(p.x) : 0,
      y: Number.isFinite(Number(p?.y)) ? Number(p.y) : 0,
      z: Number.isFinite(Number(p?.z)) ? Number(p.z) : 0,
    };
  }

  const ui = createStreetGamesUI({
    onAwardCoins: (delta, reason) => {
      const raw = Number(delta) || 0;
      if (raw <= 0) return;
      const reasonStr = String(reason || 'street_games');
      const mult = Number(progressStore?.getEarningsMultiplier?.('boardgames')) || 1;
      const finalAmount = Math.max(1, Math.round(raw * mult));
      progressStore?.addCoins?.(finalAmount, reasonStr);
    },
    getLuckBuffMult: getEffectiveLuckMult,
    onGameComplete: (gameKind, meta = {}) => {
      progressStore?.recordDailyBountyProgress?.('minigame', 1);
      progressStore?.addXp?.(Number(meta?.xp) || 20, `street_game_${gameKind || 'play'}`);
      onGameComplete?.(gameKind, meta);
    },
    onBuskBeat: ({ grade = 'good', fever = false } = {}) => {
      buskBeatEnergy = Math.min(1.5, buskBeatEnergy + (grade === 'perfect' ? 0.85 : 0.45));
      buskFeverActive = Boolean(fever);
    },
    getCoins: () => {
      if (progressStore && typeof progressStore.getCoins === 'function') {
        return Number(progressStore.getCoins()) || 0;
      }
      return 600;
    },
    buskingGearCatalog: BUSKING_GEAR_CATALOG,
    getBuskingGearState,
    buyBuskingGear,
    equipBuskingGear,
    getBuskingTipCapStatus,
    onBuskStateChange: (active, style) => {
      const pos = getPlayerXZ();
      localBuskingActive = Boolean(active);
      localBuskingStyle = style || 'liujiang_breeze';
      localBuskingPos = { x: pos.x, z: pos.z };
      syncPlayerBuskProps();

      const gear = getBuskingGearState();
      npcSystem?.setAttractionPoint?.('player-busking', {
        x: pos.x,
        z: pos.z,
        type: 'busking',
        active: localBuskingActive,
      });
      mpClient?.sendStreetGame?.({
        op: 'busk',
        active: localBuskingActive,
        x: Number(pos.x.toFixed(2)),
        z: Number(pos.z.toFixed(2)),
        style: localBuskingStyle,
        instrumentId: gear.activeInstrumentId || '',
        stageId: gear.activeStageId || '',
      });
    },
    getCrowdCount: () => {
      if (npcSystem && typeof npcSystem.getCrowdCountAt === 'function') {
        return Number(npcSystem.getCrowdCountAt(localBuskingPos.x, localBuskingPos.z, 7.5)) || 0;
      }
      return 0;
    },
    onClose: () => {
      if (localBuskingActive) {
        localBuskingActive = false;
        syncPlayerBuskProps();
        npcSystem?.setAttractionPoint?.('player-busking', {
          x: localBuskingPos.x,
          z: localBuskingPos.z,
          type: 'busking',
          active: false,
        });
        mpClient?.sendStreetGame?.({
          op: 'busk',
          active: false,
          x: Number(localBuskingPos.x.toFixed(2)),
          z: Number(localBuskingPos.z.toFixed(2)),
          style: localBuskingStyle,
        });
      }
    },
    sound,
    hud,
    leaderboardClient,
    onOpenLeaderboard,
  });

  // -------------------------------------------------------------------------
  function update(dt) {
    if (disposed) return;
    const step = Math.min(0.06, Math.max(0, Number(dt) || 0));
    animClock += step;

    if (localBuskingActive && playerBuskRigGroup.visible) {
      buskBeatEnergy = Math.max(0, buskBeatEnergy - step * 3.2);
      const feverBoost = buskFeverActive ? 0.22 : 0;
      const beatPulse1 = 1.0 + Math.sin(animClock * 5.2) * 0.1 + buskBeatEnergy * 0.28 + feverBoost;
      const beatPulse2 = 1.32 + Math.cos(animClock * 5.2) * 0.14 + buskBeatEnergy * 0.36 + feverBoost;
      buskAuraRing1.scale.set(beatPulse1, 1, beatPulse1);
      buskAuraRing2.scale.set(beatPulse2, 1, beatPulse2);
    } else {
      buskBeatEnergy = 0;
      buskFeverActive = false;
    }

  }

  function openBusking() {
    if (disposed || player?.isIndoorLocked) return false;
    const pos = getPlayerXZ();
    sound?.playUiClick?.();
    return ui.openVenue(
      {
        id: 'portable_busking',
        type: 'busking',
        name: '柳州街头 · 随地吉他弹唱卖艺',
        shortName: '随地弹唱卖艺',
        x: pos.x,
        y: pos.y,
        z: pos.z,
        desc: '随地支起吉他开唱 · 吸引附近街坊 NPC 围观与玩家打赏',
        icon: '乐',
      },
      null
    );
  }

  function handleNetMessage(msg) {
    if (disposed || !msg || msg.t !== 'sg') return;

    if (msg.op === 'buskers') {
      remoteBuskersById.clear();
      for (const b of msg.buskers || []) if (b?.id) remoteBuskersById.set(b.id, b);
    } else if (msg.op === 'busk_state') {
      if (msg.id) {
        if (msg.active) {
          remoteBuskersById.set(msg.id, {
            id: msg.id,
            name: msg.name || '街头艺人',
            x: Number(msg.x) || 0,
            z: Number(msg.z) || 0,
            style: msg.style || 'liujiang_breeze',
          });
        } else {
          remoteBuskersById.delete(msg.id);
        }
      }
    } else if (msg.op === 'tip') {
      const selfId = mpClient?.getSelfId?.();
      const amount = Math.max(0, Math.round(Number(msg.amount) || 0));
      if (selfId && msg.targetId === selfId && amount > 0) {
        const l = ensureFreshTipLedger();
        const senderKey = String(msg.fromId || msg.fromName || 'anon').trim();
        const now = Date.now();
        const lastFromSender = Number(l.lastPairReceiveMs?.[senderKey]) || 0;
        const senderDaily = Math.max(0, Number(l.receivedBySender?.[senderKey]) || 0);
        const dailyRemain = Math.max(0, BUSK_TIP_LIMITS.dailyReceiveCap - (l.receivedTotal || 0));
        const pairRemain = Math.max(0, BUSK_TIP_LIMITS.pairDailyCap - senderDaily);

        if (now - lastFromSender < BUSK_TIP_LIMITS.pairCooldownMs) {
          ui.notifyTipReceived({
            fromName: msg.fromName,
            amount: 0,
            cappedReason: `同位街坊打赏冷却中（每 ${Math.round(BUSK_TIP_LIMITS.pairCooldownMs / 1000)} 秒限计入 1 次）`,
            capStatus: getBuskingTipCapStatus(),
          });
        } else {
          const grantAmt = Math.min(amount, dailyRemain, pairRemain);
          if (grantAmt > 0) {
            l.lastPairReceiveMs[senderKey] = now;
            l.receivedTotal = (l.receivedTotal || 0) + grantAmt;
            l.receivedBySender[senderKey] = senderDaily + grantAmt;
            saveTipLedger();
            progressStore?.addCoins?.(grantAmt, 'busking_player_tip');
            sound?.playCoinChime?.();
            const capNote =
              grantAmt < amount
                ? dailyRemain <= pairRemain
                  ? `（今日收赏上限 ¥${BUSK_TIP_LIMITS.dailyReceiveCap}）`
                  : `（同位街坊日上限 ¥${BUSK_TIP_LIMITS.pairDailyCap}）`
                : '';
            hud?.toast?.(`收到「${msg.fromName || '热心市民'}」打赏 ¥${grantAmt} 柳币${capNote}！`, 3000);
            ui.notifyTipReceived({
              fromName: msg.fromName,
              amount: grantAmt,
              capStatus: getBuskingTipCapStatus(),
            });
          } else {
            const reasonText =
              dailyRemain <= 0
                ? `今日街头收赏已达 ¥${BUSK_TIP_LIMITS.dailyReceiveCap} 上限`
                : `今日来自该街坊的打赏已达 ¥${BUSK_TIP_LIMITS.pairDailyCap} 上限`;
            hud?.toast?.(`感谢「${msg.fromName || '热心市民'}」捧场！${reasonText}`, 2600);
            ui.notifyTipReceived({
              fromName: msg.fromName,
              amount: 0,
              cappedReason: reasonText,
              capStatus: getBuskingTipCapStatus(),
            });
          }
        }
      }
    } else if (msg.op === 'record') {
      const selfId = mpClient?.getSelfId?.();
      const sc = Math.round(Number(msg.score) || 0);
      if (sc > 0 && msg.id && msg.id !== selfId) {
        const gName = msg.game === 'basketball' ? '电玩城投篮' : '街头弹唱';
        hud?.toast?.(`街坊战报 · ${msg.name || '柳州玩家'} 在${gName}砍下 ${sc} 分！`, 2800);
      }
    } else if (msg.op === 'error') {
      const errText = msg.msg || msg.message;
      if (errText) hud?.toast?.(String(errText), 2400);
    }

    ui.handleNetMessage(msg);
  }

  function isActive() {
    return ui.isOpen();
  }

  function closeActive() {
    ui.close();
  }

  function getState() {
    return {
      active: ui.isOpen(),
      activeGame: ui.getActiveGame(),
      activeVenueId: ui.getCurrentVenue()?.id || null,
      isBusking: localBuskingActive,
      remoteBuskersCount: remoteBuskersById.size,
    };
  }

  function dispose() {
    if (disposed) return;
    ui.close();
    disposed = true;
    ui.dispose();
    collision?.removeDynamicOBB?.(PLAYER_BUSK_AMP_OBB_ID);
    safeDisposeInstance(group);
    if (group.parent) group.parent.remove(group);
  }

  function getSightlineAnchor() {
    if (!ui.isOpen()) return null;
    const v = ui.getCurrentVenue?.();
    if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.z)) return null;
    const vy = Number.isFinite(v.y) ? v.y : 0;
    return {
      x: v.x,
      y: vy + 1.0,
      z: v.z,
      targetX: v.x,
      targetY: vy + 0.9,
      targetZ: v.z,
      radius: 16,
    };
  }

  return {
    group,
    getSightlineAnchor,
    update,
    openBusking,
    getBuskingGearState,
    buyBuskingGear,
    equipBuskingGear,
    getBuskingTipCapStatus,
    canSendBuskingTip,
    sendBuskingTip,
    handleNetMessage,
    isActive,
    closeActive,
    getState,
    setLeaderboardClient(client) {
      ui.setLeaderboardClient?.(client);
    },
    setOnOpenLeaderboard(fn) {
      ui.setOnOpenLeaderboard?.(fn);
    },
    setLuckBuffGetter,
    dispose,
  };
}

export { createStreetGamesSystem as createStreetBoardGames };
