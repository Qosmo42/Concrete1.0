import { DISTRICTS } from '../game/CityNotes.js';
import { meetingPlace } from '../game/MeetingPlaces.js';
import { assetUrl } from '../engine/AssetUrl.js';
import { glyph } from './notebook/JournalMarks.js';
import { MEETUP_STYLE } from './MeetupStyle.js';

export { MEETUP_STYLE };

function cover(key) {
  return assetUrl('/public/textures/notebook/walk/' + key + '.webp');
}

export function createMeetupPane({ node, client, escape, friendList, showChat, showDirectory, close, toast, click }) {
  let area = 'port',
    timer = null,
    owner = '',
    shown = false,
    view = null;

  function action(id, label, accent = false, disabled = false) {
    return `<button type="button" class="mt-btn${accent ? ' mt-start' : ''}" data-walk-do="${id}"
      ${disabled ? 'disabled' : ''}>${label}</button>`;
  }

  function updateTime() {
    const clock = node.querySelector('[data-walk-time]');
    if (!clock) return;
    const left = client.remaining();
    clock.textContent = left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : '已到期';
    if (!left)
      node.querySelectorAll('[data-walk-do="accept"],[data-walk-do="go"]').forEach((el) => (el.disabled = true));
  }

  function scenery(key, fixed) {
    const { name, spot, idea } = meetingPlace(key);
    const choose = `<label class="mt-places"><span>相约地点</span>
      <select data-walk-place aria-label="相约地点">${DISTRICTS.map((id) => {
        const item = meetingPlace(id);
        return `<option value="${id}" ${id === key ? 'selected' : ''}>${item.name} · ${item.spot}</option>`;
      }).join('')}</select></label>`;
    return `<div class="mt-post">
      ${fixed ? '' : choose}
      <div class="mt-pic">
        <img src="${escape(cover(key))}" alt="${spot}游戏实景">
        <div><span>${glyph('goal')} ${name}</span><h2>${spot}</h2></div>
      </div>
      <p>${idea}</p>
    </div>`;
  }

  function chooseFriend(state) {
    const people = friendList(view).filter((f) => f.online);
    const count = people.length;
    const help = state.enabled ? '邀请里只有碰头点，好友可以在 90 秒内回应。' : '等待双方连上同一版本的城市服务器。';
    return `<div class="mt-panel">
      <h2>和谁一起去？<span class="mt-chip">${count} 人在线</span></h2>
      <p>${help}</p>
      ${
        count
          ? `<ul class="mt-friends">${people
              .map(
                (f) => `<li>
        <span class="mt-face">${escape(Array.from(f.nick || '友')[0])}</span>
        <div class="mt-name"><b>${escape(f.nick || '柳州好友')}</b>
        <small>${escape(f.title || '柳州新市民')}</small></div>
        <button type="button" class="mt-btn mt-start" data-walk-peer="${escape(f.userId)}"
          ${state.enabled && !state.sending ? '' : 'disabled'}>${glyph('people')} 约 TA</button>
      </li>`
              )
              .join('')}</ul>
      <aside class="mt-steps">
        <h3>约好以后</h3>
        <p>${glyph('compass')}<span>点「出发导航」，在 12 分钟内到达。</span></p>
        <p>${glyph('people')}<span>走进标记 5 米内，和好友站在一起。</span></p>
        <p>${glyph('badge')}<span>第一次碰头可获得称号「柳州好搭子」。</span></p>
      </aside>`
          : `<div class="mt-empty">
        <span class="mt-face">${glyph('people')}</span>
        <h3>${view.loading ? '正在查看谁在线…' : view.friends.length ? '好友都还没上线' : '先认识一位朋友'}</h3>
        <p>在「找市民」里搜索昵称或居民号，成为好友后就能相约。</p>
        ${action('find', '去找市民', true)}
      </div>`
      }
    </div>`;
  }

  function detail(state) {
    const { current, finished, sending } = state;
    const peer = current || finished;
    const who = escape(peer.nick || '柳州好友');
    const walking = current?.phase === 'walking';
    const waiting = current?.host && !walking;
    const title = finished ? '见面啦！' : walking ? '一起出发' : waiting ? '等对方回应' : '收到一份邀约';
    const verb = finished
      ? '和 ' + who + ' 一起写下新的回忆。'
      : walking
        ? '在这里和 ' + who + ' 会合。'
        : waiting
          ? '已向 ' + who + ' 发出邀请。'
          : who + ' 约你一起逛柳州。';
    const info = finished
      ? '打开柳州手记，可佩戴「柳州好搭子」。'
      : walking
        ? '两人都走到标记 5 米内，靠近彼此停留片刻，就能留下纪念。'
        : '接受后有 12 分钟前往这里。双方都到场才能获得称号「柳州好搭子」。';
    const respond = walking
      ? action('go', glyph('compass') + ' 出发导航', true)
      : waiting
        ? ''
        : action('accept', '好呀，一起去', true, sending);
    return `<div class="mt-panel mt-detail">
      <h2>${title}${
        finished ? glyph('tick') : `<span class="mt-chip">${glyph('clock')}<span data-walk-time></span></span>`
      }</h2>
      <h3>${verb}</h3>
      <p>${info}</p>
      <div class="mt-actions">
        ${finished ? action('again', '再约一次', true) : respond}
        ${action('chat', waiting ? '给 TA 留句话' : '私信 TA', waiting)}
        ${finished ? '' : action('cancel', walking ? '结束相约' : waiting ? '撤回邀请' : '这次不了', false, sending)}
      </div>
    </div>`;
  }

  function paint() {
    if (!shown || !view) return;
    const state = client.read();
    const pair = state.current || state.finished;
    const key = pair?.place || area;
    const y = node.querySelector('.mt-friends')?.scrollTop || 0;
    node.innerHTML = `
      ${scenery(key, !!pair)}
      <div class="mt-wrap">
        ${state.problem ? `<p class="mt-warning" role="status">${escape(state.problem)}</p>` : ''}
        ${pair ? detail(state) : chooseFriend(state)}
      </div>`;
    const list = node.querySelector('.mt-friends');
    if (list) list.scrollTop = y;
    clearInterval(timer);
    if (state.current) {
      updateTime();
      timer = setInterval(updateTime, 700);
    }
  }

  function activate(snap, requested, uid) {
    if (owner !== uid) {
      owner = uid;
      area = 'port';
    }
    const fresh = meetingPlace(requested);
    if (fresh) area = requested;
    view = snap;
    node.hidden = false;
    shown = true;
    if (fresh && client.read().finished) client.dismiss();
    else paint();
  }

  function hide() {
    clearInterval(timer);
    shown = false;
    view = null;
    node.hidden = true;
    node.replaceChildren();
  }

  node.addEventListener('change', (event) => {
    if (!shown || !event.target.matches('[data-walk-place]')) return;
    area = meetingPlace(event.target.value) ? event.target.value : 'port';
    paint();
    node.querySelector('select')?.focus({ preventScroll: true });
  });

  node.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!shown || !button || button.disabled) return;
    const { walkDo: op, walkPeer: peer } = button.dataset;
    const { current, finished } = client.read();
    click();
    if (peer) return client.invite(area, peer);
    switch (op) {
      case 'go':
        if (client.navigate()) {
          close();
          toast('相约地点已标在地图上 · ' + meetingPlace(current.place).spot, 3500);
        }
        break;
      case 'accept':
        client.accept();
        break;
      case 'cancel':
        client.cancel();
        break;
      case 'chat':
        showChat((current || finished)?.friend);
        break;
      case 'find':
        showDirectory();
        break;
      case 'again':
        area = finished?.place || area;
        client.dismiss();
        break;
    }
  });
  return { activate, hide, paint };
}
