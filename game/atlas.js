// All coordinates below are metre coordinates from the same navigation model.
const atlas=(()=>{
 const dialog=$('atlas'),input=$('query'),building=$('pickBuilding'),floor=$('pickFloor'),results=$('destinations'),can=$('plan'),g=can.getContext('2d');
 const all=[],outdoor=[],blocks=new Map(),byKey=new Map(),chinese='零一二三四五六七八九';
 const buildingOf=name=>name.replace(/楼(?:西南翼|南翼|北翼|北楼|南楼)$/,'楼');
 const norm=s=>s.normalize('NFKC').replace(/[二两]十([一二三四五六七八九])?(?=号|楼|层)/g,(_,x)=>String(20+(x?chinese.indexOf(x):0))).toLowerCase().replace(/十([一二三四五六七八九])?(?=号|楼|层)/g,(_,x)=>String(10+(x?chinese.indexOf(x):0))).replace(/[一二三四五六七八九]/g,a=>chinese.indexOf(a)).replace(/[·\s/.,。()（）_-]/g,'').replace(/(\d)(楼|f)/g,'$1层').replace(/号楼/g,'号').replace(/格物([12])号?/g,'格物$1').replace(/食堂/g,'食府');
 function register(a){
  all.push(a);byKey.set(a.key,a);
  const aliases=[a.key,a.build,a.label,a.build+' '+a.label,a.group,a.room?.parent||'',a.room?a.level+'层':'室外',a.room?'室内':'',a.build.includes('食府')?'食堂 餐厅 饭堂':'',a.build.includes('居 · ')||a.build.includes('公寓')?'宿舍 学生公寓 寝室':'',a.build==='大学生活动中心'?'大活':'',a.build.includes('校医院')?'门诊 医院':''];
  const num=a.key.match(/(?:^|· )(0?\d{3}[A-Z]?)(?= |$)/)?.[1];
  const dorm=a.build.match(/(\d+)号/)?.[1];
  if(num)aliases.push(num,a.build.replace(/楼$/,'')+num);
  if(dorm)aliases.push(dorm+'栋','宿舍'+dorm,'公寓'+dorm,dorm+'号楼');
  a.code=num||'';
  a.search=aliases.map(norm);
  if(a.room){
   if(!blocks.has(a.build))blocks.set(a.build,new Map());
   const block=blocks.get(a.build);
   if(!block.has(a.level))block.set(a.level,[]);
   block.get(a.level).push(a);
  }else outdoor.push(a);
 }
 for(const o of objects.filter(q=>q.userData.selectable)){
  const v=o.userData.center;
  register({key:o.name,build:buildingOf(o.name),label:o.name,group:o.userData.layer,level:0,point:[v.x,0,v.z],note:o.userData.note||'位置参考俯视影像。建筑尺度和外观细节有估算。'});
 }
 for(const [key,{room,stop}] of roomChoices){
  const build=buildingOf(room.parent),base=room.floors||[...new Set(room.stops.map(t=>t.point[1]))].sort((a,b)=>a-b);
  const h=base.reduce((a,b)=>Math.abs(a-stop.point[1])<Math.abs(b-stop.point[1])?a:b);
  const level=stop.level||Number(room.name.match(/· (\d+)F/)?.[1])||base.indexOf(h)+1;
  let label=key.replace(room.parent+' · ','').replace(/^\d+(F|号楼) · /,'').replace(/^\d+ 层/,'');
  const side=room.parent.slice(build.length);
  register({key,build,level,h:stop.level?base[level-1]:h,room,stop,point:stop.point,label:(side?side+' · ':'')+label,group:roomGroup(room),note:room.note});
 }
 const names=[...new Set(all.map(a=>a.build))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
 for(const name of names)building.add(new Option(name,name));
 function levels(b){
  const a=b?[...(blocks.get(b)?.keys()||[])]:[...new Set(all.map(e=>e.level).filter(Boolean))];
  return a.sort((a,b)=>a-b);
 }
 function filters(){
  floor.length=1;floor.add(new Option('室外','out'));
  const range=levels(building.value);
  if(range.length)floor.add(new Option('室内','in'));
  for(const n of range)floor.add(new Option(n+'F',String(n)));
  floor.value='';
 }
 let choices=[],selected=null,sheet=null,viewport={k:1,x:0,y:0},hits=[],scale=1,expect='';
 function sortRank(a){
  const q=norm(input.value);
  return a.search[0]===q?0:a.code&&norm(a.code)===q?1:a.build===expect?(a.room?2:1):a.room?(a.code?3:4):2;
 }
 function search(prefer=null){
  const terms=input.value.trim().split(/[\s,，]+/).map(norm).filter(Boolean),b=building.value,f=floor.value;
  choices=all.filter(a=>(!b||a.build===b)&&(!f||(f==='in'?!!a.room:f==='out'?!a.room:a.level===+f))&&terms.every(t=>a.search.some(s=>{
   if(/^\d+号$/.test(t))return s.match(/\d+号/)?.[0]===t;
   return s.includes(t);
  })));
  choices.sort((a,b)=>sortRank(a)-sortRank(b)||a.build.localeCompare(b.build,'zh-CN',{numeric:true})||a.level-b.level||a.label.localeCompare(b.label,'zh-CN',{numeric:true}));
  $('resultCount').textContent=choices.length+' 个地点';
  results.replaceChildren();
  const list=document.createDocumentFragment();
  for(const [i,a]of choices.entries()){
   const row=document.createElement('button');row.id='dest'+i;row.type='button';row.setAttribute('role','option');
   const main=document.createElement('b'),sub=document.createElement('small'),tag=document.createElement('span');
   main.textContent=a.label;sub.textContent=a.room?a.build:a.group;tag.textContent=a.room?a.level+'F':'室外';
   row.append(main,sub,tag);row.title=a.key;row.onclick=()=>choose(a);row.ondblclick=travel;row.tabIndex=-1;
   list.append(row);
  }
  if(!choices.length){
   const msg=document.createElement('p');msg.textContent='没有匹配的地点。试试单独输入房号，或重置筛选查看全部地点。';list.append(msg);
  }
  results.append(list);results.scrollTop=0;
  choose(choices.includes(prefer)?prefer:choices[0]);
 }
 function choose(a){
  selected=a||null;const i=choices.indexOf(a);
  for(const el of results.querySelectorAll('[aria-selected=true]')){el.setAttribute('aria-selected','false');el.tabIndex=-1}
  if(i>=0){
   const el=results.children[i];el.setAttribute('aria-selected','true');el.tabIndex=0;
   el.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const id=a?.room?a.build+'/'+a.level:'out';
  if(sheet?.id!==id){sheet=compose(a,id);viewport={k:1,x:0,y:0}}
  $('sheetTitle').textContent=a?.room?a.build+' · '+a.level+'F':'榆中校区';
  const tabs=$('floorList');tabs.replaceChildren();
  if(a){
   function tab(label,level){
    const btn=document.createElement('button');btn.textContent=label;
    if(a.level===level){btn.className='active';btn.setAttribute('aria-current','true')}
    btn.onclick=()=>switchFloor(a.build,level);tabs.appendChild(btn);
   }
   if(outdoor.some(q=>q.build===a.build))tab('室外',0);
   for(const n of levels(a.build))tab(n+'F',n);
   tabs.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  $('destinationName').textContent=a?.key||'暂未找到地点';
  $('destinationNote').textContent=a?.note||'可以在图上选点，或输入其他关键词。';
  $('travelTo').textContent=a?.room?'进入室内':'定位外景';$('travelTo').disabled=!a;
  $('sheetLegend').firstElementChild.textContent=a?.room?'模型楼层示意':'校园示意';
  $('sheetLegend').lastElementChild.textContent=a?.room?'非校方平面图':'点击地点预览';
  draw();
 }
 function switchFloor(b,n,a=null){
  input.value='';building.value=b;filters();floor.value=n?String(n):'out';search(a);
 }
 function compose(a,id){
  if(!a?.room)return {id,bounds:[(100-920)*S,(133-625)*S,(1630-920)*S,(1101-625)*S],markers:outdoor};
  const markers=blocks.get(a.build).get(a.level),zones=[...new Set(markers.map(t=>t.room))];
  const boxes=[],paths=[];
  for(const zone of zones){
   const local=zone.plans?.[a.level];
   if(local){for(const [x,z,X,Z] of local){boxes.push([x,z,X,Z]);paths.push([x,z,X,z,X,Z,x,Z])}continue}
   if(zone.contour)paths.push(zone.contour);
   for(const [x,y,z,X,Y,Z]of zone.boxes)if(y<=a.h+.72&&Y>a.h+.24){
    boxes.push([x,z,X,Z]);
    if(!zone.contour)paths.push([x,z,X,z,X,Z,x,Z]);
   }
  }
  const bounds=[Math.min(...boxes.map(b=>b[0])),Math.min(...boxes.map(b=>b[1])),Math.max(...boxes.map(b=>b[2])),Math.max(...boxes.map(b=>b[3]))];
  const lines=[[],[],[],[]],height=a.h;
  for(const o of nav.slice(bounds)){
   let cut=height;
   if(a.level===1&&a.room.seating&&o.kind===1){
    const u=(o.x+o.X)/2,v=(o.z+o.Z)/2;
    for(const [x,z0,z,X,y0,Z,d,r]of a.room.seating)if(u>=x&&u<=X&&v>=z&&v<Z){
     cut=Math.min(z0,y0+Math.ceil((Z-v)/d)*r);
    }
   }
   if(o.H<cut-.12||o.h>cut+2.22)continue;
   const p=o.kind===1?[o.x,o.z,o.X,o.z,o.X,o.Z,o.x,o.Z]:o.p;
   const cat=o.H<cut+.067?0:o.walk||o.kind===1&&o.step&&o.H<cut+2.2?1:o.H<cut+1.86?2:3;
   lines[cat].push(p);
  }
  return {id,bounds,paths,markers,lines};
 }
 function draw(){
  if(!dialog.open||!sheet)return;
  const w=can.clientWidth,h=can.clientHeight;if(!w||!h)return;
  const dp=Math.min(devicePixelRatio*1.38,2.5);
  can.width=Math.round(w*dp);can.height=Math.round(h*dp);g.setTransform(dp,0,0,dp,0,0);
  const [x,z,X,Z]=sheet.bounds,inside=sheet.id!=='out';
  const padding=inside?Math.min(52,h*.185,w*.14):Math.min(22,h*.124);
  const base=Math.min((w-padding*1.12)/(X-x),(h-padding*2)/(Z-z));
  scale=base*viewport.k;
  const cx=(x+X)/2,cz=(z+Z)/2;
  viewport.x=clip(viewport.x,-(X-x)*scale/2.05,(X-x)*scale/2.05);viewport.y=clip(viewport.y,-(Z-z)*scale/2.05,(Z-z)*scale/2.05);
  const px=x=>(x-cx)*scale+w/2+viewport.x,pz=z=>(z-cz)*scale+h/2+viewport.y;
  const path=p=>{g.moveTo(px(p[0]),pz(p[1]));for(let i=2;i<p.length;i+=2)g.lineTo(px(p[i]),pz(p[i+1]));g.closePath()};
  g.fillStyle=inside?'#e9efea':'#e1eae5';g.fillRect(0,0,w,h);
  if(inside){
   g.fillStyle='#cedcd6';
   for(let v=viewport.y%19;v<h;v+=19)for(let u=viewport.x%19;u<w;u+=19)g.fillRect(u,v,1.2,1.2);
   g.save();g.lineJoin='round';g.beginPath();for(const p of sheet.paths)path(p);
   g.fillStyle='#e3e5d8';g.fill();g.lineWidth=3;g.strokeStyle='#a8bdb4';g.stroke();g.clip();
   for(const [i,list]of sheet.lines.entries()){
    g.lineWidth=[.36,.7,.48,.59][i];g.fillStyle=['#fcfbf4','#f1dec1','#b5c6bc','#355752'][i];g.strokeStyle=['#fcfbf4','#ab8255','#90ab9e','#355752'][i];
    for(const p of list){g.beginPath();path(p);g.fill();g.stroke()}
   }
   g.restore();
  }else{
   g.drawImage(planGround,px(x),pz(z),(X-x)*scale,(Z-z)*scale);
  }
  // Scale, orientation, navigation markers and labels stay legible at any zoom.
  const font=' "Microsoft YaHei UI","PingFang SC",sans-serif';
  function circle(x,y,r,color,line=0){
   g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();
   if(line){g.lineWidth=line;g.strokeStyle='#fffffb';g.stroke()}
  }
  const taken=[[0,0,177,40],[w-61,0,w,62],[w-131,h-57,w,h],[0,h-47,111,h]],over=(x,y,w,h)=>taken.some(([a,b,c,d])=>x<c&&y<d&&x+w>a&&y+h>b);
  function caption(x,y,label,active){
   g.font='600 '+(active?12:11)+'px'+font;const ww=g.measureText(label).width+14,hh=22;
   for(const [u,v] of [[0,-28],[0,27],[ww/2+13,0],[-ww/2-13,0],[0,-45],[0,44]]){
    let a=clip(x+u-ww/2,4,w-ww-4),b=y+v-hh/2;
    if(b<5||b+hh>h-5||over(a-3,b-3,ww+6,hh+6))continue;
    if(Math.abs(v)>30){g.beginPath();g.moveTo(x,y+Math.sign(v)*10);g.lineTo(x,y+v-Math.sign(v)*10);g.lineWidth=1;g.strokeStyle='#986045';g.stroke()}
    g.beginPath();g.roundRect(a,b,ww,hh,6);g.fillStyle=active?'#ac502a':'#fdfef8f5';g.fill();
    g.fillStyle=active?'#fff':'#214744';g.textAlign='center';g.textBaseline='middle';g.fillText(label,a+ww/2,b+hh/2+.6);
    taken.push([a,b,a+ww,b+hh]);return [a,b,a+ww,b+hh];
   }
  }
  const active=walk&&(!inside||nav.interior(pos.x,pos.y,pos.z)&&sheet.markers.some(e=>e.room===nav.interior(pos.x,pos.y,pos.z)&&Math.abs(e.point[1]-pos.y)<2.14));
  hits=sheet.markers.map(a=>({a,x:px(a.point[0]),y:pz(a.point[2])})).filter(p=>p.x>=-6&&p.x<=w+6&&p.y>=-6&&p.y<=h+6);
  hits.sort((u,v)=>Number(v.a===selected)-Number(u.a===selected)||Number(!!v.a.code)-Number(!!u.a.code));
  for(const p of hits){
   const a=p.a,sel=a===selected;
   const small=a.code||a.label.replace(/ · (示意|对应待核|位置推演)$/,'').replace(/(示意|样板)$/,'').replace(/ · 通廊$/,'');
   if(!inside&&!sel&&!['图书馆','静心池','东门','南门','民康体育场','大学生活动中心','民美体育场'].includes(a.key)&&viewport.k<2.4)continue;
   if(inside&&!sel&&!a.code&&small.length>7&&viewport.k<1.7)continue;
   p.box=caption(p.x,p.y,small.length>12?small.slice(0,11)+'…':small,sel);
  }
  for(const p of [...hits].reverse()){
   const sel=p.a===selected;
   if(sel)circle(p.x,p.y,14,'#cb562333');
   circle(p.x,p.y,sel?8:inside?5:3.3,sel?'#c45b2d':'#1f665e',sel?2.6:inside?1.7:1);
  }
  if(active){
   const u=px(pos.x),v=pz(pos.z);
   g.save();g.translate(u,v);g.rotate(yaw);
   g.beginPath();g.moveTo(0,-17);g.lineTo(6,-7);g.lineTo(-6,-7);g.closePath();g.fillStyle='#247dc4';g.fill();g.restore();
   circle(u,v,4.8,'#267bc6',1.7);
  }
  g.textAlign='center';g.textBaseline='middle';g.fillStyle='#31584f';
  g.font='600 11px Arial';g.fillText('N',w-24,18);
  g.beginPath();g.moveTo(w-24,26);g.lineTo(w-17,44);g.lineTo(w-24,40);g.lineTo(w-31,44);g.closePath();g.fill();
  const m=[.2,.5,1,2,5,10,20,50,100,200,500].filter(t=>t*scale<Math.min(w*.2,81)).pop()||.1;
  g.textAlign='left';g.font='600 11px Arial';g.fillText(m+' m',14,h-28);
  g.strokeStyle='#335a50';g.beginPath();g.lineWidth=1.8;g.moveTo(14,h-19);g.lineTo(14,h-14);g.lineTo(14+m*scale,h-14);g.lineTo(14+m*scale,h-19);g.stroke();
 }

 function zoom(k,u=0,v=0){
  const old=viewport.k;viewport.k=clip(k,1,13);
  const q=viewport.k/old;viewport.x=q*viewport.x+(1-q)*u;viewport.y=q*viewport.y+(1-q)*v;
  if(viewport.k===1)viewport.x=viewport.y=0;draw();
 }
 $('enlarge').onclick=()=>zoom(viewport.k*1.55);
 $('reduce').onclick=()=>zoom(viewport.k/1.55);
 $('fitSheet').onclick=()=>zoom(1);
 can.onwheel=e=>{
  e.preventDefault();const r=can.getBoundingClientRect();zoom(viewport.k*Math.exp(-e.deltaY*.0019),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
 };
 const fingersOnPlan=new Map();let moved=0;
 const span=()=>{const [a,b]=fingersOnPlan.values();return Math.hypot(a.x-b.x,a.y-b.y)};
 can.onpointerdown=e=>{
  if(e.button!==0)return;
  can.setPointerCapture(e.pointerId);
  if(!fingersOnPlan.size)moved=0;else moved=99;
  fingersOnPlan.set(e.pointerId,{x:e.clientX,y:e.clientY});
 };
 can.onpointermove=e=>{
  const old=fingersOnPlan.get(e.pointerId);if(!old)return;
  const dx=e.clientX-old.x,dy=e.clientY-old.y;
  if(fingersOnPlan.size===2){
   const prev=span();old.x=e.clientX;old.y=e.clientY;
   const [a,b]=fingersOnPlan.values(),r=can.getBoundingClientRect();
   if(prev>4)zoom(viewport.k*span()/prev,(a.x+b.x-r.width)*.5-r.left,(a.y+b.y-r.height)*.5-r.top);
  }else{
   moved+=Math.hypot(dx,dy);old.x=e.clientX;old.y=e.clientY;
   if(moved>5){viewport.x+=dx;viewport.y+=dy;draw()}
  }
 };
 can.onpointercancel=can.onlostpointercapture=e=>fingersOnPlan.delete(e.pointerId);
 can.onpointerup=e=>{
  if(!fingersOnPlan.delete(e.pointerId)||moved>6)return;
  const r=can.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  const nearest=hits.map(p=>[p,Math.hypot(x-p.x,y-p.y)]).sort((a,b)=>a[1]-b[1])[0];
  const item=nearest&&nearest[1]<10?nearest[0]:hits.find(p=>p.box&&p.box[0]<x&&p.box[1]<y&&p.box[2]>x&&p.box[3]>y)||(nearest&&nearest[1]<18?nearest[0]:null);
  if(!item)return;
  if(choices.includes(item.a))choose(item.a);else switchFloor(item.a.build,item.a.level,item.a);
 };
 function reset(){building.value='';input.value='';filters();search();input.focus({preventScroll:true})}
 function open(local=false){
  release();detailsPanel(false);$('smallmap').classList.remove('expand');
  $('ui').hidden=false;$('tags').hidden=false;
  const room=walk?nav.interior(pos.x,pos.y,pos.z):null;
  const distance=s=>Math.hypot(pos.x-s.point[0],pos.z-s.point[2],(pos.y-s.point[1])*24);
  let nearby=room?byKey.get(room.stops.reduce((a,b)=>distance(a)<=distance(b)?a:b).name):byKey.get(current);
  if(!nearby||(!room&&nearby.room))nearby=byKey.get('图书馆');
  expect=nearby?.build||'';input.value='';sheet=null;
  dialog.showModal();
  if(local&&room&&nearby)switchFloor(nearby.build,nearby.level,nearby);
  else{building.value='';filters();search(nearby)}
  (local||coarse?$('closeAtlas'):input).focus({preventScroll:true});draw();
 }
 function travel(){
  const a=selected;if(!a)return;
  dialog.close();focus(a.key);stage.focus({preventScroll:true});dirty=true;
 }
 $('explore').onclick=()=>open(false);$('openFloor').onclick=()=>open(true);
 $('closeAtlas').onclick=()=>dialog.close();$('resetSearch').onclick=reset;$('travelTo').onclick=travel;
 dialog.onclose=()=>{fingersOnPlan.clear();stage.focus({preventScroll:true});dirty=true};
 dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();
 });
 input.oninput=()=>search();building.onchange=()=>{filters();search()};floor.onchange=()=>search();
 dialog.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||e.target.tagName==='SELECT')return;
  if(e.code==='Enter'&&(e.target===input||results.contains(e.target))){e.preventDefault();travel();return}
  if(['ArrowDown','ArrowUp'].includes(e.code)&&(e.target===input||results.contains(e.target))&&choices.length){
   e.preventDefault();const i=clip(choices.indexOf(selected)+(e.code==='ArrowDown'?1:-1),0,choices.length-1);
   choose(choices[i]);if(e.target!==input)results.children[i].focus({preventScroll:true});
  }
 });
 new ResizeObserver(draw).observe(can);
 return {open,get count(){return all.length},get selected(){return selected?.key},get size(){return choices.length},get hits(){return hits.map(p=>[p.a.key,p.x,p.y])},get sheets(){return [...blocks.values()].reduce((s,m)=>s+m.size,0)}};
})();
