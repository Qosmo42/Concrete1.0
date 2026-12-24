import { BY_STOP, PEOPLE, SHIFT_LENGTH, SPECIALS, near } from './TradeCatalog.js';
import { makeOffer, startRun, addOrder, advanceOrder, nearestStop } from './RoadOrders.js';
import { cityReward, shiftsLeft, stallOrder, reward, referGroup } from './TradeBook.js';

export function parkedStall(pos, vehicle) {
  if (pos.veh || pos.ind || !Object.hasOwn(SPECIALS, vehicle)) return null;
  const pv = pos.pv?.find(p => p[0] === vehicle && (p[5] & 4));
  if (!pv) return null;
  const stall = { x: pv[1], y: pv[2], z: pv[3], face: Math.atan2(pos.x - pv[1], pos.z - pv[3]) };
  return near(pos, stall, 18) ? stall : null;
}

export function expireTrade(state, now) {
  if (state.run && now >= state.run.expires) state.run = null;
  if (state.queue && now >= state.queue.expires) state.queue = null;
}

function serve(state, input, pos, now) {
  const { book, event, queue } = state;
  if (!queue || input.turn !== book.counts.stall || queue.turn !== input.turn) return { error: '这位客人已离开' };
  const { vehicle, order } = queue;
  const spot = parkedStall(pos, vehicle);
  if (!spot || !near(spot, queue.spot, 3)) return { error: '请回原摊位招呼客人' };
  if (now - book.lastServe < 5500) return { error: '上一单还在打包' };
  const slot = input.slot;
  if (![-1, 0, 1, 2].includes(slot)) return { error: '请选择配料' };
  const prep = book.packs[vehicle];
  prep.stock = order.stock.slice();
  const special = slot >= 0;
  if (special && !prep.stock[slot]) return { error: '这款已经卖完，点普通款可以清余料' };
  const match = special && slot === order.wanted;
  if (special) prep.stock[slot]--;
  else if (!prep.stock[order.wanted]) {
    // 偏爱款售罄时，普通款清一份存量最多的余料，避免剩下一种难卖的配料卡住下一箱。
    const spare = prep.stock.indexOf(Math.max(...prep.stock));
    if (prep.stock[spare]) prep.stock[spare]--;
  }
  book.lastServe = now;
  state.queue = null;
  const receipt = reward(book, event, { role: 'stall', index: order.index, stars: match ? 5 : special ? 3 : 4,
    fare: 0, bonus: match ? order.extra : 0, tipLabel: '合口味', stop: order.busy ? queue.stop : '',
    helps: order.busy && queue.city === event.id, now, matched: match, vehicle, wanted: order.wanted, miss: special && !match ? 'taste' : '' });
  receipt.match = match;
  receipt.vehicle = vehicle;
  referGroup(book, receipt, nearestStop(spot).id, slot);
  if (receipt.recovered) receipt.reply = '对咯！' + order.names[slot] + '，这回我记住你家了。';
  else if (match && vehicle !== 'nightvan' && !receipt.gift) receipt.reply = order.names[slot] + '，就是我想要的！下次还来找你。';
  else if (special && !match) receipt.reply = '下回想试试' + order.names[order.wanted] + '。';
  else if (!special && !order.stock[order.wanted]) receipt.reply = '普通款也行，下次帮我留一份' + order.names[order.wanted] + '。';
  return { receipt };
}

// 服务端与单机试玩共用的纯玩法状态机。只允许对自己正在进行的订单执行下一步。
export function tradeAction(state, input, pos, { now, weather = '', makeId, stallEnabled = true }) {
  expireTrade(state, now);
  const { book, event, run } = state;
  if (input.op === 'sync') return {};
  if (input.op === 'claim') {
    const coins = cityReward(book, event);
    if (!coins || input.city !== event.id) return { error: '本场暂无可领取的谢礼' };
    book.claimed = true;
    book.rallies++;
    return { grant: coins };
  }
  if (input.op === 'invite') {
    if (run || state.queue) return { error: '先把眼前这单做完吧' };
    const index = input.index;
    if (index !== -1 && (!Number.isInteger(index) || !book.friends[index]?.visits)) {
      return { error: '先认识这位街坊，才能约下一单' };
    }
    book.invited = index;
    return { packed: true, invited: index };
  }
  if (input.op === 'dismiss') {
    state.queue = null;
    return {};
  }
  if (input.op === 'cancel') {
    if (!run || run.id !== input.id) return { error: '这趟已结束' };
    state.run = null;
    return { cancelled: true };
  }
  if (pos.ind || pos.riding || pos.wc || !Number.isFinite(pos.x)) return { error: '先回到街上，再来接活' };
  if (input.op === 'accept') {
    if (run) return { error: '手上还有一趟，先完成或撤单' };
    if (input.city !== event.id) return { error: '刚换了场，看看新订单吧' };
    const offer = makeOffer(book, event, weather, input.from, input.role, input.variant);
    if (!offer) return { error: '没有这张订单' };
    if (input.role === 'ride' && pos.occupied) return { error: '副驾有同伴，等空车再来' };
    state.queue = null;
    state.run = startRun(offer, now, makeId());
    return { accepted: true };
  }
  if (input.op === 'stack') return addOrder(run, input, pos, now, event);
  if (input.op === 'step') {
    if (!run || input.id !== run.id || input.stage !== run.stage) return { error: '订单已更新' };
    return advanceOrder(state, pos, now);
  }

  if (!stallEnabled) return { error: '摆摊正在维护' };
  if (input.op === 'shift') {
    if (run) return { error: '先完成手上的订单' };
    if (book.shiftUntil <= now) {
      if (shiftsLeft(book) < 1) return { error: '跑一单就能再帮一班' };
      book.shifts++;
      book.shiftUntil = now + SHIFT_LENGTH;
    }
    return { shift: true };
  }
  if (input.op === 'price' && Object.hasOwn(SPECIALS, input.vehicle) && [0, 1, 2].includes(input.plan)) {
    book.packs[input.vehicle].plan = input.plan;
    return { packed: true };
  }
  if (input.op === 'pack' && Object.hasOwn(SPECIALS, input.vehicle) && [0, 1, 2, 3].includes(input.mix)) {
    book.packs[input.vehicle].mix = input.mix;
    return { packed: true };
  }
  if (run) return { error: '手上还有一趟，先送完再招呼熟客' };
  if (input.op === 'queue') {
    if (state.queue) return { error: '上一位街坊还在等餐' };
    const vehicle = input.vehicle;
    const spot = parkedStall(pos, vehicle);
    if (!spot) return { error: '请停好车，在车旁展开摊位' };
    const order = stallOrder(book, event, vehicle, spot);
    state.queue = { order, turn: order.turn, spot, city: event.id, stop: event.stop, vehicle, expires: now + order.plan.ttl * 1000 + 2500 };
    return { queued: true };
  }
  if (input.op === 'serve') return serve(state, input, pos, now);
  return { error: '不支持的操作' };
}

// 公开的只有表演所需的角色和站点。私人的账本、车费和街坊往来不会发给路人。
export function publicActor({ run, queue }) {
  if (queue) return { index: queue.order.index, stall: queue.spot, vehicle: queue.vehicle, until: queue.expires };
  if (!run || run.interrupted) return null;
  const leg = run.legs[Math.max(0, run.stage)];
  // 仅公开行进方向，候客在车头前方的路沿招手，不公开目的地或账单。
  const forward = Math.sign(BY_STOP[leg.to].x - BY_STOP[run.from].x);
  if (run.role === 'delivery' && run.stage < 0) {
    // 到店有一位当地摊主出来递餐。接单人若是本人，换另一位帮忙。
    const index = run.group?.via ?? [5, 2, 3].find(i => !run.legs.some(l => l.index === i));
    return { index, kitchen: true, forward, place: run.from, until: run.expires };
  }
  if (!PEOPLE[leg.index]) return null;
  if (run.role === 'ride' && run.stage >= 0) return { index: leg.index, aboard: run.vehicle, until: run.expires };
  const place = run.stage < 0 ? run.from : leg.to;
  return BY_STOP[place] ? { index: leg.index, place, forward, pickup: run.stage < 0, until: run.expires } : null;
}
