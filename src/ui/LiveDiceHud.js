import { evaluateLiarDiceCount, DICE_TAUNT_PRESETS } from '../game/BarCocktailCatalog.js';
import { isValidDiceBid, diceBidHint, legalDiceBids } from '../game/TableRules.js';
import { createStakePicker } from './TableStakes.js';
import { installTableStyles } from './TableStyles.js';

const html = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const nick = (s) => html(s?.isNpc ? s.nick?.split('·').pop() : s?.nick || '酒友');
const bidText = (b) => (b ? `${b.count} 个 ${b.face} ${b.zhai ? '斋' : '飞'}` : '');
const button = (attr, text, cls = 'ghost', disabled = false) =>
  `<button type="button" class="lz-btn lz-btn-${cls}" data-dc-${attr} ${disabled ? 'disabled' : ''}>${text}</button>`;

export function createLiveDiceHud(overlay, stage, actions, die) {
  installTableStyles();
  const ui = document.createElement('div');
  ui.className = 'lz-table-ui lz-dice-room';
  ui.setAttribute('role', 'dialog');
  ui.setAttribute('aria-modal', 'true');
  ui.setAttribute('aria-label', '萝卜洲骰桌');
  ui.innerHTML = `<div class="dt-meta tb-box"></div>
    <div class="dt-head tb-box" aria-live="polite"></div>
    <div class="dt-tools">${button('history', '叫点记录')}
      <button class="lz-close" data-dc-close aria-label="离桌">×</button></div>
    <div class="dt-places"></div>
    <div class="dt-bottom"><div data-dc-notice role="status"></div><div data-dc-deck class="tb-box"></div></div>
    <aside class="dt-sheet tb-box" hidden></aside>`;
  overlay.classList.add('table-active');
  overlay.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  const head = $('.dt-head'),
    deck = $('[data-dc-deck]'),
    sheet = $('.dt-sheet');
  const pins = [0, 1, 2, 3].map((i) => {
    const p = document.createElement('div');
    p.className = 'dt-seat tb-box';
    p.dataset.seat = i;
    $('.dt-places').appendChild(p);
    return p;
  });
  stage?.bindPins?.(pins, null);

  let tab = '',
    turn = '',
    expires = 0,
    choices = [],
    pick = {},
    state,
    rematch = false;
  const stakes = createStakePicker('dc', () => draw(state));
  stakes.bind(deck);
  const hand = (dice, b, size) =>
    `<span class="dt-hand" aria-label="${dice.join('、')}">${dice
      .map((value) => die(value, size, { highlight: b && (b.face === value || (!b.zhai && value === 1)) }))
      .join('')}</span>`;
  function counter() {
    const field = head.querySelector('time');
    if (!field) return;
    const seconds = Math.max(0, Math.ceil((expires - performance.now()) / 1000));
    if (field.textContent !== seconds + '秒') {
      field.textContent = seconds + '秒';
      field.classList.toggle('tb-urgent', seconds < 4);
    }
  }
  const timer = setInterval(counter, 200);

  function show(tabName) {
    tab = tabName;
    sheet.hidden = !tab;
    if (!tab) return;
    const t = state.t;
    const log = (t?.history || []).slice().reverse();
    const header = (name) =>
      `<header><strong>${name}</strong><button class="lz-close" data-dc-back aria-label="收起">×</button></header>`;
    if (tab === 'leave') {
      const duel = t.seatedCount === 2;
      sheet.innerHTML =
        header('要离开这桌吗？') +
        `<p>${
          duel
            ? '现在离开算认输，扣 ' + t.wager + ' 柳币。'
            : '离桌后手牌和叫点都保留。轮到你时超时自动开，输赢照常结算。'
        }</p>
        <div class="dt-line">${button('leave-now', duel ? '认输离桌' : '现在离开')}${button('after', t.seats[t.mySeatIndex]?.leaveAfter ? '取消离桌' : '打完这把走', 'primary')}</div>`;
    } else if (tab === 'talk') {
      sheet.innerHTML =
        header('说一句') +
        `<div class="dt-scroll">${DICE_TAUNT_PRESETS.map((s, i) => button(`taunt="${i}"`, html(s))).join('')}</div>`;
    } else {
      sheet.innerHTML =
        header('叫点记录 · 最新在上') +
        `<div class="dt-scroll">${
          log
            .map(
              (b, i) => `<div class="dt-event"><small>${log.length - i}</small>
          <span>${b.seatIndex === t.mySeatIndex ? '你' : html(b.nick)}</span><strong>${bidText(b)}</strong>${die(b.face, 22)}</div>`
            )
            .join('') || '<p>还没有人叫点。</p>'
        }</div>
        <footer>看全桌的骰子。斋只算本点，飞时 1 可替代其他点。<br>
          起叫数量等于人数时只能叫 1。多一颗可叫斋，多两颗可叫飞。<br>
          同量加点，或增加数量。斋转飞至少翻倍，飞转斋取一半向下取整再加一，可换点，仍受起叫限制。<br>
          每人 10 秒。超时自动开，未开叫则顺延。实际颗数不够，叫点方输。</footer>`;
    }
  }

  // No prefilled call. Show all quantities that are reachable this turn,
  // then let players pick any of the three parts in any order.
  function picker(t, busy) {
    const b = t.currentBid;
    const plus = b && { ...b, count: b.count + 1 };
    const possible = (k, v) =>
      choices.some(
        (option) => option[k] === v && Object.entries(pick).every(([key, value]) => key === k || option[key] === value)
      );
    function option(k, value, label, aria) {
      return `<button type="button" data-dc-${k}="${value}" aria-label="${aria}" aria-pressed="${pick[k] === value}"
        ${busy || !possible(k, value) ? 'disabled' : ''}>${label}</button>`;
    }
    const ok = isValidDiceBid(b, pick, t.totalDice);
    const pending = !pick.count ? '数量' : !pick.face ? '点数' : '斋或飞';
    const quantities = [...new Set(choices.map((x) => x.count))];
    const call = ok ? '叫 ' + bidText(pick) : '选' + pending;
    return `${
      choices.length
        ? `<div class="dt-numbers" role="group" aria-label="数量">
        ${quantities.map((n) => option('count', n, n, n + ' 个')).join('')}</div>
      <div class="dt-command"><div class="dt-options" role="group" aria-label="点数和斋飞">
        ${[1, 2, 3, 4, 5, 6].map((n) => option('face', n, die(n, 26), n + ' 点')).join('')}
        ${option('zhai', true, '斋', '斋，1 只算 1')}${option('zhai', false, '飞', '飞，1 万能')}</div>
        <div class="dt-commit">${button('bid', call, 'primary', busy || !ok)}
        ${b ? button('plus', '加一', 'ghost', busy || !isValidDiceBid(b, plus, t.totalDice)) : ''}`
        : '<div class="dt-command"><div class="dt-commit">'
    }
        ${b ? button('challenge', '开', 'ghost', busy) : ''}</div></div>`;
  }
  function lobby(t, me, busy) {
    const offer = t.proposal;
    if (offer) {
      const done = offer.confirmedIds.includes(me.userId);
      const roster = t.seats
        .filter((s) => s && !s.isNpc)
        .map((s) => nick(s) + (offer.confirmedIds.includes(s.userId) ? '已确认' : ''))
        .join(' · ');
      return `<div class="dt-line"><b>${roster}</b></div>
        <div class="dt-line"><small>每人预留 ${offer.wager}。输家给赢家 ${offer.wager} 柳币，其余人原额退回。</small>
        ${button('cancel', '取消', 'ghost', busy)}
        ${button('confirm', done ? '等其他人确认' : '确认 ' + offer.wager + ' 柳币', 'primary', busy || done)}</div>`;
    }
    const prices = stakes.render(t.paidEnabled && !t.local, t.friendsOnly, busy);
    const humans = t.humanCount || 1;
    return `<div class="dt-line">${prices}${!t.local && t.paidEnabled && !t.friendsOnly ? '<small>全桌好友可自定金额</small>' : ''}</div>
      <div class="dt-line">${button(
        'start-pvp',
        humans < 2 ? '等朋友入座' : stakes.value ? '发起 ' + stakes.value + ' 柳币局' : humans + ' 人开局',
        humans >= 2 ? 'primary' : 'ghost',
        busy || humans < 2 || stakes.editing
      )}
      ${humans < 4 && !stakes.value ? button('start-npc', '补齐四人开局', humans === 1 ? 'primary' : 'ghost', busy || stakes.editing) : ''}
      ${!stakes.value && humans < 4 ? '<small>陪练只参加友谊局</small>' : ''}</div>`;
  }

  function draw(s) {
    state = s;
    const { t, busy, receivedAt, taunts, notice } = s;
    const status = $('[data-dc-notice]');
    status.hidden = !notice;
    status.textContent = notice || '';
    if (!t) {
      head.textContent = busy ? '正在入座…' : '未能入座';
      deck.innerHTML = busy ? '' : button('join', '重新入座');
      return;
    }
    const i = t.mySeatIndex,
      me = t.seats[i],
      play = t.phase === 'playing',
      reveal = t.phase === 'reveal';
    const mine = play && i === t.turnSeatIndex;
    const b = t.currentBid,
      r = t.lastResult;
    const key = [t.round, t.phase, t.turnId, t.proposal?.id].join('/');
    const remaining = t.proposal?.remaining ?? t.turnRemainingMs ?? 0;
    if (key !== turn) {
      pick = {};
      choices = mine ? legalDiceBids(b, t.totalDice) : [];
      turn = key;
      expires = receivedAt + remaining;
      if (reveal || play || t.proposal) {
        stakes.reset(t.proposal?.wager ?? t.wager);
        rematch = false;
      }
      if ((tab === 'leave' && !play) || tab === 'talk') show('');
    } else if (remaining) expires = Math.min(expires, receivedAt + remaining);
    const who = b?.seatIndex === i ? '你' : html(b?.nick);
    const winner = r?.winnerSeatIndex === i ? '你' : html(r?.winnerNick);
    const yourChange = i === r?.winnerSeatIndex ? '+' + t.wager : i === r?.loserSeatIndex ? '−' + t.wager : '±0';
    $('.dt-meta').innerHTML =
      `<strong>${html(t.name)}</strong><small>${t.seatedCount}/4 席　${t.wager ? t.wager + ' 柳币局' : '友谊局'}</small>`;
    head.classList.toggle('your-call', mine);
    head.innerHTML = play
      ? `<b data-dc-current>${b ? who + ' 叫 ' + bidText(b) + die(b.face, 23) : '还没人叫点'}</b>
        <span>${t.settling ? '正在结算' : (mine ? '轮到你' : '等' + nick(t.seats[t.turnSeatIndex])) + ' <time></time>'}</span>`
      : t.proposal
        ? '<b>确认本局金额</b><span>剩 <time></time></span>'
        : reveal && r
          ? `<b>${me && t.wager ? (r.winnerSeatIndex === i ? '你赢了 ' : r.loserSeatIndex === i ? '你输了 ' : '本局 ') + yourChange + ' 柳币' : winner + '赢了'}</b>
        <span>${r.bid ? '叫 ' + bidText(r.bid) + ' · 实际 ' + r.actualCount + ' 个' : '认输离桌'}</span>`
          : '<b>每人五颗，猜全桌有几个同点数</b>';
    counter();

    pins.forEach((p, j) => {
      const seatIdx = (Math.max(0, i) + j) % 4;
      const seat = t.seats[seatIdx];
      p.hidden = !seat || seatIdx === i;
      if (p.hidden) return;
      const active = play && t.turnSeatIndex === seatIdx;
      p.classList.toggle('is-turn', active);
      p.classList.toggle('is-last', play && b?.seatIndex === seatIdx);
      const shown = reveal && r?.allSeatDice?.[seatIdx];
      const talk = taunts.get(seatIdx);
      p.innerHTML = `<b><span>${nick(seat)}</span>${seat.isNpc ? '<small>陪练</small>' : seat.left ? '<small>离席</small>' : seat.offline ? '<small>断线</small>' : seat.leaveAfter ? '<small>打完离桌</small>' : ''}</b>
        ${
          shown?.length
            ? hand(shown, b, 17) + (b ? `<span>命中 ${evaluateLiarDiceCount(shown, b.face, b.zhai)} 个</span>` : '')
            : `<span data-dc-seat-bid>${bidText(seat.lastBid) || (active ? '叫点中' : play ? '未叫点' : '已入座')}</span>`
        }
        ${talk?.expiresAt > Date.now() ? `<em>${html(talk.text)}</em>` : ''}`;
    });
    deck.dataset.dcPhase = i < 0 ? 'spectating' : play ? (mine ? 'my-turn' : 'waiting') : t.phase;
    if (!me) {
      deck.innerHTML = `<div class="dt-line"><b>观战中</b>${!play && t.humanCount < 4 ? button('join', '入座下一局', 'primary', busy) : '本局结束后可入座'}</div>`;
    } else if (!play && (!reveal || rematch)) {
      deck.innerHTML = lobby(t, me, busy);
    } else if (reveal && r) {
      const result = r.bid
        ? `${html(r.challengerNick)}${r.reason === 'timeout' ? '超时自动开' : '开了'}${html(r.bidderNick)}
        · ${r.catchSucceeded ? '没叫够，叫点方输' : '够数，开盅方输'}`
        : html(t.notice);
      deck.innerHTML = `<div class="dt-line">${hand(me.dice, b, 25)}
        <span class="dt-note">${result}</span>
        ${me.leaveAfter ? '即将离桌' : button('rematch', '再来一局', 'primary', busy) + button('reset', '换玩法', 'ghost', busy)}</div>`;
    } else {
      const hit = b ? evaluateLiarDiceCount(me.dice, b.face, b.zhai) : 0;
      const info = b ? `你有 ${hit} 个 · ${b.zhai ? '1 只算 1' : '1 万能'}` : '斋只算本点，飞时 1 万能';
      deck.innerHTML = `<div class="dt-line dt-info">${hand(me.dice, b, 27)}<strong>${info}</strong>
        ${mine ? `<small>${diceBidHint(b, t.totalDice)}</small>` : ''}
        ${Object.keys(pick).length ? button('clear', '重选') : button('talk', '说一句')}</div>
        ${mine && !t.settling ? picker(t, busy) : ''}`;
    }
    if (tab) show(tab);
  }
  function askLeave() {
    if (state?.t?.phase === 'playing' && state.t.wager && state.t.mySeatIndex >= 0) show('leave');
    else actions.close();
  }
  function press(e) {
    const el = e.target.closest('button');
    if (!el || el.disabled || el.closest('.tb-stakes')) return;
    const d = el.dataset;
    const { t, busy } = state;
    actions.tap();
    if ('dcClose' in d) return askLeave();
    if ('dcBack' in d) return show('');
    if ('dcHistory' in d) return show(tab === 'log' ? '' : 'log');
    if ('dcTalk' in d) return show('talk');
    if (busy) return;
    if ('dcJoin' in d) return actions.join();
    if ('dcLeaveNow' in d) return actions.close({ forceLeave: true });
    if ('dcAfter' in d) {
      show('');
      return actions.after(!!t.seats[t.mySeatIndex]?.leaveAfter);
    }
    if ('dcTaunt' in d) {
      show('');
      return actions.taunt(DICE_TAUNT_PRESETS[Number(d.dcTaunt)]);
    }
    if ('dcReset' in d) {
      rematch = true;
      stakes.reset();
      draw(state);
      return;
    }
    if ('dcConfirm' in d || 'dcCancel' in d) {
      const q = t.proposal;
      if (q) actions.start({ fillNpcs: false, proposalId: q.id, wager: q.wager, cancel: 'dcCancel' in d });
      return;
    }
    if ('dcRematch' in d) {
      if (t.wager && t.humanCount < 2) {
        rematch = true;
        stakes.reset();
        draw(state);
        return;
      }
      return actions.start({
        fillNpcs: !t.wager && (t.humanCount < 2 || t.seats.some((s) => s?.isNpc)),
        wager: t.wager,
      });
    }
    if ('dcStartPvp' in d) return actions.start({ fillNpcs: false, wager: stakes.value });
    if ('dcStartNpc' in d) return actions.start({ fillNpcs: true, wager: 0 });
    if (t?.phase !== 'playing' || t.turnSeatIndex !== t.mySeatIndex) return;
    if ('dcChallenge' in d) return actions.challenge();
    if ('dcPlus' in d && t.currentBid) {
      const { count, face, zhai } = t.currentBid;
      return actions.bid({ count: count + 1, face, zhai });
    }
    if ('dcBid' in d && isValidDiceBid(t.currentBid, pick, t.totalDice)) return actions.bid({ ...pick });
    if ('dcClear' in d) pick = {};
    for (const key of ['count', 'face', 'zhai']) {
      const raw = d['dc' + key[0].toUpperCase() + key.slice(1)];
      if (raw === undefined) continue;
      const v = key === 'zhai' ? raw === 'true' : Number(raw);
      if (pick[key] === v) delete pick[key];
      else pick[key] = v;
    }
    draw(state);
  }
  function onKey(e) {
    if (e.repeat || e.target?.tagName === 'INPUT') return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (tab) show('');
      else askLeave();
    } else if (e.code === 'Enter' && !tab && e.target?.tagName !== 'BUTTON') {
      e.preventDefault();
      e.stopImmediatePropagation();
      deck.querySelector('[data-dc-bid]:enabled')?.click();
    }
  }
  ui.addEventListener('click', press);
  window.addEventListener('keydown', onKey, true);
  return {
    render: draw,
    dispose() {
      clearInterval(timer);
      window.removeEventListener('keydown', onKey, true);
      ui.remove();
    },
  };
}
