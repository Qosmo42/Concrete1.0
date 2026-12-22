// Both entrances share a single live room. Offline play reuses the geometry,
// character rigs and match logic embedded in this one document.
const club=(()=>{
 const host=$('clubWrap'),query=new URLSearchParams(location.search),offline=location.protocol==='file:'||location.pathname!=='/campus',
  launch=$('clubBtn'),tag=$('peerMark'),drawer=$('sportDrawer'),toggle=$('sportToggle');
 const destinations={
  badminton:['羽毛球','羽乒馆 · 羽毛球区','单打','badminton'],
  hoops:['半场篮球','篮排馆 · 篮球场','1 对 1','hoops'],
  full:['全场篮球','篮排馆 · 篮球场','5 对 5','full'],
  volleyball:['排球','篮排馆 · 排球场','6 对 6','volleyball'],
  tennis:['网球','室外网球场','单打','tennis'],
  pingpong:['乒乓球','羽乒馆 · 乒乓球区','单打','pingpong'],
  landlord:['双人斗地主','致真楼 · 117 · 公共教室','叫地主','landlord'],
  chess:['中国象棋','博雅楼 · 210 · 多媒体教室','对弈','chess'],
  gomoku:['五子棋','致善楼 · 102 · 研讨室','对弈','gomoku']
 };
 let iframe=null,closest='',state='',ready=false,both=false,otherReady=false,linked=false,joinedAs=-1,hero='',spawned=false,peer=null;
 let court=0;
 let lastFrame=-1,poseIn=null,livePeer=null,peerId='',lastSent='',waveUntil=0,preferred='hoops',solo=offline;
 const target=k=>Object.hasOwn(destinations,k)?destinations[k]:null;
 const sameCourt=(k,h)=>target(k)&&target(h)&&target(k)[1]===target(h)[1];
 function refresh(){
  const isParent=walk?$('airpanel'):$('sportAnchor');
  if(launch.parentElement!==isParent){
   if(walk)isParent.insertBefore(launch,$('openFloor'));else isParent.appendChild(launch)
  }
  const data=target(closest);
  const value=otherReady&&!ready?'朋友已准备':ready?'已准备':data?'玩'+data[0]:both?'双人房间':offline?'游戏大厅':'双人联机';
  if(launch.lastElementChild.textContent!==value)launch.lastElementChild.textContent=value;
  launch.title=(data?data[1]+' · ':'')+(both?'双人房间':'游戏大厅')+'  B';
  launch.classList.toggle('joined',both);launch.classList.toggle('ready',otherReady&&!ready);
  $('herePlay').hidden=!data;
  if(data){
   $('hereName').textContent=data[1]+(CampusGrounds.label(closest,court)?' · '+CampusGrounds.label(closest,court):'');
   $('hereAction').textContent='玩'+data[0];
   $('altCourt').hidden=!['hoops','full'].includes(closest);
   $('altCourt').textContent=closest==='full'?'半场 1 对 1':'全场 5 对 5'
  }
  for(const row of $('sportChoices').children){
   const on=!!sameCourt(row.dataset.game,closest);row.classList.toggle('nearby',on);
   row.querySelector('[data-visit]').textContent=on?'已到场':'前往'
  }
  $('drawerTitle').textContent=both?'双人房间':offline?'游戏大厅 · 双人直连':'打开双人大厅';
  $('drawerTip').textContent=both?'开局前双方都要准备。':offline?'可直接和电脑比赛，也可以在大厅和朋友直连。':'打开大厅邀请朋友。连同一个 Wi-Fi 就能一起玩。'
 }
 function nearby(){
  let k='';
  if(walk&&!flight.airborne){
   const [x,z]=toGrid(pos);
   if(activeRoom){
    if(activeRoom===roomChoices.get(destinations.badminton[1])?.room)k=z<417.25?'pingpong':'badminton';
    else if(activeRoom===roomChoices.get(destinations.hoops[1])?.room)k=z<466.95?'volleyball':preferred;
    else for(const key of ['landlord','chess','gomoku']){
     const found=roomChoices.get(destinations[key][1]);if(!found||found.room!==activeRoom)continue;
     const [u,y,v]=found.stop.point;
     if(Math.abs(y-pos.y)<.59&&Math.hypot(u-pos.x,v-pos.z)<9.8){k=key;break}
    }
   }else if(x>=1198&&x<=1269.7&&z>=288&&z<=374&&pos.y<2)k='tennis'
  }
  const id=k?CampusGrounds.nearest(k,...toGrid(pos)):0;
  if(k!==closest||id!==court||launch.parentElement!==(walk?$('airpanel'):$('sportAnchor'))){closest=k;court=id;refresh()}
 }
 function post(op,extra={}){if(iframe)iframe.contentWindow?.postMessage({campus:true,op,...extra},offline?'*':location.origin)}
 function load(k,quick=false){
  if(iframe)return;
  iframe=document.createElement('iframe');iframe.title='课间一局 · 榆中校区';iframe.allow='fullscreen; clipboard-write';
  if(!offline)iframe.src='/?embedded=1'+(k?'&venue='+k+'&court='+court:'')+(query.has('host')?'&host=1':'');
  host.appendChild(iframe);
  if(offline){
   $('roomLoading').hidden=false;
   window.CampusInline.mount(iframe,{kind:k||'',court,quick,avatar:party.primary.id}).catch(e=>{
    host.close();iframe.remove();iframe=null;toast('加载对局失败，请重新打开。');console.error(e)
   })
  }
 }
 function visit(k,which=0){
  const d=target(k);if(!d)return;
  if($('atlas').open)$('atlas').close();
  if(k==='full'||k==='hoops')preferred=k;
  if(k==='tennis'||which>0&&CampusGrounds.list[k]){
   if(!walk)toggleWalk(true);
   const v=CampusGrounds.list[k][which]||CampusGrounds.list[k][0],table=k==='pingpong',basket=k==='hoops'||k==='full';
   const p=fromGrid(v.x+(table?-2.21:basket?-9.01:0),v.z+(table||basket?0:k==='tennis'?13.2:4.47),v.h*S);
   const at=nav.nearest(p.x,p.z,3);
   release();
   const floor=nav.surface(p.x,p.z,p.y,.31,.236);
   const dest=floor>=0&&Math.abs(floor-p.y)<.48?[p.x,floor,p.z]:at||p.toArray();
   setPlayer(dest,table||basket?Math.PI/2:0,-.046);orbitPitch=-.157;updateCamera();updateCurrent(k==='tennis'?'室外网球场':d[1]);chosenStop=null;
   $('focus').hidden=true;$('find').value='';$('smallmap').classList.remove('expand')
  }else enterRoom(d[1]);
  if(joinedAs===1&&both)offsetGuest();dirty=true;paint()
 }

 function offsetGuest(){
  if(!walk||flight.airborne)return;
  const orig=pos.clone();
  for(const [dx,dz]of [[1.28,0],[-1.28,0],[0,1.32],[0,-1.32]]){
   const p=orig.clone();nav.advance(p,dx*Math.cos(yaw)+dz*Math.sin(yaw),dx*Math.sin(yaw)-dz*Math.cos(yaw));
   if(p.distanceTo(orig)>1.08&&Math.abs(p.y-orig.y)<.23){setPlayer(p.toArray(),yaw,pitch);break}
  }
 }
 function open(k=closest,quick=false){
  release();moving=null;detailsPanel(false);$('ui').hidden=false;$('tags').hidden=false;
  if($('atlas').open)$('atlas').close();
  if(drawer.open)drawer.close();
  if(!target(k))k='';
  if(k==='full'||k==='hoops')preferred=k;
  const fast=!!(offline&&solo&&quick&&k);
  if(k&&!sameCourt(k,closest)&&state!=='play')visit(k);
  const was=iframe;load(k,fast);
  if(was)post('venue',{kind:k,court,quick:fast,avatar:party.primary.id});
  if(!host.open)host.showModal();
  iframe.focus();requestAnimationFrame(()=>post('resize'))
 }
 function close(k='',id=0){
  if(host.open)host.close();if(drawer.open)drawer.close();release();
  if(k==='full'||k==='hoops')preferred=k;
  if(k&&(!sameCourt(k,closest)||id!==court))visit(k,id);
  stage.focus({preventScroll:true});dirty=true;refresh()
 }
 function sidebar(){
  if(drawer.open){drawer.close();return}
  if(host.open)return;
  release();detailsPanel(false);$('focus').hidden=true;refresh();drawer.showModal()
 }
 for(const [k,[label,n,h]] of Object.entries(destinations)){
  const row=document.createElement('div');row.dataset.game=k;
  row.innerHTML='<button class="openGame" data-gameplay="'+k+'"><i>'+ClubArt.crest(k)+'</i><span><strong>'+label+'</strong><small>'+n+'</small></span></button><button data-visit="'+k+'">前往</button><button class="goPlay" data-start="'+k+'">开打</button>';
  row.querySelector('[data-visit]').onclick=()=>{drawer.close();visit(k);stage.focus({preventScroll:true})};
  row.querySelector('[data-start]').textContent=['chess','gomoku','landlord'].includes(k)?'开局':'开打';
  row.querySelector('[data-start]').onclick=row.querySelector('.openGame').onclick=()=>open(k,true);
  $('sportChoices').appendChild(row)
 }
 launch.onclick=()=>open(closest,true);
 toggle.onclick=sidebar;$('drawerClose').onclick=()=>drawer.close();
 $('drawerLobby').onclick=()=>open('',false);
 $('hereStart').onclick=()=>open(closest,true);
 $('altCourt').onclick=()=>open(closest==='full'?'hoops':'full',true);
 drawer.addEventListener('click',e=>{if(e.target===drawer&&e.clientX<drawer.getBoundingClientRect().left)drawer.close()});
 drawer.addEventListener('close',()=>{if(!host.open)stage.focus({preventScroll:true});dirty=true});
 host.addEventListener('cancel',e=>{e.preventDefault();if(state!=='play')close()});
 $('wave').addEventListener('click',()=>{waveUntil=performance.now()+1700});
 window.addEventListener('message',e=>{
  if(!iframe||e.source!==iframe.contentWindow||!offline&&e.origin!==location.origin||!e.data?.club)return;
  const m=e.data;
  if(m.op==='status'){
   $('roomLoading').hidden=true;
   const before=state;state=m.state;linked=state==='lobby';
   if(state==='lobby'||state==='join'){both=!!m.both;solo=offline&&!!m.solo;ready=!!m.ready;otherReady=!!m.otherReady}
   if(state==='lobby'){
    joinedAs=m.seat;
    if(m.kind==='full'||m.kind==='hoops')preferred=m.kind;
    if(m.actor&&m.actor!==hero){
     const h=party.characters.findIndex(c=>c.id===m.actor);
     if(h!==-1){hero=m.actor;party.select(h,pos,yaw,flight);dirty=true}
    }
    if(both&&!spawned){
     spawned=true;
     if(party.team){party.toggle(pos,yaw,flight);boom=4.49}
     if(m.seat===1)offsetGuest();
     if(walk)updateCamera()
    }
   }
   refresh();
   if(state==='play'&&!host.open)open('');
   if(state!=='lobby'||!both)dropPeer();
   if(state==='lobby'&&!host.open&&otherReady&&!ready&&before==='lobby')toast('朋友已经准备好，按 B 进入双人房间。')
  }
  if(m.op==='close')close(m.kind,m.court||0);
  if(m.op==='peer')receivePeer(m)
 });

 async function receivePeer(m){
  if(!linked||!both||!m.pose)return;
  const now=performance.now(),a=m.pose;
  poseIn={p:V(a.x,a.y,a.z),face:a.r,mode:a.mode,at:now,name:m.name};
  if(peerId===a.actor)return;
  const bio=party.characters.find(c=>c.id===a.actor);if(!bio)return;
  peerId=a.actor;
  try{
   const model=offline?await loader.parseAsync(await window.CampusInline.model(a.actor),''):await loader.loadAsync('/'+a.actor+'.glb');
   if(peerId!==a.actor){destroy(model.scene);return}
   if(livePeer)destroy(livePeer.model);
   const mixer=new T.AnimationMixer(model.scene);
   const actions=Object.fromEntries(model.animations.map(x=>[x.name,mixer.clipAction(x)]));
   model.scene.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.receiveShadow=true}});
   model.scene.position.copy(poseIn.p);model.scene.rotation.y=poseIn.face;actions.Idle.play();
   scene.add(model.scene);livePeer={model:model.scene,mixer,actions,h:bio.H,mode:'Idle'};
   dirty=true
  }catch{peerId=''}
 }
 function destroy(o){
  o.traverse(v=>{if(v.isMesh){
   if(v.isSkinnedMesh)v.skeleton.dispose();
   v.geometry.dispose();for(const m of Array.isArray(v.material)?v.material:[v.material]){m.map?.dispose();m.dispose()}
  }});o.removeFromParent()
 }
 function dropPeer(){
  if(livePeer){destroy(livePeer.model);livePeer=null}
  peerId='';poseIn=null;tag.hidden=true;dirty=true
 }
 function peerTick(t,dt){
  if(!linked||!both)return;
  if(t-lastFrame>78&&walk){
   const primary=party.primary;
   const pose={x:+pos.x.toFixed(3),y:+pos.y.toFixed(3),z:+pos.z.toFixed(3),r:+(third?primary.rot:Math.PI-yaw).toFixed(3),mode:waveUntil>t?'Wave':third?primary.mode:flight.airborne?'Hover':keys.size?'Walk':'Idle',actor:primary.id};
   const summary=JSON.stringify(pose);
   if(summary!==lastSent||t-lastFrame>780){post('pose',{pose});lastFrame=t;lastSent=summary}
  }
  if(!livePeer||!poseIn)return;
  const o=livePeer.model;
  if(t-poseIn.at>3300){dropPeer();return}
  const l=livePeer,goal=poseIn.p,dist=goal.distanceTo(o.position);
  if(dist>7)o.position.copy(goal);else o.position.lerp(goal,1-Math.exp(-dt*16));
  const gap=poseIn.face-o.rotation.y;o.rotation.y+=Math.atan2(Math.sin(gap),Math.cos(gap))*(1-Math.exp(-dt*12));
  const next=poseIn.mode;
  if(l.actions[next]&&l.mode!==next){l.actions[next].reset().play().crossFadeFrom(l.actions[l.mode],.17,false);l.mode=next}
  l.mixer.update(dt);o.visible=walk&&o.position.distanceTo(pos)>.26&&camera.position.distanceTo(o.position)>.7;
  const screen=o.position.clone().add(V(0,l.h+.35,0)).project(camera);
  tag.hidden=!o.visible||screen.z< -1||screen.z>=1||Math.abs(screen.x)>.966||Math.abs(screen.y)>.94||o.position.distanceTo(pos)>85;
  if(!tag.hidden){tag.style.left=((screen.x+1)*innerWidth*.5)+'px';tag.style.top=((1-screen.y)*innerHeight*.5)+'px';tag.textContent=poseIn.name+' · 朋友'}
  dirty=true
 }
 function drawMapPeer(ctx){
  if(!poseIn||!livePeer)return;
  const [u,v]=toGrid(livePeer.model.position);ctx.save();ctx.beginPath();ctx.arc(X(u),Z(v),15,0,Math.PI*2);ctx.fillStyle='#06745e';ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#f9fff5';ctx.stroke();ctx.restore()
 }
 function init(){
  refresh();
  if(!offline&&query.has('club')){
   if(query.has('place'))visit(query.get('place'),Number(query.get('court')||0));
   load('')
  }
 }
 function syncActor(){
  if(ready){toast('暂时只切换校园角色。要更改参赛角色，请先取消准备。');return}
  hero=party.primary.id;post('avatar',{avatar:hero})
 }
 return {init,nearby,syncActor,open,close,sidebar,visit,peerTick,drawMapPeer,get active(){return host.open||drawer.open},get closest(){return closest},get court(){return court},get linked(){return both},get remote(){return livePeer?.model?.position}}
})();
