import { newIncident, incidentRush, greetingFor, hostFor, PEOPLE } from './TradeCatalog.js';
import { hostAdvice, readBook } from './TradeBook.js';
import { tradeAction, expireTrade, publicActor } from './TradeActions.js';
import { sampleDrive } from './RoadOrders.js';

export function createTradeSession({ multiplayer: net, progressStore, authClient, npcSystem, player, remotePlayers,
  pose, weather, stallEnabled, onChange }) {
  const cast = new Map();
  const peers = new Map();
  const pending = new Map();
  const now = () => net.getServerNowMs();
  const user = () => authClient.getUser()?.id || '';
  let seq = 0, nextLocalMeter = 0, nextCheck = 0;
  let uid, local, state;

  function reset() {
    uid = user();
    local = !uid || progressStore.isCloudSaveBlockedByUnlockAll();
    pending.clear();
    peers.clear();
    cast.clear();
    const { event: saved, ...book } = uid ? readBook() : progressStore.getTradePreview();
    const current = newIncident(now(), { weatherId: weather() });
    state = {
      event: saved?.id === current.id ? saved : current,
      book,
      run: null, queue: null, ready: local, local,
    };
  }
  reset();

  function syncCast() {
    const host = cast.get('event');
    const saved = cast.get('self');
    cast.clear();
    const own = publicActor(state);
    if (own) {
      const unchanged = saved && saved.index === own.index && saved.place === own.place &&
        saved.aboard === own.aboard && saved.until === own.until && saved.vehicle === own.vehicle;
      cast.set('self', unchanged ? saved : own);
    }
    for (const [id, actor] of peers) cast.set(id, actor);
    if (state.ready) {
      const e = state.event;
      cast.set('event', host && host.until === e.endsAt ? host : { index: hostFor(e), place: e.stop, until: e.endsAt });
    }
  }
  syncCast();
  function customerLine(id, actor) {
    const who = PEOPLE[actor.index].name;
    if (id === 'event') return who + ' · ' + hostAdvice(state.book, state.event, now()).line;
    if (id !== 'self') return '';
    const { run, book } = state;
    if (actor.kitchen) return who + ' · ' + (run?.group ? '六份都齐啦！' : run?.legs.length > 1 ? '两份都打包好了！' : '餐好了，趁热送！');
    if (actor.stall) return who + ' · ' + (state.queue?.order.regular ? '说好了来捧场！' : '老板，来一份！');
    if (run?.role === 'ride') return who + ' · ' + (book.friends[actor.index].last === 'delivery' ? '咦，又是你呀！' : '师傅，我在这儿！');
    return who + ' · ' + (book.friends[actor.index].visits ? '又见面啦！' : '这边，辛苦啦！');
  }
  npcSystem.bindTradeCustomers({
    line: customerLine,
    greet: id => greetingFor(state.book, id),
    cast: () => cast,
    seat: (id, vid) => id === 'self' ? player.getLocalVehicleSeatWorldTransform(vid, 1)
      : remotePlayers.getPeerVehicleSeatWorldTransform(id, vid, 1),
  });

  function changed(result) {
    syncCast();
    onChange(state, result);
  }

  function receive(msg) {
    if (local || msg.uid !== user() || msg.uid !== uid) return;
    const ticket = pending.get(msg.seq);
    pending.delete(msg.seq);
    if (msg.book) {
      if (!progressStore.applyTradeResult(msg)) return;
      Object.assign(state, { book: readBook(msg.book), event: msg.event, run: msg.run, queue: msg.queue, ready: true });
    }
    changed({ ...msg, op: ticket?.op, context: ticket?.context });
  }

  function currentPose() {
    const p = pose();
    return { ...p, pv: p.pv.map(v => [v.id, v.x, v.y, v.z, v.yaw, v.pf]) };
  }

  function request(op, fields = {}, context) {
    if (user() !== uid) return false;
    for (const item of pending.values()) if (item.op === op) return false;
    const input = { op, seq: ++seq, ...fields };
    if (local) {
      const t = now();
      const result = tradeAction(state, input, currentPose(), {
        now: t, weather: weather(), makeId: () => 'local-' + seq, stallEnabled: stallEnabled(),
      });
      if (!uid && (result.receipt || result.packed || result.shift || result.grant)) {
        progressStore.applyTradeResult({ ...result, uid, book: state.book, event: state.event });
      }
      changed({ ...result, op, context });
      return !result.error;
    }
    if (net.isConnected() && (state.ready || op === 'sync')) {
      if (['step', 'queue', 'accept', 'serve', 'stack'].includes(op)) net.sendMoveState(pose(), true);
      if (net.sendTrade(input)) {
        pending.set(seq, { op, time: now(), context });
        return true;
      }
    }
    if (op !== 'sync') onChange(state, { op, context, error: '正在连接派单台，连上后再试一次' });
    return false;
  }

  const off = [
    net.on('welcome', () => {
      if (uid !== user() || !local) {
        reset();
        changed({ reset: true });
      }
      if (!local) request('sync');
    }),
    net.on('status', () => {
      if (net.isConnected()) return;
      peers.clear();
      if (!local) {
        state.ready = false;
        if (uid === user()) {
          for (const item of pending.values()) {
            if (item.op === 'serve') onChange(state, { ...item, error: '派单台已断开，重连后对账' });
          }
        }
        pending.clear();
        state.run = state.queue = null;
        changed({ reset: true });
      } else syncCast();
    }),
    authClient.onAuthChange(() => {
      if (uid === user()) return;
      reset();
      changed({ reset: true });
    }),
    net.on('trade_state', receive),
    net.on('trade_city', msg => {
      if (local || !msg.event || msg.event.id < state.event.id) return;
      const previous = state.event;
      state.event = msg.event;
      if (previous.id !== state.event.id) syncCast();
      onChange(state, { city: true, previous });
    }),
    net.on('trade_meter', msg => {
      if (local || !state.run || state.run.id !== msg.id) return;
      if (msg.interrupted) {
        state.run.interrupted = true;
        changed({ interrupted: true });
      } else if (msg.stage === state.run.stage) {
        state.run.condition = msg.condition;
        state.run.viewed = msg.viewed;
        state.run.lastHit = msg.lastHit || 0;
        state.run.cause = msg.cause;
      }
    }),
    net.on('join', list => {
      for (const peer of list) if (peer.tradeActor) peers.set(peer.id, peer.tradeActor);
      syncCast();
    }),
    net.on('leave', ids => {
      for (const id of ids) peers.delete(id);
      syncCast();
    }),
    net.on('trade_actor', msg => {
      if (msg.actor) peers.set(msg.id, msg.actor);
      else peers.delete(msg.id);
      syncCast();
    }),
  ];

  function tick() {
    const t = now();
    if (local && state.run?.stage >= 0 && t > nextLocalMeter) {
      nextLocalMeter = t + 80;
      const run = state.run;
      if (!run.interrupted) {
        sampleDrive(run, currentPose(), t);
        if (run.interrupted) changed({ interrupted: true });
      }
    }
    if (t < nextCheck) return;
    nextCheck = t + 500;
    for (const [id, actor] of peers) if (actor.until < t) { peers.delete(id); cast.delete(id); }
    if (!local) {
      for (const [id, item] of pending) {
        if (t - item.time < 6000) continue;
        pending.delete(id);
        if (item.op !== 'sync') onChange(state, { ...item, error: '确认超时，正在重新对账' });
        request('sync');
      }
      return;
    }
    const { run, queue, event } = state;
    expireTrade(state, t);
    if (run !== state.run || queue !== state.queue) changed({ expired: !!run });
    if (event.endsAt <= t) {
      state.event = newIncident(t, { weatherId: weather() });
      syncCast();
      onChange(state, { city: true, previous: event });
    } else if (!event.rush) {
      const rush = incidentRush(event, t, weather());
      if (rush) {
        state.event = { ...event, rush };
        if (!uid) progressStore.applyTradeResult({ uid, book: state.book, event: state.event });
        onChange(state, { city: true, previous: event });
      }
    }
  }

  return { now, request, tick, state: () => state, pending: () => pending.size > 0,
    dispose() {
      for (const fn of off) if (typeof fn === 'function') fn();
      npcSystem.bindTradeCustomers(null);
      pending.clear();
    },
  };
}
