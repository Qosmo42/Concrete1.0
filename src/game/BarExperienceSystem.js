import * as THREE from 'three';
import {
  BAR_FAST_DRINKS,
  SHENLONG_PACKAGES,
  CLUB_MUSIC_TRACKS,
  DJ_SAMPLER_PADS,
  BAR_DICE_NPCS,
  getCocktailById,
  getShenlongPackageById,
  getClubMusicTrackById,
  getDjSamplerPadById,
  getTipsyStage,
  pickRandomDrunkBanter,
  evaluateLiarDiceCount,
  isValidDiceBid,
  computeNpcDiceAction,
} from './BarCocktailCatalog.js';
import { createBarClubMusicEngine } from './BarClubMusicEngine.js';
import { createBarMenuModal } from '../ui/BarMenuModal.js';
import { createPoolSystem } from './PoolSystem.js';
import { MATCH_VERSION, TABLE_TURN_MS } from './TableRules.js';
import { createDiceKit, createLiveDiceTable } from './LiveDiceTable.js';
import { createBarDiceModal } from '../ui/BarDiceModal.js';
import { createBarExperienceHUD } from '../ui/BarExperienceHUD.js';
import { createClubDjSimulatorHUD } from '../ui/ClubDjSimulatorHUD.js';
import {
  NET_FLAG_BAR_DJ,
  NET_FLAG_BAR_SITTING,
  REST_STOOL,
  NET_FLAG_BAR_SIP,
  NET_FLAG_BAR_TOAST,
  NET_FLAG_BAR_DANCE,
  NET_BAR_TIPSY_SHIFT,
  encodeBarTipsyStage,
} from '../net/NetSyncFlags.js';

/**
 * 萝卜洲夜场。管理点单、吧椅、酒水动作、DJ 台和游戏入座。
 * 八张骰桌走 BarDiceManager 或访客本地局。八号球房的两张球桌走
 * PoolSystem，联网由 PoolManager 结算，离线用相同规则练习。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isTypingElement(el) {
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

function distSqXZ(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function rollFiveDice() {
  return [0, 0, 0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
}

export function createBarExperienceSystem({
  engine,
  player,
  luobozhouSunsetBar,
  progressStore,
  authClient = null,
  multiplayer = null,
  remotePlayers = null,
  hud = null,
  sound = null,
  isGameplayBlocked = null,
  onCloseOtherModals = null,
  onModalOpenChange = null,
} = {}) {
  const islandOrigin = luobozhouSunsetBar?.frame?.ORIGIN || { x: 572, z: -1540 };
  const musicEngine = createBarClubMusicEngine({
    initialTrackId: 'savaya_edm',
    getPlaybackContext: sound?.getPlaybackContext,
    getClubOutput: sound?.getClubOutput,
    getClubMusicLevel: sound?.getClubMusicLevel,
    volume: 0.52,
    muted: false,
    islandCenter: { x: islandOrigin.x, z: islandOrigin.z },
  });

  // 玩家状态
  let heldDrinkId = null;
  let sipsLeft = 0;
  let sipsMax = 3;
  let drunkLevel = 0;
  let tastedIds = new Set();
  let seatedStool = null;
  let pendingStoolLook = null;
  let stoolExit = null;
  let djActive = false;
  let pendingDjLook = null;
  let liveDjUserId = null;
  let liveDjNick = null;
  let clubDanceActive = false;
  let sipPulseTimer = 0;
  let toastPulseTimer = 0;
  let blackoutInProgress = false;
  let lastBanterText = '';
  let autoBanterCooldown = 7.5;
  let lastBanterPostMs = 0;
  let lastBeatFxNonce = 0;
  let hudDirty = true;
  let hudSyncAccum = 0;
  let lastOnIsland = false;
  let disposed = false;

  // 神龙套活跃信息与访客去重
  let activeShenlong = null;
  const localClaimedParades = new Set();

  // 访客本地 3D 摇骰盅离线兜底局状态
  let localDiceTable = null;
  let localDiceNpcTimer = null;

  function getToken() {
    const t = authClient?.getToken?.();
    if (typeof authClient?.getToken === 'function') return t || '';
    try {
      return typeof localStorage !== 'undefined'
        ? localStorage.getItem('lz_auth_token_v1') || localStorage.getItem('lz_auth_token') || ''
        : '';
    } catch {
      return '';
    }
  }

  function getLocalUserId() {
    return String(
      authClient?.getUser?.()?.id ||
        multiplayer?.getMyUserId?.() ||
        multiplayer?.getSelfUserId?.() ||
        'guest_local'
    );
  }

  function getLocalNick() {
    return String(
      authClient?.getUser?.()?.nickname ||
        multiplayer?.getMyNick?.() ||
        progressStore?.getNickname?.() ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('lz_mp_nick') : '') ||
        '龙城潮玩客'
    );
  }

  async function apiGet(url) {
    const token = getToken();
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { method: 'GET', headers });
    const data = await res.json().catch(() => ({}));
    if (disposed || token !== getToken()) return { ok: false, data: { error: '游戏会话已切换' } };
    return { status: res.status, ok: res.ok && data?.ok !== false, data };
  }

  async function apiPost(url, body = {}) {
    const token = getToken();
    if (token && (url === '/api/bar/order' || url === '/api/bar/shenlong' ||
        url === '/api/bar/toast' || (url === '/api/bar/dice/start' && body.wager > 0 && !body.cancel))) {
      const saved = await progressStore?.flushPendingCloudSave?.();
      if (disposed || getToken() !== token || saved?.ok === false) {
        return { ok: false, data: { error: '进度未保存，本次未扣款，请稍后重试' } };
      }
    }
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (disposed || token !== getToken()) return { ok: false, data: { error: '游戏会话已切换' } };
    return { status: res.status, ok: res.ok && data?.ok !== false, data };
  }

  function syncCoinsFromServer(coins, saveRevision) {
    // 旁观广播不带个人余额。空值表示未下发，合法的数字 0 仍然要同步。
    if (!getToken() || !Number.isFinite(coins) || coins < 0) return;
    const rev = Number.isSafeInteger(saveRevision) && saveRevision > 0 ? saveRevision : null;
    if (rev === null || rev <= (progressStore?.getSaveRevision?.() || 0)) return;
    progressStore?.applyServerCoinSync?.(coins, rev, 'bar:server');
  }

  function applyLocalAvatarBarState() {
    const av = player?.avatar?.userData;
    const heldSpec = heldDrinkId ? getCocktailById(heldDrinkId) : null;
    if (av) {
      if (heldSpec && sipsLeft > 0) {
        const denom = Math.max(1, sipsMax || heldSpec.sips || 3);
        av.setHeldDrink?.(heldSpec, clamp(sipsLeft / denom, 0.14, 1));
      } else {
        av.setHeldDrink?.(null, 0);
      }
      av.setDjMode?.(djActive);
      av.setTipsyLevel?.(drunkLevel);
    }
    player?.setDrunkLevel?.(drunkLevel);
    hudDirty = true;
  }

  function isPlayerOnIsland() {
    const p = player?.position;
    if (!p) return false;
    return distSqXZ(p.x, p.z, islandOrigin.x, islandOrigin.z) <= 185 * 185;
  }

  function getStateSnapshot() {
    const heldDrink = heldDrinkId ? getCocktailById(heldDrinkId) : null;
    const beat = musicEngine.getBeatState();
    return {
      heldDrink,
      heldDrinkId,
      sipsLeft,
      sipsMax,
      drunkLevel,
      tipsyLevel: drunkLevel,
      tipsyStage: getTipsyStage(drunkLevel),
      tastedIds: Array.from(tastedIds),
      isSeated: Boolean(seatedStool),
      seatedStoolId: seatedStool?.id || null,
      djActive,
      liveDjUserId,
      liveDjNick,
      clubDanceActive,
      onIsland: isPlayerOnIsland(),
      trackId: beat.trackId,
      bpm: beat.bpm,
      isBuildingUp: beat.isBuildingUp,
      isDropping: beat.isDropping,
      musicMuted: beat.muted,
      tracks: CLUB_MUSIC_TRACKS,
      activeShenlong,
      coins: progressStore?.getCoins?.() ?? 0,
    };
  }

  function syncHudNow() {
    barHud?.update?.(getStateSnapshot());
    hudDirty = false;
  }

  // ---------- 1. 3D 头顶醉酒碎碎念气泡 ----------
  async function triggerDrunkBanter(customText = '', { broadcast = true } = {}) {
    const line = String(customText || '').trim() || pickRandomDrunkBanter(lastBanterText);
    if (!line) return false;
    lastBanterText = line;
    player?.avatar?.userData?.setDrunkBanter?.(line, 4.3);
    const now = Date.now();
    if (broadcast && getToken() && now - lastBanterPostMs >= 3200) {
      lastBanterPostMs = now;
      apiPost('/api/bar/banter', { text: line }).catch(() => {});
    }
    return true;
  }

  // ---------- 2. 100% 醉酒断片 -> 无边泳池粉色火烈鸟醒来 ----------
  function triggerBlackoutSequence() {
    if (blackoutInProgress || disposed) return false;
    blackoutInProgress = true;
    closeAllModals({ leaveServer: true });
    if (seatedStool) standUpFromStool({ silent: true });
    if (djActive) void exitDjBooth({ silent: true });
    clubDanceActive = false;
    heldDrinkId = null;
    sipsLeft = 0;
    applyLocalAvatarBarState();
    syncHudNow();

    barHud.playBlackoutWakeup({
      onPeakTeleport: () => {
        const spot = luobozhouSunsetBar?.getFlamingoWakeupSpot?.();
        if (spot && player?.teleport) {
          player.teleport(spot.x, spot.z, spot.y, { exitIndoor: true, exact: true, yaw: spot.yaw });
        }
        drunkLevel = 35;
        applyLocalAvatarBarState();
        syncHudNow();
        if (getToken()) {
          apiPost('/api/bar/blackout-recover', {}).catch(() => {});
        }
      },
      onComplete: () => {
        blackoutInProgress = false;
        void triggerDrunkBanter('我怎么抱着粉色火烈鸟在泳池里醒来了？！', { broadcast: true });
        hud?.toast?.('你昨晚彻底喝断片了！已在巴厘无边泳池粉色火烈鸟旁苏醒（醉酒度回落至 35%）', 4200);
        syncHudNow();
      },
    });
    return true;
  }

  function applyDrunkDelta(delta) {
    const next = clamp(drunkLevel + (Number(delta) || 0), 0, 100);
    drunkLevel = next;
    applyLocalAvatarBarState();
    syncHudNow();
    if (drunkLevel >= 100) {
      triggerBlackoutSequence();
    }
  }

  // ---------- 3. 快饮 / 火焰一口闷 / 干杯 / 放下 ----------
  function applyLocalFallbackOrder(drink) {
    const price = Math.max(0, Number(drink.price) || 0);
    const infinite = Boolean(progressStore?.isInfiniteCoins?.());
    if (price > 0 && !infinite) {
      const curCoins = progressStore?.getCoins?.() ?? 0;
      if (curCoins < price) {
        return { ok: false, error: `柳币不足，需要 ¥${price}（当前 ¥${Math.floor(curCoins)}）` };
      }
      const spent = progressStore?.spendCoins?.(price, `club_drink:${drink.id}`);
      if (spent === false) {
        return { ok: false, error: '柳币扣款失败' };
      }
    }
    heldDrinkId = drink.id;
    sipsMax = Math.max(1, Number(drink.sips) || 3);
    sipsLeft = sipsMax;
    tastedIds.add(drink.id);
    applyLocalAvatarBarState();
    syncHudNow();
    return {
      ok: true,
      drinkId: drink.id,
      sipsLeft,
      sipsMax,
      coins: progressStore?.getCoins?.() ?? 0,
      tastedIds: Array.from(tastedIds),
    };
  }

  async function orderDrink(arg1, arg2) {
    // 兼容 orderDrink({ drinkId, venueId }) 与 orderDrink(drinkId, venueId)
    const drinkId = typeof arg1 === 'string' ? arg1 : arg1?.drinkId;
    const venueId = (typeof arg1 === 'object' ? arg1?.venueId : arg2) || 'main_bar';
    const drink = getCocktailById(drinkId);
    if (!drink) return { ok: false, error: '未找到该款饮品' };
    musicEngine.unlockAudio();

    if (!getToken()) {
      const localRes = applyLocalFallbackOrder(drink);
      if (localRes.ok) {
        if (drink.isFlaming) musicEngine.triggerFlamingShotWhoosh();
        else musicEngine.triggerGlassClink();
        hud?.toast?.(
          drink.isFlaming
            ? `已端起「${drink.name}」！蓝金火焰燃烧中，按 [R] 火焰一口闷！`
            : `已端起「${drink.name}」· 按 [R] 喝一口 / [G] 干杯 / [Z] 热舞`,
          2800
        );
      }
      return localRes;
    }

    try {
      const { ok, data } = await apiPost('/api/bar/order', { drinkId: drink.id, venueId });
      if (!ok) {
        return { ok: false, error: data?.error || data?.message || '点酒失败，请稍后重试' };
      }
      syncCoinsFromServer(data.coins, data.saveRevision);
      if (Array.isArray(data.tastedIds)) tastedIds = new Set(data.tastedIds);
      heldDrinkId = data.drinkId || drink.id;
      sipsMax = Math.max(1, Number(data.sipsMax ?? drink.sips) || 3);
      sipsLeft = Math.max(1, Number(data.sipsLeft ?? sipsMax) || sipsMax);
      applyLocalAvatarBarState();
      syncHudNow();
      if (drink.isFlaming) musicEngine.triggerFlamingShotWhoosh();
      else musicEngine.triggerGlassClink();
      hud?.toast?.(
        drink.isFlaming
          ? `已端起「${drink.name}」！按 [R] 火焰一口闷，瞬间上头 +${drink.drunkDelta}%！`
          : `已端起「${drink.name}」· 按 [R] 喝 / [G] 干杯 / [Z] 热舞`,
        2600
      );
      return {
        ok: true,
        drinkId: heldDrinkId,
        sipsLeft,
        sipsMax,
        coins: data.coins,
        tastedIds: Array.from(tastedIds),
      };
    } catch {
      return { ok: false, error: '网络波动，请稍后重试' };
    }
  }

  async function sipDrink() {
    if (!heldDrinkId || sipsLeft <= 0 || blackoutInProgress) return false;
    musicEngine.unlockAudio();
    const drink = getCocktailById(heldDrinkId);
    const isFlaming = Boolean(drink?.isFlaming);
    const isOneShot = isFlaming || (Number(drink?.sips) || sipsMax) <= 1;
    const isSoberWater = (Number(drink?.drunkDelta) || 0) < 0;

    sipPulseTimer = isOneShot ? 1.15 : 1.35;
    player?.avatar?.userData?.triggerDrinkSip?.({ isFlaming, bottomsUp: isOneShot });
    if (isFlaming) musicEngine.triggerFlamingShotWhoosh();
    else musicEngine.triggerGlassClink();

    const drankId = heldDrinkId;
    const nextSips = Math.max(0, sipsLeft - 1);
    const perSipDelta = isOneShot
      ? Number(drink?.drunkDelta) || 0
      : Math.round((Number(drink?.drunkDelta) || 16) / Math.max(1, sipsMax));

    sipsLeft = nextSips;
    let shouldBlackout = false;

    if (getToken()) {
      try {
        const { ok, data } = await apiPost('/api/bar/sip', { drinkId: drankId, sipsLeft: nextSips });
        if (ok) {
          if (Number.isFinite(Number(data.drunkLevel ?? data.tipsy))) {
            drunkLevel = clamp(Number(data.drunkLevel ?? data.tipsy), 0, 100);
          } else {
            drunkLevel = clamp(drunkLevel + perSipDelta, 0, 100);
          }
          shouldBlackout = Boolean(data.blackout || drunkLevel >= 100);
          if (data.activeDrink && Number(data.activeDrink.sipsLeft) > 0) {
            heldDrinkId = data.activeDrink.drinkId;
            sipsLeft = Number(data.activeDrink.sipsLeft);
          } else if (nextSips <= 0) {
            heldDrinkId = null;
            sipsLeft = 0;
          }
        }
      } catch {
        drunkLevel = clamp(drunkLevel + perSipDelta, 0, 100);
        shouldBlackout = drunkLevel >= 100;
      }
    } else {
      drunkLevel = clamp(drunkLevel + perSipDelta, 0, 100);
      shouldBlackout = drunkLevel >= 100;
    }

    if (sipsLeft <= 0) {
      // 延迟 0.9s 撤杯，保证仰头一口闷动作播完整！
      const finishedId = drankId;
      window.setTimeout(() => {
        if (heldDrinkId === finishedId && sipsLeft <= 0) {
          heldDrinkId = null;
          applyLocalAvatarBarState();
          syncHudNow();
        }
      }, 920);
    }

    applyLocalAvatarBarState();
    syncHudNow();

    if (shouldBlackout) {
      window.setTimeout(() => triggerBlackoutSequence(), 680);
      return true;
    }

    if (isSoberWater) {
      void triggerDrunkBanter('冰镇蜂蜜水一口回魂！我还能再战三轮！', { broadcast: true });
      hud?.toast?.(`冰爽醒酒！醉酒度骤降至 ${Math.round(drunkLevel)}%`, 2200);
    } else if (isFlaming) {
      void triggerDrunkBanter('', { broadcast: true });
      hud?.toast?.(
        `火焰一口闷「${drink?.name || ''}」！上头指数飙至 ${Math.round(drunkLevel)}%（${getTipsyStage(drunkLevel).name}）`,
        2600
      );
    } else if (drunkLevel >= 55) {
      void triggerDrunkBanter('', { broadcast: true });
    }
    return true;
  }

  async function toastDrink() {
    if (!heldDrinkId || sipsLeft <= 0) return false;
    musicEngine.unlockAudio();
    toastPulseTimer = 1.65;
    player?.avatar?.userData?.triggerDrinkToast?.();
    musicEngine.triggerGlassClink();
    const p = player?.position;
    if (p) {
      remotePlayers?.spawnBarToastVfx?.(p.x, p.y + 1.55, p.z);
    }

    if (!getToken()) {
      barHud.showCheersBanner('举杯干杯！落日星海敬今夜！', 2400);
      return true;
    }

    try {
      const { ok, data } = await apiPost('/api/bar/toast', {
        drinkId: heldDrinkId,
        x: p?.x || 0,
        y: p?.y || 0,
        z: p?.z || 0,
      });
      if (ok) {
        if (Number.isFinite(data.coins)) syncCoinsFromServer(data.coins, data.saveRevision);
        const mutuals = Array.isArray(data.mutualNicks) ? data.mutualNicks : [];
        if (mutuals.length > 0) {
          barHud.showCheersBanner(`与 ${mutuals.join('、')} 默契碰杯！双方各得 +¥15 柳币`, 3200);
        } else {
          barHud.showCheersBanner('举杯邀饮！附近好友 6 秒内按 [G] 干杯各得 +¥15', 2600);
        }
      }
    } catch {
      barHud.showCheersBanner('举杯干杯！', 2000);
    }
    return true;
  }

  async function dropDrink() {
    if (!heldDrinkId) return false;
    heldDrinkId = null;
    sipsLeft = 0;
    applyLocalAvatarBarState();
    syncHudNow();
    if (getToken()) {
      apiPost('/api/bar/drop', {}).catch(() => {});
    }
    hud?.toast?.('已放下酒杯', 1400);
    return true;
  }

  // ---------- 4. 神龙套 · 全岛排面巡游 & 免费香槟塔蹭酒 ----------
  function triggerShenlongShow(ev) {
    if (!ev || !ev.packageId) return;
    const pkg = getShenlongPackageById(ev.packageId) || SHENLONG_PACKAGES[0];
    activeShenlong = {
      id: ev.id || `sl_${Date.now()}`,
      packageId: pkg.id,
      hostUserId: ev.hostUserId || '',
      hostNick: ev.hostNick || '龙城大老板',
      x: Number(ev.x) || islandOrigin.x,
      z: Number(ev.z) || islandOrigin.z,
      remainingFlutes: Number(ev.remainingFlutes ?? ev.freeFlutes ?? pkg.freeFlutes) || pkg.freeFlutes,
      totalFlutes: Number(ev.totalFlutes ?? ev.freeFlutes ?? pkg.freeFlutes) || pkg.freeFlutes,
      expiresAt: Number(ev.expiresAt) || Date.now() + (pkg.towerTtlSec || 45) * 1000,
    };
    luobozhouSunsetBar?.launchShenlongParade?.({
      id: activeShenlong.id,
      packageId: pkg.id,
      hostNick: activeShenlong.hostNick,
      x: activeShenlong.x,
      z: activeShenlong.z,
      expiresAt: activeShenlong.expiresAt,
      remainingFlutes: activeShenlong.remainingFlutes,
      totalFlutes: activeShenlong.totalFlutes,
    });
    musicEngine.triggerChampagnePopAndCheer();
    if (pkg.tier >= 2) {
      luobozhouSunsetBar?.triggerClubPyro?.(pkg.tier >= 3 ? 6.5 : 4.0);
      luobozhouSunsetBar?.triggerClubLaserStrobe?.(pkg.tier >= 3 ? 7.5 : 4.5);
    }
    barHud.showShenlongBanner({
      hostNick: activeShenlong.hostNick,
      packageName: pkg.name,
      bottleCount: pkg.bottleCount,
      durationMs: 7500,
    });
    hudDirty = true;
    syncHudNow();
  }

  async function launchShenlong({ packageId, venueId = 'main_bar' } = {}) {
    const pkg = getShenlongPackageById(packageId);
    if (!pkg) return { ok: false, error: '未找到该档神龙套' };
    musicEngine.unlockAudio();
    const p = player?.position || islandOrigin;

    if (!getToken()) {
      const infinite = Boolean(progressStore?.isInfiniteCoins?.());
      if (!infinite) {
        const curCoins = progressStore?.getCoins?.() ?? 0;
        if (curCoins < pkg.price) {
          return { ok: false, error: `柳币不足，开启「${pkg.name}」需要 ¥${pkg.price}` };
        }
        const spent = progressStore?.spendCoins?.(pkg.price, `shenlong:${pkg.id}`);
        if (spent === false) return { ok: false, error: '柳币扣款失败' };
      }
      const localEv = {
        id: `local_sl_${Date.now()}`,
        packageId: pkg.id,
        hostUserId: getLocalUserId(),
        hostNick: getLocalNick(),
        x: p.x,
        z: p.z,
        freeFlutes: pkg.freeFlutes,
        remainingFlutes: pkg.freeFlutes,
        expiresAt: Date.now() + (pkg.towerTtlSec || 45) * 1000,
      };
      // 老板开套同时自动端起一杯流金香槟，1:1 对齐联机端酒表现
      heldDrinkId = 'shenlong_gold_flute';
      sipsMax = 2;
      sipsLeft = 2;
      applyLocalAvatarBarState();
      triggerShenlongShow(localEv);
      return { ok: true, parade: localEv, coins: progressStore?.getCoins?.() ?? 0 };
    }

    try {
      const { ok, data } = await apiPost('/api/bar/shenlong', {
        packageId: pkg.id,
        venueId,
        x: p.x,
        z: p.z,
      });
      if (!ok) {
        return { ok: false, error: data?.error || data?.message || '开启神龙套失败' };
      }
      syncCoinsFromServer(data.coins, data.saveRevision);
      // 同步大老板本地手持流金香槟（与服务端广播给远端玩家的 activeDrink 完全一致）
      const ad = data.activeDrink;
      if (ad && ad.drinkId) {
        const sp = getCocktailById(ad.drinkId);
        heldDrinkId = ad.drinkId;
        sipsMax = Math.max(1, Number(ad.sipsMax ?? sp?.sips) || 2);
        sipsLeft = Math.max(1, Number(ad.sipsLeft) || 2);
      } else {
        heldDrinkId = 'shenlong_gold_flute';
        sipsMax = 2;
        sipsLeft = 2;
      }
      applyLocalAvatarBarState();
      // 立即本地触发（WS 若随后到达同 id 则自动去重刷新）
      const parade = data.parade || data.activeShenlong || data;
      if (parade?.id && (!activeShenlong || activeShenlong.id !== parade.id)) {
        triggerShenlongShow({
          id: parade.id,
          packageId: parade.packageId || pkg.id,
          hostUserId: parade.hostUserId || getLocalUserId(),
          hostNick: parade.hostNick || getLocalNick(),
          x: parade.x ?? p.x,
          z: parade.z ?? p.z,
          freeFlutes: parade.freeFlutes ?? pkg.freeFlutes,
          remainingFlutes: parade.remainingFlutes ?? pkg.freeFlutes,
          expiresAt: parade.expiresAt ?? Date.now() + 45000,
        });
      } else {
        syncHudNow();
      }
      return { ok: true, parade, coins: data.coins, activeDrink: ad || { drinkId: heldDrinkId, sipsLeft, sipsMax } };
    } catch {
      return { ok: false, error: '网络异常，请稍后重试' };
    }
  }

  async function claimShenlongFlute(paradeId) {
    const pickup = luobozhouSunsetBar?.getActiveChampagnePickup?.() || activeShenlong;
    const pid = String(paradeId || pickup?.paradeId || pickup?.id || activeShenlong?.id || '');
    if (!pid) return false;
    musicEngine.unlockAudio();

    if (!getToken()) {
      if (localClaimedParades.has(pid)) {
        hud?.toast?.('本场神龙套免费香槟你已经领过一杯啦！', 2200);
        return false;
      }
      localClaimedParades.add(pid);
      heldDrinkId = 'shenlong_gold_flute';
      sipsMax = 2;
      sipsLeft = 2;
      if (activeShenlong && activeShenlong.id === pid) {
        activeShenlong.remainingFlutes = Math.max(0, (activeShenlong.remainingFlutes || 1) - 1);
        luobozhouSunsetBar?.updateShenlongFlutes?.(pid, activeShenlong.remainingFlutes);
      }
      musicEngine.triggerGlassClink();
      applyLocalAvatarBarState();
      syncHudNow();
      hud?.toast?.('免费蹭到一杯「神龙套 · 流金香槟」！快按 [G] 和大老板干杯！', 2800);
      return true;
    }

    try {
      const { ok, data } = await apiPost('/api/bar/shenlong/claim', { paradeId: pid });
      if (!ok) {
        hud?.toast?.(data?.error || '本场神龙香槟暂不可领', 2200);
        return false;
      }
      heldDrinkId = data.drinkId || 'shenlong_gold_flute';
      sipsMax = Math.max(1, Number(data.sipsMax) || 2);
      sipsLeft = Math.max(1, Number(data.sipsLeft) || 2);
      if (Number.isFinite(Number(data.remainingFlutes))) {
        if (activeShenlong && activeShenlong.id === pid) activeShenlong.remainingFlutes = Number(data.remainingFlutes);
        luobozhouSunsetBar?.updateShenlongFlutes?.(pid, Number(data.remainingFlutes));
      }
      musicEngine.triggerGlassClink();
      applyLocalAvatarBarState();
      syncHudNow();
      hud?.toast?.('免费领到「神龙套 · 流金香槟」！按 [G] 全场碰杯！', 2800);
      return true;
    } catch {
      hud?.toast?.('领取失败，请重试', 2000);
      return false;
    }
  }

  // ---------- 5. 360° 落日主吧台高脚椅落座 ----------
  const _seatEyeVec = new THREE.Vector3();
  const stoolRideController = {
    id: 'bar_stool_seat',
    restPose: REST_STOOL,
    get restExit() {
      return stoolExit;
    },
    onReplaced: () => standUpFromStool({ silent: true }),
    allowEmotes: () => false,
    onTeleport() {
      standUpFromStool({ silent: true, restore: false });
    },
    update(dt, api) {
      if (!seatedStool) {
        player?.setExternalRide?.(null);
        return;
      }
      if (api.movingStick && !api.photo && !player.isInputLocked) {
        standUpFromStool({ silent: true });
        return;
      }
      if (pendingStoolLook) {
        api.setLookAngles?.(pendingStoolLook.yaw, pendingStoolLook.pitch);
        pendingStoolLook = null;
      }
      api.setPose(
        seatedStool.x,
        seatedStool.y,
        seatedStool.z,
        seatedStool.yaw,
        {
          speed: 0,
          grounded: true,
          velY: 0,
          turnRate: 0,
          rest: REST_STOOL,
          emote: null,
        },
        dt,
        0,
        0
      );
      if (!api.photo) {
        if (api.view === 'first') {
          _seatEyeVec.set(seatedStool.x, seatedStool.y + 0.84, seatedStool.z);
          api.applyFirstPersonCamera(dt, _seatEyeVec, 62, 0.02);
        } else {
          api.applyThirdPersonCamera(dt, seatedStool.x, seatedStool.y, seatedStool.z, false, 3.45, 0.62);
        }
      }
    },
  };

  function sitOnStool(stoolOrIdx) {
    const venues = luobozhouSunsetBar?.getBarVenues?.();
    const stools = venues?.main_bar_stools || [];
    const target =
      typeof stoolOrIdx === 'number'
        ? stools[stoolOrIdx] || null
        : stoolOrIdx && Number.isFinite(stoolOrIdx.x)
          ? stoolOrIdx
          : stools[0] || null;
    if (!target || !player) return false;
    if (djActive) void exitDjBooth({ silent: true });
    clubDanceActive = false;
    if (player.mode !== 'foot') player.dismount?.({ silent: true });
    if (remotePlayers?.isSeatTaken?.(target)) {
      hud?.toast?.('这里有人了，试试旁边的空位');
      return false;
    }
    if (!seatedStool && player.position) {
      stoolExit = {
        ...player.position,
        yaw: player.facingYaw,
        look: player.externalRideApi?.camYaw,
        pitch: player.externalRideApi?.camPitch,
      };
    }
    seatedStool = target;
    pendingStoolLook = { yaw: target.yaw, pitch: 0.14 };
    player.setExternalRide?.(stoolRideController);
    if (player.position) player.position.set(target.x, target.y, target.z);
    sound?.playUiClick?.();
    hud?.toast?.('已落座 360° 落日吧台 · 按 [F] 打开快饮与神龙套菜单，按 [E] 或移动起身', 2800);
    syncHudNow();
    return true;
  }

  function standUpFromStool({ silent = false, restore = true } = {}) {
    if (!seatedStool) return false;
    const prev = seatedStool;
    const exit = stoolExit;
    stoolExit = null;
    seatedStool = null;
    pendingStoolLook = null;
    player?.setExternalRide?.(null);
    if (restore && exit && player?.externalRideApi?.setPose) {
      const api = player.externalRideApi;
      api.setPose(exit.x, exit.y, exit.z, exit.yaw, { speed: 0, grounded: true, rest: 0 }, 0);
      api.setLookAngles?.(exit.look, exit.pitch);
    } else if (restore && player?.teleport && Number.isFinite(prev.exitX) && Number.isFinite(prev.exitZ)) {
      player.teleport(prev.exitX, prev.exitZ, prev.exitY ?? prev.y, { keepExternalRide: false });
    }
    if (!silent) hud?.toast?.('已起身离开吧椅', 1500);
    syncHudNow();
    return true;
  }

  // ---------- 6. Savaya 水晶玻璃立方 · 现场 DJ 登台打碟 ----------
  const _djEyeVec = new THREE.Vector3();
  const djRideController = {
    id: 'savaya_dj_booth',
    allowEmotes: () => false,
    onTeleport() {
      void exitDjBooth({ silent: true });
    },
    update(dt, api) {
      if (!djActive) {
        player?.setExternalRide?.(null);
        return;
      }
      const booth = luobozhouSunsetBar?.getBarVenues?.()?.dj_booth;
      if (!booth) {
        void exitDjBooth({ silent: true });
        return;
      }
      if (pendingDjLook) {
        api.setLookAngles?.(pendingDjLook.yaw, pendingDjLook.pitch);
        pendingDjLook = null;
      }
      api.setPose(
        booth.stationX,
        booth.stationY,
        booth.stationZ,
        booth.stationYaw,
        {
          speed: 0,
          grounded: true,
          velY: 0,
          turnRate: 0,
          crouch: 0,
          emote: null,
        },
        dt,
        0,
        0
      );
      if (!api.photo) {
        if (api.view === 'first') {
          _djEyeVec.set(booth.stationX, booth.stationY + 1.56, booth.stationZ);
          api.applyFirstPersonCamera(dt, _djEyeVec, 66, 0.04);
        } else {
          api.applyThirdPersonCamera(dt, booth.stationX, booth.stationY, booth.stationZ, false, 4.5, 1.48);
        }
      }
    },
  };

  async function enterDjBooth() {
    const booth = luobozhouSunsetBar?.getBarVenues?.()?.dj_booth;
    if (!booth || !player) return false;
    musicEngine.unlockAudio();
    musicEngine.setForceFullGain(true);
    closeAllModals({ leaveServer: true });
    if (seatedStool) standUpFromStool({ silent: true });
    clubDanceActive = false;
    if (player.mode !== 'foot') player.dismount?.({ silent: true });

    djActive = true;
    liveDjUserId = getLocalUserId();
    liveDjNick = getLocalNick();
    pendingDjLook = { yaw: booth.stationYaw, pitch: 0.14 };
    player.setExternalRide?.(djRideController);
    if (player.position) player.position.set(booth.stationX, booth.stationY, booth.stationZ);
    applyLocalAvatarBarState();
    djSimulator.open({ djNick: liveDjNick, compact: false });
    syncHudNow();
    sound?.playUiClick?.();
    hud?.toast?.('已登上 Savaya 双碟 DJ 模拟器！[1–8] 采样垫 · [Q/W] 播放 A/B · [Space] 炸场 DROP · 拖拽搓碟 · [E/Esc] 下台', 3600);

    if (getToken()) {
      apiPost('/api/bar/dj', {
        action: 'claim',
        trackId: musicEngine.getTrackId(),
        mixer: musicEngine.getMixerSnapshot?.(),
      }).catch(() => {});
    }
    return true;
  }

  async function exitDjBooth({ silent = false } = {}) {
    if (!djActive) return false;
    const booth = luobozhouSunsetBar?.getBarVenues?.()?.dj_booth;
    djActive = false;
    pendingDjLook = null;
    if (mixerPostTimer) {
      window.clearTimeout(mixerPostTimer);
      mixerPostTimer = null;
    }
    djSimulator.close();
    musicEngine.setForceFullGain(false);
    if (liveDjUserId === getLocalUserId()) {
      liveDjUserId = null;
      liveDjNick = null;
    }
    player?.setExternalRide?.(null);
    if (booth && player?.teleport) {
      player.teleport(booth.exitX, booth.exitZ, booth.exitY, { keepExternalRide: false });
    }
    applyLocalAvatarBarState();
    syncHudNow();
    if (!silent) hud?.toast?.('已走下 Savaya DJ 台，快去舞池按 [Z] 放飞热舞！', 2200);
    if (getToken()) {
      apiPost('/api/bar/dj', { action: 'leave' }).catch(() => {});
    }
    return true;
  }

  let mixerPostTimer = null;
  let lastMixerPostMs = 0;
  let lastScratchPostMs = 0;

  function normalizeDjFxType(fxType) {
    const raw = String(fxType || '').trim().toLowerCase();
    if (raw === 'laser' || raw === 'lasers') return 'lasers';
    if (raw === 'horn' || raw === 'airhorn') return 'airhorn';
    if (raw === 'drop' || raw === 'pyro') return raw;
    return '';
  }

  function triggerStageVisualsForPad(padId, { isLocal = true, djUserId = '', djClientId = '' } = {}) {
    const id = String(padId || '').trim().toLowerCase();
    const triggerAvatarPump = (sec) => {
      if (isLocal) player?.avatar?.userData?.triggerDjFistPump?.(sec);
      else remotePlayers?.triggerPeerDjFistPump?.({ id: djClientId, userId: djUserId, durationSec: sec });
    };
    const triggerAvatarScratch = (deck, vel) => {
      if (isLocal) player?.avatar?.userData?.triggerDjScratch?.(deck, vel);
      else remotePlayers?.triggerPeerDjScratch?.({ id: djClientId, userId: djUserId, deck, velocity: vel });
    };

    if (id === 'mega_drop' || id === 'drop') {
      luobozhouSunsetBar?.triggerClubPyro?.(5.2);
      luobozhouSunsetBar?.triggerClubLaserStrobe?.(6.5);
      triggerAvatarPump(2.4);
    } else if (id === 'pyro_boom' || id === 'pyro') {
      luobozhouSunsetBar?.triggerClubPyro?.(4.2);
      triggerAvatarPump(1.4);
    } else if (id === 'laser_zap' || id === 'lasers') {
      luobozhouSunsetBar?.triggerClubLaserStrobe?.(4.8);
    } else if (id === 'snare_roll') {
      luobozhouSunsetBar?.triggerClubLaserStrobe?.(2.6);
    } else if (id === 'hands_up' || id === 'crowd_clap') {
      triggerAvatarPump(1.8);
    } else if (id === 'vinyl_scratch') {
      triggerAvatarScratch('A', 1.8);
    }
  }

  function applyClubDjFxLocal(fxType, opts = {}) {
    const kind = normalizeDjFxType(fxType);
    if (kind === 'drop') {
      musicEngine.triggerBeatDrop({ buildBars: 2, dropBars: 8 });
      triggerStageVisualsForPad('mega_drop', opts);
    } else if (kind === 'pyro') {
      musicEngine.triggerFlamingShotWhoosh();
      triggerStageVisualsForPad('pyro_boom', opts);
    } else if (kind === 'lasers') {
      triggerStageVisualsForPad('laser_zap', opts);
    } else if (kind === 'airhorn') {
      musicEngine.triggerAirhorn();
      triggerStageVisualsForPad('hands_up', opts);
    }
  }

  function postDjMixerThrottled(mixerSnapshot) {
    if (!getToken()) return;
    const snap = mixerSnapshot || musicEngine.getMixerSnapshot?.();
    if (!snap) return;
    const sendNow = () => {
      lastMixerPostMs = Date.now();
      apiPost('/api/bar/dj', { action: 'mixer', mixer: snap }).catch(() => {});
    };
    const elapsed = Date.now() - lastMixerPostMs;
    if (elapsed >= 220) {
      if (mixerPostTimer) {
        window.clearTimeout(mixerPostTimer);
        mixerPostTimer = null;
      }
      sendNow();
    } else {
      if (mixerPostTimer) window.clearTimeout(mixerPostTimer);
      mixerPostTimer = window.setTimeout(() => {
        mixerPostTimer = null;
        apiPost('/api/bar/dj', { action: 'mixer', mixer: musicEngine.getMixerSnapshot?.() || snap }).catch(() => {});
      }, 220 - elapsed);
    }
  }

  async function handleDjTrackLoad(deck, trackId) {
    const d = deck === 'B' ? 'B' : 'A';
    const tr = getClubMusicTrackById(trackId);
    if (!tr) return false;
    musicEngine.unlockAudio();
    const curSnap = musicEngine.getMixerSnapshot?.();
    const curId = d === 'B' ? curSnap?.deckB?.trackId : curSnap?.deckA?.trackId;
    if (curId !== tr.id) {
      musicEngine.loadDeckTrack?.(d, tr.id);
    }
    hud?.toast?.(`DECK ${d} 载入：「${tr.shortTitle || tr.title || tr.name}」（${tr.bpm} BPM）`, 1800);
    syncHudNow();
    if (getToken()) {
      apiPost('/api/bar/dj', {
        action: 'track',
        deck: d,
        trackId: tr.id,
        mixer: musicEngine.getMixerSnapshot?.(),
      }).catch(() => {});
    }
    return true;
  }

  function handleDjMixerChange(mixerSnapshot) {
    if (mixerSnapshot?.fxState?.riser) {
      luobozhouSunsetBar?.triggerClubLaserStrobe?.(2.2);
    }
    postDjMixerThrottled(mixerSnapshot);
    hudDirty = true;
  }

  async function handleDjPadHit(padId) {
    const pad = getDjSamplerPadById?.(padId);
    const id = pad?.id || String(padId || '');
    if (!id) return false;
    musicEngine.unlockAudio();
    triggerStageVisualsForPad(id, { isLocal: true });
    if (getToken()) {
      apiPost('/api/bar/dj', {
        action: 'pad',
        padId: id,
        mixer: musicEngine.getMixerSnapshot?.(),
      }).catch(() => {});
    }
    return true;
  }

  function handleDjScratch(deck, velocity = 1) {
    const d = deck === 'B' ? 'B' : 'A';
    player?.avatar?.userData?.triggerDjScratch?.(d, velocity);
    const now = Date.now();
    if (getToken() && now - lastScratchPostMs >= 260) {
      lastScratchPostMs = now;
      apiPost('/api/bar/dj', {
        action: 'scratch',
        deck: d,
        velocity: Number(velocity) || 1,
        mixer: musicEngine.getMixerSnapshot?.(),
      }).catch(() => {});
    }
  }

  async function selectDjTrack(trackId, deck = 'A') {
    const d = deck === 'B' ? 'B' : 'A';
    const tr = getClubMusicTrackById(trackId);
    if (!tr) return false;
    musicEngine.unlockAudio();
    if (typeof musicEngine.loadDeckTrack === 'function') musicEngine.loadDeckTrack(d, tr.id);
    else musicEngine.setTrack(tr.id);
    djSimulator?.syncFromEngine?.();
    return handleDjTrackLoad(d, tr.id);
  }

  async function triggerDjFx(fxType) {
    const pad = getDjSamplerPadById?.(fxType);
    if (pad) {
      musicEngine.unlockAudio();
      musicEngine.triggerPad?.(pad.id);
      return handleDjPadHit(pad.id);
    }
    const canonical = normalizeDjFxType(fxType);
    if (!canonical) return false;
    musicEngine.unlockAudio();
    applyClubDjFxLocal(canonical, { isLocal: true });
    const labels = {
      drop: '蓄力炸场 DROP！全岛激光与喷火已就绪！',
      pyro: '6 处舞台冷烟花与火焰柱全开！',
      lasers: '12 束 Savaya 巨蛋激光全开扫射！',
      airhorn: 'DJ 气喇叭轰鸣！全场双手举高！',
    };
    hud?.toast?.(labels[canonical], 2000);
    syncHudNow();
    if (getToken()) {
      apiPost('/api/bar/dj', { action: 'fx', fxType: canonical, trackId: musicEngine.getTrackId() }).catch(() => {});
    }
    return true;
  }

  // ---------- 7. [Z] 舞池节拍放飞热舞 ----------
  function toggleClubDance(forceVal = null) {
    if (djActive || seatedStool) return false;
    if (player?.mode !== 'foot' || player?.isSwimming?.()) return false;
    musicEngine.unlockAudio();
    clubDanceActive = typeof forceVal === 'boolean' ? forceVal : !clubDanceActive;
    hud?.toast?.(clubDanceActive ? '进入电音放飞热舞！按 [Z] 或移动停止' : '已停止热舞', 1600);
    syncHudNow();
    return clubDanceActive;
  }

  // ---------- 8. 3D 摇骰盅吹牛拼酒局（联机 / 访客离线酒友局双轨支持） ----------
  function clearLocalDiceNpcTimer() {
    if (localDiceNpcTimer !== null) {
      window.clearTimeout(localDiceNpcTimer);
      localDiceNpcTimer = null;
    }
  }

  function serializeLocalDiceTable() {
    if (!localDiceTable) return null;
    const isRev = localDiceTable.phase === 'reveal';
    const hist = Array.isArray(localDiceTable.history) ? localDiceTable.history : [];
    return {
      ...localDiceTable,
      turnRemainingMs: isRev ? 0 : Math.max(0, (localDiceTable.turnDeadline || 0) - Date.now()),
      history: hist.slice(),
      local: true,
      paidEnabled: false,
      mySeatIndex: 0,
      humanCount: 1,
      seatedCount: localDiceTable.seats.filter(Boolean).length,
      totalDice: localDiceTable.seats.reduce((acc, s) => acc + (s?.dice?.length || 0), 0),
      hasAnyBid: Boolean(localDiceTable.currentBid),
      recentBids: hist.slice(-5).map((b) => ({
        seatIndex: b.seatIndex,
        nick: b.nick,
        count: b.count,
        face: b.face,
        zhai: Boolean(b.zhai),
        ts: b.ts || Date.now(),
      })),
      seats: localDiceTable.seats.map((s) =>
        s
          ? {
              ...s,
              drunkLevel: s.isNpc ? s.drunkLevel : drunkLevel,
              lastBid: s.lastBid || null,
              lastActionText: s.lastActionText || '',
              dice: isRev || !s.isNpc ? (s.dice ? s.dice.slice() : []) : null,
            }
          : null
      ),
    };
  }

  function resolveLocalDiceChallenge(challengerSeatIndex, reason = 'open') {
    if (!localDiceTable || localDiceTable.phase !== 'playing' || !localDiceTable.currentBid) return null;
    clearLocalDiceNpcTimer();
    const bid = localDiceTable.currentBid;
    const effectiveZhai = bid.zhai;
    if (localDiceTable.seats[challengerSeatIndex]) {
      localDiceTable.seats[challengerSeatIndex].lastActionText = '开他！';
    }
    const allDice = [];
    const allSeatDice = localDiceTable.seats.map((s) => {
      const arr = s?.dice ? s.dice.slice() : [];
      for (let i = 0; i < arr.length; i++) allDice.push(arr[i]);
      return arr;
    });
    const actualCount = evaluateLiarDiceCount(allDice, bid.face, effectiveZhai);
    const catchSucceeded = actualCount < bid.count;
    const loserSeatIndex = catchSucceeded ? bid.seatIndex : challengerSeatIndex;
    const winnerSeatIndex = catchSucceeded ? challengerSeatIndex : bid.seatIndex;
    const loser = localDiceTable.seats[loserSeatIndex];
    const winner = localDiceTable.seats[winnerSeatIndex];
    const penalty = 32;
    let loserDrunkAfter = 0;
    let loserBlackout = false;
    if (loser) {
      if (loser.isNpc) {
        loser.drunkLevel = clamp((loser.drunkLevel || 0) + penalty, 0, 100);
        loserDrunkAfter = loser.drunkLevel;
      } else {
        drunkLevel = clamp(drunkLevel + penalty, 0, 100);
        loserDrunkAfter = drunkLevel;
        loserBlackout = drunkLevel >= 100;
        applyLocalAvatarBarState();
      }
    }
    const seatBreakdown = localDiceTable.seats
      .map((s, idx) => {
        if (!s) return null;
        const arr = Array.isArray(s.dice) ? s.dice.slice() : [];
        return {
          seatIndex: idx,
          nick: s.nick,
          isNpc: Boolean(s.isNpc),
          dice: arr,
          matchCount: evaluateLiarDiceCount(arr, bid.face, effectiveZhai),
          isLoser: idx === loserSeatIndex,
          isWinner: idx === winnerSeatIndex,
        };
      })
      .filter(Boolean);
    localDiceTable.phase = 'reveal';
    localDiceTable.updatedAt = Date.now();
    localDiceTable.lastResult = {
      reason,
      round: localDiceTable.round,
      bidderSeatIndex: bid.seatIndex,
      bidderNick: localDiceTable.seats[bid.seatIndex]?.nick || '上家',
      challengerSeatIndex,
      challengerNick: localDiceTable.seats[challengerSeatIndex]?.nick || '玩家',
      bid: { ...bid },
      actualCount,
      effectiveZhai,
      catchSucceeded,
      verdictTitle: catchSucceeded ? '抓包成功！' : '开反了！',
      loserSeatIndex,
      loserUserId: loser?.userId || null,
      loserNick: loser?.nick || '玩家',
      loserIsHuman: !loser?.isNpc,
      loserDrunkPenalty: penalty,
      loserDrunkAfter,
      loserBlackout,
      winnerSeatIndex,
      winnerUserId: winner?.userId || null,
      winnerNick: winner?.nick || '玩家',
      potPaid: 0,
      reactionLine: catchSucceeded ? '哈哈哈抓到吹牛大王！蓝焰 B-52 一口闷！' : '竟然真有这么多！开反了自罚蓝焰 B-52！',
      allSeatDice,
      seatBreakdown,
    };
    const snap = serializeLocalDiceTable();
    diceModal.handleServerTableUpdate(snap);
    diceModal.handleServerDiceFx({ tableId: localDiceTable.id, fx: 'reveal', result: localDiceTable.lastResult });
    if (loserBlackout) {
      window.setTimeout(() => triggerBlackoutSequence(), 2200);
    } else if (!loser?.isNpc) {
      void triggerDrunkBanter('输了一局摇骰盅，这杯蓝焰 B-52 我先干为敬！', { broadcast: false });
    }
    return snap;
  }

  function scheduleLocalDiceNpcTurn() {
    clearLocalDiceNpcTimer();
    if (!localDiceTable || localDiceTable.phase !== 'playing') return;
    const seat = localDiceTable.seats[localDiceTable.turnSeatIndex];
    if (!seat) return;
    localDiceTable.turnId = (localDiceTable.turnId || 0) + 1;
    const wait = seat.isNpc ? 1250 : TABLE_TURN_MS;
    localDiceTable.turnDeadline = Date.now() + wait;
    localDiceNpcTimer = window.setTimeout(() => {
      localDiceNpcTimer = null;
      if (!localDiceTable || localDiceTable.phase !== 'playing') return;
      const curIdx = localDiceTable.turnSeatIndex;
      const curSeat = localDiceTable.seats[curIdx];
      if (!curSeat) return;
      if (!curSeat.isNpc) {
        if (localDiceTable.currentBid) resolveLocalDiceChallenge(curIdx, 'timeout');
        else {
          localDiceTable.turnSeatIndex = 1;
          localDiceTable.notice = '未开叫，顺延下一位';
          localDiceTable.updatedAt = Date.now();
          scheduleLocalDiceNpcTurn();
          diceModal.handleServerTableUpdate(serializeLocalDiceTable());
        }
        return;
      }
      const totalDice = localDiceTable.seats.reduce((acc, s) => acc + (s?.dice?.length || 0), 0);
      const act = computeNpcDiceAction({
        npcId: curSeat.npcId,
        ownDice: curSeat.dice || [],
        totalDice,
        currentBid: localDiceTable.currentBid,
        zhaiMode: localDiceTable.zhaiMode,
      });
      if (act?.action === 'challenge' && localDiceTable.currentBid) {
        resolveLocalDiceChallenge(curIdx);
        return;
      }
      const nextBid = {
        seatIndex: curIdx,
        nick: curSeat.nick,
        count: act.bid.count,
        face: act.bid.face,
        zhai: act.bid.zhai,
        ts: Date.now(),
      };
      localDiceTable.currentBid = nextBid;
      localDiceTable.updatedAt = Date.now();
      localDiceTable.zhaiMode = nextBid.zhai;
      localDiceTable.notice = '';
      curSeat.lastBid = { count: nextBid.count, face: nextBid.face, zhai: nextBid.zhai, round: localDiceTable.round };
      curSeat.lastActionText = `叫了 ${nextBid.count} 个 ${nextBid.face}${nextBid.zhai ? '（斋）' : ''}`;
      curSeat.lastBanter = act.line || curSeat.lastActionText;
      localDiceTable.history.push(nextBid);
      localDiceTable.turnSeatIndex = (curIdx + 1) % 4;
      scheduleLocalDiceNpcTurn();
      diceModal.handleServerTableUpdate(serializeLocalDiceTable());
      diceModal.handleServerDiceFx({ tableId: localDiceTable.id, fx: 'bid', seatIndex: curIdx, nick: curSeat.nick, text: curSeat.lastBanter });
    }, wait);
  }

  async function diceJoin({ tableId }) {
    if (!getToken()) {
      const anchors = luobozhouSunsetBar?.getBarVenues?.()?.dice_tables || [];
      const found = anchors.find((a) => a.id === tableId);
      localDiceTable = {
        id: tableId || 'dice_table_1',
        name: found?.name || '萝卜洲骰桌',
        phase: 'lobby',
        round: 0,
        wager: 0,
        pot: 0,
        turnSeatIndex: 0,
        currentBid: null,
        zhaiMode: false,
        history: [],
        lastResult: null,
        seats: [
          {
            seatIndex: 0,
            isNpc: false,
            userId: getLocalUserId(),
            nick: getLocalNick(),
            title: '本桌玩家',
            accentColor: '#ccf73a',
            drunkLevel,
            lastBanter: '',
            shakenCount: 0,
            dice: [],
          },
          null,
          null,
          null,
        ],
        updatedAt: Date.now(),
      };
      return { ok: true, table: serializeLocalDiceTable(), mySeatIndex: 0 };
    }
    const { ok, data } = await apiPost('/api/bar/dice/join', { tableId });
    if (ok) syncCoinsFromDiceTable(data.table);
    if (!ok && data?.spectating) return { ok: false, spectating: true, table: data.table };
    return ok ? { ok: true, table: data.table, mySeatIndex: data.mySeatIndex } : { ok: false, error: data?.error };
  }

  async function diceStart({ tableId, wager = 0, fillNpcs = true, proposalId = '', cancel = false }) {
    musicEngine.unlockAudio();
    if (!getToken()) {
      if (wager !== 0) return { ok: false, error: '酒友局仅支持免费模式' };
      if (!localDiceTable || localDiceTable.id !== tableId) await diceJoin({ tableId });
      if (localDiceTable.phase === 'playing') return { ok: false, error: '请先打完这局' };
      localDiceTable.round += 1;
      localDiceTable.notice = '';
      localDiceTable.wager = 0;
      localDiceTable.pot = 0;
      localDiceTable.phase = 'playing';
      localDiceTable.currentBid = null;
      localDiceTable.zhaiMode = false;
      localDiceTable.history = [];
      localDiceTable.lastResult = null;
      localDiceTable.turnSeatIndex = 0;
      localDiceTable.seats[0].dice = rollFiveDice();
      localDiceTable.seats[0].lastBid = null;
      localDiceTable.seats[0].shakenCount = 1;
      localDiceTable.seats[0].lastActionText = '摇好了！';
      localDiceTable.updatedAt = Date.now();
      for (let i = 0; i < 3; i++) {
        const npc = BAR_DICE_NPCS[i % BAR_DICE_NPCS.length];
        localDiceTable.seats[i + 1] = {
          seatIndex: i + 1,
          isNpc: true,
          npcId: npc.id,
          userId: null,
          nick: npc.name,
          title: npc.title || '酒友',
          accentColor: npc.accentColor || '#38bdf8',
          drunkLevel: localDiceTable.seats[i + 1]?.drunkLevel ?? (10 + i * 8),
          lastBid: null,
          lastActionText: '摇好了！',
          lastBanter: npc.greeting || '来呀，开摇！',
          shakenCount: 1,
          dice: rollFiveDice(),
        };
      }
      scheduleLocalDiceNpcTurn();
      return { ok: true, table: serializeLocalDiceTable() };
    }
    const { ok, data } = await apiPost('/api/bar/dice/start', { tableId, wager, fillNpcs, proposalId, cancel, matchVersion: MATCH_VERSION });
    if (ok) syncCoinsFromDiceTable(data.table, data.coins, data.saveRevision);
    return ok ? { ok: true, table: data.table } : { ok: false, error: data?.error };
  }

  function syncCoinsFromDiceTable(table, fallbackCoins = null, fallbackRev = null) {
    const seat = table?.mySeatIndex;
    if (!getToken() || !Number.isInteger(seat) || seat < 0) return;
    if (table.seats?.[seat]?.userId !== getLocalUserId()) return;
    if (Number.isFinite(table.myCoins)) {
      syncCoinsFromServer(table.myCoins, table.mySaveRevision);
      return;
    }
    const res = table?.phase === 'reveal' ? table.lastResult : null;
    const myUid = getLocalUserId();
    if (res && res.winnerUserId && myUid && res.winnerUserId === myUid && Number.isFinite(res.winnerCoinsAfter)) {
      syncCoinsFromServer(res.winnerCoinsAfter, res.winnerSaveRevision);
      return;
    }
    if (Number.isFinite(fallbackCoins)) {
      syncCoinsFromServer(fallbackCoins, fallbackRev);
    }
  }

  function canActLocally(turnId) {
    return localDiceTable?.phase === 'playing' && !localDiceTable.turnSeatIndex &&
      localDiceTable.turnId === turnId && Date.now() < localDiceTable.turnDeadline;
  }

  async function diceBid({ tableId, count, face, zhai, turnId }) {
    if (!getToken()) {
      if (!localDiceTable || localDiceTable.phase !== 'playing') return { ok: false, error: '当前不可叫点' };
      if (!canActLocally(turnId)) return { ok: false, error: '请等到你叫点' };
      const effectiveZhai = zhai;
      if (!isValidDiceBid(localDiceTable.currentBid, { count, face, zhai: effectiveZhai }, 20)) {
        return { ok: false, error: '叫点必须严格大于上家' };
      }
      const nextBid = { seatIndex: 0, nick: getLocalNick(), count, face, zhai: effectiveZhai, ts: Date.now() };
      localDiceTable.currentBid = nextBid;
      localDiceTable.updatedAt = Date.now();
      localDiceTable.zhaiMode = effectiveZhai;
      localDiceTable.seats[0].lastBid = { count, face, zhai: effectiveZhai, round: localDiceTable.round };
      localDiceTable.seats[0].lastActionText = `叫了 ${count} 个 ${face}${effectiveZhai ? '（斋）' : ''}`;
      localDiceTable.history.push(nextBid);
      localDiceTable.turnSeatIndex = 1;
      scheduleLocalDiceNpcTurn();
      return { ok: true, table: serializeLocalDiceTable() };
    }
    const { ok, data } = await apiPost('/api/bar/dice/bid', { tableId, count, face, zhai, turnId });
    return ok ? { ok: true, table: data.table } : { ok: false, error: data?.error };
  }

  async function diceChallenge({ tableId, turnId }) {
    if (!getToken()) {
      if (!canActLocally(turnId)) return { ok: false, error: '还没轮到你' };
      const snap = resolveLocalDiceChallenge(0);
      return snap ? { ok: true, table: snap } : { ok: false, error: '当前无法开盅' };
    }
    const { ok, data } = await apiPost('/api/bar/dice/challenge', { tableId, turnId });
    if (ok) {
      syncCoinsFromDiceTable(data.table, data.coins, data.saveRevision);
      const res = data.table?.lastResult;
      if (res && res.loserUserId && res.loserUserId === getLocalUserId()) {
        drunkLevel = clamp(Number(res.loserDrunkAfter ?? drunkLevel + 32), 0, 100);
        applyLocalAvatarBarState();
        syncHudNow();
        if (res.loserBlackout || drunkLevel >= 100) {
          window.setTimeout(() => triggerBlackoutSequence(), 2200);
        } else {
          void triggerDrunkBanter('输了摇骰盅！蓝焰 B-52 干了！', { broadcast: true });
        }
      }
    }
    return ok ? { ok: true, table: data.table } : { ok: false, error: data?.error };
  }

  async function diceTaunt({ tableId, text }) {
    if (!getToken()) {
      if (localDiceTable?.seats?.[0]) localDiceTable.seats[0].lastBanter = String(text || '');
      diceModal.handleServerDiceFx({ tableId, fx: 'taunt', seatIndex: 0, nick: getLocalNick(), text });
      return { ok: true };
    }
    const { ok, data } = await apiPost('/api/bar/dice/taunt', { tableId, text });
    return ok ? { ok: true } : { ok: false, error: data?.error };
  }

  async function diceLeave({ tableId, round, after, cancelAfter }) {
    clearLocalDiceNpcTimer();
    if (!getToken()) {
      localDiceTable = null;
      return { ok: true };
    }
    const { ok, data } = await apiPost('/api/bar/dice/leave', { tableId, round, after, cancelAfter });
    if (ok) syncCoinsFromServer(data.coins, data.saveRevision);
    return { ok, table: data?.table, error: data?.error };
  }

  // ---------- 9. 实例化 3D HUD、Pioneer 双碟 DJ 模拟器 & 3D 弹窗 ----------
  const barHud = createBarExperienceHUD({
    onSip: () => void sipDrink(),
    onToast: () => void toastDrink(),
    onDrop: () => void dropDrink(),
    onToggleDance: () => toggleClubDance(),
    onStandUp: () => standUpFromStool(),
    onToggleMute: () => {
      musicEngine.unlockAudio();
      musicEngine.toggleMuted();
      syncHudNow();
    },
    onOpenMenu: () => openBarMenu({ venueId: 'main_bar', venueName: '萝卜洲 · 360° 落日吧台', tab: 'fast' }),
  });

  const djSimulator = createClubDjSimulatorHUD({
    musicEngine,
    onTrackChange: (deck, trackId) => void handleDjTrackLoad(deck, trackId),
    onMixerChange: (mixerSnapshot) => handleDjMixerChange(mixerSnapshot),
    onPadHit: (padId) => void handleDjPadHit(padId),
    onScratch: (deck, velocity) => handleDjScratch(deck, velocity),
    onExitDj: () => void exitDjBooth(),
    onOpenChange: () => {
      hudDirty = true;
      syncHudNow();
    },
  });

  const handleModalStateToggle = () => {
    const anyOpen = isAnyModalOpen();
    barHud.setSuppressed(anyOpen);
    onModalOpenChange?.(anyOpen);
  };

  const menuModal = createBarMenuModal({
    engine,
    progressStore,
    sound,
    hud,
    getBarState: () => getStateSnapshot(),
    onOrderDrink: (payload) => orderDrink(payload),
    onLaunchShenlong: (payload) => launchShenlong(payload),
    onOpenChange: handleModalStateToggle,
  });

  const diceKit = createDiceKit(engine);
  const diceModal = createBarDiceModal({
    engine,
    progressStore,
    sound,
    musicEngine,
    hud,
    createLiveStage: (id, onClose) => createLiveDiceTable({ engine, player, kit: diceKit, island: luobozhouSunsetBar, id, onClose }),
    onJoinTable: diceJoin,
    onStartMatch: diceStart,
    onBid: diceBid,
    onChallenge: diceChallenge,
    onTaunt: diceTaunt,
    onLeaveTable: diceLeave,
    onOpenChange: handleModalStateToggle,
  });

  const poolSystem = createPoolSystem({
    engine,
    player,
    multiplayer,
    sound,
    parent: luobozhouSunsetBar?.group,
    onChange: handleModalStateToggle,
    onWallet: syncCoinsFromServer, getLocalUserId,
  });

  function isAnyModalOpen() {
    return Boolean(menuModal?.isOpen?.() || diceModal?.isOpen?.() || poolSystem.isOpen());
  }

  function openBarMenu({ venueId = 'main_bar', venueName = '萝卜洲 · 360° 落日吧台', tab = 'fast', drinkId = null, packageId = null } = {}) {
    musicEngine.unlockAudio();
    onCloseOtherModals?.('barMenu');
    poolSystem.close();
    if (diceModal.isOpen()) diceModal.close({ leaveServer: true });
    menuModal.open({
      venueId,
      venueName,
      tab,
      drinkId,
      packageId,
      barState: getStateSnapshot(),
    });
    return true;
  }

  function openDiceTable(tableId = 'dice_table_1', tableName = '东翼水廊') {
    musicEngine.unlockAudio();
    onCloseOtherModals?.('barDice');
    poolSystem.close();
    if (menuModal.isOpen()) menuModal.close();
    if (seatedStool) standUpFromStool({ silent: true });
    if (djActive) void exitDjBooth({ silent: true });
    clubDanceActive = false;
    diceModal.open({ tableId, tableName });
    return true;
  }

  function closeAllModals({ leaveServer = true } = {}) {
    let closed = poolSystem.close();
    if (menuModal.isOpen()) {
      menuModal.close();
      closed = true;
    }
    if (diceModal.isOpen()) {
      diceModal.close({ leaveServer });
      closed = true;
    }
    return closed;
  }

  function exitActiveRoles({ silent = true } = {}) {
    closeAllModals({ leaveServer: true });
    if (seatedStool) standUpFromStool({ silent });
    if (djActive) void exitDjBooth({ silent });
    clubDanceActive = false;
    syncHudNow();
  }

  // ---------- 10. 世界 [F] 交互检测与路由 ----------
  function findNearestInteractTarget(pos) {
    if (!pos || !luobozhouSunsetBar?.getBarVenues) return null;
    if (djActive || Math.abs(pos.x - islandOrigin.x) > 165 || Math.abs(pos.z - islandOrigin.z) > 200) return null;

    const venues = luobozhouSunsetBar.getBarVenues();
    if (!venues) return null;

    if (seatedStool) {
      return {
        kind: 'bar_menu',
        venueId: 'main_bar',
        venueName: '360° 落日吧台',
        label: '打开 3D 快饮 & 神龙套酒单',
      };
    }

    // 1) 神龙套 45s 免费香槟塔（最高排面优先级！）
    const pickup = luobozhouSunsetBar.getActiveChampagnePickup?.();
    if (pickup && Number.isFinite(pickup.x) && Number.isFinite(pickup.z)) {
      const dSq = distSqXZ(pos.x, pos.z, pickup.x, pickup.z);
      if (dSq <= 5.4 * 5.4 && Math.abs((pos.y || 0) - (pickup.y || 0)) <= 3.5) {
        const rem = Math.max(0, Number(pickup.remainingFlutes ?? activeShenlong?.remainingFlutes ?? 1));
        return {
          kind: 'shenlong_claim',
          paradeId: pickup.paradeId || pickup.id || activeShenlong?.id || '',
          label: `免费领「${pickup.hostNick || '大老板'}」神龙流金香槟${rem > 0 ? `（剩 ${rem} 杯）` : ''}`,
        };
      }
    }

    // 2) Savaya 水晶玻璃立方 DJ 台
    const dj = venues.dj_booth;
    if (dj && distSqXZ(pos.x, pos.z, dj.x, dj.z) <= (dj.radius || 5.4) ** 2 && Math.abs((pos.y || 0) - (dj.y || 0)) <= 3.4) {
      return {
        kind: 'dj_booth',
        label: '登上 Savaya DJ 台 · 掌控电音与激光烟花',
      };
    }

    const poolHit = poolSystem.target(pos);
    if (poolHit) return poolHit;

    // 3) 只匹配玩家所在楼层的骰桌。
    const diceTables = Array.isArray(venues.dice_tables) ? venues.dice_tables : [];
    let bestTable = null;
    let bestTableDist = 2.87 * 2.87;
    for (let i = 0; i < diceTables.length; i++) {
      const tb = diceTables[i];
      if (!tb) continue;
      if (Math.abs((pos.y || 0) - (tb.y || 0)) > 1.35) continue;
      const dSq = distSqXZ(pos.x, pos.z, tb.x, tb.z);
      if (dSq < 7 * 7) diceKit.prepare();
      if (dSq < bestTableDist) {
        bestTableDist = dSq;
        bestTable = tb;
      }
    }
    if (bestTable) {
      return {
        kind: 'dice_table',
        tableId: bestTable.id,
        tableName: bestTable.name,
        label: `${bestTable.name} · 入座摇骰`,
      };
    }

    // 4) 主吧台 16 席高脚吧椅
    const stools = Array.isArray(venues.main_bar_stools) ? venues.main_bar_stools : [];
    let bestStool = null;
    let bestStoolDist = 1.48 * 1.48;
    for (let i = 0; i < stools.length; i++) {
      const st = stools[i];
      if (!st) continue;
      if (Math.abs((pos.y || 0) - (st.exitY ?? st.y)) > 2.0) continue;
      const dSq = distSqXZ(pos.x, pos.z, st.x, st.z);
      if (dSq < bestStoolDist && !remotePlayers?.isSeatTaken?.(st)) {
        bestStoolDist = dSq;
        bestStool = st;
      }
    }
    if (bestStool) {
      return {
        kind: 'bar_stool',
        stool: bestStool,
        label: '落座 360° 落日吧台高脚椅',
      };
    }

    // 5) 主吧台 / 泳池水中游吧 / 东岸卡座 & 篝火吧点单
    const zones = [
      venues.main_bar_order_zone,
      venues.pool_water_bar,
      venues.beach_lounge_bar,
      ...(Array.isArray(venues.beach_lounge_bar?.altSpots) ? venues.beach_lounge_bar.altSpots : []),
    ];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (!z || !Number.isFinite(z.x) || !Number.isFinite(z.z)) continue;
      const r = Number(z.radius) || 6.0;
      if (distSqXZ(pos.x, pos.z, z.x, z.z) <= r * r && Math.abs((pos.y || 0) - (z.y || 0)) <= 4.2) {
        return {
          kind: 'bar_menu',
          venueId: z.id || 'main_bar',
          venueName: z.name || '萝卜洲俱乐部',
          label: `打开「${z.name || '落日吧台'}」快饮 & 神龙套菜单`,
        };
      }
    }
    return null;
  }

  function getInteractPrompt(pos) {
    if (isAnyModalOpen() || blackoutInProgress || isGameplayBlocked?.()) return null;
    if (player?.mode !== 'foot') return null;
    const hit = findNearestInteractTarget(pos);
    return hit ? { key: 'F', label: hit.label, kind: hit.kind } : null;
  }

  function handleInteract(pos) {
    if (isAnyModalOpen() || blackoutInProgress || isGameplayBlocked?.()) return false;
    if (player?.mode !== 'foot') return false;
    const hit = findNearestInteractTarget(pos);
    if (!hit) return false;
    if (hit.kind === 'shenlong_claim') {
      void claimShenlongFlute(hit.paradeId);
      return true;
    }
    if (hit.kind === 'dj_booth') {
      void enterDjBooth();
      return true;
    }
    if (hit.kind === 'pool_table') {
      onCloseOtherModals?.('barPool');
      clubDanceActive = false;
      return poolSystem.open(hit.tableId);
    }
    if (hit.kind === 'dice_table') {
      return openDiceTable(hit.tableId, hit.tableName);
    }
    if (hit.kind === 'bar_stool') {
      return sitOnStool(hit.stool);
    }
    if (hit.kind === 'bar_menu') {
      return openBarMenu({ venueId: hit.venueId, venueName: hit.venueName, tab: 'fast' });
    }
    return false;
  }

  // ---------- 11. 捕获阶段键位监听（严守互斥优先级，绝不干扰聊天/驾车/模态框） ----------
  const onWindowPointerUnlock = () => musicEngine.unlockAudio();
  const onKeyDownCapture = (ev) => {
    if (disposed || ev.repeat) return;
    musicEngine.unlockAudio();
    if (isTypingElement(document.activeElement) || isTypingElement(ev.target)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (isAnyModalOpen() || blackoutInProgress || isGameplayBlocked?.()) return;

    const code = ev.code;

    // 双碟 DJ 模拟器激活态：由 ClubDjSimulatorHUD 独占 1–8 / Q / W / Space / E / Esc 捕获热键，此处让行零重复触发！
    if (djActive) {
      if (djSimulator?.isOpen?.()) return;
      if (code === 'KeyE' || code === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        void exitDjBooth();
      }
      return;
    }

    // 吧椅落座态：[E] 或 WASD/方向键起身
    if (seatedStool) {
      if (code === 'KeyE') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        standUpFromStool();
        return;
      }
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        standUpFromStool({ silent: true });
      }
    }

    if (player?.mode !== 'foot') return;

    if (code === 'KeyR' && heldDrinkId && sipsLeft > 0) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      void sipDrink();
      return;
    }
    if (code === 'KeyG' && heldDrinkId && sipsLeft > 0) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      void toastDrink();
      return;
    }
    if (code === 'KeyX' && heldDrinkId) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      void dropDrink();
      return;
    }
    if (
      code === 'KeyZ' &&
      !player?.isExternalRiding &&
      !seatedStool &&
      !player?.isSwimming?.() &&
      (isPlayerOnIsland() || clubDanceActive)
    ) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      toggleClubDance();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onWindowPointerUnlock, { passive: true });
    window.addEventListener('keydown', onKeyDownCapture, true);
  }

  // ---------- 12. 联机状态位掩码 & 服务端/WS 事件同步 ----------
  function getNetFlags() {
    let f = 0;
    if (djActive) f |= NET_FLAG_BAR_DJ;
    if (seatedStool) f |= NET_FLAG_BAR_SITTING;
    if (clubDanceActive) f |= NET_FLAG_BAR_DANCE;
    if (sipPulseTimer > 0) f |= NET_FLAG_BAR_SIP;
    if (toastPulseTimer > 0) f |= NET_FLAG_BAR_TOAST;
    f |= (encodeBarTipsyStage(drunkLevel) & 0x3) << NET_BAR_TIPSY_SHIFT;
    return f;
  }

  async function refreshFromServer() {
    try {
      const { ok, data } = await apiGet('/api/bar/state');
      if (!ok || !data) return false;
      if (Array.isArray(data.activeDrinks)) {
        remotePlayers?.syncActiveBarDrinks?.(data.activeDrinks);
      }
      if (data.dj) {
        liveDjUserId = data.dj.userId || data.dj.djUserId || null;
        liveDjNick = data.dj.nick || data.dj.djNick || null;
        if (!djActive) {
          if (typeof musicEngine.applyRemoteDjSnapshot === 'function') {
            musicEngine.applyRemoteDjSnapshot(data.dj);
          } else if (data.dj.trackId) {
            musicEngine.setTrack(data.dj.trackId);
          }
        }
      }
      if (data.activeShenlong && data.activeShenlong.id && Number(data.activeShenlong.expiresAt) > Date.now()) {
        if (!activeShenlong || activeShenlong.id !== data.activeShenlong.id) {
          triggerShenlongShow(data.activeShenlong);
        }
      }
      // 仅在登录态同步个人持久化醉酒度/持酒/图鉴/柳币（访客态严禁覆盖本地柳币）
      if (getToken()) {
        if (Number.isFinite(data.coins)) syncCoinsFromServer(data.coins, data.saveRevision);
        if (Array.isArray(data.tastedIds)) tastedIds = new Set(data.tastedIds);
        if (Number.isFinite(Number(data.drunkLevel ?? data.tipsy))) {
          drunkLevel = clamp(Number(data.drunkLevel ?? data.tipsy), 0, 100);
        }
        if (data.activeDrink && data.activeDrink.drinkId && Number(data.activeDrink.sipsLeft) > 0) {
          const sp = getCocktailById(data.activeDrink.drinkId);
          heldDrinkId = data.activeDrink.drinkId;
          sipsMax = Math.max(1, Number(data.activeDrink.sipsMax ?? sp?.sips) || 3);
          sipsLeft = Math.max(1, Number(data.activeDrink.sipsLeft) || 1);
        } else {
          heldDrinkId = null;
          sipsLeft = 0;
        }
        applyLocalAvatarBarState();
      }
      syncHudNow();
      // 断线期间可能整桌已退款，重新读取本人当前席位或切为旁观。
      if (getToken() && diceModal.isOpen()) {
        const tableId = diceModal.getActiveTableId();
        const current = await apiGet(`/api/bar/dice/state?tableId=${encodeURIComponent(tableId)}`);
        if (current.ok && current.data.table) {
          syncCoinsFromDiceTable(current.data.table);
          diceModal.handleServerTableUpdate(current.data.table, { refresh: true });
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  function handleWsBarDrink(ev) {
    if (!ev) return;
    const myUid = getLocalUserId();
    if (ev.userId && myUid && ev.userId === myUid && getToken()) return;
    remotePlayers?.setPeerBarDrink?.(ev);
  }

  function handleWsBarToast(ev) {
    if (!ev) return;
    const myUid = getLocalUserId();
    if (ev.userId && myUid && ev.userId === myUid) return;
    remotePlayers?.triggerPeerBarToast?.(ev);
    if (isPlayerOnIsland()) {
      musicEngine.triggerGlassClink();
    }
  }

  function handleWsBarShenlong(ev) {
    if (!ev || !ev.id) return;
    if (activeShenlong && activeShenlong.id === ev.id) return;
    triggerShenlongShow(ev);
  }

  function handleWsBarShenlongUpdate(ev) {
    if (!ev || !ev.id) return;
    if (activeShenlong && activeShenlong.id === ev.id) {
      activeShenlong.remainingFlutes = Math.max(0, Number(ev.remainingFlutes) || 0);
      if (Number(ev.expiresAt) > 0) activeShenlong.expiresAt = Number(ev.expiresAt);
    }
    luobozhouSunsetBar?.updateShenlongFlutes?.(ev.id, Math.max(0, Number(ev.remainingFlutes) || 0));
    hudDirty = true;
  }

  function handleWsBarDj(ev) {
    if (!ev) return;
    liveDjUserId = ev.djUserId || null;
    liveDjNick = ev.djNick || null;
    const isSelfEcho = Boolean(djActive && ev.djUserId && ev.djUserId === getLocalUserId());
    if (!isSelfEcho) {
      if (typeof musicEngine.applyRemoteDjSnapshot === 'function') {
        musicEngine.applyRemoteDjSnapshot(ev);
      } else if (ev.trackId && ev.trackId !== musicEngine.getTrackId()) {
        musicEngine.setTrack(ev.trackId);
      }
      const peerMeta = { isLocal: false, djUserId: ev.djUserId || '', djClientId: ev.djClientId || '' };
      if (ev.action === 'scratch' || ev.scratch) {
        const scDeck = ev.deck || ev.scratch?.deck || 'A';
        const scVel = ev.scratch?.velocity ?? ev.velocity ?? 1.2;
        remotePlayers?.triggerPeerDjScratch?.({
          id: ev.djClientId || '',
          userId: ev.djUserId || '',
          deck: scDeck,
          velocity: scVel,
        });
      }
      if (ev.padId && Number(ev.fxNonce) > lastBeatFxNonce) {
        lastBeatFxNonce = Number(ev.fxNonce);
        triggerStageVisualsForPad(ev.padId, peerMeta);
      } else if (ev.fxType && Number(ev.fxNonce) > lastBeatFxNonce) {
        lastBeatFxNonce = Number(ev.fxNonce);
        applyClubDjFxLocal(ev.fxType, peerMeta);
      }
    }
    hudDirty = true;
  }

  function handleWsBarBanter(ev) {
    if (!ev || !ev.text) return;
    const myUid = getLocalUserId();
    if (ev.userId && myUid && ev.userId === myUid) return;
    remotePlayers?.setPeerBarBanter?.({
      id: ev.id || ev.clientId || '',
      userId: ev.userId || '',
      text: ev.text,
      durationSec: 4.3,
    });
  }

  function handleWsBarDiceUpdate(msg) {
    const table = msg?.table || msg;
    if (!table || !table.id) return;
    if (table.mySeatIndex >= 0 && table.seats?.[table.mySeatIndex]?.userId !== getLocalUserId()) return;
    syncCoinsFromDiceTable(table, msg?.coins, msg?.saveRevision);
    diceModal?.handleServerTableUpdate?.(table);
    // 若远端开盅结算罚酒对象是本地玩家，自动同步醉酒度与断片检测！
    const res = table.phase === 'reveal' ? table.lastResult : null;
    if (res && res.loserUserId && res.loserUserId === getLocalUserId() && Number.isFinite(Number(res.loserDrunkAfter))) {
      const nextLv = clamp(Number(res.loserDrunkAfter), 0, 100);
      if (Math.abs(nextLv - drunkLevel) >= 1) {
        drunkLevel = nextLv;
        applyLocalAvatarBarState();
        syncHudNow();
        if (res.loserBlackout || drunkLevel >= 100) {
          window.setTimeout(() => triggerBlackoutSequence(), 2200);
        }
      }
    }
  }

  function handleWsBarDiceFx(msg) {
    if (!msg) return;
    diceModal?.handleServerDiceFx?.(msg);
  }

  // ---------- 13. 每帧驱动 ----------
  function update(dt) {
    if (disposed) return;
    poolSystem.update();
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0.016));
    if (sipPulseTimer > 0) sipPulseTimer = Math.max(0, sipPulseTimer - safeDt);
    if (toastPulseTimer > 0) toastPulseTimer = Math.max(0, toastPulseTimer - safeDt);

    // 离开步行/游泳或移动较快时自动结束原地热舞
    if (clubDanceActive) {
      const vel = player?.getVelocity?.();
      const spd = vel ? Math.hypot(vel.vx ?? vel.x ?? 0, vel.vz ?? vel.z ?? 0) : 0;
      if (player?.mode !== 'foot' || player?.isSwimming?.() || seatedStool || djActive || spd > 2.2) {
        clubDanceActive = false;
        hudDirty = true;
      }
    }

    // 1) 更新空间俱乐部电音引擎并向全岛舞美 / 联机玩家 / 本地 Avatar / HUD 推送实时节拍！
    if (player?.position) {
      const presence = musicEngine.updateSpatial(player.position);
      sound?.setClubPresence?.(presence);
    }
    const beatState = musicEngine.getBeatState();
    luobozhouSunsetBar?.setClubBeatState?.(beatState);
    remotePlayers?.setClubBeatState?.(beatState);
    player?.avatar?.userData?.setClubDance?.(clubDanceActive, beatState.beatPhase, beatState.kickPulse);
    barHud.pulseBeat(beatState);

    // 2) 自然缓慢醒酒衰减（0.32%/s，不破坏高醉酒体验）
    if (drunkLevel > 0 && !blackoutInProgress) {
      const prevRound = Math.round(drunkLevel);
      drunkLevel = Math.max(0, drunkLevel - safeDt * 0.32);
      if (Math.round(drunkLevel) !== prevRound) {
        player?.setDrunkLevel?.(drunkLevel);
        player?.avatar?.userData?.setTipsyLevel?.(drunkLevel);
        hudDirty = true;
      }
    }

    // 3) 高醉酒态 (>=55%) 自动随机爆搞笑 3D 头顶碎碎念气泡！
    if (drunkLevel >= 55 && !blackoutInProgress && !isAnyModalOpen()) {
      autoBanterCooldown -= safeDt;
      if (autoBanterCooldown <= 0) {
        autoBanterCooldown = 10.5 + Math.random() * 4.5;
        void triggerDrunkBanter('', { broadcast: true });
      }
    } else {
      autoBanterCooldown = Math.min(autoBanterCooldown, 6.0);
    }

    // 4) 神龙套超时自动清理
    if (activeShenlong && Number(activeShenlong.expiresAt) > 0 && Date.now() > Number(activeShenlong.expiresAt)) {
      activeShenlong = null;
      hudDirty = true;
    }

    // 5) 进出萝卜洲或状态变化时同步底部 HUD
    const onIslandNow = isPlayerOnIsland();
    if (onIslandNow !== lastOnIsland) {
      lastOnIsland = onIslandNow;
      hudDirty = true;
    }
    hudSyncAccum += safeDt;
    if (hudDirty || (djActive && hudSyncAccum >= 0.25) || hudSyncAccum >= 0.8) {
      hudSyncAccum = 0;
      syncHudNow();
    }
  }

  const unsubBarAuth = authClient?.onAuthChange?.((_user, { loggedIn, reason }) => {
    if (loggedIn && reason !== 'login' && reason !== 'register') return;
    closeAllModals({ leaveServer: false });
    clearLocalDiceNpcTimer();
    localDiceTable = null;
    localClaimedParades.clear();
    tastedIds.clear();
    heldDrinkId = null;
    sipsLeft = 0;
    drunkLevel = 0;
    applyLocalAvatarBarState();
    syncHudNow();
  });

  function dispose() {
    if (disposed) return;
    unsubBarAuth?.();
    disposed = true;
    clearLocalDiceNpcTimer();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', onWindowPointerUnlock);
      window.removeEventListener('keydown', onKeyDownCapture, true);
    }
    if (mixerPostTimer) {
      window.clearTimeout(mixerPostTimer);
      mixerPostTimer = null;
    }
    exitActiveRoles({ silent: true });
    djSimulator.dispose();
    menuModal.dispose();
    poolSystem.dispose();
    diceModal.dispose();
    diceKit.dispose();
    barHud.dispose();
    musicEngine.dispose();
    sound?.setClubPresence?.(0);
  }

  return {
    openBarMenu,
    openDiceTable,
    closeAllModals,
    isAnyModalOpen,
    orderDrink,
    sipDrink,
    toastDrink,
    dropDrink,
    launchShenlong,
    claimShenlongFlute,
    sitOnStool,
    standUpFromStool,
    enterDjBooth,
    exitDjBooth,
    selectDjTrack,
    triggerDjFx,
    toggleClubDance,
    triggerDrunkBanter,
    triggerBlackoutSequence,
    setDrunkLevelForTest: (lv) => {
      drunkLevel = clamp(Number(lv) || 0, 0, 100);
      applyLocalAvatarBarState();
      syncHudNow();
      return drunkLevel;
    },
    exitActiveRoles,
    isDjActive: () => djActive,
    isSeated: () => Boolean(seatedStool),
    getInteractPrompt,
    handleInteract,
    getNetFlags,
    getStateSnapshot,
    getMusicEngine: () => musicEngine,
    getDjSimulator: () => djSimulator,
    getMenuModal: () => menuModal,
    getDiceModal: () => diceModal,
    getPoolState: poolSystem.getState,
    getPoolPrompt: poolSystem.target,
    openPoolTable: poolSystem.open,
    setPoolHall: poolSystem.setHall,
    refreshFromServer,
    handleWsBarDrink,
    handleWsBarToast,
    handleWsBarShenlong,
    handleWsBarShenlongUpdate,
    handleWsBarDj,
    handleWsBarBanter,
    handleWsBarDiceUpdate,
    handleWsBarDiceFx,
    update,
    dispose,
  };
}
