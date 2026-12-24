import {
  BAR_COCKTAILS,
  SHENLONG_FREE_FLUTE,
  CLUB_MUSIC_TRACKS,
  DJ_SAMPLER_PAD_MAP,
  DJ_FX_MODE_MAP,
  getCocktailById,
  getShenlongPackageById,
  getClubMusicTrackById,
  getTipsyStage,
  pickRandomDrunkBanter,
} from '../src/game/BarCocktailCatalog.js';
import { createBarDiceManager } from './BarDiceManager.mjs';

/**
 * 萝卜洲 · 巴厘落日俱乐部 Club 2.0 服务端权威社交与消费引擎（server/BarLoungeManager.mjs）
 *
 * - 统一驱动四大爆爽玩法：
 *   1) 1 秒快饮 & 火焰一口闷 + 权威 0..100 醉酒度 & 泳池火烈鸟断片醒来
 *   2) 3 档神龙套全场 VIP 排面巡游（原子扣柳币 + 全岛广播 + 45s 全员免费领流金香槟塔）
 *   3) Savaya 水晶魔方 DJ 台实时控场（占台/切曲/蓄力DROP/喷火/激光/气喇叭全岛同步）
 *   4) 4 桌 3D 摇骰盅吹牛拼酒局（托管给 BarDiceManager，共用权威醉酒度与柳币账本）
 */

const MUTUAL_TOAST_WINDOW_MS = 6000;
const MUTUAL_TOAST_RADIUS_M = 5.0;
const MUTUAL_TOAST_BONUS_COINS = 15;
const MUTUAL_TOAST_COOLDOWN_MS = 15000;
const TIPSY_DECAY_PER_SEC = 1.6 / 60;
const BANTER_COOLDOWN_MS = 2500;
const DJ_FX_COOLDOWN_MS = 220;
const DJ_MIXER_COOLDOWN_MS = 90;
const VALID_DJ_FX = new Set(['drop', 'pyro', 'lasers', 'airhorn', 'echo', 'stutter', 'reverb', 'riser']);
const PAD_TO_LEGACY_FX = Object.freeze({
  airhorn: 'airhorn',
  laser_zap: 'lasers',
  pyro_boom: 'pyro',
  mega_drop: 'drop',
});

function parseJsonArraySafe(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function createBarLoungeManager({ store, getMultiplayer = null, moderator = null } = {}) {
  if (!store || typeof store.getDatabase !== 'function') {
    throw new Error('createBarLoungeManager requires store with getDatabase()');
  }
  const db = store.getDatabase();
  if (!db) {
    throw new Error('createBarLoungeManager: SQLite db handle unavailable');
  }

  // 保留 SQLite 持久化表（存品酒图鉴、神龙套历史计数与酒友统计，完全兼容既有数据库！）
  db.exec(`
    CREATE TABLE IF NOT EXISTS bar_profiles (
      player_id TEXT PRIMARY KEY,
      bartender_xp INTEGER NOT NULL DEFAULT 0,
      bartender_level INTEGER NOT NULL DEFAULT 1,
      drinks_served INTEGER NOT NULL DEFAULT 0,
      perfect_crafts INTEGER NOT NULL DEFAULT 0,
      tips_earned INTEGER NOT NULL DEFAULT 0,
      tasted_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL DEFAULT 0
    );
  `);

  const stmtGetProfile = db.prepare(`
    SELECT player_id, bartender_xp, bartender_level, drinks_served, perfect_crafts, tips_earned, tasted_json, updated_at
    FROM bar_profiles
    WHERE player_id = ?
  `);

  const stmtUpsertProfile = db.prepare(`
    INSERT INTO bar_profiles (
      player_id, bartender_xp, bartender_level, drinks_served, perfect_crafts, tips_earned, tasted_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(player_id) DO UPDATE SET
      bartender_xp = excluded.bartender_xp,
      bartender_level = excluded.bartender_level,
      drinks_served = excluded.drinks_served,
      perfect_crafts = excluded.perfect_crafts,
      tips_earned = excluded.tips_earned,
      tasted_json = excluded.tasted_json,
      updated_at = excluded.updated_at
  `);

  // 内存态实时夜店大厅状态
  const activeDrinks = new Map();      // userId -> { userId, clientId, nick, drinkId, sipsLeft, venueId, updatedAt }
  const playerDrunk = new Map();       // userId -> { value, updatedAt }
  const recentToasts = new Map();      // userId -> { userId, nick, drinkId, x, y, z, at }
  const lastMutualBonusAt = new Map(); // userId -> ts
  const lastBanterAt = new Map();      // userId -> ts
  const lastDjFxAt = new Map();        // userId -> ts

  // 当前全岛双碟 DJ 模拟器权威状态（Pioneer CDJ-3000 × DJM-A9）
  const djState = {
    userId: null,
    clientId: null,
    nick: '',
    trackId: CLUB_MUSIC_TRACKS[0].id,
    deckA: {
      trackId: CLUB_MUSIC_TRACKS[0].id,
      playing: true,
      tempoRate: 1.0,
      low: 0,
      mid: 0,
      high: 0,
      filter: 0,
      volume: 1.0,
      loopBeats: 0,
    },
    deckB: {
      trackId: CLUB_MUSIC_TRACKS[1]?.id || CLUB_MUSIC_TRACKS[0].id,
      playing: false,
      tempoRate: 1.0,
      low: 0,
      mid: 0,
      high: 0,
      filter: 0,
      volume: 0.85,
      loopBeats: 0,
    },
    crossfader: -1.0,
    fxMode: 'echo',
    fxWet: 0,
    hype: 28,
    updatedAt: Date.now(),
    lastSeenOnlineAt: 0,
    sawWsOnline: false,
    fxNonce: 0,
  };
  const lastDjMixerAt = new Map();

  function clampNum(v, lo, hi, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  function sanitizeDeckPatch(target, patch) {
    if (!patch || typeof patch !== 'object') return;
    if (patch.trackId) target.trackId = getClubMusicTrackById(patch.trackId).id;
    if (typeof patch.playing === 'boolean') target.playing = patch.playing;
    if (patch.tempoRate !== undefined) target.tempoRate = Number(clampNum(patch.tempoRate, 0.88, 1.12, target.tempoRate).toFixed(3));
    if (patch.low !== undefined) target.low = Number(clampNum(patch.low, -1, 1, target.low).toFixed(2));
    if (patch.mid !== undefined) target.mid = Number(clampNum(patch.mid, -1, 1, target.mid).toFixed(2));
    if (patch.high !== undefined) target.high = Number(clampNum(patch.high, -1, 1, target.high).toFixed(2));
    if (patch.filter !== undefined) target.filter = Number(clampNum(patch.filter, -1, 1, target.filter).toFixed(2));
    if (patch.volume !== undefined) target.volume = Number(clampNum(patch.volume, 0, 1, target.volume).toFixed(2));
    if (patch.loopBeats !== undefined) {
      const lb = Number(patch.loopBeats);
      target.loopBeats = [0, 0.5, 1, 2, 4].includes(lb) ? lb : 0;
    }
  }

  function serializeDjState(extra = null) {
    return {
      userId: djState.userId,
      clientId: djState.clientId,
      nick: djState.nick,
      trackId: djState.trackId,
      deckA: { ...djState.deckA },
      deckB: { ...djState.deckB },
      crossfader: djState.crossfader,
      fxMode: djState.fxMode,
      fxWet: djState.fxWet,
      hype: djState.hype,
      fxNonce: djState.fxNonce,
      updatedAt: djState.updatedAt,
      ...(extra || {}),
    };
  }

  // 当前全岛生效中的神龙套香槟巡游 / 免费领酒塔
  let activeShenlong = null;
  let shenlongExpireTimer = null;

  function mp() {
    return typeof getMultiplayer === 'function' ? getMultiplayer() : null;
  }

  function resolveOnlinePeer(userId) {
    const uid = String(userId || '').trim();
    if (!uid) return null;
    const onlineMap = mp()?.getOnlineUsersMap?.();
    if (onlineMap && typeof onlineMap.get === 'function') {
      return onlineMap.get(uid) || null;
    }
    return null;
  }

  function resolvePlayerIdentity(viewer) {
    const userId = String(viewer?.id || '').trim();
    const online = resolveOnlinePeer(userId);
    const save = userId ? store.getPlayerWallet(userId) : null;
    const nick =
      online?.nick ||
      save?.nickname ||
      viewer?.username ||
      '柳州酒客';
    return {
      userId,
      clientId: online?.peerId || null,
      nick: String(nick).slice(0, 24),
      coins: Number.isFinite(save?.coins) ? Math.max(0, Math.round(save.coins)) : null,
      saveRevision: save?.saveRevision ?? null,
    };
  }

  function getOrCreateProfileRaw(playerId, now = Date.now()) {
    const uid = String(playerId || '').trim();
    if (!uid) {
      return {
        player_id: '',
        bartender_xp: 0,
        bartender_level: 1,
        drinks_served: 0,
        perfect_crafts: 0,
        tips_earned: 0,
        tasted_json: '[]',
        updated_at: now,
      };
    }
    const row = stmtGetProfile.get(uid);
    if (row) return row;
    stmtUpsertProfile.run(uid, 0, 1, 0, 0, 0, '[]', now);
    return stmtGetProfile.get(uid);
  }

  function recordTastedDrink(playerId, drinkId, now = Date.now()) {
    const uid = String(playerId || '').trim();
    if (!uid || !getCocktailById(drinkId)) return [];
    const row = getOrCreateProfileRaw(uid, now);
    const tasted = new Set(parseJsonArraySafe(row?.tasted_json).map((x) => String(x || '').trim()).filter(Boolean));
    if (!tasted.has(drinkId)) {
      tasted.add(drinkId);
      const arr = Array.from(tasted);
      stmtUpsertProfile.run(
        uid,
        Number(row?.bartender_xp) || 0,
        Number(row?.bartender_level) || 1,
        (Number(row?.drinks_served) || 0) + 1,
        Number(row?.perfect_crafts) || 0,
        Number(row?.tips_earned) || 0,
        JSON.stringify(arr),
        now
      );
      return arr;
    }
    return Array.from(tasted);
  }

  function getLiveDrunkLevel(userId, now = Date.now()) {
    const uid = String(userId || '').trim();
    if (!uid) return 0;
    const rec = playerDrunk.get(uid);
    if (!rec) return 0;
    const elapsedSec = Math.max(0, (now - rec.updatedAt) / 1000);
    const val = Math.max(0, Math.min(100, rec.value - elapsedSec * TIPSY_DECAY_PER_SEC));
    rec.value = val;
    rec.updatedAt = now;
    return Number(val.toFixed(1));
  }

  function applyDrunkDelta(userId, delta, now = Date.now()) {
    const uid = String(userId || '').trim();
    if (!uid) return 0;
    const cur = getLiveDrunkLevel(uid, now);
    const next = Math.max(0, Math.min(100, cur + (Number(delta) || 0)));
    playerDrunk.set(uid, { value: next, updatedAt: now });
    return Number(next.toFixed(1));
  }

  function broadcastWs(payload) {
    try {
      mp()?.broadcastSystem?.(payload);
    } catch {}
  }

  function broadcastDrinkState(entry) {
    if (!entry) return;
    broadcastWs({
      t: 'bar_drink',
      userId: entry.userId,
      clientId: entry.clientId || resolveOnlinePeer(entry.userId)?.peerId || null,
      nick: entry.nick || '',
      drinkId: entry.drinkId || null,
      sipsLeft: Math.max(0, Math.floor(Number(entry.sipsLeft) || 0)),
      serverNowMs: Date.now(),
    });
  }

  function serializeActiveDrinks() {
    const out = [];
    for (const d of activeDrinks.values()) {
      if (!d.drinkId || d.sipsLeft <= 0) continue;
      const online = resolveOnlinePeer(d.userId);
      out.push({
        userId: d.userId,
        clientId: online?.peerId || d.clientId || null,
        nick: online?.nick || d.nick,
        drinkId: d.drinkId,
        sipsLeft: d.sipsLeft,
        venueId: d.venueId || 'main_bar',
      });
    }
    return out;
  }

  function serializeShenlongPublic(rec) {
    if (!rec) return null;
    return {
      id: rec.id,
      packageId: rec.packageId,
      tier: rec.tier,
      name: rec.name,
      bottleCount: rec.bottleCount,
      paradeDurationSec: rec.paradeDurationSec,
      hostUserId: rec.hostUserId,
      hostClientId: rec.hostClientId,
      hostNick: rec.hostNick,
      x: rec.x,
      z: rec.z,
      freeFlutes: rec.freeFlutes,
      remainingFlutes: rec.remainingFlutes,
      startedAt: rec.startedAt,
      expiresAt: rec.expiresAt,
    };
  }

  function pruneStaleState(now = Date.now()) {
    if (activeShenlong && now >= activeShenlong.expiresAt) {
      activeShenlong = null;
      if (shenlongExpireTimer) {
        clearTimeout(shenlongExpireTimer);
        shenlongExpireTimer = null;
      }
    }
    if (djState.userId) {
      const online = resolveOnlinePeer(djState.userId);
      if (online) {
        djState.sawWsOnline = true;
        djState.clientId = online.peerId || djState.clientId;
        djState.lastSeenOnlineAt = now;
      } else if (djState.sawWsOnline && now - djState.lastSeenOnlineAt > 18000) {
        djState.userId = null;
        djState.clientId = null;
        djState.nick = '';
        djState.sawWsOnline = false;
        broadcastWs({
          t: 'bar_dj',
          djUserId: null,
          djClientId: null,
          djNick: '',
          trackId: djState.trackId,
          fxType: null,
          fxNonce: djState.fxNonce,
          serverNow: now,
        });
      }
    }
    // 定期清理长时间离线或已自然清零的内存态 Map，防止 24/7 运行无界增长
    const MAP_IDLE_TTL_MS = 30 * 60 * 1000;
    for (const [uid, rec] of activeDrinks.entries()) {
      if (!rec || now - (Number(rec.updatedAt) || 0) > MAP_IDLE_TTL_MS) {
        activeDrinks.delete(uid);
      }
    }
    for (const [uid, rec] of playerDrunk.entries()) {
      if (!rec) {
        playerDrunk.delete(uid);
        continue;
      }
      const elapsedSec = Math.max(0, (now - (Number(rec.updatedAt) || 0)) / 1000);
      const decayed = (Number(rec.value) || 0) - elapsedSec * TIPSY_DECAY_PER_SEC;
      if (decayed <= 0.05 && now - (Number(rec.updatedAt) || 0) > 60_000) {
        playerDrunk.delete(uid);
      }
    }
    for (const [uid, ts] of lastMutualBonusAt.entries()) {
      if (now - ts > MAP_IDLE_TTL_MS) lastMutualBonusAt.delete(uid);
    }
    for (const [uid, ts] of lastBanterAt.entries()) {
      if (now - ts > MAP_IDLE_TTL_MS) lastBanterAt.delete(uid);
    }
    for (const [uid, ts] of lastDjFxAt.entries()) {
      if (now - ts > MAP_IDLE_TTL_MS) lastDjFxAt.delete(uid);
    }
    for (const [uid, ts] of lastDjMixerAt.entries()) {
      if (now - ts > MAP_IDLE_TTL_MS) lastDjMixerAt.delete(uid);
    }
  }

  // 挂载 4 桌摇骰盅吹牛拼酒引擎（共享权威醉酒度与柳币账户）
  const diceManager = createBarDiceManager({
    store,
    getMultiplayer,
    moderator,
    resolvePlayerIdentity,
    applyDrunkDelta,
    getLiveDrunkLevel,
  });

  // ---------------- 公共 HTTP 业务接口 ----------------

  function getState(viewer, now = Date.now()) {
    pruneStaleState(now);
    const userId = viewer?.id ? String(viewer.id).trim() : '';
    const row = userId ? getOrCreateProfileRaw(userId, now) : null;
    const tastedIds = row ? parseJsonArraySafe(row.tasted_json) : [];
    const ident = userId ? resolvePlayerIdentity(viewer) : { coins: 0 };
    const held = userId ? activeDrinks.get(userId) || null : null;
    const drunk = userId ? getLiveDrunkLevel(userId, now) : 0;

    return {
      ok: true,
      tastedIds,
      totalDrinks: BAR_COCKTAILS.length,
      activeDrink: held && held.drinkId && held.sipsLeft > 0
        ? { drinkId: held.drinkId, sipsLeft: held.sipsLeft, venueId: held.venueId || 'main_bar' }
        : null,
      activeDrinks: serializeActiveDrinks(),
      tipsy: drunk,
      drunkLevel: drunk,
      tipsyStage: getTipsyStage(drunk),
      coins: ident.coins,
      saveRevision: ident.saveRevision,
      dj: serializeDjState(),
      activeShenlong: serializeShenlongPublic(activeShenlong),
      diceTables: diceManager.listTableSummaries(),
      serverNowMs: now,
    };
  }

  function orderDrink(viewer, { drinkId = '', venueId = 'main_bar' } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号后再点酒' };
    }
    const drink = getCocktailById(drinkId);
    if (!drink) {
      return { ok: false, status: 400, error: '未找到该饮品' };
    }
    const ident = resolvePlayerIdentity(viewer);

    const adj = store.adjustUserProfileAtomic(ident.userId, {
      debit: Math.max(0, Number(drink.price) || 0),
      now,
    });
    if (!adj.ok) {
      return {
        ok: false,
        status: adj.status === 402 ? 400 : (adj.status || 400),
        insufficientCoins: adj.status === 402,
        error: adj.error || '柳州币余额不足',
        coins: adj.coins,
      };
    }

    const tastedIds = recordTastedDrink(ident.userId, drink.id, now);
    const safeVenue = String(venueId || 'main_bar').slice(0, 32);
    const sips = Math.max(1, Number(drink.sips) || 1);
    const entry = {
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      drinkId: drink.id,
      sipsLeft: sips,
      venueId: safeVenue,
      updatedAt: now,
    };
    activeDrinks.set(ident.userId, entry);
    broadcastDrinkState(entry);

    return {
      ok: true,
      drinkId: drink.id,
      sipsLeft: sips,
      isFlaming: Boolean(drink.isFlaming),
      coins: adj.coins,
      saveRevision: adj.saveRevision,
      tastedIds,
      activeDrink: { drinkId: drink.id, sipsLeft: sips, venueId: safeVenue },
    };
  }

  function sipDrink(viewer, { drinkId = '', sipsLeft } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号' };
    }
    const ident = resolvePlayerIdentity(viewer);
    const held = activeDrinks.get(ident.userId);
    const resolvedId = held?.drinkId || String(drinkId || '').trim();
    const drink = getCocktailById(resolvedId);
    if (!drink) {
      return { ok: false, status: 400, error: '当前手中没有可畅饮的酒杯' };
    }

    const totalSips = Math.max(1, Number(drink.sips) || 1);
    const curSips = held ? Math.max(0, held.sipsLeft) : totalSips;
    const nextSips = Number.isFinite(Number(sipsLeft))
      ? Math.max(0, Math.min(curSips > 0 ? curSips - 1 : 0, Math.floor(Number(sipsLeft))))
      : Math.max(0, curSips - 1);

    const perSipDelta = Number(((Number(drink.drunkDelta ?? drink.tipsyDelta) || 0) / totalSips).toFixed(2));
    const nextDrunk = applyDrunkDelta(ident.userId, perSipDelta, now);

    if (nextSips <= 0) {
      activeDrinks.delete(ident.userId);
      broadcastDrinkState({
        userId: ident.userId,
        clientId: ident.clientId,
        nick: ident.nick,
        drinkId: null,
        sipsLeft: 0,
      });
    } else {
      const updated = {
        userId: ident.userId,
        clientId: ident.clientId,
        nick: ident.nick,
        drinkId: drink.id,
        sipsLeft: nextSips,
        venueId: held?.venueId || 'main_bar',
        updatedAt: now,
      };
      activeDrinks.set(ident.userId, updated);
      broadcastDrinkState(updated);
    }

    return {
      ok: true,
      drinkId: drink.id,
      sipsLeft: nextSips,
      tipsyDelta: perSipDelta,
      drunkDelta: perSipDelta,
      tipsy: nextDrunk,
      drunkLevel: nextDrunk,
      tipsyStage: getTipsyStage(nextDrunk),
      blackout: nextDrunk >= 100,
      activeDrink: nextSips > 0 ? { drinkId: drink.id, sipsLeft: nextSips, venueId: held?.venueId || 'main_bar' } : null,
    };
  }

  function recoverBlackout(viewer, now = Date.now()) {
    if (!viewer || !viewer.id) return { ok: false, status: 401, error: '请先登录账号' };
    const uid = String(viewer.id).trim();
    playerDrunk.set(uid, { value: 35, updatedAt: now });
    return {
      ok: true,
      tipsy: 35,
      drunkLevel: 35,
      tipsyStage: getTipsyStage(35),
    };
  }

  function dropDrink(viewer, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号' };
    }
    const ident = resolvePlayerIdentity(viewer);
    activeDrinks.delete(ident.userId);
    broadcastDrinkState({
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      drinkId: null,
      sipsLeft: 0,
    });
    return { ok: true, activeDrink: null, serverNowMs: now };
  }

  function toastDrink(viewer, { drinkId = '', x = 0, y = 0, z = 0 } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号后再干杯' };
    }
    const ident = resolvePlayerIdentity(viewer);
    const online = resolveOnlinePeer(ident.userId);
    const hasAuthPos = Boolean(online && Number.isFinite(Number(online.x)) && Number.isFinite(Number(online.z)));
    const held = activeDrinks.get(ident.userId);
    const useDrinkId = held?.drinkId || String(drinkId || '').trim() || 'classic_mojito';
    const px = hasAuthPos ? Number(online.x) : (Number.isFinite(Number(x)) ? Number(x) : 0);
    const py = hasAuthPos && Number.isFinite(Number(online.y)) ? Number(online.y) : (Number.isFinite(Number(y)) ? Number(y) : 0);
    const pz = hasAuthPos ? Number(online.z) : (Number.isFinite(Number(z)) ? Number(z) : 0);

    const mutualNicks = [];
    for (const [otherUid, rec] of recentToasts.entries()) {
      if (now - rec.at > MUTUAL_TOAST_WINDOW_MS) {
        recentToasts.delete(otherUid);
        continue;
      }
      if (otherUid === ident.userId) continue;
      if (!hasAuthPos || !rec.authoritative) continue;
      if (Math.hypot(px - rec.x, pz - rec.z) <= MUTUAL_TOAST_RADIUS_M) {
        mutualNicks.push(rec.nick);
      }
    }

    recentToasts.set(ident.userId, {
      userId: ident.userId,
      nick: ident.nick,
      drinkId: useDrinkId,
      x: px,
      y: py,
      z: pz,
      authoritative: hasAuthPos,
      at: now,
    });

    let bonusCoins = 0;
    let coins = ident.coins;
    let saveRevision = null;
    if (mutualNicks.length > 0) {
      const prevBonusAt = lastMutualBonusAt.get(ident.userId) || 0;
      if (now - prevBonusAt >= MUTUAL_TOAST_COOLDOWN_MS) {
        lastMutualBonusAt.set(ident.userId, now);
        const adj = store.adjustUserProfileAtomic(ident.userId, {
          credit: MUTUAL_TOAST_BONUS_COINS,
          now,
        });
        if (adj.ok) {
          bonusCoins = MUTUAL_TOAST_BONUS_COINS;
          coins = adj.coins;
          saveRevision = adj.saveRevision;
        }
      }
    }

    broadcastWs({
      t: 'bar_toast',
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      drinkId: useDrinkId,
      x: Number(px.toFixed(2)),
      y: Number(py.toFixed(2)),
      z: Number(pz.toFixed(2)),
      mutualNicks,
      serverNowMs: now,
    });

    return { ok: true, drinkId: useDrinkId, mutualNicks, bonusCoins, coins, saveRevision };
  }

  /**
   * 豪掷神龙套全场 VIP 巡游（原子扣款 + 全服广播 + 开启 45s 免费香槟塔）
   */
  function launchShenlong(viewer, { packageId = '', x = 0, z = 0 } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号后再开启神龙套' };
    }
    pruneStaleState(now);
    const pkg = getShenlongPackageById(packageId);
    if (!pkg) {
      return { ok: false, status: 400, error: '未找到该神龙套档位' };
    }

    const ident = resolvePlayerIdentity(viewer);
    const adj = store.adjustUserProfileAtomic(ident.userId, {
      debit: pkg.price,
      now,
    });
    if (!adj.ok) {
      return {
        ok: false,
        status: adj.status === 402 ? 400 : (adj.status || 400),
        insufficientCoins: adj.status === 402,
        error: adj.error || '柳州币余额不足',
        coins: adj.coins,
      };
    }

    // 累加大气榜单社交慷慨值
    try {
      store.recordSocialGenerosity?.(ident.userId, pkg.price, now);
    } catch {}

    const paradeId = `sl_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const totalTtlMs = (pkg.towerTtlSec + pkg.paradeDurationSec) * 1000;
    const expiresAt = now + totalTtlMs;

    if (shenlongExpireTimer) {
      clearTimeout(shenlongExpireTimer);
      shenlongExpireTimer = null;
    }

    activeShenlong = {
      id: paradeId,
      packageId: pkg.id,
      tier: pkg.tier,
      name: pkg.name,
      bottleCount: pkg.bottleCount,
      paradeDurationSec: pkg.paradeDurationSec,
      hostUserId: ident.userId,
      hostClientId: ident.clientId,
      hostNick: ident.nick,
      x: Number.isFinite(Number(x)) ? Number(Number(x).toFixed(2)) : 0,
      z: Number.isFinite(Number(z)) ? Number(Number(z).toFixed(2)) : 0,
      freeFlutes: pkg.freeFlutes,
      remainingFlutes: pkg.freeFlutes,
      claimedUserIds: new Set(),
      startedAt: now,
      expiresAt,
    };

    shenlongExpireTimer = setTimeout(() => {
      if (activeShenlong && activeShenlong.id === paradeId) {
        activeShenlong = null;
      }
      shenlongExpireTimer = null;
    }, totalTtlMs);
    if (typeof shenlongExpireTimer.unref === 'function') shenlongExpireTimer.unref();

    // 顺带给开套大哥手中递上一杯免费流金香槟！
    const hostDrink = {
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      drinkId: SHENLONG_FREE_FLUTE.id,
      sipsLeft: SHENLONG_FREE_FLUTE.sips,
      venueId: 'shenlong_vip',
      updatedAt: now,
    };
    activeDrinks.set(ident.userId, hostDrink);
    recordTastedDrink(ident.userId, SHENLONG_FREE_FLUTE.id, now);
    broadcastDrinkState(hostDrink);

    const pub = serializeShenlongPublic(activeShenlong);
    broadcastWs({
      t: 'bar_shenlong',
      ...pub,
      serverNowMs: now,
    });

    return {
      ok: true,
      parade: pub,
      coins: adj.coins,
      saveRevision: adj.saveRevision,
      activeDrink: { drinkId: SHENLONG_FREE_FLUTE.id, sipsLeft: SHENLONG_FREE_FLUTE.sips, venueId: 'shenlong_vip' },
    };
  }

  /**
   * 任意玩家点击神龙香槟塔免费蹭 1 杯流金香槟（每场巡游每人限领 1 杯）
   */
  function claimShenlongFlute(viewer, { paradeId = '' } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号再领取免费流金香槟' };
    }
    pruneStaleState(now);
    if (!activeShenlong) {
      return { ok: false, status: 404, error: '当前没有可领取的免费香槟塔，快去开启神龙套吧！' };
    }
    if (paradeId && activeShenlong.id !== String(paradeId).trim()) {
      return { ok: false, status: 404, error: '该场神龙套香槟塔已结束' };
    }
    const ident = resolvePlayerIdentity(viewer);
    if (activeShenlong.claimedUserIds.has(ident.userId)) {
      return { ok: false, status: 409, error: '本场神龙套的免费香槟你已经领过啦！' };
    }
    if (activeShenlong.remainingFlutes <= 0) {
      return { ok: false, status: 409, error: '本场免费香槟已被热心酒友领光啦！' };
    }

    activeShenlong.claimedUserIds.add(ident.userId);
    activeShenlong.remainingFlutes = Math.max(0, activeShenlong.remainingFlutes - 1);

    const entry = {
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      drinkId: SHENLONG_FREE_FLUTE.id,
      sipsLeft: SHENLONG_FREE_FLUTE.sips,
      venueId: 'shenlong_tower',
      updatedAt: now,
    };
    activeDrinks.set(ident.userId, entry);
    const tastedIds = recordTastedDrink(ident.userId, SHENLONG_FREE_FLUTE.id, now);
    broadcastDrinkState(entry);
    broadcastWs({
      t: 'bar_shenlong_update',
      id: activeShenlong.id,
      remainingFlutes: activeShenlong.remainingFlutes,
      claimerNick: ident.nick,
      serverNowMs: now,
    });

    return {
      ok: true,
      drinkId: SHENLONG_FREE_FLUTE.id,
      sipsLeft: SHENLONG_FREE_FLUTE.sips,
      hostNick: activeShenlong.hostNick,
      remainingFlutes: activeShenlong.remainingFlutes,
      tastedIds,
      activeDrink: { drinkId: SHENLONG_FREE_FLUTE.id, sipsLeft: SHENLONG_FREE_FLUTE.sips, venueId: 'shenlong_tower' },
    };
  }

  /**
   * Savaya 水晶魔方双碟 DJ 模拟器实时控场（登台/下台/切曲/混音器/8 枚 RGB 打击垫/搓盘/传统舞台 FX，全岛零 4xx 同步！）
   */
  function handleDjAction(
    viewer,
    { action = 'claim', deck = 'A', trackId = '', fxType = '', padId = '', mixer = null, velocity = 0 } = {},
    now = Date.now()
  ) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号再操作 DJ 控台' };
    }
    pruneStaleState(now);
    const ident = resolvePlayerIdentity(viewer);
    const act = String(action || 'claim').trim().toLowerCase();
    const deckKey = String(deck || 'A').trim().toUpperCase() === 'B' ? 'B' : 'A';

    let broadcastFx = null;
    let broadcastPad = null;
    let broadcastScratch = null;

    if (act === 'claim') {
      djState.userId = ident.userId;
      djState.clientId = ident.clientId;
      djState.nick = ident.nick;
      djState.updatedAt = now;
      djState.lastSeenOnlineAt = now;
      djState.sawWsOnline = Boolean(resolveOnlinePeer(ident.userId));
    } else if (act === 'leave') {
      if (djState.userId === ident.userId) {
        djState.userId = null;
        djState.clientId = null;
        djState.nick = '';
        djState.sawWsOnline = false;
        djState.updatedAt = now;
      }
    } else if (act === 'track') {
      const tr = getClubMusicTrackById(trackId);
      if (deckKey === 'B') {
        djState.deckB.trackId = tr.id;
      } else {
        djState.deckA.trackId = tr.id;
        djState.trackId = tr.id;
      }
      // 主响碟同步为全局 trackId 供旧客户端平滑兼容
      djState.trackId = djState.crossfader > 0.2 ? djState.deckB.trackId : djState.deckA.trackId;
      djState.userId = ident.userId;
      djState.clientId = ident.clientId;
      djState.nick = ident.nick;
      djState.updatedAt = now;
      djState.lastSeenOnlineAt = now;
    } else if (act === 'mixer') {
      const prevM = lastDjMixerAt.get(ident.userId) || 0;
      if (mixer && typeof mixer === 'object') {
        sanitizeDeckPatch(djState.deckA, mixer.deckA);
        sanitizeDeckPatch(djState.deckB, mixer.deckB);
        if (mixer.crossfader !== undefined) {
          djState.crossfader = Number(clampNum(mixer.crossfader, -1, 1, djState.crossfader).toFixed(2));
        }
        if (mixer.fxMode !== undefined) {
          const fm = String(mixer.fxMode || '').trim().toLowerCase();
          if (DJ_FX_MODE_MAP[fm]) djState.fxMode = fm;
        }
        if (mixer.fxWet !== undefined) {
          djState.fxWet = Number(clampNum(mixer.fxWet, 0, 1, djState.fxWet).toFixed(2));
        }
        if (mixer.hype !== undefined) {
          djState.hype = Math.round(clampNum(mixer.hype, 0, 100, djState.hype));
        }
        djState.trackId = djState.crossfader > 0.2 ? djState.deckB.trackId : djState.deckA.trackId;
      }
      if (!djState.userId) {
        djState.userId = ident.userId;
        djState.clientId = ident.clientId;
        djState.nick = ident.nick;
      }
      djState.updatedAt = now;
      if (now - prevM < DJ_MIXER_COOLDOWN_MS) {
        return { ok: true, throttled: true, dj: serializeDjState() };
      }
      lastDjMixerAt.set(ident.userId, now);
    } else if (act === 'pad') {
      const cleanPad = String(padId || fxType || '').trim().toLowerCase();
      const padDef = DJ_SAMPLER_PAD_MAP[cleanPad];
      if (!padDef) {
        return { ok: false, status: 400, error: '无效的采样打击垫 ID' };
      }
      const prevFx = lastDjFxAt.get(ident.userId) || 0;
      if (now - prevFx < DJ_FX_COOLDOWN_MS) {
        return { ok: true, throttled: true, dj: serializeDjState({ padId: padDef.id }) };
      }
      lastDjFxAt.set(ident.userId, now);
      djState.fxNonce += 1;
      djState.hype = Math.min(100, Math.round(djState.hype + padDef.hypeGain));
      djState.updatedAt = now;
      if (!djState.userId) {
        djState.userId = ident.userId;
        djState.clientId = ident.clientId;
        djState.nick = ident.nick;
      }
      broadcastPad = padDef.id;
      broadcastFx = PAD_TO_LEGACY_FX[padDef.id] || null;
    } else if (act === 'scratch') {
      const prevM = lastDjMixerAt.get(ident.userId) || 0;
      djState.hype = Math.min(100, Math.round(djState.hype + 4));
      djState.updatedAt = now;
      if (!djState.userId) {
        djState.userId = ident.userId;
        djState.clientId = ident.clientId;
        djState.nick = ident.nick;
      }
      if (now - prevM < DJ_MIXER_COOLDOWN_MS) {
        return { ok: true, throttled: true, dj: serializeDjState() };
      }
      lastDjMixerAt.set(ident.userId, now);
      djState.fxNonce += 1;
      broadcastScratch = {
        deck: deckKey,
        velocity: Number(clampNum(velocity, -4, 4, 1.2).toFixed(2)),
      };
    } else if (act === 'fx') {
      const rawFx = String(fxType || '').trim().toLowerCase();
      const cleanFx = rawFx === 'laser' ? 'lasers' : rawFx === 'horn' ? 'airhorn' : rawFx;
      if (!VALID_DJ_FX.has(cleanFx)) {
        return { ok: false, status: 400, error: '无效的 DJ 舞台特效类型' };
      }
      const prevFx = lastDjFxAt.get(ident.userId) || 0;
      if (now - prevFx < DJ_FX_COOLDOWN_MS) {
        return { ok: true, throttled: true, dj: serializeDjState({ fxType: cleanFx }) };
      }
      lastDjFxAt.set(ident.userId, now);
      djState.fxNonce += 1;
      djState.hype = Math.min(100, Math.round(djState.hype + (cleanFx === 'drop' ? 22 : 12)));
      djState.updatedAt = now;
      if (!djState.userId) {
        djState.userId = ident.userId;
        djState.clientId = ident.clientId;
        djState.nick = ident.nick;
      }
      broadcastFx = cleanFx;
    } else {
      return { ok: false, status: 400, error: '未知 DJ 指令' };
    }

    const payload = {
      t: 'bar_dj',
      action: act,
      deck: deckKey,
      djUserId: djState.userId,
      djClientId: djState.clientId,
      djNick: djState.nick,
      trackId: djState.trackId,
      deckA: { ...djState.deckA },
      deckB: { ...djState.deckB },
      crossfader: djState.crossfader,
      fxMode: djState.fxMode,
      fxWet: djState.fxWet,
      hype: djState.hype,
      padId: broadcastPad,
      fxType: broadcastFx,
      scratch: broadcastScratch,
      fxNonce: djState.fxNonce,
      serverNow: now,
    };
    broadcastWs(payload);

    return {
      ok: true,
      dj: serializeDjState({ padId: broadcastPad, fxType: broadcastFx, scratch: broadcastScratch }),
    };
  }

  /**
   * 醉酒爆笑胡话广播（限频 2.5s，全岛周边玩家实时看到你头顶气泡！）
   */
  function sendBanter(viewer, { text = '' } = {}, now = Date.now()) {
    if (!viewer || !viewer.id) {
      return { ok: false, status: 401, error: '请先登录账号' };
    }
    const uRec = store?.getUserById?.(viewer.id);
    if (Number(viewer.mutedUntil) > now || Number(uRec?.mutedUntil) > now) {
      return { ok: false, status: 403, error: '账号当前处于禁言状态，暂不可发送醉酒喊话' };
    }
    if (mp()?.isWorldChatLocked?.()) {
      return { ok: false, status: 403, error: '当前处于全服聊天宵禁管控期，暂不可发送喊话' };
    }
    const ident = resolvePlayerIdentity(viewer);
    const prev = lastBanterAt.get(ident.userId) || 0;
    if (now - prev < BANTER_COOLDOWN_MS) {
      return { ok: true, throttled: true, text: '' };
    }
    lastBanterAt.set(ident.userId, now);
    let cleanText = String(text || '').trim().slice(0, 42) || pickRandomDrunkBanter();
    if (moderator && typeof moderator.checkLocalSync === 'function') {
      const mod = moderator.checkLocalSync(cleanText, { scene: 'chat', userId: ident.userId });
      if (!mod.ok) {
        return { ok: false, status: 400, error: mod.reason || '发言包含违规敏感词，请文明发言' };
      }
      if (typeof mod.text === 'string' && mod.text.trim()) cleanText = mod.text.trim().slice(0, 42);
    }
    broadcastWs({
      t: 'bar_banter',
      userId: ident.userId,
      clientId: ident.clientId,
      nick: ident.nick,
      text: cleanText,
      serverNowMs: now,
    });
    return { ok: true, text: cleanText };
  }

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    pruneStaleState(now);
    for (const [uid, rec] of recentToasts.entries()) {
      if (now - rec.at > MUTUAL_TOAST_WINDOW_MS * 3) recentToasts.delete(uid);
    }
  }, 10000);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  function dispose() {
    clearInterval(sweepTimer);
    if (shenlongExpireTimer) {
      clearTimeout(shenlongExpireTimer);
      shenlongExpireTimer = null;
    }
    diceManager.dispose();
    activeDrinks.clear();
    playerDrunk.clear();
    recentToasts.clear();
    lastMutualBonusAt.clear();
    lastBanterAt.clear();
    lastDjFxAt.clear();
    lastDjMixerAt.clear();
  }

  return {
    getState,
    orderDrink,
    sipDrink,
    recoverBlackout,
    dropDrink,
    toastDrink,
    launchShenlong,
    claimShenlongFlute,
    handleDjAction,
    sendBanter,
    dice: diceManager,
    dispose,
  };
}

export default createBarLoungeManager;
