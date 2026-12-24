import { assetUrl } from '../../engine/AssetUrl.js';
import { activeRush, hostFor, BY_STOP, STOPS, JOB_NAMES, ROLES, PEOPLE, TRAITS, SPECIALS, SECOND_CHANCES, distance, near, CROWD_M } from '../../game/trades/TradeCatalog.js';
import { SHOP_PLANS, SKILLS, MASTER_AT, GROUP_BONUS, SECOND_TIP, GOOD_ORDERS, cityReward, bit, shiftsLeft, streakNow, nextPack, nextRole } from '../../game/trades/TradeBook.js';
import { cargo, legOf, currentStop, sceneStop, qualityOf, makeOffer, aboveDepot } from '../../game/trades/RoadOrders.js';

const paths = {
  delivery: 'M3 7h10l1 9H2z M6 7V5a2 2 0 0 1 4 0v2 M15 6h3 M16 10h2 M6 11h4',
  ride: 'M3 14v3m14-3v3M2 14h16v-4l-2-2-2-4H6L4 8l-2 2zM4 8h12M5 11h1m8 0h1',
  stall: 'M3 4h14l1 5a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0z M4 11v6h12v-6M6 9l1-5m3 5V4m4 5-1-5',
  friends: 'M8 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6 M2 17a6 6 0 0 1 12 0 M14 4a2.6 2.6 0 0 1 0 5m1 3c2 0 3 3 3 5',
  pin: 'M10 18S3.5 12 3.5 8a6.5 6.5 0 1 1 13 0C16.5 12 10 18 10 18z M10 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4',
  close: 'M5 5l10 10M15 5 5 15',
  arrow: 'M3 10h14m-6-6 6 6-6 6',
  star: 'M10 2l2.5 5 5.5.8-4 4 .9 5.4-4.9-2.6-4.9 2.6.9-5.4-4-4L7.5 7z',
};
export function icon(name) {
  return `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
export function clock(sec) {
  const s = Math.ceil(Math.max(0, sec));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
const money = value => '¥' + value.toLocaleString('zh-CN');
const button = (verb, label, style = 'ghost', disabled = false) =>
  `<button type="button" data-work="${verb}" class="lz-btn lz-btn-${style}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const flag = (label, kind = 'lime') => `<span class="lz-badge lz-badge-${kind}">${label}</span>`;
const progress = (value, target) => `<div class="wo-track"><i style="width:${Math.min(100, 100 * value / target)}%"></i></div>`;
export const TABS = { delivery: '送外卖', ride: '跑网约车', stall: '摆摊', friends: '街坊' };

export function cityCard({ event: e, book, time, run, local }) {
  const site = BY_STOP[e.stop];
  const gift = cityReward(book, e);
  const cover = assetUrl('/public/textures/notebook/' + (e.stop === 'port' || e.stop === 'stage' ? 'port' : 'bay') + '.webp');
  const here = book.city === e.id ? book.points : 0;
  const done = e.points >= e.goal;
  const missing = ROLES.filter(k => !e.counts[k]);
  const rush = activeRush(e, time);
  return `<div class="wo-cover">
      <img alt="" draggable="false" src="${cover}"><b>${icon('pin')}${site.name}</b>
      <span>${done ? '已达成' : '全城突发'}<time data-city-clock>${clock((e.endsAt - time) / 1000)}</time></span>
    </div>
    <div class="wo-citytext">
      <h3>${done ? e.ending : e.title}</h3>
      ${rush ? `<div class="wo-rush"><b>${rush.title}</b><br>${rush.role === 'stall' ? '现场摆摊每份' : TABS[rush.role] + '赶场单'} +¥18 · <time data-rush-clock>${clock((rush.until - time) / 1000)}</time></div>` : ''}
      <p>${done ? '现场仍可接单，帮过忙的街坊都能领一份谢礼。' : e.note + JOB_NAMES[e.priority] + ' 贡献翻倍。'}</p>
      <div class="wo-spaced"><b>${local ? '本机试玩' : '全城 ' + e.people + ' 人'} · 你贡献 ${here}</b><strong>${e.points} / ${e.goal}</strong></div>
      ${progress(e.points, e.goal)}
      <div class="wo-numbers">${ROLES.map(k => `<span>${icon(k)}${TABS[k]} <b>${e.counts[k]}</b></span>`).join('')}</div>
      ${missing.length === 1 ? `<button type="button" data-work="tab-${missing[0]}" class="wo-relay">差一行 · 首单${TABS[missing[0]]} +¥22 ${icon('arrow')}</button>` : ''}
      ${gift ? button('claim', '领街坊谢礼 ' + money(gift), 'primary') :
        button('event', icon('pin') + (run ? '订单进行中' : '导航去现场'), 'ink', !!run)}
      <small>${missing.length > 1 ? '凑齐三行，最后一棒 +¥22。' : !missing.length ? '三行接力已完成。' : ''}${here && book.claimed ? '已领谢礼 · 累计赶场 ' + book.rallies + ' 次' :
        PEOPLE[hostFor(e)].name + '在路边招手。送到、接走、现场出摊都算，达标可领 ¥35–55。'}</small>
    </div>`;
}

function regularTag(memory, role) {
  if (!memory.visits) return '';
  if (SECOND_CHANCES[memory.miss]?.role === role) return flag('挽回口碑 +¥' + SECOND_TIP, 'jade');
  return flag(memory.mask & bit(role) ? '熟客' : '老朋友邀约', 'jade');
}

export function offerList(s, role, from) {
  const start = BY_STOP[from];
  const src = role === 'delivery' ? start.kitchen : start.name;
  const rush = activeRush(s.event, s.time);
  const line = s.book.invited >= 0 || (s.book.last >= 0 && !(s.book.friends[s.book.last].mask & bit(role)));
  const pending = role === 'delivery' && s.book.group;
  const stairs = !s.stall.open && aboveDepot(s.player, from);
  const label = stairs ? '你在风情港上层 · 接单下楼取车' : role === 'delivery' ? '骑两轮车送达 · 取餐后开始计时' :
    '有车用自己的 · 无车免费借五菱';
  return `<div class="wo-pick">
      <label>${icon('pin')}<select aria-label="出发站" data-start>${STOPS.map(p =>
        `<option value="${p.id}" ${p.id === from ? 'selected' : ''}>${p.name} · ${Math.round(distance(p, s.position))} m</option>`).join('')}</select></label>
      ${pending && pending.from !== from ? button('group', '查看熟客团单', 'primary') : `<small>${label}</small>`}
    </div>
    <div class="wo-list">${[0, 1, 2].map(variant => {
      const o = makeOffer(s.book, s.event, s.weather, from, role, variant);
      const leg = o.legs.at(-1), rider = PEOPLE[leg.index];
      const tag = o.group ? '街坊团购' : role === 'delivery' ? variant === 2 ? '顺路双单' : leg.hurry ? '加急' : '热食' : TRAITS[rider.ride].tag;
      const helps = o.legs.some(l => l.helps);
      const goal = role === 'delivery' ? o.legs.map(l => cargo(o, l)).join(' + ') :
        o.via ? BY_STOP[o.via].name + ' 慢行取景' : TRAITS[rider.ride].goal;
      const names = o.legs.map(l => PEOPLE[l.index].name).join('、');
      const action = stairs ? '下楼接单' : s.stall.open ? (o.group ? '收摊送团单' : '收摊接单') :
        variant === 0 && (line || o.invitation) ? '接邀约' : o.group ? '接团单' : '接单';
      const m = o.legs.reduce((v, l) => v + l.length, 0);
      const fare = o.legs.reduce((v, l) => v + l.fare, 0);
      const bonus = o.legs.reduce((v, l) => v + l.bonus, 0);
      return `<article class="lz-card wo-job ${variant === 0 ? 'wo-best' : ''}">
        <div class="wo-job-info">
          <div class="wo-line"><b>${names}</b>${flag(tag, 'gold')}${regularTag(s.book.friends[leg.index], role)}
          ${helps ? flag(rush?.role === role ? '急召 +¥18' : '赶场') : ''}${o.wet ? flag('雨雪补贴', 'jade') : ''}</div>
          <h3>${o.group ? start.name : src} ${icon('arrow')} ${o.legs.map(l => BY_STOP[l.to].name).join(' → ')}</h3>
          ${o.group ? `<p class="wo-story">${PEOPLE[o.group.via].name}牵线，四星送达再加 ¥${GROUP_BONUS}。</p>` : ''}
          ${o.invitation ? `<p class="wo-story">“${o.invitation}”</p>` : ''}
          ${o.story ? `<p class="wo-story">${role === 'delivery' ? '鹿子想去拍江景，送完这碗粉再捎她一程。' : '“是你送的粉呀！下车后带我去你的摊吧。”'}</p>` : ''}
          <p>${goal} · ${m} m · ${o.legs.map(l => l.seconds + ' 秒').join(' + ')}</p>
        </div>
        <div class="wo-pay"><strong>${money(fare)}</strong><small>五星 +${money(bonus)}</small>
        ${button((stairs ? 'stairs-' : 'accept-') + variant, action, variant === 0 || o.group ? 'primary' : 'ink', !s.ready)}</div>
      </article>`;
    }).join('')}</div>`;
}

export function activeOrder({ book, run, time }) {
  const leg = legOf(run), who = PEOPLE[leg.index], q = qualityOf(book, run, time);
  const delivery = run.role === 'delivery';
  const dest = currentStop(run);
  const target = run.stage < 0 ? (delivery ? '到店取餐' : '接乘客上车') : (delivery ? '送到顾客手中' : '送乘客下车');
  return `<article class="lz-card wo-current"><div class="wo-line">${flag(target)}${flag(who.name, 'gold')}${regularTag(book.friends[leg.index], run.role)}</div>
    <h3>${BY_STOP[run.from].name} ${icon('arrow')} ${run.legs.map(l => BY_STOP[l.to].name).join(' → ')}</h3>
    <p>${run.group ? PEOPLE[run.group.via].name + '牵线，给' + who.name + '送' + cargo(run, leg) + '，四星送达再加 ¥' + GROUP_BONUS + '。' : who.name + '说，“' + (delivery ? who.ask : who.trip) + '”'}</p>
    <p>${run.interrupted ? '中途离开了驾驶路线，请撤单后再接。' :
      '沿导航到' + dest.name + '路面，停稳按 F 或点交接。' + (sceneStop(run) ? '途经' + BY_STOP[run.via].name + '，30 km/h 内慢行 2 秒。' : '')}</p>
    <div class="wo-line">
    ${button('resume', '继续导航', 'primary', !!run.interrupted)}
    ${button('vehicle', '回到工作车', 'ghost', !!run.interrupted)}
    ${button('cancel', '撤单', 'ghost')}</div>
    <small>${run.stage < 0 ? '接到人或取餐后才计时' : '本程余时 <time data-run-clock>' + clock(q.margin) + '</time> · 迟到仍有里程费'} · 撤单不扣钱</small>
  </article>`;
}
export const VANS = { nightvan: '夜宵车', flowertruck: '鲜花铺', yepcamp: '咖啡摊' };
export function shopView(s, vid) {
  const { book, event, time, stall } = s;
  const own = s.owned.includes(vid);
  const helping = vid === 'nightvan' && !own;
  const live = stall.open && vid === stall.vehicleId;
  const shift = helping && book.shiftUntil > time;
  const noShift = helping && !shift && shiftsLeft(book) === 0;
  const busy = near(s.position, BY_STOP[event.stop], CROWD_M);
  const trend = busy ? event.trend : (event.id + 1) % 3;
  const pack = book.packs[vid];
  const stock = nextPack(book, vid, trend);
  const names = SPECIALS[vid];
  const index = book.invited >= 0 ? book.invited : book.regular;
  const first = PEOPLE[index];
  const favorite = first && (book.friends[index].usual[vid] ?? first.taste);
  const action = live ? '继续营业' : own ? '开车出摊' : shift ? '继续帮摊' : '免费帮摊 3 分钟';
  const valid = own || helping;
  return `<div class="wo-spaced wo-shop-tools">
    <div class="wo-line wo-choice">${Object.entries(VANS).map(([key, label]) =>
      button('van-' + key, label, key === vid ? 'ink' : 'ghost')).join('')}</div>
    ${valid ? button('open-stall', !s.stallEnabled ? '维护中' : noShift ? '先跑一单' : action,
      'primary', !s.stallEnabled || !s.ready) : button('garage', '去车库', 'ink')}
    </div>
    <article class="lz-card wo-shop">
      <div class="wo-spaced"><h3>${live ? '已开张 · ¥' + stall.ratePerMin + '/分' : '备一箱料'}</h3>
        ${flag((busy ? '现场热卖 ' : '附近热卖 ') + names[trend], 'gold')}</div>
      <p>${first ? first.name + '说要来捧场，记得留一份' + names[favorite] + '。' :
        '在' + BY_STOP[event.stop].name + '周围 82 米内摆摊，' + names[event.trend] + '最抢手。'}</p>
      ${book.group ? `<button type="button" class="wo-relay" data-work="group">${PEOPLE[book.group.via].name}介绍的团单 · 四星加 ¥${GROUP_BONUS}　去看看 ${icon('arrow')}</button>` :
        `<small class="wo-story">口碑 ${book.praise} / ${GOOD_ORDERS} · 连续配对三单，街坊帮你拉一笔团购。</small>`}
      <div class="wo-stock">${names.map((name, i) =>
        `<span>${name} <b>× ${stock[i]}</b></span>`).join('')}</div>
      <div class="wo-line wo-choice">${['均衡', ...names].map((name, i) =>
        button('mix-' + i, name, pack.mix === i ? 'primary' : 'ghost', !valid || !s.ready)).join('')}</div>
      <small>${pack.stock.some(Boolean) ? '用完自动按新配比补箱。' : ''}均衡各备 2 份，偏爱款备 4 份，其余各 1 份。</small>
      <div class="wo-line wo-choice"><b>定价</b>${SHOP_PLANS.map((p, i) =>
        button('price-' + i, p.label, pack.plan === i ? 'primary' : 'ghost', !valid || !s.ready)).join('')}</div>
      <small>${live ? '从下一单生效。' : ''}${SHOP_PLANS[pack.plan].note}</small>
      <p>${live ? '剩余备货 ' + Math.round(stall.stockPct) + '% · 现做 ' + stall.ordersServedRound + ' 份 · 本轮 ¥' + stall.roundEarned :
        '看街坊点单，点配料或按 1 / 2 / 3，按 Q 出普通款。'}</p>
      <div class="wo-spaced">
      <small>${helping ? shift ? '帮摊还剩 <time data-shift-clock>' + clock((book.shiftUntil - time) / 1000) + '</time>' :
        '还可帮摊 ' + shiftsLeft(book) + ' 班 · 跑一单再加一班' : own ? '已拥有 · 停车后按 E 下车，G 开摊' : '车库购买后可经营'}</small>
      </div>
    </article>`;
}

export function friendMemory({ book, photo, albumFull, ready, run, queue }, index) {
  const who = PEOPLE[index], f = book.friends[index];
  const invited = book.invited === index;
  return `<div class="wo-spaced">${button('tab-friends', '回街坊簿')}
      ${button('invite-' + (invited ? -1 : index), invited ? '取消约单' : '约下一单', 'primary', !ready || !!(run || queue))}</div>
    <article class="lz-card wo-memory">
      ${index === 0 && photo ? '<img alt="鹿子在摊前帮你拍的开摊照" data-opening-photo>' : ''}
      <div class="wo-spaced"><h3>${who.gift}</h3>${flag('见面 ' + f.visits + ' 次', 'jade')}</div>
      <p>“${f.miss ? SECOND_CHANCES[f.miss].line : who.letter}”</p>
      <b>${who.job}　${who.name}</b>
      ${index === 0 && !photo ? `<small>${albumFull ? '相册满了，先留出一个空位。' : ''}找一块空地再约鹿子来，站在摊车旁出餐，她会替你拍下开摊照。</small>` : ''}
    </article>`;
}

export function friendView({ book, ready, run, queue }) {
  const gifts = book.friends.filter(f => f.mask === 7).length;
  return `<div class="wo-spaced"><b>街坊信物 ${gifts} / ${PEOPLE.length}</b><small>集齐三行印记得谢礼。认识之后，可以直接约下一单。</small></div>
    <div class="wo-friends">${PEOPLE.map((p, i) => {
      const f = book.friends[i];
      const lastItem = SPECIALS[f.lastShop]?.[f.usual[f.lastShop]];
      const memory = f.group ? '你送过六份团购' : f.last === 'delivery' ? '你送过' + p.dish : f.last === 'ride' ?
        '你送到' + (BY_STOP[f.stop]?.name || '江边') : lastItem ? '上次点了' + lastItem : '在你摊上买过东西';
      const line = f.mask === 7 ? p.gift : f.visits ? memory : '还没遇见 · ' + TRAITS[p.ride].tag;
      const invited = book.invited === i;
      const invite = f.visits ? button('invite-' + (invited ? -1 : i), invited ? '取消约单' : f.miss ? '再约一次' : '约下一单',
        invited ? 'ink' : 'primary', !ready || !!(run || queue)) : '';
      return `<article class="lz-card wo-friend">
        <div class="wo-line"><b>${p.name}</b><small>${p.job}</small>${f.visits ? flag(f.visits + ' 次', 'jade') : ''}</div>
        <div class="wo-spaced">${f.mask === 7 ?
          `<button type="button" class="wo-keepsake" data-work="memory-${i}">${icon('star')}${line}${icon('arrow')}</button>` :
          `<p>${line}</p>`}${invite}</div>
        ${f.miss ? '<small class="wo-story">' + SECOND_CHANCES[f.miss].short + ' · 挽回口碑 +¥' + SECOND_TIP + '</small>' : ''}
        <div class="wo-line">${ROLES.map(r =>
          `<span class="wo-stamp" data-lit="${f.mask & bit(r) ? 1 : 0}">${icon(r)}${TABS[r]}</span>`).join('')}</div>
      </article>`;
    }).join('')}</div>`;
}

export function stats({ book, time }, tab) {
  const role = ROLES.includes(tab) ? tab : null;
  if (!role) return `<b>谢礼 ${book.rallies} 场 · 团购 ${book.groups} 单</b><span>街上再见，按 F 和老朋友聊一聊。</span>`;
  const count = book.counts[role], chain = streakNow(book, time);
  return `<b>${JOB_NAMES[role]} · ${count} 单${count ? ' · ' + (role === 'stall' ? '加奖 ' : '') + money(book.earned[role]) : ''}</b><span>${count < MASTER_AT ? '再做 ' + (MASTER_AT - count) + ' 单解锁' : '已解锁'} ${SKILLS[role]}</span>
    <b>${chain ? chain + ' 连单' : '最佳 ' + book.best + ' 连单'}</b>`;
}

export function receiptView(r, book, run) {
  const who = PEOPLE[r.index], f = book.friends[r.index];
  const next = r.rideInvite ? 'ride' : nextRole(f);
  const more = r.cityPoints ? ' · 全城 +' + r.cityPoints : '';
  const lines = r.rows.map(([k, v]) => k + ' +' + v);
  if (r.tip) lines.unshift('现做 +' + r.tip);
  return `<div class="wo-spaced"><b>${who.name} · ${r.stars} 星${more}</b><strong>+${money(r.coins + (r.tip || 0))}</strong></div>
    <p>“${r.reply}”</p>
    ${r.issues?.length ? `<small>改进提示 · ${r.issues.join('、')}</small>` : ''}
    <small class="wo-detail">${lines.map(line => '<span>' + line + '</span>').join('')}</small>
    ${r.gift ? `<button type="button" class="wo-keepsake" data-work="memory-${r.index}">${icon('star')}${r.gift}${icon('arrow')}</button>` : ''}
    ${r.skill ? `<div>${flag(r.skill, 'jade')}</div>` : ''}
    ${r.referred ? `<button type="button" class="wo-relay" data-work="group">${who.name}牵线 · 看看${PEOPLE[book.group.to].name}的团单 ${icon('arrow')}</button>` : ''}
    ${run ? `<b>下一站 · ${BY_STOP[legOf(run).to].name}</b>` : `<div class="wo-spaced">${button('tab-' + r.role, r.role === 'stall' ? '摊位经营' : '再接一单')}
      ${f.miss ? button('retry-' + r.index, '再约' + who.name + ' +¥' + SECOND_TIP, 'primary') :
        button('tab-' + (next || 'friends'), r.rideInvite ? '捎' + who.name + '一程' : next ? '去' + TABS[next] : '街坊簿', 'primary')}</div>`}`;
}
