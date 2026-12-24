import { buyFishingItem, ownsFishingRod } from '../src/game/fishing/FishingShop.js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CATALOG_BY_ID, FISHING_RODS } from '../src/game/fishing/FishCatalog.js';
import { FISHING_CLUB_INFO, FREE_PIER_CONFIGS, FREE_PIER_BAY_LX, localToWorldAt } from '../src/game/fishing/FishingPlan.js';
import { CLUB_ID, drawCast, fishingDay, offer, quota, quote, SPOT_NAMES, stocking } from '../src/game/fishing/Fishery.js';
import { replayFight } from '../src/game/fishing/FishFight.js';
import { retainFish, readCollection, moveSpecimen } from '../src/game/fishing/FishCollection.js';
import { createCityPulseEngine } from '../src/game/CityPulseEngine.js';
import { getPetBondTier, getWatercraftDef } from '../src/game/EconomyCatalog.js';
import { onLuobozhou } from '../src/map/CityOrientation.js';

const fail = (error, status = 409) => ({ ok: false, status, error });
const ttl = 120_000;
const seats = new Map(FISHING_CLUB_INFO.bays.map(b => [CLUB_ID + ':' + b.bayNo, b.seatPos]));
for (const { id, anchor, yaw } of FREE_PIER_CONFIGS) {
  FREE_PIER_BAY_LX.forEach((x, i) => {
    const seat = localToWorldAt(anchor.x, anchor.z, yaw, x, 9.55, FISHING_CLUB_INFO.pierCenter.y);
    seats.set(id + ':0' + (i + 1), seat);
  });
}
const seatKey = (spotId, bayNo) => spotId + ':' + bayNo;
let banks;
function nearBank(x, z) {
  if (!banks) {
    const map = JSON.parse(readFileSync(new URL('../public/data/geometry.json', import.meta.url), 'utf8'));
    banks = map.waters.flatMap(w => w.rings);
  }
  for (const ring of banks) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j], [c, d] = ring[i];
      const dx = c - a, dz = d - b;
      const k = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
      if ((x - a - dx * k) ** 2 + (z - b - dz * k) ** 2 < 16 ** 2) return true;
    }
  }
  return false;
}

function onSite(pos, spotId, bayNo) {
  if (!pos || pos.homeKey || pos.vehicle || !Number.isFinite(pos.x + pos.y + pos.z)
      || pos.y > 3.6 || pos.y < -5.4 || onLuobozhou(pos.x, pos.z)) return false;
  if (spotId === 'yacht-deep-river') return !!getWatercraftDef(pos.watercraftId)?.deepFishing;
  if (spotId === 'wild-shore') return nearBank(pos.x, pos.z);
  const seat = seats.get(seatKey(spotId, bayNo));
  return seat && Math.hypot(pos.x - seat.x, pos.z - seat.z) < 4 && Math.abs(pos.y - seat.y) < 2;
}

export function createFishingService({ db, readWallet, writeWallet, getOpsConfig, runInTransaction, submitScore }) {
  const firstBoard = !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fishing_best'").get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS fishing_orders (
      uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL,
      sku TEXT NOT NULL, charged INTEGER NOT NULL, stamp INTEGER NOT NULL, PRIMARY KEY(uid, id)
    );
    CREATE TABLE IF NOT EXISTS fishing_landings (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      spot TEXT NOT NULL, fish TEXT NOT NULL, units INTEGER NOT NULL, skill INTEGER NOT NULL,
      price INTEGER NOT NULL, stamp INTEGER NOT NULL, action TEXT NOT NULL DEFAULT '', paid INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS fishing_by_day ON fishing_landings(day, spot, fish, units);
    CREATE INDEX IF NOT EXISTS fishing_by_account ON fishing_landings(uid, day, action);
    CREATE UNIQUE INDEX IF NOT EXISTS fishing_pending ON fishing_landings(uid) WHERE action = '';
    CREATE TABLE IF NOT EXISTS fishing_best (
      day TEXT NOT NULL, uid TEXT NOT NULL, id TEXT NOT NULL UNIQUE REFERENCES fishing_landings(id) ON DELETE CASCADE,
      units INTEGER NOT NULL, skill INTEGER NOT NULL, stamp INTEGER NOT NULL, PRIMARY KEY(day,uid)
    );
    CREATE INDEX IF NOT EXISTS fishing_podium ON fishing_best(day,units DESC,skill DESC,stamp,uid);
    CREATE TRIGGER IF NOT EXISTS fishing_record AFTER INSERT ON fishing_landings
    WHEN NEW.fish NOT LIKE 'curio_%' BEGIN
      INSERT INTO fishing_best (day,uid,id,units,skill,stamp)
      VALUES (NEW.day,NEW.uid,NEW.id,NEW.units,NEW.skill,NEW.stamp)
      ON CONFLICT(day,uid) DO UPDATE SET id=excluded.id,units=excluded.units,skill=excluded.skill,stamp=excluded.stamp
      WHERE (excluded.units,excluded.skill) > (units,skill)
         OR ((excluded.units,excluded.skill) = (units,skill) AND (excluded.stamp,excluded.id) < (stamp,id));
    END;
  `);
  // 只在从已有称重流水升级时补一次历史。日榜永远只读每人一尾，处置渔获不影响名次。
  if (firstBoard) db.exec(`
    INSERT OR IGNORE INTO fishing_best(day,uid,id,units,skill,stamp)
    SELECT day,uid,id,units,skill,stamp FROM fishing_landings WHERE fish NOT LIKE 'curio_%'
    ORDER BY day,uid,units DESC,skill DESC,stamp,id;
  `);
  const active = new Map();
  // 钓位跟随实坐的联机角色，跨越收竿、称重和选择渔获。只有成功占位才能续期。
  const seated = new Map();
  const rolls = new Map();
  function leaveSeat(uid, peerId) {
    const held = seated.get(uid);
    if (!held || held.peerId !== peerId) return;
    seated.delete(uid);
    active.delete(uid);
  }
  function updateSeat(uid, peerId, x, z, now) {
    const held = seated.get(uid);
    if (!held || held.peerId !== peerId) return;
    const p = seats.get(held.key);
    if (Math.hypot(p.x - x, p.z - z) < 1.15) held.last = now;
    else if (now - held.last > 1800) leaveSeat(uid, peerId);
  }
  function claim(uid, pos, spotId, bayNo, id, now) {
    const key = seatKey(spotId, bayNo);
    if (seats.has(key)) seated.set(uid, { key, peerId: pos.peerId, spotId, bayNo, id, last: now });
    else seated.delete(uid);
  }
  // 提前收竿即重抛仍沿用同一组随机数，防止靠高频取消反复筛选鱼王。
  function rodRandom(uid, now) {
    const entry = rolls.get(uid) || { until: now + 6500, values: [] };
    rolls.set(uid, entry);
    let index = 0;
    return () => entry.values[index++] ??= Math.random();
  }
  const pulse = createCityPulseEngine();
  const byId = db.prepare('SELECT * FROM fishing_landings WHERE id = ? AND uid = ?');
  const findOrder = db.prepare("SELECT sku,charged FROM fishing_orders WHERE uid=? AND id=?");
  const saveOrder = db.prepare("INSERT INTO fishing_orders(uid,id,sku,charged,stamp) VALUES (?,?,?,?,?)");
  const pending = db.prepare("SELECT * FROM fishing_landings WHERE uid = ? AND action = ''");
  const daily = db.prepare("SELECT COUNT(*) AS n, IFNULL(SUM(paid),0) AS coins FROM fishing_landings WHERE uid = ? AND day = ? AND action = 'sell'");
  const used = db.prepare('SELECT fish, SUM(units) AS units FROM fishing_landings WHERE day = ? AND spot = ? GROUP BY fish');
  const leaderboard = db.prepare(`
    WITH winners AS (
      SELECT b.uid, b.id, b.units, b.skill,
        row_number() OVER (ORDER BY b.units DESC, b.skill DESC, b.stamp, b.uid) AS place
      FROM fishing_best b JOIN users u ON u.id=b.uid AND u.leaderboard_banned=0
      WHERE b.day=? AND NOT EXISTS (
        SELECT 1 FROM leaderboard_exclusions ex
        WHERE ex.user_id=b.uid AND ex.board_id='fishing_weight' AND ex.sub_key=''
          AND ex.period_key IN ('*','all',b.day)
      )
    )
    SELECT COALESCE(NULLIF(p.nickname,''),'柳州市民') AS nick, f.fish, w.units, w.skill, w.place, f.spot, w.uid=? AS mine
    FROM winners w JOIN fishing_landings f ON f.id=w.id LEFT JOIN player_saves p ON p.user_id=w.uid
    WHERE w.place<=8 OR w.uid=? OR w.place=(SELECT place-1 FROM winners WHERE uid=?)
    ORDER BY w.place
  `);
  const insert = db.prepare('INSERT INTO fishing_landings (id,day,uid,spot,fish,units,skill,price,stamp) VALUES(?,?,?,?,?,?,?,?,?)');
  const decide = db.prepare("UPDATE fishing_landings SET action=?, paid=? WHERE id=? AND uid=? AND action=''");
  let lastPrune = '';
  function purge(now) {
    for (const [uid, entry] of rolls) if (entry.until <= now) rolls.delete(uid);
    for (const [uid, held] of seated) if (now - held.last > (active.has(uid) ? ttl : 45_000)) leaveSeat(uid, held.peerId);
    for (const [uid, cast] of active) if (now - cast.start > ttl) active.delete(uid);
    const day = fishingDay(now);
    if (day !== lastPrune) {
      db.prepare("DELETE FROM fishing_landings WHERE day < ? AND action <> ''").run(fishingDay(now - 35 * 86400_000));
      db.prepare("DELETE FROM fishing_orders WHERE stamp < ?").run(now - 35 * 86400_000);
      lastPrune = day;
    }
  }
  function balance(uid, day) {
    const row = daily.get(uid, day);
    return quota(row.n, row.coins);
  }
  function stock(day, reserve = false) {
    const rows = stocking(day);
    const totals = new Map(used.all(day, CLUB_ID).map(r => [r.fish, r.units]));
    if (reserve) for (const c of active.values()) {
      if (c.day === day && c.spotId === CLUB_ID) totals.set(c.fishId, (totals.get(c.fishId) || 0) + c.units);
    }
    for (const row of rows) row.left = Math.max(0, row.units - (totals.get(row.id) || 0));
    return rows;
  }
  function report(uid, now) {
    const day = fishingDay(now);
    const table = leaderboard.all(day, uid, uid, uid);
    const mine = table.find(r => r.mine) || null;
    const rival = mine ? table.find(r => r.place === (mine.place === 1 ? 2 : mine.place - 1)) || null : null;
    const occupied = [], occupiedSeats = [];
    for (const [other, held] of seated) {
      if (other === uid) continue;
      occupiedSeats.push(held.key);
      if (held.spotId === CLUB_ID) occupied.push(held.bayNo);
    }
    return { day, stock: stock(day), pending: !!pending.get(uid), quota: balance(uid, day), top: table.slice(0, 8), mine, rival,
      occupied, occupiedSeats, reset: Date.parse(day + 'T00:00:00+08:00') + 86400_000, serverTime: now };
  }
  function result(row, uid, now) {
    const day = fishingDay(now);
    return { id: row.id, day: row.day, fishId: row.fish, spotId: row.spot, weightKg: row.units / 100,
      score: row.skill, price: row.price, action: row.action, paid: row.paid,
      offer: day === row.day && !row.action ? offer(row.price, balance(uid, day)) : 0 };
  }
  function inventory(account, saveRevision = account.existingSave?.saveRevision || 1) {
    const { profile } = account;
    return { coins: profile.coins, saveRevision, fishing: profile.fishing, fishingGear: profile.fishingGear,
      ...readCollection(profile) };
  }
  function receipt(account, row, now) {
    return { ok: true, report: report(row.uid, now), landing: result(row, row.uid, now), ...inventory(account) };
  }
  function buy(uid, { id, sku }, now) {
    if (!/^[a-zA-Z0-9_-]{12,80}$/.test(id) || typeof sku !== 'string') return fail('无效订单', 400);
    const account = readWallet(uid);
    if (!account) return fail('登录已过期', 401);
    const order = findOrder.get(uid, id);
    if (order) {
      if (order.sku !== sku) return fail('订单与商品不符');
      return { ok: true, purchase: order, ...inventory(account) };
    }
    // 先返回历史回执，再核对当天有没有可用余量。最后一尾已被别的竿预约也暂停售票。
    const result = buyFishingItem(account.profile, sku, now, account.isAuthor, stock(fishingDay(now), true));
    if (result.noStock) return { ...result, report: report(uid, now) };
    if (!result.ok) return result;
    const rev = writeWallet(account, now, { mergeable: false });
    saveOrder.run(uid, id, sku, result.charged, now);
    return { ok: true, purchase: { sku, charged: result.charged }, ...inventory(account, rev) };
  }
  function begin(uid, input, pos, env, now) {
    const { spotId, bayNo } = input;
    if (typeof spotId !== 'string' || typeof bayNo !== 'string') return fail('无效钓位', 400);
    if (!onSite(pos, spotId, bayNo)) return fail('请先在水边钓位站稳再抛竿', 403);
    const key = seatKey(spotId, bayNo);
    for (const [other, held] of seated) {
      if (other !== uid && held.key === key) return fail('这个钓位正在使用，请换一个空位');
    }
    const unresolved = pending.get(uid);
    if (unresolved) {
      claim(uid, pos, spotId, bayNo, unresolved.id, now);
      return receipt(readWallet(uid), unresolved, now);
    }
    const day = fishingDay(now);
    const prev = active.get(uid);
    if (prev && now - prev.start < 2300) {
      if (prev.bayNo === bayNo && prev.spotId === spotId) return { ok: true, cast: prev, report: report(uid, now) };
      return fail('请等浮漂落水后再换位');
    }
    const account = readWallet(uid);
    if (!account) return fail('登录已过期', 401);
    const { profile, isAuthor } = account;
    const fishing = profile.fishing || {};
    const pass = fishing.pass || {};
    const club = spotId === CLUB_ID;
    const vip = Boolean(club && (isAuthor || (pass.vipUnlimited && pass.expiresAt > now)));
    if (club) {
      if (!vip && !(pass.remainingCasts > 0)) return fail('大钓场需要入场票，公共栈桥免费');
    }
    active.delete(uid);
    const gear = profile.fishingGear || {};
    const rod = FISHING_RODS.find(r => r.level === input.rodLevel);
    const owned = ownsFishingRod(rod?.id, gear, fishing);
    const hours = Number(env.timeHours) || 0;
    const cfg = getOpsConfig('economy') || {};
    pulse.setServerPulseOverride(env.pulseOverride);
    const mult = pulse.getActiveBonusFor('fishing', pos).mult;
    const bond = profile.petBond?.byPet?.[profile.pets?.activePetId];
    const luck = 1 + (bond ? getPetBondTier(bond.affection).luckBonusPct * (bond.mood >= 40 ? 1 : 0.5) / 100 : 0);
    const earnings = (1 + Math.min(0.45, Math.max(0, ((profile.level || 1) - 1) * 0.03))) *
      mult * (cfg.globalCoinMult || 1) * (cfg.byCategory?.fishing || 1);
    const cast = drawCast({ day, random: rodRandom(uid, now), stock: stock(day, true), spotId, bayNo, fishing, gear,
      yachtBonus:getWatercraftDef(pos.watercraftId)?.bossBonusPct || 0,
      rodLevel: owned || isAuthor ? rod?.level : 1, vip, earnings, luck, rareBonus: cfg.fishingRareBonusPct || 0,
      env: { isNight: hours >= 19.2 || hours < 5.5, isDusk: hours >= 16.5 && hours < 19.5, isRaining: /rain|storm/.test(env.weatherId) } });
    if (!cast) return fail('今日放鱼已钓完或正在上钩，可先去免费钓台');
    Object.assign(cast, { id: randomUUID(), start: now });
    active.set(uid, cast);
    claim(uid, pos, spotId, bayNo, cast.id, now);
    return { ok: true, cast, report: report(uid, now) };
  }

  function land(uid, body, pos, now) {
    const account = readWallet(uid);
    const existing = byId.get(body.id, uid);
    if (existing) return receipt(account, existing, now);
    const c = active.get(uid);
    if (!c || c.id !== body.id) return fail('本次抛竿已失效，请再抛一杆');
    if (!onSite(pos, c.spotId, c.bayNo)) return fail('已离开钓位，无法称重', 403);
    const fight = replayFight(c, body.proof, now - c.start);
    if (!fight) return fail('未完成控竿挑战，本杆不计成绩', 422);
    if (c.spotId === CLUB_ID && !(stock(c.day).find(r => r.id === c.fishId)?.left >= c.units)) {
      return fail('该鱼种今日余量不足，本杆不扣票');
    }
    const { profile } = account;
    const f = profile.fishing ||= {};
    if (c.spotId === CLUB_ID && !c.vip) {
      if (!(f.pass?.remainingCasts > 0)) return fail('剩余钓次不足');
      f.pass.remainingCasts--;
    }
    if (c.baitId) {
      const gear = profile.fishingGear;
      if (!(gear?.baits?.[c.baitId] > 0)) return fail('窝料已用完，请重新抛竿');
      if (--gear.baits[c.baitId] === 0) gear.activeBaitId = '';
    }
    Object.assign(profile, readCollection(profile));
    f.catalog ||= {};
    f.bestWeightById ||= {};
    const id = c.fishId;
    const item = CATALOG_BY_ID.get(id);
    const previous = Number(f.bestWeightById[id]) || 0;
    const count = Math.max(0, Math.trunc(f.catalog[id]?.count ?? f.catalog[id]) || 0);
    f.catalog[id] = count + 1;
    f.totalCaught = (Number(f.totalCaught) || 0) + 1;
    f.bestWeightById[id] = Math.max(previous, c.weightKg);
    const price = quote(c, fight.score);
    insert.run(c.id, c.day, uid, c.spotId, id, c.units, fight.score, price, now);
    const rev = writeWallet(account, now, { mergeable: false });
    submitScore(uid, { board: 'fishing', score: c.weightKg,
      meta: { fishId: id, fishName: item.name, rarity: item.rarity, spotName: SPOT_NAMES[c.spotId],
        weightKg: c.weightKg, totalCaught: f.totalCaught, speciesCount: Object.keys(f.catalog).length } }, now);
    active.delete(uid);
    rolls.delete(uid);
    const held = seated.get(uid);
    if (held) held.last = now;
    return { ...receipt(account, byId.get(c.id, uid), now), saveRevision: rev,
      isNewEntry: !count, isRecordWeight: c.weightKg > previous };
  }
  function choose(uid, body, now) {
    const row = byId.get(body.id, uid);
    const { action } = body;
    if (!row || !['sell', 'keep', 'release'].includes(action)) return fail('无效渔获或操作', 400);
    const account = readWallet(uid);
    if (row.action) return receipt(account, row, now);
    const { profile } = account;
    let paid = 0, inAquarium = false;
    if (action === 'sell') {
      paid = result(row, uid, now).offer;
      if (!paid) return fail('回收额度用完或渔获已过零点，请收藏或放流');
      if (!account.isAuthor) profile.coins = account.currentCoins + paid;
    } else if (action === 'keep') {
      Object.assign(profile, readCollection(profile));
      const kept = retainFish(profile, { id: row.fish, catchId: row.id, weightKg: row.units / 100 });
      if (!kept.ok) return fail(kept.error);
      inAquarium = kept.inAquarium;
    }
    decide.run(action, paid, row.id, uid);
    const rev = action === 'release' ? account.existingSave?.saveRevision :
      writeWallet(account, now, { mergeable: action === 'sell' });
    return { ...receipt(account, byId.get(row.id, uid), now), saveRevision: rev, inAquarium };
  }
  function move(uid, body, now) {
    const account = readWallet(uid);
    if (!account) return fail('登录已过期', 401);
    const { profile } = account;
    Object.assign(profile, readCollection(profile));
    const moved = moveSpecimen(profile, body.id, body.destination, body.swapId);
    const saveRevision = moved.ok ? writeWallet(account, now, { mergeable: false }) : account.existingSave?.saveRevision;
    // 网络超时后重试同一操作也不会再次移动。带回最新两份清单，供旧页面直接校准。
    return { ...moved, status: moved.ok ? 200 : 409, collection: true, coins: profile.coins, saveRevision,
      ...readCollection(profile) };
  }
  function request(uid, action, body = {}, { pos, env = {}, now = Date.now() } = {}) {
    purge(now);
    if (action === 'state') return { ok: true, report: report(uid, now) };
    if (!uid) return fail('请先登录', 401);
    if (getOpsConfig('feature_flags')?.fishing === false && action !== 'cancel') return fail('垂钓正在维护', 403);
    if (action === 'cast') return begin(uid, body, pos, env, now);
    if (typeof body?.id !== 'string' || body.id.length > 80) return fail('缺少抛竿编号', 400);
    if (action === 'cancel') {
      if (active.get(uid)?.id === body.id) active.delete(uid);
      if (body.staySeated !== true && seated.get(uid)?.id === body.id) seated.delete(uid);
      return { ok: true };
    }
    if (action === 'buy') return runInTransaction(() => buy(uid, body, now));
    if (action === 'move') return runInTransaction(() => move(uid, body, now));
    if (action === 'land') return runInTransaction(() => land(uid, body, pos, now));
    if (action === 'choose') return runInTransaction(() => choose(uid, body, now));
    return fail('未知垂钓操作', 400);
  }
  return { request, updateSeat, leaveSeat };
}
