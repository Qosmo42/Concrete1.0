import { newBoard, movePiece, getDarkChessLegalTargets, computerPlay } from '../../game/arcade/BoardRules.js';

const sides = { white:'白', black:'黑', red:'红' };
const clock = () => performance.now();
const coords = (idx, n) => 'ABCDEFGHJKLMNOP'[idx%n] + (Math.floor(idx/n)+1);

// 明确区分预览与提交。真人局不本地预判胜负，对局快照由房间给出。
export function createArcadeTable({ host, station, multiplayer, sound, close, show, completed, syncPosition }) {
  const five = station.kind === 'gomoku', n = five ? 15 : 8;
  let g = null, net = false, index = 0, id = null, timer = null, pending = false;
  let picked = -1, move = null, names = [], expiry = 0, finished = false, live = true, lastSecond = -1;
  const el = document.createElement('section');
  el.className = 'lz-tbl ' + (five?'five':'dark');
  const buttons = [];
  el.innerHTML = `<div class="lz-tbl-main">
      <div class="lz-tbl-h"><b>${station.name}</b><span data-t="mode"></span>
        <button type="button" data-t="leave" aria-label="离开棋桌">离席</button></div>
      <div class="lz-tbl-surface"><div class="lz-tbl-grid" role="group" aria-label="${station.shortName}棋盘"></div></div>
    </div>
    <aside>
      <div class="lz-tbl-players"><div data-t="p0"></div><div data-t="p1"></div></div>
      <div class="lz-tbl-turn"><strong data-t="status" role="status"></strong><b data-t="seconds"></b></div>
      <div class="lz-tbl-info" data-t="info"></div>
      <div class="lz-tbl-detail" data-t="detail"></div>
      <div class="lz-tbl-nav"><button type="button" data-t="cancel">撤选</button>
        <button type="button" data-t="confirm" class="primary">确认</button></div>
    </aside>
    <div data-t="overlay" hidden><div><b data-t="message"></b><p data-t="sub"></p>
      <button type="button" data-t="no">继续</button>
      <button type="button" class="primary" data-t="yes">离席</button></div></div>`;
  const v = Object.fromEntries(Array.from(el.querySelectorAll('[data-t]'), x => [x.dataset.t,x]));
  const grid = el.querySelector('.lz-tbl-grid');
  let decision = null;
  function ask(message, sub, action, yes, no, noLabel = '继续') {
    decision = yes;
    v.overlay.hidden = false;
    v.message.textContent = message;
    v.sub.textContent = sub;
    v.yes.textContent = action;
    v.no.hidden = !no;
    v.no.textContent = noLabel;
    v.no.onclick = no;
    v.yes.onclick = yes;
  }
  function resume() { v.overlay.hidden = true; decision = null; }
  function end(message, detail) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    for (const b of buttons) b.disabled = true;
    v.seconds.textContent = '';
    v.status.textContent = message;
    v.info.textContent = detail;
    v.cancel.textContent = '回大厅';
    v.cancel.disabled = false;
    v.confirm.disabled = false;
    v.confirm.textContent = '再来一局';
    resume();
    if (g?.end && g.ply>=5 && !['离开棋桌','认输离席','落子超时','对弈区维护中'].includes(g.end.reason)) completed();
  }
  function escape() {
    if (finished || !g) return close();
    if (decision) return resume();
    ask('离开这局棋？',net?'正在对弈，离席将判认输。':'本局陪练进度会结束。',net?'认输离席':'离席',close,resume);
  }
  function myTurn() { return live && g && !g.end && !pending && !finished && g.turn === index; }
  function pick(i) {
    if (!myTurn() || decision) return;
    if (move && (move.to ?? move.from) === i) return confirm();
    const p = g.cells[i];
    if (five) {
      if (p) return;
      move = { action:'place', to:i };
    } else if (picked !== -1 && getDarkChessLegalTargets(g.cells,picked).includes(i)) {
      move = { action:'move', from:picked, to:i };
    } else if (p && !p.revealed) {
      picked = -1;
      move = { action:'flip', from:i };
    } else {
      picked = p?.revealed && p.side === g.sides[index] && picked !== i ? i : -1;
      move = null;
    }
    sound?.playUiClick?.();
    draw();
  }
  function confirm() {
    if (decision) return;
    if (finished) return show();
    if (!myTurn() || !move) return;
    if (net) {
      if (!multiplayer.sendArcade({ op:'move', id, ply:g.ply, move })) return offline();
      pending = true;
      draw();
    } else if (movePiece(g,move)) {
      step();
      if (!g.end) timer = setTimeout(() => {
        if (!live || finished || g.end) return;
        const reply = computerPlay(g);
        if (reply && movePiece(g,reply)) step();
      }, 510);
    }
  }
  function step() {
    sound?.playUiClick?.();
    picked = -1; move = null; pending = false;
    draw();
    if (g.end) {
      const result = g.end.winner == null ? '和棋' : g.end.winner === index ? '你赢了' : '对手获胜';
      end(result, g.end.reason + ' · 共 ' + g.ply + ' 手');
    }
  }
  function draw() {
    if (!g || !live) return;
    const mine = myTurn();
    el.dataset.side = g.sides[index] || '';
    const options = picked < 0 ? [] : getDarkChessLegalTargets(g.cells,picked);
    for(let i=0;i<buttons.length;i++) {
      const p = g.cells[i], b = buttons[i];
      const side = five ? p===1?'black':p===2?'white':'' : p ? p.revealed?p.side:'down':'';
      const candidate = (move?.to ?? move?.from) === i;
      const star = five && [3,7,11].includes(i%15) && [3,7,11].includes(Math.floor(i/15));
      const classes = [side, candidate?'pick':'', g.last?.to===i?'last':'', g.line.includes(i)?'line':'',
        star?'star':'', picked===i?'origin':'',options.includes(i)?'legal':''].join(' ').trim();
      b.disabled = !mine || (five && !!p);
      if(b.className !== classes) b.className = classes;
      const glyph = five ? '' : p ? p.revealed ? p.label : '◆' : '';
      if (b.firstChild.textContent !== glyph) b.firstChild.textContent = glyph;
      b.setAttribute('aria-label',coords(i,n)+' '+(side==='down'?'暗子':side?sides[side]+glyph:'空位'));
    }
    names.forEach((name,i)=>{
      const e=v['p'+i];
      e.textContent = (index===i?'我':name) + ' · ' + (sides[g.sides[i]] || '待定');
      e.title = name;
      e.classList.toggle('playing',g.turn===i&&!g.end);
    });
    v.status.textContent = pending?'已提交':mine?'轮到你':'对手思考中';
    const last=g.last;
    v.detail.textContent = last ? '第 '+g.ply+' 手 · '+(last.action==='flip'?'翻出 '+last.label:last.taken?'吃 '+last.taken:coords(last.to,n))+
      (five?'':'　已吃 '+(g.captures[index].join('')||'无')) : five?'连成横、竖或斜向五子即可获胜':'第一枚翻开的棋子确定双方颜色';
    v.info.textContent = move ? (move.action==='flip'?'翻开 ':move.action==='move'?'走到 ':'落在 ')+coords(move.to ?? move.from,n)+' · 再点一次确认'
      : !mine?'请等对手落子':five?'选择交叉点，再点一次确认':picked<0?'翻开暗子或选择己方棋子':'选择提示位置移动或吃子';
    v.cancel.disabled = !mine || (!move && picked<0);
    v.confirm.disabled = !mine || !move;
    v.confirm.textContent = !move?'确认':move.action==='flip'?'翻开棋子':move.action==='move'?'确认走棋':'确认落子';
  }
  function start(online) {
    host.replaceChildren(el);
    for(let i=0;i<(five?225:32);i++) {
      const b=document.createElement('button');
      b.type='button'; b.dataset.cell=String(i); b.appendChild(document.createElement('span'));
      b.onclick=()=>pick(i); grid.appendChild(b); buttons.push(b);
    }
    net=online;
    v.mode.textContent=net?'真人同桌':'单人陪练';
    v.leave.onclick=escape;
    v.confirm.onclick=confirm;
    v.cancel.onclick=()=>{ if(finished) return close(); picked=-1; move=null; draw(); };
    if (!net) {
      g=newBoard(station.kind);
      names=['我','陪练'];
      draw();
      return;
    }
    v.status.textContent='正在入座';
    for (const b of buttons) b.disabled = true;
    v.confirm.disabled = v.cancel.disabled = true;
    v.p0.textContent = '我 · 先手';
    v.p1.textContent = '空席';
    syncPosition();
    if (!multiplayer.sendArcade({ op:'join', table:station.id })) return offline();
    timer=setTimeout(()=>{ if (!id) show('未能入座，请重试'); },6000);
  }
  function receive(m) {
    if (!net || !live || finished) return;
    if (m.op==='closed' && m.id===id) return show(m.reason);
    if (m.op==='error' && (!m.table || m.table===station.id)) return show(m.reason);
    if (m.op!=='table'||m.table!==station.id || (id&&m.id!==id)) return;
    clearTimeout(timer);
    id=m.id; index=m.index; names=m.names;
    expiry=clock()+m.ms;
    if(!m.board) {
      v.status.textContent='正在等棋友';
      v.info.textContent='朋友走到 '+station.code+' 桌，选「加入同桌」即可开始。';
      v.confirm.disabled=true;
      v.cancel.disabled=true;
      return;
    }
    g=m.board;
    step();
  }
  function update() {
    if (!net || !id || !live || finished) return;
    const left=Math.max(0,Math.ceil((expiry-clock())/1000));
    if (lastSecond!==left) {
      lastSecond=left;
      v.seconds.textContent=left+' 秒';
      v.seconds.dataset.urgent=String(left<=10);
    }
  }
  function offline() {
    if(net && live && !finished) end('连接中断','本局已经结束，可返回大厅重新入座。');
  }
  function dispose() {
    live=false; clearTimeout(timer);
    if(net && id && !finished) multiplayer.sendArcade({op:'leave',id});
    el.remove();
  }
  return { start, escape, confirm, receive, offline, update, dispose };
}
