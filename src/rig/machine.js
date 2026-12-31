import {T,group,mesh,cyl,box,lathe,torus,pathTube,pbr,physical,sphere,repeatMap,drawMap,ringLabel,PI,TAU,sin,cos,v3,combine,clamp,random} from '../core.js';

function surfaceFinish(maps,name,color,metalness,roughness,depth,u=1,v=1,extra={}) {
  const map=repeatMap(maps[name],u,v),mix=repeatMap(maps[name+'P'],u,v,false);
  return pbr(color,metalness,roughness,{map,roughnessMap:mix,metalnessMap:mix,bumpMap:mix,bumpScale:depth,...extra});
}
export function finishes(maps) {
  const mill=(c,m,r,d=.32,u=2,v=1)=>surfaceFinish(maps,'milled',c,m,r,d,u,v);
  const rough=(c,m,r)=>pbr(c,m,r,{map:maps.wear,normalMap:maps.wearNormal,normalScale:new T.Vector2(.48,.48)});
  return {
    lathe:mill(0xfafcff,1,1.02,.37,2,.78),
    chrome:mill(0xffffff,1,.60,.055,3,3.5),
    barrel:mill(0xb1b7bf,.99,1.3,.37,2,.52),
    black:mill(0x555e69,.94,1.55,.37,3,1),
    dark:rough(0x76869a,.61,.47),
    blue:pbr(0x97a9b1,.36,.46,{map:maps.blue,normalMap:maps.wearNormal}),
    stripe:surfaceFinish(maps,'stripe',0xfffaef,1,.94,.42,4,1),
    bronze:mill(0xffb769,.92,.95,.33,1,.6),
    silver:pbr(0xc5c9cd,.99,.245),blackBolt:pbr(0x313539,.88,.34),
    seam:pbr(0x11131a,.67,.53),
    rubber:pbr(0x16191a,.28,.52),
    yellow:pbr(0xe99313,.42,.42,{normalMap:maps.wearNormal}),
    zinc:pbr(0x7e858a,.92,.32),
    paper:pbr(0xd5cdb1,.16,.7)
  };
}
export function bevel(parent,r,h,mat,x=0,y=0,z=0,b=1.5,n=128){
  const a=h*.5,c=Math.min(b,a*.85,r*.7);
  return lathe(parent,[[0,-a],[r-c,-a],[r-c*.23,-a+c*.54],[r,-a+c],[r,a-c],[r-c*.23,a-c*.54],[r-c,a],[0,a]],mat,x,y,z,n);
}
export function pin(root,m,r,x,y,z,axis='y'){
  const g=group(root,x,y,z);
  if(axis==='z')g.rotation.x=PI*.5;
  if(axis==='x')g.rotation.z=-PI*.5;
  cyl(g,r*1.18,.17*r,m.seam,0,.085*r,0,24);
  cyl(g,r*1.1,.15*r,m.zinc,0,.23*r,0,24);
  cyl(g,r,.66*r,m.blackBolt,0,.55*r,0,6,r*.965);
  cyl(g,r*.86,.1*r,m.zinc,0,.905*r,0,6);
  cyl(g,r*.47,.07*r,m.seam,0,.96*r,0,6);
  return g;
}
function port(root,m,x,y,z,axis='z'){
  const g=group(root,x,y,z);
  if(axis==='z')g.rotation.x=PI/2;
  if(axis==='x')g.rotation.z=-PI/2;
  cyl(g,12,4,m.seam);
  cyl(g,10.5,10,m.bronze,0,6,0,6);
  cyl(g,7.5,23,m.chrome,0,16);
  for(let i=0;i<3;i++)cyl(g,7.9,2.1,m.zinc,0,15+i*5,0,24);
}
// Main ram, located once per specimen so the tool tip is always at toolY.
export function crown(parent,m,h=0,r=116) {
  const g=group(parent,0,h,0);
  cyl(g,r,9.5,m.barrel,0,6.2,0,144);
  cyl(g,r-1.3,1.6,m.seam,0,11.35,0,144);
  bevel(g,r+1.5,37,m.black,0,30.5,0,1.8,176);
  ringLabel(g,r+1.68,31,25,m.stripe,TAU,-.5,208);
  torus(g,r+1.2,.64,m.lathe,17.6);
  torus(g,r+1.15,.65,m.lathe,44.2);
  cyl(g,r-3,3,m.seam,0,50,0,144);
  bevel(g,r+3,16,m.barrel,0,59.4,0,2.5);
  torus(g,r+2.65,.51,m.silver,55.1);
  for(let i=0;i<16;i++) {
    const a=(i+.5)*TAU/16;
    pin(g,m,6.3,(r-13)*sin(a),67.3,(r-13)*cos(a));
  }
  cyl(g,r*.73,12,m.seam,0,72.4);
  bevel(g,r*.705,17,m.black,0,82);
  torus(g,r*.7,1.1,m.bronze,87.4);
  cyl(g,r*.62,382,m.chrome,0,281,0,152);
  const collar=group(g,0,172,0);
  bevel(collar,r*.74,72,m.blue);
  torus(collar,r*.72,2.9,m.zinc,-34);
  combine(g);
  return g;
}
export function pad(parent,m,r=116,h=15,top=0) {
  const g=group(parent,0,top,0);
  bevel(g,r,h,m.lathe,0,-h*.5,0,1.55,176);
  torus(g,r-.3,.42,m.black,h*-1+.81);
  torus(g,r-.05,.24,m.zinc,-h*.68);
  cyl(g,r-1.5,.18,m.zinc,0,-h,0,180);
  return g;
}
export function flatTool(parent,m,r=116,h=16){
  const g=group(parent);
  pad(g,m,r,h,h);
  crown(g,m,h-1.26,r);
  return g;
}
export function socketTool(parent,m,offset,stem=43,rod=17,r=104){
  const g=group(parent,0,offset,0);
  bevel(g,stem+6,7,m.zinc,0,3.5);
  cyl(g,stem,rod,m.chrome,0,rod*.5+5);
  bevel(g,stem+15,8,m.black,0,rod+7);
  crown(g,m,rod+9,r);
  return g;
}
function markings(){
  return drawMap(2048,128,(c,w,h)=>{
    c.fillStyle='#dad5bf';
    for(let i=0;i<=180;i++){
      const x=w*.5+(i-90)*11.2;
      c.fillRect(x-1,0,(i%10===0)?3:1.6,(i%10===0)?44:(i%5===0)?26:14);
      if(i%10===0){
        c.font='600 29px Menlo,monospace';c.textAlign='center';
        c.fillText(''+Math.abs(i-90),x,82);
      }
    }
    c.globalCompositeOperation='destination-out';
    const rnd=random(711);
    for(let i=0;i<2270;i++){c.globalAlpha=rnd(.07,.75);c.fillRect(rnd(0,w),rnd(0,h),rnd(1,11),rnd(.4,3))}
  });
}
function facePlate(){
  return drawMap(900,176,(c,w,h)=>{
    c.fillStyle='#161b1e';c.fillRect(0,0,w,h);
    c.strokeStyle='#c5c1af';c.lineWidth=3;c.strokeRect(12,12,w-24,h-24);
    c.fillStyle='#e6dfc9';c.font='900 72px Arial';c.fillText('PL–200',51,113);
    c.fillStyle='#e5ad30';c.fillRect(347,40,8,96);
    c.fillStyle='#e2dac4';c.font='bold 25px Menlo,monospace';c.fillText('HYDRAULIC PRESS   /   200 kN',398,72);c.fillText('BORE  100 mm    SERIES   018',398,126);
  });
}
function bed(parent,m,maps,optics) {
  const g=group(parent);
  box(g,950,78,505,m.blue,0,-118,-19,7,3);
  box(g,927,18,471,m.black,0,-74,-12,2);
  box(g,912,4.5,460,m.black,0,-63.5,-12,1.25);
  bevel(g,209,12,m.dark,0,-55);
  bevel(g,201,13,m.black,0,-45);
  cyl(g,194,3,m.seam,0,-38);
  bevel(g,195,36,m.barrel,0,-18.3,0,2.3,192);
  torus(g,194.8,.7,m.seam,-28);
  torus(g,195,.46,m.silver,-8);
  const scale=pbr(0x989897,.35,.43,{map:markings(),transparent:true,depthWrite:false});
  const label=ringLabel(g,195.37,-18.2,16,scale,1.32,0,108);
  label.castShadow=false;
  const disk=surfaceFinish(maps,'anvil',0xf1f4fb,.99,1.19,.18);
  const table=mesh(g,new T.CircleGeometry(192.78,224),optics.shade(disk),0,0,0);
  table.rotation.x=-PI*.5;table.castShadow=false;
  torus(g,192.85,.48,m.silver,-.5);
  for(const i of [-1,1]){
    for(const j of [-1,1])pin(g,m,12,297*i,-61,j*169);
    box(g,50,10,303,m.seam,381*i,-59,0,1.5);
    box(g,27,10,250,m.zinc,381*i,-55,0,1.5);
    for(const j of [-1,1])pin(g,m,12,381*i,-50,j*98);
  }
  box(g,161,32,3,pbr(0xffffff,.36,.55,{map:facePlate()}),0,-109,234,.7);
  for (const k of [-1,1])pin(g,m,2.6,75*k,-109,235.4,'z');
}
function tower(parent,m,side){
  const shaft=group(parent,side*269,-61,-42);
  bevel(shaft,60,17,m.dark,0,8.5);
  cyl(shaft,55,31,m.black,0,30,0,64);
  cyl(shaft,54,7,m.bronze,0,47);
  for(let i=0;i<4;i++)torus(shaft,55,.7,m.seam,23+i*5,0,0,72,6);
  bevel(shaft,49,8,m.seam,0,53);
  cyl(shaft,38,658,m.chrome,0,367);
  torus(shaft,39,1.7,m.bronze,57);
  for(let j=0;j<8;j++) {
    const a=TAU*(j+.5)/8;
    pin(shaft,m,4.5,55.3*sin(a),16.55,55.3*cos(a));
  }
  const frame=group(shaft,side*64,0,-148);
  box(frame,95,675,147,m.blue,0,334,0,4);
  box(frame,116,676,13,m.blue,0,334,72,3);
  box(frame,8,638,3,m.yellow,-side*38,335,79,1);
  for(let i=0;i<7;i++)pin(frame,m,7.5,side*20,35+82*i,79,'z');
  port(frame,m,0,147,78);
  pathTube(frame,[[0,147,103],[0,148,136],[side*12,121,172],[side*89,91,175],[side*130,128,133],[side*148,238,99],[side*122,436,0]],7.3,m.rubber,50,14);
  pathTube(frame,[[-36*side,31,94],[-21*side,92,101],[0,225,100],[0,321,106],[50*side,388,51]],3.2,m.black,37,10);
  combine(shaft);
}
function factory(parent,m) {
  const g=group(parent);
  // Elements beyond the focal plane catch rim lights in the far shop.
  for(let i=-4;i<=4;i++){
    if(Math.abs(i)<2)continue;
    box(g,135,1450,125,m.dark,i*622,400,-1780,3);
    box(g,163,1020,179,m.blue,i*623+196,-426,-1680,6);
  }
  box(g,2800,92,63,m.dark,0,-378,-980,2);
  for(let i=-8;i<=8;i++){
    const origin=i*104;
    box(g,8,335,14,m.black,origin,-501,-980);
    box(g,14,9.2,8,m.bronze,origin,-372,-969);
  }
  for(const i of [-1,1]){
    box(g,92,580,38,m.blue,415*i,135,-481,3);
    box(g,350,91,27,m.dark,430*i,343,-485,3);
    box(g,70,321,26,m.dark,510*i,42,-716,3);
    box(g,19,260,21,m.zinc,569*i,81,-699,3);
    const conduit=group(g,i*223,0,-46);
    pathTube(conduit,[[248*i,-263,-696],[196*i,-125,-696],[114*i,80,-704],[145*i,219,-643],[345*i,285,-612],[415*i,310,-583]],9,m.seam);
    pathTube(conduit,[[272*i,-255,-698],[201*i,-178,-698],[124*i,76,-704],[152*i,211,-651],[328*i,271,-610],[413*i,302,-587]],3.8,m.bronze);
    box(conduit,164,86,68,m.dark,179*i,47,-516,5);
    for(let j=0;j<3;j++){
      const lamp=new T.MeshStandardMaterial({color:0x151716,emissive:j===0?0xff6a0b:0xffd897,emissiveIntensity:j===0?4:.11});
      sphere(conduit,4.3,lamp,(130+j*22)*i,47,-478,14);
    }
  }
  combine(g);
}
export class Machine{
  constructor(scene,maps,optics){
    const m=this.m=finishes(maps);
    this.structure=group(scene);
    bed(this.structure,m,maps,optics);
    tower(this.structure,m,-1);tower(this.structure,m,1);
    factory(this.structure,m);
    this.gauge=mechanicalGauge(this.structure,m);
    this.head=group(scene);
    this.piece=group(scene);
    this.shared=new Set([...Object.values(m),...Object.values(maps)]);
    for(const mat of Object.values(m))for(const item of Object.values(mat))if(item?.isTexture)this.shared.add(item);
  }
}

function gaugeFace(scale=0){
  return drawMap(768,768,(ctx,w,h)=>{
    ctx.fillStyle='#efeada';ctx.fillRect(0,0,w,h);
    const shade=ctx.createRadialGradient(384,400,207,384,377,384);
    shade.addColorStop(0,'rgba(58,48,21,0)');shade.addColorStop(.87,'rgba(60,59,43,.1)');shade.addColorStop(1,'rgba(39,33,29,.6)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    ctx.translate(w*.5,h*.5);
    ctx.textAlign='center';ctx.textBaseline='middle';
    const a=t=>Math.PI*(.765+1.47*t);
    ctx.strokeStyle='#d65625';ctx.lineWidth=17;
    ctx.beginPath();ctx.arc(0,0,328,a(.81),a(1));ctx.stroke();
    const full=scale?(scale>=1000?scale/1000:scale):100;
    const divisions=scale?(full%8===0?8:full%6===0?6:5):10;
    const count=divisions*10;
    for(let i=0;i<=count;i++){
      const q=a(i/count),c=cos(q),s=sin(q),r=i%10===0?274:i%5===0?291:307;
      ctx.beginPath();ctx.moveTo(333*c,333*s);ctx.lineTo(r*c,r*s);ctx.lineWidth=i%10===0?6.7:i%5===0?4:2.7;
      ctx.strokeStyle='#171c20';ctx.stroke();
      if(i%10===0){
        ctx.fillStyle='#181b1d';ctx.font='bold 41px Arial';ctx.fillText(''+Number((i*full/count).toFixed(2)),234*c,234*s+2);
      }
    }
    ctx.fillStyle='#33393d';ctx.font='bold 35px Arial';ctx.fillText('LOAD',0,-121);
    ctx.font='bold 54px Arial';ctx.fillText(scale?(scale>=1000?'kN':'N'):'%',0,120);
    ctx.fillStyle='#aa3618';ctx.font='bold 26px Arial';ctx.fillText('▲ PEAK',0,171);
    ctx.fillStyle='#33393d';
    ctx.font='bold 23px Menlo';ctx.fillText('P R E S S   L A B',0,232);
    ctx.font='19px Menlo';ctx.fillText('PL–200',0,264);
    const rnd=random(65);
    for(let i=0;i<17011;i++){
      ctx.fillStyle='rgba(61,54,39,'+rnd(0,.12)+')';ctx.fillRect(rnd(-384,384),rnd(-384,384),rnd(.5,3),rnd(.5,2.2));
    }
  });
}
function mechanicalGauge(parent,m){
  const mount=group(parent,-187,100,-97);
  mount.rotation.y=.23;mount.rotation.x=-.083;
  const casing=group(mount);
  const drum=(r,h,z,mat)=>{
    const disc=cyl(casing,r,h,mat,0,0,z,92);disc.rotation.x=PI*.5;
  };
  drum(39,24,-13,m.black);drum(40,7,-3,m.zinc);
  drum(39,3,.95,m.lathe);
  drum(36,2,2.2,m.seam);
  const face=gaugeFace();
  mesh(casing,new T.CircleGeometry(35,116),pbr(0xefeee7,.06,.47,{map:face}),0,0,3.45);
  mesh(casing,new T.TorusGeometry(37.7,2.82,14,104),m.silver,0,0,3.2);
  mesh(casing,new T.TorusGeometry(35.2,.91,8,102),m.blackBolt,0,0,3.9);
  const cover=mesh(mount,new T.CircleGeometry(35.1,92),physical(0xa3c8df,.32,.105,{transparent:true,opacity:.135,clearcoat:.95,depthWrite:false}),0,0,7.4);
  cover.castShadow=false;
  cyl(casing,8.42,18,m.bronze,0,-43,-10,6);
  cyl(casing,7,14,m.zinc,0,-55,-10,10);
  pin(casing,m,3.36,0,0,3.7,'z');
  pathTube(casing,[[0,-60,-10],[0,-73,-10],[0,-85,-11],[-24,-91,-13],[-66,-75,-85],[-73,-18,-128]],5.8,m.rubber);
  pathTube(casing,[[0,0,-22],[0,0,-74],[-10,0,-119],[-49,0,-125]],5,m.bronze);
  box(casing,27,94,20,m.black,-55,-14,-132,2.2);
  combine(casing);
  const hand=group(mount,0,0,5.35);
  const needle=new T.Shape();needle.moveTo(-7,-2.25);needle.lineTo(31,-.52);needle.lineTo(32,.52);needle.lineTo(-7,2.4);needle.closePath();
  const part=mesh(hand,new T.ShapeGeometry(needle),pbr(0x1e2326,.2,.43));part.castShadow=false;
  const register=group(mount,0,0,4.79);
  const tab=new T.Shape();tab.moveTo(24,0);tab.lineTo(32.8,-2.44);
  tab.lineTo(32.8,2.44);tab.closePath();
  const mark=mesh(register,new T.ShapeGeometry(tab),pbr(0xe83910,.12,.37));
  mark.castShadow=false;
  const read=(f,top)=>{
    hand.rotation.z=-PI*(.765+1.47*clamp(f));
    register.rotation.z=-PI*(.765+1.47*clamp(top));
    register.visible=top>0;
  };
  // One persistent texture. A scale change leaves the material, glass,
  // case, pivots and original percentage-only instruments untouched.
  let range=0;
  read.range=newtons=>{
    if(range===newtons)return;
    range=newtons;
    const next=gaugeFace(range);
    face.image=next.image;face.needsUpdate=true;
    next.dispose();
  };
  return read;
}
