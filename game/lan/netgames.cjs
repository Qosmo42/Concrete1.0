/* Shared, host-authoritative rally sports. Court coordinates are metres.
   Each arc is an exact solution under constant gravity and linear air drag.
   Rebounds and tape contact are evaluated at substep time, including service. */
'use strict';
const R=require('./rules.js');
const {abs:A,min:N,max:M,hypot:L,exp,sin,PI}=Math;
const clamp=(x,a,b)=>M(a,N(b,x)),sign=i=>1-i*2;
const distance=(a,b)=>L(a.x-b.x,a.z-b.z);
const profile={
 tennis:{half:4.115,depth:11.885,r:.0335,top:0,drag:.244,g:9.81,speed:6.49,step:1.08},
 pingpong:{half:.7625,depth:1.37,r:.02,top:.760,drag:.81,g:9.81,speed:3.42,step:.29},
 volleyball:{half:4.5,depth:9,r:.105,top:0,drag:.128,g:9.81,speed:5.57,step:.8}
};
const H={frog:1.62,mouse:1.36,little:1.21,pink:1.61,soy:1.52};
const volley=g=>g.kind==='volleyball',ping=g=>g.kind==='pingpong',tennis=g=>g.kind==='tennis';
const ball=(x,y,z,vx=0,vy=0,vz=0)=>({x,y,z,vx,vy,vz});
const axis=()=>({x:0,z:0,age:50});
const swing=(p,k,life=.385)=>{p.action=k;p.anim=life;p.duration=life;p.busy=life*.6};
const unit=(i,h)=>({i,team:i%2,slot:i>>1,role:i>>1,h:H[h]||1.5,x:0,z:0,yaw:i%2?0:PI,vx:0,vz:0,up:0,jump:0,busy:0,cool:0,charge:-1,anim:0,action:'',duration:1});
const metrics=()=>({aces:0,attacks:0,blocks:0,errors:0,winners:0,faults:0,hits:0,points:0});
function event(g,name,by,txt,at=null){
 g.event={id:++g.step,name,by,txt,time:g.t};
 if(at)g.event.contact=[at.x,at.y,at.z]
}
function start(kind,first,avatars,format){
 const opts=R.GAMES[kind].formats;
 if(!opts.some(a=>a[0]===format))format=opts[0][0];
 const crew=kind==='volleyball'?R.rallyLineup(avatars):avatars;
 const g={...R.table(kind,first),format,p:crew.map((a,i)=>unit(i,a)),control:[0,1],input:[axis(),axis()],queued:[null,null],
   s:[0,0],games:[0,0],server:first,tie:kind==='tennis'&&format===7,tieFirst:first,total:0,faults:0,
   rotation:[0,0],read:null,touches:0,previous:-1,goal:-1,stats:[metrics(),metrics()],b:ball(0,1,0),fly:null,cache:null,
   serial:0,t:0,liveTime:0,left:15,run:0,rally:0,wait:0,phase:'serve',event:null};
 prepare(g);return g
}
const formation=[[2.96,6.82],[3.03,1.92],[0,1.48],[-3,1.98],[-2.92,6.76],[-.12,5.64]];
function station(g,p){
 const s=sign(p.team),[x,z]=formation[p.role];
 return {x:x*s,z:z*s}
}
function prepare(g){
 g.serial++;g.phase='serve';g.turn=g.server;g.wait=0;g.liveTime=0;g.left=15;
 g.fly=null;g.input=[axis(),axis()];g.queued=[null,null];g.previous=-1;g.goal=-1;
 g.read=null;g.touches=g.rally=0;g.control=[0,1];g.cache=null;
 const t=g.turn,s=sign(t),r=(g.s[0]+g.s[1])%2===0?1:-1;
 for(const p of g.p){
  const d=sign(p.team),mine=p.team===t;
  Object.assign(p,{vx:0,vz:0,busy:0,up:0,jump:0,anim:0,action:'',cool:0,yaw:d>0?PI:0});
  if(volley(g)){
   p.role=(p.slot+6-g.rotation[p.team])%6;
   Object.assign(p,station(g,p));
   if(mine&&p.role===0){p.x=s*2.37;p.z=s*9.71;g.control[t]=p.i}
   if(!mine&&p.role===5)g.control[p.team]=p.i
  }else if(tennis(g)){p.x=r*d*(mine?1.82:2.17);p.z=d*(mine?12.49:11.78)}
  else {p.x=d*(mine?-.32:0);p.z=d*(mine?1.99:2.05)}
 }
 const p=g.p[g.control[t]];
 g.b=ball(p.x+s*(ping(g)?.267:.377),ping(g)?1.104:p.h*.766,p.z-s*(ping(g)?.287:.325));
 event(g,'serve',t,tennis(g)&&g.faults?'二次发球':'准备发球')
}
function clear(g,i){g.input[i]=axis();g.queued[i]=null;if(g.read?.team===i)g.read=null}
function steer(g,i,m){
 if(!R.valid(i,2)||![m.x,m.z].every(Number.isFinite)||A(m.x)>2||A(m.z)>2)return;
 const v=sign(i)/M(1,L(m.x,m.z));g.input[i]={x:v*m.x,z:v*m.z,age:0}
}
function scoreLabel(g,i){
 if(!tennis(g)||g.tie||g.end)return ''+g.s[i];
 if(g.s[0]>=3&&g.s[1]>=3)return g.s[0]===g.s[1]?'40':g.s[i]>g.s[1-i]?'AD':'40';
 return ['0','15','30','40'][g.s[i]]||'0'
}
function publicScore(g){
 if(tennis(g)&&g.format!==7)return g.end?g.games.map(String):g.games.map((n,i)=>n+'局 '+scoreLabel(g,i));
 return g.s.map(String)
}
function award(g,t,txt,unforced=false){
 if(g.end||g.phase==='point')return;
 const o=1-t,initial=g.server;
 g.read=null;g.phase='point';g.wait=1.7;g.fly=null;g.queued=[null,null];g.faults=0;g.s[t]++;g.stats[t].points++;g.total++;
 if(unforced)g.stats[o].errors++;
 else if(g.rally===1&&initial===t)g.stats[t].aces++;
 else g.stats[t].winners++;
 let won=false;
 if(tennis(g)){
  if(g.tie){
   won=g.s[t]>=7&&g.s[t]-g.s[o]>=2;
   g.server=g.tieFirst^(Math.ceil((g.s[0]+g.s[1])/2)%2);
   if(won&&g.format!==7)g.games[t]++
  }else if(g.s[t]>=4&&g.s[t]-g.s[o]>=2){
   g.games[t]++;g.s=[0,0];g.server=1-initial;g.wait=2.25;
   const n=g.format===3?2:6;
   if(g.games[0]===n&&g.games[1]===n){g.tie=true;g.tieFirst=g.server;txt='进入抢七'}
   else if(g.games[t]>=g.format&&g.games[t]-g.games[o]>=2)won=true;
   else txt='拿下本局'
  }
 }else{
  won=g.s[t]>=g.format&&g.s[t]-g.s[o]>=2;
  if(ping(g)){
   const extra=g.s[0]>=g.format-1&&g.s[1]>=g.format-1;
   g.server=g.first^((extra?g.total:Math.floor(g.total/2))%2)
  }else{
   if(t!==initial)g.rotation[t]=(g.rotation[t]+1)%6;
   g.server=t
  }
 }
 g.turn=t;event(g,'point',t,txt);
 if(won)R.finish(g,t,tennis(g)?g.format===7?'抢七获胜':'盘赛获胜':volley(g)?'排球获胜':'单打获胜')
}
function serviceMiss(g,desc,letBall=false){
 if(!letBall)g.stats[g.server].faults++;
 if(!letBall&&(!tennis(g)||g.faults)){award(g,1-g.server,tennis(g)?'双误':desc,true);return}
 if(!letBall)g.faults=1;
 g.phase='point';g.wait=1.26;g.fly=null;g.turn=g.server;g.queued=[null,null];event(g,'again',g.server,letBall?'擦网入区 · 重发':desc+' · 二发')
}
const span=(drag,t)=>-Math.expm1(-drag*t)/drag;
function arc(b,x,y,z,time,drag,grav,spin=0){
 const h=span(drag,time),lift=grav/drag;
 return {x0:b.x,y0:b.y,z0:b.z,vx:(x-b.x)/h,vz:(z-b.z)/h,vy:(y-b.y+lift*time)/h-lift,
  x,y,z,time,t:0,drag,grav,spin,crossed:b.z*z>=0}
}
function sample(f,t){
 const {drag,grav}=f,h=span(drag,t),e=Math.exp(-drag*t),u=t/f.time,k=grav/drag;
 const curve=4*f.spin*u*(1-u);
 return ball(f.x0+f.vx*h+curve,f.y0+(f.vy+k)*h-k*t,f.z0+f.vz*h,f.vx*e+4*f.spin*(1-2*u)/f.time,(f.vy+k)*e-k,f.vz*e)
}
function crossing(f){
 const u=1+f.z0*f.drag/f.vz;
 if(u<=0||u>=1)return null;
 return sample(f,-Math.log(u)/f.drag)
}
function tape(g,x){
 if(volley(g))return 2.439;
 if(tennis(g))return .914+.156*(x/6.4)**2;
 return .916
}
function rebound(g,f){
 const b=sample(f,f.time),table=ping(g),top=f.stroke==='top',slice=f.stroke==='slice';
 const vy=-b.vy*(table?(slice?.71:.869):slice?.51:top?.78:.676);
 const friction=table?(slice?.625:top?.92:.847):(slice?.607:top?.87:.79);
 const grav=9.81,drag=table?.876:.34;
 let lo=.015,hi=2.45;
 for(let n=0;n<21;n++){
  const t=(lo+hi)*.5;
  if((vy+grav/drag)*span(drag,t)-grav*t/drag>0)lo=t;else hi=t
 }
 const dt=M(.033,(lo+hi)/2),v=span(drag,dt)*friction;
 const next=arc(b,b.x+v*b.vx,b.y,b.z+v*b.vz,dt,drag,grav);
 next.stage=2;next.stroke=f.stroke;next.xHit=b.x;next.zHit=b.z;next.from=f.from;next.crossed=true;
 return next
}
function begin(g,f,p,name,caption,at,off=true){
 if(off){g.turn=1-p.team;g.touches=0}else g.turn=p.team;
 g.rally++;g.run=M(g.run,g.rally);g.previous=p.i;g.fly=f;f.from=p.i;g.b=sample(f,0);g.phase='live';g.left=0;
 g.queued=[null,null];g.liveTime=0;g.stats[p.team].hits++;
 p.yaw=Math.atan2(f.x-p.x,f.z-p.z);
 swing(p,name,name==='smash'||name==='spike'?.466:name==='bump'?.39:.35);
 event(g,'hit',p.team,caption,at);
 if(name==='smash'||name==='spike')g.stats[p.team].attacks++
}
function rackShot(g,i,key){
 const p=g.p[i],s=sign(i),v=g.input[i],serve=g.phase==='serve',table=ping(g),k=profile[g.kind];
 let b=g.b;
 const soft=key==='soft',high=b.y>(table?1.035:1.13);
 const hard=key==='smash',edge=!serve&&distance(b,p)>(table?.986:1.384);
 const side=((g.s[0]+g.s[1])%2===0?1:-1)*s;
 let tx,ty=k.top+k.r,tz,time,spin=0,gravity=k.g;
 if(serve){
  if(table){
   b=ball(p.x+s*.286,1.147,p.z-s*.485);
   tx=clamp(v.x*.62,-.689,.689);tz=-s*(soft?.588:hard?1.173:.897)+v.z*.133;
   const a=arc(b,(b.x+tx)*.5,ty,s*.838,hard?.211:.255,k.drag,k.g);
   const impact=sample(a,a.time),duration=hard?.431:soft?.596:.513;
   a.follow=arc(impact,tx,ty,tz,duration,k.drag,k.g,v.x*.029);
   Object.assign(a,{stage:0,serve:true,stroke:soft?'slice':hard?'fast':'top'});
   Object.assign(a.follow,{stage:1,serve:true,from:i,stroke:a.stroke});
   begin(g,a,p,'serve','发球',b);return
  }
  b=ball(p.x+s*.265,p.h+.902,p.z-s*.38);p.jump=.566;
  tx=-side*clamp(1.86-side*v.x*2.29,.17,4.202);tz=-s*(soft?3.14:hard?6.042:5.143)+v.z*.673;
  time=soft?1.127:hard?.713:.904;spin=soft?s*.143:0;
 }else{
  const target=table?.625:3.732,depth=table?(soft?.608:hard?1.143:1.019):(soft?4.671:hard?10.79:9.61);
  const aim=A(v.x)>.06?v.x*target:clamp(-p.x*.535,-target*.86,target*.86);
  tx=aim+Math.sign(aim)*(edge?(table?.205:.547):0);
  tz=-s*depth+v.z*(table?.188:1.28);
  const dist=L(tx-b.x,tz-b.z);
  if(table){time=soft?.658:hard?(high?.397:.491):clamp(.245+dist*.108,.487,.615);spin=soft?s*.058:-s*.021;gravity=soft?8.78:hard?10.21:11.43}
  else{time=soft?1.41:hard?clamp(dist/(high?22.7:20.8),high?.651:.817,1.2):clamp(.42+dist/22.11,1.01,1.65);spin=(soft?.285:-.112)*s;gravity=soft?9.14:hard?10.16:11.35}
 }
 let f=arc(b,tx,ty,tz,time,k.drag,gravity,spin);
 // A controlled rally favours clearance. Hard drives from a low contact have less margin.
 if(!hard||!edge&&!serve){
  for(let n=0;n<28;n++){
   const q=crossing(f);
   if(!q||q.y>tape(g,q.x)+k.r+(hard?(table?.016:.089):(table?.031:.162)))break;
   f=arc(b,tx,ty,tz,time+=table?.018:.058,k.drag,gravity,spin)
  }
 }
 f.stage=1;f.serve=serve;f.stroke=soft?'slice':hard?'fast':'top';
 begin(g,f,p,serve?'serve':hard?'smash':soft?'drop':'hit',serve?(tennis(g)&&g.faults?'二发':'发球'):hard?(table?high?'扣杀':'快攻':'平击'):soft?(table?'搓球':'切削'):table?'攻球':g.fly.stage===1?'截击':'上旋球',b)
}


function pickRelay(g,t,target,exclude=-1,prefer=-1){
 let best=-1,cost=Infinity;
 for(const q of g.p){
  if(q.team!==t||q.i===exclude)continue;
  const w=distance(q,target)+(q.role===prefer?-2.99:0)+q.busy*2;
  if(w<cost){cost=w;best=q.i}
 }
 return best
}
function change(g,i,j){
 if(!g.p[j]||g.p[j].team!==i||g.phase==='serve'&&i===g.turn)return;
 g.control[i]=j;g.queued[i]=null
}
function volleyShot(g,i,key,blocking=false){
 const p=g.p[g.control[i]],v=g.input[i],s=sign(i),serve=g.phase==='serve',k=profile.volleyball;
 let b=g.b;
 if(!serve&&!blocking){
  if(g.previous===p.i){award(g,1-i,'连续触球',true);return}
  if(g.touches>=3){award(g,1-i,'四次触球',true);return}
  g.touches++
 }
 const spike=key==='smash'&&b.y>2.18&&!serve&&!blocking;
 const over=serve||blocking||key!=='main'||g.touches>=3;
 let x,z,y,time,who=-1,stroke,caption;
 if(over){
  const force=spike||key==='smash'&&serve;
  if(serve)b=ball(p.x+s*.245,p.h+1.067,p.z-s*.321);
  const aim=A(v.x)>.048?v.x*3.98:serve?-.299*s:-p.x*.43;
  x=clamp(aim,-4.59,4.59);y=k.r;
  z=-s*(blocking?2.54:serve?key==='soft'?3.522:force?7.537:6.26:key==='soft'?2.677:force?6.861:5.482)+v.z*(blocking?.42:1.52);
  time=serve?(force?1.37:key==='soft'?1.895:1.69):blocking?.762:spike?.79:key==='soft'?1.376:1.594;
  if(!serve&&A(b.z)>4)time+=.265;
  stroke=serve?'serve':blocking?'block':spike?'spike':key==='soft'?'tip':'hit';
  caption=serve?(force?'大力发球':key==='soft'?'发短球':'发球'):blocking?'拦网':spike?'扣球':key==='soft'?'轻吊':'攻过网';
  if(serve||spike)p.jump=.67
 }else{
  const set=g.touches===2;
  const wing=A(v.x)>.12?Math.sign(v.x)*s:(p.x*s>0?-1:1);
  const aim=set?{x:wing*s*2.74,z:s*1.52}:{x:s*.489,z:s*2.01};
  who=pickRelay(g,i,aim,p.i,set?(wing>0?1:3):2);
  const q=g.p[who],pt=station(g,q);
  x=aim.x*.885+pt.x*.115;z=aim.z*.92+pt.z*.08;y=k.r;
  time=clamp((set?1.72:1.535)+distance(q,aim)*.058,1.48,2.28);
  stroke=set?'set':'bump';caption=(set?'二传':'一传')+' → '+(q.slot+1)+' 号'
 }
 let f=arc(b,x,y,z,time,k.drag,k.g);
 if(over&&!blocking){
  for(let n=0;n<40;n++){
   const mid=crossing(f);
   if(!mid||mid.y>tape(g,mid.x)+k.r+(spike?.053:.19))break;
   if(spike&&time>1.13)break;
   f=arc(b,x,y,z,time+=.048,k.drag,k.g)
  }
 }
 Object.assign(f,{stage:1,stroke,serve,over});
 begin(g,f,p,stroke,caption,b,over);
 if(over){
  const spot=sample(f,M(0,f.time-.167));
  who=pickRelay(g,1-i,spot);
  if(blocking){g.stats[i].blocks++;p.jump=M(.21,p.jump)}
 }
 g.goal=who;change(g,g.turn,who);
 // The blocker may commit while the opponent's set is still descending.
 // A tip or an attack away from that lane beats the committed block.
 const read=g.read;g.read=null;
 if(spike&&read?.team===g.turn&&read.until>=g.t){
  const r=g.p[read.by],at=crossing(f);
  if(at&&at.y<=3.69&&distance(r,at)<1.99)armBlock(g,g.turn,read.by,false)
 }
}
function readBlock(g,i){
 if(!volley(g)||g.phase!=='live'||g.turn===i||g.fly?.stroke!=='set'||g.read||g.b.vy>.3||g.b.y<1.63||g.fly.time-g.fly.t>1.085)return -1;
 const predicted={x:g.fly.x*.81,z:sign(i)*.75};
 let best=-1,d=2.56;
 for(const p of g.p)if(p.team===i&&p.role>=1&&p.role<=3&&p.busy<.1){
  const cost=distance(p,predicted);
  if(cost<d){best=p.i;d=cost}
 }
 return best
}
function armBlock(g,i,j,announce=true){
 change(g,i,j);const p=g.p[j];p.jump=.548;p.cool=.55;swing(p,'block',.596);
 g.fly.block=j;if(announce)event(g,'jump',i,(p.slot+1)+' 号起跳拦网')
}
function canContact(g,p,b,f,dt=0){
 const s=sign(p.team);
 if(p.busy>dt||s*b.z<.04)return false;
 const d=distance(p,b);
 if(volley(g)){
  if(p.i===g.previous||g.liveTime+dt<.185)return false;
  const reach=g.touches===2?3.34:g.touches===1?2.492:2.188;
  return b.vy<=1.07&&d<=1.457&&b.y>.133&&b.y<=reach
 }
 if(f.stage===0||f.stage===1&&(f.serve||ping(g)))return false;
 if(ping(g))return b.y>=.684&&b.y<=1.67&&d<1.164&&b.z*s< p.z*s+.445;
 return b.y>=.082&&b.y<=2.277&&d<1.659&&b.z*s<p.z*s+.876
}
function blockable(g,i){
 const f=g.fly;if(!volley(g)||g.phase!=='live'||!f?.over||f.serve||f.stroke==='block'||i!==g.turn||g.touches!==0)return -1;
 const s=sign(i),t=crossing(f);
 if(!t||f.crossed||f.block>=0||g.b.z*s<-3.188||g.b.z*s>0||t.y>3.627)return -1;
 let id=-1,cost=2.292;
 for(const p of g.p)if(p.team===i&&p.role>=1&&p.role<=3){
  const d=L(t.x-p.x,p.z*.49);
  if(d<cost&&p.busy<.09){id=p.i;cost=d}
 }
 return id
}
function hit(g,i,key){
 if(i!==g.turn||g.phase==='point')return false;
 if(g.phase==='serve'){
  if(volley(g))volleyShot(g,i,key);else rackShot(g,i,key);
  return true
 }
 if(g.phase!=='live'||!g.fly)return false;
 if(volley(g)&&key==='smash'){
  const j=blockable(g,i);
  if(j!==-1){
   armBlock(g,i,j);return true
  }
 }
 const p=g.p[g.control[i]];
 if(!canContact(g,p,g.b,g.fly))return false;
 if(volley(g))volleyShot(g,i,key);else rackShot(g,i,key);
 return true
}
function action(g,i,m){
 if(g.end||m.serial!==g.serial||!R.valid(i,2)||g.phase==='point')return;
 if(volley(g)&&m.key==='smash'&&i!==g.turn){
  const j=readBlock(g,i);
  if(j>=0){g.read={team:i,by:j,until:g.t+.751};change(g,i,j)}
  return
 }
 if(volley(g)&&['pick','switch'].includes(m.key)){
  if(g.read?.team===i)g.read=null;
  if(m.key==='pick'){if(R.valid(m.slot,6))change(g,i,m.slot*2+i);return}
  const n=g.turn===i&&g.goal>=0&&g.p[g.goal]?.team===i?g.goal:pickRelay(g,i,g.b,g.control[i]);
  change(g,i,n);return
 }
 if(!['main','soft','smash'].includes(m.key)||i!==g.turn||g.queued[i])return;
 if(!hit(g,i,m.key)&&g.phase==='live')g.queued[i]={key:m.key,ttl:ping(g)?.309:.405}
}
function move(g,p,v,dt){
 const k=profile[g.kind],s=sign(p.team),factor=1-Math.exp(-(ping(g)?24:14)*dt);
 const speed=k.speed*(p.jump>0?.32:1);
 p.vx+=(v.x*speed-p.vx)*factor;p.vz+=(v.z*speed-p.vz)*factor;
 p.x+=p.vx*dt;p.z+=p.vz*dt;
 const bounds=tennis(g)?[6.43,.657,15.28]:ping(g)?[1.845,1.796,2.885]:[5.7,.524,10.542];
 p.x=clamp(p.x,-bounds[0],bounds[0]);p.z=s*clamp(p.z*s,bounds[1],bounds[2]);
 if(p.anim<.172)p.yaw=Math.atan2((g.b.x-p.x)*.478,-s*(ping(g)?1.8:3.81))
}
function update(g,dt){
 for(const v of g.input){v.age+=dt;if(v.age>.58)v.x=v.z=0}
 for(const p of g.p){
  for(const key of ['anim','busy','cool','jump'])p[key]=M(0,p[key]-dt);
  if(p.anim<=0)p.action='';
  p.up=p.jump>0?sin(PI*p.jump/(volley(g)?.67:.566))*(volley(g)?(p.action==='serve'?.652:.916):.412):0;
  if(g.phase==='point'||g.phase==='serve'&&p.i===g.control[g.turn])continue;
  if(p.i===g.control[p.team]){
   move(g,p,g.input[p.team],dt);
  }else{
   let dest=station(g,p);
   if(g.phase==='live'){
    if(p.i===g.goal)dest={x:g.fly.x,z:g.fly.z};
    else if(p.team!==g.turn&&p.role>=1&&p.role<=3){
     dest.x=clamp(dest.x*.862+g.b.x*.284,-3.71,3.71);
     dest.z=sign(p.team)*(g.touches>=2?.726:1.37)
    }else dest.x=clamp(dest.x+g.b.x*.104,-3.92,3.92)
   }
   const h=M(.52,distance(p,dest));
   move(g,p,{x:(dest.x-p.x)/h,z:(dest.z-p.z)/h},dt)
  }
 }
 if(volley(g)&&g.phase==='live')for(const a of g.p)for(const b of g.p){
  if(b.i>=a.i||a.team!==b.team)continue;
  const delta=distance(a,b);if(delta>.868)continue;
  const v=delta>.0001?(a.x-b.x)/delta:1,w=delta>.0001?(a.z-b.z)/delta:0;
  const d=.868-delta,weight=a.i===g.control[a.team]?.085:b.i===g.control[b.team]?.915:.5;
  const s=sign(a.team);
  a.x+=v*d*weight;b.x-=v*d*(1-weight);
  a.z=s*M(.47,s*(a.z+w*d*weight));b.z=s*M(.47,s*(b.z-w*d*(1-weight)))
 }
}
function landing(g,f){
 const b=g.b,k=profile[g.kind],t=g.turn,s=sign(t),inside=A(b.x)<=k.half+.013&&A(b.z)<=k.depth+.013;
 if(volley(g)){
  const arrived=b.z*s>0;
  if(f.over)award(g,inside&&arrived?1-t:t,inside&&arrived?'落地得分':'击球出界',!inside||!arrived);
  else award(g,1-t,'未能接起');
  return
 }
 if(f.stage===0){
  if(!inside||b.z*s>=0){serviceMiss(g,'发球未落己方台面');return}
  g.fly=f.follow;g.b=sample(g.fly,0);event(g,'bounce',g.server,'己方台面反弹');return
 }
 if(f.stage===2){award(g,1-t,ping(g)?'未能回球':'二次落地');return}
 let valid=inside&&b.z*s>0;
 if(tennis(g)&&f.serve){
  const boxSide=sign(g.server)*((g.s[0]+g.s[1])%2?-1:1);
  valid=valid&&A(b.z)<=6.413&&boxSide*b.x<=.013
 }
 if(!valid){
  if(f.serve)serviceMiss(g,'发球出界');else award(g,t,ping(g)?'回球未上台':'回球出界',true);
  return
 }
 if(f.serve&&f.letBall){serviceMiss(g,'',true);return}
 g.fly=rebound(g,f);g.b=sample(g.fly,0);event(g,'bounce',t,ping(g)?'弹台 · 迎球':'一跳 · 迎球')
}
function advance(g,dt){
 const f=g.fly,k=profile[g.kind],i=g.turn;
 const t=N(f.time,f.t+dt);
 const prev=g.b;f.t=t;g.b=sample(f,t);
 if(!f.crossed&&prev.z*g.b.z<=0){
  f.crossed=true;
  const at=crossing(f)||g.b;
  if(volley(g)&&f.block>=0){
   const blocker=g.p[f.block];
   if(blocker.up>.135&&distance(blocker,at)<1.826&&at.y<2.776+blocker.up){
    g.b=ball(at.x,at.y,.247*sign(i));change(g,i,blocker.i);volleyShot(g,i,'main',true);return
   }
  }
  if(volley(g)&&f.block>=0&&g.goal>=0&&g.control[i]===f.block)change(g,i,g.goal);
  const margin=at.y-tape(g,at.x)-k.r;
  if(margin<=0||volley(g)&&A(at.x)>4.52){
   if(f.serve&&!volley(g)&&margin>=-k.r*1.48)f.letBall=true;
   else{
    g.b=at;
    if(f.serve&&!volley(g))serviceMiss(g,'发球下网');
    else award(g,i,volley(g)&&A(at.x)>4.52?'标志杆外过网':'击球下网',true);
    return
   }
  }
 }
 if(f.t>=f.time-1e-8){landing(g,f);return}
 const q=g.queued[i];
 if(q&&!hit(g,i,q.key)){
  q.ttl-=dt;
  if(q.ttl<=0){g.queued[i]=null;const p=g.p[g.control[i]];if(p.busy<=0)swing(p,'miss',.21)}
 }
}
function tick(g,dt){
 if(g.end)return;
 g.t+=dt;g.liveTime+=dt;if(g.read&&g.read.until<g.t)g.read=null;update(g,dt);
 if(g.phase==='point'){g.wait-=dt;if(g.wait<=0)prepare(g);return}
 if(g.phase==='serve'){g.left=M(0,g.left-dt);if(!g.left)hit(g,g.turn,'main');return}
 advance(g,dt)
}
function forecast(g){
 const f=g.fly;if(!f)return null;
 const i=g.turn,s=sign(i),p=g.p[g.control[i]],k=profile[g.kind],table=ping(g),team=volley(g);
 // Predict only a legal interception window. Service and table tennis must bounce.
 const legs=[f];
 if(f.follow)legs.push(f.follow);
 const last=legs.at(-1);if(!team&&last.stage===1)legs.push(rebound(g,last));
 let lead=0,best=Infinity,pt,soon=false,high=false,intercept,when=0;
 for(const a of legs){
  if(!team&&(a.stage===0||a.stage===1&&(table||a.serve))){lead+=a.time-a.t;continue}
  for(let u=a.t;u<=a.time+1e-8;u+=1/90){
   const b=sample(a,u),dt=lead+u-a.t;
   if(b.z*s<.01||b.y<k.top+.041||b.y>(team?3.34:table?1.56:2.28))continue;
   const within=canContact(g,p,b,a,dt);
   if(!soon&&dt<(table?.208:.273)&&within){
    soon=true;high=b.y>(team?2.18:table?1.035:1.13);intercept=[b.x,b.y,b.z];when=dt
   }
   if(team&&(b.vy>0||b.y>(g.touches===2?3.295:g.touches===1?2.448:2.153)))continue;
   const z=s*clamp(b.z*s+(team?.321:table?.567:.894),table?1.877:team?.789:1.08,table?2.607:team?9.77:14.775);
   const x=clamp(b.x-(table?.047:.143)*s,-k.half-.36,k.half+.36);
   const gap=L(p.x-x,p.z-z);
   const merit=gap*.847+M(0,gap-dt*k.speed)*1.09+A(b.y-(team?(g.touches===2?3.01:1.487):table?1.072:1.141))*(table?2.56:.583);
   if(merit<best){best=merit;pt={x,z,time:dt}}
  }
  lead+=a.time-a.t
 }
 if(!pt)pt={x:f.x,z:f.z,time:M(0,f.time-f.t)};
 return {...pt,soon,high,intercept,in:when,block:blockable(g,i)>=0,slot:p.slot}
}
function view(g){
 const {input,queued,fly,cache,...v}=g;
 v.labels=publicScore(g);if(volley(g))v.readSlot=readBlock(g,1-g.turn);
 if(fly){
  const f=fly.follow||fly;
  v.fly={x:f.stage===2?f.xHit:f.x,z:f.stage===2?f.zHit:f.z,left:N(2.8,M(0,fly.time-fly.t)+(fly.follow?.time||0)),stage:fly.stage,serve:!!f.serve,stroke:f.stroke};
  v.guide=forecast(g)
 }
 return v
}
module.exports={start,tick,steer,action,clear,view,forecast,profile,arc,sample,crossing,rebound,award,serviceMiss,hit,prepare,canContact,publicScore,blockable,readBlock};
