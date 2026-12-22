'use strict';
function ClubTable(api){
 const {$,icon,esc,room,me,game,kind,act,toast,playTone,hide,text,blocked}=api;
 const R=CampusRules,board=$('board'),ctx=board.getContext('2d'),bg=document.createElement('canvas');
 const tau=Math.PI*2;
 let real=false;
 let pick=-1,point=-1,focus=-1,reachable=[],key='',last=-1,selected=new Set(),hint=-1,opts=[],drag=null,sent=0;
 const suits=['♠','♥','♣','♦'];
 const chessNames=['','帅仕相马车炮兵','将士象马车炮卒'];
 const isChess=()=>kind()==='chess',cols=()=>isChess()?9:15,rows=()=>isChess()?10:15;
 const reverse=()=>isChess()&&me()!==game().first;
 const grid=()=>isChess()?{pad:69,gap:108,w:1002,h:1110}:{pad:53,gap:66,w:1030,h:1030};
 function xy(index){
  const {pad,gap}=grid(),i=reverse()?89-index:index;
  return [pad+i%cols()*gap,pad+Math.floor(i/cols())*gap]
 }
 function cell(e){
  const r=board.getBoundingClientRect(),a=(e.clientX-r.left)*board.width/r.width,b=(e.clientY-r.top)*board.height/r.height,{pad,gap}=grid();
  const u=Math.round((a-pad)/gap),v=Math.round((b-pad)/gap);
  if(!R.valid(u,cols())||!R.valid(v,rows()))return -1;
  const k=u+v*cols();return reverse()?89-k:k
 }
 function spot(c,x,y,r,fill,stroke,w=1){
  c.beginPath();c.arc(x,y,r,0,tau);if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
 }
 function seg(c,x1,y1,x2,y2,color='#563015',w=2){
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke()
 }
 function background(){
  const cls=kind();if(key===cls)return;key=cls;
  const {pad:p,gap:a,w,h}=grid();board.width=bg.width=w;board.height=bg.height=h;
  const c=bg.getContext('2d'),C=cols(),H=rows(),right=w-p,bottom=h-p;
  const gradient=c.createLinearGradient(0,0,w,h);gradient.addColorStop(0,'#f6d092');gradient.addColorStop(.31,'#f3c684');gradient.addColorStop(.71,'#e6af6d');gradient.addColorStop(1,'#edbe82');
  c.fillStyle='#653d25';c.fillRect(0,0,w,h);
  c.fillStyle=gradient;c.fillRect(12,12,w-24,h-24);
  c.save();c.beginPath();c.rect(12,12,w-24,h-24);c.clip();
  let seed=43;const roll=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  for(let j=0;j<737;j++){
   const z=roll()*h,u=roll()*3.8;
   c.strokeStyle=j%2?'rgba(115,63,22,.053)':'rgba(255,253,210,.17)';c.lineWidth=roll()*2+.24;
   c.beginPath();c.moveTo(0,z);
   for(let k=1;k<18;k++)c.lineTo(k*w/17,z+u*Math.cos(k*.43+z*.019)+roll()*1.76);
   c.stroke()
  }
  c.restore();
  for(let [r,color,line]of [[7,'#c29b61',2],[15,'#94633b',3],[20,'#f9d798',2],[p-10,'#744224',3.5]]){
   c.strokeStyle=color;c.lineWidth=line;c.strokeRect(r,r,w-2*r,h-2*r)
  }
  for(let y=0;y<H;y++)seg(c,p,p+a*y,right,p+a*y,'#613a22',isChess()?2.52:1.93);
  for(let x=0;x<C;x++){
   if(isChess()&&x>0&&x<8){
    seg(c,p+a*x,p,p+a*x,p+a*4);seg(c,p+a*x,p+a*5,p+a*x,bottom)
   }else seg(c,p+a*x,p,p+a*x,bottom,'#613a22',isChess()?2.5:1.9)
  }
  if(isChess()){
   for(let s of [0,7]){
    seg(c,p+3*a,p+a*s,p+5*a,p+a*(s+2));seg(c,p+5*a,p+a*s,p+3*a,p+a*(s+2))
   }
   for(const row of [2,3,6,7])for(const col of (row===2||row===7?[1,7]:[0,2,4,6,8])){
    const x=p+col*a,y=p+row*a;
    for(let sx of [1,-1])for(let sy of [1,-1]){
     if(col+sx<0||col+sx>8)continue;
     seg(c,x+sx*9,y+sy*9,x+sx*25,y+sy*9,'#784220',3);
     seg(c,x+sx*9,y+sy*9,x+sx*9,y+sy*25,'#784220',3)
    }
   }
   c.fillStyle='#65341f';c.font='bold 57px KaiTi,STKaiti,serif';c.textAlign='center';c.textBaseline='middle';
   c.fillText('楚　河',p+a*2,h/2+3);c.fillText('汉　界',p+a*6,h/2+3);
   for(let x=0;x<9;x++){
    c.font='24px KaiTi,serif';c.fillText('九八七六五四三二一'[x],p+x*a,h-32);c.fillText(String(x+1),p+x*a,34)
   }
  }else{
   for(let [x,y] of [[3,3],[3,11],[11,3],[11,11],[7,7]])spot(c,p+x*a,p+y*a,6,'#442c1b');
   c.textAlign='center';c.textBaseline='middle';c.fillStyle='#754229';c.font='bold 16px Arial';
   for(let j=0;j<15;j++){c.fillText('ABCDEFGHJKLMNOP'[j],p+j*a,h-30);c.fillText(String(15-j),30,p+j*a)}
  }
 }
 function stone(x,y,color,alpha=1){
  ctx.save();ctx.globalAlpha=alpha;
  const black=color===1;
  const grad=ctx.createRadialGradient(x-10,y-12,1,x-2,y-3,32);
  grad.addColorStop(0,black?'#657688':'#fff');grad.addColorStop(.35,black?'#283039':'#fbfcf9');grad.addColorStop(.82,black?'#10191e':'#e6e6db');grad.addColorStop(1,black?'#050908':'#a2aba5');
  ctx.shadowColor='#43200996';ctx.shadowBlur=6;ctx.shadowOffsetY=5;ctx.shadowOffsetX=3;
  spot(ctx,x,y,29.95,grad,black?'#0e1112':'#aba18c',1.2);ctx.restore()
 }
 function piece(x,y,p){
  const red=p>0,ink=red?'#a9291b':'#203338',r=47;
  ctx.save();ctx.shadowColor='#65321789';ctx.shadowBlur=9;ctx.shadowOffsetX=3;ctx.shadowOffsetY=8;
  spot(ctx,x,y+4,r,'#95562f','#77492a',2);ctx.restore();
  const fill=ctx.createLinearGradient(x-r,y-r,x+r,y+r);fill.addColorStop(0,'#fff1c6');fill.addColorStop(.55,'#ffdfa1');fill.addColorStop(1,'#d6a565');
  spot(ctx,x,y-1,r,fill,'#985823',2);spot(ctx,x,y-2,41,null,ink,2.2);spot(ctx,x,y-2,37,null,ink,1.2);
  const name=chessNames[red?1:2][Math.abs(p)-1];ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 59px KaiTi, STKaiti, SimSun, serif';
  ctx.fillStyle='#fff6ce';ctx.fillText(name,x+1,y+3);ctx.fillStyle=ink;ctx.fillText(name,x,y+1)
 }
 function paint(){
  const g=game();if(!g?.board)return;
  background();if(real){api.field()?.table(g,bg,reverse(),pick,reachable,point);return}ctx.drawImage(bg,0,0);
  const chess=isChess();
  if(chess&&g.last){
   const [a,b]=g.last.map(xy);seg(ctx,...a,...b,'#b547317f',8);spot(ctx,...a,13,'#bf4c2cce','#fff3ca',3)
  }
  g.board.forEach((v,i)=>{if(v)chess?piece(...xy(i),v):stone(...xy(i),v)});
  if(chess){
   if(g.last)spot(ctx,...xy(g.last[1]),51,null,'#bb532d',4);
   if(g.check)spot(ctx,...xy(g.board.indexOf(R.side(g))),51,'#da49341f','#c0342a',6);
   if(pick>=0)spot(ctx,...xy(pick),51,null,'#0a745d',7);
   for(const k of reachable){
    if(g.board[k])spot(ctx,...xy(k),49,'#e4513522','#f7492e',7);
    else spot(ctx,...xy(k),15,k===point?'#084a37':'#176849c9','#fff2cc',3)
   }
  }else{
   if(g.last!==null)spot(ctx,...xy(g.last),11,null,'#f0693d',5);
   if(point>=0&&!g.end&&!g.board[point]&&g.turn===me())stone(...xy(point),1+(me()^g.first),.51);
   if(g.line){const a=xy(g.line[0]),b=xy(g.line.at(-1));seg(ctx,...a,...b,'#f66b33',7);for(const i of g.line)spot(ctx,...xy(i),31,null,'#ed552a',3)}
  }
  if(focus>=0)spot(ctx,...xy(focus),chess?49:32,null,'#0b8097',4)
 }
 function allowed(){
  if(blocked()||game().end||room().ask)return false;
  if(game().turn!==me()){toast('请等对方走完',900);return false}
  if(sent&&last===game().step&&performance.now()-sent<80)return false;
  return true
 }
 function choose(i){
  if(!allowed()||i<0)return;
  const g=game();
  if(!isChess()){
   if(g.board[i])return;
   sent=performance.now();act('put',{at:i})
  }else{
   if(g.board[i]*R.side(g)>0){
    pick=i===pick?-1:i;reachable=[];
    for(let j=0;j<90;j++)if(R.legal(g.board,pick,j,R.side(g)))reachable.push(j);
    if(pick>=0&&!reachable.length)toast('这枚棋子当前没有合法走法',1160);
    playTone('tap')
   }else if(pick>=0&&reachable.includes(i)){
    act('move',{from:pick,to:i});sent=performance.now();pick=-1;reachable=[]
   }else if(pick>=0){toast('请点绿色落点或可吃的棋子',1040)}
  }
  paint()
 }
 function view3D(on){
  real=!!on;const field=api.field();
  if(real&&!field?.ready()){real=false;toast('本设备暂时使用平面棋盘');return}
  field?.switchBoard(real);
  $('arena').classList.toggle('real',real);
  $('tableCam').textContent=real?'平面':'立体';
  $('tableCam').setAttribute('aria-pressed',String(real));point=-1;
  if(game()?.board)paint()
 }
 $('tableCam').onclick=()=>view3D(!real);
 window.addEventListener('keydown',e=>{if(!e.repeat&&e.code==='KeyT'&&game()?.board&&!api.modal()&&!e.ctrlKey&&!e.altKey)view3D(!real)});
 $('boardzone').onpointermove=e=>{
  if(!real||e.pointerType!=='mouse'||e.target!==$('boardzone'))return;
  const n=api.field()?.tile(e)??-1;if(n!==point){point=n;paint()}
 };
 $('boardzone').onpointerup=e=>{
  if(!real||e.button!==0||e.target!==$('boardzone'))return;
  point=-1;choose(api.field()?.tile(e)??-1)
 };
 board.onpointermove=e=>{if(e.pointerType!=='mouse')return;const i=cell(e);if(i!==point){point=i;paint()}};
 board.onpointerleave=()=>{point=-1;paint()};
 board.onpointerup=e=>{if(e.button!==0)return;focus=-1;point=-1;choose(cell(e))};
 board.onkeydown=e=>{
  const v={ArrowUp:-cols(),ArrowDown:cols(),ArrowLeft:-1,ArrowRight:1};
  if(e.code in v){e.preventDefault();focus=focus<0?(isChess()?67:112):Math.min(rows()*cols()-1,Math.max(0,focus+v[e.code]*(reverse()?-1:1)));paint()}
  if(e.code==='Space'||e.code==='Enter'){e.preventDefault();choose(focus)}
 };
 board.onblur=()=>{focus=-1;paint()};
 function card(c,j,mode){
  const rank=R.rank(c),joker=rank>12,suit=rank===13?'☆':rank===14?'★':suits[c%4],red=joker?rank===14:c%2===1,num=R.ranks[rank];
  const id=mode==='hand'?' data-card="'+c+'" aria-label="'+suit+num+'" aria-pressed="'+selected.has(c)+'"':'';
  const tag=mode==='hand'?'button':'span',big=joker?'王':suit;
  return '<'+tag+id+' class="card '+mode+(red?' crimson':'')+(joker?' joker':'')+(mode==='hand'&&selected.has(c)?' up':'')+'" style="--j:'+j+'"><div><b>'+num+'</b><i>'+suit+'</i></div><em>'+big+'</em></'+tag+'>'
 }
 function row(cards,mode='pile'){
  return '<div class="cardrow '+mode+'row" style="--n:'+cards.length+'">'+cards.map((c,j)=>card(c,j,mode)).join('')+'</div>'
 }
 function cardButton(cmd,label,main=false,disabled=false){
  return '<button data-cardcmd="'+cmd+'" class="'+(main?'gold':'bare')+'" '+(disabled?'disabled':'')+'>'+label+'</button>'
 }
 function handCards(){
  const g=game();if(!g?.hand)return;
  const split=innerWidth<595&&(innerWidth<490||innerHeight>410)&&g.hand.length>11?Math.ceil(g.hand.length/2):0;
  $('cards').classList.toggle('two',!!split);
  $('cards').innerHTML=split?row(g.hand.slice(0,split),'hand')+row(g.hand.slice(split),'hand'):row(g.hand,'hand')
 }
 function updateSelected(){
  for(const el of $('cards').querySelectorAll('.hand')){
   const yes=selected.has(+el.dataset.card);el.classList.toggle('up',yes);el.setAttribute('aria-pressed',String(yes))
  }
  const g=game();if(!g?.hand)return;
  const active=g.turn===me()&&!g.end,playing=g.phase==='play',list=[...selected],comb=R.pattern(list);
  let msg='',actions='';
  if(g.end){msg='本局已结束'}
  else if(!active)msg=playing?'对方正在出牌。可以先选好手牌。':'等待对方叫分';
  else if(!playing){
   msg=g.round>1?'双方都不叫，已重新发牌':'每人 17 张，封存 17 张，底牌 3 张';
   actions=cardButton('bid0','不叫');
   for(let j=g.stake+1;j<=3;j++)actions+=cardButton('bid'+j,j+' 分',j===3)
  }else{
   const ok=R.beats(comb,g.lead?.pattern);
   msg=list.length?(comb?comb.name+(ok?'　已选 '+list.length+' 张':'　压不过上家的牌'):'已选 '+list.length+' 张　请调整牌型'):g.lead?'跟牌或选择不要，点提示查看可出的牌':'你领出。点选或横向滑过手牌。';
   if(g.lead)actions+=cardButton('pass','不要');
   actions+=cardButton('reset','重选',false,!list.length)+cardButton('hint','提示')+cardButton('play','出牌',true,!ok)
  }
  $('cardActions').innerHTML=actions;text('handTip',msg)
 }
 function renderCards(){
  const g=game(),opp=1-me();
  $('bottom').innerHTML='<span>底牌</span>'+(g.bottom.length?row(g.bottom,'base'):'<b class="back"></b>'.repeat(3));
  $('stakes').innerHTML='<strong>'+(g.stake?g.stake+' 分':'叫地主')+'</strong>'+(g.phase==='play'?'<span>× '+g.mult+' 倍</span>':'');
  const count=g.counts[opp];
  $('foeHand').innerHTML='<span class="bunch" style="--count:'+count+'">'+'<b class="back"></b>'.repeat(count)+'</span><span>对手剩 '+count+' 张</span>';
  const bid=i=>g.bid[i]===null?'':g.bid[i]===0?'不叫':'叫 '+g.bid[i]+' 分';
  const trick=i=>{
   const t=g.trail[i],who=i===me()?'我':esc(room().players[i].name);
   if(g.phase==='bid')return '<div class="bidding">'+who+'　'+(bid(i)||(g.turn===i?'叫分中':'等候'))+'</div>';
   if(!t)return '';
   return '<div class="played"><span>'+who+'　'+(t.pass?'不要':t.pattern.name)+'</span>'+(t.pass?'':row(t.cards))+'</div>'
  };
  let mid=trick(opp)+trick(me());
  if(!mid)mid='<div class="bidding">'+esc(room().players[g.lord].name)+' 叫得 '+g.stake+' 分，地主先出</div>';
  $('trick').innerHTML=mid;
  handCards();updateSelected()
 }
 function chooseCard(id,value){
  if(value)selected.add(id);else selected.delete(id);
  hint=-1;updateSelected();playTone('tap')
 }
 $('cards').onpointerdown=e=>{
  const node=e.target.closest('[data-card]');if(!node||blocked()||game().phase!=='play'||game().end||drag||e.button!==0)return;
  e.preventDefault();const id=+node.dataset.card;
  drag={id:e.pointerId,on:!selected.has(id),last:id,origin:node.parentElement,visited:new Set([id])};
  $('cards').setPointerCapture(e.pointerId);chooseCard(id,drag.on)
 };
 $('cards').onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const n=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-card]');
  if(!n||drag.origin!==n.parentElement)return;
  const id=+n.dataset.card;if(id===drag.last)return;
  const a=game().hand.indexOf(drag.last),b=game().hand.indexOf(id);
  for(let j=Math.min(a,b);j<=Math.max(a,b);j++){
   const key=game().hand[j];if(drag.visited.has(key))continue;
   drag.visited.add(key);if(drag.on)selected.add(key);else selected.delete(key)
  }
  drag.last=id;updateSelected();playTone('tap')
 };
 $('cards').onlostpointercapture=$('cards').onpointerup=$('cards').onpointercancel=()=>drag=null;
 $('cards').onclick=e=>{
  if(e.detail||blocked()||game().phase!=='play')return;
  const t=e.target.closest('[data-card]');if(t)chooseCard(+t.dataset.card,!selected.has(+t.dataset.card))
 };
 $('cardActions').onclick=e=>{
  const b=e.target.closest('[data-cardcmd]');if(!b||!allowed()||b.disabled)return;
  const cmd=b.dataset.cardcmd,g=game();
  if(cmd.startsWith('bid'))act('bid',{value:Number(cmd.at(-1))});
  if(cmd==='pass')act('pass');
  if(cmd==='reset'){hint=-1;selected.clear();updateSelected()}
  if(cmd==='play'&&R.beats(R.pattern([...selected]),g.lead?.pattern))act('play',{cards:[...selected]});
  if(cmd==='hint'){
   if(!opts.length){toast('没有可压过的牌，请点不要');return}
   hint=(hint+1)%opts.length;selected=new Set(opts[hint]);updateSelected()
  }
 };
 function render(){
  const g=game();if(!g||!g.board&&!g.hand)return;
  if(g.step!==last){
   pick=-1;reachable=[];point=-1;hint=-1;opts=[];drag=null;
   if(g.hand){if(g.turn!==me()||g.phase!=='play'||g.end)selected.clear();
    else{selected=new Set([...selected].filter(c=>g.hand.includes(c)));opts=R.hints(g.hand,g.lead?.pattern)}
   }
   last=g.step;sent=0
  }
  if(g.hand)renderCards();else{
   paint();const n=g.board.filter(Boolean).length;
   text('moveLabel',g.end?g.end.why:isChess()?(g.check?'将军！':pick<0?'点选棋子':'点亮处走棋'):'第 '+(n+1)+' 手');
   for(const b of $('boardControls').querySelectorAll('button'))b.disabled=!!g.end
  }
 }
 function start(){real=false;api.field()?.switchBoard(false);$('arena').classList.remove('real');$('tableCam').textContent='立体';key='';last=-1;focus=pick=point=-1;hint=-1;selected.clear();opts=[];drag=null;reachable=[];sent=0}
 return {render,start}
}

