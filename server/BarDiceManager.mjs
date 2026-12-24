import crypto from 'node:crypto';
import {
  BAR_DICE_NPCS,
  BAR_DICE_NPC_MAP,
  DICE_TAUNT_PRESETS,
  evaluateLiarDiceCount,
  isValidDiceBid,
  computeNpcDiceAction,
} from '../src/game/BarCocktailCatalog.js';

import { MATCH_VERSION, TABLE_TURN_MS, diceBidHint, validStake } from '../src/game/TableRules.js';
import { allFriends, tableStakesEnabled } from './TableLedger.mjs';

// A public view never carries a player's wallet or unrevealed dice. Only the
// server deals hands, advances deadlines and settles a pair of real players.

import { DICE_TABLE_SPECS as TABLE_DEFS } from '../src/map/landmarks/luobozhou-sunset-bar/ClubTables.js';

const LOSER_DRUNK_PENALTY = 32;
const NPC_TURN_DELAY_MS = 1250;
const CONFIRM_TIMEOUT_MS = TABLE_TURN_MS;

function rollFiveDice() {
  const out = [];
  for (let i = 0; i < 5; i++) {
    out.push(crypto.randomInt(1, 7));
  }
  out.sort((a, b) => a - b);
  return out;
}

export function createBarDiceManager({
  store,
  getMultiplayer = null,
  moderator = null,
  resolvePlayerIdentity = null,
  applyDrunkDelta = null,
  getLiveDrunkLevel = null,
  clock = Date.now,
} = {}) {
  const paidEnabled = tableStakesEnabled();
  const tables = new Map();

  for (let i = 0; i < TABLE_DEFS.length; i++) {
    const def = TABLE_DEFS[i];
    tables.set(def.id, {
      id: def.id,
      name: def.name,
      phase: 'lobby', // 'lobby' | 'playing' | 'reveal'
      round: 0,
      wager: 0,
      pot: 0,
      paidRoundId: '',
      offline: new Set(),
      turnId: 0,
      openingSkips: 0,
      proposalTimer: null,
      proposal: null,
      notice: '',
      seats: [null, null, null, null],
      turnSeatIndex: 0,
      currentBid: null,
      zhaiMode: false,
      history: [],
      lastResult: null,
      updatedAt: clock(),
      turnTimer: null,
    });
  }

  function mp() {
    return typeof getMultiplayer === 'function' ? getMultiplayer() : null;
  }

  function clearTurnTimer(table) {
    table.turnDeadline = 0;
    if (table.turnTimer) {
      clearTimeout(table.turnTimer);
      table.turnTimer = null;
    }
  }

  function getTable(tableId) {
    const key = String(tableId || 'dice_table_1').trim();
    return tables.get(key);
  }

  function getSeatedIndices(table) {
    const out = [];
    for (let i = 0; i < 4; i++) {
      if (table.seats[i]) out.push(i);
    }
    return out;
  }

  function getTotalDice(table) {
    let cnt = 0;
    for (let i = 0; i < 4; i++) {
      if (table.seats[i]) cnt += 5;
    }
    return Math.max(10, cnt);
  }

  function findPlayerSeat(table, userId) {
    const uid = String(userId || '').trim();
    if (!uid) return -1;
    for (let i = 0; i < 4; i++) {
      const s = table.seats[i];
      if (s && !s.isNpc && s.userId === uid) return i;
    }
    return -1;
  }

  function transferSeat(uid, newTable) {
    for (const t of tables.values()) {
      if (t === newTable) continue;
      const idx = findPlayerSeat(t, uid);
      if (idx < 0) continue;
      if (t.phase === 'playing') return false;
      vacateSeatInternal(t, idx);
    }
    return true;
  }

  const humansAt = (table) => table.seats.filter((s) => s && !s.isNpc).map((s) => s.userId);
  const touch = (t) => { t.updatedAt = Math.max(clock(), t.updatedAt + 1); };

  function serializeTableForViewer(table, viewerUserId = '') {
    const uid = String(viewerUserId || '').trim();
    const isRevealed = table.phase === 'reveal';
    const mySeatIndex = uid ? findPlayerSeat(table, uid) : -1;

    const seats = table.seats.map((s, idx) => {
      if (!s) return null;
      const canSeeDice = isRevealed || (!s.isNpc && uid && s.userId === uid);
      const drunk = !s.isNpc && typeof getLiveDrunkLevel === 'function'
        ? getLiveDrunkLevel(s.userId)
        : Math.max(0, Math.min(100, Number(s.drunkLevel) || 0));
      return {
        seatIndex: idx,
        isNpc: Boolean(s.isNpc),
        npcId: s.npcId || null,
        userId: s.userId || null,
        clientId: s.clientId || null,
        nick: s.nick,
        title: s.title || '',
        accentColor: s.accentColor || '#ccf73a',
        drunkLevel: Number(drunk.toFixed(1)),
        lastBanter: s.lastBanter || '',
        lastBid: s.lastBid ? { ...s.lastBid } : null,
        lastActionText: s.lastActionText || '',
        offline: table.offline.has(s.userId),
        leaveAfter: Boolean(s.leaveAfter),
        left: Boolean(s.left),
        shakenCount: s.shakenCount || 0,
        dice: canSeeDice ? (Array.isArray(s.dice) ? s.dice.slice() : []) : null,
      };
    });

    const recentBids = table.history.slice(-5).map((h) => ({
      seatIndex: h.seatIndex,
      nick: h.nick,
      count: h.count,
      face: h.face,
      zhai: Boolean(h.zhai),
      ts: h.at,
    }));

    const wallet = {};
    if (mySeatIndex >= 0 && uid) {
      const save = store.getPlayerWallet(uid);
      if (Number.isFinite(save?.coins) && Number.isSafeInteger(save.saveRevision)) {
        wallet.myCoins = Math.max(0, Math.round(save.coins));
        wallet.mySaveRevision = save.saveRevision;
      }
    }
    const proposal = table.proposal;
    return {
      id: table.id,
      name: table.name,
      phase: table.phase,
      round: table.round,
      paidEnabled,
      wager: table.wager,
      pot: table.pot,
      totalDice: getTotalDice(table),
      turnSeatIndex: table.turnSeatIndex,
      currentBid: table.currentBid ? { ...table.currentBid } : null,
      hasAnyBid: Boolean(table.currentBid && table.currentBid.count > 0),
      recentBids,
      zhaiMode: Boolean(table.zhaiMode),
      // Bids are strictly increasing. Keep every public call for the seated
      // players; the public AOI feed only needs recent activity.
      history: mySeatIndex >= 0 ? table.history.slice() : table.history.slice(-10),
      turnRemainingMs: table.turnDeadline ? Math.max(0, table.turnDeadline - clock()) : 0,
      lastResult: table.lastResult ? { ...table.lastResult } : null,
      seats,
      mySeatIndex,
      ...wallet,
      proposal: proposal && mySeatIndex >= 0 ? {
        id: proposal.id,
        wager: proposal.wager,
        initiatorId: proposal.initiatorId,
        confirmedIds: [...proposal.confirmed],
        expiresAt: proposal.expiresAt,
        remaining: Math.max(0, proposal.expiresAt - clock()),
      } : null,
      turnId: table.turnId,
      friendsOnly: mySeatIndex >= 0 && allFriends(store, humansAt(table)),
      settling: Boolean(table.settling),
      notice: table.notice,
      humanCount: table.seats.filter((s) => s && !s.isNpc).length,
      seatedCount: table.seats.filter(Boolean).length,
      updatedAt: table.updatedAt,
    };
  }

  function listTableSummaries() {
    const out = [];
    for (const t of tables.values()) {
      out.push({
        id: t.id,
        name: t.name,
        phase: t.phase,
        paidEnabled,
        wager: t.wager,
        pot: t.pot,
        humanCount: t.seats.filter((s) => s && !s.isNpc).length,
        seatedCount: t.seats.filter(Boolean).length,
        round: t.round,
      });
    }
    return out;
  }

  function broadcastTableUpdate(table) {
    const serverMp = mp();
    if (!serverMp) return;
    const now = clock();
    // 为每位在座真人玩家发送其专属可见己方手牌的快照
    const seatedUserIds = new Set();
    for (let i = 0; i < 4; i++) {
      const s = table.seats[i];
      if (s && !s.isNpc && s.userId) {
        seatedUserIds.add(s.userId);
        try {
          serverMp.sendSystemToUser?.(s.userId, {
            t: 'bar_dice_update',
            tableId: table.id,
            table: serializeTableForViewer(table, s.userId),
            serverNowMs: now,
          });
        } catch {}
      }
    }
    // 其他旁观者广播脱敏公共快照（暗骰全部置 null）
    try {
      serverMp.broadcastSystem?.(
        {
          // 旧版客户端会把公共消息中的空余额转成 0。单独的消息类型让旧版本也安全忽略。
          t: 'bar_dice_public',
          tableId: table.id,
          table: serializeTableForViewer(table, ''),
          serverNowMs: now,
        },
        { filter: (c) => !c.userId || !seatedUserIds.has(c.userId) }
      );
    } catch {}
  }

  function broadcastTableFx(table, fxPayload) {
    try {
      mp()?.broadcastSystem?.({
        t: 'bar_dice_fx',
        tableId: table.id,
        ...fxPayload,
        serverNowMs: clock(),
      });
    } catch {}
  }

  function advanceTurnSeat(table, fromIdx) {
    for (let step = 1; step <= 4; step++) {
      const next = (fromIdx + step) % 4;
      if (table.seats[next]) return next;
    }
    return fromIdx;
  }

  function scheduleNextTurn(table, now = clock()) {
    clearTurnTimer(table);
    if (table.phase !== 'playing') return;
    const seat = table.seats[table.turnSeatIndex];
    const delay = seat.isNpc ? NPC_TURN_DELAY_MS : TABLE_TURN_MS;
    table.turnId++;
    table.turnDeadline = now + delay;
    armTimer(table);
  }

  function armTimer(table) {
    clearTimeout(table.turnTimer);
    const when = table.turnDeadline;
    table.turnTimer = setTimeout(() => {
      if (!when || table.turnDeadline !== when || table.phase !== 'playing') return;
      if (clock() < when) return armTimer(table);
      expireTurn(table, clock());
    }, Math.max(1, when - clock())).unref();
  }

  function expireTurn(table, now) {
    if (table.phase !== 'playing' || !table.turnDeadline || now < table.turnDeadline) return false;
    const idx = table.turnSeatIndex;
    const seat = table.seats[idx];
    clearTurnTimer(table);
    if (seat.isNpc) {
      runNpcTurn(table);
    } else if (table.currentBid) {
      resolveChallenge(table, idx, now, 'timeout');
    } else if (++table.openingSkips >= getSeatedIndices(table).length) {
      // No bid to open. Never place a made-up bid on a person's behalf.
      abortRound(table, '本轮没人开叫，已散局' + (table.paidRoundId ? '并原额退回' : ''), now);
    } else {
      seat.lastActionText = '超时跳过';
      table.notice = `${seat.nick} 未开叫，顺延下一位`;
      table.turnSeatIndex = advanceTurnSeat(table, idx);
      touch(table);
      scheduleNextTurn(table, now);
      broadcastTableUpdate(table);
    }
    return true;
  }

  function applyBidInternal(table, seatIdx, bid, lineText = '', now = clock()) {
    const seat = table.seats[seatIdx];
    if (!seat) return;
    const effectiveZhai = bid.zhai;
    const cleanBid = {
      seatIndex: seatIdx,
      nick: seat.nick,
      count: Math.floor(Number(bid.count)),
      face: Math.floor(Number(bid.face)),
      zhai: effectiveZhai,
    };
    table.notice = '';
    table.currentBid = cleanBid;
    table.zhaiMode = effectiveZhai;
    table.history.push({ ...cleanBid, at: now });
    seat.lastBid = {
      count: cleanBid.count,
      face: cleanBid.face,
      zhai: cleanBid.zhai,
      round: table.round,
    };
    seat.lastActionText = `叫了 ${cleanBid.count} 个 ${cleanBid.face}${cleanBid.zhai ? '（斋）' : ''}`;
    if (lineText) {
      seat.lastBanter = String(lineText).slice(0, 42);
    }
    table.turnSeatIndex = advanceTurnSeat(table, seatIdx);
    table.updatedAt = Math.max(now, table.updatedAt + 1);

    broadcastTableFx(table, {
      fx: 'bid',
      seatIndex: seatIdx,
      nick: seat.nick,
      bid: cleanBid,
      line: seat.lastBanter,
    });
    scheduleNextTurn(table, now);
    broadcastTableUpdate(table);
  }

  function resolveChallenge(table, challengerSeatIdx, now = clock(), reason = 'open') {
    clearTurnTimer(table);
    const bid = table.currentBid;
    if (!bid) return null;
    const challenger = table.seats[challengerSeatIdx];
    const bidder = table.seats[bid.seatIndex];
    if (!challenger || !bidder) return null;

    const allSeatDice = table.seats.map((s) => (s && Array.isArray(s.dice) ? s.dice.slice() : []));
    const effectiveZhai = bid.zhai;
    const actualCount = evaluateLiarDiceCount(allSeatDice, bid.face, effectiveZhai);

    // 若实际颗数 < 叫点数 -> 抓包成功，叫点者输！否则开反了，开盅者输！
    const catchSucceeded = actualCount < bid.count;
    const loserSeatIndex = catchSucceeded ? bid.seatIndex : challengerSeatIdx;
    const winnerSeatIndex = catchSucceeded ? challengerSeatIdx : bid.seatIndex;
    const loser = table.seats[loserSeatIndex];
    const winner = table.seats[winnerSeatIndex];
    challenger.lastActionText = '开他！';

    const seatBreakdown = [];
    for (let i = 0; i < 4; i++) {
      const s = table.seats[i];
      if (!s) continue;
      const diceArr = Array.isArray(s.dice) ? s.dice.slice() : [];
      const matchCount = evaluateLiarDiceCount(diceArr, bid.face, effectiveZhai);
      seatBreakdown.push({
        seatIndex: i,
        nick: s.nick,
        isNpc: Boolean(s.isNpc),
        dice: diceArr,
        matchCount,
        isLoser: i === loserSeatIndex,
        isWinner: i === winnerSeatIndex,
      });
    }

    let potPaid = 0;
    if (table.paidRoundId) {
      try {
        const payment = store.tables.close(table.paidRoundId, { winnerId: winner.userId, loserId: loser.userId, reason, now });
        if (!payment.ok) throw new Error(payment.error);
        potPaid = payment.stake * 2;
        table.paidRoundId = '';
        table.pot = 0;
      } catch (err) {
        console.error('[BarDice] 结算重试', err.message);
        retrySettlement(table, () => resolveChallenge(table, challengerSeatIdx, clock(), reason));
        return null;
      }
    }

    // 输家强制一口闷蓝焰 B-52（+32 醉酒度）
    let loserDrunkAfter = 0;
    let loserBlackout = false;
    if (!loser.isNpc && loser.userId && typeof applyDrunkDelta === 'function') {
      loserDrunkAfter = applyDrunkDelta(loser.userId, LOSER_DRUNK_PENALTY, now);
      loserBlackout = loserDrunkAfter >= 100;
    } else {
      loser.drunkLevel = Math.min(100, (Number(loser.drunkLevel) || 0) + LOSER_DRUNK_PENALTY);
      loserDrunkAfter = loser.drunkLevel;
    }

    // 生成地道酒吧揭盖评语与 NPC 性格台词
    let reactionLine = catchSucceeded
      ? `抓包成功！全场仅 ${actualCount} 个 ${bid.face}（${effectiveZhai ? '斋' : '飞'}），${loser.nick} 罚一口闷蓝焰 B-52！`
      : `开反啦！全场足足 ${actualCount} 个 ${bid.face}（${effectiveZhai ? '斋' : '飞'}），${loser.nick} 罚一口闷蓝焰 B-52！`;

    if (loser.isNpc && loser.npcId && BAR_DICE_NPC_MAP[loser.npcId]) {
      const npc = BAR_DICE_NPC_MAP[loser.npcId];
      loser.lastBanter = npc.loseLines[Math.floor(Math.random() * npc.loseLines.length)];
    }
    if (winner.isNpc && winner.npcId && BAR_DICE_NPC_MAP[winner.npcId]) {
      const npc = BAR_DICE_NPC_MAP[winner.npcId];
      winner.lastBanter = npc.winLines[Math.floor(Math.random() * npc.winLines.length)];
    }

    table.phase = 'reveal';
    table.notice = reason === 'timeout' ? `${challenger.nick} 超时自动开盅` : '';
    table.turnSeatIndex = loserSeatIndex;
    table.updatedAt = Math.max(now, table.updatedAt + 1);
    table.lastResult = {
      round: table.round,
      bidderSeatIndex: bid.seatIndex,
      bidderNick: bidder.nick,
      challengerSeatIndex: challengerSeatIdx,
      challengerNick: challenger.nick,
      bid: { ...bid },
      actualCount,
      effectiveZhai,
      catchSucceeded,
      verdictTitle: catchSucceeded ? '抓包成功！' : '开反了！',
      loserSeatIndex,
      loserUserId: loser.userId || null,
      loserNick: loser.nick,
      loserIsHuman: !loser.isNpc,
      loserDrunkPenalty: LOSER_DRUNK_PENALTY,
      loserDrunkAfter,
      loserBlackout,
      winnerSeatIndex,
      winnerUserId: winner.userId || null,
      winnerNick: winner.nick,
      reason,
      stake: table.wager,
      potPaid,
      reactionLine,
      allSeatDice,
      seatBreakdown,
    };

    broadcastTableFx(table, {
      fx: 'reveal',
      result: table.lastResult,
    });
    broadcastTableUpdate(table);
    const result = table.lastResult;
    releaseDeparted(table);
    return result;
  }

  function runNpcTurn(table) {
    if (table.phase !== 'playing') return;
    const seatIdx = table.turnSeatIndex;
    const seat = table.seats[seatIdx];
    if (!seat || !seat.isNpc) return;

    const decision = computeNpcDiceAction({
      npcId: seat.npcId || 'alin',
      ownDice: seat.dice,
      totalDice: getTotalDice(table),
      currentBid: table.currentBid,
      zhaiMode: table.zhaiMode,
    });

    if (decision.action === 'challenge' && table.currentBid) {
      seat.lastBanter = decision.line || '开他！';
      resolveChallenge(table, seatIdx, clock());
      return;
    }

    if (decision.action === 'bid' && decision.bid && isValidDiceBid(table.currentBid, decision.bid, getTotalDice(table))) {
      applyBidInternal(table, seatIdx, decision.bid, decision.line || '', clock());
      return;
    }

    // 兜底：若无可加注则直接开盅
    if (table.currentBid) {
      resolveChallenge(table, seatIdx, clock());
    }
  }

  function clearProposal(table, notice = '') {
    clearTimeout(table.proposalTimer);
    table.proposalTimer = null;
    table.proposal = null;
    table.notice = notice;
  }

  function resetToLobby(table, notice = '') {
    clearProposal(table, notice);
    clearTurnTimer(table);
    table.phase = 'lobby';
    table.currentBid = null;
    table.history = [];
    table.lastResult = null;
    table.zhaiMode = false;
    table.turnSeatIndex = 0;
    table.wager = 0;
    table.pot = 0;
    table.paidRoundId = '';
    table.seats = table.seats.map((s) => s && !s.isNpc
      ? { ...s, dice: [], lastBid: null, lastActionText: '已入座', shakenCount: 0 }
      : null);
    table.updatedAt = Math.max(clock(), table.updatedAt + 1);
  }

  function retrySettlement(table, retry) {
    clearTurnTimer(table);
    table.settling = true;
    table.notice = '正在核对结算，请稍候';
    touch(table);
    broadcastTableUpdate(table);
    table.turnTimer = setTimeout(() => {
      table.settling = false;
      retry();
    }, 1000).unref();
  }

  function releaseDeparted(table) {
    const gone = (s) => s && !s.isNpc && (s.leaveAfter || table.offline.has(s.userId));
    if (!table.seats.some(gone)) return;
    table.seats = table.seats.map((s) => gone(s) ? null : s);
    table.offline.clear();
    if (!humansAt(table).length) resetToLobby(table);
    touch(table);
    broadcastTableUpdate(table);
  }

  function abortRound(table, notice, now = clock()) {
    if (table.paidRoundId) {
      try {
        const result = store.tables.close(table.paidRoundId, { refund: true, now });
        if (!result.ok) throw new Error(result.error);
      } catch (err) {
        console.error('[BarDice] 退回未完成', err.message);
        retrySettlement(table, () => abortRound(table, notice));
        return;
      }
    }
    resetToLobby(table, notice);
    broadcastTableUpdate(table);
    releaseDeparted(table);
  }

  function forfeit(table, idx, now) {
    clearTurnTimer(table);
    const loser = table.seats[idx];
    const winIdx = advanceTurnSeat(table, idx);
    const winner = table.seats[winIdx];
    if (table.paidRoundId) {
      try {
        const r = store.tables.close(table.paidRoundId, { winnerId: winner.userId, loserId: loser.userId, reason: 'leave', now });
        if (!r.ok) throw new Error(r.error);
      } catch (err) {
        console.error('[BarDice] 离桌结算重试', err.message);
        return retrySettlement(table, () => forfeit(table, idx, clock()));
      }
    }
    table.phase = 'reveal';
    table.paidRoundId = '';
    table.pot = 0;
    table.notice = `${loser.nick} 认输离桌`;
    table.lastResult = { round: table.round, verdictTitle: '对方认输', reason: 'leave',
      winnerSeatIndex: winIdx, winnerNick: winner.nick, winnerUserId: winner.userId,
      loserSeatIndex: idx, loserNick: loser.nick, loserUserId: loser.userId, stake: table.wager,
      allSeatDice: table.seats.map((s) => s?.dice || []) };
    touch(table);
    broadcastTableUpdate(table);
    releaseDeparted(table);
  }

  function onUserPresence(userId, status) {
    for (const table of tables.values()) {
      const idx = findPlayerSeat(table, userId);
      if (idx < 0) continue;
      if (status === 'online') {
        if (!table.offline.delete(userId)) continue;
      } else if (table.phase !== 'playing') {
        vacateSeatInternal(table, idx);
        continue;
      } else {
        table.offline.add(userId);
      }
      // A TCP reconnect never resets the turn's deadline.
      touch(table);
      broadcastTableUpdate(table);
    }
  }

  function vacateSeatInternal(table, idx) {
    const seat = table.seats[idx];
    if (!seat || table.phase === 'playing') return;
    table.offline.delete(seat.userId);
    if (table.proposal) clearProposal(table, '席位已变动，未扣款');
    table.seats[idx] = null;
    if (!humansAt(table).length) resetToLobby(table);
    touch(table);
    broadcastTableUpdate(table);
  }

  // ---------------- 公共 HTTP 业务接口 ----------------

  function getState(viewer, tableId = 'dice_table_1') {
    const uid = viewer?.id ? String(viewer.id).trim() : '';
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };
    expireTurn(table, clock());
    return {
      ok: true,
      tables: listTableSummaries(),
      table: serializeTableForViewer(table, uid),
      tauntPresets: DICE_TAUNT_PRESETS,
      serverNowMs: clock(),
    };
  }

  function joinTable(viewer, { tableId = 'dice_table_1' } = {}, now = clock()) {
    if (!viewer || !viewer.id) return { ok: false, status: 401, error: '请先登录账号再入座骰盅桌' };
    const ident = resolvePlayerIdentity ? resolvePlayerIdentity(viewer) : { userId: viewer.id, clientId: null, nick: viewer.username || '柳州酒友' };
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };

    expireTurn(table, now);
    let seatIdx = findPlayerSeat(table, ident.userId);
    if (seatIdx < 0) {
      if (table.phase === 'playing') {
        return {
          ok: false, status: 409, spectating: true, table: serializeTableForViewer(table),
          error: '牌局进行中，请等本局开盅再入座',
        };
      }
      // A second human should see the host across the felt, even after a rematch.
      const humans = table.seats.map((s, i) => (s && !s.isNpc ? i : -1)).filter((i) => i >= 0);
      const priority = [0, 1, 2, 3];
      if (humans.length === 1) {
        const opposite = (humans[0] + 2) % 4;
        priority.splice(opposite, 1);
        priority.unshift(opposite);
      }
      for (const i of priority) {
        if (!table.seats[i]) {
          seatIdx = i;
          break;
        }
      }
      if (seatIdx < 0 && table.phase !== 'playing') {
        for (const i of priority) {
          if (table.seats[i]?.isNpc) {
            seatIdx = i;
            break;
          }
        }
      }
      if (seatIdx < 0) {
        return { ok: false, status: 409, spectating: true, table: serializeTableForViewer(table), error: '本桌已满' };
      }
      if (!transferSeat(ident.userId, table)) return { ok: false, status: 409, error: '请先打完当前骰局' };
      if (table.proposal) clearProposal(table, '席位已变动，请重新发起确认');
      if (table.phase === 'reveal') resetToLobby(table);
      table.seats[seatIdx] = {
        isNpc: false,
        npcId: null,
        userId: ident.userId,
        clientId: ident.clientId,
        nick: ident.nick,
        title: '俱乐部酒友',
        accentColor: '#ccf73a',
        drunkLevel: typeof getLiveDrunkLevel === 'function' ? getLiveDrunkLevel(ident.userId, now) : 0,
        lastBanter: '来一把！',
        lastBid: null,
        lastActionText: '已入座',
        shakenCount: 0,
        dice: [],
      };
      table.updatedAt = Math.max(now, table.updatedAt + 1);
      broadcastTableUpdate(table);
    }

    return {
      ok: true,
      mySeatIndex: seatIdx,
      table: serializeTableForViewer(table, ident.userId),
      tables: listTableSummaries(),
    };
  }

  function startRound(viewer, {
    tableId = 'dice_table_1', wager = 0, fillNpcs = true, proposalId = '', cancel = false, matchVersion,
  } = {}, now = clock()) {
    if (!viewer?.id) return { ok: false, status: 401, error: '请先登录账号再开局' };
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };
    if (table.phase === 'playing') return { ok: false, status: 409, error: '请等待本轮开盅结束后再开新局' };
    if (!validStake(wager, true)) return { ok: false, status: 400, error: '请选择有效的对局金额' };
    if (wager > 0 && (!paidEnabled || matchVersion !== MATCH_VERSION)) {
      return { ok: false, status: 403, code: 'DICE_FREE_ONLY', error: '付费局暂未开放，请选择免费局' };
    }
    if (wager > 0 && fillNpcs) return { ok: false, status: 400, error: '含 NPC 的娱乐局只支持免费模式' };
    const uid = viewer.id;
    const safeWager = wager;
    const seated = findPlayerSeat(table, uid) >= 0;
    const proposal = table.proposal;
    if (proposalId || cancel) {
      if (!seated || !proposal || proposal.id !== proposalId || proposal.expiresAt <= now ||
          proposal.wager !== wager || fillNpcs || !proposal.userIds.includes(uid)) {
        return { ok: false, status: 409, error: '本次确认已失效，请核对最新名单及金额' };
      }
      if (cancel) {
        clearProposal(table, '本次确认已取消，未扣款');
        table.updatedAt = Math.max(now, table.updatedAt + 1);
        broadcastTableUpdate(table);
        return getState(viewer, tableId);
      }
    } else if (proposal) {
      return { ok: false, status: 409, error: '本桌正在确认对局金额，请先确认或取消' };
    }
    if (!seated) {
      if (wager > 0) return { ok: false, status: 409, error: '请先入座再发起联机局' };
      const joined = joinTable(viewer, { tableId: table.id }, now);
      if (!joined.ok) return joined;
    }
    if (!validStake(wager) && !allFriends(store, humansAt(table))) {
      if (proposal) {
        clearProposal(table, '好友关系已变动，未扣款');
        touch(table);
        broadcastTableUpdate(table);
      }
      return { ok: false, status: 403, error: '全桌互为好友才可自定义金额' };
    }
    clearTurnTimer(table);

    // 根据 fillNpcs 自动补齐 3 位特色 NPC 到 4 座（单人 1 秒满桌开摇！）
    if (fillNpcs !== false) {
      const usedNpcs = new Set(table.seats.filter((s) => s && s.isNpc).map((s) => s.npcId));
      let npcCursor = 0;
      for (let i = 0; i < 4; i++) {
        if (!table.seats[i]) {
          let npc = null;
          while (npcCursor < BAR_DICE_NPCS.length) {
            const cand = BAR_DICE_NPCS[npcCursor++];
            if (!usedNpcs.has(cand.id)) {
              npc = cand;
              break;
            }
          }
          if (!npc) npc = BAR_DICE_NPCS[i % BAR_DICE_NPCS.length];
          usedNpcs.add(npc.id);
          table.seats[i] = {
            isNpc: true,
            npcId: npc.id,
            userId: null,
            clientId: null,
            nick: npc.name,
            title: npc.title,
            accentColor: npc.accentColor,
            drunkLevel: 12 + i * 8,
            lastBanter: npc.openingLine,
            shakenCount: 1,
            dice: [],
          };
        }
      }
    } else {
      // 纯真玩家模式：清掉 NPC 座位，但至少需要 2 位玩家
      const humans = table.seats.filter((s) => s && !s.isNpc);
      if (humans.length < 2) {
        return { ok: false, status: 400, error: '纯玩家联机局至少需要 2 位玩家入座（或勾选秒补酒友 NPC）' };
      }
      for (let i = 0; i < 4; i++) {
        if (table.seats[i]?.isNpc) table.seats[i] = null;
      }
    }

    let initiatorId = uid;
    let pot = 0;
    if (safeWager > 0) {
      const userIds = table.seats.filter(Boolean).map((seat) => seat.userId);
      if (!proposal) {
        // 发起只展示报价。包括发起人在内，每个人都须对本次的编号、金额和名单显式确认。
        resetToLobby(table);
        const id = crypto.randomUUID();
        table.proposal = { id, wager: safeWager, userIds, initiatorId: uid, confirmed: new Set(), expiresAt: now + CONFIRM_TIMEOUT_MS };
        table.proposalTimer = setTimeout(() => {
          if (table.proposal?.id !== id) return;
          clearProposal(table, '确认已超时，本桌未扣款');
          table.updatedAt = Math.max(clock(), table.updatedAt + 1);
          broadcastTableUpdate(table);
        }, CONFIRM_TIMEOUT_MS).unref();
      } else {
        if (userIds.length !== proposal.userIds.length || userIds.some((id, i) => proposal.userIds[i] !== id)) {
          clearProposal(table, '席位已变动，请重新发起确认');
          broadcastTableUpdate(table);
          return { ok: false, status: 409, error: table.notice };
        }
        proposal.confirmed.add(uid);
      }
      const pending = table.proposal;
      if (pending.confirmed.size < userIds.length) {
        table.updatedAt = Math.max(now, table.updatedAt + 1);
        broadcastTableUpdate(table);
        return { ...getState(viewer, table.id), awaitingConfirmation: true };
      }
      initiatorId = pending.initiatorId;
      let payment;
      try {
        payment = store.tables.open({ id: pending.id, tableId: table.id, kind: 'dice', stake: safeWager, userIds, now });
      } catch (err) {
        console.error('[BarDice] 扣款已回滚', err.message);
        payment = { ok: false, status: 503, error: '开局失败，未扣款，请稍后重试' };
      }
      if (!payment.ok) {
        clearProposal(table, payment.error);
        table.updatedAt = Math.max(now, table.updatedAt + 1);
        broadcastTableUpdate(table);
        return payment;
      }
      table.paidRoundId = pending.id;
      pot = safeWager * userIds.length;
    }
    clearProposal(table);

    // 发秘骰（每座 5×d6），清空上轮叫点状态
    for (let i = 0; i < 4; i++) {
      const s = table.seats[i];
      if (!s) continue;
      s.dice = rollFiveDice();
      s.shakenCount = 1;
      s.lastBid = null;
      s.lastActionText = '摇好了！';
      if (s.isNpc && s.npcId && BAR_DICE_NPC_MAP[s.npcId]) {
        s.lastBanter = BAR_DICE_NPC_MAP[s.npcId].openingLine;
      } else {
        s.lastBanter = '摇好了，放马过来！';
      }
    }

    const callerSeat = findPlayerSeat(table, initiatorId);
    table.phase = 'playing';
    table.round += 1;
    table.openingSkips = 0;
    table.wager = safeWager;
    table.pot = pot;
    table.currentBid = null;
    table.zhaiMode = false;
    table.history = [];
    table.lastResult = null;
    // 首局/新局默认由发起开局的玩家先叫点，直接掌控节奏！
    table.turnSeatIndex = callerSeat >= 0 ? callerSeat : getSeatedIndices(table)[0] || 0;
    table.updatedAt = Math.max(now, table.updatedAt + 1);

    broadcastTableFx(table, {
      fx: 'shake',
      seatIndex: -1,
      allSeats: true,
      round: table.round,
    });
    scheduleNextTurn(table, now);
    broadcastTableUpdate(table);

    return {
      ok: true,
      table: serializeTableForViewer(table, uid),
      tables: listTableSummaries(),
    };
  }

  function shakeCup() {
    return { ok: false, status: 410, error: '每局只摇一次，手牌已固定' };
  }

  function checkTurn(table, turnId, now) {
    if (expireTurn(table, now) || (turnId !== undefined || table.paidRoundId) && turnId !== table.turnId)
      return { ok: false, status: 409, error: '这一手已经结束，请查看最新叫点' };
    if (table.settling) return { ok: false, status: 409, error: '正在结算' };
    return null;
  }

  function placeBid(viewer, { tableId = 'dice_table_1', count, face, zhai, turnId } = {}, now = clock()) {
    if (!viewer || !viewer.id) return { ok: false, status: 401, error: '请先登录账号' };
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };
    const invalid = checkTurn(table, turnId, now);
    if (invalid) return invalid;
    if (table.phase !== 'playing') return { ok: false, status: 400, error: '当前牌局未在进行中，请先开局！' };
    const seatIdx = findPlayerSeat(table, viewer.id);
    if (seatIdx < 0) return { ok: false, status: 400, error: '你尚未入座该骰桌' };
    if (table.turnSeatIndex !== seatIdx) return { ok: false, status: 400, error: '还没轮到你叫点，请稍候！' };

    const nextBid = { count, face, zhai };
    const totalDice = getTotalDice(table);
    if (!isValidDiceBid(table.currentBid, nextBid, totalDice)) {
      return {
        ok: false,
        status: 400,
        error: diceBidHint(table.currentBid, totalDice),
      };
    }

    const zhaiLabel = nextBid.zhai ? '斋' : '飞';
    applyBidInternal(table, seatIdx, nextBid, `我叫 ${nextBid.count} 个 ${nextBid.face}（${zhaiLabel}）！`, now);

    return {
      ok: true,
      table: serializeTableForViewer(table, viewer.id),
    };
  }

  function challengeBid(viewer, { tableId = 'dice_table_1', turnId } = {}, now = clock()) {
    if (!viewer || !viewer.id) return { ok: false, status: 401, error: '请先登录账号' };
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };
    const invalid = checkTurn(table, turnId, now);
    if (invalid) return invalid;
    if (table.phase !== 'playing') return { ok: false, status: 400, error: '当前没有可开盅的牌局' };
    const seatIdx = findPlayerSeat(table, viewer.id);
    if (seatIdx < 0) return { ok: false, status: 400, error: '你尚未入座该骰桌' };
    if (table.turnSeatIndex !== seatIdx) return { ok: false, status: 400, error: '轮到你行动时才能开他！' };
    if (!table.currentBid) return { ok: false, status: 400, error: '还没有人叫点，请先喊出第一个点数！' };

    const result = resolveChallenge(table, seatIdx, now);
    if (!result) return { ok: false, status: 503, error: '结算尚未完成，请稍后重试' };
    return {
      ok: true,
      result,
      table: serializeTableForViewer(table, viewer.id),
    };
  }

  function sendTaunt(viewer, { tableId = 'dice_table_1', text = '' } = {}, now = clock()) {
    if (!viewer || !viewer.id) return { ok: false, status: 401, error: '请先登录账号' };
    const uRec = store?.getUserById?.(viewer.id);
    if (Number(viewer.mutedUntil) > now || Number(uRec?.mutedUntil) > now) {
      return { ok: false, status: 403, error: '账号当前处于禁言状态，暂不可发送牌桌喊话' };
    }
    if (mp()?.isWorldChatLocked?.()) {
      return { ok: false, status: 403, error: '当前处于全服聊天宵禁管控期，暂不可发送喊话' };
    }
    const table = getTable(tableId);
    if (!table) return { ok: false, status: 404, error: '未找到该骰桌' };
    const seatIdx = findPlayerSeat(table, viewer.id);
    if (seatIdx < 0) return { ok: false, status: 400, error: '请先入座该骰桌' };
    const seat = table.seats[seatIdx];
    let clean = String(text || '').trim().slice(0, 38) || DICE_TAUNT_PRESETS[Math.floor(Math.random() * DICE_TAUNT_PRESETS.length)];
    if (moderator && typeof moderator.checkLocalSync === 'function') {
      const mod = moderator.checkLocalSync(clean, { scene: 'chat', userId: viewer.id });
      if (!mod.ok) {
        return { ok: false, status: 400, error: mod.reason || '喊话内容包含违规敏感词，请文明发言' };
      }
      if (typeof mod.text === 'string' && mod.text.trim()) clean = mod.text.trim().slice(0, 38);
    }
    seat.lastBanter = clean;
    table.updatedAt = Math.max(now, table.updatedAt + 1);

    broadcastTableFx(table, {
      fx: 'taunt',
      seatIndex: seatIdx,
      nick: seat.nick,
      text: clean,
    });
    return { ok: true, text: clean, seatIndex: seatIdx };
  }

  function leaveTable(viewer, { tableId = '', after = false, cancelAfter = false, round } = {}) {
    if (!viewer?.id) return { ok: true };
    const uid = String(viewer.id).trim();
    if (tableId && !getTable(tableId)) return { ok: false, status: 404, error: '未找到该骰桌' };
    for (const t of tableId ? [getTable(tableId)] : tables.values()) {
      expireTurn(t, clock());
      const idx = findPlayerSeat(t, uid);
      if (idx < 0) continue;
      if (t.phase !== 'playing') {
        vacateSeatInternal(t, idx);
        continue;
      }
      if (t.settling || (t.wager && round !== t.round))
        return { ok: false, status: 409, error: '请核对当前对局' };
      const seat = t.seats[idx];
      if (after) {
        seat.leaveAfter = !cancelAfter;
        seat.left = false;
        touch(t);
        broadcastTableUpdate(t);
        return getState(viewer, t.id);
      }
      seat.leaveAfter = true;
      seat.left = true;
      if (getSeatedIndices(t).length === 2) {
        forfeit(t, idx, clock());
      } else if (humansAt(t).length === 1) {
        abortRound(t, '');
      } else {
        // The original hand and last bid still count; no NPC can decide a paid match.
        seat.lastActionText = '离桌 · 超时自动开';
        touch(t);
        broadcastTableUpdate(t);
      }
    }
    const save = store.getPlayerWallet(uid);
    return { ok: true, coins: save?.coins, saveRevision: save?.saveRevision, tables: listTableSummaries() };
  }

  function dispose() {
    for (const table of tables.values()) {
      clearTurnTimer(table);
      clearProposal(table);
      table.offline.clear();
      try {
        if (table.paidRoundId) store.tables.close(table.paidRoundId, { refund: true, reason: 'shutdown' });
      } catch (err) {
        console.error('[BarDice] 关服退款未完成，保留记录供重启恢复', err.message);
      }
    }
    tables.clear();
  }

  return {
    getState,
    onUserPresence,
    listTableSummaries,
    joinTable,
    startRound,
    shakeCup,
    placeBid,
    challengeBid,
    sendTaunt,
    leaveTable,
    dispose,
  };
}

export default createBarDiceManager;
