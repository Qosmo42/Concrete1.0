/* The venues are subsets of Yuzhong_Game.glb. A single rigid transform
   changes the origin from campus metres to the court or classroom axes. */
'use strict';
function ClubField(api){
 const {$,game,room,me,kind,hide,text,playTone}=api,T=THREE,pi=Math.PI,tau=2*pi,S=.96702422;
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Y=V(0,1,0);
 const clip=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
 const sites={
  tennis:[(1234-920)*S,.219*S,(352-625)*S,0],
  volleyball:[(1250.5-920)*S,.607*S,(455.883-625)*S,pi/2],
  pingpong:[(373.967-920)*S,.259*S,(411.945-625)*S,pi/2],
  badminton:[(373.25-920)*S,.277*S,(444.117-625)*S,0],
  full:[(1250.5-920)*S,.607*S,(477.715-625)*S,pi/2],
  hoops:[(1250.5-920)*S+12.425,.607*S,(477.715-625)*S,pi/2],
  landlord:[77.7197,.9554,206.3562,0],
  chess:[148.4483,4.6524,60.3099,-pi/2],
  gomoku:[312.645,1.4699,200.8172,0]
 };
 const canvas=$('world'),coarse=matchMedia('(pointer:coarse)').matches;
 const render=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false,stencil:false});
 render.outputColorSpace=T.SRGBColorSpace;
 render.shadowMap.enabled=true;render.shadowMap.type=T.PCFSoftShadowMap;
 const loader=new GLTFLoader(),cam=new T.PerspectiveCamera(52,1,.045,137);
 const world=new T.Scene(),sun=new T.DirectionalLight(0xfff4dc,1.15),sky=new T.HemisphereLight(0xfffdf4,0xf3e2d4,1.875);
 const key=new T.DirectionalLight(0xe6f6ff,.72);
 key.position.set(-4,7,-8);sun.position.set(6,16,8);
 Object.assign(sun.shadow.camera,{left:-12,right:12,bottom:-12,top:12,near:.3,far:42});
 sun.shadow.mapSize.set(coarse?512:1024,coarse?512:1024);
 sun.shadow.normalBias=.022;sun.shadow.bias=-.00014;sun.shadow.radius=3.4;
 world.background=new T.Color(0xc3d6de);world.add(sun,sun.target,sky,key);
 let groundId=0,boardKit=null,topView=false,sideView=false,polish=null;
 let ready=false,visible=false,raf,t0=0,stadium,extras,cast=[],k,serial=0,tickNo=0;
 let play=null,held=false,delay=0,frames=[],mark=null,aid=null,traces=[],ball,boardMap,boardValue='',lastEvent=-1;
 let rangeFit=0,guideOn=true,routeArrow=null,pulse=null;
 let fps=60,elapsed=0,slow=0,quality=1,lastWidth=0,look=V(),stand=V(),sweeping=0;
 let marker=null,shiftCue=null,equipment=null;
 const isNet=()=>k==='tennis'||k==='pingpong'||k==='volleyball';
 const isSport=()=>k==='badminton'||k==='hoops'||k==='full'||isNet();
 const solid=(color,options={})=>new T.MeshStandardMaterial({color,roughness:.79,metalness:.018,...options});
 const plain=(color,options={})=>new T.MeshBasicMaterial({color,...options});
 const make=(parent,shape,material,x=0,y=0,z=0)=>{
  const o=new T.Mesh(shape,material);o.position.set(x,y,z);parent.add(o);return o
 };
 function tube(parent,a,b,r,m,n=8){
  const q=V().subVectors(b,a);
  const obj=make(parent,new T.CylinderGeometry(r,r,q.length(),n),m);
  obj.position.addVectors(a,b).multiplyScalar(.5);obj.quaternion.setFromUnitVectors(Y,q.normalize());return obj
 }
 function stroke(parent,points,r,m,loop=false){
  const spline=new T.CatmullRomCurve3(points,loop);
  return make(parent,new T.TubeGeometry(spline,Math.max(10,points.length*2),r,6,loop),m)
 }
 function canvasTex(w,h,paint){
  const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'),w,h);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex
 }
 function glow(parent,r,alpha=.6){
  const map=canvasTex(96,96,(c,w,h)=>{
   const g=c.createRadialGradient(48,48,0,48,48,47);g.addColorStop(0,'#241912d9');g.addColorStop(.38,'#30211291');g.addColorStop(.75,'#30211229');g.addColorStop(1,'#37201400');
   c.fillStyle=g;c.fillRect(0,0,w,h)
  });
  const s=make(parent,new T.PlaneGeometry(r*2,r*2),plain(0xffffff,{map,transparent:true,opacity:alpha,depthWrite:false}),0,.021,0);
  s.rotation.x=-pi/2;s.renderOrder=2;return s
 }
 function ring(parent,r,thick,color,alpha=1){
  const g=make(parent,new T.RingGeometry(r-thick,r,64),plain(color,{opacity:alpha,transparent:true,depthWrite:false,side:T.DoubleSide}),0,.03,0);
  g.rotation.x=-pi/2;g.renderOrder=3;return g
 }
 function courtGuide(){
  const node=new T.Group();extras.add(node);
  // Flat chevrons leave the court lines readable through the middle.
  const points=[];
  for(const z of [0,.225])for(const s of [-1,1])points.push(0,0,z,0,0,z+.109,s*.189,0,z-.018,0,0,z,s*.189,0,z-.018,s*.189,0,z-.126);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const ink=plain(0xffe194,{side:T.DoubleSide,transparent:true,opacity:.95,depthWrite:false});
  make(node,geo,ink);node.visible=false;routeArrow=node;
  pulse=ring(aid,.44,.047,0xffe69b,.9);pulse.position.y=.041;
 }
 function showGuide(g){
  const loc=g.guide,i=me(),p=g.p[i],own=g.turn===i&&!!loc&&g.phase==='live';
  const on=!!(own&&guideOn&&!g.end),green=on&&loc.soon;
  const here=cast.find(q=>q.slot===i);
  if(here){
   here.edge.material.color.setHex(green?0xf0ffde:0xacffbc);
   here.stripe.material.color.setHex(green?0x51f68a:0x0a775f);
   here.edge.scale.setScalar(green?1.065+.033*Math.sin(g.t*21):1);
  }
  const tint=green?0x74ff9e:0xffcf57;
  aid.children[1].material.color.setHex(tint);aid.children[2].material.color.setHex(tint);
  pulse.visible=on;
  routeArrow.visible=false;
  if(!on)return;
  const dx=loc.x-p.x,dz=loc.z-p.z,d=Math.hypot(dx,dz);
  const part=clip(g.fly.left/1.4,.048,1);
  pulse.geometry.setDrawRange(0,Math.ceil(part*64)*6);
  pulse.material.color.setHex(green?0xb5ffb5:0xffedbe);
  if(d>.82&&!green){
   const distance=Math.min(d*.765,.79+.045*Math.sin(g.t*13));
   routeArrow.position.set(p.x+dx/d*distance,.053,p.z+dz/d*distance);
   routeArrow.rotation.y=Math.atan2(dx,dz);
   routeArrow.visible=true;
  }
 }
 function courtText(parent,label,color){
  const m=canvasTex(256,72,(c,w,h)=>{
   c.fillStyle=color;c.beginPath();c.roundRect(10,2,236,57,26);c.fill();
   c.beginPath();c.moveTo(116,57);c.lineTo(140,57);c.lineTo(128,70);c.fill();
   c.fillStyle='#fff';c.font='bold 35px Microsoft YaHei, sans-serif';c.textAlign='center';c.fillText(label,128,43)
  });
  const tag=new T.Sprite(new T.SpriteMaterial({map:m,transparent:true,depthTest:true,depthWrite:false}));
  tag.scale.set(1.38,.389,1);parent.add(tag);return tag
 }
 function racket(parent,id){
  const root=new T.Group();parent.add(root);
  const ivory=solid(0xf3ead7),blue=solid(id===0?0x116954:0xc44d29),handle=solid(0x242f3a),gold=solid(0xf2b454);
  tube(root,V(0,-.064,0),V(0,.123,0),.023,handle);
  for(let i=0;i<5;i++)tube(root,V(0,i*.032-.052,0),V(0,i*.032-.048,0),.024,blue);
  tube(root,V(0,.13,0),V(0,.418,0),.009,blue);tube(root,V(0,.102,0),V(0,.14,0),.016,gold);
  const oval=Array.from({length:40},(_,i)=>V(.113*Math.sin(i*tau/40),.531+.145*Math.cos(i*tau/40),0));
  stroke(root,oval,.012,blue,true);
  const arr=[];
  for(let i=-8;i<=8;i++){
   const v=i/9,w=Math.sqrt(1-v*v);
   arr.push(-w*.112,.531+v*.145,0,w*.112,.531+v*.145,0,v*.113,.531-w*.145,0,v*.113,.531+w*.145,0)
  }
  const st=new T.BufferGeometry();st.setAttribute('position',new T.Float32BufferAttribute(arr,3));
  root.add(new T.LineSegments(st,new T.LineBasicMaterial({color:0xf8faf4,transparent:true,opacity:.66})));
  const band=make(root,new T.TorusGeometry(.113,.004,5,32),ivory,0,.531,.002);band.scale.y=1.28;
  return root
 }
 function shuttle(){
  const obj=new T.Group(),ivory=solid(0xfffae9,{side:T.DoubleSide}),green=solid(0x1b675e);extras.add(obj);
  make(obj,new T.SphereGeometry(.025,14,10),solid(0xffea8e),0,.023,0);
  make(obj,new T.CylinderGeometry(.024,.026,.016,16),green,0,.012,0);
  const points=[];
  for(let j=0;j<15;j++){
   const t=j*tau/15;
   const f=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
   const base=f(t,.019,.004),l=f(t-.23,.053,-.078),r=f(t+.23,.053,-.078),tip=f(t,.056,-.091);
   points.push(...base,...l,...r,...l,...tip,...r)
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.computeVertexNormals();make(obj,geo,ivory);
  for(const [t,r] of [[-.058,.046],[-.027,.032]])make(obj,new T.TorusGeometry(r,.0023,5,20),ivory,0,t,0).rotation.x=pi/2;
  // A luminous guide behind the true flight path makes the small shuttle readable.
  const glint=canvasTex(96,96,(c,w,h)=>{const g=c.createRadialGradient(48,48,0,48,48,48);g.addColorStop(0,'#ffe36aaa');g.addColorStop(.5,'#fffab344');g.addColorStop(1,'#ffed6600');c.fillStyle=g;c.fillRect(0,0,w,h)});
  const s=new T.Sprite(new T.SpriteMaterial({map:glint,transparent:true,depthWrite:false}));s.scale.setScalar(.34);obj.add(s);
  for(let j=0;j<11;j++){
   const v=make(extras,new T.SphereGeometry(.038-j*.0022,7,5),plain(0xfff5a4,{transparent:true,opacity:(12-j)*.061,depthWrite:false}));
   v.visible=false;traces.push(v)
  }
  return obj
 }
 function basketball(){
  const obj=new T.Group();extras.add(obj);
  let seed=411;
  const skin=canvasTex(512,256,(c,w,h)=>{
   c.fillStyle='#e16b22';c.fillRect(0,0,w,h);
   for(let j=0;j<72;j++)for(let i=0;i<144;i++){
    seed=seed*16807%2147483647;c.fillStyle='rgba(121,52,18,'+(.09+seed/2147483647*.143)+')';
    c.beginPath();c.arc((i+j%2*.5)*3.56,j*3.56,1.25,0,tau);c.fill()
   }
  });
  const shell=make(obj,new T.SphereGeometry(.119,32,22),solid(0xffffff,{map:skin,roughness:.67}));shell.castShadow=true;
  const dark=solid(0x37231b);
  make(obj,new T.TorusGeometry(.1188,.00255,6,44),dark);
  make(obj,new T.TorusGeometry(.1188,.00255,6,44),dark).rotation.y=pi/2;
  for(const sign of [-1,1]){
   const points=[];
   for(let j=0;j<56;j++){
    const a=j*tau/56,y=sign*(.043+.052*Math.cos(a)**2),r=Math.sqrt(.119**2-y*y);
    points.push(V(r*Math.cos(a),y,r*Math.sin(a)))
   }
   stroke(obj,points,.00246,dark,true)
  }
  return obj
 }
 function polishedFloor(){
  if(coarse||typeof Reflector==='undefined'||!render.extensions.has('EXT_color_buffer_float'))return;
  const glsl=Reflector.ReflectorShader;
  const shader={uniforms:glsl.uniforms,vertexShader:glsl.vertexShader,
   fragmentShader:glsl.fragmentShader.replace('vec4 base = texture2DProj( tDiffuse, vUv );',[
    'vec2 loc=vUv.xy/vUv.w;',
    'vec2 d=vec2(.0019,.0072);',
    'vec4 base=.32*texture2D(tDiffuse,loc);',
    'base+=.17*(texture2D(tDiffuse,loc+d)+texture2D(tDiffuse,loc-d));',
    'base+=.17*(texture2D(tDiffuse,loc+vec2(-d.x,d.y))+texture2D(tDiffuse,loc+vec2(d.x,-d.y)));'
   ].join('\n')).replace('vec4( blendOverlay( base.rgb, color ), 1.0 )','vec4(base.rgb*vec3(1.05,.89,.73),.124)')};
  const size=innerWidth>1030?480:320;
  polish=new Reflector(new T.PlaneGeometry(69.611,36.831),{textureWidth:size,textureHeight:size,shader,clipBias:.002,multisample:0});
  polish.rotation.x=-pi/2;polish.position.set(2.258-(groundId?23.372*S:0),-.0087,k==='full'?0:12.425);
  polish.material.transparent=true;polish.material.depthWrite=false;polish.renderOrder=1;
  const drawMirror=polish.onBeforeRender;
  polish.onBeforeRender=function(...args){
   if(tickNo%2===1||quality<.82)return;
   for(const c of cast)if(c.label)c.label.visible=false;
   drawMirror.apply(this,args);
   for(const c of cast)if(c.label)c.label.visible=true
  };
  extras.add(polish)
 }
 function shuttleClock(){
  boardMap=canvasTex(960,272,c=>c.clearRect(0,0,960,272));boardValue='';
  const site=CampusGrounds.list[k][groundId],face=plain(0xffffff,{map:boardMap});
  for(const s of [-1,1]){
   let panel;
   if(k==='tennis'){
    const metal=solid(0x203f4a);
    make(extras,new T.BoxGeometry(1.82,.586,.128),metal,7.35*s,.872,0);
    for(const u of [-1,1]){
     make(extras,new T.BoxGeometry(.063,.61,.072),metal,7.35*s+u*.714,.31,0);
     make(extras,new T.BoxGeometry(.125,.06,.589),metal,7.35*s+u*.714,.036,0)
    }
    for(const q of [-1,1]){
     panel=make(extras,new T.PlaneGeometry(1.744,.493),face,7.35*s,.865,.067*q);
     panel.rotation.y=q<0?pi:0
    }
   }else if(k==='volleyball'){
    panel=make(extras,new T.PlaneGeometry(4.435,1.785),face,(477.715-site.z)*S,6.384,s*18.269);
    panel.rotation.y=s>0?pi:0
   }else{
    const along=(365-site.x)*S,across=(422-site.z+s*37.783)*S,tt=k==='pingpong';
    panel=make(extras,new T.PlaneGeometry(6.422*S,1.838*S),face,tt?across:along,5.2875*S+(tt?.018*S:0),tt?-along:across);
    panel.rotation.y=(tt?pi/2:0)+(s>0?pi:0)
   }
  }
 }
 function shuttleScore(g){
  const labels=g.labels||g.s,server=g.server??g.turn,next=[...labels,server,g.rally,g.phase].join('|');
  if(boardValue===next)return;boardValue=next;
  const c=boardMap.image.getContext('2d');
  c.fillStyle='#141f2a';c.fillRect(0,0,960,272);
  c.textAlign='center';c.textBaseline='middle';
  for(const i of [0,1]){
   const x=i?765:195;c.fillStyle=i?'#ffca75':'#8de5bc';c.font='bold 185px Consolas, monospace';
   const val=String(labels[i]);if(val.length>2)c.font='bold 80px Microsoft YaHei';
   c.fillText(val.length<2?val.padStart(2,'0'):val,x,173,338);
   c.font='bold 48px Microsoft YaHei';c.fillText(i?'客 队':'主 队',x,43);
   if(server===i&&g.phase==='serve'){c.beginPath();c.arc(x-89,40,13,0,tau);c.fill()}
  }
  c.font='bold 49px Microsoft YaHei';c.fillStyle='#ebedda';c.fillText(({tennis:'网  球',volleyball:'排  球',pingpong:'乒 乓 球',badminton:'羽 毛 球'})[k],480,58);
  c.font='bold 62px Microsoft YaHei';c.fillStyle='#f2d591';c.fillText(g.phase==='serve'?'发 球':g.phase==='point'?'得 分':g.rally+(k==='volleyball'?' 次':' 拍'),480,166);
  boardMap.needsUpdate=true
 }
 function scoreClock(){
  boardMap=canvasTex(768,304,c=>c.clearRect(0,0,768,304));
  for(const s of [-1,1]){
   const panel=make(extras,new T.PlaneGeometry(4.44,1.78),plain(0xffffff,{map:boardMap}),groundId?-23.372*S:0,6.384,s*18.269+(k==='full'?0:12.425));
   panel.rotation.y=s>0?pi:0
  }
  if(k==='full')captainMark();
  boardValue=''
 }
 function scoreboard(g){
  const display=g.s[0]+'-'+g.s[1]+'-'+Math.ceil(g.left)+'-'+g.quarter+'-'+Math.ceil(g.clock||0);
  if(display===boardValue)return;boardValue=display;
  const c=boardMap.image.getContext('2d');
  c.fillStyle='#18232c';c.fillRect(0,0,768,304);c.textAlign='center';
  c.font='bold 45px Microsoft YaHei';c.fillStyle='#fbe7b0';c.fillText('主 队',167,65);c.fillText('客 队',601,65);
  c.fillStyle='#7febbd';c.font='bold 136px Consolas,monospace';c.fillText(String(g.s[0]).padStart(2,'0'),167,212);c.fillStyle='#ffc85f';c.fillText(String(g.s[1]).padStart(2,'0'),601,212);
  c.font='bold 82px Consolas,monospace';c.fillStyle='#fe7660';c.fillText(String(Math.ceil(g.left)).padStart(2,'0'),384,183);
  c.font='bold 28px Microsoft YaHei';c.fillStyle='#cbe9df';c.fillText(k==='full'?'篮 排 馆    ·    '+(g.quarter>4?'加时':'第 '+g.quarter+' 节')+'   '+Math.floor(Math.ceil(g.clock)/60)+':'+String(Math.ceil(g.clock)%60).padStart(2,'0'):'篮 排 馆    ·    半 场 单 挑',384,272);
  boardMap.needsUpdate=true
 }


 function fixtureBatch(root){
  const by={};root.traverse(o=>{
   if(!o.isMesh||!o.visible||!o.parent.visible)return;
   if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals();
   o.receiveShadow=true;
   for(const m of Array.isArray(o.material)?o.material:[o.material]){
    m.flatShading=true;
    if(m.transparent){m.depthWrite=false;m.forceSinglePass=true}
    if(m.map)m.map.anisotropy=4
   }
   if(o.parent?.userData?.sharedModel||o.userData.sharedModel)(by[o.geometry.uuid+'/'+o.material.uuid]??=[]).push(o)
  });
  root.updateMatrixWorld(true);
  for(const a of Object.values(by)){
   if(a.length<2)continue;
   const inst=new T.InstancedMesh(a[0].geometry,a[0].material,a.length);
   a.forEach((o,i)=>{inst.setMatrixAt(i,o.matrixWorld);o.removeFromParent()});
   inst.receiveShadow=true;inst.computeBoundingSphere();root.add(inst)
  }
 }
 function netting(model,origin){
  // Replace only the opaque two-triangle fill on this court. The original
  // posts and white top tape belong to the map and retain their coordinates.
  model.traverse(o=>{
   if(!o.isMesh||!o.geometry.index)return;
   const p=o.geometry.attributes.position,e=o.geometry.index.array,ret=[];
   function point(id){
    return Math.abs(p.getZ(id)-origin.z)<.004&&Math.abs(p.getX(id)-origin.x)<3.055&&p.getY(id)-origin.y>.69&&p.getY(id)-origin.y<1.56
   }
   for(let a=0;a<e.length;a+=3){
    if(point(e[a])&&point(e[a+1])&&point(e[a+2])&&Math.max(p.getY(e[a]),p.getY(e[a+1]),p.getY(e[a+2]))-Math.min(p.getY(e[a]),p.getY(e[a+1]),p.getY(e[a+2]))>.6)continue;
    ret.push(e[a],e[a+1],e[a+2])
   }
   if(ret.length!==e.length)o.geometry.setIndex(ret)
  });
  const strands=[];
  for(let i=0;i<=186;i++){
   const x=(i/186-.5)*6.084,offset=Math.abs(x)*.00855;
   strands.push(x,.746+offset,0,x,1.508+offset,0)
  }
  for(let i=0;i<=24;i++)for(const s of [1,-1]){
   const y=.746+i*.03175;strands.push(0,y,0,s*3.042,y+.026,0)
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(strands,3));
  extras.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:0x174e46,transparent:true,opacity:.45})));
  tube(extras,V(-3.042,.772,0),V(0,.746,0),.008,solid(0x224f49));tube(extras,V(0,.746,0),V(3.042,.772,0),.008,solid(0x224f49))
 }
 function teamJersey(model,id,slot,home=slot<5,num=slot%5+1){
  const base=home?'#068a78':'#e95431',trim=home?'#bbf7b0':'#ffdc89';
  const shapes={frog:[.539,1.113,.407],pink:[.549,1.069,.399],mouse:[.25,.729,.452],little:[.253,.708,.43],soy:[.324,.734,.326]};
  const [bottom,top,width]=shapes[id],shirt=canvasTex(512,512,(c,w,h)=>{
   c.fillStyle=base;c.fillRect(0,0,w,h);c.fillStyle='#0003';
   for(let n=0;n<=24;n++)c.fillRect(n*24,0,3,h);
   for(const left of [0,1]){
    c.save();if(left){c.translate(w,0);c.scale(-1,1)}
    c.fillStyle=home?'#045848':'#9a2d25';c.beginPath();c.moveTo(0,0);c.lineTo(105,0);c.lineTo(57,312);c.lineTo(123,512);c.lineTo(0,512);c.fill();
    c.strokeStyle=trim;c.lineWidth=13;c.stroke();c.restore()
   }
   c.fillStyle=trim;c.fillRect(0,0,w,19);c.fillRect(0,h-22,w,16);
   c.textAlign='center';c.textBaseline='middle';c.font='bold 56px Microsoft YaHei';
   c.fillStyle='#fff7db';c.fillText('榆 中',w/2,109);
   c.font='bold 287px Bahnschrift,Arial';c.lineWidth=19;c.strokeStyle=home?'#034837':'#a22a1c';
   c.strokeText(num,w/2,315);c.fillStyle='#fff9ec';c.fillText(num,w/2,315)
  });
  model.traverse(o=>{
   if(!o.isMesh||o.geometry.attributes.position.count<7000)return;
   const mat=o.material.clone();o.material=mat;mat.jersey=shirt;mat.roughness=.91;mat.metalness=0;
   mat.onBeforeCompile=sh=>{
    sh.uniforms.clubKit={value:shirt};sh.uniforms.clubFit={value:V(bottom,top,width)};
    sh.vertexShader='varying vec3 restKit;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrestKit=position;');
    sh.fragmentShader='varying vec3 restKit;\nuniform vec3 clubFit;\nuniform sampler2D clubKit;\n'+sh.fragmentShader.replace('#include <map_fragment>',[
     '#include <map_fragment>',
     'float ky=(restKit.y-clubFit.x)/(clubFit.y-clubFit.x);',
     'float kx=restKit.x/clubFit.z*sign(restKit.z);',
     'float collar=1.0-.129*max(0.,1.-abs(kx)*2.5);',
     'vec3 kitColor=texture2D(clubKit,vec2(.5+.5*kx,ky)).rgb;',
     'float tank=smoothstep(0.,.012,ky)*(1.-smoothstep(collar-.012,collar,ky))*(1.-smoothstep(.90,1.,abs(kx)));',
     'diffuseColor.rgb=mix(diffuseColor.rgb,kitColor*(.83+.18*diffuseColor.r),tank);'
    ].join('\n'))
   };
   mat.customProgramCacheKey=()=> 'campus_kit_v2'
  })
 }
 function jerseyTag(slot,home=slot<5,num=slot%5+1){
  const color=home?'#076957':'#ae3926',s=128;
  const q=canvasTex(s,s,c=>{
   c.fillStyle=color;c.strokeStyle='#fff8df';c.lineWidth=7;
   c.beginPath();c.arc(64,64,58,0,tau);c.fill();c.stroke();
   c.font='bold 86px Arial';c.fillStyle='#fffdf2';c.textAlign='center';c.textBaseline='middle';c.fillText(String(num),64,68)
  });
  const tag=new T.Sprite(new T.SpriteMaterial({map:q,transparent:true,depthTest:false,depthWrite:false}));extras.add(tag);tag.renderOrder=12;
  return tag
 }
 function squadMarker(c,p,g){
  const own=g.control[me()]===c.slot,buddy=g.mode==='coop'&&g.control[1-me()]===c.slot;
  const selected=own||buddy,carrying=g.phase==='live'&&g.holder===c.slot;
  const sx=c.slot<5?0x27c69b:0xff7952;
  c.stripe.material.color.setHex(own?0xffdc51:buddy?0x75e2ff:sx);
  c.edge.material.color.setHex(own?0xfffcdf:buddy?0xe1fcff:sx);
  c.stripe.scale.setScalar(selected?1.13:.865);c.edge.scale.setScalar(selected?1.12:.861);
  c.stripe.material.opacity=selected?1:.71;c.edge.visible=selected||carrying;
  const d=cam.position.distanceTo(c.label.position);
  const size=clip(2*d*Math.tan(cam.fov*pi/360)*(coarse?16:20)/innerHeight,.322,1.246);
  c.label.scale.setScalar((own?1.33:buddy?1.22:1)*size);c.label.position.y+=size*.31;
  c.label.material.opacity=selected||carrying||api.five.picking?1:.88;
  c.label.renderOrder=selected?18:carrying?16:12;
  if(own&&marker){
   marker.position.set(p.x,.06,p.z);marker.rotation.y=0;
   marker.visible=true;
   const goal=g.look?.[me()];
   shiftCue.visible=!!(goal&&p.swap>0);
   if(shiftCue.visible){
    const x=goal.x-p.x,z=goal.z-p.z;
    shiftCue.rotation.y=Math.atan2(x,z);shiftCue.position.copy(marker.position);
    shiftCue.visible=Math.hypot(x,z)>.88
   }
  }
 }
 // Shift overlapping number tags in screen space. Keep possession and player
 // markers closest to their owners when several people crowd a basket.
 const tagList=[];
 function spaceLabels(g){
  tagList.length=0;
  const focus=g.control[me()],pal=k==='full'&&g.mode==='coop'?g.control[1-me()]:-1;
  for(const p of cast){
   const s=p.label,dp=qV.copy(s.position).project(cam);
   if(dp.z>1||dp.z< -1||Math.abs(dp.x)>1.06||Math.abs(dp.y)>1.05)continue;
   const depth=-qV.copy(s.position).applyMatrix4(cam.matrixWorldInverse).z;
   const px=innerHeight/(2*depth*Math.tan(cam.fov*pi/360)),h=s.scale.y*px*.48;
   qV.copy(s.position).project(cam);
   const priority=p.slot===focus?10:p.slot===pal?8:p.slot===g.holder?6:1;
   tagList.push({s,priority,px,h,x:qV.x*innerWidth*.5,y:qV.y*innerHeight*.5})
  }
  tagList.sort((a,b)=>b.priority-a.priority||a.y-b.y);
  const lift=qV.set(0,1,0).applyQuaternion(cam.quaternion);
  for(let j=0;j<tagList.length;j++){
   const item=tagList[j],base=item.y;
   for(let n=0;n<5;n++){
    let high=item.y;
    for(let i=0;i<j;i++){
     const old=tagList[i],d=item.h+old.h+1.5,x=item.x-old.x;
     if(Math.abs(x)<d&&Math.abs(item.y-old.y)<d)high=Math.max(high,old.y+Math.sqrt(d*d-x*x))
    }
    if(high-item.y<.1)break;
    item.y=Math.min(base+item.h*4,high)
   }
   if(item.y>base)item.s.position.addScaledVector(lift,(item.y-base)/item.px)
  }
 }
 function captainMark(){
  marker=new T.Group();extras.add(marker);
  for(const side of [-1,1]){
   const line=make(marker,new T.BoxGeometry(.235,.018,.061),plain(0xffdb5e),side*.079,0,.674);
   line.rotation.y=side*.59
  }
  shiftCue=new T.Group();extras.add(shiftCue);
  const ink=plain(0xfff6ba);
  for(let i=0;i<3;i++)for(const side of [-1,1]){
   const line=make(shiftCue,new T.BoxGeometry(.231,.023,.079),ink,side*.082,0,.945+.245*i);
   line.rotation.y=side*.723
  }
 }


 function rig(gltf,id,slot){
  const body=new T.Group(),model=gltf.scene;body.add(model);extras.add(body);
  if(k==='full')teamJersey(model,id,slot);
  if(k==='volleyball')teamJersey(model,id,slot,slot%2===0,(slot>>1)+1);
  const mixr=new T.AnimationMixer(model),actions=Object.fromEntries(gltf.animations.map(a=>[a.name,mixr.clipAction(a)]));
  actions.Idle.play();actions.Idle.time=slot*.71;
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});
  const arms=['L','R'].map((s,index)=>{
   const joint=model.getObjectByName('Arm_'+s),hand=model.getObjectByName('Hand_'+s);
   return {joint,hand,dir:index?-1:1,from:hand.position.clone().normalize(),backup:joint.quaternion.clone(),saved:false}
  });
  const shadow=glow(extras,.74,.79);
  const color=slot===me()?0x0a775f:0xca542e,bright=slot===me()?0xacffbc:0xffb587;
  const stripe=isSport()?ring(extras,.533,.081,color,.95):null,edge=isSport()?ring(extras,.55,.019,bright,1):null;
  const label=k==='full'?jerseyTag(slot):k==='volleyball'?jerseyTag(slot,slot%2===0,(slot>>1)+1):isSport()?courtText(extras,slot===me()?'我':'对方',slot===me()?'#0b6755':'#ab4929'):null;
  return {body,slot,model,id,mixr,actions,arms,mode:'Idle',shadow,stripe,edge,label,tool:k==='badminton'?racket(body,slot):k==='tennis'||k==='pingpong'?equipment.tool(body,slot):null,rot:null}
 }
 // Solve the hand on the shoulder sphere and keep the grip attached to it.
 // Characters have different shoulder heights, wrist lengths and stance widths.
 function forehand(c,p,g,dt){
  const i=c.slot,anticipate=g.turn===i&&g.guide?.intercept&&g.phase==='live';
  const serve=g.phase==='serve'&&g.turn===i;
  const age=g.event.by===i&&g.event.contact?g.t-g.event.time:10;
  const follow=age<.31,hit=follow&&age<.06;
  let blend=0,goal;
  if(serve){goal=V(g.b.x,g.b.y,g.b.z);blend=.99}
  else if(follow){
   goal=V(...g.event.contact);
   const m=clip((age-.04)/.27,0,1);
   blend=1-m*m*(3-2*m);
   goal.z+=(i?1:-1)*.57*m;goal.y+=(p.action==='smash'?-.5:.194)*m;
  }else if(anticipate){
   const f=g.guide;
   goal=V(...f.intercept);
   const wind=clip(1-f.in/.28,0,1);
   goal.z+=(i?-1:1)*.36*(1-wind);
   blend=.24+.76*wind;
  }
  const arm=c.arms[1],shoulder=arm.joint.getWorldPosition(V());
  const delta=V(),len=arm.hand.position.length(),head=k==='pingpong'?.159:k==='tennis'?.475:.531;
  if(goal){
   const dir=goal.clone().sub(shoulder),horizontal=Math.hypot(dir.x,dir.z);
   const hop=clip(dir.y-(head+len)*.845,0,.655);
   if(horizontal>.13){
    const dy=dir.y-hop,reach=Math.sqrt(Math.max(.07,(len+head-.026)**2-dy*dy));
    const step=clip(horizontal-reach,0,k==='pingpong'?.49:k==='tennis'?.726:.49);
    delta.set(dir.x*step/horizontal,hop,dir.z*step/horizontal)
   }else delta.y=hop;
   // At close range a short arm cannot fold a full racket through the body.
   // Take a small step back to open up the hand-to-string distance.
   const dx=dir.x-delta.x,dy=dir.y-delta.y,dz=dir.z-delta.z;
   const backswing=(head-len+.042)**2-dx*dx-dy*dy;
   if(backswing>0&&dz*dz<backswing)delta.z=clip(dir.z+(i?-1:1)*Math.sqrt(backswing),-.52,.52);
   delta.multiplyScalar(blend)
  }
  c.reach??=V();
  const ease=1-Math.exp(-(hit?53:anticipate?27:17)*dt);
  c.reach.lerp(delta,serve?1:ease);
  if(c.reach.lengthSq()>.00001){
   c.body.position.add(c.reach);c.label.position.add(c.reach);
   c.shadow.position.x+=c.reach.x;c.shadow.position.z+=c.reach.z;
   c.shadow.material.opacity=clip(.72-c.reach.y*.51,.27,.72)
  }
  if(!goal||blend<.01)return null;
  const rel=goal.clone().sub(arm.joint.getWorldPosition(V())),d=Math.max(.001,rel.length());
  const unit=rel.multiplyScalar(1/d);
  const offset=clip((d*d+len*len-head*head)/(2*len*d),-.93,1);
  const across=V(-.44,-.31,.82).applyQuaternion(c.body.quaternion);
  across.addScaledVector(unit,-unit.dot(across)).normalize();
  const local=unit.multiplyScalar(offset).addScaledVector(across,Math.sqrt(1-offset*offset)).normalize();
  local.applyQuaternion(arm.joint.parent.getWorldQuaternion(new T.Quaternion()).invert());
  arm.joint.quaternion.slerp(new T.Quaternion().setFromUnitVectors(arm.from,local),blend);
  return {goal,blend}
 }
 function animate(c,p,dt,g){
  const speed=Math.hypot(p.vx,p.vz),state=speed>2.43?'Run':speed>.18?'Walk':'Idle',i=c.slot;
  if(c.mode!==state){
   const old=c.actions[c.mode],next=c.actions[state];
   next.reset().play();next.crossFadeFrom(old,.145,false);c.mode=state
  }
  for(let a of c.arms)if(a.saved)a.joint.quaternion.copy(a.backup);
  c.actions[state].timeScale=state==='Idle'?1:clip(speed/(state==='Run'?3.73:1.58),.69,1.46);
  c.mixr.update(dt);
  if(c.rot===null)c.rot=p.yaw;
  c.rot+=Math.atan2(Math.sin(p.yaw-c.rot),Math.cos(p.yaw-c.rot))*(1-Math.exp(-17*dt));
  c.body.position.set(p.x,.006+p.up,p.z);c.body.rotation.y=c.rot;
  c.shadow.position.set(p.x,.026+(isSport()?0:p.up),p.z);c.shadow.material.opacity=.72-.52*p.up;
  if(!isSport())return;
  for(const r of [c.stripe,c.edge])r.position.set(p.x,.031,p.z);
  c.label.position.set(p.x,p.h+.33+p.up,p.z);
  const t=p.anim>0?1-p.anim/p.duration:0,rise=Math.sin(pi*t),angle=tau*t;
  const shooting=g.phase==='live'&&(k==='full'?g.holder===i:g.turn===i),load=p.charge>=0?clip(p.charge*4.7,0,1):0;
  const tiny=['mouse','little'].includes(c.id);
  for(let a of c.arms){
   a.backup.copy(a.joint.quaternion);a.saved=true;
   let q=0,v=V(a.dir*.47,tiny?.17:-.58,.48);
   if((k==='badminton'||k==='tennis'||k==='pingpong')&&a.dir<0){
    q=.89;v.y=tiny?.01:-.23;v.z=.642;
    if(rise){v.y+=rise*(p.action==='smash'?2.17:1.44);v.z=.734-.37*Math.sin(angle);v.x+=.421*rise}
   }
   if(k==='volleyball'){
    const actor=p.i===g.control[p.team],catching=actor&&p.team===g.turn&&g.guide?.soon;
    q=catching?.76:.333;v=V(a.dir*.49,-.51,.699);
    if(catching){v=V(-a.dir*.29,g.touches===0?-.065:.898,.874)}
    if(g.phase==='serve'&&actor&&p.team===g.turn){q=.924;v=V(a.dir<0?-.18:-.55,.27,.91)}
    if(g.read?.by===p.i){q=.845;v=V(a.dir*.25,.85,.48)}
    if(p.action==='block'||p.action==='set'){q=rise;v=V(a.dir*.216,.96,.33)}
    if(p.action==='bump'){q=clip(.39+rise,0,1);v=V(-a.dir*.28,.09+.437*rise,.996)}
    if(['hit','tip','serve','spike'].includes(p.action)){
     q=.6+.4*rise;v=a.dir<0?V(-.117,.74+.23*Math.cos(pi*t),.124+.96*rise):V(.68,-.338,.41)
    }
   }
   if((k==='hoops'||k==='full')&&shooting&&a.dir<0){
    q=.82;v.x=-.735;v.y=-.5+.21*Math.cos(g.t*8.4);v.z=.39;
   }
   if(k==='full'&&(p.action==='catch'||p.action==='pass')){
    q=rise;v=V(a.dir*-.176,.04,.91)
   }
   if((k==='hoops'||k==='full')&&(load||['shoot','slam','layup','block','rebound'].includes(p.action))){
    const lift=load||(['shoot','slam','layup'].includes(p.action)?clip(p.anim*3,0,1):rise);
    q=lift;v=V(a.dir*(p.action==='block'?.36:-.29),.735,p.action==='block'?.28:.83)
   }
   if(k==='full'&&['slam','layup'].includes(p.action)&&a.dir>0){q=.81*rise;v=V(.73,.157,.17)}
   if(p.action==='steal'&&a.dir<0){q=rise;v.set(.05,.094,.85)}
   if(q){
    const goal=new T.Quaternion().setFromUnitVectors(a.from,v.normalize());
    a.joint.quaternion.slerp(goal,q)
   }
  }
  if(k==='full')squadMarker(c,p,g);
  if(equipment)equipment.helpers(g,c,p,me(),guideOn);
  if(c.tool){
   const stroke=forehand(c,p,g,dt);
   c.body.updateMatrixWorld(true);
   const w=c.arms[1].hand.getWorldPosition(V());
   c.tool.position.copy(c.body.worldToLocal(w));
   c.tool.rotation.set(.27+Math.sin(angle)*-.61+rise*.45,.1+rise*.37,.72-rise*.56,'YXZ');
   if(stroke){
    const axis=c.body.worldToLocal(stroke.goal).sub(c.tool.position).normalize();
    const grip=new T.Quaternion().setFromUnitVectors(Y,axis);
    c.tool.quaternion.slerp(grip,stroke.blend)
   }
  }
 }
 function seatHeight(id){return ({little:.24,mouse:.212,soy:.112})[id]||0}
 function tableScene(){
  const table=solid(0xad7749),bar=solid(0x653c25);
  make(extras,new T.BoxGeometry(1.582,.082,1.234),table,0,.73,-1.092).receiveShadow=true;
  for(let x of [-.697,.697])for(let z of [-1.6,-.55])make(extras,new T.BoxGeometry(.077,.745,.077),bar,x,.372,z);
  make(extras,new T.BoxGeometry(1.52,.021,1.18),solid(k==='landlord'?0x195640:0xd8ab74),0,.777,-1.092);
 }
 function releaseRoot(group){
  if(!group)return;
  const all=new Set();group.traverse(o=>{
   if(o.isReflector)o.getRenderTarget().dispose();
   if(o.isSkinnedMesh)o.skeleton.dispose();
   if(o.isInstancedMesh)o.dispose();
   if(o.geometry)all.add(o.geometry);
   if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material]){
    all.add(m);for(const t of Object.values(m))if(t?.isTexture)all.add(t)
   }
  });
  for(const a of all)a.dispose();group.removeFromParent()
 }
 async function prepare(id,avatars,court=0){
  const tag=id+'|'+court+'|'+avatars.join('|');requestedTag=tag;
  if(ready&&tag===currentTag)return;
  const loadModel=window.CampusConfig?async n=>loader.parseAsync(await parent.CampusInline.model(n),''):n=>loader.loadAsync(n+'.glb');
  const files=await Promise.all([id==='full'||id==='volleyball'?'hoops':id==='pingpong'?'badminton':id,...avatars].map(n=>n?loadModel(n):null));
  if(tag!==requestedTag){files.forEach(q=>releaseRoot(q?.scene));return}
  ready=false;hideScene();releaseRoot(stadium);releaseRoot(extras);
  cast=[];traces=[];boardMap=null;frames=[];play=null;polish=null;sideView=id==='full';marker=null;shiftCue=null;
  k=id;groundId=court;extras=new T.Group();world.add(extras);
  const [x,y,z,r]=CampusGrounds.point(k,court)||sites[k],origin=V(x,y,z);
  equipment=isNet()?RallyEquipment({T,V,extras,k,tube,stroke,plain,solid,make,canvasTex,clip}):null;
  world.fog=k==='tennis'?new T.FogExp2(0xd6e9f3,.0062):null;
  cam.far=k==='tennis'?249:137;
  stadium=files[0].scene;
  // Clear the two occupied desk bays for the temporary match table.
  if(!isSport())for(const o of stadium.children)for(const child of o.children){
   if(!/排座|连排座|木桌工作站/.test(child.name))continue;
   const at=child.position.clone().sub(origin).applyAxisAngle(Y,r);
   if(Math.abs(at.x)<2.1&&Math.abs(at.z+.93)<1.31)child.visible=false
  }
  fixtureBatch(stadium);
  if(k==='badminton')netting(stadium,origin);
  if(equipment)equipment.net(stadium,origin);
  stadium.rotation.y=r;stadium.position.copy(origin).applyAxisAngle(Y,r).multiplyScalar(-1);
  world.add(stadium);
  const centre=k==='hoops'?5.3:k==='badminton'||k==='full'||isNet()?0:-1.2;
  Object.assign(sun.shadow.camera,{left:k==='full'?-19:-12,right:k==='full'?19:12,bottom:k==='full'?-17:-12,top:k==='full'?17:12});sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.set(0,0,centre);sun.position.set(-5,16,centre+7);
  sun.castShadow=isSport()&&!coarse;sun.intensity=k==='tennis'?1.708:isSport()?1.185:1.08;key.intensity=.67;
  boardKit=null;topView=false;
  if(isSport()){
   ball=equipment?equipment.sphere():k!=='badminton'?basketball():shuttle();
   mark=glow(extras,.32,.8);aid=new T.Group();extras.add(aid);
   ring(aid,.365,.038,0xfffaaf);ring(aid,.196,.064,0xffcf57);
   make(aid,new T.CircleGeometry(.35,32),plain(0xffc949,{transparent:true,opacity:.29,depthWrite:false}),0,.018,0).rotation.x=-pi/2;
   if(equipment){courtGuide();shuttleClock();traces=equipment.history();
    if(k==='pingpong')mark.scale.setScalar(.275)
   }else if(k!=='badminton'){scoreClock();polishedFloor()}else{courtGuide();shuttleClock()}
  }else {
   tableScene();
   if(k!=='landlord')boardKit=makeTableTop(T,extras,cam,canvas,canvasTex,k==='chess',solid,plain,make)
  }
  for(let i=0;i<avatars.length;i++)if(files[1+i])cast.push(rig(files[1+i],avatars[i],i));
  if(!isSport())for(const c of cast){
   const h=seatHeight(c.id),x=c.slot?1.235:-1.235;
   if(h>0)make(extras,new T.BoxGeometry(.77,h,.745),solid(0xb97b4e),x,h/2,-1.125)
  }
  ready=true;currentTag=tag;quality=1;serial=-1;tickNo=0;resize();cameraPose(null,1);
 }
 let requestedTag='',currentTag='';
 function resize(){
  if(!ready)return;
  const w=Math.max(2,innerWidth),h=Math.max(2,innerHeight);
  const ratio=Math.min(devicePixelRatio,coarse?1.48:1.49,Math.sqrt(2100000/(w*h)))*quality;
  render.setPixelRatio(ratio);render.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
  lastWidth=w;cameraPose(play,1)
 }
 function cameraPose(g,dt){
  const i=me(),dir=i===0?1:-1,wide=cam.aspect,portrait=wide<1,seat=g?.p?.[i],ballPos=g?.b;
  const narrow=clip((1.25-wide)/.78,0,1);
  if(k==='tennis'){
   const px=seat?.x||0,near=dir*(seat?.z||0),extra=clip(near-11.6,0,4.1);
   stand.set(px*.424,8.97+3.95*narrow+extra*.08,dir*(21.82+narrow*4.12+extra*.92));
   look.set(px*.235+(ballPos?.x||0)*.128,1.018,dir*(1.94+extra*.62));
   cam.fov=47+12*narrow
  }else if(k==='pingpong'){
   const px=seat?.x||0,near=dir*(seat?.z||0),extra=clip(near-2,0,1);
   stand.set(px*.364+dir*.855,2.595+.55*narrow,dir*(4.413+narrow*1.88+extra*.78));
   look.set(px*.198+(ballPos?.x||0)*.165,.936,dir*(.105+extra*.25));
   cam.fov=46+11*narrow
  }else if(k==='volleyball'){
   const u=g?.p?.[g.control[i]],px=u?.x||0,near=dir*(u?.z||0),extra=clip(near-8,0,3);
   stand.set(px*.179,9.05+narrow*2.688,dir*(16.18+narrow*1.15+extra*.51));
   look.set(px*.099+(ballPos?.x||0)*.088,1.244,dir*.416);
   cam.fov=53+narrow*14
  }else if(k==='badminton'){
   const px=seat?.x||0,near=dir*(seat?.z||0),extra=clip(near-4.8,0,2.4);
   const depth=12.19+narrow*3.82+extra*.94;
   stand.set(px*.31,6.35+narrow*3.77,dir*depth);
   look.set(px*.2+(ballPos?.x||0)*.145,.79,-dir*(.23+extra*-.22));
   cam.fov=50+narrow*14
  }else if(k==='full'){
   const actor=g?.p?.[g.control[i]],ownDir=g?(g.teams[i]?-g.dir:g.dir):1;
   const bx=ballPos?.x||0,bz=ballPos?.z||0,px=actor?.x||0,pz=actor?.z||0;
   const speedFocus=clip((ballPos?.vz||0)*.088,-1.34,1.34);
   const midZ=clip(bz*.68+pz*.26+speedFocus,-9,9),midX=clip(bx*.44+px*.21,-3.14,3.14);
   if(sideView==='wide'){
    stand.set(-23.6-6.6*narrow,12.44,0);
    look.set(-1.68,.77,0);cam.fov=42
   }else if(sideView){
    const far=clip((Math.abs(pz-bz)-7)/14,0,1),center=mix(midZ,(pz+bz)*.5,far);
    stand.set(-18.9-narrow*(3.42+8.2*far),10.2+narrow*2.3,center*(.72+far*.28));
    look.set(midX*.58,.73,center*(.91+far*.09));cam.fov=43.6+16*narrow
   }else{
    const back=Math.min(bz*ownDir,pz*ownDir),front=Math.max(bz*ownDir,pz*ownDir);
    const depth=clip(back-13.58-narrow*2,-17.73,-4.1);
    const height=9.67+narrow*2.98;
    const nearX=bz*ownDir>pz*ownDir?px:bx,farX=nearX===px?bx:px;
    const retreat=clip((front-back)/16,0,1);
    const pivot=clip(mix(midX,nearX*.62+farX*.16,retreat),-4.65,4.65);
    const zmin=back-depth,zmax=Math.max(front-depth,Math.min(12.42-depth,zmin+13.8));
    const pitch=Math.atan2(height,zmin)*.55+Math.atan2(height-3.3,zmax)*.45;
    stand.set(pivot,height,ownDir*depth);
    look.set(mix(midX*.46,(nearX+farX)*.5,narrow),1,ownDir*(depth+(height-1)/Math.tan(pitch)));
    cam.fov=47+15*narrow
   }
  }else if(k==='hoops'){
   const px=seat?.x||0,ox=g?.p?.[1-i]?.x||0;
   const mean=.445*(Math.min(0,px,ox)+Math.max(0,px,ox))+.091*px;
   const spread=clip((Math.abs(px-ox)-3.4)/10.5,0,1);
   const near=Math.max(seat?.z||0,g?.p?.[1-i].z||0,ballPos?.z||0),extra=clip((near-7)*.95,0,5.6);
   stand.set(mean*1.08,6.86+2.66*narrow+spread*(.75+1.4*narrow),15.8+extra+2.37*narrow+spread*(1.23+2.67*narrow));
   look.set(mean*.77,.87+spread*.12,3.64+extra*.65);
   cam.fov=51+16*narrow;
   if(sideView){
    const depth=clip(((g?.p?.[0].z??6)+(g?.p?.[1].z??6))*.34,1.85,7.36);
    stand.set(-19.8-3.4*narrow,6.3+3.2*narrow,depth+1.3);
    look.set((px+ox)*.138,1.61,depth);cam.fov=38.25+30*narrow
   }
  }else{
   if(topView){
    stand.set(0,2.117,-.132);
    look.set(0,.814,-1.005);
    cam.fov=360/pi*Math.atan(Math.max(.434,.452/wide));
   }else{
   stand.set(0,1.52,.726+narrow*.51);
   look.set(0,.89,-2.05);
   cam.fov=56+15*narrow
   }
  }
  const t=dt>=.92||!tickNo?1:1-Math.exp(-dt*7);
  cam.position.lerp(stand,t);
  // Portrait cameras retreat behind a wall or a roof truss at the end bays.
  // Slice the empty volume between lens and back line, keeping the players,
  // rackets, return path and the playing surface in front of the near plane.
  cam.near=k==='pingpong'?Math.max(.045,Math.abs(cam.position.z)-3.57):
   k==='badminton'?Math.max(.045,Math.abs(cam.position.z)-8.55):.045;
  aim.lerp(look,t);cam.lookAt(aim);cam.updateMatrixWorld();
  if(isSport()&&g?.p){
   let need=Math.tan(cam.fov*pi/360);
   const project=(x,y,z,r,top,bottom)=>{
    qV.set(x,y,z).applyMatrix4(cam.matrixWorldInverse);
    const d=Math.max(1.5,-qV.z);
    need=Math.max(need,(Math.abs(qV.x)+r)/(wide*d*.91),qV.y/(top*d),-qV.y/(bottom*d))
   };
   for(const p of g.p){
    if(k==='full'&&sideView!=='wide'&&p.i!==g.control[i]&&p.i!==g.holder&&Math.abs(p.z-g.b.z)>9.84)continue;
    project(p.x,0,p.z,.535,.71,k==='full'&&(p.i===g.control[i]||p.i===g.holder)&&sideView!=='wide'?(wide<.89?.55:!sideView?.566:.656):k==='volleyball'?(wide<.72?.39:.626):k==='pingpong'?(wide<.72?.55:.675):k==='tennis'?(wide<.72?.542:.702):wide<.89?.71:.812);
    project(p.x,p.up+p.h+.18,p.z,.55,.68,.86)
   }
   if(k==='tennis'||k==='volleyball'||k==='pingpong'){
    const table=k==='pingpong';
    project(0,table?1.74:k==='volleyball'?4.38:4.5,0,table?.08:.12,.75,.85);
    project(g.b.x,g.b.y,g.b.z,table?.03:.155,.645,k==='volleyball'?.737:.8)
   }else if(k==='full'){
    project(g.b.x,g.b.y,g.b.z,.26,.649,.738);
    if(sideView==='wide')for(const s of [-1,1])for(const u of [-1,1])project(7.55*u,.1,s*14.16,.15,.73,.7);
    for(const s of [-1,1])if(sideView==='wide'||s*g.b.z>1.78){project(0,3.42,12.425*s,.62,.648,.735);project(0,3.01,12.425*s,.33,.65,.738)}
   }else if(k==='hoops'){
    project(.0,3.32,0,.59,.625,.85);
    project(g.b.x,g.b.y,g.b.z,.19,.66,.83)
   }else{
    project(0,4.98,0,.1,.704,.86);
    if(g.phase==='live')project(g.b.x,g.b.y,g.b.z,.13,.665,.89)
   }
   const aperture=360/pi*Math.atan(need);
   rangeFit=dt>=.92||!tickNo?aperture:Math.max(aperture-1.28,mix(rangeFit,aperture,1-Math.exp(-dt*(rangeFit<aperture?11:3.75))));
   cam.fov=clip(rangeFit,40,k==='full'&&wide<.79?128:111)
  }
  cam.updateProjectionMatrix()
 }
 const aim=V(),qV=V();
 function push(g,atDelay,frozen){
  if(!ready||!g||g.kind!==k)return;
  const now=performance.now();play=g;held=frozen;delay=atDelay;
  if(!isSport())return;
  if(serial!==g.serial||held||atDelay>0||frames.length&&now-frames.at(-1).ts>280){
   frames=[];serial=g.serial;for(let c of cast){c.rot=null;c.reach=null}for(const t of traces)t.visible=false;
   tickNo=0
  }
  frames.push({ts:now,g});if(frames.length>9)frames.shift();
 }
 function sample(t){
  if(held||delay>0||frames.length<2)return play;
  const target=t-57;
  while(frames.length>2&&frames[1].ts<target)frames.shift();
  const a=frames[0],b=frames[1];
  const f=clip((target-a.ts)/Math.max(1,b.ts-a.ts),0,1);
  if(a.g.phase==='point'||a.g.phase!==b.g.phase)return b.g;
  const interp=(p,q)=>{
   const o={...q};
   for(const s of ['x','z','y','up','anim'])if(typeof p[s]==='number'&&typeof q[s]==='number')o[s]=mix(p[s],q[s],f);
   return o
  };
  return {...b.g,p:b.g.p.map((p,i)=>interp(a.g.p[i],p)),b:interp(a.g.b,b.g.b)}
 }
 function draw(t,dt){
  if(!ready||!play)return;
  const g=isSport()?sample(t):play;cameraPose(g,dt);
  for(const c of cast){
   const s=c.slot===0?-1:1;
   const p=isSport()?g.p[c.slot]:{x:s*1.235,z:-1.125,up:seatHeight(c.id),vx:0,vz:0,yaw:-s*.705,charge:-1,anim:0};
   animate(c,p,held?0:dt,g)
  }
  if(k==='full'||k==='volleyball')spaceLabels(g);
  if(isSport()){
   const b=g.b;
   mark.position.set(b.x,.032,b.z);mark.material.opacity=clip(.99-b.y*.104,.27,.82);
   mark.scale.setScalar(.67+b.y*.16);
   ball.position.set(b.x,b.y,b.z);
   if(equipment){
    shuttleScore(g);
    const tt=k==='pingpong',vb=k==='volleyball',speeding=g.phase==='live',floor=tt?.76:0;
    const dist=cam.position.distanceTo(ball.position),scale=tt?clip(dist*.375,1.14,1.88):vb?clip(dist*.082,1.07,1.56):clip(dist*.145,1.12,3.91);
    ball.scale.setScalar(scale*(coarse?1.28:1));ball.rotation.z+=dt*(b.vx||.5);ball.rotation.x+=dt*(b.vz||1)*(vb?.98:tt?3.346:1.34);
    const high=tt&&Math.abs(b.x)<.764&&Math.abs(b.z)<1.38;
    mark.position.y=high?.778:.029;mark.scale.setScalar(tt?.25:vb?.762:.515);
    aid.visible=!!g.fly;
    if(g.fly){
     aid.position.set(g.fly.x,floor+.023,g.fly.z);
     aid.scale.setScalar((tt?.255:vb?1.03:1.14)*(.94+.115*Math.sin(g.t*8)));
     const j=me(),a=g.p[g.control[j]],here=g.guide,on=!!here&&g.turn===j&&guideOn&&!g.end,good=on&&here.soon;
     pulse.visible=on;pulse.material.color.setHex(good?0x85ffbf:0xffdd79);
     pulse.geometry.setDrawRange(0,Math.ceil(clip(g.fly.left/(tt?.64:1.42),.055,1)*64)*6);
     for(const o of aid.children.slice(0,3))o.material.color.setHex(good?0x8effb6:0xffcc54);
     routeArrow.visible=false;
     if(on){
      const dx=here.x-a.x,dz=here.z-a.z,d=Math.hypot(dx,dz);
      if(d>(tt?.26:.84)&&!good){
       const q=tt?.668:1;
       routeArrow.position.set(a.x+dx/d*q*.902,.058,a.z+dz/d*q*.902);routeArrow.rotation.y=Math.atan2(dx,dz);
       routeArrow.scale.setScalar(q);routeArrow.visible=true
      }
     }
    }else routeArrow.visible=false;
    traces.forEach((v,j)=>{
     const gap=(j+1)*(tt?.009:.0087);v.visible=speeding&&g.liveTime>gap;
     v.position.copy(ball.position).addScaledVector(qV.set(b.vx,b.vy,b.vz),-gap);
     v.position.y-=4.905*gap*gap;v.scale.setScalar(ball.scale.x)
    })
   }else if(k==='badminton'){
    const speeding=g.phase==='live';
    if(speeding)ball.quaternion.setFromUnitVectors(Y,qV.set(b.vx,b.vy,b.vz).normalize());
    const distance=cam.position.distanceTo(ball.position);
    ball.scale.setScalar(clip(distance*.114,1.03,2.66)*(coarse?1.26:1));
    aid.visible=!!g.fly;showGuide(g);shuttleScore(g);
    if(g.fly){aid.position.set(g.fly.x,.007,g.fly.z);aid.scale.setScalar(.97+.13*Math.sin(g.t*9))}
    traces.forEach((v,j)=>{
     v.visible=speeding;v.position.copy(ball.position).addScaledVector(qV.set(b.vx,b.vy,b.vz),-.012*(j+1));
     v.position.y-=5.1*(.012*j)**2;v.scale.setScalar(ball.scale.x*.76)
    })
   }else{
    if(k==='full')ball.scale.setScalar(clip(cam.position.distanceTo(ball.position)*.057,1,1.61));
     ball.rotation.z+=dt*(b.vx||2.1);ball.rotation.x-=dt*(b.vz||2.63);
    aid.visible=g.phase==='free';if(aid.visible)aid.position.set(b.x,.011,b.z);
    scoreboard(g)
   }
  }
  if(polish)polish.visible=quality>=.82;
  render.render(world,cam);tickNo++
 }
 function frame(t){
  if(!visible)return;
  raf=requestAnimationFrame(frame);if(document.hidden)return;
  if(!isSport()&&t-t0<68)return;
  const dt=clip((t-t0)/1000,.001,.12);t0=t;
  if(innerWidth!==lastWidth)resize();
  if(isSport()&&play&&!held&&tickNo>5){
   fps=mix(fps,1/dt,.07);if(fps<33)slow++;else slow=Math.max(0,slow-1);
   if(slow>=23&&quality>.64){quality*=.82;slow=0;resize()}
  }
  draw(t,dt)
 }
 function show(){
  if(!ready)return;
  cancelAnimationFrame(raf);visible=true;canvas.hidden=false;t0=performance.now();tickNo=0;serial=-1;frames=[];fps=60;slow=0;
  resize();raf=requestAnimationFrame(frame)
 }
 function hideScene(){visible=false;cancelAnimationFrame(raf);frames=[];play=null}
 function switchBoard(on){topView=!!(boardKit&&on);if(boardKit)boardKit.group.visible=topView;cameraPose(play,1)}
 return {guide(on){guideOn=on},side(on){sideView=on;rangeFit=0;tickNo=0},switchBoard,table:(...a)=>boardKit?.update(...a),tile:e=>boardKit?.hit(e)??-1,prepare,show,hide:hideScene,push,resize,ready:()=>ready,get view(){return {cam,world,cast,ball,render,stadium,fps,tickNo,quality}}}
}


/* Physical classroom board. The same unoccupied grid drawing is used as a
   diffuse texture and for hit-testing. Disks and stones are independent meshes. */
function makeTableTop(T,parent,cam,canvas,canvasTex,chess,solid,plain,make){
 const group=new T.Group();parent.add(group);group.visible=false;
 const pi=Math.PI,W=chess?1.018:1.081,D=chess?1.127:1.081,Y=.842;
 group.position.set(0,Y,-1.092);
 const ray=new T.Raycaster(),pointer=new T.Vector2();
 const slab=solid(0x9e5f2f),ink=solid(0x4b2a1c),gold=solid(0xc38b4b),deck=solid(0xffffff,{roughness:.89});
 make(group,new T.BoxGeometry(W+.015,.04,D+.015),slab,0,-.025,0);
 make(group,new T.BoxGeometry(W+.009,.012,D+.009),ink,0,-.047,0);
 const plane=make(group,new T.PlaneGeometry(W,D),deck);
 plane.rotation.x=-pi/2;plane.receiveShadow=true;
 for(const s of [-1,1]){
  make(group,new T.BoxGeometry(.009,.009,D+.013),gold,s*(W+.006)/2,-.003,0);
  make(group,new T.BoxGeometry(W+.013,.009,.009),gold,0,-.003,s*(D+.006)/2);
 }
 const radius=chess?.0477:.0311;
 const cyl=new T.CylinderGeometry(radius,radius,.0235,32);
 const top=new T.CircleGeometry(radius-.0011,40),rim=new T.TorusGeometry(radius-.001,.002,6,32);
 const oval=new T.SphereGeometry(1,18,13),foot=new T.CircleGeometry(radius+.001,26);
 const porcelain=solid(0xfffaf2,{roughness:.326}),obsidian=solid(0x171d22,{roughness:.352});
 const shade=plain(0x492207,{transparent:true,opacity:.372,depthWrite:false});
 const labels=new Map(),pool=[],targets=[];
 const paintRing=(color,w=.004,r=radius+.005)=>new T.Mesh(new T.RingGeometry(r-w,r,36),plain(color,{transparent:true,depthWrite:false,side:T.DoubleSide}));
 const ring=(color,w,r)=>{const s=paintRing(color,w,r);s.rotation.x=-pi/2;group.add(s);return s};
 const last=ring(0xe74e24,.004,chess?.052:.013);
 const selected=ring(0x118059,.006,.0536);
 const over=ring(0x197e68,.003,radius*.81);
 const source=ring(0xca5f32,.007,.018);
 const red=ring(0xd32211,.006,.053);
 const line=make(group,new T.BoxGeometry(1,.004,.009),plain(0xe95b27));line.visible=false;
 const size=chess?[1002,1110,69,108,9,10]:[1030,1030,53,66,15,15];
 const [w,h,pad,a,C,H]=size;
 let inverted=false,done=false,prevGrid=null;
 const u=x=>(x/w-.5)*W;
 const v=y=>(y/h-.5)*D;
 const at=(node,i,y0)=>{
  if(i==null||i<0){node.visible=false;return}
  node.visible=true;
  const t=inverted?89-i:i;
  node.position.set(u(pad+(t%C)*a),y0,v(pad+Math.floor(t/C)*a))
 };
 function stamp(val){
  if(labels.has(val))return labels.get(val);
  const symbol=(val>0?'帅仕相马车炮兵':'将士象马车炮卒')[Math.abs(val)-1];
  const map=canvasTex(256,256,(c,w,h)=>{
   const hue=val>0?'#a12117':'#192f35';
   const fill=c.createLinearGradient(0,0,w,h);fill.addColorStop(0,'#ffe5a8');fill.addColorStop(.57,'#ffe4af');fill.addColorStop(1,'#e6b567');
   c.fillStyle=fill;c.fillRect(0,0,w,h);
   c.strokeStyle=hue;
   for(const r of [112,102]){c.beginPath();c.arc(128,128,r,0,pi*2);c.lineWidth=r===112?6:3;c.stroke()}
   c.textAlign='center';c.textBaseline='middle';c.font='bold 160px KaiTi, STKaiti, SimSun, serif';c.fillStyle='#fff5d7';c.fillText(symbol,129,139);
   c.fillStyle=hue;c.fillText(symbol,128,135)
  });
  const m=solid(0xffffff,{map});labels.set(val,m);return m
 }
 function puck(i,val){
  let o=pool[i];
  if(!o){
   o=new T.Group();group.add(o);pool[i]=o;
   const shadow=make(o,foot,shade,.003,.001,.004);shadow.rotation.x=-pi/2;
   if(chess){
    const disk=make(o,cyl,gold,0,.013,0);disk.receiveShadow=true;
    make(o,rim,slab,0,.0235,0).rotation.x=-pi/2;
    o.face=make(o,top,stamp(val),0,.0252,0);o.face.rotation.x=-pi/2
   }else{
    o.face=make(o,oval,obsidian,0,.01,0);o.face.scale.set(radius,.014,radius);
    o.face.receiveShadow=true
   }
  }
  o.face.material=chess?stamp(val):val===1?obsidian:porcelain;
  return o
 }
 function update(g,bg,reversed,pick,reachable,hover){
  if(!g?.board)return;
  if(!deck.map||prevGrid!==bg){
   deck.map?.dispose();
   deck.map=new T.CanvasTexture(bg);deck.map.colorSpace=T.SRGBColorSpace;deck.map.anisotropy=8;deck.needsUpdate=true;prevGrid=bg
  }
  inverted=reversed;
  let index=0;
  for(const [i,val] of g.board.entries())if(val)at(puck(index++,val),i,i===pick?.013:0);
  for(;index<pool.length;index++)pool[index].visible=false;
  for(let i=0;i<Math.max(reachable.length,targets.length);i++){
   if(!targets[i])targets[i]=[ring(0x116754,.0126,.016),ring(0xf84824,.006,.053)];
   const n=reachable[i];
   at(targets[i][0],g.board[n]?null:n,.0017);at(targets[i][1],g.board[n]?n:null,.026)
  }
  at(last,chess?g.last?.[1]:g.last,chess?.003:.026);
  at(source,chess?g.last?.[0]:null,.003);
  at(selected,pick,.004);
  at(over,hover>=0&&!g.board[hover]?hover:null,.002);
  at(red,chess&&g.check?g.board.indexOf(CampusRules.side(g)):null,.006);
  if(g.line){
   const A=new T.Object3D(),B=new T.Object3D();at(A,g.line[0],.029);at(B,g.line.at(-1),.029);
   line.visible=true;line.position.lerpVectors(A.position,B.position,.5);
   line.scale.x=A.position.distanceTo(B.position);
   line.rotation.y=-Math.atan2(B.position.z-A.position.z,B.position.x-A.position.x)
  }else line.visible=false
 }
 function hit(e){
  if(!group.visible)return -1;
  const r=canvas.getBoundingClientRect();
  pointer.set((e.clientX-r.left)/r.width*2-1,1-2*(e.clientY-r.top)/r.height);
  ray.setFromCamera(pointer,cam);group.updateMatrixWorld(true);
  const pick=ray.intersectObject(plane,false)[0];if(!pick)return -1;
  const x=Math.round((pick.uv.x*w-pad)/a),y=Math.round(((1-pick.uv.y)*h-pad)/a);
  if(x<0||x>=C||y<0||y>=H)return -1;
  return inverted?89-(x+y*C):x+y*C
 }
 return {group,update,hit}
}

