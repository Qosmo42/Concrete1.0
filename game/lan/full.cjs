/* Campus 5 on 5. The host owns the clock, both baskets, all ten players,
 * input mapping and the ball. +z points to the left (western) basket of
 * the model in world space and to the right of the TV camera. Metres, seconds. */
'use strict';
const R=require('./rules.js');
const {hypot:L,abs:A,max:M,min:N,PI}=Math;
const clip=(v,a,b)=>M(a,N(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const rim=12.425,ring=3.05,radius=.119,G=9.81;
const H={frog:1.62,mouse:1.36,little:1.21,pink:1.61,soy:1.52};
const range=(p,q)=>L(p.x-q.x,p.z-q.z);
const input=()=>({x:0,z:0,sprint:false,age:100});
const ball=(x=0,y=.12,z=0)=>({x,y,z,vx:0,vy:0,vz:0});
const list=t=>t===0?[0,1,2,3,4]:[5,6,7,8,9];
const team=i=>i<5?0:1;
const sign=(g,t)=>t? -g.dir:g.dir;
const hoop=(g,t)=>({x:0,z:sign(g,t)*rim});
const local=(g,t,x,z)=>({x:-sign(g,t)*x,z:sign(g,t)*z});
const own=(g,i)=>g.control.indexOf(i);
const controlled=(g,i)=>own(g,i)>=0;
const offcourt=b=>A(b.x)>7.51||A(b.z)>14.01;
const stats=()=>({pts:0,fg:0,fga:0,three:0,reb:0,ast:0,stl:0,blk:0,tov:0});
// Only the opposing computer team in a local practice game is affected.
const challenge=(g,p)=>p.team===1&&g.level!=null?g.level-1:0;
function random(g){g.seed=(Math.imul(1664525,g.seed)+1013904223)>>>0;return g.seed/4294967296}
function pick(g,arr,f){
 let best=-1,cost=-Infinity;
 for(const j of arr){const z=f(g.p[j],j);if(z>cost){best=j;cost=z}}
 return best
}
function event(g,name,by,txt,who=-1){
 g.event={id:++g.step,name,by,txt,who,time:g.t}
}
function note(g,seat,txt){
 if(seat>=0)g.messages[seat]={at:g.t,txt}
}
function add(g,i,k,n=1){g.stats[i][k]+=n;g.totals[team(i)][k]+=n}
function face(p,x,z){if(L(x,z)>.01)p.yaw=Math.atan2(x,z)}
function anim(p,name,t){p.action=name;p.anim=t;p.duration=t}
function unit(i,avatar){
 return {i,slot:i%5,team:team(i),role:i%5,h:H[avatar],avatar,x:0,z:0,vx:0,vz:0,yaw:0,
  up:0,anim:0,duration:1,action:'',charge:-1,busy:0,cool:0,jump:0,boost:0,protect:0,stamina:1,
  dash:{x:0,z:0},think:0,receive:0,aiRelease:0,screened:0,swap:0,guard:0}
}
function start(first,avatars,mode='versus',length=60,seed=123456){
 const coop=mode==='coop',roster=R.lineup(avatars,mode);
 const g={...R.table('full',first),mode:coop?'coop':'versus',dir:1,quarter:1,clock:length,length,
  p:roster.map((a,i)=>unit(i,a)),control:[0,coop?1:5],teams:[0,coop?0:1],s:[0,0],
  input:[input(),input()],stats:roster.map(stats),totals:[stats(),stats()],messages:[null,null],
  b:ball(),holder:-1,serial:0,t:0,seed:seed>>>0,wait:0,points:0,screen:null,screenAt:-9,
  look:[null,null],assist:null,pass:null,shot:null,meter:null,loose:0,transition:0,
  plan:[0,0],passCount:0,called:null,trace:[],event:null,active:0};
 inbound(g,first,true);
 return g
}
function clear(g,i){
 g.input[i]=input();
 const p=g.p[g.control[i]];
 if(p){p.charge=-1;p.aiRelease=0}
}
function steer(g,i,m){
 if(![m.x,m.z].every(Number.isFinite)||A(m.x)>2||A(m.z)>2)return;
 const h=M(1,L(m.x,m.z));
 g.input[i]={x:m.x/h,z:m.z/h,sprint:m.sprint===true,age:0}
}
function select(g,i,j,auto=false){
 if(j<0||j>=10||team(j)!==g.teams[i]||g.control[i]===j)return false;
 if(g.control[1-i]===j){
  if(!auto)note(g,i,'这名队员正由朋友操控');
  return false
 }
 const prev=g.p[g.control[i]];
 if(prev){prev.charge=-1;prev.aiRelease=0;prev.think=.42}
 g.control[i]=j;const next=g.p[j];next.charge=-1;next.aiRelease=0;
 if(g.screen?.mate===j)g.screen=null;
 if(!auto)note(g,i,'已切换到 '+(j%5+1)+' 号 · '+R.positionNames[next.role]);
 return true
}
function autoTake(g,j,seat=-1){
 if(controlled(g,j))return;
 if(seat>=0&&g.teams[seat]===team(j)){select(g,seat,j,true);return}
 const candidates=[0,1].filter(i=>g.teams[i]===team(j)&&g.control[i]>=0);
 candidates.sort((a,b)=>range(g.p[g.control[a]],g.p[j])-range(g.p[g.control[b]],g.p[j]));
 if(candidates.length)select(g,candidates[0],j,true)
}
function inbound(g,t,initial=false){
 g.serial++;g.input=[input(),input()];g.turn=t;g.holder=t*5;
 g.phase='live';g.left=24;g.eight=8;g.front=false;g.active=0;g.loose=0;g.wait=0;g.points=0;
 g.shot=null;g.pass=null;g.screen=null;g.screenAt=-9;g.called=null;g.assist=null;g.passCount=0;
 g.transition=.8;g.messages=[null,null];
 if(initial){g.control=[0,g.mode==='coop'?1:5]}
 autoTake(g,g.holder);
 const startPos=[[0,-10.38],[-4.1,-6.74],[4.33,-6.23],[-2.75,-2.46],[2.3,-1.05]];
 const defend=[[.055,.84],[-4.04,3.68],[4.13,3.56],[-2.8,7.05],[2.67,8.74]];
 const dir=sign(g,t);
 for(const p of g.p){
  const [x,z]=(p.team===t?startPos:defend)[p.team===t?p.slot:p.role];
  Object.assign(p,local(g,t,x,z),{vx:0,vz:0,charge:-1,jump:0,up:0,boost:0,busy:0,anim:0,cool:0,action:'',guard:0,
   protect:0,receive:0,screened:0,swap:0,aiRelease:0,think:.35,stamina:N(1,p.stamina+.32)});
  face(p,0,p.team===t?dir:-dir)
 }
 const p=g.p[g.holder];p.protect=1.3;g.b=inHand(g,p);g.meter=meter(g);
 event(g,'check',t,initial?(g.quarter===1?'比赛开始':'第 '+g.quarter+' 节开球'):'后场发球',g.holder)
}
function segment(g,j,why,scored=0){
 g.wait=scored?1.64:1.41;g.points=scored;g.phase='point';g.turn=j;g.holder=-1;
 g.called=null;g.screen=null;g.meter=null;g.pass=null;
 for(const p of g.p){p.charge=-1;p.aiRelease=0}
 event(g,scored?'score':'turn',scored?1-j:j,why,scored?g.shot?.by??-1:-1);
 if(scored){g.trace.push([g.quarter,+g.clock.toFixed(1),g.shot.by,scored,...g.s]);if(g.trace.length>12)g.trace.shift()}
}
function periodEnd(g){
 if(g.quarter>=4&&g.s[0]!==g.s[1]){
  const winner=g.s[1]>g.s[0]?1:0;
  R.finish(g,winner,g.quarter>4?'加时赛结束':'全场结束');return
 }
 g.phase='break';g.wait=3.8;g.holder=-1;g.meter=null;g.called=null;g.screen=null;g.pass=null;
 for(const p of g.p){p.charge=-1;p.aiRelease=0;p.stamina=1}
 event(g,'period',-1,g.quarter>=4?'比分持平 · 加时 30 秒':g.quarter===2?'中场休息 · 交换场地':'本节结束')
}
function newQuarter(g){
 g.quarter++;if(g.quarter===3)g.dir=-1;
 g.clock=g.quarter<=4?g.length:30;
 const next=g.quarter<=4?g.first^Number(g.quarter===2||g.quarter===3):g.first^g.quarter%2;
 inbound(g,next,true)
}
function turnover(g,txt,by=g.holder){
 if(by>=0)add(g,by,'tov');
 segment(g,1-g.turn,txt)
}
function acquire(g,j,why,cause,seat=-1){
 const p=g.p[j],t=p.team,opp=g.turn!==t,from=g.holder,catchPass=cause==='catch';
 if(opp){g.left=24;g.front=sign(g,t)*p.z>=0;g.eight=8;g.assist=null;g.screen=null;g.transition=1.15;g.passCount=0;g.active=0}
 else if(cause==='rebound'){
  g.left=M(14,g.left);g.assist=null;g.front=true;g.active=0
 }
 if(cause==='steal'){add(g,j,'stl');if(from>=0)add(g,from,'tov')}
 if(cause==='rebound')add(g,j,'reb');
 if(catchPass&&g.pass){
  g.assist={by:g.pass.by,to:j,at:g.t};g.passCount++;
  if(g.screen?.mate===j)g.screen=null
 }
 g.turn=t;g.phase='live';g.holder=j;g.shot=null;g.pass=null;g.loose=0;g.called=null;
 for(const x of g.p){x.charge=-1;x.aiRelease=0}
 if(!catchPass||seat>=0)autoTake(g,j,seat);
 p.protect=catchPass?.455:.766;p.think=catchPass?.65:.5;p.receive=.33;
 if(catchPass)anim(p,'catch',.25);
 face(p,-p.x,sign(g,t)*rim-p.z);
 g.b=inHand(g,p);g.meter=meter(g);event(g,'own',t,why,j)
}

function three(g,p){
 const dy=rim-p.z*sign(g,p.team);
 return A(p.x)>6.6||dy>=0&&L(p.x,dy)>6.75
}
function inHand(g,p){
 const up=p.charge>=0?clip(p.charge/.21,0,1):0,s=p.charge>=0?.158:.535,beat=A(Math.sin(g.t*8.6));
 return ball(p.x-s*Math.cos(p.yaw)+.125*Math.sin(p.yaw),p.up+p.h*(.615+.46*up)-(1-up)*(.61*p.h-radius)*beat,p.z+s*Math.sin(p.yaw)+.125*Math.cos(p.yaw))
}
function nearest(g,t,at,skip=-1){
 return pick(g,list(t),(p,j)=>j===skip?-Infinity:-range(at,p))
}
function roomToShoot(g,p){
 let d=10;
 for(const j of list(1-p.team))d=N(d,range(p,g.p[j]));
 return d
}
function meter(g){
 const p=g.p[g.holder];if(!p)return null;
 const rimPos=hoop(g,p.team),dx=rimPos.x-p.x,dz=rimPos.z-p.z;
 const dist=M(.01,L(dx,dz)),isThree=three(g,p);
 let guard=0;
 for(const j of list(1-p.team)){
  const d=g.p[j],gap=range(p,d),cos=((d.x-p.x)*dx+(d.z-p.z)*dz)/(dist*M(.08,gap));
  if(cos>-.26)guard=M(guard,clip((2.01-gap)/1.35,0,1)*(.64+.36*M(0,cos)+.49*d.up))
 }
 const centre=clip(.41+dist*.026+.049*(1-p.stamina),.448,.816);
 const width=clip(.186-.0122*dist-guard*.063-.035*(1-p.stamina),.033,.175);
 return {at:p.charge<0?0:clip(p.charge/1.06,0,1),centre,width,guard,three:isThree,dist,lay:dist<2.46,slam:dist<=1.94&&p.stamina>.164&&guard<.9}
}
function canReachPass(g,p,q){
 const x=q.x-p.x,z=q.z-p.z,l2=M(.1,x*x+z*z);
 let clear=4;
 for(const j of list(1-p.team)){
  const d=g.p[j],t=((d.x-p.x)*x+(d.z-p.z)*z)/l2;
  if(t>.11&&t<.94)clear=N(clear,L(p.x+t*x-d.x,p.z+t*z-d.z))
 }
 return clear
}
function receiver(g,i,aim,bias=0){
 const p=g.p[i],d=sign(g,p.team),h=hoop(g,p.team);
 const targeted=aim&&L(aim.x,aim.z)>.25;
 return pick(g,list(p.team),(q,j)=>{
  if(i===j||g.front&&d*q.z<-.14)return -Infinity;
  const gap=M(.03,range(p,q)),align=targeted?((q.x-p.x)*aim.x+(q.z-p.z)*aim.z)/gap:0;
  const risk=canReachPass(g,p,q);
  return (targeted?align*19:0)+N(3.5,roomToShoot(g,q))*.52+N(risk,1.82)*.97+clip((q.z-p.z)*d*.22,-1.5,1.35)
   +(range(q,h)<2.3?1.15:0)+(controlled(g,j)?bias:0)-gap*.056
 })
}
function pass(g,j,seat=-1){
 const i=g.holder,p=g.p[i],q=g.p[j];
 if(g.phase!=='live'||!p||p.busy>.07)return false;
 if(!q||g.front&&q.z*sign(g,p.team)<-.14){
  note(g,seat,q?(q.slot+1)+' 号还在后场，等他过线':'队友还在后场，先稳住球');return false
 }
 if(p.team!==q.team||i===j)return false;
 const gap=range(p,q),d=clip(.119+gap/18,.206,1.12),b=inHand(g,p);
 b.y=p.h*.77;
 const target={x:clip(q.x+q.vx*d*.58,-7.12,7.12),z:clip(q.z+q.vz*d*.58,-13.63,13.63)};
 g.pass={to:j,by:i,seat,source:b,target,t:0,time:d,arc:clip(.092*gap,.19,1.38)};
 g.phase='pass';g.b={...b};g.called=null;
 p.charge=-1;p.aiRelease=0;p.busy=.245;q.receive=d+.09;anim(p,'pass',.32);
 face(p,q.x-p.x,q.z-p.z);
 event(g,'pass',p.team,(i%5+1)+' 号传给 '+(j%5+1)+' 号',i);return true
}
function advancePass(g,dt){
 const pass=g.pass,p=g.p[pass.by],q=g.p[pass.to],b=g.b,a=pass.source;
 pass.t+=dt;
 const u=N(1,pass.t/pass.time),c=pass.target;
 c.x=mix(c.x,q.x,clip(13*dt,0,1));c.z=mix(c.z,q.z,clip(13*dt,0,1));
 const x=mix(a.x,mix(c.x,q.x,u),u),z=mix(a.z,mix(c.z,q.z,u),u),y=mix(a.y,q.h*.77,u)+4*u*(1-u)*pass.arc;
 b.vx=(x-b.x)/dt;b.vy=(y-b.y)/dt;b.vz=(z-b.z)/dt;b.x=x;b.y=y;b.z=z;
 for(const j of list(1-p.team)){
  const other=g.p[j],dist=range(b,other);
  if(u<.13||u>.94||dist>(other.action==='steal'?.89:other.jump>0?.65:.262))continue;
  if(b.y<other.h+.1+other.up&&(other.action==='steal'||other.jump>0||u>.225&&u<.79)){acquire(g,j,'拦截传球','steal');return}
 }
 if(u>=1){
  if(g.front&&q.z*sign(g,p.team)<-.14){turnover(g,'回场违例',p.i);return}
  const seat=g.control[pass.seat]===p.i?pass.seat:-1;
  acquire(g,q.i,(q.slot+1)+' 号接球','catch',seat)
 }
}
function screen(g,i,seat){
 const p=g.p[i];if(p.team!==g.turn||g.phase!=='live')return;
 if(g.t-g.screenAt<3.45){note(g,seat,'等这次掩护结束');return}
 const holder=g.p[g.holder];
 const j=pick(g,list(p.team),q=>q.i===holder.i||controlled(g,q.i)?-Infinity:(q.role>=3?3:0)-range(holder,q));
 if(j<0)return;
 const d=g.p[nearest(g,1-p.team,holder)],goal=hoop(g,p.team),len=M(.01,range(holder,goal));
 const dx=(goal.x-holder.x)/len,dz=(goal.z-holder.z)/len;
 const target={x:clip(holder.x+dx*1.58+(d.x<holder.x?-.44:.44),-6.9,6.9),z:clip(holder.z+dz*1.58,-12.5,12.5)};
 g.screen={mate:j,for:holder.i,team:p.team,target,elapsed:0,hold:0,roll:false};
 g.screenAt=g.t;event(g,'screen',p.team,(j%5+1)+' 号上前掩护',j)
}
function swap(g,i,j,seat){
 const p=g.p[i],q=g.p[j];
 if(!q||p.team!==q.team||i===j){note(g,seat,'请选择另一位队友');return}
 const r=p.role;p.role=q.role;q.role=r;p.swap=q.swap=3.2;
 if(g.screen&&(g.screen.mate===i||g.screen.mate===j))g.screen=null;
 const text=(p.slot+1)+' 号与 '+(q.slot+1)+' 号换位';
 event(g,'swap',p.team,text,i);note(g,seat,text);
 const friend=g.control[1-seat];if(friend===i||friend===j)note(g,1-seat,'换位 · 你改打'+R.positionNames[g.p[friend].role])
}
function quickSwitch(g,i){
 const t=g.teams[i],j=g.control[i],other=g.control[1-i],b=g.b;
 const id=pick(g,list(t),(q,k)=>k===j||k===other?-Infinity:g.holder===k?99:g.pass?.to===k?55:-range(q,b)+(q.role===0?.1:0));
 select(g,i,id)
}
function trySteal(g,p){
 if(g.phase!=='live'&&g.phase!=='pass'||p.team===g.turn||p.cool||p.busy)return;
 p.cool=1.26;p.busy=.277;anim(p,'steal',.315);
 const q=g.p[g.holder];if(!q)return;
 face(p,q.x-p.x,q.z-p.z);
 if(g.phase==='live'&&range(p,q)<1.42&&q.protect<=0&&q.charge<.25&&(range(p,g.b)<1.26||range(q,p)<.98)){
  acquire(g,p.i,'抢断 · 快攻','steal')
 }
}
function drive(g,p,v){
 if(p.cool||p.busy||p.charge>=0||p.stamina<.14)return;
 const h=hoop(g,p.team),d=M(.02,range(p,h));
 const aim=L(v.x,v.z)>.15?v:{x:-p.x/d,z:(h.z-p.z)/d};
 p.dash={x:aim.x,z:aim.z};p.boost=.266;p.protect=.41;p.cool=1.774;p.stamina=M(0,p.stamina-.14);
 anim(p,'drive',.37)
}
function jump(p,action='block'){
 if(p.busy||p.jump)return;
 p.jump=.64;p.busy=.67;anim(p,action,.64)
}
function action(g,i,m){
 if(g.end||m.serial!==g.serial||!R.valid(i,2)||g.phase==='break'||g.phase==='point')return;
 const j=g.control[i],p=g.p[j],v=g.input[i],k=m.key;
 if(!p)return;
 if(k==='switch'){quickSwitch(g,i);return}
 if(k==='pairSwap'){
  if(R.valid(m.from,5)&&R.valid(m.slot,5)&&m.from!==m.slot)swap(g,p.team*5+m.from,p.team*5+m.slot,i);
  return
 }
 if(['pick','swap','passTo'].includes(k)){
  if(!R.valid(m.slot,5))return;
  const target=p.team*5+m.slot;
  if(k==='pick'){select(g,i,target);return}
  if(k==='swap'){swap(g,j,target,i);return}
  if(g.holder===j&&j!==target)pass(g,target,i);else note(g,i,'持球时可指定传球给队友');
  return
 }
 if(k==='screen'){screen(g,j,i);return}
 if(k==='plan'){
  g.plan[p.team]^=1;note(g,i,g.plan[p.team]?'已切换五外拉开':'已切换四外一内');return
 }
 const mine=g.phase==='live'&&g.holder===j;
 if(k==='release'){if(mine&&p.charge>=0)shoot(g);return}
 if(k==='smash'){
  if(mine){pass(g,receiver(g,j,v,.71),i);return}
  if(g.turn!==p.team||g.phase==='free'){quickSwitch(g,i);return}
  if(g.phase==='live'&&g.holder!==j){
   if(g.front&&sign(g,p.team)*p.z<-.14){note(g,i,'先过半场再要球');return}
   const friend=own(g,g.holder);
   if(friend>=0){note(g,friend,(p.slot+1)+' 号队友向你要球');note(g,i,'已向朋友要球')}
   else{g.called={to:j,until:g.t+1.45};note(g,i,'已向队友要球')}
  }
  return
 }
 if(p.busy>0)return;
 if(k==='soft'){
  if(mine)drive(g,p,v);else if(p.team!==g.turn)trySteal(g,p);
  else if(p.stamina>.17)drive(g,p,v);
  return
 }
 if(k==='main'){
  if(mine){if(p.charge<0){p.charge=0;p.aiRelease=0}}
  else jump(p,g.phase==='free'||g.phase==='shot'?'rebound':'block')
 }
}

function shoot(g){
 const i=g.holder,p=g.p[i];if(!p||p.charge<0||g.phase!=='live')return;
 const m=meter(g),d=sign(g,p.team),target=hoop(g,p.team),dist=M(m.dist,.08);
 const seat=own(g,i),rush=seat>=0?g.input[seat].sprint:p.boost>0;
 const slam=m.slam&&rush,lay=m.lay&&!slam;
 const q0=(m.at-m.centre)/m.width;
 const q=slam?.08:lay&&p.charge<.153?m.guard*.74:q0;
 const error=A(q),side=q<0?-1:1,dx=p.x/dist,dz=(p.z-target.z)/dist;
 const power=error<=1?q*.052:side*N(3.2,.19+(error-1)*.22);
 const miss=power+Math.sign(power||1)*M(0,m.dist-10)*.047;
 const b=ball(p.x-.28*dx,p.h+.475,p.z-.28*dz);
 if(m.dist<1.14){b.x=(p.x<0?-1:1)*.684;b.z=target.z-d*.514}
 const duration=slam?.466:lay?.819:.957+dist*.057;
 const x=-(dx||.25)*miss+dz*miss*.35,z=target.z-dz*miss-dx*miss*.35;
 b.vx=(x-b.x)/duration;b.vy=(ring-b.y+.5*G*duration*duration)/duration;b.vz=(z-b.z)/duration;
 const style=slam?'扣篮':lay?'上篮':m.three?'三分':'跳投';
 g.b=b;g.phase='shot';g.holder=-1;g.shot={by:i,team:p.team,value:m.three?3:2,duration,age:0,good:error<=1,clean:error<.39,board:false,touched:false,last:i,style,slam,lay};
 g.screen=null;g.called=null;g.meter=m;
 p.charge=-1;p.aiRelease=0;p.jump=.64;p.busy=.596;p.vx*=.11;p.vz*=.11;p.stamina=M(0,p.stamina-(slam?.165:.056));
 face(p,-p.x,target.z-p.z);anim(p,slam?'slam':lay?'layup':'shoot',slam?.75:.676);add(g,i,'fga');
 event(g,'shoot',p.team,style+' · '+(slam?'冲击篮筐':error<.4?'完美出手':error<=1?'节奏不错':q>0?'偏重':'偏轻'),p.i)
}
function basket(g,sh){
 const i=sh.by,t=sh.team,n=sh.value,b=g.b;
 g.s[t]+=n;add(g,i,'fg');add(g,i,'pts',n);if(n===3)add(g,i,'three');
 const assist=g.assist?.to===i&&g.assist.by!==i&&g.t-g.assist.at<5.7;
 if(assist)add(g,g.assist.by,'ast');
 b.vx*=.09;b.vz*=.09;b.vy=-2.52;
 const by=(i%5+1)+' 号',desc=sh.slam?'暴扣':sh.board?'打板':sh.touched?'弹入':sh.clean?'空心':sh.style;
 segment(g,1-t,by+desc+' +'+n+(assist?' · '+(g.assist.by%5+1)+' 号助攻':''),n)
}
function flight(g,dt){
 const b=g.b,sh=g.shot,goal=hoop(g,sh.team),d=sign(g,sh.team);
 const old={x:b.x,y:b.y,z:b.z};sh.age+=dt;
 b.x+=b.vx*dt;b.z+=b.vz*dt;b.y+=b.vy*dt-.5*G*dt*dt;b.vy-=G*dt;
 if(sh.slam&&!sh.blocked){
  const u=clip(sh.age/sh.duration,0,1);
  b.y=mix(old.y,ring+.21,N(1,dt*12));
  if(u>.73)b.y=ring+.21-(u-.73)*.92;
  if(u>=.982){basket(g,sh);return}
 }
 if(g.phase==='shot'&&sh.age<.362){
  for(const j of list(1-sh.team)){
   const other=g.p[j],near=range(b,other);
   if(other.up>.19&&near<(sh.slam?.485:.704)&&b.y<other.h+.725+other.up&&(!sh.slam||sh.age<.135)){
    sh.touched=true;sh.blocked=true;sh.last=j;g.phase='free';
    b.vz=-d*4.6;b.vx=other.x<0?2.1:-2.1;b.vy=-1.74;add(g,j,'blk');
    event(g,'block',other.team,(other.slot+1)+' 号封盖',j);break
   }
  }
 }
 if(sh.slam&&!sh.blocked)return;
 const board=rim+.395-radius;
 if(d*b.z>board&&d*old.z<=board&&b.y>=2.859&&b.y<4.05&&A(b.x)<1.014){
  b.z=board*d;b.vz=-d*A(b.vz)*.757;b.vy*=.91;sh.board=true;
  event(g,'glass',sh.team,'擦板',sh.by)
 }
 if(old.y>=ring&&b.y<ring&&b.vy<0){
  const f=(old.y-ring)/(old.y-b.y);
  if(L(mix(old.x,b.x,f),mix(old.z,b.z,f)-goal.z)<=.118){basket(g,sh);return}
 }
 const u=b.x,v=b.z-goal.z,r=M(.0001,L(u,v)),s=r-.234,t=b.y-3.041,dist=L(s,t);
 if(dist<.128&&r>.113){
  const inv=1/M(dist,.00001),nx=u/r*s*inv,nz=v/r*s*inv,ny=t*inv,dot=b.vx*nx+b.vy*ny+b.vz*nz;
  if(dot<0){
   b.vx=(b.vx-1.61*dot*nx)*.951;b.vy=(b.vy-1.61*dot*ny)*.934;b.vz=(b.vz-1.61*dot*nz)*.951;
   b.x+=nx*(.129-dist);b.y+=ny*(.129-dist);b.z+=nz*(.129-dist);
   if(!sh.touched)event(g,'rim',sh.team,'碰筐',sh.by);
   sh.touched=true;sh.rim=true
  }
 }
 if(b.y<=radius){
  b.y=radius;b.vy=A(b.vy)*.65;b.vx*=.81;b.vz*=.81;g.phase='free';
  if(b.vy>.57)event(g,'bounce',sh.team,'争抢篮板',sh.by)
 }
 if(offcourt(b)||sh.age>8){
  segment(g,1-team(sh.last),sh.age>8?'重新开球':'篮球出界');return
 }
 if(b.vy<0&&b.y<2.8)g.phase='free';
 if(g.phase==='free'){
  if(g.clock<=0){periodEnd(g);return}
  g.loose+=dt;
  let best=-1,score=Infinity;
  if(sh.age<.255)return;
  for(const p of g.p){
   const gap=range(p,b);
   if(gap>=1.055||b.y>p.h+.395+p.up)continue;
   const rank=gap-.285*p.up-(p.action==='rebound'?.12:0);
   if(rank<score){score=rank;best=p.i}
  }
  if(best>=0)acquire(g,best,team(best)===sh.team?'进攻篮板':'防守篮板','rebound')
 }
}

const attackClassic=[[0,4.91],[-5.42,7.16],[5.46,7.24],[-5.83,11.56],[2.27,10.64]];
const attackWide=[[0,4.9],[-4.51,5.86],[4.51,5.86],[-6.64,11.98],[6.64,11.98]];
const lanes=[[0,1.6],[-4.73,4.19],[4.73,4.31],[-3.06,6.95],[2.81,7.91]];
function attackTarget(g,p){
 const r=p.role,t=p.team,dir=sign(g,t),depth=dir*g.b.z,s=g.screen;
 if(s&&s.mate===p.i){
  if(!s.roll)return s.target;
  return local(g,t,s.target.x*dir>0?-.97:.97,11.23)
 }
 if(g.pass?.to===p.i)return g.pass.target;
 const shape=g.plan[t]?attackWide:attackClassic;
 const u=clip((depth+4.5)/9.05,0,1);
 let x=mix(lanes[r][0],shape[r][0],u),z=mix(depth+lanes[r][1],shape[r][1],u);
 // Stagger cuts so the weak-side wing does not crowd the ball handler.
 const time=g.active+r*2.7,cut=clip(Math.sin(time*.72)*1.7-.586,0,1);
 if(u>.83&&p.swap<=0){
  if(!g.plan[t]&&(r===1||r===2)&&g.b.x*dir*x>0){
   const weight=clip((g.active-3)*.44,0,1)*cut;
   x=mix(x,.91*Math.sign(x),weight);z=mix(z,11.56,weight)
  }else{x+=.267*Math.sin(time*.958);z+=.45*Math.cos(time*.685)}
 }
 if(r===0&&p.i!==g.holder&&u>.74)x=clip(g.b.x*dir*.495,-2.45,2.45);
 let pt=local(g,t,x,z);
 if(g.holder>=0&&g.holder!==p.i&&range(pt,g.p[g.holder])<1.89){
  pt.x=clip(pt.x+(pt.x>g.p[g.holder].x?1:-1)*2.48,-6.73,6.73);
  pt.z-=dir*.99
 }
 return pt
}
function guardTarget(g,p){
 const t=p.team,d=sign(g,1-t),rimPos=hoop(g,1-t);
 const opp=g.p.find(q=>q.team!==t&&q.role===p.role);
 const ball=g.holder>=0?g.p[g.holder]:g.b;
 const carry=opp.i===g.holder||g.pass?.to===opp.i;
 const h=M(.1,range(opp,rimPos)),press=carry?clip(h*.391,.62,1.162):clip(h*.174,.91,2.63);
 const shade=carry?0:clip((6.63-range(ball,rimPos))*.072,0,.32);
 let x=opp.x+(rimPos.x-opp.x)*press/h,z=opp.z+(rimPos.z-opp.z)*press/h;
 if(!carry&&g.b.z*d>1){x=mix(x,ball.x,shade+.063);z=mix(z,ball.z,shade)}
 if(g.b.z*d<.5){
  const wait=carry?N(.65,opp.z*d+2.55):2.53+p.role*.824;
  z=d*M(wait,z*d);x=clip(x,-5.9,5.9)
 }
 if(carry&&!controlled(g,opp.i)&&g.active>6.3&&h>4.1)x+=.52*Math.sin(g.t*1.3);
 return {x:clip(x,-7,7),z:clip(z,-13.39,13.39)}
}
function reboundSpot(g,p){
 const d=sign(g,g.turn),goal=hoop(g,g.turn);
 if(g.phase==='free'||g.shot?.age>.69){
  if((p.role>1)||range(p,g.b)<3.9||g.loose>.99)return {x:clip(g.b.x+g.b.vx*.12,-7.18,7.18),z:clip(g.b.z+g.b.vz*.12,-13.6,13.6)}
 }
 return {x:goal.x+(p.role===0?0:p.role%2?-1.52:1.52),z:goal.z-d*[5.84,3.72,2.68,1.55,.96][p.role]}
}
function target(g,p){
 if(g.phase==='free'||g.phase==='shot')return reboundSpot(g,p);
 return p.team===g.turn?attackTarget(g,p):guardTarget(g,p)
}
function toPoint(p,goal,sprint=false){
 const dx=goal.x-p.x,dz=goal.z-p.z,h=M(.47,L(dx,dz));return {x:dx/h,z:dz/h,sprint}
}
function botHolder(g,p){
 const dir=sign(g,p.team),goal=hoop(g,p.team),m=meter(g),v=dir*p.z;
 if(p.charge>=0){
  if(p.charge>=p.aiRelease)shoot(g);
  return input()
 }
 if(g.called&&g.called.until>g.t&&g.called.to!==p.i&&!p.busy&&(!g.front||g.p[g.called.to].z*dir>=0)){
  if(pass(g,g.called.to))return input()
 }
 const force=g.left<2.36||g.clock<2.38,close=m.dist<2.09;
 const lane=p.slot%2?-1:1;
 const trail=Math.sin(g.active*1.38+p.slot)*.78;
 let aim=local(g,p.team,trail+lane*1.24,5.08);
 if(v<1.4&&!force){
  const av=toPoint(p,aim,true);
  if(g.active>2&&p.think<=0&&g.passCount<2){
   const j=receiver(g,p.i,null,.87),q=g.p[j];
   p.think=.655;
   if(q&&dir*(q.z-p.z)>3.56&&canReachPass(g,p,q)>.95&&pass(g,j))return input()
  }
  return av
 }
 if((force||p.think<=0)&&!p.busy){
  const qid=receiver(g,p.i,null,.865),q=g.p[qid];
  const better=q&&(roomToShoot(g,q)>roomToShoot(g,p)+.68||range(q,goal)+2.46<m.dist)&&canReachPass(g,p,q)>.591&&dir*q.z>0;
  const rangeShot=m.three&&m.dist<8.65&&m.guard<.85&&random(g)<.635;
  if(!force&&!close&&!rangeShot&&q&&g.passCount<3&&(better||(g.passCount===0&&m.guard>.19&&random(g)<.613)||random(g)<.103)&&pass(g,qid))return input();
  const fire=force||close||rangeShot||g.active>14||m.dist<8.15&&((m.guard<.43&&random(g)<.63)||(g.passCount>1&&random(g)<.35));
  if(fire){
   const quality=clip((1.16+m.guard*.73+M(0,m.dist-3)*.093-(close?.064:0))*(1-challenge(g,p)*.28),.89,3.25);
   p.charge=0;p.aiRelease=clip((m.centre+(random(g)*2-1)*m.width*quality)*1.06,.133,1.057);
   return input()
  }
  if(m.guard>.23&&g.t-g.screenAt>5.4&&m.dist>3.2)screen(g,p.i,-1);
  p.think=.51+random(g)*.78;
  if(m.guard>.26&&m.dist<8.48)drive(g,p,toPoint(p,local(g,p.team,lane*2.18,10.65)))
 }
 if(m.dist<8.04||g.active>6.2)aim=local(g,p.team,lane*1.08+trail,11.67);
 return toPoint(p,aim)
}
function bot(g,p){
 if(g.phase==='live'&&g.holder===p.i)return botHolder(g,p);
 const mark=target(g,p),v=toPoint(p,mark,range(p,mark)>5.72);
 if(g.phase==='free'||g.phase==='shot'){
  if(g.shot.age>.64&&range(p,g.b)<1.1&&g.b.y<3.72&&g.b.vy<0&&g.b.y>p.h+.23)jump(p,'rebound');
  return v
 }
 if(p.team!==g.turn&&g.phase==='live'){
  const q=g.p[g.holder],gap=range(p,q);
  if(p.think<=0&&gap<1.7){
   p.think=(.36+random(g)*.64)*(1-.238*challenge(g,p));
   if(q.charge>.217&&gap<1.37&&random(g)<.32+.14*challenge(g,p))jump(p);
   else if(q.protect<=0&&gap<1.115&&random(g)<.044+.03*challenge(g,p))trySteal(g,p)
  }
 }
 return v
}
function move(g,p,v,dt){
 const boosting=p.boost>0,holder=p.i===g.holder;
 if(boosting)v=p.dash;
 const sprint=v.sprint&&p.stamina>.035&&p.charge<0&&L(v.x,v.z)>.15;
 const speed=boosting?9.829:p.charge>=0?.695:p.jump>0?2.08:p.screened>0?1.35:p.busy>0?2.477:(holder?4.597:5.097)*(sprint?1.429:1)*(p.stamina<.084?.875:1)*(1+.0875*challenge(g,p));
 const f=1-Math.exp(-(boosting?29:16)*dt);
 p.vx+=f*(v.x*speed-p.vx);p.vz+=f*(v.z*speed-p.vz);
 p.stamina=clip(p.stamina+dt*(sprint?-.14:p.boost>0?0:.077),0,1);
 p.x+=p.vx*dt;p.z+=p.vz*dt;
 if(p.anim<.23){
  if(holder){
   const s=sign(g,p.team);
   if(p.charge>=0||p.z*s>4||L(p.vx,p.vz)<.48)face(p,-p.x,s*rim-p.z);
   else face(p,p.vx,p.vz)
  }else if(L(p.vx,p.vz)>3.36)face(p,p.vx,p.vz);else face(p,g.b.x-p.x,g.b.z-p.z)
 }
}
function confine(p){p.x=clip(p.x,-7.24,7.24);p.z=clip(p.z,-13.74,13.74)}
function collisions(g){
 for(let n=0;n<2;n++)for(let i=0;i<9;i++)for(let j=i+1;j<10;j++){
  const a=g.p[i],b=g.p[j],dx=a.x-b.x,dz=a.z-b.z;
  if(A(dx)>.847||A(dz)>.847)continue;
  const h=L(dx,dz),min=a.team===b.team?.815:.845;
  if(h>=min)continue;
  const sx=h>.0001?dx/h:1,sz=h>.0001?dz/h:0;
  let w=.5;
  if(a.team!==b.team&&g.screen?.hold>0&&!g.screen.roll){
   if(g.screen.mate===a.i){w=.07;b.screened=.212}
   if(g.screen.mate===b.i){w=.93;a.screened=.212}
  }
  if(a.boost>0)w=.275;else if(b.boost>0)w=.725;
  a.x+=sx*(min-h)*w;a.z+=sz*(min-h)*w;
  b.x-=sx*(min-h)*(1-w);b.z-=sz*(min-h)*(1-w)
 }
 for(const p of g.p)confine(p)
}
function timers(g,dt){
 for(const v of g.input){v.age+=dt;if(v.age>.54){v.x=v.z=0;v.sprint=false}}
 for(const p of g.p){
  for(const k of ['busy','cool','jump','boost','anim','receive','protect','think','screened','swap'])p[k]=M(0,p[k]-dt);
  if(p.anim<=0)p.action='';
  p.up=p.jump>0?Math.sin(PI*p.jump/.64)*(p.action==='slam'?1.51-.6*(p.h-1.21):p.action==='layup'?.765:.59):0
 }
 if(g.called&&g.t>g.called.until)g.called=null;
 if(g.screen){
  const s=g.screen;s.elapsed+=dt;
  if(range(g.p[s.mate],s.target)<.64||s.elapsed>2.41)s.hold+=dt;
  if(s.hold>=.865)s.roll=true;
  if(s.elapsed>5.645||s.team!==g.turn)g.screen=null
 }
 g.transition=M(0,g.transition-dt)
}
function tick(g,dt){
 if(g.end)return;
 g.t+=dt;timers(g,dt);
 if(g.phase==='point'||g.phase==='break'){
  if(g.phase==='point'&&g.points){
   g.b.y=M(radius,g.b.y+g.b.vy*dt);g.b.vy-=G*dt;
   if(g.b.y<=radius)g.b.vy*=-.441
  }
  g.wait-=dt;
  if(g.wait<=0){
   if(g.phase==='break')newQuarter(g);
   else if(g.clock<=0)periodEnd(g);
   else inbound(g,g.turn)
  }
  return
 }
 g.clock=M(0,g.clock-dt);g.active+=dt;
 if(g.clock<=0&&g.phase!=='shot'){periodEnd(g);return}
 if(g.phase==='live'||g.phase==='pass'){
  g.left=M(0,g.left-dt);
  if(!g.left){turnover(g,'24 秒进攻违例');return}
  if(!g.front){
   if((g.phase==='live'?g.p[g.holder]:g.b).z*sign(g,g.turn)>.13)g.front=true;
   else if((g.eight=M(0,g.eight-dt))<=0){turnover(g,'8 秒未过半场');return}
  }else if(g.phase==='live'&&g.p[g.holder].z*sign(g,g.turn)<-.23){turnover(g,'回场违例');return}
 }
 const first=g.turn*5;
 for(let k=0;k<10;k++){
  const p=g.p[(first+k)%10],seat=own(g,p.i),v=seat>=0?g.input[seat]:bot(g,p);
  move(g,p,v,dt)
 }
 collisions(g);
 if(g.phase==='live'){
  const p=g.p[g.holder];
  if(p.charge>=0)p.charge+=dt;
  g.meter=meter(g);g.b=inHand(g,p);
  if(p.charge>1.161)shoot(g)
 }else if(g.phase==='pass')advancePass(g,dt);
 else if(g.phase==='shot'||g.phase==='free')flight(g,dt)
}
function view(g){
 const {input,seed,assist,screenAt,called,...v}=g;
 v.p=g.p.map(p=>{
  const {dash,aiRelease,think,receive,protect,guard,...safe}=p;return safe
 });
 v.look=g.control.map(i=>i>=0?target(g,g.p[i]):null);
 v.routes=g.p.filter(p=>p.swap>0).map(p=>({i:p.i,...target(g,p)}));
 v.open=g.phase==='live'&&g.holder>=0?receiver(g,g.holder,g.input[own(g,g.holder)],.71):-1;
 if(g.shot)v.shot={by:g.shot.by,age:g.shot.age,style:g.shot.style,value:g.shot.value};
 if(g.pass)v.pass={by:g.pass.by,to:g.pass.to};
 if(!g.end){delete v.stats;delete v.trace}
 return v
}
module.exports={start,steer,tick,action,view,clear,meter,three,hoop,turnover,periodEnd,pass,acquire,basket,shot:shoot,target};
