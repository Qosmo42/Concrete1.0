// Campus cast. Source meshes and portraits are supplied by the project owner.
async function createParty(T,scene,loadGLB,unpack,nav,env){
 const sources=__ACTOR_TABLE__;
 if(window.CampusInline)window.CampusInline.actors=Object.fromEntries(sources.map(([key,name,h,img,data])=>[key,{img,data}]));
 const characters=[],root=new T.Group();
 const sunlight=new T.Vector3();
 function actorShadow(model,ground){
  const mats=new T.MeshBasicMaterial({
   color:0x293444,transparent:true,opacity:.274,side:T.DoubleSide,depthTest:true,
   depthWrite:false,stencilWrite:true,stencilFunc:T.NotEqualStencilFunc,
   stencilRef:3,stencilZPass:T.ReplaceStencilOp,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-2
  });
  mats.forceSinglePass=true;
  mats.onBeforeCompile=shader=>{
   shader.uniforms.footY=ground;shader.uniforms.sunVector={value:sunlight};
   shader.vertexShader='uniform vec3 sunVector; uniform float footY;\n'+shader.vertexShader.replace('#include <project_vertex>',[
    'vec4 shadowSource=modelMatrix*vec4(transformed,1.);',
    'vec3 onGnd=shadowSource.xyz-sunVector*(shadowSource.y-footY)/max(.20,sunVector.y);',
    'vec4 mvPosition=viewMatrix*vec4(onGnd,1.);',
    'gl_Position=projectionMatrix*mvPosition;'
   ].join('\n'));
  };
  mats.customProgramCacheKey=()=>'cast-shadows-v1';
  const list=[];model.traverse(n=>{if(n.isSkinnedMesh)list.push(n)});
  for(const mesh of list){
   const projected=mesh.clone(false);
   projected.name='投影_'+mesh.name;projected.material=mats;projected.renderOrder=17;
   projected.castShadow=false;projected.receiveShadow=false;projected.frustumCulled=false;
   mesh.parent.add(projected);
  }
  return {mats,list};
 }
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 root.name='校园漫游角色';root.visible=false;scene.add(root);
 let index=0,team=true,face=0,airPose=false,photoAngle=null;
 const formation=companionController(T,nav);
 let last=V(),still=true,walkTime=0;
 const shadowMap=(()=>{
  const c=document.createElement('canvas');c.width=c.height=96;
  const g=c.getContext('2d'),fill=g.createRadialGradient(48,48,0,48,48,48);
  fill.addColorStop(0,'rgba(29,26,18,.64)');fill.addColorStop(.32,'rgba(29,26,18,.48)');
  fill.addColorStop(.67,'rgba(29,26,18,.22)');fill.addColorStop(1,'rgba(29,26,18,0)');
  g.fillStyle=fill;g.fillRect(0,0,96,96);
  return new T.CanvasTexture(c)
 })();
 const disc=new T.PlaneGeometry(1,1),mat=new T.MeshBasicMaterial({map:shadowMap,transparent:true,opacity:.81,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
 for(let i=0;i<sources.length;i++){
  const [id,name,H,portrait,data]=sources[i];
  const gltf=await loadGLB(await unpack(data));
  let model=gltf.scene,holder=new T.Group(),mixer=new T.AnimationMixer(model);
  let shade=new T.Mesh(disc,mat);shade.rotation.x=-Math.PI/2;
  shade.scale.set(H*(i===1||i===2?.91:.72),H*.64,1);shade.position.y=.021;
  shade.renderOrder=20;
  // Screen-door fade avoids drawing an opaque companion across the camera in a doorway.
  // It only changes the main pass. Party positions, collisions and animations stay live.
  const visibility={value:1},processed=new Set();
  model.traverse(n=>{if(!n.isMesh)return;
   n.frustumCulled=false;n.castShadow=false;n.receiveShadow=true;
   for(const m of Array.isArray(n.material)?n.material:[n.material]){
    if(processed.has(m))continue;processed.add(m);
    m.onBeforeCompile=shader=>{
     shader.uniforms.actorVisibility=visibility;
     shader.fragmentShader='uniform float actorVisibility;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',[
      '#include <clipping_planes_fragment>',
      'if(actorVisibility < .9999){',
      ' float pattern=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));',
      ' if(pattern>=actorVisibility)discard;',
      '}'
     ].join('\n'));
    };
    m.customProgramCacheKey=()=>'camera-fade-v1';
   }
  });
  const floor={value:.18},shadow=actorShadow(model,floor);
  holder.name=name;holder.add(shade,model);root.add(holder);
  const actions={};
  for(const anim of gltf.animations)actions[anim.name]=mixer.clipAction(anim);
  // In a hover, allow just the waving arm to override its flight pose.
  const side=id==='mouse'?'R':'L';
  const salute=new T.AnimationClip('Salute',actions.Wave.getClip().duration,
   actions.Wave.getClip().tracks.filter(t=>t.name.startsWith('Arm_'+side+'.')||t.name.startsWith('Hand_'+side+'.')));
  const greeting=mixer.clipAction(salute);
  greeting.setLoop(T.LoopOnce,1);greeting.clampWhenFinished=true;
  const idle=actions.Idle;idle.play();idle.time=i*.483;
  const button=document.createElement('button');
  button.innerHTML='<img draggable="false" alt="" src="data:image/webp;base64,'+portrait+'"><span>'+(i+1)+'</span>';
  button.title=name+'  ·  '+(1+i);button.ariaLabel='切换为'+name;
  $('portraits').appendChild(button);
  characters.push({id,name,H,visibility,greeting,contact:contactRig(T,model,id,nav),floor,shadow,holder,model,shade,pos:V(),rot:0,actions,mixer,mode:'Idle',timer:0,stuck:0,good:true,button,speed:0});
  sources[i]=null;
 }
 function change(c,act,d=.163){
  if(c.mode===act)return;
  const prev=c.actions[c.mode],next=c.actions[act];
  if(!next)return;
  next.reset();
  if((act==='Walk'||act==='Run')&&(c.mode==='Walk'||c.mode==='Run'))
   next.time=(prev.time/prev.getClip().duration%1)*next.getClip().duration;
  next.enabled=true;next.setEffectiveWeight(1);next.setEffectiveTimeScale(1);
  if(act==='Wave'){next.setLoop(T.LoopOnce,1);next.clampWhenFinished=true}
  else next.setLoop(T.LoopRepeat,Infinity);
  next.play();if(prev&&d>0)next.crossFadeFrom(prev,d,false);else if(prev)prev.stop();
  c.mode=act;
 }
 function wave(){
  for(const c of characters){
   if(!c.holder.visible)continue;
   if(airPose){
    if(c.mode==='Hover'){c.greeting.reset().setEffectiveWeight(3).fadeIn(.16).play();c.timer=2.13}
    continue
   }
   c.actions.Wave.reset();change(c,'Wave',.193);c.timer=2.015;
  }
 }
 function pose(c,dt,d,heading){
  if(d>.035)c.timer=0;
  c.timer=Math.max(0,c.timer-dt);
  c.speed+=(d-c.speed)*(1-Math.exp(-dt*16));
  let mode=c.timer>0?'Wave':c.speed>.14?c.speed>2.54?'Run':'Walk':'Idle';
  change(c,mode);
  if(mode==='Walk'||mode==='Run')c.actions[mode].timeScale=T.MathUtils.clamp(c.speed/(mode==='Run'?3.6:1.45),.70,1.53);
  if(heading!=null){
   const a=heading-c.rot;
   c.rot+=Math.atan2(Math.sin(a),Math.cos(a))*(1-Math.exp(-dt*13));
  }
  c.holder.position.copy(c.pos);c.model.rotation.y=c.rot;c.floor.value=c.pos.y+.018;
  c.contact.restore();c.mixer.update(dt);c.contact.adjust(c,dt);
 }
 const other=()=>[1,2,3,4].map(n=>characters[(n+index)%5]);

 function ui(){
  const now=characters[index];
  $('leader').textContent=now.name;
  for(const c of characters){c.button.classList.toggle('selected',c===now);c.button.setAttribute('aria-pressed',String(c===now))}
  $('teamMode').setAttribute('aria-pressed',String(team));$('teamMode').textContent=team?'五人同行':'单人漫游';
  $('teamMode').title=team?'切换到单人模式':'让其他四个角色加入';
 }
 function arrange(p,yaw,faceCamera=true){
  if(airPose){
   airPose=false;photoAngle=null;
   for(const c of characters){
    c.contact.restore();c.greeting.stop();c.mixer.stopAllAction();
    c.actions.Idle.reset().play();c.mode='Idle';c.actions.Idle.time=.3*characters.indexOf(c);
    c.model.rotation.set(0,0,0);c.shade.visible=true;
    c.shadow.mats.visible=$("shadows").checked&&$("quality").value!=="low";
   }
  }
  face=Math.PI-yaw;last.copy(p);still=faceCamera;walkTime=0;
  const primary=characters[index];
  primary.pos.copy(p);primary.holder.visible=true;primary.rot=faceCamera?-yaw:face;
  primary.speed=0;primary.timer=0;primary.stuck=0;primary.good=true;pose(primary,0,0,null);
  let occupied=[p.clone()],waiting=nav.waiting(p);
  for(const [i,c] of other().entries()){
   let side=(i%2?1:-1),col=Math.floor(i/2)+1;
   c.good=false;c.stuck=0;c.speed=0;c.timer=0;
   for(const [r,z] of [[1.158*col*side,-.21*col],[1.14*col*side,.38*col],[.93*col*side,-.63*col],[side*.66,-1.13*col],[side*.69,1.1*col],[side*.48,-2.14*(col+.38)],[side*.48,1.98*col],[side*.98,2.97*(col+.43)]]){
    let x=p.x+Math.cos(yaw)*r+Math.sin(yaw)*z,w=p.z+Math.sin(yaw)*r-Math.cos(yaw)*z;
    const y=nav.interior(p.x,p.y,p.z)?nav.surface(x,w,p.y,.331):nav.standing(x,w,.331);
    if(y<0||Math.abs(y-p.y)>.42||occupied.some(q=>Math.hypot(q.x-x,q.z-w)<.852))continue;
    let test=p.clone();nav.advance(test,x-p.x,w-p.z);
    if(Math.hypot(test.x-x,test.z-w)>.12)continue;
    c.pos.set(x,y,w);c.good=true;occupied.push(c.pos.clone());break;
   }
   // In a classroom centre aisle the only clear footfalls may lie on a single line.
   if(!c.good){
    outer:for(let n=1;n<=5;n++)for(const q of [1,-1])for(const s of [0,.157*side,-.21*side]){
     const a=q*n*1.036;
     const x=p.x+Math.cos(yaw)*s+Math.sin(yaw)*a,w=p.z+Math.sin(yaw)*s-Math.cos(yaw)*a;
     if(occupied.some(b=>Math.hypot(b.x-x,b.z-w)<.864))continue;
     const t=p.clone();nav.advance(t,x-p.x,w-p.z);
     if(Math.hypot(t.x-x,t.z-w)>.043||nav.surface(t.x,t.z,t.y,.303)<0)continue;
     c.good=true;c.pos.copy(t);occupied.push(t.clone());break outer;
    }
   }
   if(waiting){
    const [x,y,z]=waiting[i];
    if(nav.surface(x,z,y,.325)>=0){c.good=true;c.pos.set(x,y,z)}
   }
   c.holder.visible=team&&c.good;c.rot=primary.rot+side*(faceCamera?-.006:.01);pose(c,0,0,null);
  }
  formation.reset(p,other(),face);ui();
 }
 function select(n,p,yaw,f=null){
  if(n<0||n>=characters.length)return;
  index=n;if(f?.airborne){soar(p,f,0,yaw);ui()}else arrange(p,yaw,true);
 }
 function toggle(p,yaw,f=null){
  team=!team;f?.regroup(p,yaw,team);if(f?.airborne){soar(p,f,0,yaw);ui()}else arrange(p,yaw,true)
 }
 function animate(p,feet,dt,yaw){
  if(!root.visible)return;
  // An occasional slow render frame must never let a companion take a
  // metre-long step into a neighbour. Advance collision and pose together.
  const n=Math.max(1,Math.ceil(dt/.0325));
  if(n===1||Math.hypot(p.x-last.x,p.z-last.z)<.00002){sampleParty(p,dt,yaw);return}
  const q=last.clone(),dx=(p.x-q.x)/n,dz=(p.z-q.z)/n;
  for(let i=1;i<n;i++){
   nav.advance(q,dx,dz);sampleParty(q,dt/n,yaw);
  }
  sampleParty(p,dt/n,yaw)
 }
 function sampleParty(p,dt,yaw){
  if(!root.visible)return;
  sunlight.copy(env.sun.position).sub(env.sun.target.position).normalize();
  for(let c of characters)c.shadow.mats.visible=$("shadows").checked&&$("quality").value!=="low";
  const hero=characters[index],dist=Math.hypot(p.x-last.x,p.z-last.z);
  const moving=dist>.0001;
  if(moving){
   face=Math.atan2(p.x-last.x,p.z-last.z);walkTime=0;still=false;
  }else walkTime+=dt;
  hero.pos.copy(p);last.copy(p);pose(hero,dt,dist/Math.max(.01,dt),moving?face:null);
  if(!team)return;
  if(still){
   for(const c of other())if(c.good)pose(c,dt,0,null);
  }else formation.follow(p,hero,other(),face,dt,dist/Math.max(dt,.004),walkTime,pose);
 }
 function soar(p,f,dt,look){
  // Rotate one V formation about the leader. No ground re-pathing or
  // per-foot IK in mid-air, including during a perspective change.
  const cruise=f.speed>2.8;
  if(cruise||f.landing)photoAngle=null;
  const before=airPose;
  airPose=true;
  const touchdown=f.phase==='land'?Math.min(1,Math.max(0,(p.y-f.goal.y)/4)):1;
  const room=f.read(p.x,p.z,2);
  const space=T.MathUtils.clamp((p.y-room-.7)/3,0,1);
  const k=Math.min(touchdown,space,Math.min(1,f.age*1.35));
  const face=photoAngle??f.heading;
  let dir=f.heading;
  if(f.phase==='land'){
   const offset=Math.PI-f.startYaw-dir;
   dir+=Math.atan2(Math.sin(offset),Math.cos(offset))*(1-touchdown);
  }
  const a=Math.sin(dir),b=Math.cos(dir);
  let j=-1;
  for(const c of [characters[index],...other()]){
   const lead=j===-1,s=j%2?1:-1,col=lead?0:1+(j>>1);
   const across=s*col*(1.22+.15*k),aft=col*(.51+.275*k);
   c.pos.set(p.x-b*across-a*aft,p.y+col*.094*k-across*f.bank*.5,p.z+a*across-b*aft);
   c.holder.visible=lead||team;
   c.stuck=0;c.good=true;c.speed=f.speed;
   c.shade.visible=false;c.shadow.mats.visible=false;
   c.holder.position.copy(c.pos);c.contact.restore();
   let goal=face+(lead?0:s*.028);
   if(!before||!dt||!c.airLast)c.rot=goal;
   else c.rot+=Math.atan2(Math.sin(goal-c.rot),Math.cos(goal-c.rot))*(1-Math.exp(-dt*14));
   c.model.rotation.set(0,c.rot,f.bank,'YXZ');
   const mode=cruise?'Fly':'Hover',swapped=mode!==c.mode;
   if(!before)c.timer=0;
   if(c.timer>0){
    c.timer=Math.max(0,c.timer-dt);
    if(cruise||c.timer<=0){c.timer=0;c.greeting.stop()}
    else if(c.timer<.2)c.greeting.setEffectiveWeight(c.timer*15);
   }
   change(c,mode,dt?.212:0);
   if(swapped)c.actions[mode].time=((j+2)*.294)%c.actions[mode].getClip().duration;
   c.actions[mode].timeScale=cruise?.84+Math.min(f.speed/52,.75):1;
   c.mixer.update(dt);c.airLast=true;j++;
  }
  last.copy(p);
 }
 function faceCamera(p,yaw,f=null){
  if(f?.airborne){photoAngle=-yaw;soar(p,f,0,yaw);wave();return}
  arrange(p,yaw,true);wave()
 }
 ui();
 return {root,characters,arrange,select,toggle,animate,soar,faceCamera,wave,
  get team(){return team},get index(){return index},get primary(){return characters[index]}};
}
