/* Host-side court simulation, metres and seconds. Never trust a client score,
   ball trajectory, player position, hit strength or cooldown. */
'use strict';
const R=require('./rules.js');
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n)),len=Math.hypot;
const dist=(a,b)=>len(a.x-b.x,a.z-b.z);
const dir=i=>i===0?1:-1;
const input=()=>({x:0,z:0,age:0});
function person(i,h){
 return {x:0,z:0,vx:0,vz:0,yaw:i?0:Math.PI,h,up:0,action:'',anim:0,busy:0,cool:0,boost:0,protect:0,jump:0,charge:-1}
}
function ball(x=0,y=0,z=0){return {x,y,z,vx:0,vy:0,vz:0}}
function signal(g,name,by=-1,txt=''){
 g.event={id:++g.step,name,by,txt,time:g.t}
}
function start(kind,first,heights=[1.62,1.36]){
 const g={...R.table(kind,first),p:heights.map((h,i)=>person(i,h)),s:[0,0],b:ball(),input:[input(),input()],queued:[null,null],t:0,wait:0,event:null,run:0,points:0,serial:0};
 if(kind==='badminton')serve(g,first);else checkBall(g,first);
 return g
}
function reset(g){
 g.p=g.p.map((p,i)=>person(i,p.h));g.input=[input(),input()];g.queued=[null,null];g.serial++;
}
function clear(g,i){
 g.input[i]=input();g.queued[i]=null;g.p[i].charge=-1
}
function steer(g,i,m){
 if(!Number.isFinite(m.x)||!Number.isFinite(m.z)||Math.abs(m.x)>2||Math.abs(m.z)>2)return;
 const z=Math.max(1,len(m.x,m.z))*(g.kind==='badminton'?dir(i):1);
 g.input[i]={x:m.x/z,z:m.z/z,age:0}
}
function anim(p,name,span=.38){p.action=name;p.anim=span;p.duration=span}
function face(p,x,z){
 if(Math.abs(x)+Math.abs(z)>.02)p.yaw=Math.atan2(x,z)
}
function move(p,v,dt,maxSpeed){
 let blend=1-Math.exp(-dt*(p.boost>0?26:17));
 p.vx+=(v.x*maxSpeed-p.vx)*blend;p.vz+=(v.z*maxSpeed-p.vz)*blend;
 p.x+=p.vx*dt;p.z+=p.vz*dt
}
function updateTimers(g,dt){
 for(const i of [0,1]){
  const p=g.p[i],v=g.input[i];v.age+=dt;if(v.age>.63)v.x=v.z=0;
  for(const k of ['busy','cool','anim','boost','protect','jump'])p[k]=Math.max(0,p[k]-dt);
  if(p.anim<=0)p.action='';
  p.up=p.jump>0?Math.sin(Math.PI*p.jump/.64)*.61:0
 }
}
function serve(g,i){
 reset(g);g.phase='serve';g.turn=i;g.fly=null;g.rally=0;g.left=15;
 const s=dir(i),right=(g.s[i]%2===0?1:-1)*s,p=g.p[i],d=g.p[1-i];
 p.x=right*.99;p.z=s*3.1;d.x=-right*1.1;d.z=-s*3.67;
 g.b=ball(p.x+.632*s,1.02,p.z-.386*s);signal(g,'serve',i,'准备发球')
}
function shuttlePoint(g,i,txt){
 g.s[i]++;g.phase='point';g.wait=1.87;g.turn=i;g.fly=null;
 signal(g,'point',i,txt);
 if((g.s[i]>=7&&g.s[i]-g.s[1-i]>=2)||g.s[i]>=10)R.finish(g,i,'单打获胜')
}
// Analytic shuttle flight under linear drag. Solve the initial velocity for
// the target at the specified time, then sample continuously to test the tape.
const drag=1.18,gravity=11.8;
const span=t=>(1-Math.exp(-drag*t))/drag;
function launch(b,x,z,time){
 const inv=1/span(time),v=gravity/drag;
 return {x0:b.x,y0:b.y,z0:b.z,dx:(x-b.x)*inv,dz:(z-b.z)*inv,dy:(.039-b.y+v*time)*inv-v,time,x,z,t:0,crossed:false}
}
function flightAt(f,t){
 const e=Math.exp(-t*drag),s=span(t),v=gravity/drag;
 return {x:f.x0+f.dx*s,z:f.z0+f.dz*s,y:f.y0+(f.dy+v)*s-v*t,
  vx:f.dx*e,vz:f.dz*e,vy:(f.dy+v)*e-v}
}
function crossing(f){
 const u=1+f.z0*drag/f.dz;
 if(u<=0||u>=1)return 0;
 return flightAt(f,-Math.log(u)/drag).y
}
function reachable(p,b,s){
 return s*b.z>=.08&&dist(p,b)<=1.48&&b.y>=.10&&b.y<=1.79
}
// Share the timing cue with both perspectives. The same contact test is
// authoritative above the net and for the short pre-input buffer.
function shuttleGuide(g){
 const f=g.fly,i=g.turn,s=dir(i),p=g.p[i];
 if(!f||g.phase!=='live')return;
 const spot=flightAt(f,Math.max(f.t,f.time-.175)),remaining=f.time-f.t;
 const target={x:spot.x,z:spot.z,soon:false,high:false};
 for(let j=0;j<=25;j++){
  const dt=j/90;
  if(dt>=remaining)break;
  const b=dt?flightAt(f,f.t+dt):g.b;
  if(p.busy>dt||!reachable(p,b,s))continue;
  target.soon=true;target.high=b.y>=1.52;
  target.intercept=[b.x,b.y,b.z];target.in=dt;
  break
 }
 return target
}
function hit(g,i,key){
 const p=g.p[i],b=g.b,s=dir(i),v=g.input[i],opening=g.phase==='serve';
 if(g.turn!==i||p.busy>0||(!opening&&g.phase!=='live'))return false;
 if(!opening&&!reachable(p,b,s))return false;
 const over=!opening&&key==='smash'&&b.y>=1.52;
 const soft=key==='soft',wide=dist(p,b)>1.31;
 const off=wide?.32:0;
 let x=clamp(v.x*2.32+(!opening&&Math.abs(v.x)<.04?-p.x*.42:0),-2.34,2.34);
 let z=-s*(over?4.28:soft?1.27:5.43)+v.z*(soft?.54:1.07);
 x+=Math.sign(x)*off;
 let time=over?.72:soft?1.07:1.89;
 if(opening){
  const r=g.s[i]%2===0?1:-1;
  x=-s*r*clamp(1.31-s*r*v.x*.84,.38,2.45);
  z=-s*(soft?2.53:5.53)+v.z*(soft?.37:.77);time=soft?1.18:1.76
 }
 let f=launch(b,x,z,time);
 if(!over){
  for(let j=0;j<16&&crossing(f)<1.68;j++)f=launch(b,x,z,time+=.077);
 }else if(crossing(f)<1.58&&b.y>1.66){
  for(let j=0;j<6&&crossing(f)<1.62;j++)f=launch(b,x,z,time+=.062);
 }
 g.fly=f;g.b=flightAt(f,0);g.turn=1-i;g.phase='live';g.rally++;g.run=Math.max(g.run,g.rally);g.queued[i]=null;
 p.busy=.26;
 face(p,x-p.x,z-p.z);anim(p,over?'smash':soft?'drop':opening?'serve':'hit',over?.48:.39);
 signal(g,'hit',i,opening?'发球':over?'扣杀':soft?'吊球':key==='smash'?'低球挑起':'高远球');
 g.event.contact=[b.x,b.y,b.z];return true
}
function badminton(g,dt){
 for(let i=0;i<2;i++){
  const p=g.p[i],s=dir(i),v=g.input[i];
  if(g.phase==='serve'&&i===g.turn)continue;
  move(p,v,dt,5.27);
  p.x=clamp(p.x,-3.07,3.07);p.z=s*clamp(s*p.z,.48,7.16);
  if(p.anim<.16)face(p,(g.b.x-p.x)*.46,-s*3);
 }
 if(g.phase==='serve'){
  g.left=Math.max(0,g.left-dt);
  if(!g.left)hit(g,g.turn,'main');
  return
 }
 const f=g.fly,prev=g.b;
 f.t=Math.min(f.time,f.t+dt);
 g.b=flightAt(f,f.t);
 const b=g.b;
 if(!f.crossed&&prev.z*b.z<=0){
  f.crossed=true;
  if(crossing(f)<=1.548+.026*Math.abs(b.x)/3.05||Math.abs(b.x)>3.055){
   g.b.z=.01*dir(1-g.turn);shuttlePoint(g,g.turn,'未能过网');return
  }
 }
 if(f.t>=f.time){
  const inside=f.crossed&&Math.abs(b.x)<=2.61&&Math.abs(b.z)<=6.72;
  shuttlePoint(g,inside?1-g.turn:g.turn,inside?'落在界内':'回球出界');return
 }
 const i=g.turn;
 if(g.queued[i]){
  const q=g.queued[i];
  if(!hit(g,i,q.key)){
   q.ttl-=dt;
   if(q.ttl<=0){g.queued[i]=null;anim(g.p[i],'miss',.25);g.p[i].busy=.12}
  }
 }
}
// Basketball. +z points from rim towards centre court, player screen-right is +x.
const radius=.119,ring=3.05,G=9.81;
const outside=p=>Math.abs(p.x)>=6.6||p.z>=0&&len(p.x,p.z)>=6.75;
function heldBall(g,i){
 const p=g.p[i],charged=p.charge>=0,up=charged?Math.min(1,p.charge/.22):0;
 return ball(p.x-.556*Math.cos(p.yaw)*(1-.81*up)+.095*Math.sin(p.yaw),p.up+p.h*(.61+.45*up)-(1-up)*(.61*p.h-radius)*Math.abs(Math.sin(g.t*8.4)),p.z+.556*Math.sin(p.yaw)*(1-.81*up)+.095*Math.cos(p.yaw))
}
function checkBall(g,i){
 reset(g);g.phase='live';g.turn=i;g.left=18;g.clear=false;g.shot=null;g.loose=0;
 const p=g.p[i],def=g.p[1-i];p.x=dir(i)*.89;p.z=7.86;p.yaw=Math.PI;p.protect=1.21;
 def.z=4.53;def.x=-.73*dir(i);def.yaw=0;g.b=heldBall(g,i);g.meter=meter(g);
 signal(g,'check',i,'弧顶开球')
}
function change(g,i,txt,points=0){
 g.s[i]+=points;g.phase='point';g.wait=points?1.99:1.42;g.turn=1-i;g.points=points;
 signal(g,points?'score':'turn',points?i:1-i,txt);
 if(g.s[i]>=11)R.finish(g,i,'半场单挑获胜')
}
function meter(g){
 const i=g.turn,p=g.p[i],d=g.p[1-i],distance=len(p.x,p.z);
 const gap=dist(p,d),inFront=(p.x*(p.x-d.x)+p.z*(p.z-d.z))/Math.max(.02,distance);
 let guard=inFront>-.18?clamp((2.13-gap)/1.38,0,1)*(.7+.56*d.up):0;
 const centre=clamp(.42+distance*.026,.46,.74);
 const width=clamp(.186-.0129*distance-guard*.067,.037,.163);
 return {at:p.charge<0?0:clamp(p.charge/1.06,0,1),centre,width,guard,three:outside(p)}
}
function own(g,i,txt){
 const turnover=i!==g.turn;
 g.turn=i;g.clear=turnover?!outside(g.p[i]):g.clear;
 g.left=turnover?18:Math.max(g.left,12);g.phase='live';g.shot=null;g.loose=0;
 for(const p of g.p)p.charge=-1;
 g.p[i].protect=.875;g.b=heldBall(g,i);g.meter=meter(g);signal(g,'own',i,txt)
}
function shoot(g){
 const i=g.turn,p=g.p[i],d=g.p[1-i],m=meter(g);if(p.charge<0||g.phase!=='live'||g.clear)return;
 const quality=(m.at-m.centre)/m.width,q=Math.abs(quality),over=Math.sign(quality);
 const miss=q<=1?quality*.047:over*Math.min(2.15,.159+.23*(q-1));
 const d0=Math.max(.1,len(p.x,p.z)),dx=p.x/d0,dz=p.z/d0;
 const b=ball(p.x-.23*dx,p.h+.47,p.z-.23*dz);
 // Scoop a close layup to the outside of the ring, never shoot through it from below.
 if(d0<.97){b.x=(p.x<0?-1:1)*.716;b.z=Math.max(-.141,p.z*.74)}
 const time=.965+d0*.063;
 const target=[-dx*miss+dz*miss*.28,-dz*miss-dx*miss*.28];
 b.vx=(target[0]-b.x)/time;b.vy=(ring-b.y+.5*G*time*time)/time;b.vz=(target[1]-b.z)/time;
 g.b=b;g.phase='shot';g.shot={by:i,value:m.three?3:2,age:0,clean:q<.44,board:false,touched:false};
 p.charge=-1;p.jump=.64;p.busy=.48;p.vx*=.15;p.vz*=.15;anim(p,'shoot',.68);
 signal(g,'shoot',i,q<.44?'完美出手':q<=1?'节奏不错':over>0?'力量偏大':'力量偏小')
}
function hoopAction(g,i,key){
 if(g.phase==='point')return;
 const p=g.p[i],d=g.p[1-i],v=g.input[i],owner=g.phase==='live'&&g.turn===i;
 if(key==='release'){if(owner)shoot(g);return}
 if(p.busy>0)return;
 if(key==='main'){
  if(owner){
   if(g.clear){signal(g,'clear',i,'先运出三分线');return}
   if(p.charge<0)p.charge=0
  }else if(!p.jump){p.jump=.64;p.busy=.66;anim(p,'block',.63)}
 }else if(key==='soft'&&!p.cool){
  if(owner){
   if(p.charge>=0)return;
   p.boost=.268;p.cool=2.17;p.protect=.394;anim(p,'drive',.35);
   p.dash=len(v.x,v.z)>.07?{x:v.x,z:v.z}:{x:0,z:-1};
  }else if(g.phase==='live'){
   p.cool=1.156;p.busy=.284;anim(p,'steal',.28);
   if(dist(p,d)<1.31&&d.protect<=0&&(d.charge<.235||mClose(d,p))){
    own(g,i,'抢断得手')
   }else signal(g,'reach',i,'尝试抢断')
  }
 }
}
function mClose(a,b){return dist(a,b)<.866}
function confine(p){p.x=clamp(p.x,-7.27,7.27);p.z=clamp(p.z,-1.26,12.12)}
function hoops(g,dt){
 const i=g.turn;
 for(let j=0;j<2;j++){
  const p=g.p[j],owner=g.phase==='live'&&j===i;
  const v=p.boost>0?p.dash:g.input[j];
  const speed=p.boost>0?10:p.charge>=0?.48:p.jump>0?2.4:p.busy>0?2.3:owner?4.54:5.05;
  move(p,v,dt,speed);confine(p);
  if(p.anim<.2)face(p,owner?-p.x:g.b.x-p.x,owner?-p.z:g.b.z-p.z);
 }
 const a=g.p[0],d=g.p[1],sep=dist(a,d);
 if(sep<.828){
  const u=sep>.0001?(a.x-d.x)/sep:1,v=sep>.0001?(a.z-d.z)/sep:0,delta=(.828-sep)*.5;
  a.x+=u*delta;a.z+=v*delta;d.x-=u*delta;d.z-=v*delta;confine(a);confine(d)
 }
 if(g.phase==='live'){
  const p=g.p[i];
  if(g.clear&&outside(p)){g.clear=false;signal(g,'clear',i,'已出三分线')}
  g.left=Math.max(0,g.left-dt);
  if(!g.left){change(g,i,'进攻超时');return}
  if(p.charge>=0)p.charge+=dt;
  g.meter=meter(g);g.b=heldBall(g,i);
  if(p.charge>=1.155)shoot(g);
  return
 }
 const b=g.b,h=g.shot;
 const prev={x:b.x,y:b.y,z:b.z};
 h.age+=dt;
 b.x+=b.vx*dt;b.z+=b.vz*dt;b.y+=b.vy*dt-.5*G*dt*dt;b.vy-=G*dt;
 const other=g.p[1-i];
 if(g.phase==='shot'&&h.age<.34&&other.up>.18&&b.y<other.h+.66+other.up&&dist(other,b)<.714){
  g.phase='free';h.touched=true;b.vx=dir(i)*1.963;b.vz=3.87;b.vy=-1.8;
  signal(g,'block',1-i,'盖帽')
 }
 if(b.z<-.395+radius&&prev.z>=-.395+radius&&b.y>2.87&&b.y<4.05&&Math.abs(b.x)<1.013){
  b.z=-.395+radius;b.vz=Math.abs(b.vz)*.743;h.board=true;b.vy*=.91;signal(g,'glass',i,'擦板')
 }
 if(prev.y>=ring&&b.y<ring&&b.vy<0){
  const t=(prev.y-ring)/(prev.y-b.y);
  const r=len(prev.x+(b.x-prev.x)*t,prev.z+(b.z-prev.z)*t);
  if(r<=.118){
   b.x*=.68;b.z*=.68;b.vx*=.09;b.vz*=.09;b.vy=-2.34;
   change(g,i,(h.board?'打板':h.touched?'弹入':h.clean?'空心':'命中')+'  +'+h.value,h.value);return
  }
 }
 // Analytic normal from the closest point on the ring, restitution and friction.
 const r=Math.max(.0001,len(b.x,b.z)),s=r-.234,t=b.y-3.041,delta=len(s,t);
 if(delta<.128&&r>.113){
  const inv=1/Math.max(.0001,delta),nx=b.x/r*s*inv,ny=t*inv,nz=b.z/r*s*inv,dot=nx*b.vx+ny*b.vy+nz*b.vz;
  if(dot<0){
   b.vx=(b.vx-1.607*dot*nx)*.951;b.vy=(b.vy-1.608*dot*ny)*.934;b.vz=(b.vz-1.607*dot*nz)*.951;
   const fix=.129-delta;b.x+=nx*fix;b.y+=ny*fix;b.z+=nz*fix;
   if(!h.touched)signal(g,'rim',i,'碰筐');h.touched=true
  }
 }
 if(b.y<=radius){
  b.y=radius;b.vy=Math.abs(b.vy)*.653;b.vx*=.819;b.vz*=.819;g.phase='free';
  if(b.vy>.52)signal(g,'bounce',i,'篮板球')
 }
 if(Math.abs(b.x)>7.5||b.z< -1.575||b.z>12.425||h.age>11){
  change(g,g.event?.name==='block'?1-i:i,h.age>11?'重新开球':'篮球出界');return
 }
 if(b.vy<0&&b.y<2.74)g.phase='free';
 if(g.phase==='free'){
  g.loose+=dt;
  let best=-1,nearest=1.035;
  for(let j of [1-i,i]){
   const p=g.p[j],gap=dist(p,b);
   if(gap>=nearest||b.y>p.h+.425+p.up)continue;
   if(h.age<.285)continue;
   best=j;nearest=gap
  }
  if(best>=0)own(g,best,best===i?'进攻篮板':'防守篮板')
 }
}
function action(g,i,m){
 if(g.end||!['main','release','soft','smash'].includes(m.key))return;
 if(m.serial!==g.serial)return;
 if(g.kind==='hoops'){hoopAction(g,i,m.key);return}
 if(m.key==='release'||i!==g.turn||g.phase==='point'||g.queued[i])return;
 if(!hit(g,i,m.key)&&g.phase==='live')g.queued[i]={key:m.key,ttl:.45}
}
function tick(g,dt){
 if(g.end)return;
 g.t+=dt;updateTimers(g,dt);
 if(g.phase==='point'){
  if(g.kind==='hoops'&&g.points){
   const b=g.b;b.y=Math.max(radius,b.y+b.vy*dt);b.vy-=G*dt;
   if(b.y===radius)b.vy*= -.46;
  }
  g.wait-=dt;
  if(g.wait<=0)g.kind==='hoops'?checkBall(g,g.turn):serve(g,g.turn);
  return
 }
 if(g.kind==='badminton')badminton(g,dt);else hoops(g,dt)
}
function view(g){
 const {input,queued,fly,shot,...rest}=g;
 if(fly){rest.fly={x:fly.x,z:fly.z,left:fly.time-fly.t};rest.guide=shuttleGuide(g)}
 if(shot)rest.shot={value:shot.value,age:shot.age};
 return rest
}
module.exports={start,tick,action,clear,steer,view,hit,flightAt,crossing,outside,meter};

