'use strict';
function ClubRallies({$,game,room,me,kind,send,hide,text,blocked,field,toast}){
 const active=()=>!!CampusRules.GAMES[kind()]?.net;
 const isTouch=matchMedia('(pointer:coarse)').matches;
 let selection='',lastButtons='',lastCrew='';
 const titles={tennis:['上旋','切削','平击'],pingpong:['攻球','搓球','扣杀'],volleyball:['垫球','轻吊','扣球']};
 function lobby(){
  hide('netMode',!active());if(!active())return;
  const r=room(),config=CampusRules.GAMES[r.kind],locked=me()!==0;
  const tag=r.kind+'|'+r.netFormat+'|'+locked;
  if(tag===selection)return;
  selection=tag;
  $('netSetup').innerHTML=config.formats.map(([v,name])=>'<button data-format="'+v+'" aria-pressed="'+(r.netFormat===v)+'" class="'+(r.netFormat===v?'active':'')+'" '+(locked?'disabled':'')+'>'+name+'</button>').join('');
  $('netMode').querySelector('strong').textContent=locked?'房主赛制':'赛制'
 }
 $('netSetup').onclick=e=>{
  const btn=e.target.closest('[data-format]');if(!btn||me()!==0||!active())return;
  send('netMode',{kind:kind(),format:+btn.dataset.format})
 };
 function choose(slot){
  if(!active()||kind()!=='volleyball'||blocked()||room().delay)return;
  send('act',{key:slot<0?'switch':'pick',slot,serial:game().serial})
 }
 $('relayCrew').onclick=e=>{const b=e.target.closest('[data-player]');if(b)choose(+b.dataset.player)};
 function key(e){
  if(e.repeat||kind()!=='volleyball')return false;
  if(e.code==='KeyQ'){choose(-1);return true}
  const n=/^(?:Digit|Numpad)([1-6])$/.exec(e.code);
  if(n){choose(+n[1]-1);return true}
  return false
 }
 function start(){
  hide('relayHud',!active());lastButtons=lastCrew='';
  if(!active())return;
  const v=kind()==='volleyball';
  hide('relayCrew',!v);
  if(v)$('relayCrew').innerHTML=[0,1,2,3,4,5].map(j=>'<button data-player="'+j+'" aria-label="切到 '+(j+1)+' 号">'+(j+1)+'</button>').join('')+'<button data-player="-1">切人</button>';
  text('howText',v?'WASD 跑位　空格 一传 / 二传 / 进攻　J 轻吊　K 扣球 / 拦网　Q 切人　H 指引':
   kind()==='tennis'?'WASD 跑位　空格 发球 / 上旋　J 切削　K 平击　H 指引':'WASD 跑位　空格 发球 / 攻球　J 搓球　K 扣杀　H 指引')
 }
 function status(g){
  if(g.phase==='point')return g.event.name==='again'?'重发':'得分';
  if(g.kind==='tennis'&&g.tie)return '抢七';
  if(g.kind==='tennis'&&!g.tie&&g.s[0]===g.s[1]&&g.s[0]>=3)return '平分';
  if(g.phase==='serve')return g.faults?'二发':'发球';
  if(g.kind==='volleyball')return (g.touches+1)+' / 3';
  return g.rally+' 拍'
 }
 function helpCue(g,p,guide){
  const i=me(),s=i?-1:1,t=g.kind==='pingpong',v=g.kind==='volleyball';
  if(guide.block)return isTouch?'网前机会 · 点拦网':'网前机会 · K 拦网';
  if(guide.soon){
   if(v){
    if(g.touches===2&&guide.high)return isTouch?'扣球！':'扣球！ · K';
    return ['垫球','二传','攻过网'][g.touches]+(isTouch?'！':' · 空格')
   }
   return guide.high&&t?(isTouch?'可以扣杀':'可以扣杀 · K'):(isTouch?'现在击球':'现在击球 · 空格')
  }
  const x=(guide.x-p.x)*s,z=(guide.z-p.z)*s,dist=Math.hypot(x,z);
  if(dist<(t?.274:.757))return v?'已到位 · 等待来球':g.fly?.stage!==2&&(t||g.fly?.serve)?'等球反弹':'已到位 · 准备回球';
  const h=Math.abs(x)>.344*Math.abs(z),f=Math.abs(z)>.344*Math.abs(x);
  const where=(h?x>0?'右':'左':'')+(f?z>0?'后':'前':'');
  const key=(f?z>0?'S':'W':'')+(h?x>0?'D':'A':'');
  return '往'+where+'跑'+(isTouch?'':' · '+key)
 }
 function update(g,buttons,assist){
  const i=me(),p=g.p[g.control[i]],mate=g.turn===i,serving=g.phase==='serve',free=g.phase==='live',v=g.kind==='volleyball',table=g.kind==='pingpong';
  const guide=free&&mate&&g.guide,hit=assist&&guide&&guide.soon,prepare=v&&free&&!mate&&g.readSlot>=0,committed=g.read?.team===i,block=!!(guide?.block||prepare||committed);
  const changed=[g.kind,serving,mate,g.touches,block].join('|');
  if(changed!==lastButtons){
   lastButtons=changed;
   let [a,b,c]=titles[g.kind];if(serving){a='发球';b='短发';c='强发'}
   else if(v){a=['垫球','二传','进攻'][g.touches];if(block)c='拦网'}
   for(const [k,label,bind] of [['main',a,'空格'],['soft',b,'J'],['smash',c,'K']]){
    const item=buttons[k];item.hidden=false;item.classList.remove('cool','high','strike');item.innerHTML=label+'<kbd>'+bind+'</kbd>';
    item.classList.toggle('mutedKey',!mate&&!(k==='smash'&&block))
   }
  }
  buttons.main.classList.toggle('strike',!!hit);
  buttons.smash.classList.toggle('high',!!(assist&&(block||hit&&guide.high)));
  hide('shotMeter');field()?.guide?.(assist);
  let cue=serving?(mate?(isTouch?'点发球':'空格发球'):'对方发球')+' · '+Math.ceil(g.left)+' 秒':mate?'迎球':'准备回位';
  if(g.phase==='point')cue=g.event.txt+(g.event.name==='again'?'':mate?' · 我方得分':' · 对方得分');
  else if(committed)cue='已预判 · 等待拦网';
  else if(prepare&&assist)cue=isTouch?'预判扣球 · 点拦网':'预判扣球 · K 拦网';
  else if(guide&&assist)cue=helpCue(g,p,guide);
  else if(free&&g.t-g.event.time<.63)cue=g.event.txt;
  if(g.end)cue=g.end.winner===i?'本局获胜':'本局结束';
  text('call',cue);hide('call',false);$('call').classList.toggle('strike',!!hit);$('call').classList.toggle('gold',g.phase==='point');
  const fmt=CampusRules.GAMES[g.kind].formats.find(([n])=>n===g.format)[1];
  text('indicator',fmt+'　·　最长 '+g.run+(v?' 次触球':' 拍'));
  text('pilot',serving?'发球':mate?'接球':'回位');
  const detail=g.kind==='tennis'?(g.tie?'抢七':fmt)+'　'+(g.server===i?'我方':'对手')+'发球':table?'第 '+(g.total+(g.end?0:1))+' 分　'+(g.server===i?'我方':'对手')+'发球':(p.slot+1)+' 号　'+['后排右','前排右','前排中','前排左','后排左','后排中'][p.role];
  text('relayPlays',detail);
  if(v){
   const tag=[p.i,g.goal,g.turn].join('|');
   if(lastCrew!==tag){lastCrew=tag;
    for(const b of $('relayCrew').children){
     const n=+b.dataset.player;
     b.classList.toggle('on',n===p.slot);b.classList.toggle('next',n*2+i===g.goal&&mate&&n!==p.slot)
    }
   }
  }
 }
 function summary(g){
  const i=me(),a=g.stats[i],b=g.stats[1-i];
  const row=(key,title)=>'<div><b>'+a[key]+'</b><span>'+title+'</span><b>'+b[key]+'</b></div>';
  return '<section class="matchStats"><div><b>我方</b><span>对局数据</span><b>对方</b></div>'+row('points','总得分')+row('hits','击球')+row('aces','发球直得')+row('attacks','强攻')+(g.kind==='volleyball'?row('blocks','有效拦网'):row('faults','发球失误'))+row('errors','失误')+'<small>最长回合　'+g.run+' 次触球</small></section>'
 }
 return {lobby,start,status,update,summary,key}
}
