import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { FISHING_CATALOG } from '../src/game/fishing/FishCatalog.js';
import { FISHING_CLUB_INFO, FREE_PIER_CONFIGS, FREE_PIER_BAY_LX, localToWorldAt } from '../src/game/fishing/FishingPlan.js';
import { fishChallenge, replayFight } from '../src/game/fishing/FishFight.js';
import { CLUB_ID, DAY_SALES, DAY_COINS, fishingDay, stocking, standingHint, sonarTarget, hasFish, remainingLabel } from '../src/game/fishing/Fishery.js';
import { getFish3DThumbCacheKey } from '../src/ui/FishThumbnails.js';
import { checkAquarium } from './lib/checkAquarium.mjs';
import { playFishing } from './lib/playFishing.mjs';

checkAquarium();
const studio = JSON.parse(readFileSync(new URL('../public/data/fish-studio.json', import.meta.url), 'utf8'));
assert.equal(Object.keys(studio).length, 2 * FISHING_CATALOG.length);
for (const item of FISHING_CATALOG) for (const unlocked of [false, true]) {
  const picture = studio[getFish3DThumbCacheKey(item, unlocked)];
  assert.match(picture, /^data:image[/]webp;base64,UklGR/);
  const bytes = Buffer.from(picture.split(',')[1], 'base64');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
}
console.log('PASS 全图鉴已解锁、未解锁两套 3D 缩略图');
const midnight = Date.parse('2026-12-19T00:00:00+08:00');
assert.equal(fishingDay(midnight - 1), '2026-12-18');
assert.equal(fishingDay(midnight), '2026-12-19');
let prev;
for (let i = 0; i < 400; ++i) {
  const day = fishingDay(midnight + i * 86400000);
  const rows = stocking(day);
  assert.deepEqual(rows, stocking(day));
  assert.equal(new Set(rows.map(x => x.id)).size, 6);
  assert.notDeepEqual(rows.map(x => x.id), prev);
  const king = rows.at(-1);
  const signal = sonarTarget({stock:rows},{});
  assert.equal(signal.spotId,CLUB_ID);
  assert.equal(signal.bossId,king.id);
  assert.equal(sonarTarget({stock:rows},{isNight:true,isRaining:true}).bossId,'boss_gold_catfish');
  king.left=0;
  assert.notEqual(sonarTarget({stock:rows},{}).spotId,CLUB_ID);
  prev = rows.map(x => x.id);
}
console.log('PASS 北京时间零点换鱼 · 400 日按品种轮换');
const times = { common: [], rare: [], curio: [], boss: [] };
for (const item of FISHING_CATALOG) {
  const last = { id: item.id, left: Math.round(item.minWeight * 100) };
  assert(hasFish(last));
  assert.notEqual(remainingLabel(last), '已钓完');
  last.left--;
  assert(!hasFish(last));
  assert.equal(remainingLabel(last), '已钓完');
  for (const seed of [1, 9, 19, 100, 52115]) for (const rod of [1, 5]) {
    const c = { seed, waitMs: 400, challenge: fishChallenge(item, item.maxWeight, rod, item.valueCoins) };
    assert.ok(c.challenge.power > fishChallenge(item, item.minWeight, rod, item.valueCoins).power);
    assert.notEqual(playFishing(c, () => 1).state.outcome, 'land');
    assert.notEqual(playFishing(c, () => 0).state.outcome, 'land');
    const { state, proof, elapsedMs } = playFishing(c);
    assert.equal(state.outcome, 'land', item.id + ' / ' + seed + ' / ' + rod);
    assert.equal(replayFight(c, proof, elapsedMs).score, state.score);
    if (['boss', 'rare'].includes(item.rarity)) {
      assert.ok(state.required>0 && state.counters>=state.required);
      assert.notEqual(playFishing(c, s=>['warn','dive','run'].includes(s.state)?0:Number(s.tension < s.centre)).state.outcome,'land');
      assert.equal(replayFight(c,{...proof,moves:proof.moves.map(([t,v])=>[t,v&1])},elapsedMs),null);
    }
    assert.equal(replayFight(c, proof, elapsedMs - 1000), null);
    assert.equal(replayFight(c, { ...proof, hookMs: c.challenge.biteMs }, elapsedMs + 9999), null);
    assert.equal(replayFight(c, { ...proof, moves: [[0, 1], [0, 3]] }, elapsedMs), null);
    times[item.rarity].push(state.tick / 60);
  }
}
const avg = kind => times[kind].reduce((a,b) => a+b) / times[kind].length;
assert.ok(avg('boss') > avg('rare') * 1.6 && avg('rare') > avg('common') * 1.2);
console.log('PASS 30 种渔获 · 300 组鱼竿与鱼性组合 · 持续按键、失线、反压、提前交卷和回放');
const dataDir = mkdtempSync(join(tmpdir(), 'liujiang-fishing-'));
let store;
try {
  store = createSqliteStore({ dataDir });
  const add = id => {
    const r = store.registerUserAtomic({ username: id, usernameKey: id, passwordSalt: 'x', passwordHash: 'z',
      skipInviteCheck: true, referralCodeGenerator: () => 'abc' + id });
    assert.ok(r.ok);
    store.upsertPlayerSave(id, { profile: { name: id, fishing: { pass: { remainingCasts: 32 } } }, trustedServerMutation: true });
    return r.profile.coins;
  };
  const a = 'anglerA', b = 'anglerB';
  const start = add(a);
  add(b);
  let now = midnight - 3600_000;
  const pos = FISHING_CLUB_INFO.bays[2].seatPos;
  const castInput = { spotId: CLUB_ID, bayNo: '03', rodLevel: 5 };
  const request = (who, op, input = {}, where = pos) => store.fishingService.request(who, op, input, { now, pos: where });
  const begin = (who = a) => request(who, 'cast', castInput);
  const choose = (id, action, who = a) => request(who, 'choose', { id, action, price: 999999 });
  const load = (who = a) => store.getPlayerSave(who).progress;
  const land = (cast, who = a) => {
    const { elapsedMs, proof, state } = playFishing(cast);
    assert.equal(state.outcome, 'land');
    const input = { id: cast.id, proof, weightKg: 999, price: 0 };
    assert.equal(request(who, 'land', input).ok, false);
    now += elapsedMs;
    const r = request(who, 'land', input);
    assert.ok(r.ok, r.error);
    assert.deepEqual(request(who, 'land', input).landing, r.landing);
    assert.equal(r.landing.weightKg, cast.weightKg);
    return r;
  };
  assert.equal(request(a, 'cast', castInput, { x: 0, y: 0, z: 0 }).status, 403);
  const aborted = begin().cast;
  assert.ok(request(a,'cancel',{id:aborted.id}).ok);
  assert.deepEqual(request(b,'state').report.occupied,[]);
  const c = begin().cast;
  assert.notEqual(c.id,aborted.id);
  assert.deepEqual([c.fishId,c.units,c.seed],[aborted.fishId,aborted.units,aborted.seed]);
  assert.equal(c.rodLevel, 1);
  assert.equal(begin().cast.id, c.id);
  assert.equal(begin(b).ok, false);
  assert.deepEqual(request(b, 'state').report.occupied, ['03']);
  assert.equal(request(b, 'land', { id: c.id, proof: playFishing(c).proof }).ok, false);
  assert.equal(store.submitLeaderboardScore(a, { board: 'fishing', score: 149 }).status, 403);
  const report = land(c).report;
  const row = report.stock.find(t => t.id === c.fishId);
  assert.equal(row.units - row.left, c.units);
  assert.equal(report.mine.units, c.units);
  assert.equal(begin(b).ok, false,'称重时保留座位');
  store.fishingService.updateSeat(a,undefined,pos.x,pos.z,now);
  store.fishingService.leaveSeat(a,'old-session');
  assert.equal(begin(b).ok,false,'旧连接退出不释放新占位');
  assert.equal(load().fishing.pass.remainingCasts, 31);
  assert.equal(load().fishing.totalCaught, 1);
  assert.equal(choose(c.id, 'sell', b).ok, false);
  store.close();
  store = createSqliteStore({ dataDir });
  assert.deepEqual(request(a, 'state').report.stock, report.stock);
  assert.equal(begin().landing.id, c.id);
  assert.equal(choose(c.id, 'keep').inAquarium, true);
  assert.equal(choose(c.id, 'sell').landing.action, 'keep');
  assert.equal(begin(b).ok,false,'选择完仍然坐着');
  store.fishingService.leaveSeat(a,undefined);
  assert.equal(load().coins, start);
  assert.equal(load().aquariumFish.length, 1);
  // 迟到的旧版客户端既不能整缸覆盖，也不能凭一次上传伪造活鱼和上榜重量。
  const stale = { aquariumFish: [], fishCreel: [{ catchId:'madeup', id: c.fishId, weightKg: 300 }],
    fishing: { bestWeightById: { [c.fishId]: 300 }, totalCaught: 800, pass: {remainingCasts: 1200}, rodLevel: 5 },
    fishingGear: { hasSonar: true, ownedRods: ['rod_bauhinia_legend'], activeRodId: 'rod_bauhinia_legend',
      baits: { bait_golden_tide: 500 }, activeBaitId: 'bait_golden_tide' } };
  assert.ok(store.upsertPlayerSave(a, { profile: stale, baseRevision: store.getPlayerSave(a).saveRevision }).ok);
  assert.equal(load().fishing.totalCaught, 1);
  assert.equal(load().fishing.pass.remainingCasts, 31);
  assert.equal(load().fishing.rodLevel || 1, 1);
  assert.ok(!load().fishingGear?.hasSonar && !load().fishingGear?.activeRodId && !load().fishingGear?.activeBaitId);
  assert.equal(load().aquariumFish[0].catchId, c.id);
  assert.equal(load().fishCreel.length, 0);
  assert.ok(request(a, 'move', { id: c.id, destination:'creel' }).ok);
  assert.equal(request(a, 'move', { id: c.id, destination:'creel' }).ok, false);
  assert.equal(request(b, 'move', { id: c.id, destination:'release' }).ok, false);
  assert.equal(load().fishCreel.length, 1);
  assert.ok(request(a, 'move', { id: c.id, destination:'tank' }).ok);
  const other = begin(b).cast;
  const r2 = land(other, b);
  assert.equal(r2.report.top.length, 2);
  assert.ok(r2.report.top[0].units >= r2.report.top[1].units);
  assert.ok(r2.report.rival && !r2.report.rival.mine && r2.report.rival.place !== r2.report.mine.place);
  assert.ok(standingHint(r2.report).includes('名'));
  assert.ok(store.adminDeleteLeaderboardEntry({ boardId:'fishing_weight',userId:a,periodKey:'*' }).ok);
  assert.equal(request(b,'state').report.top.length,1);
  assert.equal(request(a,'state').report.mine,null);
  store.adminRemoveLeaderboardExclusion({ boardId:'fishing_weight',userId:a,periodKey:'*' });
  assert.equal(request(b,'state').report.top.length,2);
  assert.equal(choose(other.id, 'release', b).ok, true);
  assert.equal(load(b).coins, start);
  assert.equal(begin().ok,false);
  now+=46000;
  assert.equal(request(a,'state').report.occupied.length,0,'没有心跳时自动释放');
  assert.equal(load(b).aquariumFish.length, 0);
  console.log('PASS 多人占位、换号、库存扣减、断线与服务重启、真实单尾榜、收藏与放流');
  let paid = 0;
  for (let i = 0; i <= DAY_SALES; i++) {
    const cast = begin().cast;
    const r = land(cast);
    const sale = choose(cast.id, 'sell');
    if (i === DAY_SALES || paid === DAY_COINS) {
      assert.equal(sale.ok, false);
      assert.equal(choose(cast.id, 'release').ok, true);
      break;
    }
    assert.ok(sale.ok);
    assert.equal(sale.landing.paid, r.landing.offer);
    assert.ok(sale.landing.paid <= DAY_COINS - paid);
    assert.equal(choose(cast.id, 'keep').landing.action, 'sell');
    paid += sale.landing.paid;
    assert.equal(load().coins, start + paid);
    assert.equal(load().aquariumFish.length, 1);
  }
  const exhausted = request(a, 'state').report;
  assert.ok(exhausted.quota.remaining === 0 || exhausted.quota.balance === 0);
  assert.equal(exhausted.top.length, 2);
  const pier = FREE_PIER_CONFIGS[0];
  const wild = localToWorldAt(pier.anchor.x, pier.anchor.z, pier.yaw, FREE_PIER_BAY_LX[2], 9.55, pos.y);
  const freeCast = request(a, 'cast', { spotId: 'dongmen-wild-pier', bayNo: '03' }, wild).cast;
  assert.equal(request(b,'cast',{spotId:pier.id,bayNo:'03'},wild).ok,false);
  assert.deepEqual(request(b,'state').report.occupiedSeats,[pier.id+':03']);
  const played = playFishing(freeCast);
  now += played.elapsedMs;
  const freeResult = request(a, 'land', { id: freeCast.id, proof: played.proof }, wild);
  assert.equal(freeResult.landing.offer, 0);
  now = midnight;
  assert.equal(choose(freeCast.id, 'sell').ok, false);
  if (freeCast.fishId.startsWith('curio_')) {
    assert.equal(choose(freeCast.id, 'keep').ok, false, '打捞的奇物不能当活鱼上缸');
    assert.ok(choose(freeCast.id, 'release').ok);
  } else {
    assert.ok(choose(freeCast.id, 'keep').ok);
  }
  const reset = request(a, 'state').report;
  assert.equal(reset.quota.balance, DAY_COINS);
  assert.equal(reset.quota.remaining, DAY_SALES);
  assert.deepEqual(reset.top, []);
  assert.ok(reset.stock.every(row => row.left === row.units));
  assert.equal(store.getLeaderboard({ board:'fishing_count', period:'all', viewerId:a }).myEntry.score,load().fishing.totalCaught);
  const before = load().coins;
  store.setOpsConfig('economy', { globalCoinMult: 5, byCategory: { fishing: 5 } }, 'fixture');
  let overflow = false;
  for (let k=0; k<4; k++) {
    const high = begin().cast;
    const record = land(high).landing;
    overflow ||= record.price > record.offer;
    if (!record.offer) {
      assert.equal(choose(high.id, 'sell').ok, false);
      assert.ok(choose(high.id, 'release').ok);
      break;
    }
    assert.ok(choose(high.id, 'sell').ok);
  }
  assert(overflow);
  assert.equal(load().coins - before, DAY_COINS);
  assert.equal(request(a, 'state').report.quota.balance, 0);
  assert.ok(request(a, 'state').report.quota.remaining > 0);
  console.log('PASS 全钓点共用限额、重复请求、北京时间跨日与累计尾数');
  store.fishingService.leaveSeat(a, undefined);
  const id = 'testerShop';
  const starting = add(id);
  const buy = (sku, key = sku) => request(id, 'buy', {sku, id: 'shop-ticket-' + key, price: 1, casts: 900});
  assert.equal(buy('single').purchase.charged, 15);
  const dup = buy('single');
  assert.equal(dup.fishing.pass.remainingCasts, 37);
  assert.equal(dup.coins, starting - 15);
  assert.equal(buy('daypass','single').status, 409);
  assert.equal(buy('unknown').status, 400);
  assert.equal(buy('titanium').status, 409);
  assert.equal(buy('rod_bauhinia_legend').status, 402);
  const firstUpgrade = buy('carbon');
  assert.equal(firstUpgrade.fishing.rodLevel,2);
  assert.equal(firstUpgrade.fishingGear.activeRodId,'carbon');
  assert.equal(buy('carbon', 'different').status, 409);
  assert.equal(buy('bait_river_shrimp').fishingGear.baits.bait_river_shrimp, 10);
  const vip = buy('daypass');
  assert.equal(vip.fishing.pass.expiresAt, now + 86400_000);
  assert.equal(vip.coins, starting - 15 - 40 - 260 - 80);
  const rod = begin(id).cast;
  assert.ok(rod.vip);
  assert.equal(rod.rodLevel, 1, '未购入 Lv.5，超范围装备不会提高挑战容错');
  land(rod, id);
  assert.equal(load(id).fishingGear.baits.bait_river_shrimp, 9);
  assert.equal(load(id).fishing.pass.remainingCasts, 37);
  assert.ok(store.upsertPlayerSave(id, { profile: {fishingGear: {...vip.fishingGear, activeBaitId: ''}},
    baseRevision: store.getPlayerSave(id).saveRevision }).ok);
  for (const activeRodId of ['titanium','bamboo','rod_bauhinia_legend']) {
    assert.ok(store.upsertPlayerSave(id,{profile:{fishingGear:{activeRodId}},
      baseRevision:store.getPlayerSave(id).saveRevision}).ok);
    assert.equal(load(id).fishingGear.activeRodId, activeRodId === 'titanium' ? 'carbon' : 'bamboo');
    assert.equal(load(id).fishing.rodLevel,2);
  }
  const replay = buy('single');
  assert.equal(replay.coins, vip.coins);
  assert.equal(replay.fishingGear.activeBaitId, '');
  assert.equal(replay.fishingGear.baits.bait_river_shrimp, 9);
  console.log('PASS 服务端钓具柜台、叠票、日票、按尾扣饵、换装、超时重试与旧档保护');
  // 48 个座位用不同账号同时开竿。先占同一席的一方保留席位，旁人不能接管正在控竿的鱼。
  now = midnight + 86400_000;
  const captain='boatAngler';
  add(captain);
  const deep = {spotId:'yacht-deep-river',bayNo:'深水',rodLevel:1};
  assert.equal(request(captain,'cast',deep,{...pos,watercraftId:'jet_ski'}).status,403);
  for (const watercraftId of ['yaobu_huafang','party_yacht']) {
    const boat = request(captain,'cast',deep,{...pos,watercraftId});
    assert.ok(boat.cast, boat.error);
    assert.ok(request(captain,'cancel',{id:boat.cast.id}).ok);
  }
  const players = Array.from({length:48},(_,i) => 'fishingSeat' + i);
  const seats = FISHING_CLUB_INFO.bays.map(b => ({ spotId:CLUB_ID, bayNo:b.bayNo, pos:b.seatPos }));
  for (const zone of FREE_PIER_CONFIGS) FREE_PIER_BAY_LX.forEach((x,i)=>{
    seats.push({spotId:zone.id, bayNo:'0'+(i+1),
      pos:localToWorldAt(zone.anchor.x,zone.anchor.z,zone.yaw,x,9.55,pos.y)});
  });
  assert.equal(seats.length,48);
  for (const [i,{spotId,bayNo,pos}] of seats.entries()) {
    add(players[i]);
    assert.ok(request(players[i],'cast',{spotId,bayNo},pos).cast);
    assert.equal(request(a,'cast',{spotId,bayNo},pos).ok,false);
  }
  const full = request(a,'state').report;
  assert.equal(new Set(full.occupiedSeats).size,48);
  assert.equal(new Set(full.occupied).size,24);
  assert.equal(full.occupiedSeats.length,48);
  now += 125000;
  assert.equal(request(a,'state').report.occupiedSeats.length,0);
  console.log('PASS 48 人分坐大钓场与公共钓台，逐位互斥和空闲回收');

  // 用隔离库中的等重记录校验前八、圈外追赶、同重同分的先后与奇物过滤。
  const daily = new DatabaseSync(join(dataDir,'liuzhou.db'));
  try {
    const stmt = daily.prepare("INSERT INTO fishing_landings (id,day,uid,spot,fish,units,skill,price,stamp,action) VALUES(?,?,?,'wild-shore',?,?,?,0,?,'release')");
    let n = 0;
    const seed = (uid, units, skill, fish = 'fish_crucian') =>
      stmt.run('sample' + ++n, fishingDay(now), uid, fish, units, skill, now+n);
    for (const [i,who] of players.entries()) seed(who,300-i,75);
    seed(players[44],300,88);
    seed(players[43],300,88);
    seed(players[44],300,66);
    seed(players[42],800,98,'curio_drift_bottle');
    const leaders = request(players[44],'state').report;
    assert.equal(leaders.top.length,8);
    assert.equal(leaders.mine.place,1);
    assert.equal(leaders.mine.skill,88);
    assert.equal(leaders.rival.place,2);
    assert.match(standingHint(leaders),/同重同分/);
    assert.match(standingHint(request(players[0],'state').report),/75 对 88/);
    const last = request(players.at(-1),'state').report;
    assert.equal(last.mine.place,48);
    assert.equal(last.rival.place,47);
    assert.equal(last.rival.units - last.mine.units,1);
    assert.match(standingHint(last),/0\.02 斤/);
    assert.ok(last.top.every(row => !('uid' in row)));
    store.setUserLeaderboardBanned(players[44],true);
    assert.equal(request(players[43],'state').report.mine.place,1);
    console.log('PASS 逐人日榜 · 同重、同分、覆盖旧纪录、前八之外追名次、封榜与恢复');

    // 把测试场钓到只够一尾，覆盖最后一竿预约、撤销以及真正耗尽后的售票和跨天。
    const guest = 'lastTicket';
    const money = add(guest);
    const ticket = sku => request(guest, 'buy', { sku, id: 'last-ticket-' + sku });
    assert.equal(ticket('single').coins, money - 15);
    const batch = request(guest, 'state').report.stock;
    const take = daily.prepare(`INSERT INTO fishing_landings (id,day,uid,spot,fish,units,skill,price,stamp,action)
      VALUES(?,?,?,?,?,?,70,0,?,'release')`);
    daily.exec('BEGIN IMMEDIATE');
    for (const [i,row] of batch.entries()) {
      const item = FISHING_CATALOG.find(t => t.id === row.id);
      let used = row.left - Math.round(item.minWeight * 100) + (i ? 1 : 0);
      const min = Math.round(item.minWeight * 100), max = Math.round(item.maxWeight * 100);
      while (used >= min) {
        const units = used <= max ? used : Math.min(max, used - min);
        assert.ok(units >= min);
        take.run('used-' + (++n), fishingDay(now), a, CLUB_ID, item.id, units, now);
        used -= units;
      }
      assert.equal(used, 0);
    }
    daily.exec('COMMIT');
    assert.equal(request(guest, 'state').report.stock.filter(hasFish).length, 1);
    const cast = begin(a).cast;
    assert.equal(cast.fishId,batch[0].id);
    assert.equal(ticket('daypass').noStock,true);
    assert.equal(load(guest).coins,money-15);
    assert.ok(request(a,'cancel',{id:cast.id}).ok);
    const lastRod = begin(a).cast;
    land(lastRod);
    choose(lastRod.id,'release');
    assert.ok(request(guest,'state').report.stock.every(row=>!hasFish(row)));
    assert.equal(ticket('daypass').noStock,true);
    assert.equal(ticket('single').coins,money-15);
    assert.equal(request(guest,'buy',{sku:'single',id:'another-order-01'}).noStock,true);
    assert.equal(load(guest).fishing.pass.remainingCasts,37);
    assert.equal(load(guest).coins,money-15);
    now += 86400_000;
    assert.equal(ticket('daypass').coins,money-55);
    console.log('PASS 10 克边界 · 末尾预约暂停售票、撤销重抛、钓完拒扣、旧订单重试和次日开票');
  } finally {
    daily.close();
  }
} finally {
  store?.close();
  rmSync(dataDir, { recursive: true, force: true });
}
