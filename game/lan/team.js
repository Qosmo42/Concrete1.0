'use strict';
function ClubFive(api){
 const {$,game,room,me,kind,send,hide,text,blocked,playTone,field,icon,toast}=api;
 const C=$('overview').getContext('2d'),roles=CampusRules.positionNames;
 const names={frog:'奶蛙',little:'小奶蛙',mouse:'奶鼠',pink:'普通奶粉',soy:'豆奶'};
 const hues=['#2ce3b2','#ff8c63'];
 const here=()=>kind()==='full',data=()=>game(),side=()=>data().teams[me()];
 const myNo=()=>data()?.control?.[me()],mine=()=>data()?.p[myNo()];
 const enabled=()=>here()&&data()&&!blocked()&&!room().delay&&!['point','break'].includes(data().phase);
 const clock=x=>{const n=Math.max(0,Math.ceil(x));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
 const quarter=g=>g.quarter>4?'加时 '+(g.quarter-4):'第 '+g.quarter+' 节';
 let lensNotice='',lensUntil=0;
 let mode='',firstSlot=-1,expire=0,labels='',lastScore='',lastNum='',lastBounce=-1,sideCam=true,teamSprint=false,pointer=null,sendAxis=null;
 function modeRequest(mode,len){if(me()===0&&here())send('teamMode',{mode,length:Number(len)})}
 for(const el of $('teamSetup').children)el.onclick=()=>modeRequest(el.dataset.mode,room().fullLength);
 $('quarterLength').onchange=()=>modeRequest(room().fullMode,$('quarterLength').value);
 function lobby(){
  hide('teamMode',!here());
  if(!here())return;
  const r=room(),locked=me()!==0;
  for(const e of $('teamSetup').children){
   e.disabled=locked;e.classList.toggle('active',e.dataset.mode===r.fullMode);e.setAttribute('aria-pressed',String(e.dataset.mode===r.fullMode))
  }
  $('quarterLength').value=String(r.fullLength);$('quarterLength').disabled=locked;
  text('teamExplain',(r.fullMode==='coop'?'两人加入青队，迎战电脑队。':'房主带青队，朋友带橙队。')+(locked?'由房主设置赛制。':'修改赛制后双方重新准备。'))
 }
 function command(key,slot,from){
  if(!enabled())return false;
  send('act',{key,slot,from,serial:game().serial});return true
 }
 function setMode(m){
  mode=m;firstSlot=-1;labels='';expire=m?performance.now()+6000:0;$('pickMate').classList.toggle('choosing',!!m);
  for(const e of $('tactics').children)e.classList.toggle('chosen',e.dataset.fn===(m==='pairSwap'?'swap':m));
  if(here()&&data()&&data().p)lineup(data())
 }
 function task(key){
  if(!enabled())return;
  if(key==='swap'||key==='passTo'){
   if(key==='passTo'&&game().holder!==myNo()){toast('持球时按 X，再选一个队友号码');return}
   if(key==='swap'&&mode==='swap'){setMode('pairSwap');return}
   setMode(mode===key||key==='swap'&&mode==='pairSwap'?'':key);return
  }
  setMode('');command(key)
 }
 function choose(n){
  if(!enabled())return;
  if(mode==='pairSwap'){
   if(firstSlot<0){firstSlot=n;expire=performance.now()+6000;lineup(data());return}
   if(n!==firstSlot)command('pairSwap',n,firstSlot);
   setMode('');return
  }
  const p=mine();if(n===p.slot){setMode('');return}
  command(mode||'pick',n);setMode('')
 }
 function key(e){
  if(e.repeat)return false;
  if(e.code==='Escape'&&mode){e.stopImmediatePropagation();setMode('');return true}
  const match=/^(?:Digit|Numpad)([1-5])$/.exec(e.code);
  if(match){choose(+match[1]-1);return true}
  const k={KeyQ:'switch',KeyX:'passTo',KeyE:'swap',KeyF:'screen',KeyR:'plan'}[e.code];
  if(k){task(k);return true}
  return false
 }
 $('lineup').onclick=e=>{const b=e.target.closest('[data-slot]');if(b)choose(+b.dataset.slot)};
 $('tactics').onclick=e=>{const b=e.target.closest('[data-fn]');if(b)task(b.dataset.fn)};
 const sp=$('sportSprint');
 function sprint(on){teamSprint=on;sp.classList.toggle('down',on);sendAxis?.(true)}
 sp.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();pointer=e.pointerId;sp.setPointerCapture(pointer);sprint(true)};
 sp.onlostpointercapture=sp.onpointercancel=sp.onpointerup=e=>{if(e.pointerId===pointer){pointer=null;sprint(false)}};
 sp.oncontextmenu=e=>e.preventDefault();
 function release(){
  if(teamSprint){teamSprint=false;sp.classList.remove('down')}
  pointer=null;
  if(mode)setMode('')
 }
 function start(transmit){
  lensUntil=0;lastScore=lastNum=labels='';lastBounce=-1;sideCam=true;sendAxis=transmit;release();
  hide('teamHud',!here());hide('indicator',here());
  if(here()){
   $('angleBtn').title='跟随视角 C';$('angleBtn').setAttribute('aria-label','切换机位');
   text('howText','WASD 移动　Shift 加速　空格 投篮 / 封盖　J 突破 / 抢断　K 传球 / 要球　C 机位');
   $('lineup').innerHTML='';$('pickGuide').textContent=''
  }
 }
 function score(force=false){
  const g=data(),t=side(),i=me(),a=clock(g.clock),b=Math.ceil(g.left);
  const key=[g.mid,g.s[0],g.s[1],t,g.turn,a,b,g.phase,g.quarter,g.mode].join('|');
  if(!force&&lastScore===key)return;lastScore=key;
  const row=n=>'<div class="fullSide f'+n+(g.turn===n?' has':'')+'"><span><i></i>'+(n===t?'我方':g.mode==='coop'?'电脑':'对手')+'</span><b>'+g.s[n]+'</b></div>';
  $('score').innerHTML=row(0)+'<div class="fullClock"><small>'+quarter(g)+'</small><b>'+a+'</b><em class="'+(b<=5?'urgent':'')+'">'+(['break','point'].includes(g.phase)?'–':b)+'</em></div>'+row(1);
  text('arenaTitle','全场 5 对 5');text('arenaWhere',(room().court?'篮排馆南场':'篮排馆')+(g.mode==='coop'?' · 同队合作':' · 各带一队'))
 }
 function lineup(g){
  const j=myNo(),p=g.p[j];if(!p)return;
  const ids=[0,1,2,3,4].map(n=>n+p.team*5);
  const rear=n=>g.front&&g.p[n].z*(p.team?-g.dir:g.dir)<-.14;
  const id=[mode,firstSlot,j,g.holder,g.open,g.control[1-me()],...ids.map(n=>g.p[n].role+(rear(n)?10:0))].join('|');
  if(labels===id)return;labels=id;
  const guide=mode==='swap'?'选队友换位 · 再按换位可选两人':mode==='pairSwap'?(firstSlot<0?'任选第一人 · 1–5 号':(firstSlot+1)+' 号和谁换位？'):mode==='passTo'?'选传球目标 · 1–5 号':'';
  text('pickGuide',guide);hide('pickGuide',!mode);
  if(!$('lineup').children.length){
   $('lineup').innerHTML=ids.map((n,k)=>'<button data-slot="'+k+'"><b>'+(k+1)+'</b><img alt="" src="'+g.p[n].avatar+'.webp"><span></span></button>').join('')
  }
  for(const [k,n] of ids.entries()){
   const b=$('lineup').children[k],q=g.p[n],friend=g.control[1-me()]===n;
   b.className=(n===j?'own ':'')+(g.holder===n?'carry ':'')+(friend?'pal ':'')+(firstSlot===k?'marked ':'')+(g.holder===j&&g.open===n&&(!mode||mode==='passTo')?'open ':'')+(mode==='passTo'&&rear(n)?'rear ':'');
   b.querySelector('span').textContent=mode==='passTo'&&rear(n)?'后场':roles[q.role];
   b.title=(n===j?'我':friend?'朋友':names[q.avatar])+' · '+roles[q.role]+(g.holder===n?' · 持球':g.holder===j&&g.open===n?' · K 传球目标':mode==='passTo'&&rear(n)?' · 仍在后场':'');
   b.setAttribute('aria-label',(k+1)+' 号 '+b.title)
  }
  text('activeNo',(p.slot+1)+'');text('activePlayer',names[p.avatar]);text('activePos',roles[p.role]);
  $('activeNo').style.background=hues[p.team];
 }
 function radar(g){
  C.clearRect(0,0,360,200);
  const t=side(),s=t?-g.dir:g.dir;
  const coords=v=>sideCam?[180+v.z*11.85,100-v.x*11.85]:[180-v.x*s*11.85,100-v.z*s*6.03];
  const ln=(x,y,u,v)=>{C.beginPath();C.moveTo(x,y);C.lineTo(u,v);C.stroke()};
  C.strokeStyle='#badbd37a';C.lineWidth=1.9;
  const left=sideCam?14:91,top=sideCam?11:15;C.strokeRect(left,top,360-2*left,200-2*top);
  if(sideCam)ln(180,11,180,189);else ln(left,100,360-left,100);
  C.beginPath();C.arc(180,100,16,0,2*Math.PI);C.stroke();
  for(const z of [-12.425,12.425]){
   const [x,y]=coords({x:0,z});C.strokeStyle='#d2e2d989';C.beginPath();C.arc(x,y,5.5,0,Math.PI*2);C.stroke();
   if(sideCam)C.strokeRect(z>0?284:14,72,62,56);else C.strokeRect(152,y<100?15:151,56,34)
  }
  const user=myNo(),p=g.p[user],mate=g.control[1-me()];
  for(const r of g.routes||[])if(g.p[r.i].team===t){
   const goal=coords(r),at=coords(g.p[r.i]);
   C.strokeStyle='#ffdf76';C.setLineDash([5,4]);ln(...at,...goal);C.setLineDash([]);
   C.beginPath();C.arc(...goal,6,0,Math.PI*2);C.stroke()
  }
  for(const q of g.p){
   const [x,y]=coords(q),us=q.i===user,second=q.i===mate&&t===q.team;
   C.fillStyle=hues[q.team];C.lineWidth=us?4:2;C.strokeStyle=us?'white':second?'#ffdc79':'#122824';
   C.beginPath();C.arc(x,y,us?10:7.4,0,2*Math.PI);C.fill();C.stroke()
  }
  const [x,y]=coords(g.b);
  C.beginPath();C.arc(x,y,4.3,0,2*Math.PI);C.fillStyle='#ffe589';C.fill();C.strokeStyle='#76451b';C.lineWidth=1.22;C.stroke();
  const forward=s>0;
  text('indicator',sideCam?(forward?'向右进攻 →':'← 向左进攻'):'向前进攻 ↑')
 }
 function update(g,buttons){
  if(mode&&performance.now()>expire)setMode('');
  const i=me(),t=g.teams[i],j=g.control[i],p=g.p[j],owner=g.phase==='live'&&g.holder===j;
  const off=t===g.turn,loose=g.phase==='shot'||g.phase==='free',dead=g.phase==='point'||g.phase==='break';
  if(mode==='passTo'&&!owner||dead&&mode)setMode('');
  const event=g.event,m=g.meter,note=g.messages[i],age=g.t-event.time;
  const goal=sideCam?((t?-g.dir:g.dir)>0?'右侧 →':'← 左侧'):'前方 ↑';
  let cue=loose?(g.phase==='free'?'争抢篮板':event.txt):owner?(!g.front?'过半场 · '+Math.ceil(g.eight)+' 秒':m?.slam?'篮下 · 加速扣篮':m?.three?'三分线外':'两分区域'):off?'寻找空位 · K 要球':'回防 · J 抢断';
  if(age<1.23||dead)cue=event.txt;
  if(g.screen?.team===t&&!g.screen.roll&&g.screen.hold>0)cue='掩护到位 · 沿侧面突破';
  if(g.screen?.team===t&&g.screen.roll&&g.screen.hold<1.886)cue=(g.screen.mate%5+1)+' 号顺下';
  if(!dead&&note&&g.t-note.at<1.53)cue=note.txt;
  if(owner&&p.charge>=0)cue=m.lay?'篮下出手':'绿区松手';
  if(!dead&&p.charge<0&&performance.now()<lensUntil)cue=lensNotice;
  if(g.end)cue=g.end.why;
  text('call',cue);hide('call',false);$('call').classList.toggle('gold',dead);$('call').classList.remove('strike');
  text('pilot',(off?'进攻 ':'防守 ')+goal);
  const role=[owner,off,loose,m?.lay,dead,g.plan[t],!!g.screen].join('|');
  if(lastNum!==role){
   lastNum=role;
   for(const k of ['main','soft','smash']){buttons[k].hidden=false;buttons[k].classList.remove('strike','high')}
   buttons.main.innerHTML=(owner?m?.lay?'上篮':'投篮':loose?'抢板':'起跳')+'<kbd>空格</kbd>';
   buttons.soft.innerHTML=(off?'突破':'抢断')+'<kbd>J</kbd>';
   buttons.smash.innerHTML=(owner?'传球':off&&!loose?'要球':'切人')+'<kbd>K</kbd>';
   $('tactics').querySelector('[data-fn=plan]').innerHTML=(g.plan[t]?'五外':'四外')+'<kbd>R</kbd>';
   $('tactics').querySelector('[data-fn=screen]').disabled=!off||loose||dead;
   $('tactics').querySelector('[data-fn=passTo]').disabled=!owner
  }
  $('fuel').firstElementChild.style.width=p.stamina*100+'%';
  $('fuel').firstElementChild.style.background=p.stamina<.24?'#ff9e61':'#c2ec88';
  buttons.soft.classList.toggle('cool',p.cool>0);buttons.soft.style.setProperty('--cool',Math.min(100,p.cool/1.74*100)+'%');
  hide('shotMeter',!owner||!m);
  if(owner&&m){
   const bar=$('shotMeter'),good=Math.abs(m.at-m.centre)<=m.width;
   bar.style.setProperty('--l',(m.centre-m.width)*100+'%');bar.style.setProperty('--r',m.width*200+'%');bar.style.setProperty('--pos',m.at*100+'%');bar.classList.toggle('green',good);
   text('aim',good?'松手！':p.charge>=0?m.at>m.centre?'偏重':'蓄力中':m.guard>.58?'防守干扰':m.lay?'轻点上篮':'按住空格 · 绿区松手')
  }
  if(g.phase==='live'&&g.holder>=0&&g.p[g.holder].charge<0){
   const tick=Math.floor(g.t*8.6/Math.PI);
   if(tick!==lastBounce){lastBounce=tick;playTone('dribble')}
  }
  lineup(g);radar(g)
 }
 function toggle(side){
  sideCam=side;const title=side==='wide'?'场边视角 C':side?'跟随视角 C':'全景视角 C';
  $('angleBtn').title=title;$('angleBtn').setAttribute('aria-label',title);
  lensNotice=side==='wide'?'全景视角 · 双侧篮筐':side?'场边视角 · 横向进攻':'跟随视角 · 向前进攻';lensUntil=performance.now()+1120
 }
 function summary(g){
  const t=side(),arr=[g.totals[t],g.totals[1-t]];
  const row=(key,title)=>'<div><b>'+arr[0][key]+'</b><span>'+title+'</span><b>'+arr[1][key]+'</b></div>';
  let html='<section class="matchStats"><div><b>我方</b><span>全场数据</span><b>'+(g.mode==='coop'?'电脑':'对方')+'</b></div>';
  html+='<div><b>'+arr[0].fg+' / '+arr[0].fga+'</b><span>命中 / 出手</span><b>'+arr[1].fg+' / '+arr[1].fga+'</b></div>';
  html+=row('three','三分球')+row('ast','助攻')+row('reb','篮板')+row('stl','抢断')+row('blk','盖帽')+row('tov','失误');
  if(g.stats){
   const sorted=g.p.filter(p=>p.team===t).sort((x,y)=>g.stats[y.i].pts-g.stats[x.i].pts);
   const m=sorted[0];if(g.stats[m.i].pts)html+='<small>本队得分最高　'+(m.slot+1)+' 号 '+names[m.avatar]+'　'+g.stats[m.i].pts+' 分</small>';
   html+='<details class="boxScore"><summary>查看十名队员数据</summary>';
   for(const team of [t,1-t]){
    html+='<table><thead><tr><th>'+(team===t?'我方':'对方')+'</th><th>分</th><th>板</th><th>助</th><th>断</th><th>帽</th><th>误</th><th>投篮</th></tr></thead><tbody>';
    for(const p of g.p.filter(p=>p.team===team)){
     const a=g.stats[p.i];
     html+='<tr><th>'+(p.slot+1)+' '+names[p.avatar]+'</th>'+['pts','reb','ast','stl','blk','tov'].map(s=>'<td>'+a[s]+'</td>').join('')+'<td>'+a.fg+'/'+a.fga+'</td></tr>'
    }
    html+='</tbody></table>'
   }
   html+='</details>'
  }
  return html+'</section>'
 }
 return {start,release,lobby,score,summary,key,update,toggle,get sprint(){return teamSprint},get picking(){return mode},get marked(){return firstSlot}}
}
