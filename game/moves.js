// Coordinates in metres, glTF Y up. Grid cells bound CPU costs independent of scene size.
function navigationModel(nav){
 const cell=12,margin=.36,cache=new Map();
 const key=(i,j)=>i*2048+j;
 const tiles=(x,z)=>cache.get(key(Math.floor(x/cell),Math.floor(z/cell)))||[];
 function put(obj,x0,x1,z0,z1){
  for(let i=Math.floor((x0-margin)/cell);i<=Math.floor((x1+margin)/cell);i++){
   for(let j=Math.floor((z0-margin)/cell);j<=Math.floor((z1+margin)/cell);j++){
    const n=key(i,j); if(!cache.has(n))cache.set(n,[]);cache.get(n).push(obj);
   }
  }
 }
 const inside=(x,z,p)=>{
  let hit=false;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
   if((p[i+1]>z)!==(p[j+1]>z)&&x<(p[j]-p[i])*(z-p[i+1])/(p[j+1]-p[i+1])+p[i])hit=!hit;
  }
  return hit;
 };
 const touches=(x,z,p,r)=>{
  if(inside(x,z,p))return true;
  if(!r)return false;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
   let u=p[i]-p[j],v=p[i+1]-p[j+1],t=Math.max(0,Math.min(1,((x-p[j])*u+(z-p[j+1])*v)/(u*u+v*v||1)));
   if((x-p[j]-u*t)**2+(z-p[j+1]-v*t)**2<r*r)return true;
  }return false;
 };
 const boundary=nav.boundary.flat();
 for(const [x,h,z,X,H,Z] of nav.box)put({x,h,z,X,H,Z,kind:1},x,X,z,Z);
 const stepIndex=new Set(nav.steps||[]);let index=0;
 for(const [h,H,...p] of nav.prism){
  const xs=p.filter((_,i)=>!(i%2)),zs=p.filter((_,i)=>i%2);
  put({p,h,H,kind:2,walk:stepIndex.has(index++)},Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs));
 }
 for(const [x,y,z,a,b,c,d,e,f] of nav.floor){
  const D=(c-f)*(x-d)+(d-a)*(z-f);if(Math.abs(D)<.0001||y<.001&&b<.001&&e<.001)continue;
  const x0=Math.min(x,a,d),x1=Math.max(x,a,d),z0=Math.min(z,c,f),z1=Math.max(z,c,f);
  put({x0,x1,z0,z1,u:(c-f)/D,v:(d-a)/D,w:(f-z)/D,q:(x-d)/D,d,f,m:y-e,n:b-e,e,kind:0},x0,x1,z0,z1);
 }
 // A separate index supplies allowable starting altitudes on stairs and terraces.
 const levels=new Map();
 for(const rect of nav.landings||[]){
  const [x,z,X,Z]=rect;
  for(let i=Math.floor((x-.36)/cell);i<=Math.floor((X+.36)/cell);i++)
   for(let j=Math.floor((z-.36)/cell);j<=Math.floor((Z+.36)/cell);j++){
    const k=key(i,j);
    if(!levels.has(k))levels.set(k,[]);
    levels.get(k).push(rect);
   }
 }
 function surface(x,z,base,r=.28,step=.275){
  if(!inside(x,z,boundary))return -100;
  let ground=0;
  for(const o of tiles(x,z)){
   if(o.kind===0){
    if(x<o.x0||x>o.x1||z<o.z0||z>o.z1)continue;
    const u=o.u*(x-o.d)+o.v*(z-o.f),v=o.w*(x-o.d)+o.q*(z-o.f);
    if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)ground=Math.max(ground,o.m*u+o.n*v+o.e);
   }else{
    if(o.h>base+1.83||o.H<ground-.001)continue;
    if(o.kind===1){
     const a=Math.max(o.x-x,0,x-o.X),b=Math.max(o.z-z,0,z-o.Z);
     if(a*a+b*b>r*r)continue;
    }else if(!touches(x,z,o.p,r))continue;
    if(o.H>base+step)return -100;
    ground=Math.max(ground,o.H);
   }
  }
  return ground;
 }
 // Physical top of the tread underneath a foot. The capsule can touch
 // the next riser a short distance before the foot actually lands on it.
 function support(x,z,base){
  let h=0;
  const spots=levels.get(key(Math.floor(x/cell),Math.floor(z/cell)));
  if(spots)for(const [a,b,A,B,y] of spots){
   if(x>=a&&x<=A&&z>=b&&z<=B&&y<=base+.5)h=Math.max(h,y);
  }
  for(const o of tiles(x,z)){
   if(o.kind===0){
    if(x<o.x0||x>o.x1||z<o.z0||z>o.z1)continue;
    const u=o.u*(x-o.d)+o.v*(z-o.f),v=o.w*(x-o.d)+o.q*(z-o.f);
    if(u>=-.0001&&v>=-.0001&&u+v<=1.0001)h=Math.max(h,o.m*u+o.n*v+o.e);
   }else if(o.kind===1&&o.H<.52&&o.H<=base+.211&&o.x<x&&x<o.X&&o.z<z&&z<o.Z)h=Math.max(h,o.H);
   else if(o.kind===2&&o.H<=base+.122&&inside(x,z,o.p))h=Math.max(h,o.H);
  }
  if(h<base-.604||h>base+.485)return base;
  return h;
 }
 function standing(x,z,r=.309){
  const spots=levels.get(key(Math.floor(x/cell),Math.floor(z/cell)));
  let base=.228;
  // For map picking, use the entrance level within a multi-storey space.
  // Foot contact and companion movement continue to use the current storey.
  let cap=1e6;
  for(const room of (nav.rooms||[]))for(const b of room.boxes){
   if(x>=b[0]&&x<=b[3]&&z>=b[2]&&z<=b[5]){
    cap=Math.min(cap,Math.min(...room.stops.map(s=>s.point[1]))+.38);
   }
  }
  if(spots)for(const [a,b,A,B,y] of spots){
   if(y>cap)continue;
   const dx=Math.max(a-x,0,x-A),dz=Math.max(b-z,0,z-B);
   if(dx*dx+dz*dz<=r*r)base=Math.max(base,y);
  }
  for(const o of tiles(x,z))if(o.kind===2&&o.walk&&o.H<=cap&&o.H>base&&touches(x,z,o.p,r))base=o.H;
  const h=surface(x,z,base,r,.254);
  return h<base-.62?-100:h;
 }
 function nearest(x,z,dist=32){
  for(let d=0;d<dist;d+=.64)for(let k=0,m=1+Math.floor(d*7);k<m;k++){
   let X=x+d*Math.cos(2*Math.PI*k/m),Z=z+d*Math.sin(2*Math.PI*k/m);
   const y=standing(X,Z,.327);
   if(y>=0)return [X,y,Z];
  }
  return null;
 }
 function advance(pos,dx,dz){
  const loops=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.11));
  let any=false;
  const test=(x,z)=>{
   let y=surface(x,z,pos.y,.28);
   if(y<0||y<pos.y-.64)return false;
   pos.x=x;pos.y=y;pos.z=z;return true;
  };
  dx/=loops;dz/=loops;
  for(let n=0;n<loops;n++){
   if(test(pos.x+dx,pos.z+dz))any=true;
   else {
    if(Math.abs(dx)>.00001&&test(pos.x+dx,pos.z))any=true;
    if(Math.abs(dz)>.00001&&test(pos.x,pos.z+dz))any=true;
   }
  }
  return any;
 }
 // Sphere samples shorten the camera arm without using the visual triangle soup.
 function arm(eye,direction,length) {
  const dx=direction.x,dz=direction.z,dy=direction.y;
  for(let t=.07;t<length+.055;t+=.075){
   const x=eye.x+dx*t,z=eye.z+dz*t,y=eye.y+dy*t;
   if(y<.36)return Math.max(.06,t-.21);
   for(const o of tiles(x,z)){
    if(!o.kind||y-.14>=o.H||y+.14<o.h)continue;
    if(o.kind===1){
     if(x<o.x-.14||x>o.X+.14||z<o.z-.14||z>o.Z+.14)continue;
    }else if(!touches(x,z,o.p,.14))continue;
    return Math.max(.06,t-.21);
   }
  }
  return length;
 }
 // A straight segment is safe only if stepping reaches the requested endpoint.
 function direct(a,b,eps=.06){
  const p={x:a.x,y:a.y,z:a.z};
  advance(p,b.x-p.x,b.z-p.z);
  return Math.hypot(p.x-b.x,p.z-b.z)<eps&&Math.abs(p.y-b.y)<.307;
 }
 const rooms=nav.rooms||[],indoorTiles=new Map();
 for(const room of rooms)for(const b of room.boxes){
  for(let i=Math.floor(b[0]/cell);i<=Math.floor(b[3]/cell);i++)
   for(let j=Math.floor(b[2]/cell);j<=Math.floor(b[5]/cell);j++){
    let k=key(i,j);if(!indoorTiles.has(k))indoorTiles.set(k,[]);
    indoorTiles.get(k).push([room,b]);
   }
 }
 function interior(x,y,z){
  for(const [room,b]of indoorTiles.get(key(Math.floor(x/cell),Math.floor(z/cell)))||[]){
   if(x>=b[0]&&x<=b[3]&&z>=b[2]&&z<=b[5]&&y>b[1]-.18&&y<b[4]&&(!room.contour||inside(x,z,room.contour)))return room;
  }
  return null;
 }
 // The bed aisles are dead ends. Wait on the two sides of the door, leaving the middle clear.
 function waiting(p){
  const a=interior(p.x,p.y,p.z)?.alcoves;
  if(!a)return null;
  for(const {centre:[x,y,z],side,entry}of a)if(Math.abs(x-p.x)<side&&p.z-z>entry){
   return [-1.44,1.44,-2.71,2.71].map((a,i)=>[x+a,y,z+(i<2?-.704:.578)]);
  }
  return null;
 }
 function slice([x,z,X,Z]){
  const list=new Set(),walkable=new Set();
  for(let i=Math.floor((x-.5)/cell);i<=Math.floor((X+.5)/cell);i++)
   for(let j=Math.floor((z-.5)/cell);j<=Math.floor((Z+.5)/cell);j++){
    const k=key(i,j);
    for(const o of cache.get(k)||[])if(o.kind&&(o.kind!==1||o.x<=X+.3&&o.z<=Z+.3&&o.X>=x-.3&&o.Z>=z-.3))list.add(o);
    for(const p of levels.get(k)||[])walkable.add(p);
   }
  const out=[...list];
  for(const [a,b,A,B,y]of walkable)out.push({kind:1,step:true,x:a,z:b,X:A,Z:B,h:y-.12,H:y});
  return out;
 }
 return {slice,surface,support,standing,nearest,advance,arm,boundary,direct,interior,rooms,waiting};
}
if(typeof module!='undefined'&&module.exports)module.exports=navigationModel;

