import { activeRush, BY_STOP, PEOPLE, near, distance, PARKED_MPS, CROWD_M } from '../../game/trades/TradeCatalog.js';
import { cityReward } from '../../game/trades/TradeBook.js';
import { cargo, extraOrder, nearestStop, currentStop, sceneStop, legOf, qualityOf, usableVehicle } from '../../game/trades/RoadOrders.js';
import { TABS, clock, icon, offerList, shopView, activeOrder, friendMemory, friendView, stats, cityCard, receiptView } from './TradeViews.js';
import { TRADE_STYLE } from './TradeStyle.js';

function routeLine(s) {
  const { run, book, time, player } = s;
  if (run.interrupted) return ['行程中断', '打开派单台，撤单后可重接', '', '撤单'];
  const leg = legOf(run), person = PEOPLE[leg.index], target = currentStop(run);
  const food = run.role === 'delivery', picking = run.stage === -1;
  const q = qualityOf(book, run, time);
  const view = sceneStop(run);
  const dest = view || target;
  const d = Math.round(distance(dest, player.position));
  const heading = (picking ? (food ? '取餐' : '接人') : view ? '沿江取景' : food ? '送餐' : '送客') + ' · ' + dest.name;
  const timer = picking ? '到点再计时' : q.margin > 0 ? clock(q.margin) : '已超时';
  const item = food ? cargo(run, leg) : run.via ? (picking ? '想沿江取景' : view ? '30 km/h 内慢行 ' + clock(2 - run.viewed) : '取景完成')
    : leg.hurry ? '赶时间' : '要平稳';
  const progress = run.legs.length > 1 ? (picking ? '顺路双单' : (run.stage + 1) + '/2') + ' · ' : '';
  const score = food ? (run.group && run.group.vehicle !== 'nightvan' ? '新鲜 ' : '温度 ') + q.heat + ' · 完好 ' + q.condition : '舒适 ' + q.condition + ' · ' + q.stars + ' 星';
  const vehicle = usableVehicle(run.role, player.activeVehicle) && (picking || player.activeVehicle === run.vehicle);
  const at = near(player.position, target);
  const wrongLevel = distance(player.position, target) < 24 && !at && Math.abs(player.position.y - target.y) > 3.6;
  const touch = document.body.classList.contains('lz-touch-active');
  const action = touch ? (picking ? food ? '取餐' : '接人' : food ? '送达' : '下客') : 'F 交接';
  const status = !vehicle ? '返回工作车' : at ? player.speed > PARKED_MPS ? '请停稳' : action : wrongLevel ? '到下层路面' : d + ' m';
  const detail = picking ? food ? run.group ? PEOPLE[run.group.via].name + '在路边等你' : BY_STOP[run.from].kitchen : touch ? '停稳再接人' : person.trip : progress + score;
  const hit = !picking && run.cause && time - run.lastHit < 1900;
  const hint = hit ? run.cause + ' · ' + (food ? '餐盒完好 ' : '舒适度 ') + q.condition : detail;
  return [heading, person.name + ' · ' + item, hint, status, timer, !vehicle ? 'vehicle' : at ? 'step' : 'resume', !!hit];
}

export function createTradeDesk({ snapshot, act, lock, canOpen, sound }) {
  const style = document.createElement('style');
  style.textContent = TRADE_STYLE;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'lz-trade-board';
  root.hidden = true;
  root.innerHTML = `<div class="lz-backdrop" data-work="close"></div>
    <section class="lz-shell wo-shell" role="dialog" aria-modal="true" aria-labelledby="wo-title">
      <header><span class="wo-sign">${icon('stall')}</span><h2 id="wo-title">龙城百业</h2>
        <nav aria-label="职业与街坊">${Object.entries(TABS).map(([key, name]) =>
          `<button type="button" data-work="tab-${key}">${icon(key)}${name}</button>`).join('')}</nav>
        <button type="button" class="lz-close" data-work="close" aria-label="关闭派单台">${icon('close')}</button>
      </header>
      <div class="wo-body"><aside class="lz-card wo-event"></aside><main class="wo-contents"></main></div>
      <footer></footer><div class="wo-notice" role="status" hidden></div>
    </section>`;
  document.body.appendChild(root);
  const panel = root.querySelector('main');
  const aside = root.querySelector('aside');
  const note = root.querySelector('.wo-notice');
  const strip = document.createElement('div');
  strip.id = 'lz-trades';
  strip.hidden = true;
  strip.innerHTML = `<button class="wo-entry" type="button" data-work="board" aria-label="打开龙城百业">
      ${icon('stall')}<b>龙城百业</b><span></span><kbd class="lz-kbd">5</kbd></button>
    <div class="wo-drive lz-card" hidden>
      <div class="wo-spaced"><b></b><time></time></div><p></p>
      <div class="wo-spaced"><small></small><button type="button" class="lz-btn lz-btn-primary" data-work="step"></button></div>
      <button type="button" data-work="stack" class="lz-btn lz-btn-ghost" hidden></button>
    </div><div class="wo-receipt lz-card" role="status" hidden></div>`;
  document.querySelector('#lz-hud .neo-tr-below')?.prepend(strip);
  const drive = strip.querySelector('.wo-drive'), receipt = strip.querySelector('.wo-receipt');
  const entry = strip.querySelector('.wo-entry span');
  let tab = 'delivery', from = '', van = 'nightvan', receiptUntil = 0, noteUntil = 0, previousFocus = null;
  let last = '', nextPaint = 0, memory = -1;

  function renderCity(s) {
    const key = aside.querySelector('[data-work]:focus')?.dataset.work;
    aside.innerHTML = cityCard(s);
    if (key) Array.from(aside.querySelectorAll('button')).find(b => b.dataset.work === key)?.focus({ preventScroll: true });
  }

  function render() {
    if (root.hidden) return;
    const s = snapshot(true);
    for (const btn of root.querySelectorAll('nav button')) btn.setAttribute('aria-pressed', String(btn.dataset.work === 'tab-' + tab));
    renderCity(s);
    const reading = tab === 'friends' && s.book.friends[memory]?.mask === 7;
    panel.innerHTML = reading ? friendMemory(s, memory) : tab === 'friends' ? friendView(s) : s.run ? activeOrder(s) :
      tab === 'stall' ? shopView(s, van) : offerList(s, tab, from);
    if (reading && memory === 0 && s.photo) panel.querySelector('[data-opening-photo]').src = s.photo.dataUrl;
    root.querySelector('footer').innerHTML = s.ready ? stats(s, s.run && tab !== 'friends' ? s.run.role : tab) :
      '<b>派单台连接中</b><span>连上后即可接单和结算</span>';
  }

  function open(next) {
    if (root.hidden && !canOpen()) return false;
    const s = snapshot(true);
    if (root.hidden) {
      previousFocus = document.activeElement;
      from = nearestStop(s.position).id;
      root.hidden = false;
      note.hidden = true;
      receipt.hidden = true;
      lock(true);
      root.querySelector('.lz-close').focus({ preventScroll: true });
    }
    memory = next?.startsWith('memory-') ? Number(next.slice(7)) : -1;
    if (memory >= 0) next = 'friends';
    if (next === 'group') {
      next = 'delivery';
      if (s.book.group) from = s.book.group.from;
    }
    if (s.stall.open) van = s.stall.vehicleId;
    tab = next === 'friends' ? next : s.run?.role || next || (s.stall.open ? 'stall' : tab);
    render();
    root.querySelector('.wo-body').scrollTop = 0;
    return true;
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true;
    if (memory >= 0) panel.replaceChildren();
    memory = -1;
    lock(false);
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    previousFocus = null;
    nextPaint = 0;
  }
  function notice(label) {
    note.hidden = false;
    note.textContent = label;
    noteUntil = performance.now() + 3200;
  }
  function clicked(e) {
    const verb = e.target.closest('[data-work]')?.dataset.work;
    if (!verb) return;
    e.stopPropagation();
    sound?.playUiClick?.();
    if (verb === 'close') close();
    else if (verb === 'board') open();
    else if (verb.startsWith('retry-')) {
      if (open('friends')) act('invite-' + verb.slice(6), { tab, from, van });
    } else if (verb === 'group' || verb.startsWith('memory-')) open(verb);
    else if (verb.startsWith('tab-')) {
      const target = verb.slice(4);
      const run = snapshot().run;
      if (run && target !== 'friends' && target !== run.role) return notice('先完成手上的订单，或撤单后换行。');
      open(target);
    } else if (verb.startsWith('van-')) {
      van = verb.slice(4);
      render();
    } else act(verb, { tab, from, van });
  }
  for (const el of [root, strip]) {
    el.addEventListener('click', clicked);
    el.addEventListener('pointerdown', e => e.stopPropagation());
  }
  root.addEventListener('change', e => {
    if (e.target.matches('[data-start]')) {
      from = e.target.value;
      render();
    }
  });
  function keydown(e) {
    if (root.hidden) return;
    if (e.key === 'Escape' || e.code === 'Digit5') {
      e.preventDefault();
      if (!e.repeat) close();
    } else if (e.key === 'Tab') {
      const items = root.querySelectorAll('button:not(:disabled),select');
      const a = items[0], b = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); }
      else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
    }
    e.stopImmediatePropagation();
  }
  window.addEventListener('keydown', keydown, true);

  function showReceipt(r, book) {
    receipt.innerHTML = receiptView(r, book, snapshot().run);
    receipt.hidden = false;
    receiptUntil = performance.now() + (r.gift ? 13500 : 9000);
    tab = r.role;
  }

  function tickBoard(s) {
    const { event, time, book, run } = s;
    const clocks = {
      city: event.endsAt, rush: event.rush?.until, run: run?.deadline, shift: book.shiftUntil,
    };
    for (const [key, end] of Object.entries(clocks)) {
      if (!end) continue;
      const label = root.querySelector('[data-' + key + '-clock]');
      if (!label) continue;
      if (key === 'shift' && end <= time) { render(); return; }
      const value = clock((end - time) / 1000);
      if (label.textContent !== value) label.textContent = value;
    }
  }

  function update(show) {
    const t = performance.now();
    if (t < nextPaint) return;
    nextPaint = t + 180;
    if (!note.hidden && noteUntil < t) note.hidden = true;
    if (!receipt.hidden && (receiptUntil < t || document.body.classList.contains('lz-trade-serving'))) receipt.hidden = true;
    if (strip.hidden !== (!show || !root.hidden)) strip.hidden = !show || !root.hidden;
    if (!show && root.hidden) return;
    const s = snapshot();
    const { event, time, book, run } = s;
    if (!root.hidden) return tickBoard(s);
    const site = BY_STOP[event.stop].name;
    const here = near(s.position, BY_STOP[event.stop], CROWD_M);
    const left = clock((event.endsAt - time) / 1000);
    const urgent = time >= event.endsAt - 60000;
    const rush = activeRush(event, time);
    const eventBadge = here ? '在现场 · ' + TABS[rush?.role || event.priority] : site + ' · ' + Math.min(event.points, event.goal) + '/' + event.goal;
    const claim = cityReward(book, event);
    const badge = claim ? '可领 ¥' + claim : s.assisting ? '帮摊 ' + clock((book.shiftUntil - time) / 1000) :
      run ? '查看订单' : rush ? '急召' + TABS[rush.role] + ' +¥18' : urgent ? site + ' · ' + left : eventBadge;
    entry.classList.toggle('wo-hot', Boolean(!run && (claim || rush || (urgent && !s.assisting))));
    if (entry.textContent !== badge) entry.textContent = badge;
    if (drive.hidden === !!run) drive.hidden = !run;
    if (!run) return;
    const stack = drive.querySelector('[data-work=stack]');
    const extra = near(s.player.position, BY_STOP[run.from]) &&
      (run.stage < 0 || (run.travelled <= 25 && s.time < run.picked + 15000)) ? extraOrder(run) : null;
    if (extra && stack.hidden) stack.textContent = '捎一份到' + BY_STOP[extra.to].name + '　+¥' + extra.fare;
    if (stack.hidden === !!extra) stack.hidden = !extra;
    const row = routeLine(s);
    const sig = row.join('|');
    if (sig === last) return;
    last = sig;
    drive.querySelector('b').textContent = row[0];
    drive.querySelector('time').textContent = row[4] || '';
    drive.querySelector('p').textContent = row[1];
    drive.querySelector('small').textContent = row[2];
    drive.querySelector('small').classList.toggle('wo-impact', !!row[6]);
    const btn = drive.querySelector('button');
    btn.dataset.work = row[5] || 'cancel';
    btn.textContent = row[3];
  }

  return {
    open, close, isOpen: () => !root.hidden, update, notice, showReceipt,
    refresh() { nextPaint = 0; render(); },
    refreshCity() { nextPaint = 0; if (!root.hidden) renderCity(snapshot()); },
    reset() { close(); tab = 'delivery'; van = 'nightvan'; receipt.hidden = true; },
    dispose() {
      close();
      window.removeEventListener('keydown', keydown, true);
      style.remove(); root.remove(); strip.remove();
    },
  };
}
