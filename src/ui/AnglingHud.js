import { HZ, BEHAVIOUR, LEFT, RIGHT, REEL } from '../game/fishing/FishFight.js';
import { jin, standingHint, DAY_COINS, DAY_SALES } from '../game/fishing/Fishery.js';

const tag = { common: '江鱼', rare: '珍稀', boss: '鱼王', curio: '奇物' };
const show = (el, visible) => { if (el.hidden === visible) el.hidden = !visible; };
const set = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const pct = n => (100 * n).toFixed(2) + '%';

function controls(s, f) {
  if (s.failure) return s.failure;
  if (!f) {
    if (s.biteAlert) return s.holding ? '先松手，再点一下提竿！' : '咬钩了！现在提竿';
    if (s.phase === 'preparing') return '正在确认钓位…';
    if (s.phase === 'casting') return '抛竿入水';
    return '等浮漂下沉，再按一下提竿';
  }
  if (s.phase === 'weighing') return '上岸！正在称重…';
  const side = f.dir === 1 ? '左' : '右';
  const surge = f.state === 'run' || f.state === 'dive';
  if (f.tension > 0.86) return surge ? `快松手，向${side}压竿！` : '张力过高，快松手！';
  if (f.tension < 0.14) return '线太松，快收线！';
  if (f.state === 'warn' && f.missedRuns) return `要逃了！松线向${side}压`;
  if (f.state === 'warn') return `鱼向${f.dir === 1 ? '右' : '左'}冲，准备向${side}压`;
  if (surge) {
    const good = (f.input & (f.dir === 1 ? LEFT : RIGHT)) && !(f.input & REEL);
    if (f.counterTicks >= f.counterGoal && good) return '已压住 · 保持到力竭';
    return good ? `反压中 · 保持向${side}` : `松开收线，向${side}压竿`;
  }
  if (f.tension > f.centre + f.half * 0.75) return '放松 · 松手回到绿区';
  if (f.tension < f.centre - f.half) return '收线 · 让指针回到绿区';
  if (f.missedRuns && f.state === 'rest') return '下次冲刺要反压，否则会跑鱼';
  if (f.state === 'rest') return f.lastCounter ? '反压成功 · 趁力竭收线' : '鱼已力竭 · 加速收线';
  return f.perfect && f.tick < HZ ? '完美提竿 · 在绿区收线' : '短按收线 · 保持在绿区';
}

export function createAnglingHud({
  icons, esc, onReel, onSteer, onQuit, onContinue, onChoose, onOpen, onHelp, mountModel, unmountModel, unlock,
}) {
  const dock = document.createElement('section');
  dock.className = 'lz-angle';
  dock.hidden = true;
  dock.dataset.role = 'fishing-hud';
  dock.innerHTML = `
    <div class="lz-angle-top">
      <span>${icons.wave}<b data-v="site"></b></span>
      <span data-v="tackle"></span>
      <button type="button" data-a="board">鱼情</button>
      <button type="button" data-a="help">玩法</button>
      <button type="button" data-a="quit">离座</button>
    </div>
    <div class="lz-angle-body">
      <div class="lz-angle-fight" data-v="meters">
        <div class="lz-angle-reading">
          <b data-v="grade"></b><span data-v="fish"></span>
          <strong data-v="distance"></strong><span data-v="clock"></span>
        </div>
        <div class="lz-angle-range"><i data-v="progress"></i></div>
        <div class="lz-angle-counter" data-v="counter">
          <b data-v="record"></b><span><i data-v="pressure"></i></span><span data-v="objective"></span>
        </div>
      </div>
      <div class="lz-angle-cue">
        <span data-v="mode"></span><strong role="status" data-v="hint"></strong>
      </div>
      <div data-v="gauge" class="lz-angle-gauge">
        <em>松</em>
        <div><i data-v="band"></i><b data-v="needle"></b></div>
        <em>紧</em>
      </div>
      <div data-v="hook" class="lz-angle-hook"><b></b></div>
      <div class="lz-angle-controls">
        <button type="button" data-a="left"><kbd>A</kbd> 左压</button>
        <button type="button" data-a="reel" data-action="reel-cta"><kbd>空格</kbd><span></span></button>
        <button type="button" data-a="right">右压 <kbd>D</kbd></button>
        <button type="button" data-a="retry"></button>
      </div>
      <div class="lz-angle-sub" data-v="sub"></div>
    </div>`;
  const result = document.createElement('div');
  result.className = 'lz-backdrop lz-weigh';
  result.hidden = true;
  result.dataset.role = 'fishing-catch-result';
  result.setAttribute('role', 'dialog');
  result.setAttribute('aria-label', '称重与渔获处理');
  document.body.append(dock, result);
  const refs = Object.fromEntries([...dock.querySelectorAll('[data-v]')].map(el => [el.dataset.v, el]));
  const buttons = Object.fromEntries([...dock.querySelectorAll('button')].map(el => [el.dataset.a, el]));
  buttons.quit.onclick = onQuit;
  buttons.board.onclick = () => onOpen('spots');
  buttons.help.onclick = () => onHelp?.();
  buttons.retry.onclick = onContinue;
  const pointers = new Map();
  function press(key, id) {
    pointers.set(id, key);
    if (key === 'reel') onReel(true);
    else onSteer(key === 'left' ? -1 : 1);
  }
  function release(id) {
    const key = pointers.get(id);
    if (!key) return;
    pointers.delete(id);
    const down = [...pointers.values()];
    if (key === 'reel') onReel(down.includes('reel'));
    else onSteer(down.includes('left') ? -1 : down.includes('right') ? 1 : 0);
  }
  function blur() { for (const id of pointers.keys()) release(id); }
  window.addEventListener('blur', blur);
  for (const key of ['reel', 'left', 'right']) {
    const el = buttons[key];
    el.oncontextmenu = e => e.preventDefault();
    el.onpointerdown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      press(key, e.pointerId);
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = e => release(e.pointerId);
  }

  const reelText = buttons.reel.querySelector('span');
  function update(s) {
    if (!s) {
      dock.hidden = true;
      blur();
      return;
    }
    dock.hidden = false;
    const f = s.fight;
    const playing = s.phase === 'reeling';
    const retry = !!s.failure;
    const signal = playing && ['warn', 'run', 'dive'].includes(f.state);
    const danger = playing && (f.tension < 0.14 || f.tension > 0.86);
    const state = danger ? 'danger' : signal ? 'press' : s.biteAlert ? 'hook' : playing ? 'fight' : 'wait';
    if (dock.dataset.state !== state) dock.dataset.state = state;
    set(refs.site, s.location);
    set(refs.tackle, s.rod);
    show(buttons.board, !playing && !s.biteAlert && s.phase !== 'weighing');
    show(buttons.help, !s.biteAlert && !!onHelp);
    show(refs.meters, playing);
    show(refs.gauge, playing);
    show(refs.hook, s.biteAlert);
    show(refs.mode, playing);
    show(buttons.left, playing);
    show(buttons.right, playing);
    show(buttons.reel, playing || s.phase === 'waiting' || s.phase === 'casting');
    show(buttons.retry, retry);
    show(refs.sub, !playing && !s.biteAlert && !retry);
    set(refs.hint, controls(s, f));
    set(refs.sub, s.zone ? s.zone.hint + ' · ' + s.pass : s.bonus || s.pass);
    set(buttons.retry, s.phase === 'retry' ? '重新称重' : '再抛一竿');
    set(reelText, playing ? (s.holding ? '收线中' : '按住收线') : '提竿');
    buttons.reel.classList.toggle('is-held', !!s.holding);
    if (s.biteAlert) refs.hook.firstChild.style.width = pct(s.biteRemainingPct);
    if (!playing) return;
    set(refs.grade, tag[s.rarity] + ' · ' + f.label);
    set(refs.fish, s.itemName);
    set(refs.mode, BEHAVIOUR[f.state]);
    set(refs.distance, '距岸 ' + ((1 - f.progress) * f.distance).toFixed(1) + ' m');
    set(refs.clock, Math.ceil((f.maxTicks - f.tick) / HZ) + 's');
    refs.progress.style.width = pct(f.progress);
    show(refs.counter, f.required > 0);
    if (f.required) {
      const active = f.state === 'run' || f.state === 'dive';
      const success = active && f.counterTicks >= f.counterGoal;
      const remaining = Math.max(0, f.required - f.counters - (success ? 1 : 0));
      const ratio = active ? Math.min(1,f.counterTicks/f.counterGoal) : 0;
      set(refs.record, `反压 ${f.required - remaining}/${f.required}`);
      set(refs.objective, remaining === 0 ? '已卸力' : f.missedRuns ? '再失手会跑鱼' : `上岸还需 ${remaining} 次`);
      refs.pressure.style.width = pct(Math.min(1, (f.counters + ratio) / f.required));
      refs.counter.classList.toggle('is-risk', remaining > 0 && !!f.missedRuns);
    }
    refs.band.style.left = pct(f.centre - f.half);
    refs.band.style.width = pct(f.half * 2);
    refs.needle.style.left = pct(f.tension);
    refs.gauge.classList.toggle('is-in', Math.abs(f.centre - f.tension) <= f.half);
    buttons.left.classList.toggle('is-hint', signal && f.dir > 0);
    buttons.right.classList.toggle('is-hint', signal && f.dir < 0);
    buttons.left.classList.toggle('is-held', !!(f.input & LEFT));
    buttons.right.classList.toggle('is-held', !!(f.input & RIGHT));
  }

  let shownId = '';
  function open(info) {
    update(null);
    unlock();
    const { landing: l, report, item } = info;
    const { quota: q, mine } = report;
    const curio = item.rarity === 'curio';
    const done = !!l.action;
    const record = info.isRecordWeight && !info.isNewEntry;
    if (shownId !== l.id) {
      unmountModel();
      shownId = l.id;
      result.hidden = false;
      result.innerHTML = `<article class="lz-shell lz-weigh-sheet">
        <header><b>${icons.wave} ${info.recovered ? '上次渔获' : '柳江称重单'}</b>
          <span>${esc(info.spotName)} · ${esc(l.day.slice(5).replace('-', '/'))}</span>
          <button type="button" class="lz-close" data-a="leave" aria-label="收竿离座">${icons.close}</button>
        </header>
        <div class="lz-weigh-layout">
          <div class="lz-weigh-model"><div data-stage></div>
            <b>${tag[item.rarity]}${record ? ' · 个人新纪录' : info.isNewEntry ? ' · 首次钓获' : ''}</b>
            <button type="button" data-studio-act="theme" data-short aria-label="切换展台明暗">夜景</button>
            <span>拖动查看</span>
          </div>
          <div class="lz-weigh-stats">
            <h3>${esc(item.name)}</h3>
            <strong>${jin(l.weightKg)} <small>${l.weightKg.toFixed(2)} kg</small></strong>
            <div class="lz-weigh-skill">控竿 ${l.score} 分${info.perfectHook ? ' · 完美提竿' : ''}${info.counters ? ' · 反压 ' + info.counters + ' 次' : ''}</div>
            <div data-rank></div>
            <div data-rival></div>
            <p>${esc(info.driftNote || (info.bountyCompleted ? '今日渔协悬赏，估价已含 1.5 倍加成。' : item.desc))}</p>
          </div>
        </div>
        <div data-choice></div>
      </article>`;
      result.querySelector('[data-a=leave]').onclick = onQuit;
      mountModel(result.querySelector('[data-stage]'), result.querySelector('.lz-weigh-model'), item, true);
    }
    set(result.querySelector('[data-rank]'), curio ? '奇物只记入图鉴，不参与单尾榜' : mine
      ? `今日最重 ${jin(mine.units / 100)}${mine.place ? ' · 全服第 ' + mine.place + ' 名' : ' · 练习'}` : l.day !== report.day ? '本尾已记入昨日成绩' : '本尾未参与今日排名');
    set(result.querySelector('[data-rival]'), curio ? '' : standingHint(report));
    const note = done ? (
      l.action === 'sell' ? `已回收 · +${l.paid} 柳币` :
      l.action === 'keep' ? (info.addedToAquarium ? '已收藏到家中鱼缸' : '鱼缸已满，已收入鱼护') :
      curio ? '已交给岸边回收站' : '已放流，成绩保留'
    ) : l.day !== report.day ? '昨日渔获已过回收时间' : !l.offer ? '今日回收已达上限'
      : `估价 ${l.price} 柳币${l.offer < l.price ? ' · 按剩余额度回收' : ''}`;
    const choice = result.querySelector('[data-choice]');
    choice.innerHTML = `
      <div class="lz-weigh-ledger"><b>${note}</b>
        <span>今日已回收 ${q.sales}/${DAY_SALES} 尾 · ${q.coins}/${DAY_COINS} 柳币</span></div>
      <div class="lz-weigh-actions">
        ${done ? `
          <button type="button" class="lz-btn" data-a="exit">收竿</button>
          <button type="button" class="lz-btn" data-a="rank">看单尾榜</button>
          <button type="button" class="lz-btn lz-btn-primary" data-a="next">${info.canContinueCast ? '再抛一竿' : '续票再钓'}</button>` : `
          <button type="button" class="lz-btn" data-choose="release">${curio ? '交给回收站' : '放流'}</button>
          <button type="button" class="lz-btn" data-choose="sell" ${l.offer ? '' : 'disabled'}>${l.offer ? '回收 +' + l.offer : '无法回收'}</button>
          ${curio ? '' : `<button type="button" class="lz-btn lz-btn-primary" data-choose="keep">${icons.tank} 收藏</button>`}`}
      </div>
      ${info.error ? `<div class="lz-weigh-note" role="alert">${esc(info.error)}</div>` : ''}
      ${done ? '' : `<div class="lz-weigh-tip">${curio ? '可保留图鉴记录' : '满缸后存入鱼护'} · 关闭可留到下次处理 <button type="button" data-a="manage">整理鱼缸</button></div>`}`;
    choice.onclick = e => {
      const target = e.target.closest('button');
      if (!target || target.disabled || info.deciding) return;
      const action = target.dataset.choose;
      if (action) {
        choice.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
        set(target, '确认中…');
        void onChoose(action);
      } else if (target.dataset.a === 'manage') onOpen('tank');
      else if (target.dataset.a === 'rank') onOpen('spots');
      else if (target.dataset.a === 'next') onContinue();
      else if (target.dataset.a === 'exit') onQuit();
    };
  }
  function close() {
    if (!shownId) return;
    unmountModel();
    result.hidden = true;
    result.replaceChildren();
    shownId = '';
  }
  function dispose() {
    blur();
    close();
    window.removeEventListener('blur', blur);
    dock.remove();
    result.remove();
  }
  return { update, open, close, isOpen: () => !!shownId, dispose };
}

