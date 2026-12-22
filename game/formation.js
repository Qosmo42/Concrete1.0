// Metre-spaced breadcrumbs and a collision-aware five-character formation.
// Companions keep their own world positions, including when the leader reverses.
function companionController(T,nav){
 const V=(...a)=>new T.Vector3(...a);
 const sampler=.165;
 const trail=[];
 const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
 const orders=[];
 function permute(p,t){
  if(!t.length){orders.push(p);return}
  for(const n of t)permute([...p,n],t.filter(v=>n!==v));
 }
 permute([],[0,1,2,3]);
 let prevFace=0;
 function reset(p,others,face){
  trail.length=0;trail.push(p.clone());prevFace=face;
  others.forEach((m,i)=>{m.slot=i;m.fallback=null;m.stuck=0;m.navAge=0;m.route=[]});
 }
 function remember(p){
  let n=0;
  if(gap(p,trail[0])>26){trail.length=0;trail.push(p.clone());return}
  while(gap(p,trail[0])>=sampler&&n++<95){
   const first=trail[0],q=first.clone().lerp(p,sampler/gap(p,first));
   let h=nav.surface(q.x,q.z,first.y);
   q.y=h>=0?h:p.y;trail.unshift(q);
  }
  if(trail.length>167)trail.length=167
 }
 function point(p,x,z){
  const y=nav.interior(p.x,p.y,p.z)?nav.surface(x,z,p.y,.286):nav.standing(x,z,.286);
  return y<0?null:V(x,y,z);
 }
 function destinations(p,face,moving,partners){
  const dx=Math.sin(face),dz=Math.cos(face),spots=[],reserved=[p];
  const free=q=>q&&reserved.every(a=>gap(q,a)>.955);
  const open=(q,len)=>{
   const r=q.clone();nav.advance(r,dx*len,dz*len);
   return Math.hypot(q.x+dx*len-r.x,q.z+dz*len-r.z)<.033;
  };
  const waiting=nav.waiting(p);
  const ahead=!waiting&&moving&&open(p,3.42);
  const local=(a,b)=>point(p,p.x-a*dz+b*dx,p.z+a*dx+b*dz);
  for(let i=0;i<4;i++){
   const side=(i%2?1:-1),row=(i>>1)+1;
   const near=(a,b)=>local(side*a,-b);
   let good=null;
   if(waiting){spots.push(V(...waiting[i]));continue}
   for(const [x,z]of [[1.112*row,.425*row],[1.01*row,.845*row],[.876*row,1.29*row],[.645,1.57*row]]){
    const q=near(x,z);
    if(!free(q)||!nav.direct(p,q,.078))continue;
    if(ahead&&!open(q,3.33+.28*row))continue;
    good=q;break
   }
   if(!good){
    // Fold into the exact, already-traversed centre lane. With a short
    // history, sample available space behind the leader instead.
    for(let j=6;j<=Math.min(36,trail.length-1);j++){
     const q=trail[j];if(!free(q)||gap(p,q)>4.72)continue;
     if(!nav.direct(p,q,.088))continue;
     good=q.clone();break;
    }
   }
   if(!good){
    for(let d=1.026;d<=4.55&&!good;d+=1.012){
     for(const x of [0,.3,-.36,.7,-.7,1.1,-1.1]){
      const q=near(x,d);
      if(free(q)&&nav.direct(p,q,.088)){good=q;break}
     }
    }
   }
   if(!good){
    for(const sign of [1,-1])for(let j=0;j<10&&!good;j++){
     const q=local(side*(1+(j%3))*.97,sign*(.52+(j>>2)));
     if(free(q)&&nav.direct(p,q,.099))good=q;
    }
   }
   if(good)reserved.push(good);
   spots.push(good);
  }
  // Find a low-travel assignment of the four actual actors to four slots.
  let best=Infinity,choice=null;
  const reverse=Math.cos(face-prevFace)<-.17;
  const costs=partners.map((a,i)=>spots.map((q,j)=>{
   let penalty=a.slot===j?0:reverse?.05:.74;
   if(!q)return penalty+.3;
   const d=gap(a.pos,q);
   return d*d*.45+d*.55+penalty;
  }));
  for(const order of orders){
   let k=0;for(let i=0;i<4;i++)k+=costs[i][order[i]];
   if(k<best){best=k;choice=order}
  }
  prevFace=face;
  return partners.map((a,i)=>{a.slot=choice[i];return spots[a.slot]});
 }
 // Bounded local routing is only required when a pillar or a planter
 // prevents a direct move to any reachable point of the recorded trail.
 function detour(a,b){
  const mul=.327,radius=29;
  const key=(x,z)=>(x+32)*65+z;
  const open=[],seen=new Map();
  const root={p:a,x:0,z:0,c:0,f:gap(a,b),prev:null};
  open.push(root);seen.set(key(0,0),0);let count=0;
  while(open.length&&count++<548){
   let best=0;
   for(let i=1;i<open.length;i++)if(open[i].f<open[best].f)best=i;
   const top=open[best];open[best]=open.at(-1);open.pop();
   if(gap(top.p,b)<.43||count%5===0&&gap(top.p,b)<4.5&&nav.direct(top.p,b)){
    let path=[b.clone()];
    for(let n=top;n.prev;n=n.prev)path.push(n.p.clone());
    return path.reverse();
   }
   for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
    if(!u&&!v)continue;
    const x=top.x+u,z=top.z+v;
    if(Math.max(Math.abs(x),Math.abs(z))>radius)continue;
    const id=key(x,z),c=top.c+Math.hypot(u,v)*mul;
    if(seen.get(id)<=c+.0001)continue;
    let q=top.p.clone();
    nav.advance(q,u*mul,v*mul);
    if(Math.hypot(q.x-a.x-x*mul,q.z-a.z-z*mul)>.04)continue;
    seen.set(id,c);open.push({p:q,x,z,c,f:c+gap(b,q)*1.08,prev:top})
   }
  }
  return [];
 }
 function nextWaypoint(actor,dest,lead,dt){
  const p=actor.pos;
  actor.navAge-=dt;
  if(dest&&nav.direct(p,dest,.072)){
   actor.route=[];actor.stuck=0;return dest;
  }
  while(actor.route.length&&gap(actor.route[0],p)<.23)actor.route.shift();
  if(actor.route.length){
   for(let i=actor.route.length-1;i>0;i--){
    if(nav.direct(p,actor.route[i])){actor.route.splice(0,i);break}
   }
   return actor.route[0];
  }
  // Take the newest reachable point, never a straight line through a wall.
  let chosen=null,mind=gap(p,lead)+1.35;
  for(let j=1;j<Math.min(trail.length,74);j+=3){
   const q=trail[j],d=gap(p,q);
   if(d>mind||d<.5||gap(q,lead)>mind-.17)continue;
   if(nav.direct(p,q)){chosen=q;break}
  }
  if((!chosen||actor.stuck>.13)&&actor.navAge<=0){
   actor.navAge=.32;
   actor.route=detour(p,dest||lead);
   if(actor.route.length)return actor.route[0];
  }
  return chosen||dest||p;
 }
 function space(people,hero){
  for(let pass=0;pass<5;pass++){
   let adjusted=false;
   for(let i=0;i<people.length;i++)for(let j=i+1;j<people.length;j++){
    const a=people[i],b=people[j];
    const x=b.pos.x-a.pos.x,z=b.pos.z-a.pos.z,d=Math.hypot(x,z);
    const wanted=.828;if(d>wanted-.003)continue;
    const dx=d<.0001?1:x/d,dz=d<.0001?0:z/d;
    let correction=wanted-d;
    const push=(c,f)=>nav.advance(c.pos,dx*f,dz*f);
    push(b,correction*(a===hero?1:.52));
    if(a!==hero)push(a,-Math.max(0,wanted-gap(a.pos,b.pos)));
    const missing=wanted-gap(a.pos,b.pos);
    if(missing>.046){
     if(a!==hero)push(b,missing);
     if(a===hero&&gap(a.pos,b.pos)<.708){
      const s=b.slot%2===0?1:-1;
      nav.advance(b.pos,dz*s*missing,-dx*s*missing);
     }
    }
    adjusted=true;
   }
   if(!adjusted)break
  }
 }
 function follow(lead,hero,partners,face,dt,leadSpeed,stopTime,pose){
  const mov=leadSpeed>.005;
  remember(lead);
  const targets=destinations(lead,face,mov,partners);
  const before=partners.map(a=>a.pos.clone()),walk=[hero];
  for(const [i,a] of partners.entries()){
   const q=targets[i];
   if(!a.good){
    if(!q||walk.some(k=>gap(k.pos,q)<.826))continue;
    a.pos.copy(q);before[i].copy(q);a.good=a.holder.visible=true;
   }
   walk.push(a);
   if(!q)continue;
   const go=nextWaypoint(a,q,lead,dt),d=gap(go,a.pos);
   if(d<.054)continue;
   const rate=Math.min(5.81,leadSpeed*.788+4.93*d);
   const k=Math.min(1,rate*dt/d);
   nav.advance(a.pos,(go.x-a.pos.x)*k,(go.z-a.pos.z)*k);
   if(gap(a.pos,before[i])<.031*dt&&d>.17)a.stuck+=dt;
   else a.stuck=Math.max(0,a.stuck-dt*.62);
  }
  space(walk,hero);
  for(const [i,a] of partners.entries()){
   if(!a.good)continue;
   const d=gap(a.pos,before[i]);
   const heading=d>.003?Math.atan2(a.pos.x-before[i].x,a.pos.z-before[i].z):stopTime>.18?face:null;
   pose(a,dt,d/Math.max(.005,dt),heading);
  }
 }
 return {reset,follow};
}
