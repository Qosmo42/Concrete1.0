'use strict';
function ClubCourt({$,icon,toast:apiNotice,game,room,kind,me,send,blocked,hide,text,playTone,field,five,rally}){
 const keys=new Set(),held=new Set();
 const codeToKey={Space:'main',KeyJ:'soft',KeyK:'smash'},pad=$('stick'),thumb=pad.firstElementChild;
 const buttons=Object.fromEntries([...$('skills').children].map(b=>[b.dataset.key,b]));
 const arrows=['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
 let assist=true;
 try{assist=sessionStorage.getItem('campus.club.guide')!=='no'}catch{}
 const touch=matchMedia('(pointer:coarse)').matches;
 function switchGuide(){
  assist=!assist;
  try{sessionStorage.setItem('campus.club.guide',assist?'yes':'no')}catch{}
  update();apiNotice(assist?'已开启接球指引':'已关闭接球指引')
 }
 function steerCue(g,p,i){
  const loc=g.guide,s=i?-1:1,dx=(loc.x-p.x)*s,dz=(loc.z-p.z)*s;
  if(loc.soon)return loc.high?(touch?'挥拍 · 可扣杀':'现在挥拍 · 可扣杀 K'):(touch?'现在击球':'现在击球 · 空格');
  if(Math.hypot(dx,dz)<.78)return '已到位 · 等球下降';
  const h=Math.abs(dx)>.36*Math.abs(dz),v=Math.abs(dz)>.36*Math.abs(dx);
  const vx=h?(dx>0?'右':'左'):'',vz=v?(dz>0?'后':'前'):'';
  const hint=(v?(dz>0?'S':'W'):'')+(h?(dx>0?'D':'A'):'');
  return '往'+vx+vz+'跑'+(touch?'':' · '+hint)
 }
 let side=false,axis=null,x=0,z=0,prev='',sent=0,serial=-1,count=0,lastEvent=-1,role='',prevBeat=0;
 const enabled=()=>!!room()&&room().stage==='play'&&(CampusRules.GAMES[kind()]?.sport)&&!blocked()&&!room().delay;
 function transmit(force=false){
  if(!enabled())return;
  const has=(a,b)=>Number(keys.has(a)||keys.has(b));
  let u=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft')+x,v=has('KeyS','ArrowDown')-has('KeyW','ArrowUp')+z;
  if(side&&['hoops','full'].includes(kind()))[u,v]=[-v,u];
  else if(kind()==='full'){const s=game().teams[me()]?-game().dir:game().dir;u*=-s;v*=-s}
  const sprint=kind()==='full'&&(five.sprint||keys.has('ShiftLeft')||keys.has('ShiftRight'));
  const factor=Math.max(1,Math.hypot(u,v));u=Math.round(u/factor*1000)/1000;v=Math.round(v/factor*1000)/1000;
  let k=u+','+v+','+sprint,now=performance.now();
  if(!force&&((k===prev&&((u===0&&v===0)||now-sent<113))||now-sent<28))return;
  send('input',{x:u,z:v,sprint});prev=k;sent=now
 }
 setInterval(()=>transmit(),36);
 function button(k,on){
  if(on){
   if(!enabled()||held.has(k)||buttons[k].hidden||game().phase==='point')return;
   held.add(k);buttons[k].classList.add('down');transmit(true);
   send('act',{key:k,serial:game().serial});
  }else{
   if(!held.has(k))return;
   held.delete(k);buttons[k].classList.remove('down');
   if(k==='main'&&['hoops','full'].includes(kind())&&enabled())send('act',{key:'release',serial:game().serial})
  }
 }
 function release(){
  if(room()?.stage==='play'&&(CampusRules.GAMES[kind()]?.sport)&&(held.size||axis!=null||keys.size))send('stop');
  five.release();held.clear();keys.clear();x=z=0;axis=null;thumb.style.transform='';prev='';sent=0;
  for(const b of Object.values(buttons))b.classList.remove('down')
 }
 function start(){release();for(const b of Object.values(buttons))b.classList.remove('mutedKey');side=kind()==='full';field()?.side?.(side);five.start(transmit);rally.start();$('angleBtn').classList.remove('selected');serial=-1;count=0;lastEvent=-1;role='';prevBeat=0;hide('shotMeter');hide('call');hide('startCount')}
 function steer(e){
  const r=pad.getBoundingClientRect(),u=e.clientX-r.left-r.width/2,v=e.clientY-r.top-r.height/2;
  const len=Math.hypot(u,v),R=r.width*.32,f=Math.max(R,len);
  x=len<r.width*.073?0:u/f;z=len<r.width*.073?0:v/f;
  thumb.style.transform='translate('+x*R+'px,'+z*R+'px)';transmit()
 }
 pad.onpointerdown=e=>{
  if(axis!==null)return;
  e.preventDefault();axis=e.pointerId;pad.setPointerCapture(e.pointerId);steer(e)
 };
 pad.onpointermove=e=>{if(axis===e.pointerId)steer(e)};
 pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=e=>{
  if(e.pointerId!==axis)return;axis=null;x=z=0;thumb.style.transform='';transmit(true)
 };
 for(let [k,b] of Object.entries(buttons)){
  b.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);button(k,true)};
  b.onpointerup=e=>{button(k,false)};
  b.onpointercancel=()=>release();
  b.onlostpointercapture=()=>button(k,false)
 }
 for(const el of [pad,$('skills')])el.oncontextmenu=e=>e.preventDefault();
 window.addEventListener('keydown',e=>{
  if(!room()||!(CampusRules.GAMES[kind()]?.sport)||room().stage!=='play'||e.ctrlKey||e.altKey||e.metaKey||blocked())return;
  if(kind()==='full'){
   if(e.code==='ShiftLeft'||e.code==='ShiftRight'){if(!e.repeat){keys.add(e.code);transmit(true)}return}
   if(five.key(e)){e.preventDefault();return}
  }
  if(CampusRules.GAMES[kind()]?.net&&rally.key(e)){e.preventDefault();return}
  if(e.code==='KeyH'&&(kind()==='badminton'||CampusRules.GAMES[kind()]?.net)&&!e.repeat){switchGuide();return}
  if(e.code==='KeyC'&&['hoops','full'].includes(kind())&&!e.repeat){changeCamera();return}
  if(codeToKey[e.code]){e.preventDefault();if(!e.repeat)button(codeToKey[e.code],true);return}
  if(arrows.includes(e.code)){e.preventDefault();if(!e.repeat){keys.add(e.code);transmit(true)}}
 });
 window.addEventListener('keyup',e=>{
  if(codeToKey[e.code])button(codeToKey[e.code],false);
  if(keys.delete(e.code))transmit(true)
 });
 window.addEventListener('blur',release);
 function update(){
  const g=game();if(!g?.p||!g.s)return;
  const i=me(),p=g.p[i],shuttle=kind()==='badminton',owner=g.turn===i,control=owner&&g.phase==='live',delay=room().delay;
  if(g.serial!==serial){serial=g.serial;release()}
  const now=Math.ceil(delay);
  if(now!==count){
   count=now;hide('startCount',!count);
   if(count){text('startCount',count);playTone('beep')}else if(g.t<1)playTone('turn')
  }
  if(g.kind==='full'){five.update(g,buttons);return}
  if(CampusRules.GAMES[g.kind]?.net){rally.update(g,buttons,assist);return}
  const ev=g.event;const active=g.t-ev.time;
  let cue=g.phase==='point'?ev.txt+'　'+(ev.by===i?'我方':'对方')+(ev.name==='turn'?'球权':'得分'):
   shuttle?g.phase==='serve'?(owner?'我发球 · 按击球键':'对方发球 · 准备接球'):(owner?'准备接球':'对方回球'):
   g.phase==='shot'?(ev.txt||'投篮'):g.phase==='free'?'争抢篮板':g.clear?(owner?'先运出三分线':'防守 · 对方需出线'):
   control?p.charge>=0?'绿区松手投篮':(g.meter.three?'三分区域':'两分区域'):'防守 · 跟紧持球人';
  if(active<.73&&['own','block','rim','glass'].includes(ev.name))cue=(ev.by===i?'我方':'对方')+' · '+ev.txt;
  const guiding=shuttle&&assist&&!g.end&&owner&&g.phase==='live'&&!!g.guide;
  if(shuttle&&g.phase==='serve'&&!delay)cue=(owner?(touch?'点发球':'空格发球'):'等对方发球')+' · '+Math.ceil(g.left)+' 秒';
  if(guiding)cue=steerCue(g,p,i);
  const strike=guiding&&g.guide.soon;
  $('call').classList.toggle('strike',strike);
  buttons.main.classList.toggle('strike',strike);
  buttons.smash.classList.toggle('high',strike&&g.guide.high);
  if(shuttle)field()?.guide?.(assist);
  if(g.end)cue=g.end.winner===i?'本局获胜':'本局结束';
  text('call',cue);hide('call',false);$('call').classList.toggle('gold',g.phase==='point'||g.end!==null);
  const r=shuttle?'r'+(g.phase==='serve'&&owner?'s':''):control?'offense':g.phase==='live'?'cover':'board';
  if(role!==r){
   role=r;buttons.smash.hidden=!shuttle;
   buttons.soft.hidden=!shuttle&&r==='board';
   buttons.soft.innerHTML=(shuttle?'吊球':control?'突破':'抢断')+'<kbd>J</kbd>';
   buttons.smash.innerHTML='扣杀<kbd>K</kbd>';
   buttons.main.innerHTML=(shuttle?r==='rs'?'发球':'击球':control?'投篮':r==='board'?'抢板':'盖帽')+'<kbd>空格</kbd>';
   text('howText',shuttle?'WASD 跑位　空格 发球 / 高远　J 吊球　K 扣杀　H 指引':control?'WASD 运球　按住空格蓄力，绿区松手　J 突破':'WASD 跑位　空格 起跳　J 抢断')
  }
  buttons.soft.classList.toggle('cool',!shuttle&&p.cool>0);
  buttons.soft.style.setProperty('--cool',!shuttle&&p.cool>0?Math.round(Math.min(1,p.cool/(control?2.17:1.156))*100)+'%':'0%');
  const charge=!shuttle&&control&&!g.clear&&!g.end;
  hide('shotMeter',!charge);
  if(charge){
   const m=g.meter,b=$('shotMeter'),good=m.at>=m.centre-m.width&&m.at<=m.centre+m.width;
   b.style.setProperty('--l',(m.centre-m.width)*100+'%');b.style.setProperty('--r',2*m.width*100+'%');
   b.style.setProperty('--pos',m.at*100+'%');b.classList.toggle('green',good);
   text('aim',good?'松手！':p.charge>=0?m.at>m.centre?'偏大':'蓄力中':m.guard>.58?'受干扰 · 绿区变窄':'按住投篮 · 绿区松手')
  }
  if(!shuttle&&g.phase==='live'&&g.p[g.turn].charge<0&&Math.floor(g.t*8.4/Math.PI)!==prevBeat){
   prevBeat=Math.floor(g.t*8.4/Math.PI);if(prevBeat)playTone('dribble')
  }
  text('indicator',shuttle?'最长 '+g.run+' 拍　·　7 分制':'半场单挑　·　抢 11 分');
  const t=shuttle&&g.phase==='serve'?'发球 '+Math.ceil(g.left)+' s':shuttle?owner?'迎球':'回位':control?'进攻':'防守';
  text('pilot',t)
 }
 function changeCamera(){
  if(!['hoops','full'].includes(kind()))return;
  side=kind()==='full'?(side===true?false:side===false?'wide':true):!side;field()?.side?.(side);$('angleBtn').classList.toggle('selected',side);
  if(kind()==='full'){five.toggle(side);transmit(true);return}
  $('angleBtn').title=side?'篮下视角 C':'场边视角 C';transmit(true);apiNotice(side?'已切至场边视角 · 方向键随画面转向':'已切至篮下视角')
 }
 return {release,start,update,changeCamera,switchGuide,get guideOn(){return assist}}
}

