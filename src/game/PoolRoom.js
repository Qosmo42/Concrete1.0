import {
  newPoolGame,
  poolStroke,
  rollPool,
  resolvePool,
  planPoolStroke,
  poolTimeout,
  POOL_TURN_MS,
  POOL_WINDUP,
} from './PoolRules.js';
import { validStake, MATCH_VERSION } from './TableRules.js';

// One state machine per table. The server injects account and ledger functions.
// Offline practice has neither a ticket service nor a way to create stakes.
export function createPoolRoom(table, notify, services = {}) {
  const coach = { nick: '阿凯 · 陪练' };
  const waitingMs = 120000;
  let seats = [],
    game = null,
    epoch = 0,
    starter = 0,
    rolling = null;
  let until = 0,
    nextBot = 0,
    notice = '',
    timeouts = [0, 0];
  let quote = null,
    match = null,
    settling = null,
    result = null,
    lastSeats = [];
  const after = new Set();
  const has = (c) => seats.includes(c);
  const active = () => !!game && game.winner < 0;
  const uid = (c) => c?.userId || '';
  const token = (c) => uid(c) || c?.id || c;
  const seatOf = (c) => seats.findIndex((p) => p === c || (uid(c) && uid(c) === uid(p)));
  const ready = (now) => !table.hall || seats.every((p) => p === coach || services.admitted?.(p, now));

  function snapshot(now) {
    const deadline = quote ? quote.until : active() && !rolling ? until : 0;
    return {
      t: 'pool',
      table: table.id,
      epoch,
      game,
      notice,
      result,
      names: seats.map((c) => c.nick),
      practice: has(coach),
      offlineSeats: seats.map((c) => !!c.offline),
      after: seats.map((p) => after.has(token(p))),
      timeouts: [...timeouts],
      wager: match?.stake || 0,
      settling: !!settling,
      quote: quote && { id: quote.id, stake: quote.stake, confirmed: [...quote.confirmed] },
      remaining: Math.max(0, deadline - now),
      deadline,
      serverNowMs: now,
      motion: rolling
        ? {
            shot: rolling.shot,
            elapsed: Math.max(0, now - rolling.start),
            duration: rolling.duration,
          }
        : null,
    };
  }
  function broadcast(now) {
    notify(snapshot(now), seats);
  }
  function reset(now, message = '') {
    game = result = rolling = quote = settling = null;
    lastSeats = [];
    after.clear();
    timeouts = [0, 0];
    starter = nextBot = 0;
    until = seats.length ? now + waitingMs : 0;
    notice = message;
    epoch++;
  }
  function countdown(now) {
    until = now + POOL_TURN_MS;
    nextBot = seats[game.turn] === coach ? now + 1400 : 0;
  }
  function complete(next, reason, now, leaving = null) {
    const winner = next.winner;
    const stake = match?.stake || 0;
    if (match) {
      // Freeze the outcome on a transient database failure. A reconnect or
      // another timeout must never replace the winner while the hold is open.
      if (services.close(match, winner, reason, now) === false) {
        settling = { next, reason, leaving, retryAt: now + 1000 };
        rolling = null;
        until = nextBot = 0;
        notice = '正在核对结算，请稍候';
        return;
      }
      settling = match = null;
    }
    lastSeats = seats.map(token);
    result = { names: seats.map((p) => p.nick), winner, stake, reason, practice: has(coach) };
    game = next;
    notice = '';
    rolling = null;
    nextBot = 0;
    seats = seats.filter((p) => token(p) !== leaving && !p.offline && !after.has(token(p)));
    if (seats.length === 1 && seats[0] === coach) seats = [];
    after.clear();
    until = now + 30000;
  }
  function endByLoss(who, reason, now) {
    // A player cannot change an already-decided final stroke by exiting during playback.
    if (rolling && rolling.after.winner >= 0)
      complete(rolling.after, rolling.after.last.foul ? '黑八犯规' : '黑八落袋', now, token(seats[who]));
    else complete({ ...game, winner: 1 - who }, reason, now, token(seats[who]));
  }
  function drop(c, now) {
    if (!has(c)) return;
    if (settling) return detach(c, now);
    if (active() && !has(coach)) {
      endByLoss(seats.indexOf(c), '主动认输', now);
    } else {
      seats = seats.filter((p) => p !== c && p !== coach);
      if (!result || !seats.length) reset(now, seats.length ? '对方已离桌' : '');
      else {
        quote = null;
        until = now + 30000;
      }
    }
    broadcast(now);
  }
  function detach(c, now) {
    if (!has(c)) return;
    if (!active() || has(coach)) return drop(c, now);
    // Keep no reference to an expired socket or a connection changing identity.
    seats[seats.indexOf(c)] = { userId: uid(c), id: c.id, nick: c.nick, offline: true };
    broadcast(now);
  }
  function resume(c, now) {
    const i = seatOf(c);
    if (i < 0 || !seats[i].offline || !uid(c)) return false;
    seats[i] = c;
    broadcast(now);
    return true;
  }
  function begin(now, payment) {
    if (game && seats.length === 2 && !has(coach)) starter = 1 - starter;
    quote = result = null;
    lastSeats = [];
    match = payment || null;
    game = newPoolGame(starter);
    after.clear();
    timeouts = [0, 0];
    notice = '';
    epoch++;
    countdown(now);
  }
  function propose(req, now) {
    if (active()) return '球局已经开始';
    if (quote) return '请先确认或取消当前金额';
    const stake = req.wager ?? 0;
    if (!validStake(stake, true)) return '金额不在可选范围内';
    if (!ready(now)) return '双方通票都需在有效期内才能开新局';
    if (req.practice) {
      if (stake) return '陪练只开放友谊局';
      if (seats.length === 1) seats.push(coach);
      if (!has(coach)) return '朋友已加入，可以双人开局';
    }
    if (seats.length !== 2) return '等朋友在桌边加入';
    if (stake) {
      if (has(coach) || !services.quote || req.matchVersion !== MATCH_VERSION || req.epoch !== epoch)
        return '请两位已登录玩家重新确认';
      const offer = services.quote(seats, stake);
      if (!offer.ok) return offer.error;
      quote = { id: offer.id, stake, until: now + POOL_TURN_MS, confirmed: [false, false] };
      notice = '';
    } else begin(now);
    return '';
  }
  function confirm(c, req, now) {
    if (!quote || req.proposalId !== quote.id || req.epoch !== epoch) return '这次确认已失效';
    if (req.cancel) {
      quote = null;
      notice = '已取消，未预留柳币';
      return '';
    }
    if (req.matchVersion !== MATCH_VERSION || req.wager !== quote.stake) return '金额已变化，请重新确认';
    quote.confirmed[seats.indexOf(c)] = true;
    if (quote.confirmed.every(Boolean)) {
      // Check the pass and all balances again at the point of commitment.
      const payment = ready(now) ? services.open(quote, seats, now) : { error: '通票已到期，未预留柳币' };
      if (payment.ok) begin(now, payment);
      else {
        notice = payment.error || '开局失败，未预留柳币';
        quote = null;
      }
    }
    return '';
  }

  function strike(req, now) {
    const shot = poolStroke(game, req);
    if (!shot) return '请把白球放在台内空位，并检查力度';
    const roll = rollPool(game.balls, shot);
    timeouts[game.turn] = 0;
    rolling = { start: now, shot, duration: roll.duration + POOL_WINDUP, after: resolvePool(game, roll) };
    until = nextBot = 0;
    return '';
  }
  function receive(c, req, now) {
    tick(now);
    if (settling) return notice;
    let reason = '';
    if (req.op === 'sit') {
      if (resume(c, now)) return '';
      if (seatOf(c) >= 0 || seats.length >= 2 || active()) return 'watch';
      if (table.hall && !services.admitted?.(c, now)) return '上桌需要有效通票，可免费观战';
      seats.push(c);
      reset(now);
    } else if (!has(c)) return '请先加入这张球桌';
    else if (req.op === 'start') reason = propose(req, now);
    else if (req.op === 'confirm') reason = confirm(c, req, now);
    else if (req.op === 'after') {
      if (!active() || req.epoch !== epoch) return '球局已更新';
      if (req.value === true) after.add(token(c));
      else after.delete(token(c));
    } else if (req.op === 'stroke') {
      if (!active() || req.epoch !== epoch || req.shots !== game.shots) return '球局已更新';
      if (rolling) return '等球停稳再打';
      if (seats[game.turn] !== c) return '还没轮到你';
      reason = strike(req, now);
    } else return '无效的球房操作';
    if (!reason) broadcast(now);
    return reason;
  }

  function tick(now) {
    if (!seats.length) return;
    let changed = false;
    // Carry elapsed wall time through delayed server ticks, including a reconnect
    // on the exact deadline. The clock only starts once the balls are at rest.
    for (let k = 0; k < 8; k++) {
      if (settling) {
        if (now < settling.retryAt) break;
        complete(settling.next, settling.reason, now, settling.leaving);
      } else if (quote && now >= quote.until) {
        quote = null;
        notice = '确认超时，未预留柳币';
      } else if (rolling && now >= rolling.start + rolling.duration) {
        const end = rolling.start + rolling.duration,
          next = rolling.after;
        if (next.winner >= 0) complete(next, next.last.foul ? '黑八犯规' : '黑八落袋', end);
        else {
          rolling = null;
          game = next;
          countdown(end);
        }
      } else if (nextBot && now >= nextBot) {
        const p = planPoolStroke(game);
        p.angle += (Math.random() - 0.5) * 0.032;
        strike(p, nextBot);
      } else if (!quote && until && now >= until) {
        if (!active()) {
          seats = [];
          reset(now, '等候已结束，可以重新加入');
        } else {
          const turn = game.turn;
          if (++timeouts[turn] >= 2) endByLoss(turn, '连续两次超时', until);
          else {
            game = poolTimeout(game);
            countdown(until);
          }
        }
      } else break;
      changed = true;
    }
    if (changed) broadcast(now);
  }
  function abort(now) {
    if (match && services.close(match, settling?.next.winner ?? -1, settling?.reason || '对局中止', now) === false)
      return;
    const paid = !!settling;
    match = null;
    seats = [];
    reset(now, paid ? '球房维护，本局已结算' : '球房维护，已退回本局预留');
    broadcast(now);
  }
  return {
    table,
    has,
    seat: (c) => seats.indexOf(c),
    resultSeat: (c) => lastSeats.indexOf(token(c)),
    occupied: () => !!seats.length,
    active,
    seatOf,
    snapshot,
    receive,
    drop,
    detach,
    resume,
    tick,
    abort,
  };
}
