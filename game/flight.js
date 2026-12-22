// Player flight controller. X east, Y up, Z south. Distances in metres.
function createFlight(nav,buffer,notify){
 const h=new DataView(buffer),W=h.getUint32(0,true),H=h.getUint32(4,true);
 const x0=h.getFloat32(8,true),z0=h.getFloat32(12,true),res=h.getFloat32(16,true),step=h.getFloat32(20,true);
 const fields=new Uint8Array(buffer,24),area=W*H;
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),near=(a,b,k)=>a+clamp(b-a,-k,k);
 const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
 function read(x,z,layer=1){
  const i=Math.floor((x-x0)/res),j=Math.floor((z-z0)/res);
  if(i<0||j<0||i>=W||j>=H)return Infinity;
  return fields[layer*area+j*W+i]*step;
 }
 const boundary=nav.boundary;
 function inside(x,z){
  let yes=false;
  for(let i=0,j=boundary.length-2;i<boundary.length;j=i,i+=2){
   if((boundary[i+1]>z)!==(boundary[j+1]>z)&&x<(boundary[j]-boundary[i])*(z-boundary[i+1])/(boundary[j+1]-boundary[i+1])+boundary[i])yes=!yes;
  }
  return yes;
 }
 function arm(eye,d,len){
  for(let t=.075;t<len+.05;t+=.134){
   if(eye.y+t*d.y<.24+read(eye.x+t*d.x,eye.z+t*d.z,0))return Math.max(.08,t-.258);
  }
  return len;
 }
 const presets={calm:[9,18],fast:[18,36],express:[27,54]};
 let preset='fast',phase='ground',vx=0,vz=0,vy=0,yaw=0,heading=0,bank=0;
 let goal=null,targetY=0,edge=0,speed=0,clock=0,distance=0,from=0,elapsed=0;
 const feetClear=1.65,ceiling=180;
 let liveTeam=true;
 const moving=()=>phase==='lift'||phase==='air'||phase==='approach'||phase==='land';
 const airborne=()=>phase!=='ground'&&phase!=='taxi';
 // Ground spots need a clear column for each flyer, a legal contact surface
 // and an unobstructed route between the five touchdown locations.
 function pad(p,team,start,look){
  const check=(x,z,broad)=>{
   if(read(x,z,team&&broad?2:1)>5.1)return null;
   const y=nav.standing(x,z,.38);
   if(y<0||read(x,z,team&&broad?2:1)>y+.51)return null;
   const spot={x,y,z};
   if(start&&Math.hypot(x-p.x,z-p.z)>.02&&!nav.direct(p,spot))return null;
   if(team){
    for(const s of [-1,1])for(const k of [1,2]){
     const a=x+k*(s*1.22*Math.cos(look)-.51*Math.sin(look));
     const b=z+k*(s*1.22*Math.sin(look)+.51*Math.cos(look));
     const g=nav.standing(a,b,.349);
     if(g<0||Math.abs(g-y)>.26||read(a,b,1)>g+.51)return null;
    }
   }
   return spot;
  };
  if(start){
   const here=check(p.x,p.z,false);
   if(here)return here;
  }
  const limit=start?15:140;
  for(let r=start?.65:0;r<=limit;r+=start?.65:1.28){
   const n=1+Math.floor(r*(start?8.3:4.35));
   for(let i=0;i<n;i++){
    const a=look+Math.PI*2*(i%2?-(i+1):i)/2/n;
    const q=check(p.x+r*Math.sin(a),p.z-r*Math.cos(a),!start);
    if(q)return q;
   }
  }
  return null;
 }
 function clear(){
  goal=null;phase='ground';vx=vz=vy=bank=speed=0;clock=elapsed=0;edge=0;distance=0;
 }
 function lift(p,look){
  phase='lift';from=p.y;targetY=p.y+9.2;
  yaw=look;heading=Math.PI-yaw;bank=0;elapsed=0;goal=null;
 }
 function toggle(p,look,team){
  if(phase==='ground'){
   if(nav.interior?.(p.x,p.y,p.z)){notify('请从门口走到室外空地再起飞。');return false}
   clear();liveTeam=team;
   const t=pad(p,team,true,look);
   if(!t){notify('上方有遮挡，请移到附近开阔地再起飞。');return false}
   if(Math.hypot(p.x-t.x,p.z-t.z)>.03){
    phase='taxi';goal=t;yaw=look;
    notify('正在走到附近空地起飞',1500);
   }else lift(p,look);
  }else if(phase==='taxi'){
   clear();notify('已取消起飞',1200);
  }else if(phase==='approach'||phase==='land'){
   phase='air';targetY=Math.max(3,p.y);goal=null;vy=0;notify('已取消降落',1200);
  }else{
   const t=pad(p,team,false,look);
   if(!t){notify('附近没有合适的落脚点，请向空地移动。');return false}
   goal=t;yaw=look;phase='approach';
   const far=Math.hypot(t.x-p.x,t.z-p.z);
   if(far>.45)notify('正飞向 '+Math.ceil(far)+' 米外的空地降落',1800);
   vx=vz=0;targetY=p.y;
  }
  return true;
 }
 function regroup(p,look,team){
  if(phase==='ground')return;
  if(team&&!liveTeam){
   if(phase==='taxi'){clear();toggle(p,look,team);return}
   targetY=Math.max(p.y,read(p.x,p.z,2)+feetClear,targetY);
   if(phase==='land'||phase==='approach'){phase='air';goal=null}
  }
  liveTeam=team;
 }
 function turn(dt,dir,s){
  const delta=angle(dir-heading);
  const vel=clamp(delta*7,-4.7,4.7);
  heading+=vel*dt;
  bank+=(clamp(-vel*.078,-.35,.35)*clamp(s/13,0,1)-bank)*(1-Math.exp(-dt*7));
 }
 function segment(p,dt,x,z,up,fast,team,look){
  clock+=dt;elapsed+=dt;edge-=dt;
  if(phase==='taxi'){
   let a=goal.x-p.x,b=goal.z-p.z,d=Math.hypot(a,b);
   if(d<.024){lift(p,yaw);return}
   let g=Math.min(1,dt*3.72/d);
   if(!nav.advance(p,a*g,b*g)||elapsed>6){clear();notify('请在开阔地起飞。')}
   return;
  }
  if(phase==='ground')return;
  if(phase==='land'){
   const gap=p.y-goal.y;
   turn(dt,Math.PI-yaw,0);
   const fall=Math.min(gap,dt*Math.min(27,.62+gap*3.04));
   p.y-=fall;vy=-fall/dt;
   if(gap<.012){p.y=goal.y;clear()}
   return;
  }
  const L=team?2:1;
  const auto=phase==='approach',limit=presets[preset][fast?1:0];
  let sx=x*limit,sz=z*limit;
  let left=Infinity;
  if(auto){
   const a=goal.x-p.x,b=goal.z-p.z;
   left=Math.hypot(a,b);
   if(left<.03){
    phase='land';p.x=goal.x;p.z=goal.z;vx=vz=vy=speed=0;bank=0;return;
   }
   const sp=Math.min(30,Math.sqrt(118*left),left/dt);
   sx=sp*a/left;sz=sp*b/left;
  }
  if(phase==='lift'&&p.y>from+2.55)phase='air';
  const idle=Math.hypot(sx,sz)<.01;
  const ax=sx-vx,az=sz-vz,k=Math.min(1,(idle?132:fast?96:76)*dt/Math.max(.0001,Math.hypot(ax,az)));
  vx+=ax*k;vz+=az*k;
  const v=Math.hypot(vx,vz),dx=vx/(v||1),dz=vz/(v||1);
  if(!auto&&up){
   const rate=fast?25:13;
   targetY=clamp((up<0?Math.min(targetY,p.y):Math.max(targetY,p.y))+up*dt*rate,feetClear,ceiling);
  }
  const base=read(p.x,p.z,L);
  let minY=base+feetClear;
  // Look several seconds down the intended course. Rise ahead of a high
  // facade instead of snapping the camera vertically on the final frame.
  if(v>.25){
   const anticipate=Math.max(8,v,Math.hypot(sx,sz)*.72);
   const end=Math.min(left,anticipate*3.7+2);
   for(let d=.26;d<end;d+=.38){
    const roof=read(p.x+dx*d,p.z+dz*d,L);
    if(!Number.isFinite(roof))break;
    const safe=roof+feetClear+1.85-Math.max(0,d-1.65)*16.2/anticipate;
    if(safe>minY)minY=safe;
   }
  }
  if(up>=0||auto)targetY=Math.max(targetY,minY);
  const desired=clamp(Math.max(minY,targetY),feetClear,ceiling);
  const gain=phase==='lift'?5.7:7.8;
  const climb=clamp((desired-p.y)*gain,-25,Math.max(25,up>0?26:22));
  vy=near(vy,climb,dt*110);
  let dy=vy*dt;
  if((desired-p.y)*(desired-p.y-dy)<0){dy=desired-p.y;vy=0}
  p.y=clamp(p.y+dy,Math.min(p.y,Math.max(feetClear,base+feetClear)),ceiling);
  let advance=Math.min(left,v*dt);
  const a=p.x,b=p.z;
  if(p.y<base+feetClear-.06||phase==='lift')advance=0;
  // Swept planar samples at <=20 cm prevent tunnelling on a slow frame.
  const pieces=Math.max(1,Math.ceil(advance/.20));
  for(let n=0;n<pieces&&advance>0;n++){
   const u=p.x+dx*advance/pieces,w=p.z+dz*advance/pieces;
   let X=u,Z=w;
   if(!inside(X,Z)){
    if(inside(X,p.z)){Z=p.z;vz=0}
    else if(inside(p.x,Z)){X=p.x;vx=0}
    else {X=p.x;Z=p.z;vx=vz=0}
    if(edge<=0){notify('已到校园边界，请转向',1350);edge=3}
   }
   const needed=read(X,Z,L)+feetClear;
   if(p.y<needed-.015){targetY=Math.max(targetY,needed+.82);break}
   p.x=X;p.z=Z;
  }
  let moved=Math.hypot(p.x-a,p.z-b);
  distance+=moved;speed=moved/dt;
  if(auto&&left-moved<.03){p.x=goal.x;p.z=goal.z;phase='land';speed=vx=vz=bank=0}
  turn(dt,speed>.15?Math.atan2(p.x-a,p.z-b):heading,speed);
 }
 function tick(p,dt,x,z,up,fast,team,look){
  const before=phase,n=Math.max(1,Math.ceil(dt*75));
  for(let i=0;i<n&&phase!=='ground';i++)segment(p,dt/n,x,z,up,fast,team,look);
  if(phase==='ground'&&before!=='ground')return 'down';
  if(before==='taxi'&&phase!=='taxi')return 'up';
 }
 return {read,inside,pad,arm,toggle,clear,tick,regroup,
  setPreset:key=>{if(presets[key])preset=key},
  get preset(){return preset},get limits(){return presets[preset]},
  get active(){return phase!=='ground'},get airborne(){return airborne()},get phase(){return phase},
  get heading(){return heading},get bank(){return bank},get speed(){return speed},get vY(){return vy},
  get landing(){return phase==='approach'||phase==='land'},get goal(){return goal},
  get age(){return elapsed}, get distance(){return distance},
  get startYaw(){return yaw},get team(){return liveTeam}
 };
}
