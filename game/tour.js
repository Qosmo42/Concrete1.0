(async()=>{
const T=THREE,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),S=.96702422;
const fromGrid=(x,y,h=0)=>V((x-920)*S,h,(y-625)*S);
const toGrid=p=>[p.x/S+920,p.z/S+625];
const stage=$('stage'),scene=new T.Scene(),camera=new T.PerspectiveCamera(33,innerWidth/innerHeight,.1,5200);
const render=new T.WebGLRenderer({canvas:stage,alpha:true,stencil:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
render.setSize(innerWidth,innerHeight);render.setPixelRatio(Math.min(devicePixelRatio,1.45));
const ctrl=new OrbitControls(camera,stage);
ctrl.maxPolarAngle=Math.PI*.49;ctrl.minDistance=7;ctrl.maxDistance=6200;ctrl.zoomToCursor=true;ctrl.screenSpacePanning=false;
const env=landscapeLight(T,scene,camera,render,Reflector);
const drawWorld=contactRendering(T,render,scene,camera);
let dirty=true,moving=null,walk=false,current='全校',labels=false,quality='auto',noticeTimer,showMap=true;
let pos=V(),yaw=0,pitch=.015,feet=0,eye=1.65,travel=0,loaded=false;
let third=true,boom=5.54,cameraRange=5.54,orbitPitch=-.142,steady=0,animationClock=0;
const labelsList=[],keys=new Set(),objects=[],byName=new Map(),ray=new T.Raycaster();
const input={x:0,z:0};
let touchRun=false,lastGroundView=null;
const lifts=new Set();let preFlightPitch=-.142,preFlightFirst=.015;
const fingers=new Map();
function pinchSpan(){let [[,a],[,b]]=fingers;return Math.hypot(a.x-b.x,a.y-b.y)}
function emptyFingers(){fingers.clear();drag=null}
function sprintLabel(){
 $('sprint').setAttribute('aria-pressed',String(touchRun));
 $('sprint').querySelector('span').textContent=flight.active?(touchRun?'减速':'加速'):(touchRun?'步行':'跑步');
 $('sprint').title=flight.active?'开关飞行加速':'开关跑步';
}
$('sprint').onclick=()=>{touchRun=!touchRun;sprintLabel()};
const next=()=>new Promise(r=>requestAnimationFrame(r));
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const coarse=matchMedia('(pointer:coarse)').matches;
const Q=()=>quality==='auto'?(innerWidth<750?'low':'high'):quality;
const decoder=new TextDecoder('utf-8');
function toast(text,ms=2500){clearTimeout(noticeTimer);$('notice').textContent=text;$('notice').hidden=false;noticeTimer=setTimeout(()=>$('notice').hidden=true,ms)}
const loader=new GLTFLoader();
async function unpack(data){
 const b=atob(data),arr=new Uint8Array(b.length);
 for(let i=0;i<b.length;i++)arr[i]=b.charCodeAt(i);
 return new Response(new Blob([arr]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function glb(b){return new Promise((ok,bad)=>loader.parse(b,'',ok,bad))}
progress('正在加载步行地面与碰撞数据',15);await next();
const nav=navigationModel(JSON.parse(decoder.decode(await unpack('__NAV__'))));
const flight=createFlight(nav,await unpack('__AIRSPACE__'),toast);
const chart=JSON.parse(decoder.decode(await unpack('__CHART__')));
progress('正在构建校园、室内空间与材质',32);await next();
const model=await glb(await unpack('__GLB__'));scene.add(model.scene);
__CAMPUS_INLINE__
const details=model.parser.json.nodes;
model.scene.children.forEach((o,i)=>{
 const original=details[i],name=original.name;
 o.name=name;o.userData=Object.assign(o.userData,original.extras);
 o.traverse(s=>{
  if(!s.isMesh)return;
  s.receiveShadow=true;s.castShadow=!s.material.transparent;
  if(s.material.name==='教学楼节能玻璃')teachingGlass(s.material);
  if(s.material.transparent){s.material.depthWrite=false;s.material.forceSinglePass=true}
  s.geometry.computeBoundingBox();s.geometry.computeBoundingSphere();
  s.userData.node=name;
  if(!s.geometry.attributes.normal)s.geometry.computeVertexNormals();
  if(!s.geometry.attributes.tangent&&s.userData.treeType===undefined)s.material.flatShading=true;
  for(const t of [s.material.map,s.material.normalMap])if(t)t.anisotropy=Math.min(6,render.capabilities.getMaxAnisotropy());
  s.frustumCulled=true;
 });
 const box=new T.Box3().setFromObject(o);
 o.userData.bounds=box;o.userData.center=box.getCenter(V());o.userData.size=box.getSize(V());
 objects.push(o);byName.set(name,o);
});
const updateTrees=createForest(T,byName.get('树木与绿篱'),render);
progress('正在准备远景山体和光照',64);await next();
const hills=(await glb(await unpack('__HILLS__'))).scene;scene.add(hills);
hills.traverse(o=>{if(o.isMesh){o.material.flatShading=false;o.material.side=T.DoubleSide;o.castShadow=false;o.receiveShadow=false}});
progress('正在准备五个角色和动作',76);await next();
const party=await createParty(T,scene,glb,unpack,nav,env);
const mapCan=$('map'),ctx=mapCan.getContext('2d'),mback=document.createElement('canvas');
const mw=mapCan.width,mh=mapCan.height;mback.width=mw;mback.height=mh;
const X=x=>(x-100)*mw/1530,Z=z=>(z-133)*mh/968;
const planGround=document.createElement("canvas");planGround.width=mw;planGround.height=mh;
function prepareMap(){
 const c=mback.getContext('2d');
 c.fillStyle='#e1eae5';c.fillRect(0,0,mw,mh);c.lineJoin='round';c.lineCap='round';
 function line(p){c.beginPath();p.forEach(([x,z],j)=>j===0?c.moveTo(X(x),Z(z)):c.lineTo(X(x),Z(z)))}
 line(chart.border);c.closePath();c.fillStyle='#b1c79e';c.fill();c.strokeStyle='#8ba47e';c.lineWidth=3;c.stroke();
 for(let [p,w,main] of chart.streets){line(p);c.lineWidth=w*.82;c.strokeStyle=main?'#f4f3e8':'#e4e9d8';c.stroke()}
 for(const [name,[layer,parts]]of Object.entries(chart.footprints)){
  for(const poly of parts){
   line(poly);c.closePath();c.fillStyle=name==='静心池'?'#479895':layer==='住宿'?'#79918e':layer==='体育'?'#588c71':name==='图书馆'?'#477774':'#c08663';c.fill();c.strokeStyle='#fff9';c.lineWidth=1;c.stroke();
  }
 }
 for(const [x,z,w,h] of [[1414,407,64,93],[391,568,34,71]]){
  c.beginPath();c.ellipse(X(x),Z(z),w*.76,h*.76,0,0,Math.PI*2);c.lineWidth=6;c.strokeStyle='#c5765d';c.stroke();
 }
 planGround.getContext('2d').drawImage(mback,0,0);
 c.font='bold 26px Microsoft YaHei';c.textAlign='center';c.fillStyle='#274844';c.fillText('N',56,43);
 c.beginPath();c.moveTo(56,52);c.lineTo(69,85);c.lineTo(56,78);c.lineTo(43,85);c.closePath();c.fill();
 c.strokeStyle='#1c393d';c.lineWidth=5;c.beginPath();c.moveTo(49,672);c.lineTo(49,683);c.lineTo(128,683);c.lineTo(128,672);c.stroke();
 c.font='22px Arial';c.fillText('100 m',89,655);
}
prepareMap();
function updateMap(){
 if(!showMap&&$('smallmap').hidden)return;
 ctx.drawImage(mback,0,0);
 const [gx,gz]=toGrid(walk?pos:ctrl.target),x=X(gx),y=Z(gz);
 if($('smallmap').classList.contains('expand')){
  ctx.font='bold 20px Microsoft YaHei';ctx.textAlign='center';ctx.lineWidth=5;ctx.strokeStyle='#fffff6ee';ctx.fillStyle='#244043';
  for(const [a,b,n] of [[918,582,'图书馆'],[918,1013,'南门'],[918,808,'静心池'],[1414,407,'民康体育场'],[610,380,'聚英居'],[961,315,'集英居'],[388,569,'民美体育场'],[1277,1005,'大学生活动中心'],[1526,571,'东门'],[1097,443,'留香食府'],[615,532,'清香食府'],[751,322,'馨香食府'],[362,331,'23 号公寓'],[785,796,'穷理楼'],[1046,799,'致真楼'],[1273,824,'致善楼'],[1105,687,'博雅楼']]){
   ctx.strokeText(n,X(a),Z(b));ctx.fillText(n,X(a),Z(b));
  }
 }
 let d=camera.getWorldDirection(V()),az=Math.atan2(d.x,-d.z);
 if(d.z*d.z+d.x*d.x<.00001)az=0;
 $('bearing').style.transform='rotate('+-az+'rad)';
 ctx.save();ctx.translate(x,y);ctx.rotate(az);
 const radius=$('smallmap').classList.contains('expand')?12:23;
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,radius+7,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#bc542f';ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();
 ctx.beginPath();ctx.moveTo(-radius*.78,-radius*.74);ctx.lineTo(0,-radius*2.08);ctx.lineTo(radius*.78,-radius*.74);ctx.closePath();ctx.fill();
 ctx.restore();club.drawMapPeer(ctx);
}
function expandMap(){const b=$('smallmap');b.hidden=false;b.classList.toggle('expand');dirty=true}
$('expand').onclick=expandMap;
mapCan.onclick=e=>{
 const r=mapCan.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*1530+100,z=(e.clientY-r.top)/r.height*968+133;
 const p=fromGrid(x,z);
 if(walk){
  const near=nav.nearest(p.x,p.z,58);
  if(near){setPlayer(near,yaw,.01);$('smallmap').classList.remove('expand');updateCurrent('地图定位')}
  else toast('这里没有可站立的地面，请点选道路或广场。');
 }else{
  ctrl.target.copy(p);camera.position.copy(p).add(V(52,214,183));ctrl.update();moving=null;updateCurrent('地图定位');$('smallmap').classList.remove('expand');
 }
 dirty=true;
};
const A=-1.93404844;
const views={
 '全校':[[-23,0,72],[395,1395,1450]],
 '俯视':[[-57,0,-4],[0,1940,.01]],
 '中轴':[[A,8,108],[0,331,719]],
 '南门':[[A,6.9,350],[0,22,132]],
 '静心池':[[A,15,112],[0,70,232]],
 '图书馆':[[A,22,-26],[98,68,235]],
 '教学区':[[-60,3,117],[-313,333,480]],
 '生活区':[[-118,9,-237],[199,317,519]],
 '体育场':[[479,9,-210],[-165,202,248]],
 '东门':[[606,5.6,-61],[77,6,1]]
};
const guide=visitorGuide(nav,chart),routes=guide.routes;
for(const [n,o] of byName.entries()){
 const s=o.userData.size;
 if(o.userData.layer==='室内'||Math.max(s.x,s.z)>310&&n!=='室外球场'||['道路','绿化'].includes(o.userData.layer))continue;
 if(o.userData.layer==='配套'&&!guide.special[n]&&!chart.entrances[n])continue;
 if(['中轴花园','活动中心前场','停车区与车位标线','静心池石凳与浅水带','路灯基脚与饰件'].includes(n))continue;
 o.userData.selectable=true;
}
__INTERIOR__
for(let layer of ['建筑','体育','生活','住宿','场地','配套']){
 const group=document.createElement('optgroup');group.label=layer;
 const ls=objects.filter(o=>o.userData.layer===layer&&o.userData.selectable);
 if(layer==='住宿')ls.sort((a,b)=>Number(a.name.match(/[0-9]+/)?.[0]||80)-Number(b.name.match(/[0-9]+/)?.[0]||80));
 for(let o of ls)group.appendChild(new Option(o.name,o.name));
 if(ls.length)$('find').appendChild(group)
}
__ATLAS__
__CLUB_JS__
function tag(name,text,anchor,rank){
 let o=byName.get(name);if(!o)return;
 let pt=o.userData.center.clone();pt.y=o.userData.bounds.max.y+4;
 const e=document.createElement('span');e.className='tag';e.textContent=text||name;e.hidden=true;$('tags').appendChild(e);
 labelsList.push({o,e,pt:anchor?V(...anchor):pt,rank});
}
tag('图书馆','图书馆',[A,65,-55],0);tag('南门',null,[A,18.5,361],0);
for(const n of ['民康体育场','民美体育场','静心池','东门','大学生活动中心'])tag(n,null,null,0);
for(const [n,d] of [['聚英居 · 20号楼','聚英居'],['集英居 · 9号楼','集英居'],['栖英居 · 6号楼','栖英居'],['惠英居 · 16号楼','惠英居']])tag(n,d,null,0);
for(const o of objects)if(o.userData.selectable&&!labelsList.some(t=>t.o===o))tag(o.name,null,null,o.name.includes('居 · ')?2:1);
function drawTags(){
 const seen=[];
 for(let {o,e,pt,rank}of labelsList){
  e.hidden=true;if(!labels||!o.visible)continue;
  let dst=pt.distanceTo(camera.position);if(rank===2&&dst>545||walk&&dst>218)continue;
  let p=pt.clone().project(camera),x=(p.x+1)*.5*innerWidth,y=(1-p.y)*.5*innerHeight,w=15+e.textContent.length*6.1;
  if(p.z>1||p.z< -1||x<w||x>innerWidth-w||y<108||y>innerHeight-100||x<275&&y>innerHeight-240||!$('focus').hidden&&x<320&&y<251||seen.some(([a,b,c])=>Math.abs(x-a)<w+c+9&&Math.abs(y-b)<36))continue;
  seen.push([x,y,w]);e.hidden=false;e.style.left=x+'px';e.style.top=y+'px';
 }
}
function updateCurrent(n){current=n;$('location').textContent=n;for(const b of $('dock').children)b.classList.toggle('active',n===b.textContent)}
function navButtons(){
 $('dock').replaceChildren();
 for(let nm of Object.keys(walk?routes:views)){
  const b=document.createElement('button');b.textContent=nm;
  b.onclick=()=>{if(walk)jump(nm);else go(nm)};
  $('dock').appendChild(b);
 }
}
function fly(t,p,instant=false){
 if(instant){moving=null;ctrl.target.copy(t);camera.position.copy(p);ctrl.update();dirty=true}
 else moving={a:ctrl.target.clone(),b:t,c:camera.position.clone(),d:p,time:performance.now()}
}
function go(name,instant=false){
 if(walk)toggleWalk(false);
 if(!views[name])return;
 $('find').value='';$('focus').hidden=true;updateCurrent(name);
 camera.fov=33;
 const [pt,dir]=views[name],t=V(...pt),d=V(...dir);
 d.multiplyScalar(Math.max(1,(name==='全校'?1.52:name==='俯视'?1.4:name==='南门'?1.55:1.13)/camera.aspect));
 fly(t,t.clone().add(d),instant);
}
function focus(name){
 if(roomChoices.has(name)){enterRoom(name);return}
 if(!byName.has(name))return;
 const o=byName.get(name),p=o.userData.center,s=o.userData.size;
 if(walk){
  const alias=name==='民康体育场'?'体育场':name==='大学生活动中心'?'活动中心':name;
  const d=guide.destination(name);
  if(routes[alias])jump(alias);
  else if(d){setPlayer(d.at,d.yaw,d.pitch);if(third){orbitPitch=.068;updateCamera()}}
  else{
   const attempts=[[0,1.08],[.87,.92],[-.79,.83],[-1,0],[1,0],[0,-1]];
   for(const [x,z] of attempts){
    let a=p.x+x*(s.x*.5+13),d=p.z+z*(s.z*.5+14);
    let near=nav.nearest(a,d,19);
    if(!near)continue;
    setPlayer(near,Math.atan2(p.x-near[0],near[2]-p.z),.21);break;
   }
  }
 }else if(views[name])go(name);
 else if(name==='民康体育场')go('体育场');
 else{
  const dist=Math.max(s.x*1.51/camera.aspect,s.z*1.35,s.y*2.22,59)*1.43;
  fly(p,p.clone().add(V(.39,.68,.86).multiplyScalar(dist)));
 }
 updateCurrent(name);$('find').value=name;
 const f=$('focus');f.hidden=false;f.querySelector('h2').textContent=name;f.querySelector('div').textContent=o.userData.note||'按顶视影像定位。窗户、檐口和层高均按可见照片近似复原。';
}
function updateCamera(dt=0){
 camera.rotation.order='YXZ';
 if(third&&walk){
  const air=flight.airborne;
  const origin=V(pos.x,feet+(air?1.14:party.team?1.28:party.primary.H*.783),pos.z);
  const dir=V(-Math.sin(yaw)*Math.cos(orbitPitch),-Math.sin(orbitPitch),Math.cos(yaw)*Math.cos(orbitPitch));
  const desired=clip(boom*(air?(party.team?1.39:1.21):1)*Math.max(1,(party.team?1.14:.61)/camera.aspect),1.27,air?27.5:20.6);
  const range=air?flight.arm(origin,dir,desired):nav.arm(origin,dir,desired);
  cameraRange=!dt||range<cameraRange?range:cameraRange+(range-cameraRange)*(1-Math.exp(-dt*6.6));
  camera.position.copy(origin).addScaledVector(dir,cameraRange);
  camera.lookAt(origin);
  for(const actor of party.characters){
   let d=Math.hypot(actor.pos.x-camera.position.x,actor.pos.z-camera.position.z);
   let alpha=1;
   if(!air&&camera.position.y<actor.pos.y+actor.H+.37&&camera.position.y>actor.pos.y-.3){
    const across=Math.abs((actor.pos.x-camera.position.x)*Math.cos(yaw)+(actor.pos.z-camera.position.z)*Math.sin(yaw));
    const behind=(actor.pos.x-pos.x)*dir.x+(actor.pos.z-pos.z)*dir.z;
    if(actor===party.primary)alpha=clip((cameraRange-.71)/.49,0,1);
    else if(behind>.08)alpha=clip((d-1.866)/.612,0,1)*clip(Math.max((across-.498)*3.12,(1.21-behind)*1.882),0,1);
   }
   actor.visibility.value=alpha;
   actor.model.visible=alpha>.003&&(d>.57||camera.position.y>actor.pos.y+actor.H+.36||camera.position.y<actor.pos.y-.3)&&!(actor===party.primary&&cameraRange<.65);
   actor.shade.visible=!air&&actor.model.visible;
  }
 }else{
  camera.position.set(pos.x,feet+eye,pos.z);camera.rotation.set(pitch,-yaw,0,'YXZ');
 }
 if(walk){
  const fov=(third?58:69)+(flight.airborne?Math.min(1,flight.speed/36)*(third?6:4):0);
  camera.fov=dt?camera.fov+(fov-camera.fov)*(1-Math.exp(-dt*5)):fov;
  camera.updateProjectionMatrix();
 }
 camera.updateMatrixWorld();dirty=true;
}
function syncAir(){
 const on=walk&&flight.active;
 document.body.classList.toggle('flying',on);
 $('airpanel').hidden=!walk;
 $('airToggle').setAttribute('aria-pressed',String(on));
 $('airToggle').querySelector('span').textContent=on?(flight.landing||flight.phase==='taxi'?'取消':'降落'):'飞行';
 $('airInfo').hidden=!on;
 $('liftTools').hidden=!on||flight.landing||flight.phase==='taxi';
 $('viewName').textContent=!walk?'鸟瞰':third?'第三人称':'第一人称';
 if(on)$('help').textContent=coarse?'摇杆平飞　滑动转向　按住升降　松手悬停':'WASD 平飞　空格 上升　C 下降　Shift 加速　F 降落　V 视角　H 隐藏界面';
 sprintLabel();
}
function endFlight(){
 if(!flight.active)return;
 flight.clear();lifts.clear();animationClock=0;touchRun=false;
 uiForMode();
}
function toggleAir(){
 if(!walk)return;
 clearTimeout(noticeTimer);$('notice').hidden=true;
 const prev=flight.active;
 if(!flight.toggle(pos,yaw,party.team))return;
 if(!prev){
  preFlightPitch=orbitPitch;preFlightFirst=pitch;
  if(orbitPitch>-.19)orbitPitch=-.286;
  if(pitch>-.13)pitch=-.236;
  $('focus').hidden=true;$('smallmap').classList.remove('expand');
  animationClock=0;
 }
 if(flight.airborne)party.soar(pos,flight,.001,yaw);
 if(!flight.active){orbitPitch=preFlightPitch;pitch=preFlightFirst}
 if(flight.landing||!flight.active)lifts.clear();
 uiForMode();updateCamera(.013);
}
$('airToggle').onclick=()=>{if(activeRoom)leaveRoom();else toggleAir();stage.focus({preventScroll:true})};
$('airRate').onchange=e=>{flight.setPreset(e.target.value);e.target.blur()};
for(const id of ['rise','sink']){
 const b=$(id);
 b.onpointerdown=e=>{
  if(!walk||!flight.airborne||flight.landing)return;
  e.preventDefault();b.setPointerCapture(e.pointerId);lifts.add(id);b.classList.add('held')
 };
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>{lifts.delete(id);b.classList.remove('held')};
 b.oncontextmenu=e=>e.preventDefault();
}
function uiForMode(){
 document.body.classList.toggle('third',walk&&third);
 $('party').hidden=!walk||!third;
 $('crosshair').hidden=!walk||third;
 $('mode').querySelector('span').textContent=walk?'返回鸟瞰':'第三人称';
 $('viewSwap').textContent=walk&&!third?'第三人称':'第一人称';
 $('viewName').textContent=!walk?'鸟瞰':third?'第三人称':'第一人称';
 $('help').textContent=walk?(coarse?'左侧摇杆行走　滑动转向　双指缩放':third?'WASD 移动　Shift 跑步　F 飞行　拖动转向　滚轮缩放　V 视角　H 隐藏界面':'WASD 移动　Shift 加速　F 飞行　双击锁定鼠标　V 第三人称　Tab 鸟瞰'):(coarse?'单指旋转　双指缩放与平移':'拖动旋转　右键平移　滚轮缩放　双击地面漫游');
 camera.fov=walk?(third?58:69):33;
 camera.updateProjectionMatrix();
 party.root.visible=walk&&third;syncAir();
}
function perspective(enabled){
 third=enabled;
 if(!walk){toggleWalk(true);return}
 if(third){if(flight.airborne){party.soar(pos,flight,0,yaw);orbitPitch=clip(pitch,-1.22,.39)}else {party.arrange(pos,yaw,true);orbitPitch=-.142}}
 else if(flight.airborne)pitch=orbitPitch;
 uiForMode();updateCamera();dirty=true;
}
function chooseHero(n){
 if(!walk||!third)perspective(true);
 party.select(n,pos,yaw,flight);club.syncActor();updateCamera();
}
party.characters.forEach((c,n)=>c.button.onclick=()=>chooseHero(n));
$('teamMode').onclick=()=>{party.toggle(pos,yaw,flight);boom=party.team?5.54:3.78;syncAir();updateCamera()};
$('gather').onclick=()=>{
  if(flight.airborne){
   if(flight.speed>2.8||flight.landing){toast('请先悬停，再让队伍面向镜头。');return}
   orbitPitch=-.157;boom=party.team?5.54:3.83;
   party.faceCamera(pos,yaw,flight);updateCamera();return
  }
  orbitPitch=-.097;boom=party.team?5.54:3.83;
  const origin=V(pos.x,feet+1.27,pos.z);
  // Preserve the chosen direction unless there is a wall behind the group.
  if(nav.arm(origin,V(-Math.sin(yaw),.094,Math.cos(yaw)),boom)<boom*.74){
   for(let n=1;n<=8;n++){
    let alt=yaw+Math.PI/4*(n%2===0?-1:1)*Math.ceil(n/2);
    if(nav.arm(origin,V(-Math.sin(alt),.097,Math.cos(alt)),boom)>=boom-.05){yaw=alt;break}
   }
  }
  party.faceCamera(pos,yaw);updateCamera()
 };
 function snapshot(){
  const name='榆中校区_'+current+'_'+(walk&&flight.airborne?'飞行_':'')+(walk&&third?(party.team?'五人同行':party.primary.name):walk?'第一人称':'鸟瞰')+'.png';
  const ratio=render.getPixelRatio(),w=stage.width,h=stage.height;
  try{
   const k=clip(Math.max(1,Math.min(2.25,2304/Math.max(w,h))),1,2.25);
   if(k>1.012)render.setSize(Math.round(w*k/ratio),Math.round(h*k/ratio),false);
   const canvas=document.createElement('canvas');canvas.width=stage.width;canvas.height=stage.height;
   const g=canvas.getContext('2d');
   g.fillStyle='#e7eeeb';g.fillRect(0,0,canvas.width,canvas.height);
   drawWorld(Q()==='high'&&$('shadows').checked,!!activeRoom);g.drawImage(stage,0,0);
   canvas.toBlob(blob=>{
    if(!blob){toast('保存失败，请重试');return}
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.download=name;link.href=url;document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),45000);
    toast('已生成照片 · '+canvas.width+' × '+canvas.height,1900)
   },'image/png')
  }catch(error){toast('此浏览器暂不能保存照片。')}
  finally{render.setSize(innerWidth,innerHeight);dirty=true}
 }
 $('snap').onclick=snapshot;
$('wave').onclick=()=>{if(flight.airborne&&flight.speed>2.8)toast('松开方向键悬停后可以挥手。');else party.wave();dirty=true};
$('viewSwap').onclick=()=>perspective(walk?!third:false);
stage.addEventListener('wheel',e=>{
 if(!walk||!third)return;
 e.preventDefault();boom=clip(boom*Math.exp(e.deltaY*.00104),1.42,10.95);updateCamera();
},{passive:false});
function setPlayer(arr,y=0,p=0){
 endFlight();pos.set(...arr);feet=pos.y;yaw=y;pitch=p;travel=0;orbitPitch=-.142;if(walk&&third)party.arrange(pos,yaw,true);updateCamera();
}
function jump(name){
 const dest=guide.destination(name);
 const placed=dest?.at,y=dest?.yaw,p=dest?.pitch;
 if(!placed){toast('此处无法站立。');return}
 setPlayer(placed,y,p);if(third){orbitPitch=name==='图书馆'?.055:name==='东门'?-.064:name==='教学区'||name==='活动中心'?.016:-.12;updateCamera()}updateCurrent(name);$('focus').hidden=true;$('find').value='';
}
function release(){
 keys.clear();lifts.clear();input.x=input.z=0;
 $('rise').classList.remove('held');$('sink').classList.remove('held');
 $('knob').style.transform='';emptyFingers();
 if(document.pointerLockElement===stage)document.exitPointerLock();
}
function toggleWalk(v,point=null){
 if(walk===v)return;
 const last=current;
 release();walk=v;ctrl.enabled=!walk;moving=null;document.body.classList.toggle('walking',walk);
 $('zoom').hidden=walk;$('focus').hidden=true;$('find').value='';
 uiForMode();
 navButtons();
 if(walk){
  camera.fov=third?58:69;camera.near=.08;camera.far=21500;
  if(!point&&last==='附近鸟瞰'&&lastGroundView){
   const saved=lastGroundView;updateCurrent(saved.current);yaw=saved.yaw;pitch=saved.pitch;orbitPitch=saved.orbitPitch;boom=saved.boom;
   if(third&&!saved.third){if(flight.airborne)party.soar(pos,flight,0,yaw);else party.arrange(pos,yaw,true)}updateCamera();
  }else if(point){
   let nearest=nav.nearest(point.x,point.z,38);
   if(nearest){let d=camera.getWorldDirection(V());setPlayer(nearest,Math.atan2(d.x,-d.z),.012);updateCurrent('自选起点')}
   else jump('南门');
  }else if(routes[last])jump(last);
  else if(last==='民康体育场')jump('体育场');
  else if(byName.get(last)?.userData.selectable)focus(last);
  else jump('南门');
  stage.focus({preventScroll:true});
 }else{
  lastGroundView={yaw,pitch,orbitPitch,boom,current,third};camera.fov=33;camera.near=2;const t=V(pos.x,0,pos.z);ctrl.target.copy(t);
  camera.position.copy(t).add(V(70,245,272));ctrl.update();updateCurrent('附近鸟瞰');
 }
 camera.updateProjectionMatrix();render.shadowMap.needsUpdate=true;dirty=true;
}
function zoom(f){
 if(walk)return;
 const t=ctrl.target.clone();fly(t,camera.position.clone().sub(t).multiplyScalar(f).add(t))
}
let drag=null;
ctrl.addEventListener('change',()=>dirty=true);ctrl.addEventListener('start',()=>moving=null);
$('mode').onclick=()=>walk?toggleWalk(false):perspective(true);
$('find').onchange=e=>{if(e.target.value)focus(e.target.value);e.target.blur()};
$('labels').onclick=()=>{labels=!labels;$('labels').classList.toggle('active',labels);dirty=true};
function detailsPanel(on){$('details').hidden=!on;$('settings').classList.toggle('active',on)}
$('settings').onclick=()=>detailsPanel($('details').hidden);$('details').querySelector('button.close').onclick=()=>detailsPanel(false);
$('focus').querySelector('button.close').onclick=()=>{$('focus').hidden=true;dirty=true};
$('plus').onclick=()=>zoom(.7);$('minus').onclick=()=>zoom(1.44);$('home').onclick=()=>go('全校');
$('north').onclick=()=>{let t=ctrl.target.clone(),delta=camera.position.clone().sub(t);fly(t,t.clone().add(V(0,delta.y,Math.hypot(delta.x,delta.z))))};
$('sun').onchange=()=>{env.setHour($('sun').value);dirty=true};
$('quality').onchange=()=>{quality=$('quality').value;resize();dirty=true};
$('green').onchange=()=>{byName.get('树木与绿篱').visible=$('green').checked;dirty=true;render.shadowMap.needsUpdate=true};
$('height').onchange=()=>{eye=Number($('height').value);if(walk)updateCamera()};
$('places').onchange=()=>{showMap=$('places').checked;$('smallmap').hidden=!showMap;dirty=true};
for(const f of ['reflect','shadows'])$(f).onchange=()=>dirty=true;
stage.oncontextmenu=e=>e.preventDefault();
stage.ondblclick=e=>{
 if(walk){try{const t=stage.requestPointerLock();if(t&&t.catch)t.catch(()=>toast('可继续按住鼠标拖动转向'))}catch(err){toast('按住鼠标拖动转向')}return}
 ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera);
 let hits=ray.intersectObjects(objects.filter(o=>o.visible&&!['配套','绿化'].includes(o.userData.layer)),true);
 if(!hits.length)return;
 const h=hits[0],o=byName.get(h.object.userData.node);
 if(o?.userData.selectable&&!['下沉广场'].includes(o.name))focus(o.name);
 else toggleWalk(true,h.point);
};
stage.addEventListener('pointerdown',e=>{
 if(!walk)return;
 drag={id:e.pointerId,x:e.clientX,y:e.clientY};stage.setPointerCapture(e.pointerId);stage.focus({preventScroll:true});
 if(e.pointerType==='touch')fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
});
function look(dx,dy,k){yaw+=dx*k;if(third)orbitPitch=clip(orbitPitch-dy*k,-1.22,.39);else pitch=clip(pitch-dy*k,-1.38,1.42);updateCamera(.011)}
stage.addEventListener('pointermove',e=>{
 if(!walk||document.pointerLockElement===stage)return;
 if(e.pointerType==='touch'&&fingers.has(e.pointerId)){
  const prev=fingers.size===2?pinchSpan():0;
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fingers.size>1){
   if(prev>6&&third){boom=clip(boom*prev/Math.max(6,pinchSpan()),1.42,10.95);updateCamera()}
   return;
  }
 }
 if(!drag||drag.id!==e.pointerId)return;
 look(e.clientX-drag.x,e.clientY-drag.y,coarse?.005:.0037);drag.x=e.clientX;drag.y=e.clientY;
});
document.addEventListener('mousemove',e=>{if(walk&&document.pointerLockElement===stage)look(e.movementX,e.movementY,.0022)});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(evt,e=>{
 fingers.delete(e.pointerId);
 if(fingers.size===1){const [[id,u]]=fingers;drag={id,x:u.x,y:u.y}}
 else drag=null;
});
const pad=$('pad');
function stick(e){
 const b=pad.getBoundingClientRect();let x=e.clientX-b.left-b.width*.5,z=e.clientY-b.top-b.height*.5;
 let k=Math.max(31,Math.hypot(x,z));input.x=x/k;input.z=-z/k;$('knob').style.transform='translate('+input.x*31+'px,'+-input.z*31+'px)';
}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);stick(e)};
pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))stick(e)};
pad.onlostpointercapture=()=>{input.x=input.z=0;$('knob').style.transform=''};
window.addEventListener('keydown',e=>{
 if($('atlas').open||club.active||e.isComposing||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;
 if(!e.repeat&&e.code==='KeyB'){e.preventDefault();club.open(club.closest,true);return}
 if(!e.repeat&&e.code==='KeyN'){e.preventDefault();club.sidebar();return}
 if(!e.repeat&&['Slash','KeyL'].includes(e.code)){e.preventDefault();atlas.open(e.code==='KeyL');return}
 if(!e.repeat&&e.code==='KeyV'){e.preventDefault();perspective(walk?!third:true);return}
 if(!e.repeat&&e.code==='KeyP'){snapshot();return}
 if(!e.repeat&&e.code==='KeyE'&&walk&&third){$('wave').click();return}
 if(e.code==='KeyG'&&walk&&!e.repeat){leaveRoom();return}
 if(e.code==='KeyF'&&walk){e.preventDefault();if(!e.repeat)toggleAir();return}
 if(walk&&flight.active&&['Space','KeyC'].includes(e.code)){e.preventDefault();keys.add(e.code);return}
 if(!e.repeat&&/^Digit[1-5]$/.test(e.code)){chooseHero(+e.code.slice(-1)-1);return}
 if(e.code==='Tab'){e.preventDefault();if(!e.repeat)toggleWalk(!walk);return}
 if(e.code==='Escape'){release();$('ui').hidden=false;$('tags').hidden=false;detailsPanel(false);$('smallmap').classList.remove('expand');$('focus').hidden=true;dirty=true}
 if(e.code==='Home'){go('全校');return}
 if(!e.repeat&&e.code==='KeyH'){$('ui').hidden=!$('ui').hidden;$('tags').hidden=$('ui').hidden}
 if(!e.repeat&&e.code==='KeyM')expandMap();
 if(walk&&['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(e.code)){
  e.preventDefault();keys.add(e.code)
 }
});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',release);
function resize(){
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 render.setPixelRatio(Math.min(devicePixelRatio,Q()==='low'?1.02:1.55));render.setSize(innerWidth,innerHeight);if(walk)updateCamera();dirty=true
}
window.addEventListener('resize',resize);
let prev=0,slow=0;
function step(dt){
 const flag=(a,b)=>Number(keys.has(a)||keys.has(b));
 const forward=flag('KeyW','ArrowUp')-flag('KeyS','ArrowDown')+input.z,side=flag('KeyD','ArrowRight')-flag('KeyA','ArrowLeft')+input.x;
 const len=Math.hypot(forward,side),run=flag('ShiftLeft','ShiftRight')||(coarse&&touchRun);
 if(flight.active){
  const u=(Math.sin(yaw)*forward+Math.cos(yaw)*side)/Math.max(1,len);
  const v=(-Math.cos(yaw)*forward+Math.sin(yaw)*side)/Math.max(1,len);
  const vertical=Number(keys.has('Space')||lifts.has('rise'))-Number(keys.has('KeyC')||lifts.has('sink'));
  const evt=flight.tick(pos,dt,u,v,vertical,run,party.team,yaw);
  feet=pos.y;
  if(evt==='down'){
   touchRun=false;orbitPitch=preFlightPitch;pitch=preFlightFirst;
   party.arrange(pos,yaw,false);uiForMode();animationClock=0;
   toast('已落地 · 可以继续步行',1300)
  }else if(flight.airborne){
   if(evt==='up')syncAir();
   party.soar(pos,flight,dt,yaw);
  }else if(third)party.animate(pos,pos.y,dt,yaw);
  const state=flight.phase;
  $('flightPhase').textContent=state==='land'?'降落':state==='approach'?'寻找落点':state==='taxi'?'准备起飞':state==='lift'?'起飞':flight.speed>.3?run?'加速':'飞行':Math.abs(flight.vY)>.5?flight.vY>0?'上升':'下降':'悬停';
  $('airSpeed').textContent=Math.round(flight.speed);
  $('airHeight').textContent=Math.round(pos.y);
  $('rise').classList.toggle('held',vertical>0);$('sink').classList.toggle('held',vertical<0);
  updateCamera(dt);return;
 }
 if(len>.001){
  const speed=(run?(third?3.9:5.5):coarse?1.75:1.65)*dt/Math.max(1,len);
  const dx=(Math.sin(yaw)*forward+Math.cos(yaw)*side)*speed,dz=(-Math.cos(yaw)*forward+Math.sin(yaw)*side)*speed;
  const before=pos.clone();
  if(nav.advance(pos,dx,dz)){travel+=pos.distanceTo(before);if(travel>3)$('focus').hidden=true;dirty=true}
 }
 if(Math.abs(feet-pos.y)>.001){feet+=(pos.y-feet)*Math.min(1,dt*14);dirty=true}
 if(third){
  animationClock+=dt;
  if(animationClock>=.032||dirty||len>.001){
   party.animate(pos,feet,animationClock,yaw);updateCamera(animationClock);animationClock=0;
  }
 }else if(dirty)updateCamera();
}
function tick(t){
 const dt=Math.max(.001,Math.min(.16,(t-prev)/1000||.016));prev=t;
 if($('atlas').open||club.active){requestAnimationFrame(tick);return}
 if(walk)step(dt);
 if(moving){const m=moving;let k=clip((t-m.time)/610,0,1);k=k*k*(3-2*k);
  ctrl.target.lerpVectors(m.a,m.b,k);camera.position.lerpVectors(m.c,m.d,k);ctrl.update();dirty=true;if(k>=1)moving=null
 }
 club.peerTick(t,dt);
 if(dirty)paint();
 requestAnimationFrame(tick);
}
function paint(){
  const dst=camera.position.distanceTo(ctrl.target);
  camera.near=walk?.08:Math.max(.09,dst*.032);camera.far=(walk||camera.position.y<75)?21500:dst+2400;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const isInside=markIndoors();club.nearby();
  updateTrees(camera,Q());
  hills.visible=env.update(walk,ctrl.target,Q(),$('shadows').checked&&Q()!=='low',!isInside&&$('reflect').checked);
  drawWorld(Q()==='high'&&$('shadows').checked,isInside);updateMap();drawTags();$('altitude').textContent=walk?'已走 '+Math.round(travel):'视高 '+Math.round(camera.position.y);
  dirty=false
}
navButtons();resize();go('全校',true);toggleWalk(true);club.init();
progress('正在准备第一帧',88);await next();tick(performance.now());await next();
$('load').hidden=true;loaded=true;
window.campus={ready:true,club,guide,atlas,party,flight,toggleAir,advance:step,paint,
 look:(a,b,d)=>{yaw=a;if(third)orbitPitch=b;else pitch=b;if(d)boom=d;updateCamera()},perspective,chooseHero,get third(){return third&&walk},get range(){return cameraRange},go,focus,objects,byName,ctrl,cam:camera,scene,ren:render,env,nav,jump,toggleWalk,
 enterRoom,leaveRoom,get room(){return activeRoom?.name||''},get walking(){return walk},get player(){return {x:pos.x,z:pos.z,y:pos.y,look:yaw,dist:travel}},
 place:(x,z,yaw=0,pitch=.015)=>setPlayer(nav.nearest(x,z,45),yaw,pitch),
 shoot:(a,b,fov=33)=>{if(walk)toggleWalk(false);camera.fov=fov;fly(V(...a),V(...b),true)},
 redraw:()=>dirty=true,clear:()=>{$('ui').hidden=true;$('tags').hidden=true}};
})().catch(fail);

