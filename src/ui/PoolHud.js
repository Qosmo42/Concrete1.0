import { PASS_PRICE } from '../game/TableRules.js';
import { createStakePicker } from './TableStakes.js';
import { installTableStyles } from './TableStyles.js';
import { poolGroup, poolLabel, poolColor, remaining, targetGroup, legalFirst } from '../game/PoolRules.js';

const escape = (s) =>
  String(s ?? '').replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]
  );
const btn = (id, title, kind = 'ghost') =>
  `<button type="button" data-pool="${id}" class="lz-btn lz-btn-${kind}">${title}</button>`;
const label = (g) => (g === 8 ? '黑八' : g ? poolLabel(g) : '任选花色');
const shotMsg = (g) => {
  const l = g.last;
  if (!l) return '开球';
  if (l.foul) return l.foul + ' · 自由球';
  if (l.breakEight) return '开球进八 · 复位';
  const pots = l.sunk.filter(Boolean);
  return pots.length ? '进 ' + pots.join('、') + ' 号' + (l.keep ? ' · 连杆' : ' · 换手') : '没进 · 换手';
};

function styles() {
  installTableStyles();
  if (document.querySelector('#lz-pool-css')) return;
  const style = document.createElement('style');
  style.id = 'lz-pool-css';
  style.textContent = `
  .lz-pool-room .pr-head,.lz-pool-room .pr-bar,.lz-pool-room .pr-tools,.lz-pool-room .pr-rules,.lz-pool-room .pr-alert {
    position:absolute;z-index:2;display:flex;align-items:center;gap:10px
  }
  .lz-pool-room .pr-head,.lz-pool-room .pr-bar,.lz-pool-room .pr-alert {left:50%;transform:translateX(-50%)}
  .lz-pool-room .pr-head {top:var(--top);max-width:calc(100vw - 280px);padding:7px 15px;gap:18px;white-space:nowrap}
  .pr-head b,.pr-head small {display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:16em}
  .pr-head .pr-score {min-width:110px;max-width:25vw}
  .pr-score:last-child{text-align:right}
  .pr-score b{max-width:10em}
  .pr-score i {margin-top:4px;font-style:normal;font-size:12px}
  .pr-score i span{display:inline-grid;place-items:center;background:var(--pool);width:17px;height:17px;
    margin:0 1px;border-radius:50%;font-size:11px;color:var(--lz-white);font-weight:900;text-shadow:0 1px 2px var(--lz-ink)}
  .pr-score i.pr-stripe span{background:linear-gradient(white 12%,var(--pool) 12% 88%, white 88%);border:1px solid var(--pool)}
  .pr-head .pr-state {text-align:center;min-width:144px;max-width:37vw}
  .pr-state b {border-radius:var(--lz-r-sm);padding:2px 8px;background:var(--lz-jade-bg)}
  .pr-state b.active{background:var(--lz-lime)}
  .pr-state small{padding:3px 0 0}
  .pr-tools {right:var(--right);top:var(--top)}
  .lz-pool-room .pr-tools {gap:6px}
  .pr-bar {bottom:var(--bottom);padding:8px 10px;max-width:calc(100vw - var(--right) - var(--left));white-space:nowrap}
  .pr-bar strong,.pr-bar small{display:block}
  .pr-bar input {cursor:pointer;width:min(170px,18vw);min-height:30px;margin:0;accent-color:var(--lz-ink);touch-action:none}
  .pr-bar .pr-power{display:flex;align-items:center;gap:6px}
  .pr-power output{width:3.2em;text-align:center}
  .pr-bar .pr-hit{min-width:110px;text-align:center}
  .pr-hit b{display:block}
  .pr-bar .pr-warn{color:var(--lz-red,#be1732)}
  .pr-bar [data-pool=shoot]{min-width:100px;font-size:17px}
  .pr-bar .pr-power,.pr-bar [data-pool=left],.pr-bar [data-pool=right]{touch-action:none}
  .pr-alert{top:calc(var(--top) + 76px);padding:5px 12px;max-width:80vw}
  .lz-pool-room .pr-rules{right:var(--right);top:calc(var(--top) + 55px);padding:16px 18px;
    width:min(calc(100vw - 28px),355px);max-height:calc(100dvh - 90px);display:block;overflow:auto;touch-action:pan-y}
  .pr-rules p{margin:.65em 0;line-height:1.55}
  .pr-rules header{display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:17px}
  @media(max-height:550px),(max-width:940px){
    .lz-pool-room .pr-head {top:var(--top);padding:4px 8px;gap:9px;max-width:calc(100vw - 210px)}
    .pr-head .pr-score{min-width:0;max-width:21vw}
    .pr-score i span {width:13px;height:13px;font-size:9px;margin:0}
    .pr-head .pr-state{min-width:110px}
    .pr-head .pr-state small{padding:0}
    .lz-pool-room .pr-bar {padding:4px;gap:5px}
    .pr-bar .pr-hit{min-width:78px}
    .pr-bar [data-pool=shoot]{min-width:62px;font-size:15px}
    .pr-alert{top:calc(var(--top) + 51px)}
  }
  @media(max-width:719px){
    .pr-head .pr-score small,.pr-head .pr-score i{display:none}
    .pr-head .pr-score {max-width:17vw}
    .pr-bar .pr-power{gap:2px}
    .pr-bar .pr-hit,.pr-bar .pr-coach{display:none}
    .lz-pool-room .pr-bar {gap:4px}
    .pr-bar input{width:17vw}
    .lz-pool-room .pr-head {left:var(--left);transform:none;max-width:calc(100vw - 120px)}
    .pr-bar [data-pool=left],.pr-bar [data-pool=right]{padding:4px 9px}
    .pr-bar .lz-btn {padding:4px 7px;font-size:13px}
    .pr-bar .pr-power {font-size:12px}
  }
  @media(max-width:530px){
    .lz-pool-room .pr-head {max-width:calc(100vw - var(--left) - var(--right));width:100%;justify-content:space-between}
    .pr-head .pr-score {max-width:21vw}
    .pr-head .pr-score small{display:block;font-size:11px}
    .lz-pool-room .pr-tools {top:calc(var(--top) + 55px)}
    .pr-head .pr-state {max-width:40vw}
    .pr-head .pr-state small{max-width:37vw}
    .lz-pool-room .pr-bar {flex-wrap:wrap;justify-content:center;gap:6px;width:max-content;padding:6px}
    .pr-bar .pr-hit {display:flex;align-items:center;gap:7px;justify-content:center;width:100%}
    .pr-bar .pr-coach {display:block;width:100%;text-align:center;white-space:normal}
    .pr-bar [data-pool=place]{max-width:none}
    .pr-bar input{width:25vw}
    .pr-alert{top:calc(var(--top) + 98px)}
    .lz-pool-room .pr-rules{top:calc(var(--top) + 99px);max-height:calc(100dvh - 130px)}
  }
  .lz-pool-room .pr-bar.pr-lobby {width:max-content;max-width:min(94vw,800px);flex-wrap:wrap;justify-content:center;white-space:normal;text-align:center}
  .pr-lobby .pr-intro{display:grid;gap:2px;text-align:left;max-width:54ch}
  .pr-lobby strong{line-height:1.4}
  .pr-lobby .pr-intro small{font-size:13px}
  .pr-lobby .tb-stakes input{width:6.3em}
  .pr-pass {position:absolute;top:var(--top);left:var(--left);padding:7px 12px;text-align:left;line-height:1.4}
  .pr-pass b,.pr-pass small{display:block}
  .pr-pass b{font-size:14px}
  .pr-pass small{font-size:12px}
  .pr-head time{font-size:1.05em;display:inline-block;min-width:2em}
  .pr-head time.pr-low,.pr-alert.pr-disconnected{background:var(--lz-ink);color:#ffcb97;border-radius:5px}
  .pr-score.pr-turn b:before{content:"";display:inline-block;height:.56em;width:.56em;border-radius:100%;margin-right:.35em;
    background:var(--lz-lime);border:1.5px solid var(--lz-ink);vertical-align:1px}
  .pr-head .pr-score b.pr-away{color:var(--lz-muted)}
  .pr-head .pr-score small.pr-warning{display:block;color:#962c1d;font-weight:850}
  .pr-bar [data-pool=resign]{background:#ffb5a5}
  .pr-bar b.pr-win {color:#03725f}
  .pr-lobby .pr-gain {font-weight:950}
  .pr-rules {z-index:5!important}
  .pr-rules[hidden]{display:none!important}
  .pr-head .pr-state small{overflow:hidden;text-overflow:ellipsis}
  @media(max-width:1050px){
    .pr-pass {top:calc(var(--top) + 78px);padding:4px 8px}
  }
  @media(max-height:550px){
    .pr-lobby .pr-intro small,.pr-pass b,.pr-pass small {font-size:11px}
    .pr-pass{top:var(--top);max-width:120px}
    .pr-pass b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .lz-pool-room .pr-bar.pr-lobby{gap:7px;max-width:94vw;padding:6px 9px}
    .pr-lobby .pr-intro {max-width:50vw}
  }
  @media(max-width:775px){
    .pr-pass {top:calc(var(--top) + 64px);display:flex;flex-wrap:wrap;gap:3px 8px;max-width:calc(100% - 128px);padding:5px 8px}
    .pr-pass b,.pr-pass small{font-size:11px}
    .pr-head .pr-state small{max-width:39vw}
    .pr-score b{font-size:13px}
  }
  @media(max-width:530px) {
    .pr-lobby .pr-intro {max-width:93vw;width:100%;text-align:center}
    .pr-lobby .pr-intro small{font-size:12px}
    .lz-pool-room .pr-bar.pr-lobby {padding:8px 10px;gap:6px}
    .pr-pass {top:calc(var(--top) + 59px)}
    .pr-head .pr-state b{font-size:13px;padding:3px 4px;max-width:42vw}
    .pr-head .pr-state small{font-size:11px}
    .pr-alert{top:calc(var(--top) + 117px)}
  }
  `;
  document.head.append(style);
}

export function createPoolHud(table, actions) {
  styles();
  const ui = document.createElement('div');
  ui.className = 'lz-table-ui lz-pool-room';
  ui.setAttribute('role', 'dialog');
  ui.setAttribute('aria-modal', 'true');
  ui.setAttribute('aria-label', table.name);
  ui.innerHTML = `
    <div class="pr-pass tb-box" hidden></div>
    <div class="pr-head tb-box" aria-live="polite"></div>
    <div class="pr-tools">${btn('help', '规则')}<button type="button" class="lz-close" data-pool="close" aria-label="离桌">×</button></div>
    <div class="pr-bar tb-box"></div>
    <div class="pr-alert tb-box" hidden role="status"></div>
    <div class="pr-rules tb-box" hidden><header>八球规则<button class="lz-close" data-pool="help" aria-label="收起">×</button></header>
      <p>点台面或拖动来瞄准。白圈是母球碰到目标时的位置，绿线指向目标球的去路。红圈表示先碰这颗会犯规。</p>
      <p>拉动滑杆调力度，点「出杆」。贴杆时左右拖动转向。键盘方向键可微调，空格出杆。</p>
      <p>先合法打进的球决定全色或花色，打进自己的球可连杆。清完自己的球，再进黑八获胜。提前进黑八或进八同时犯规会输。开球进黑八则复位。</p>
      <p>白球落袋、没碰到球、先碰错球，或碰球后既没进球也没有球碰库，对手得自由球。点「摆球」再点台面选位置。每杆 10 秒，超时换人并给对手自由球。自己连续两手超时判负，掉线不停表。</p>
      <p>${table.hall ? '五店通票每人 ' + PASS_PRICE + ' 柳币，有效期为现实 1 小时。观战免费，到期可打完当局，不自动续费。' : '萝卜洲免台费。'}陪练和友谊局不计输赢金额。</p>
      <p>柳币局开局前双方确认，各自预留相同金额。赢家收回预留并赢一份，输家失去一份。主动认输按输一局结算。双方互为好友可以自定 10 至 500 柳币。</p>
    </div>`;
  document.body.append(ui);
  const $ = (q) => ui.querySelector(q);
  const pass = $('.pr-pass');
  const head = $('.pr-head'),
    bar = $('.pr-bar'),
    alert = $('.pr-alert'),
    rules = $('.pr-rules');
  let inputs = null,
    account = {},
    pending = '',
    wasValid = false;
  const picker = createStakePicker('pool', () => redraw());
  picker.bind(bar);
  let packet = null,
    timer = 0,
    angleKey = '',
    pointer = null,
    repeat = 0,
    until = 0;
  const clock = setInterval(() => {
    if (packet && table.hall) {
      passText();
      if (wasValid && !validPass()) redraw();
    }
    const time = $('time');
    if (!time) return;
    const sec = Math.max(0, Math.ceil((until - performance.now()) / 1000)) + 's';
    if (time.textContent !== sec) time.textContent = sec;
    time.classList.toggle('pr-low', until - performance.now() < 3200);
  }, 250);
  function flash(text) {
    alert.textContent = text;
    alert.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (alert.hidden = true), 2100);
  }
  function player(side) {
    const g = packet.game,
      n = (packet.result?.names || packet.names)[side],
      group = g?.groups[side];
    const away = !packet.result && packet.offlineSeats?.[side];
    const title = side === (packet.result ? packet.resultSeat : packet.seat) ? '你' : n || '等朋友';
    const warning = away ? '断线' : packet.timeouts?.[side] && !packet.result ? '超时 1 次' : '';
    let foot = group ? '' : `<small>${n ? (g ? '未分色' : '已就位') : '空位'}</small>`;
    if (group) {
      const balls = g.balls.map((p, i) => (p && poolGroup(i) === group ? i : 0)).filter(Boolean);
      foot = `<i class="${group === 2 ? 'pr-stripe' : ''}">${
        balls.length
          ? balls.map((i) => `<span style="--pool:#${poolColor(i).toString(16).padStart(6, '0')}">${i}</span>`).join('')
          : '轮到黑八'
      }</i>
        <small>${poolLabel(group)} · 剩 ${remaining(g.balls, group)}</small>`;
    }
    if (warning) foot = `<small class="pr-warning">${warning}</small>`;
    return `<div class="pr-score${g?.turn === side && !packet.result ? ' pr-turn' : ''}"><b class="${away ? 'pr-away' : ''}">${escape(title)}</b>${foot}</div>`;
  }
  const validPass = () => !table.hall || account.passUntil > performance.now();
  const money = (n) => (n ? (n > 0 ? '+' : '−') + Math.abs(n) + ' 柳币' : '友谊局');
  const intro = (a, b = '') => `<div class="pr-intro"><strong>${escape(a)}</strong><small>${escape(b)}</small></div>`;
  const playing = () => packet?.game?.winner === -1;
  function passText() {
    if (!table.hall) {
      pass.hidden = true;
      return;
    }
    const s = Math.max(0, Math.ceil((account.passUntil - performance.now()) / 1000));
    const stamp = validPass()
      ? `通票 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
      : account.expiresAt
        ? playing() && packet?.seat >= 0
          ? '到期 · 可打完本局'
          : '通票已到期'
        : '进店观战免费';
    const value = `<b>${escape(table.name)}</b><small>${stamp}</small>`;
    if (pass.innerHTML !== value) pass.innerHTML = value;
    pass.hidden = false;
  }
  function lobby() {
    const { seat, names, practice, quote, paid, friends, result } = packet;
    if (quote) {
      if (seat < 0) return '两位球友正在确认金额';
      const yes = quote.confirmed[seat],
        other = quote.confirmed[1 - seat];
      return (
        intro(
          `胜 +${quote.stake}  /  负 −${quote.stake} 柳币`,
          (yes ? '你已同意' : other ? '对方已同意' : '两人都同意后') + ' · 开局各预留一份，认输判负'
        ) +
        btn('reject', '取消') +
        (yes ? '<b>等对方确认</b>' : btn('accept', '确认 ' + quote.stake + ' 柳币', 'primary'))
      );
    }
    if (seat < 0 && names.length >= 2) return intro('两席已满 · 免费观战中', '等有人离桌后可加入');
    if (!validPass()) {
      if (account.purchasing) return intro('正在核对通票');
      if (!account.userId) return intro('免费观战', '登录后可购买五店通票');
      if (pending === 'pay') {
        const balance = Number.isFinite(account.coins) ? '余额 ' + account.coins + ' · ' : '';
        return (
          intro('个人通票 · 现实 1 小时内五店通用', balance + '到期不续费，可打完当局。输赢单算') +
          btn('back', '返回') +
          btn('buy', '确认支付 ' + PASS_PRICE + ' 柳币', 'primary')
        );
      }
      return (
        intro('五店通票 · ' + PASS_PRICE + ' 柳币 / 小时', '打球需个人通票，观战免费') +
        btn('pass', account.expiresAt ? '续一小时' : '购买通票', 'primary')
      );
    }
    if (seat < 0)
      return (
        intro(names.length ? '还差一位球友' : '空桌', '可单人练球，也可以和朋友开局') +
        btn('join', '加入球桌', 'primary')
      );
    if (practice || names.length === 1)
      return (
        intro(
          account.offline ? '单人练球' : '等朋友来拼桌',
          account.offline ? '离线陪练 · 不计输赢金额' : '朋友在同一张桌旁按互动键即可加入'
        ) + btn('practice', practice ? '再练一局' : '和陪练打', 'primary')
      );
    const choices = picker.render(paid && account.paidEnabled, friends);
    const amount = picker.value;
    return (
      choices +
      (picker.editing
        ? ''
        : btn('start', amount ? '发起 ' + amount + ' 柳币局' : result ? '再打友谊局' : '双人开局', 'primary'))
    );
  }
  function askExit() {
    if (!rules.hidden) {
      rules.hidden = true;
      return true;
    }
    if (pending) {
      pending = '';
      redraw();
      return true;
    }
    if (!playing() || packet.settling || packet.seat < 0 || packet.practice) return false;
    pending = 'leave';
    redraw();
    return true;
  }
  function render(msg, input, status) {
    if (packet?.epoch !== msg.epoch || (!packet?.result && msg.result)) {
      picker.reset();
      pending = '';
    }
    packet = msg;
    inputs = input;
    account = status;
    if (validPass() && pending === 'pay') pending = '';
    redraw();
  }
  function redraw() {
    const msg = packet;
    const { game: g, seat, names, motion, quote, result, wager = 0 } = msg;
    const live = playing(),
      mine = live && g.turn === seat && !motion && !msg.settling;
    wasValid = validPass();
    passText();
    let headline = table.hall ? '八球' : escape(table.name);
    let detail = msg.notice || (table.hall ? '台费与输赢分开' : '免台费');
    let deck = '';
    const who = (i) => (seat === i ? '你' : escape(names[i]));
    until = msg.until || 0;
    const sec = `<time>${Math.max(0, Math.ceil((until - performance.now()) / 1000))}s</time>`;
    if (msg.settling) {
      headline = '正在结算';
      detail = '本局已结束，可以离桌';
    } else if (live) {
      headline = motion ? who(g.turn) + '出杆' : `${mine ? '轮到你' : who(g.turn)} · ${label(targetGroup(g))} ${sec}`;
      detail = (wager ? wager + ' 柳币 · ' : '') + (motion ? '球在滚动' : shotMsg(g));
      if (msg.after?.[seat]) detail = '打完离桌 · ' + detail;
      if (pending === 'leave') {
        deck =
          intro(wager ? '认输将失去 ' + wager + ' 柳币' : '认输按负一局结算', '选择打完再走，仍需按时出杆') +
          btn('back', '继续') +
          btn('after', msg.after?.[seat] ? '取消离桌' : '打完这把走') +
          btn('resign', '认输离桌');
      } else if (mine) {
        deck = `<div class="pr-hit"></div>${g.inHand ? btn('place', '摆球') : ''}
          ${btn('view', '贴杆')}${btn('left', '‹')}${btn('right', '›')}
          <label class="pr-power"><input aria-label="出杆力度" type="range" min="3" max="100" value="${Math.round(inputs.power * 100)}"><output></output></label>
          ${btn('shoot', '出杆', 'primary')}`;
      } else if (!motion) deck = seat < 0 ? '免费观战中' : '等对方出杆';
    } else {
      if (quote) {
        headline = '确认金额 ' + sec;
        detail = '超时取消，不扣款';
      } else if (result) {
        const won = msg.resultSeat === result.winner;
        headline =
          (won ? '你赢了' : msg.resultSeat >= 0 ? '你输了' : escape(result.names[result.winner]) + '赢了') +
          (result.stake && msg.resultSeat >= 0 ? '  ' + money(won ? result.stake : -result.stake) : '');
        detail = msg.notice || result.reason + (result.stake ? ' · 已结算' : ' · 友谊局');
      } else if (names.length === 2 && seat >= 0) {
        headline = '两位已到齐';
        detail = msg.notice || (picker.value ? '双方确认才开局' : '友谊局无输赢金额');
      }
      deck = inputs.departure ? '即将离桌' : lobby();
    }
    if (!account.connected || account.reconnecting) {
      deck = live ? '正在重连，倒计时继续' : '等待连接球房';
    }
    head.innerHTML =
      player(0) +
      `<div class="pr-state"><b class="${mine ? 'active' : ''}">${headline}</b><small>${escape(detail)}</small></div>` +
      player(1);
    bar.classList.toggle('pr-lobby', !live || pending === 'leave');
    bar.hidden = !deck;
    bar.innerHTML = deck;
    angleKey = '';
    if (mine && $('.pr-hit')) feedback(inputs, lastHit);
  }
  let lastHit = 0;
  function feedback(input, hit) {
    lastHit = hit;
    const g = packet.game;
    const next = [input.closeUp, input.placing, hit, input.power, input.pending].join('/');
    if (next === angleKey || !$('.pr-hit')) return;
    angleKey = next;
    const lang = input.placing ? '点空位放白球' : hit ? `先碰 ${hit} 号` : '先碰库边';
    const target = $('.pr-hit');
    target.classList.toggle('pr-warn', !!hit && !legalFirst(hit, targetGroup(g)));
    target.innerHTML = `<b>${lang}</b><small>${input.closeUp ? '左右拖动转向' : '点台面或拖动瞄准'}</small>`;
    const level = Math.round(input.power * 100);
    $('output').textContent = level + '%';
    $('input').value = String(level);
    $('[data-pool="view"]').textContent = input.closeUp ? '俯视' : '贴杆';
    const place = $('[data-pool="place"]');
    if (place) place.textContent = input.placing ? '取消' : '摆球';
    $('[data-pool="shoot"]').disabled = input.placing || input.pending;
  }
  function stop() {
    pointer = null;
    clearInterval(repeat);
    repeat = 0;
  }
  ui.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointer !== null) return;
    const b = e.target.closest('[data-pool]');
    if (b) {
      const action = b.dataset.pool;
      if (action === 'left' || action === 'right') {
        actions.command(action);
        pointer = e.pointerId;
        b.setPointerCapture(pointer);
        repeat = setInterval(() => actions.command(action), 55);
      }
      return;
    }
    if (e.target !== ui || !rules.hidden || pending) return;
    e.preventDefault();
    pointer = e.pointerId;
    ui.setPointerCapture(pointer);
    actions.pointer(e, true);
  });
  ui.onpointermove = (e) => {
    if (e.pointerId === pointer && !repeat) actions.pointer(e, false);
  };
  ui.onpointerup = ui.onpointercancel = ui.onlostpointercapture = stop;
  ui.oninput = (e) => {
    if (e.target.type === 'range') actions.power(Number(e.target.value) / 100);
  };
  ui.onclick = (e) => {
    const b = e.target.closest('[data-pool]');
    if (!b || b.disabled) return;
    const key = b.dataset.pool;
    if (key === 'help') rules.hidden = !rules.hidden;
    else if (key === 'close') actions.close();
    else if (key === 'pass') {
      pending = 'pay';
      redraw();
    } else if (key === 'back') {
      pending = '';
      redraw();
    } else if (key !== 'left' && key !== 'right') {
      pending = '';
      actions.command(key, key === 'start' ? picker.value : 0);
    }
  };
  function keydown(e) {
    if (e.target.matches?.('[data-stake-edit] input')) return;
    const key = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'raise',
      ArrowDown: 'lower',
      Space: 'shoot',
      KeyV: 'view',
      KeyB: 'place',
    }[e.code];
    if (!key) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!rules.hidden || pending || (e.repeat && ['shoot', 'view', 'place'].includes(key))) return;
    actions.command(key);
  }
  window.addEventListener('keydown', keydown, true);
  return {
    render,
    feedback,
    askExit,
    flash,
    dispose() {
      stop();
      clearInterval(clock);
      clearTimeout(timer);
      window.removeEventListener('keydown', keydown, true);
      ui.remove();
    },
  };
}
