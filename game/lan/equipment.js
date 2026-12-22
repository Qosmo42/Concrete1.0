'use strict';
/* All equipment lives in the local regulation court coordinate system.
   The campus GLB remains the source of the floors, tables, posts and halls. */
function RallyEquipment({T,V,extras,k,tube,stroke,plain,solid,make,canvasTex,clip}){
 const pi=Math.PI,tau=pi*2,tt=k==='pingpong',vb=k==='volleyball',tw=tt?.866:vb?5.33:6.28;
 const cold=solid(0x12394f),gold=solid(0xfbc354),scarlet=solid(0xc6483b),pale=solid(0xfefff5);
 const ringHeight=x=>tt?.9125:vb?2.43:.914+.156*(x/tw)**2;
 const floor=tt?.76:0,thick=tt?.0015:vb?.0054:.004;
 function net(root,origin){
  const edge=tt?.877:vb?5.302:6.383;
  // Only replace the selected solid net with open mesh. Leave the other courts intact.
  root.traverse(o=>{
   if(!o.isMesh||!o.geometry.index)return;
   const a=o.geometry.attributes.position,src=o.geometry.index.array;
   const inside=id=>{
    const x=a.getX(id)-origin.x,z=a.getZ(id)-origin.z,y=a.getY(id)-origin.y;
    return Math.abs(tt||vb?x:z)<.012&&Math.abs(tt||vb?z:x)<edge+.035&&y>=(tt?.75:vb?1.396:-.008)&&y<(tt?.944:vb?2.466:1.11)
   };
   const keep=[];
   for(let j=0;j<src.length;j+=3){
    if(inside(src[j])&&inside(src[j+1])&&inside(src[j+2]))continue;
    keep.push(src[j],src[j+1],src[j+2])
   }
   if(keep.length!==src.length)o.geometry.setIndex(keep)
  });
  const arr=[],segments=tt?113:vb?107:263,rows=tt?11:vb?10:22;
  const at=(i,j=0)=>{
   const x=tw*(2*i/segments-1),top=ringHeight(x);
   return [x,top-((tt||vb)?(tt?.147:1):top-.033)*j/rows,0]
  };
  for(let i=0;i<=segments;i++)arr.push(...at(i,0),...at(i,rows));
  for(let j=0;j<=rows;j++)for(let i=0;i<segments;i++)arr.push(...at(i,j),...at(i+1,j));
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(arr,3));
  extras.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:0x1a3132,transparent:true,opacity:tt?.45:vb?.68:.538,depthWrite:false})));
  const h=tt?.011:vb?.07:.062;
  const tape=[];
  for(let j=0;j<24;j++){
   const x0=(j/12-1)*tw,x1=((j+1)/12-1)*tw,y0=ringHeight(x0),y1=ringHeight(x1);
   tape.push(x0,y0,0,x1,y1,0,x1,y1-h,0,x0,y0,0,x1,y1-h,0,x0,y0-h,0)
  }
  const cloth=new T.BufferGeometry();cloth.setAttribute('position',new T.Float32BufferAttribute(tape,3));
  make(extras,cloth,plain(0xfffdf0,{side:T.DoubleSide}));
  if(vb){
   for(const side of [-1,1]){
    for(let j=0;j<14;j++)tube(extras,V(side*4.498,1.865+j*.1,0),V(side*4.498,1.968+j*.1,0),.016,j%2?scarlet:pale);
    make(extras,new T.BoxGeometry(.046,1,.032),pale,side*4.5,1.93,0);
   }
   tube(extras,V(-5.33,1.43,0),V(5.33,1.43,0),.015,pale)
  }else if(!tt){
   make(extras,new T.BoxGeometry(.056,.916,.047),pale,0,.46,0);
   for(const i of [-1,1]){
    make(extras,new T.BoxGeometry(.049,.023,.188),pale,0,.04,11.8*i);
    tube(extras,V(i*5.03,0,0),V(i*5.03,1.077,0),.029,cold)
   }
  }
 }
 function tool(parent,slot){
  const root=new T.Group();parent.add(root);
  const accent=slot?scarlet:solid(0x138767);
  if(tt){
   const wood=solid(0xeab877),rubber=solid(0xbf2937),black=solid(0x232c37);
   for(const [r,h,z,m] of [[.099,.014,0,wood],[.097,.005,.010,rubber],[.097,.005,-.010,black]]){
    const bat=make(root,new T.CylinderGeometry(r,r,h,36),m,0,.159,z);
    bat.rotation.x=pi*.5;bat.scale.z=1.082
   }
   for(const side of [-1,1]){
    const grip=make(root,new T.BoxGeometry(.041,.144,.017),accent,0,.018,side*.012);
    grip.rotation.z=side*.013;
    make(root,new T.BoxGeometry(.011,.12,.01),wood,0,.01,side*.021)
   }
   tube(root,V(0,-.05,0),V(0,.065,0),.018,wood);
  }else{
   tube(root,V(0,-.053,0),V(0,.16,0),.021,cold,12);
   for(let j=0;j<8;j++)tube(root,V(0,j*.024-.046,0),V(0,j*.024-.041,0),.022,pale);
   for(const i of [-1,1]){
    tube(root,V(0,.14,0),V(i*.076,.306,0),.013,accent,10);
    tube(root,V(i*.076,.307,0),V(i*.085,.32,0),.013,gold,10)
   }
   const oval=Array.from({length:52},(_,j)=>V(.148*Math.sin(j*tau/52),.475+.197*Math.cos(j*tau/52),0));
   stroke(root,oval,.016,accent,true);
   const strings=[];
   for(let j=-9;j<=9;j++){
    const v=j/10,a=Math.sqrt(1-v*v);
    strings.push(-a*.148,.475+v*.197,0,a*.148,.475+v*.197,0,v*.148,.475-a*.197,0,v*.148,.475+a*.197,0)
   }
   const mesh=new T.BufferGeometry();mesh.setAttribute('position',new T.Float32BufferAttribute(strings,3));
   root.add(new T.LineSegments(mesh,new T.LineBasicMaterial({color:0xfff3de,transparent:true,opacity:.784})));
   for(const side of [-1,1])stroke(root,Array.from({length:9},(_,j)=>V(side*.15*Math.cos(j*.099-.34),.475+.197*Math.sin(j*.099-.34),.005)),.016,gold)
  }
  return root
 }
 function sphere(){
  const o=new T.Group(),r=tt?.02:vb?.105:.0335;extras.add(o);
  if(vb){
   const tex=canvasTex(768,384,(c,w,h)=>{
    c.fillStyle='#fff4d7';c.fillRect(0,0,w,h);
    const curve=(x,y)=>x+66*Math.cos(y/h*pi)+28*Math.sin(y/h*tau);
    for(let j=-3;j<=18;j++){
     const x=j*64; c.beginPath();
     for(let y=0;y<=h;y+=4)c.lineTo(curve(x,y),y);
     for(let y=h;y>=0;y-=4)c.lineTo(curve(x+64,y),y);
     c.closePath();c.fillStyle=['#245db5','#ffd137','#fffbea'][(j+6)%3];c.fill();c.lineWidth=2;c.strokeStyle='#88735c63';c.stroke()
    }
   });
   make(o,new T.SphereGeometry(r,36,28),solid(0xffffff,{map:tex,roughness:.63})).castShadow=true
  }else{
   make(o,new T.SphereGeometry(r,32,18),solid(tt?0xff9c32:0xd7fa29,{emissive:tt?0x833407:0x5d6511,roughness:.9})).castShadow=true;
   if(!tt){
    const curve=Array.from({length:62},(_,j)=>{
     const a=j*tau/62,y=.67*Math.cos(a*2.0),f=Math.sqrt(1-y*y);
     return V(r*Math.cos(a)*f,r*y,r*Math.sin(a)*f)
    });stroke(o,curve,.00179,pale,true)
   }
  }
  const alpha=canvasTex(96,96,c=>{
   const g=c.createRadialGradient(48,48,0,48,48,47.8);
   g.addColorStop(0,'#fffecc55');g.addColorStop(.56,tt?'#ffbb7641':vb?'#fffdf53d':'#ddff6357');g.addColorStop(1,'#fffab200');c.fillStyle=g;c.fillRect(0,0,96,96)
  });
  const glow=new T.Sprite(new T.SpriteMaterial({map:alpha,transparent:true,depthWrite:false}));
  glow.scale.setScalar(r*4.58);o.add(glow);
  return o
 }
 function history(){
  const r=tt?.016:vb?.087:.026,shade=tt?0xffbf59:vb?0xffed9a:0xebff7b;
  return Array.from({length:8},(_,i)=>{
   const t=make(extras,new T.SphereGeometry(r*(1-i*.098),8,5),plain(shade,{transparent:true,opacity:.59-i*.068,depthWrite:false}));
   t.visible=false;return t
  })
 }
 function helpers(g,c,p,i,assist){
  const own=g.control[i]===p.i,team=p.team===i,ready=own&&g.turn===i&&assist&&g.guide?.soon;
  const light=ready?0xbaef72:own?0xffdf70:p.team?0xfc704e:0x2fc99e;
  c.stripe.material.color.setHex(light);
  c.edge.material.color.setHex(own?0xfff7c9:light);c.edge.visible=own;
  const scale=tt?.69:own?1.06:.803;
  c.stripe.scale.setScalar(scale);c.edge.scale.setScalar(scale*1.021);
  c.stripe.material.opacity=own?.98:team?.72:.525;
  const s=vb?own?.55:.39:tt?.627:1.79;
  c.label.position.y=p.h+(tt?.192:vb?.331:.458)+p.up;
  c.label.scale.set(s,vb?s:s*.281,1);
  c.label.material.opacity=own?1:.865;c.label.renderOrder=own?19:13
 }
 return {net,tool,sphere,history,helpers}
}
