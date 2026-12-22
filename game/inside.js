// Direct room navigation reuses exactly the same floors and capsule as the doors.
const roomChoices=new Map(),indoorNodes=objects.filter(o=>o.userData.layer==='室内');
function batchFixtures(root){
 const shared=new Map();
 root.traverse(s=>{
  if(!s.isMesh||!s.userData.sharedModel)return;
  const k=s.userData.sharedModel;
  if(!shared.has(k))shared.set(k,[]);
  shared.get(k).push(s);
 });
 for(const [name,parts]of shared){
  if(parts.length<2)continue;
  const first=parts[0],mesh=new T.InstancedMesh(first.geometry,first.material,parts.length);
  mesh.castShadow=mesh.receiveShadow=true;mesh.name=name;
  mesh.userData.node=root.name;
  for(let i=0;i<parts.length;i++){
   const p=parts[i];p.updateMatrix();
   mesh.setMatrixAt(i,p.matrix);
   p.removeFromParent();
  }
  mesh.computeBoundingBox();mesh.computeBoundingSphere();
  root.add(mesh);
 }
}
for(const o of objects)if(o.userData.layer!=='绿化'&&o.children.length)batchFixtures(o);
const lightFill=new T.HemisphereLight(0xfff9ea,0xeaf2ff,0);
const windowLight=new T.DirectionalLight(0xfff3d9,0);
windowLight.position.set(-.443,.82,.661);scene.add(windowLight);
scene.add(lightFill);
let activeRoom=null,chosenStop=null;
const normalIcon=$('airToggle').querySelector('svg').innerHTML;
const interiorGroups=new Map();
function roomGroup(room){
 const p=room.parent;
 if(p==='图书馆')return '图书馆';
 if(p.includes('馆'))return '体育场馆';
 if(p.includes('食府')||p.includes('圆形'))return '餐饮与生活';
 if(p.includes('居 · '))return p.split(' · ')[0];
 if(p.includes('公寓')||p.includes('双楼'))return '西北生活区';
 return '教学与活动';
}
for(const room of nav.rooms){
 const g=roomGroup(room);
 if(!interiorGroups.has(g))interiorGroups.set(g,[]);
 for(const stop of room.stops){
  roomChoices.set(stop.name,{room,stop});interiorGroups.get(g).push(stop);
 }
}
for(const g of ['图书馆','教学与活动','餐饮与生活','体育场馆','栖英居','集英居','惠英居','聚英居','西北生活区']){
 const list=interiorGroups.get(g);
 if(!list)continue;
 const indoorOptions=document.createElement('optgroup');
 indoorOptions.label='可进入的室内 · '+g;
 if(g.endsWith('居'))list.sort((a,b)=>parseInt(a.name)-parseInt(b.name));
 for(const s of list)indoorOptions.appendChild(new Option(s.name,s.name));
 $('find').appendChild(indoorOptions);
}
function enterRoom(key){
 const which=roomChoices.get(key);
 if(!which)return;
 const {room,stop}=which;
 const [x,y,z]=stop.point,top=nav.surface(x,z,y,.31,.236);
 if(top<0||Math.abs(top-y)>.38){toast('当前位置有遮挡，请换一个入口。');return}
 if(!walk)toggleWalk(true);
 release();chosenStop=stop;
 setPlayer([x,top,z],stop.yaw,stop.pitch);
 orbitPitch=-.117;updateCamera();updateCurrent(stop.name);
 $('focus').hidden=true;$('find').value='';$('smallmap').classList.remove('expand');
 toast(room.note,4300);
}
function leaveRoom(){
 if(!walk||flight.active)return;
 const room=nav.interior(pos.x,pos.y,pos.z);
 if(!room)return;
 const [x,y,z,facing]=room.exit;
 const at=nav.nearest(x,z,9);
 if(!at||nav.interior(...at)){focus(room.parent);return}
 release();setPlayer(at,facing,.024);orbitPitch=-.106;updateCamera();
 updateCurrent(room.parent);chosenStop=null;
 $('focus').hidden=true;$('find').value='';
}
function markIndoors(){
 const room=walk&&!flight.airborne?nav.interior(pos.x,pos.y,pos.z):null;
 const lightRoom=room||(!walk?nav.interior(camera.position.x,camera.position.y,camera.position.z):null);
 const indoorHigh=$('shadows').checked&&Q()!=='low',highHall=lightRoom?.profile==='auditorium'||lightRoom?.parent?.endsWith('馆')&&lightRoom.parent!=='图书馆';
 lightFill.intensity=lightRoom?(indoorHigh?(highHall?.729:.52):.184):0;
 windowLight.intensity=lightRoom&&indoorHigh?(highHall?.602:.69):0;
 if(room!==activeRoom){
  let prev=activeRoom;activeRoom=room;
  document.body.classList.toggle('indoors',!!room);
  if(room){
   if(!room.stops.includes(chosenStop))chosenStop=null;
   $('airToggle').querySelector('svg').innerHTML='<path d="M9 4H4v16h5m3-13 6 5-6 5M8 12h10"/>';
   $('airToggle').querySelector('kbd').textContent='G';$('airToggle').title='G 返回室外';
  }else{
   chosenStop=null;
   $('airToggle').querySelector('svg').innerHTML=normalIcon;
   $('airToggle').querySelector('kbd').textContent='F';$('airToggle').title='F 起飞或自动降落';
   if(prev&&walk&&(current===prev.name||prev.stops.some(s=>current===s.name)))updateCurrent(prev.parent);
  }
  uiForMode();
 }
 if(room){
  $('airToggle').querySelector('span').textContent='出门';
  const best=room.stops.reduce((a,b)=>Math.abs(a.point[1]-pos.y)<Math.abs(b.point[1]-pos.y)?a:b);
  const here=room.stops.filter(s=>Math.abs(s.point[1]-best.point[1])<.072);
  const dist=s=>Math.hypot(pos.x-s.point[0],pos.z-s.point[2]);
  const title=here.reduce((a,b)=>dist(a)<dist(b)?a:b).name;
  $('location').textContent=title;
  $('help').textContent=coarse?'滑动转向　可从门口走出或点出门':'WASD 室内行走　L 楼层图　V 切换视角　G 返回室外　H 隐藏界面';
 }
 for(const o of indoorNodes){
  const d=o.userData.bounds.distanceToPoint(camera.position);
  const on=d<(Q()==='low'?77:142);
  if(o.visible!==on){o.visible=on;render.shadowMap.needsUpdate=true}
 }
 return !!lightRoom;
}

