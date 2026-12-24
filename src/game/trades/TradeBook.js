import { activeRush, newIncident, rushNotice, EVENT_LENGTH, BY_STOP, PEOPLE, ROLES, SPECIALS, REQUESTS, SECOND_CHANCES, CROWD_M, near } from './TradeCatalog.js';

export const SKILLS = {
  delivery: '保温箱 · 保温多 18 秒',
  ride: '减震垫 · 颠簸损耗减少三成',
  stall: '熟客冰柜 · 每箱多备 1 份畅销款',
};
export const MASTER_AT = 3;
export const GROUP_BONUS = 32;
export const SECOND_TIP = 8;
export const GOOD_ORDERS = 3;
export const SHOP_PLANS = Object.freeze([
  { label: '街坊价', note: '等候 15 秒，消耗 2 份备货。', ttl: 15, units: 2, tip: 1, extra: 0, interval: 1 },
  { label: '薄利快卖', note: '客流加快，小费打七折，每单只消耗 1 份备货。', ttl: 15, units: 1, tip: 0.7, extra: -3, interval: 0.69 },
  { label: '招牌定制', note: '等候 9 秒，消耗 3 份备货，选对再加 ¥12。', ttl: 9, units: 3, tip: 1, extra: 12, interval: 1.05 },
]);
export const bit = role => 1 << ROLES.indexOf(role);
const whole = (n, max = 1e9) => Math.max(0, Math.min(max, Math.trunc(Number(n)) || 0));
const time = n => whole(n, Number.MAX_SAFE_INTEGER);
const amounts = o => Object.fromEntries(ROLES.map(k => [k, whole(o?.[k])]));
const personIndex = n => Number.isInteger(n) && PEOPLE[n] ? n : -1;

// 本机试玩和云端使用相同的有限字段。实名账号的账本由服务端独立签发，普通玩家存档不能写入。
export function readBook(raw) {
  const src = raw || {};
  const friends = PEOPLE.map((_, i) => {
    const r = src.friends?.[i];
    const usual = {};
    for (const vid of Object.keys(SPECIALS)) {
      const pick = r?.usual?.[vid];
      if ([0, 1, 2].includes(pick)) usual[vid] = pick;
    }
    return {
      usual, lastShop: typeof r?.lastShop === 'string' && Object.hasOwn(usual, r.lastShop) ? r.lastShop : '',
      miss: typeof r?.miss === 'string' && Object.hasOwn(SECOND_CHANCES, r.miss) ? r.miss : '',
      visits: whole(r?.visits), group: r?.group === true, mask: whole(r?.mask, 7), stars: whole(r?.stars, 5),
      last: ROLES.includes(r?.last) ? r.last : '', stop: Object.hasOwn(BY_STOP, r?.stop) ? r.stop : '',
    };
  });
  const packs = {};
  for (const vid of Object.keys(SPECIALS)) {
    const p = src.packs?.[vid];
    packs[vid] = { mix: whole(p?.mix, 3), plan: whole(p?.plan, 2), stock: [0, 1, 2].map(i => whole(p?.stock?.[i], 5)) };
  }
  const group = src.group;
  const valid = group && Object.hasOwn(BY_STOP, group.from) && Object.hasOwn(SPECIALS, group.vehicle) &&
    personIndex(group.via) >= 0 && personIndex(group.to) >= 0 && group.to !== group.via && [0, 1, 2].includes(group.slot);
  return {
    group: valid ? { from: group.from, via: group.via, to: group.to, vehicle: group.vehicle, slot: group.slot } : null,
    praise: whole(src.praise, GOOD_ORDERS - 1), groups: whole(src.groups),
    friends, packs, counts: amounts(src.counts), earned: amounts(src.earned),
    last: personIndex(src.last), regular: personIndex(src.regular), referral: personIndex(src.referral),
    invited: friends[personIndex(src.invited)]?.visits ? src.invited : -1,
    streak: whole(src.streak), best: whole(src.best), lastAt: time(src.lastAt), lastServe: time(src.lastServe),
    shifts: whole(src.shifts), shiftUntil: time(src.shiftUntil),
    city: whole(src.city), points: whole(src.points), claimed: src.claimed === true, rallies: whole(src.rallies),
  };
}

// 本机试玩没有联机服帮忙记本场总分。只恢复数字和枚举，所有文案与地点重新从目录生成。
export function readPreview(raw, event = raw?.event) {
  const book = readBook(raw);
  if (!Number.isSafeInteger(event?.id) || event.id <= 0 || !Number.isSafeInteger(event.id * EVENT_LENGTH)) return book;
  const scene = newIncident(event.id * EVENT_LENGTH, { weatherId: event.weather });
  if (scene.id === book.city) {
    scene.counts = amounts(event.counts);
    scene.points = book.points;
    scene.people = book.points > 0 ? 1 : 0;
  }
  const rush = event.rush;
  if (ROLES.includes(rush?.role)) {
    scene.rush = rushNotice(rush.role, Math.min(scene.endsAt, time(rush.until)), rush.weather);
  }
  book.event = scene;
  return book;
}

// 跑一趟就可帮厨一班。第一班免费，试用不解锁车库、购车目标或改装。
export const shiftsLeft = b => Math.max(0, 1 + b.counts.delivery + b.counts.ride - b.shifts);
export const skilled = (b, role) => b.counts[role] >= MASTER_AT;
export function nextRole(friend) {
  if (friend.miss) return SECOND_CHANCES[friend.miss].role;
  const first = friend.last === 'ride' ? 'stall' : 'ride';
  if (!(friend.mask & bit(first))) return first;
  return ROLES.find(k => !(friend.mask & bit(k))) || '';
}
export const streakNow = (b, now) => now - b.lastAt < 180000 ? b.streak : 0;

export function customerFor(book, role, variant = 0) {
  const { counts, friends, last } = book;
  if (!variant && book.invited >= 0) return book.invited;
  if (!variant && role === 'ride' && last >= 0 && friends[last].group) return last;
  const first = role === 'stall' ? book.regular : book.referral;
  if (!variant && first >= 0 && (role === 'stall' || !(friends[first].mask & bit(role)))) return first;
  if (!variant && last >= 0 && !(friends[last].mask & bit(role))) return last;
  let next = (counts[role] + (variant === 2 ? 3 : variant)) % PEOPLE.length;
  // 留住约好的街坊，其余派单让团购收货人和散客错开。
  const reserved = role === 'delivery' ? book.group?.to : -1;
  const firstPick = variant ? customerFor(book, role, 0) : -1;
  const secondPick = variant === 2 ? customerFor(book, role, 1) : -1;
  while (next === firstPick || next === secondPick || next === reserved) next = (next + 1) % PEOPLE.length;
  return next;
}

export function nextPack(book, vehicle, trend) {
  const p = book.packs[vehicle];
  if (p.stock.some(Boolean)) return p.stock.slice();
  const next = p.mix ? [1, 1, 1] : [2, 2, 2];
  if (p.mix) next[p.mix - 1] += 3;
  if (skilled(book, 'stall')) next[trend]++;
  return next;
}

export function stallOrder(book, event, vehicle, pos) {
  if (!Object.hasOwn(SPECIALS, vehicle)) return null;
  const index = customerFor(book, 'stall');
  const who = PEOPLE[index];
  const busy = near(pos, BY_STOP[event.stop], CROWD_M);
  const trend = busy ? event.trend : (event.id + 1) % 3;
  const friend = book.friends[index];
  const regular = friend.visits > 0;
  const turn = book.counts.stall;
  const usual = friend.usual[vehicle];
  const wanted = usual ?? (regular || turn % 3 === 0 ? who.taste : trend);
  const stock = nextPack(book, vehicle, trend);
  const names = SPECIALS[vehicle];
  const remark = friend.miss === 'taste' ? '这次别拿错啦。' : usual != null ? '还是老样子。' :
    book.invited === index || book.regular === index ? '约好了来捧场。' : '';
  const plan = SHOP_PLANS[book.packs[vehicle].plan];
  const extra = 9 + plan.extra + (regular ? 4 : 0) + (wanted === trend ? 4 : 0);
  return { index, turn, stock, plan, names, wanted, extra, trend, busy, regular,
    request: remark + REQUESTS[vehicle][wanted], customerName: who.name };
}

export function cityReward(book, event) {
  return book.city === event.id && !book.claimed && book.points > 0 && event.points >= event.goal
    ? 30 + Math.min(5, book.points) * 5 : 0;
}

function finalRole(event) {
  const missing = ROLES.filter(k => !event.counts[k]);
  return missing.length === 1 ? missing[0] : null;
}

// 同一位召集人对每个玩家单独招呼。广播达标不等于路过的人也能直接领钱。
export function hostAdvice(book, event, now) {
  const closing = finalRole(event);
  const role = closing || activeRush(event, now)?.role || event.priority;
  const gift = cityReward(book, event);
  if (gift) return { role, label: '查看谢礼 ¥' + gift, line: '辛苦啦，来领 ¥' + gift + '！' };
  if (closing) {
    const job = { delivery: '送餐', ride: '接客', stall: '摆摊' }[closing];
    return { role, label: job + '接力 +¥22', line: '就差' + job + '了，接最后一棒吗？' };
  }
  if (event.points >= event.goal) {
    const claimed = book.city === event.id && book.claimed;
    return claimed ? { role, label: '继续帮忙', line: '多亏你来帮忙，下次见！' }
      : { role, label: '现场接活', line: '还来得及，帮一单也有谢礼！' };
  }
  const line = { delivery: '这边缺人送餐！', ride: '这边有人等车！', stall: '来摆摊，正缺人呢！' }[role];
  return { role, label: event.title, line };
}

function helpCity(book, event, role) {
  if (book.city !== event.id) {
    book.city = event.id;
    book.points = 0;
    book.claimed = false;
    event.people++;
  }
  const delta = event.priority === role ? 2 : 1;
  book.points += delta;
  event.points += delta;
  event.counts[role]++;
  return delta;
}

// 街坊把摊位推荐给下一位邻居。团购只留一份，换场、收摊和暂时撤单都不清掉。
export function referGroup(book, receipt, from, slot) {
  if (book.group) return;
  book.praise = receipt.match ? book.praise + 1 : 0;
  if (!receipt.match || (!receipt.gift && book.praise < GOOD_ORDERS)) return;
  const via = receipt.index;
  let to = (via + 1) % PEOPLE.length;
  for (let k = 1; k < PEOPLE.length; k++) {
    const i = (via + k) % PEOPLE.length;
    if (!(book.friends[i].mask & bit('delivery'))) { to = i; break; }
  }
  book.praise = 0;
  book.group = { from, via, to, vehicle: receipt.vehicle, slot };
  receipt.referred = true;
}

// 每次记账都产生一张可解释的收据。熟客、接力与活动奖金都有上限。
export function reward(book, event, { role, index, stars, fare, bonus, stop, helps, now, tipLabel, group = false, miss = '', matched = false, vehicle, wanted }) {
  const who = PEOPLE[index];
  const f = book.friends[index];
  const crossed = f.visits > 0 && !(f.mask & bit(role));
  const returning = f.visits > 0;
  const previous = f.mask;
  const mastered = skilled(book, role);
  const rush = helps && activeRush(event, now)?.role === role;
  const relay = helps && finalRole(event) === role;
  const cityPoints = helps ? helpCity(book, event, role) : 0;
  const chain = stars >= 4 ? streakNow(book, now) + 1 : 0;
  book.streak = chain;
  book.best = Math.max(chain, book.best);
  book.lastAt = now;
  book.counts[role]++;
  book.last = index;
  if (book.invited === index) book.invited = -1;
  if (role === 'stall') {
    book.regular = -1;
    book.referral = index;
  } else {
    book.regular = index;
    book.referral = -1;
  }
  f.mask |= bit(role);
  f.last = role;
  f.visits++;
  f.stars = stars;
  f.stop = stop || '';
  f.group = group;
  const recovered = SECOND_CHANCES[f.miss]?.role === role && !miss && stars >= 4 && (role !== 'stall' || matched);
  if (miss) f.miss = miss;
  if (recovered) f.miss = '';
  if (role === 'stall') {
    f.lastShop = matched ? vehicle : '';
    if (matched || miss === 'taste') f.usual[vehicle] = wanted;
  }
  const gift = previous !== 7 && f.mask === 7 ? who.gift : '';
  if (group) {
    book.group = null;
    book.groups++;
  }
  const rows = [
    ['里程', fare], [tipLabel, bonus], ['团购', group && stars >= 4 ? GROUP_BONUS : 0], [crossed ? '跨行回头客' : '熟客', crossed ? 12 : returning ? 4 : 0],
    ['挽回口碑', recovered ? SECOND_TIP : 0], ['连单', Math.min(10, Math.max(0, chain - 1) * 2)], ['赶场', helps ? cityPoints * 6 : 0],
    ['急召', rush ? 18 : 0], ['三行接力', relay ? 22 : 0], ['街坊谢礼', gift ? 38 : 0],
  ].filter(([, coins]) => coins > 0);
  const coins = rows.reduce((sum, row) => sum + row[1], 0);
  book.earned[role] += coins;
  return { role, index, stars, coins, rows, chain, gift, cityPoints, crossed, recovered,
    skill: !mastered && skilled(book, role) ? SKILLS[role] : '',
    reply: stars <= 3 ? '辛苦啦，下次我们再试试。' : role === 'delivery' ? who.thanks :
      role === 'ride' ? who.returnLine : gift || index !== 0 ? who.stallLine : '真香，下次出门能再捎我一程吗？' };
}
