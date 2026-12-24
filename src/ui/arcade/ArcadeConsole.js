import { HALL_KINDS } from '../../game/arcade/ArcadePlan.js';
import { createArcadeTable } from './ArcadeTable.js';
import { arcadeStyles } from './ArcadeStyles.js';

const help = {
  hoops: ['双筐接力','45 秒','按住蓄力，绿区松手投空心，橙区打板。追黄箭头，点筐或按 Q 左、E 右。','亮筐多 2 分，连中两次换边。最后 10 秒花球双倍，每中亮筐就换边。'],
  rings: ['五圈集物','5 圈','左右调方向，上下调远近。准星变绿时轻点投圈，长按也能蓄力。','后排车模和礼盒会移动，注意大白鹅。每个奖品一局只能套一次。'],
  gomoku: ['五子连珠','15 × 15','黑棋先落。横、竖或斜向连成五颗同色棋子即可获胜。','真人局每手 45 秒。点一下预览，再点同一处或按确认落子。'],
  darkchess: ['翻子定色','4 × 8','先翻出的颜色属于先手。明子走相邻一格，大吃小，兵卒能吃将帅。','炮隔一个棋子吃对方明子。每手 45 秒，对方无棋可走即胜。'],
};

export function createArcadeConsole({ player, multiplayer, sound, progressStore, ringToss, onStart,
  onClose, canPlay, onBoardComplete, syncPosition }) {
  const style = document.createElement('style');
  style.textContent = arcadeStyles;
  const host = document.createElement('div');
  host.className = 'lz-backdrop lz-arcade';
  host.hidden = true;
  host.setAttribute('role','dialog');
  host.setAttribute('aria-modal','true');
  document.head.append(style);
  document.body.append(host);
  let station = null, count = 0, table = null;
  function close() {
    if (!station) return;
    station = null;
    table?.dispose(); table = null;
    host.hidden = true;
    host.replaceChildren();
    onClose();
  }
  function open(s, seats=0) {
    station = s;
    count = seats;
    host.hidden = false;
    host.setAttribute('aria-label',s.name);
    host.dataset.kind = s.kind;
    show();
  }
  function updateSeats(counts) {
    if (!station?.isBoard) return;
    count = counts[station.id] || 0;
    if (table) return;
    const button = host.querySelector('[data-arc=duel]');
    if (!button) return;
    const online = multiplayer.isConnected();
    button.disabled = !online || count >= 2;
    button.textContent = !online ? '联机中断' : count >= 2 ? '本桌对局中' : count === 1 ? '加入同桌' : '等一位棋友';
  }
  function show(error='') {
    table?.dispose(); table = null;
    const { kind:k, isBoard, code } = station;
    const [title,time,how,note] = help[k];
    const wallet = progressStore.getCoins();
    const firstGift = k === 'rings' && wallet < 20 && !ringToss.getCollectionSnapshot().plays;
    const fee = k === 'rings' && !firstGift ? 20 : 0;
    const metric = k === 'rings'
      ? '已收集 ' + ringToss.getCollectionSnapshot().prizeIds.length + ' / ' + ringToss.getCollectionSnapshot().total + '  ·  余额 ' + wallet
      : isBoard ? '单人陪练  /  真人同桌' : '空心  /  打板  /  连击';
    host.innerHTML = `<section class="lz-arc-card">
      <div class="lz-arc-head"><b>龙城电玩城</b><span>${code}　${HALL_KINDS[k]}</span><button type="button" data-arc="back" aria-label="返回大厅">×</button></div>
      <div class="lz-arc-banner"><div><small>${metric}</small><h2>${title}</h2></div><b>${time}</b></div>
      <div class="lz-arc-help"><p>${how}</p><p>${note}</p></div>
      <div class="lz-arc-note" role="status"></div>
      <div class="lz-arc-actions">${isBoard?
        `<button type="button" data-arc="solo">单人陪练</button><button type="button" data-arc="duel" class="primary"></button>`:
        `<button type="button" data-arc="back">回大厅</button><button type="button" data-arc="play" class="primary" ${fee>wallet?'disabled':''}>${fee>wallet?'余额不足':fee?'投 20 柳币开局':firstGift?'首次体验 · 免费':'开始挑战'}</button>`}
      </div></section>`;
    if (isBoard) updateSeats({ [station.id]: count });
    host.querySelector('.lz-arc-note').textContent = error || (isBoard ? '免费切磋 · 先入座者先手' :
      k === 'rings' ? '开局后扣费，中途离开不返还已用柳币' : '免费挑战 · 至少投 3 球，结束后按最高分上榜');
  }
  function escape() {
    if (!station) return false;
    if (table) table.escape();
    else close();
    return true;
  }
  function act(action) {
    if (!station || table) return;
    sound?.playUiClick?.();
    if (action === 'back') return close();
    if (!canPlay(station)) return show('机台暂停使用，请返回大厅');
    if (action === 'play') {
      const s = station;
      close();
      onStart(s);
    } else if (action === 'solo' || action === 'duel') {
      table = createArcadeTable({ host, station, multiplayer, sound, close, show, syncPosition,
        completed() {
          progressStore.recordDailyBountyProgress?.('minigame',1);
          onBoardComplete?.();
        } });
      table.start(action === 'duel');
    }
  }
  host.addEventListener('click', e => {
    const button = e.target.closest('[data-arc]');
    if (button && !button.disabled) act(button.dataset.arc);
  });
  window.addEventListener('keydown',e=>{
    if (!station) return;
    if (e.code === 'Escape') {
      e.stopImmediatePropagation(); e.preventDefault();
      if (!e.repeat) escape();
    } else if (!table && e.code === 'Enter' && !e.repeat && !station.isBoard) {
      e.stopImmediatePropagation(); e.preventDefault();
      host.querySelector('[data-arc=play]:enabled')?.click();
    } else if (table && ['Enter','Space'].includes(e.code) && !e.repeat) {
      e.stopImmediatePropagation(); e.preventDefault();
      table.confirm();
    }
  },true);
  return {
    get active() { return Boolean(station); },
    open, close, escape, updateSeats,
    receive(m) {
      if (table) table.receive(m);
      else if (m.op === 'table' && !m.board?.end) multiplayer.sendArcade({ op:'leave',id:m.id });
    },
    update() {
      if (!player.enabled) return close();
      table?.update();
    },
    offline() { table?.offline(); },
  };
}
