'use strict';
(()=>{
const $=id=>document.getElementById(id),{icon,crest}=ClubArt,{GAMES}=CampusRules;
const cfg=window.CampusConfig,local=window.CampusLocal,isLocal=!!local||['127.0.0.1','localhost'].includes(location.hostname),embedded=window!==parent;
const qs=new URLSearchParams(location.search);
const profile={frog:['奶蛙','#dcebd4'],mouse:['奶鼠','#fae6b9'],little:['小奶蛙','#f8ebc5'],pink:['普通奶粉','#f7d9dd'],soy:['豆奶','#ebe1dc']};
const tiles={volleyball:'#d6e7ef',tennis:'#e3efbd',pingpong:'#ffded4',badminton:'#c6e7cd',hoops:'#ffe2b9',full:'#ffddc9',landlord:'#cbdfea',chess:'#ffe4b8',gomoku:'#eee0bd'};
const messages=['准备好啦','慢慢来','好球！','下得漂亮','稍等一下','再来一局','换个项目吧','下次再玩'];
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const call=(k,text,cls='ghost',extra='')=>'<button class="'+cls+'" data-do="'+k+'" '+extra+'>'+text+'</button>';
const hide=(id,on=true)=>$(id).hidden=on;
function text(id,value){if($(id).textContent!==String(value))$(id).textContent=value}
const store={get(k){try{return sessionStorage.getItem('campus.club.'+k)}catch{return null}},set(k,v){try{if(v==null)sessionStorage.removeItem('campus.club.'+k);else sessionStorage.setItem('campus.club.'+k,String(v))}catch{}}};
let room=null,ws,online=false,wait=0,tryTimer=0,localStart=!!local||qs.has('host')&&isLocal;
let saved=local?null:store.get('seat'),pin=location.hash.slice(1),guestSeed=/^\d{6}$/.test(pin)?pin:'',returning=!!saved;
let opened=0,flashTimer,speechTimer,lastProfile='',lastInvite='',lastBeat=0,ms=0,connectCount=0;
let loading=false,prepared='',requested='',playing=0,arrived=false,loadId=0;
let pendingPick='',panel='',audioOK=store.get('mute')!=='yes',ac,seenEvent=-1,lastStep=-1,usedNetwork=false,linkIndex=0;
let lastResult=-1,reviewed=false,qrMarkup='',goBack=false;
let atEvent=!!(cfg?.kind||qs.get('venue'));
const d=$('dialog'),me=()=>room?.seat??0,friend=()=>1-me(),player=()=>room.players[me()];
const mine=()=>me()===0,kind=()=>room?.kind,useGame=()=>GAMES[kind()],game=()=>room?.game;
const actor=(a,cls='face')=>'<div class="'+cls+'" style="background:'+profile[a][1]+'"><img alt="'+profile[a][0]+'" src="'+a+'.webp"></div>';
const vars={$,icon,crest,esc,call,room:()=>room,me,game,kind,actor,send,toast,act,playTone,hide,text,modal:()=>d.open,field:()=>scene,blocked:()=>!online||d.open||!arrived||room?.stage!=='play'||frozen()};
let scene=null;
const rally=ClubRallies(vars);vars.rally=rally;
const five=ClubFive(vars);vars.five=five;
const tables=ClubTable(vars),court=ClubCourt(vars);
const direct=local&&window.CampusDirect({$,api:local,room:()=>room,me,text,hide,show,call,dismiss,toast,panel:()=>panel,map,renderLobby,tellParent});
let wantGame=cfg?.kind||'',wantCourt=cfg?.court||0,autoGo=!!cfg?.quick,autoWait=false;
document.querySelectorAll('i[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
function tellParent(op,extra={}){if(embedded)parent.postMessage({club:true,op,...extra},local?'*':location.origin)}
function icons(){for(const b of document.querySelectorAll('[data-do="audio"]')){b.innerHTML=icon(audioOK?'volume':'mute');b.title=audioOK?'关闭声音':'开启声音'}}
function initAudio(){
 if(!audioOK)return;
 try{ac??=new(window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume().catch(()=>{})}catch{}
}
let shuttleSounds;
function strikeAudio(stroke){
 // Short string resonance and filtered air, followed by two early gym reflections.
 const hard=stroke==='扣杀',soft=stroke==='吊球'||stroke==='发球';
 const hit=hard?'smash':soft?'drop':'clear';
 shuttleSounds??=new Map();
 if(!shuttleSounds.has(hit)){
  const rate=ac.sampleRate,len=Math.round(rate*.225),sound=ac.createBuffer(1,len,rate);
  const samples=sound.getChannelData(0),hz=hard?1227:soft?924:1071;
  const gain=hard?.44:soft?.228:.32;
  let prev=0,air=0,seed=39237;
  for(let j=0;j<len;j++){
   const t=j/rate,phase=2*Math.PI*hz*t;
   seed=Math.imul(seed,1664525)+1013904223|0;
   const noise=seed/2147483648,hi=noise-prev;prev=noise;air=air*.84+noise*.16;
   const tap=.32*Math.sin(phase)*Math.exp(-t*106)+.26*Math.sin(phase*1.57)*Math.exp(-t*136)+.24*Math.sin(phase*.282)*Math.exp(-t*66);
   const hiss=.48*hi*Math.exp(-t*226)+.53*air*Math.exp(-t*26);
   samples[j]=gain*(tap+hiss)*Math.min(t*2500,1)
  }
  for(const [offset,scale]of [[.033,.156],[.063,.086],[.095,.062]]){
   const d=Math.round(rate*offset);
   for(let j=len-1;j>=d;j--)samples[j]+=samples[j-d]*scale
  }
  shuttleSounds.set(hit,sound)
 }
 const src=ac.createBufferSource();src.buffer=shuttleSounds.get(hit);
 src.playbackRate.value=1+.016*Math.sin(game()?.t||0);src.connect(ac.destination);src.start();
}
// Synthesised court sounds. A short initial impulse excites the shell, stringbed
// or metal hoop. Small reflections are omitted on the outdoor tennis courts.
const impactCache=new Map();
const impacts={
 bat:[977,64,.29,2.26,.27,.41,.013],table:[612,82,.212,2.82,.24,.51,.011],
 string:[333,37,.36,1.64,.28,.25,.023],court:[177,51,.255,2.07,.26,.27,.027],
 volley:[154,31,.29,2.53,.48,.31,.039],palm:[232,44,.22,2.42,.45,.33,.018],
 bounce:[97,26,.187,1.632,.27,.224,.047],rim:[496,13,.16,2.753,.4,.07,.015],
 board:[126,30,.24,2.34,.275,.31,.026],catch:[206,38,.168,1.731,.296,.413,.022],
 net:[0,18,.58,0,0,0,.09],release:[0,33,.27,0,0,0,.052]
};
function courtSound(name){
 const g=game(),kind=g?.kind;if(!g)return false;
 const rally=kind==='tennis'||kind==='pingpong'||kind==='volleyball';
 const hoops=kind==='hoops'||kind==='full';
 const label=g.event?.txt||'',hard=/扣|强|快|大力|平击/.test(label),soft=/吊|短|削|搓|二传/.test(label);
 let sound;
 if(rally&&name==='hit')sound=kind==='tennis'?'string':kind==='pingpong'?'bat':hard||/发球|拦网/.test(label)?'volley':'palm';
 if(rally&&name==='dribble')sound=kind==='pingpong'?'table':'court';
 if(hoops)sound=({dribble:'bounce',rim:'rim',swish:'release',wood:'board',check:'palm',score:'net',pass:'catch',turn:'catch'})[name];
 if(!sound)return false;
 const outdoor=kind==='tennis',cacheKey=sound+(outdoor?'-outside':'');
 if(!impactCache.has(cacheKey)){
  const [base,decay,gain,harmonic,body,click,air]=impacts[sound];
  const rate=ac.sampleRate,len=Math.round(rate*(sound==='rim'?.54:.32));
  const buffer=ac.createBuffer(1,len,rate),samples=buffer.getChannelData(0);
  let seed=8037,prev=0,low=0,softAir=0;
  for(let j=0;j<len;j++){
   const t=j/rate;
   seed=Math.imul(seed,1664525)+1013904223|0;
   const noise=seed/2147483648,hi=noise-prev;prev=noise;
   low+=.285*(noise-low);softAir+=.09*(low-softAir);
   const pressure=base<500&&sound!=='rim'?.00193*(1-Math.exp(-156*t)):.000162*(1-Math.exp(-88*t));
   const phase=2*Math.PI*base*(t+pressure);
   const tone=(.782*Math.sin(phase)+body*Math.sin(harmonic*phase+.089)*Math.exp(-t*decay*.44)+.168*Math.sin(phase*3.72)*Math.exp(-86*t))*Math.exp(-t*decay);
   const crack=(hi*.77+.45*noise)*click*Math.exp(-t*218);
   const rustle=(low*.72+softAir*.66+hi*.051)*Math.exp(-t/air)*(base?.52:.83+.36*Math.sin(t*183));
   samples[j]=gain*(tone+crack+rustle)*Math.min(1,t*(base?2850:162))*Math.min(1,(len-j)/(rate*.011))
  }
  if(!outdoor)for(const [delay,alpha]of [[.024,.136],[.048,.095],[.083,.046]]){
   const offset=Math.round(delay*rate);
   for(let j=len-1;j>=offset;j--)samples[j]+=samples[j-offset]*alpha
  }
  impactCache.set(cacheKey,buffer)
 }
 const src=ac.createBufferSource(),gain=ac.createGain();
 src.buffer=impactCache.get(cacheKey);
 const stroke=name==='hit',near=hoops||g.event?.by===me();
 gain.gain.value=(near?1:.82)*(stroke&&hard?1.23:stroke&&soft?.767:1);
 src.playbackRate.value=(stroke&&hard?1.13:stroke&&soft?.93:1)+.027*Math.sin(g.t*37);
 src.connect(gain);
 if(ac.createStereoPanner){
  const p=ac.createStereoPanner(),factor=kind==='pingpong'?.72:hoops?.042:.114;
  p.pan.value=Math.min(.63,Math.max(-.63,(hoops?g.b.z:g.b.x*(me()?-1:1))*factor));gain.connect(p);p.connect(ac.destination)
 }else gain.connect(ac.destination);
 src.start();
 return name!=='score'
}
function playTone(name){
 if(!audioOK||!ac||ac.state!=='running')return;
 try{
  if(name==='hit'&&kind()==='badminton'){strikeAudio(game()?.event?.txt);return}
  if(courtSound(name))return;
  const notes={tap:[440,.046,.024],wood:[260,.071,.055],deal:[680,.042,.037],beep:[720,.072,.041],swish:[1110,.086,.036],rim:[552,.155,.056],dribble:[108,.108,.063],hit:[499,.083,.045],ready:[554,.117,.036],check:[359,.17,.04],wrong:[165,.109,.03]};
  const jingle=name==='win'?[523.25,659.26,784,1046.5]:name==='end'?[392,329,294]:name==='score'?[523,784,990]:name==='turn'?[494,659]:null;
  const [f,dur,v]=jingle?[0,.19,.034]:notes[name]||notes.tap;
  (jingle||[f]).forEach((freq,i)=>{
   const o=ac.createOscillator(),gain=ac.createGain(),t=ac.currentTime+i*.105;
   o.type=jingle||name==='beep'?'sine':'triangle';
   o.frequency.setValueAtTime(freq,t);if(!jingle)o.frequency.exponentialRampToValueAtTime(freq*(name==='dribble'?.42:name==='hit'?.24:.86),t+dur);
   gain.gain.setValueAtTime(.00001,t);gain.gain.exponentialRampToValueAtTime(v,t+.005);gain.gain.exponentialRampToValueAtTime(.0001,t+dur);
   o.connect(gain);gain.connect(ac.destination);o.start(t);o.stop(t+dur+.015)
  })
 }catch{}
}
document.addEventListener('pointerdown',initAudio,{passive:true});document.addEventListener('keydown',initAudio);
function toast(s,time=2250){
 clearTimeout(flashTimer);text('flash',s);hide('flash',false);flashTimer=setTimeout(()=>hide('flash'),time);
 if(d.open){const tip=d.querySelector('.tip');if(tip)tip.textContent=s}
}
function speech(i,msg){
 clearTimeout(speechTimer);text('speech',(i===me()?'我':room.players[i]?.name||'朋友')+'　'+msg);hide('speech',false);speechTimer=setTimeout(()=>hide('speech'),2400);playTone('ready')
}
function send(op,options={}){
 if(!ws||ws.readyState!==1)return;
 ws.send(JSON.stringify({op,mid:room?.mid,...options}))
}
function act(op,data={}){if(room?.game)send(op,{step:game().step,...data})}
function show(id,title,body,foot='',lock=false){
 if(room?.stage==='play')court.release();
 panel=id;d.dataset.id=id;d.dataset.lock=lock?'1':'0';
 d.innerHTML='<header><h2>'+title+'</h2>'+(lock?'':call('close',icon('close'),'','aria-label="关闭"'))+'</header>'+body+'<p class="tip" aria-live="polite"></p>'+(foot?'<footer>'+foot+'</footer>':'');
 if(!d.open)d.showModal();
 d.scrollTop=0;
}
function dismiss(){panel='';if(d.open)d.close()}
d.addEventListener('cancel',e=>{if(d.dataset.lock==='1')e.preventDefault();else panel=''});
d.addEventListener('click',e=>{if(e.target===d&&!d.dataset.lock?.startsWith('1')){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss()}});
function setOnline(value){
 online=value;$('link').parentElement.classList.toggle('off',!value);text('link',value?'已连接':'重连中');
 hide('network',value);$('network').querySelector('button').hidden=value||wait<2;
 if(!value)court.release()
}
function noSeat(reason=''){
 returning=false;saved=null;store.set('seat',null);room=null;pendingPick='';leaveArena();
 dismiss();hide('lounge');hide('mapBtn',!embedded);hide('join',false);hide('hostBtn',!isLocal);hide('joinError',!reason);
 text('joinError',reason);$('nick').value=store.get('name')||'同学 2';$('code').value=guestSeed;
 $('joinBtn').disabled=false;tellParent('status',{state:'join'})
}
function join(host=false){
 if(!online){connect();return}
 $('joinBtn').disabled=true;hide('joinError');
 const name=(host?store.get('name')||'同学 1':$('nick').value.trim()||'同学 2');
 send('join',{host,pin:$('code').value,avatar:store.get('avatar')||(host?'frog':'mouse'),name})
}
function connect(){
 clearTimeout(tryTimer);
 if(ws&&ws.readyState<2){ws.onclose=null;ws.close()}
 const s=local?local.connect():new WebSocket((location.protocol==='https:'?'wss':'ws')+'://'+location.host+'/play');ws=s;
 connectCount++;
 s.onopen=()=>{
  if(s!==ws)return;
  wait=0;setOnline(true);usedNetwork=true;lastBeat=performance.now();
  if(saved){returning=true;send('join',{token:saved})}
  else if(localStart){localStart=false;join(true)}
  else {noSeat();if(guestSeed){join(false);guestSeed=''}}
 };
 s.onmessage=e=>{
  if(s!==ws)return;
  const m=JSON.parse(e.data);lastBeat=performance.now();
  switch(m.type){
   case 'welcome':
    saved=m.token;if(!local)store.set('seat',saved);returning=false;guestSeed='';
    if(location.hash)history.replaceState(null,'',location.pathname+location.search);
    break;
   case 'pong':
    if(local?.solo){text('link','单人模式');break}
    ms=Math.round(performance.now()-m.time);if(room)text('link',ms>999?'已连接':ms+' ms');break;
   case 'room':receive(m);break;
   case 'frame':
    if(room&&m.mid===room.mid&&room.stage==='play'&&m.game.kind===room.kind){
     room.game=m.game;room.delay=m.delay;renderFrame()
    }break;
   case 'peer':tellParent('peer',{pose:m.pose,name:m.name});break;
   case 'say':if(room)speech(m.i,messages[m.id]);break;
   case 'error':
    if(!room||['expired','busy','closed'].includes(m.code)){
     const typed=!room&&['pin','wait','busy'].includes(m.code)?$('nick').value.trim():'';
     noSeat(m.txt);if(typed)$('nick').value=typed;
     if(m.code==='pin')$('code').focus()
    }else toast(m.txt);break;
   case 'bye':noSeat(m.txt);break
  }
 };
 s.onclose=()=>{
  if(s!==ws)return;
  setOnline(false);wait++;
  tryTimer=setTimeout(connect,Math.min(4300,420*Math.pow(1.55,wait)))
 };
 s.onerror=()=>{}
}
setInterval(()=>{
 if(ws?.readyState===1){
  if(performance.now()-lastBeat>15400){connect();return}
  send('ping',{time:performance.now()})
 }
},2800);
window.addEventListener('online',()=>{if(!online)connect()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)court.release();else if(!online)connect();else if(room)send('sync')});
$('joinForm').onsubmit=e=>{e.preventDefault();if(!/^\d{6}$/.test($('code').value)){hide('joinError',false);text('joinError','请输入房主页面上的六位数字');return}join(false)};
$('code').oninput=()=>{$('code').value=$('code').value.replace(/\D/g,'')};
$('hostBtn').onclick=()=>join(true);
function inviteURL(){
 if(!room?.links?.length)return '';
 const link=room.links[linkIndex]||room.links[0];
 return link.addr+'#'+room.pin
}
function invite(){
 if(!mine())return;
 const config=JSON.stringify([room.links,room.pin,linkIndex]);
 if(lastInvite===config)return;lastInvite=config;
 let enabled=!!room.links.length;hide('localOnly',enabled);$('qr').hidden=!enabled;$('links').parentElement.hidden=!enabled;
 text('pin',room.pin);
 if(enabled){
  linkIndex=Math.min(linkIndex,room.links.length-1);
  $('links').replaceChildren(...room.links.map((a,i)=>new Option(a.addr+'　'+a.name,i,i===linkIndex,i===linkIndex)));
  const q=qrcode(0,'M');q.addData(inviteURL());q.make();
  qrMarkup=q.createSvgTag({cellSize:5,margin:16,scalable:true});$('qr').innerHTML=qrMarkup
 }
}
$('links').onchange=e=>{linkIndex=Number(e.target.value);invite()};
async function copyURL(){
 const s=inviteURL();
 try{await navigator.clipboard.writeText(s);toast('已复制包含房间码的邀请链接')}
 catch{
  const x=document.createElement('input');x.value=s;document.body.appendChild(x);x.select();let ok=false;
  try{ok=document.execCommand('copy')}catch{}x.remove();
  if(ok)toast('已复制邀请链接');else show('link','邀请链接','<input readonly value="'+esc(s)+'">')
 }
}
function options(){
 $('options').innerHTML=Object.entries(GAMES).map(([k,g])=>'<button data-do="pick" data-kind="'+k+'" class="choice" style="--tile:'+tiles[k]+'"><div class="badge">'+crest(k)+'</div><div><b>'+(k==='hoops'?'半场篮球':g.title)+'</b><span>'+g.tag+'</span><small>'+icon('pin')+g.site+' '+(g.sport?'':g.place.split(' ')[0])+'</small></div><i class="tick">'+icon('check')+'</i></button>').join('');
 $('avatars').innerHTML=Object.entries(profile).map(([k,[n,c]])=>'<button data-do="avatar" data-actor="'+k+'" style="--a:'+c+'"><img src="'+k+'.webp" alt=""><span>'+n+'</span></button>').join('')
}
function renderLobby(){
 const i=me(),p=player(),q=room.players[friend()],data=useGame();
 hide('join');hide('lounge',false);hide('mapBtn',!embedded&&!room.hasMap);hide('invite',!mine()||!!q);hide('rounds',mine()&&!q);hide('releaseSeat',!mine()||!q);
 if(!q&&!local)invite();
 text('members',room.players.filter(k=>k?.online).length+' / 2');
 $('seats').innerHTML=room.players.map((r,k)=>{
  const stat=r?.online?r.ready?'已准备':'未准备':r?'重连中':'等候加入';
  return '<div class="seat">'+(r?actor(r.avatar):'<div class="face none">'+icon('plus')+'</div>')+
   '<div><strong>'+esc(r?.name||'空位')+(i===k?' · 我':'')+'</strong><small>'+(k?'朋友席':'房主')+(r?' · '+profile[r.avatar][0]:'')+'<span class="compactStat"> · '+stat+'</span></small></div><div class="state '+(r?.ready?'':'off')+'"><b></b><span>'+stat+'</span></div></div>'
 }).join('');
 for(const b of $('avatars').children){
  const on=b.dataset.actor===p.avatar;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));b.disabled=p.ready||loading
 }
 $('profile').querySelector('button').disabled=p.ready||loading;
 text('chooseTitle',mine()?'选择项目':'房主选定的项目');
 text('bannerHint',!q?'等一位朋友加入':q.ready?'朋友已准备就绪':mine()?'选好项目，一起出发':'点其他项目可提议');
 for(const b of $('options').children){
  const on=b.dataset.kind===room.kind;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=loading
 }
 five.lobby();rally.lobby();
 text('chosen',kind()==='full'?(room.fullMode==='coop'?'全场篮球 · 同队合作':'全场篮球 · 各带一队'):data.title);text('where',kind()==='full'?'篮排馆'+(room.court?'南场':'主场')+' · 5 对 5 · '+room.fullLength/60+' 分钟一节':data.where+(CampusGrounds.label(kind(),room.court)?' · '+CampusGrounds.label(room.kind,room.court):''));
 let suggest=room.suggestion&&(room.suggestion!==room.kind||room.suggestionCourt!==room.court);
 const proposed=suggest?CampusGrounds.label(room.suggestion,room.suggestionCourt):'';
 hide('proposal',!suggest);
 if(suggest)$('proposal').innerHTML=(mine()?'朋友想玩':'已提议')+'「'+GAMES[room.suggestion].title+(proposed?' · '+proposed:'')+'」'+(mine()?call('pick','切换','ghost','data-kind="'+room.suggestion+'" data-court="'+room.suggestionCourt+'"'):'');
 const btn=$('ready');btn.disabled=loading;btn.classList.toggle('ready',p.ready);
 btn.innerHTML=loading?'加载场景中…':p.ready?icon('check')+'已准备 · 取消':(q?.ready?'准备开局':'准备')+icon('go');
 const entries=Object.entries(room.records);
 $('record').innerHTML=entries.length?'<p>胜局　我 / 朋友</p>'+entries.map(([k,a])=>'<div><span>'+(k==='fullCoop'?'同队 / 电脑':GAMES[k].title)+'</span><span class="digits">'+a.wins[k==='fullCoop'?0:i]+' – '+a.wins[k==='fullCoop'?1:1-i]+'</span></div>').join(''):'<p>'+(mine()?'双方点准备后直接开局。':'点准备加入本局，双方就绪后开局。')+'</p>';
 direct?.refresh()
}


let engine,sceneTask;
function script(name){
 return new Promise((ok,bad)=>{
  const s=document.createElement('script');s.src=name;s.onload=ok;s.onerror=bad;document.head.appendChild(s)
 })
}
function ensureScene(){
 if(local){if(!scene)scene=ClubField(vars);return Promise.resolve(scene)}
 if(!engine)engine=script('engine.js').then(()=>script('field.js')).then(()=>{scene=ClubField(vars);return scene}).catch(e=>{engine=null;throw e});
 return engine
}
const keyFor=()=>kind()+'|'+room.court+'|'+room.players.map(r=>r?.avatar||'').join(',')+(kind()==='full'?'|'+room.fullMode:'');
async function loadGame(){
 const tag=keyFor(),k=kind(),chosen=room.players.map(p=>p?.avatar||''),a=k==='full'?CampusRules.lineup(chosen,room.fullMode):k==='volleyball'?CampusRules.rallyLineup(chosen):chosen;
 if(prepared===tag)return true;
 if(requested===tag&&sceneTask)return sceneTask;
 const seq=++loadId;requested=tag;prepared='';
 sceneTask=(async()=>{
  try{
   const env=await ensureScene();
   if(seq!==loadId)return false;
   await env.prepare(k,a,room.court);
   if(seq!==loadId)return false;
   prepared=tag;return true
  }catch(e){
   console.warn('场景载入失败',e);if(seq!==loadId)return false;
   const msg=useGame()?.sport?'请开启浏览器硬件加速，并检查和开房电脑的连接。':'可使用教室预览图继续桌游。';
   if(!GAMES[k].sport){prepared=tag;$('arena').style.backgroundImage='url('+({landlord:'l',chess:'c',gomoku:'g'})[k]+'.jpg)';toast(msg);return true}
   show('failed','三维场景暂未载入','<p>'+msg+'</p><p>'+esc(e?.message||'请检查局域网连接')+'</p>',call('retryScene','重新加载','primary')+(room?.stage==='play'?call('quit','结束本局'):''));
   return false
  }finally{if(seq===loadId){sceneTask=null;requested=''}}
 })();
 return sceneTask
}
async function ready(){
 if(!room||loading)return;
 const {mid,stage,kind:k,court,fullMode:mode,fullLength:length,netFormat:format}=room,had=player().ready;
 if(!had){
  loading=true;
  if(stage==='lobby')renderLobby();
  if(stage==='result'&&d.open){const x=d.querySelector('[data-do="ready"]');if(x){x.disabled=true;x.textContent='正在准备'}}
  const ok=await loadGame();loading=false;
  if(room?.stage==='lobby')renderLobby();
  if(!ok||room?.kind!==k||room?.mid!==mid||room?.stage!==stage)return;
  playTone('ready')
 }
 send('ready',{mid,stage,kind:k,court,mode,length,format,on:!had})
}
function frozen(){
 return room?.stage==='play'&&(room.pauseBy>=0||room.players.some(p=>!p?.online||!p?.awake))
}
function leaveArena(){
 playing=0;arrived=false;court.release();scene?.hide();document.body.classList.remove('playing');
 hide('arena');hide('front',false);hide('loadScene');hide('blocker');hide('review');
}
function receive(m){
 const old=room;
 if(old&&(old.kind!==m.kind||old.court!==m.court||old.stage==='play'))atEvent=true;
 room=m;const p=player(),i=me();if(!p)return;
 store.set('name',p.name);store.set('avatar',p.avatar);
 if(old?.players[1]&&!m.players[1]&&old.stage!=='lobby')toast('朋友已离席，对局已结束');
 if(old&&old.kind!==m.kind&&room.stage==='lobby'&&!mine())toast('房主选了'+useGame().title);
 if(old?.players[i]?.ready&&!p.ready&&room.stage==='lobby'&&old.kind===room.kind&&(old.fullMode!==room.fullMode||old.fullLength!==room.fullLength||old.netFormat!==room.netFormat))toast('赛制已更换，请重新准备');
 if(old?.players[i]?.ready&&!p.ready&&room.stage==='lobby'&&old.kind!==room.kind)toast('项目已更换，请重新准备');
 if(old?.players[i]?.ready&&!p.ready&&m.stage==='lobby'&&old.kind===m.kind&&old.court!==m.court)toast('已换到'+CampusGrounds.label(m.kind,m.court)+'，请重新准备');
 if(m.stage!=='lobby'||m.kind===pendingPick)pendingPick='';
 if(m.stage==='lobby'){
  if(panel==='qr'&&room.players[1])dismiss();
  if(playing){dismiss();leaveArena()}
  if(panel==='result'||panel==='wait'||panel==='ask'||panel==='rematch'||panel==='held')dismiss();
  renderLobby();tellParent('status',{state:'lobby',kind:kind(),ready:p.ready,both:!local?.solo&&room.players.every(a=>a?.online),local:!!local,solo:!!local?.solo,otherReady:!!room.players[friend()]?.ready,actor:p.avatar,seat:i});
  if(goBack){goBack=false;map();return}
  if(local&&wantGame&&mine()&&room.players[1]){
   if(room.kind!==wantGame||room.court!==wantCourt){const k=wantGame;if(pendingPick!==k){pendingPick=k;send('pick',{kind:k,court:wantCourt})}}
   else{wantGame='';if(autoGo&&local.solo&&!autoWait){autoGo=false;autoWait=true;setTimeout(()=>{autoWait=false;if(room?.stage==='lobby'&&!loading&&!player()?.ready)ready()},32)}}
  }
  if(!local&&qs.has('venue')&&Object.hasOwn(GAMES,qs.get('venue'))){const target=qs.get('venue');qs.delete('venue');const n=Number(qs.get('court')||0);if(kind()!==target||n!==room.court)send('pick',{kind:target,court:n})}
  return
 }
 if(m.stage==='play'){atEvent=true;tellParent('status',{state:'play',kind:kind()})}
 if(playing!==m.mid){
  dismiss();hide('flash');arrived=false;playing=m.mid;reviewed=false;seenEvent=-1;lastStep=-1;
  document.body.classList.add('playing');hide('front');hide('arena',false);
  const k=m.kind,g=useGame();
  $('arena').className=k+' '+(g.sport?'sport':'indoor');
  $('arena').style.backgroundImage='';hide('pause',!g.sport);hide('angleBtn',!['hoops','full'].includes(k));
  $('arenaLogo').innerHTML=crest(k);text('arenaTitle',g.title);text('arenaWhere',g.where+(CampusGrounds.label(k,m.court)?' · '+CampusGrounds.label(k,m.court):''));
  hide('boardzone',!['chess','gomoku'].includes(k));hide('deck',k!=='landlord');hide('court',!g.sport);hide('review');hide('blocker');hide('network',true);
  tables.start();court.start();
  hide('loadScene',false);$('loadScene').querySelector('b').textContent='正在进入'+g.where;
  const mid=m.mid;
  loadGame().then(ok=>{
   if(!ok||!room||mid!==playing)return;
   arrived=true;hide('loadScene');
   if(scene?.ready())scene.show();else $('world').hidden=true;
   if(!player().awake)send('wake');renderMatch(true)
  });
  return
 }
 if(arrived&&!p.awake&&p.online)send('wake');
 renderMatch(false)
}
function drawScore(force=false){
 if(kind()==='full'){five.score(force);return}
 const g=game(),i=me(),d=useGame(),k=kind(),side=n=>{
  if(k==='landlord')return g.lord==null?'待叫分':g.lord===n?'地主':'农民';
  if(k==='chess')return n===g.first?'红方':'黑方';
  if(k==='gomoku')return n===g.first?'黑棋':'白棋';
  return n===i?'我':'对手'
 };
 const val=n=>d.net?g.labels[n]:d.sport?g.s[n]:k==='landlord'?g.counts[n]+' 张':side(n);
 let centre=d.sport?(k==='badminton'?(g.phase==='serve'?'发球':g.phase==='point'?'得分':g.rally+' 拍'):g.phase==='live'?Math.ceil(g.left)+' s':g.phase==='shot'?'投篮':g.phase==='point'?'换发':'篮板'):g.end?'本局结束':g.turn===i?(k==='landlord'?(g.phase==='bid'?'请叫分':'你出牌'):'轮到你'):'等对方';
 if(d.net)centre=rally.status(g);
 const key=[k,g.turn,val(0),val(1),centre,g.lord,room.mid,g.end?.winner].join('|');
 if(!force&&lastProfile===key)return;lastProfile=key;
 const team=n=>{
  const p=room.players[n];
  return '<div class="team t'+n+(g.turn===n&&!g.end?' now':'')+'">'+actor(p.avatar)+'<div><b>'+esc(n===i?'我':p.name)+'</b><small>'+(d.sport?profile[p.avatar][0]:k==='landlord'?side(n):profile[p.avatar][0])+'</small></div><strong>'+val(n)+'</strong></div>'
 };
 $('score').innerHTML=team(i)+'<div class="statusHead '+(g.turn===i?'my':'')+'">'+centre+'</div>'+team(1-i)
}
function renderFrame(){
 if(!arrived||!game())return;
 const g=game();drawScore();
 if(g.event&&seenEvent!==g.event.id){
  const e=g.event;seenEvent=e.id;
  if(g.t-e.time<.47)playTone(({hit:'hit',point:'score',pass:'pass',shoot:'swish',rim:'rim',glass:'wood',score:'score',bounce:'dribble',block:'check',own:'turn',serve:'beep'})[e.name]||'tap')
 }
 court.update();scene?.push(g,room.delay,frozen())
}
function renderMatch(force){
 if(!arrived||!room||!game())return;
 const g=game(),p=player(),q=room.players[friend()];
 if(useGame().sport)renderFrame();else{
  if(lastStep!==g.step&&lastStep>=0){playTone(kind()==='landlord'?'deal':'wood');if(g.turn===me()&&!g.end)setTimeout(()=>playTone('turn'),90)}
  lastStep=g.step;drawScore(force);tables.render();scene?.push(g,0,false)
 }
 if(g.end){
  hide('blocker');court.release();if(!reviewed)result();return
 }
 if(frozen()){
  court.release();hide('blocker',false);
  const lost=!q.online,restoring=!p.awake||!q.awake;
  $('blocker').innerHTML='<div class="hold"><strong>'+(lost?'等朋友重新连接':restoring?'正在恢复场景':'对局已暂停')+'</strong><small>'+(lost?'保留座位 5 分钟。对方刷新原页面即可继续。':restoring?'双方加载完毕后自动继续。':(room.pauseBy===me()?'你':'朋友')+'暂停了比赛。')+'</small><footer>'+
   (lost&&mine()?call('kick','释放朋友席'):'')+call('quit','认输')+(!lost&&!restoring?call('pause','继续比赛','primary'):'')+'</footer></div>'
 }else{hide('blocker');$('blocker').replaceChildren()}
 if(room.ask){
  const a=room.ask,what=a.what==='undo'?'悔棋':'和棋';
  if(a.by===me())show('ask','已申请'+what,'<p>正在等对方确认。</p>',call('withdraw','撤回申请'),true);
  else show('ask','对方申请'+what,'<p>'+(a.what==='undo'?'同意后会回到对方上次落子前。':'同意后本局记为和棋。')+'</p>',call('refuse','不同意')+call('agree','同意','primary'),true)
 }else if(panel==='ask')dismiss()
}
function result(){
 if(!game()?.end)return;
 const g=game(),e=g.end,mySide=g.kind==='full'?g.teams[me()]:me(),won=e.winner===mySide,p=player(),q=room.players[friend()];
 const why=e.resigned==null?e.why:g.mode==='coop'?'我方认输':e.resigned===me()?'你已认输':'对方认输';
 const title=e.winner===-1?'握手言和':won?(g.mode==='coop'?'你们赢了！':'你赢了！'):'惜败一局';
 const nums=useGame().net?g.labels[mySide]+' – '+g.labels[1-mySide]:useGame().sport?g.s[mySide]+' – '+g.s[1-mySide]:kind()==='landlord'?g.stake+' × '+g.mult+' 倍':(g.kind==='gomoku'?g.board.filter(Boolean).length:g.plies)+' 手';
 if(lastResult!==room.mid){lastResult=room.mid;playTone(won?'win':'end')}
 reviewed=false;hide('review');
 const caption=local?.solo?'再来一局，或回到刚才的场地。':p.ready?'已准备，等朋友确认':q.ready?'朋友想再来一局':'双方同意后再来一局';
 show('result',useGame().title+' · 本局结算','<div class="point"><div class="trophy">'+icon('medal')+'</div><h3>'+title+'</h3><strong>'+nums+'</strong><p>'+esc(why)+(g.kind==='landlord'?' · '+e.points+' 分':'')+'</p></div>'+(g.kind==='full'?five.summary(g):useGame().net?rally.summary(g):'')+'<p>'+caption+'</p>'+call('review','回看终局棋面'.replace('棋面',useGame().sport?'场地':kind()==='landlord'?'牌局':'棋面'),'text'),
  (embedded||room.hasMap?call('backToMap','回校园'):'')+call('lobby','换项目')+call('ready',p.ready?'取消准备':q.ready?'开始下一局':'再来一局','primary'),true)
}


function map(){
 if(room?.stage==='play')return;
 let venue=embedded&&!atEvent?'':pendingPick||kind();
 if(embedded){tellParent('close',{kind:venue,court:room?.court||0});return}
 location.href='/campus?club=1'+(room?'&place='+venue+'&court='+room.court:'')
}
function rules(){
 const data=useGame();if(!data)return;
 show('rules',data.title+' · 玩法','<small>'+data.where+'</small>'+data.help.map((p,i)=>'<p><strong>'+(i+1)+'</strong>　'+p+'</p>').join(''),call('close','知道了','primary'))
}
function confirm(title,content,cmd,label){
 show('confirm',title,'<p>'+content+'</p>',call('close','取消')+call(cmd,label,'primary red'))
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b||b.disabled)return;
 const k=b.dataset.do;
 switch(k){
  case 'audio':audioOK=!audioOK;store.set('mute',audioOK?'no':'yes');icons();initAudio();playTone('ready');break;
  case 'retry':setOnline(false);connect();break;
  case 'help':if(local){direct.enter();break}show('help','一起玩需要两台设备','<p>开房电脑双击「启动双人联机.cmd」，保留黑色窗口。另一台电脑或手机连同一个 Wi-Fi，也可以连接同一个手机热点。</p><p>朋友扫描房主大厅二维码，或在浏览器输入显示的地址，再填六位房间码。双网卡电脑可在邀请区切换地址。</p><p>房主选项目，双方各选一个角色并点准备。中途刷新原页面会尝试恢复座位。</p><p>连接不上时，请检查两台设备能否互访。有些校园网和访客 Wi-Fi 会隔离不同设备。请仅在自己信任的网络中联机。</p>',call('close','知道了','primary'));break;
  case 'pick':{
   atEvent=true;const k=b.dataset.kind,court=b.dataset.court==null?undefined:+b.dataset.court;
   if(room.stage==='lobby'&&(kind()!==k||court!=null&&court!==room.court)){
    playTone('tap');if(mine())pendingPick=k;send('pick',{kind:k,court})
   }
   break
  }
  case 'avatar':if(player().avatar!==b.dataset.actor){playTone('tap');send('profile',{avatar:b.dataset.actor})}break;
  case 'ready':ready();break;
  case 'copy':copyURL();break;
  case 'expandQr':show('qr','扫码加入朋友席','<div class="inviteBig">'+qrMarkup+esc(room.pin)+'<small>'+esc(inviteURL().split('#')[0])+'</small></div>',call('close','完成','primary'));break;
  case 'name':show('name','修改昵称','<input id="newName" aria-label="昵称" maxlength="10" value="'+esc(player().name)+'">',call('saveName','保存','primary'));$('newName').select();break;
  case 'saveName':{const name=$('newName').value.trim();if(!name){toast('请输入昵称');return}send('profile',{name});dismiss();break}
  case 'rules':rules();break;
  case 'speak':show('chat','快捷交流','<div class="chatbox">'+messages.map((a,j)=>call('msg',a,'ghost','data-index="'+j+'"')).join('')+'</div>');break;
  case 'msg':send('say',{id:Number(b.dataset.index)});dismiss();break;
  case 'newPin':send('resetGuest');toast('已更换房间码，旧链接已失效');break;
  case 'kick':confirm('释放朋友席','本次对局与战绩将清空，原来的邀请链接失效。','kickNow','释放座位');break;
  case 'kickNow':send('resetGuest');dismiss();break;
  case 'direct':case 'createOffer':case 'createAnswer':case 'pairSubmit':case 'copyDirect':case 'unlink':direct?.handle(k);break;
  case 'leave':if(local){map();break}confirm('离开房间','离席会清空本次战绩。只想逛校园可以直接点「漫游校园」。','leaveNow','确认离开');break;
  case 'leaveNow':send('leave');dismiss();break;
  case 'side':court.changeCamera();dismiss();break;
  case 'assist':dismiss();court.switchGuide();break;
  case 'pause':if(room.stage==='play'){court.release();send('pause')}dismiss();break;
  case 'menu':
   if(room.stage==='result'){result();break}
   show('menu',useGame().title,'<p>'+useGame().where+'</p><div class="chatbox">'+call('rules',icon('book')+'玩法')+(local?.solo?call('exitPractice',icon('pin')+'回校园'):call('speak',icon('chat')+'交流'))+(['hoops','full'].includes(kind())?call('side',icon('eye')+'换镜头'):useGame().net||kind()==='badminton'?call('assist',icon('eye')+(court.guideOn?'关闭指引':'开启指引')):'')+call('audio',icon(audioOK?'volume':'mute')+'声音')+(useGame().sport?call('pause',icon('pause')+'暂停'):call('close','继续对局'))+'</div>',call('quit','认输')+call('close','返回','primary'));break;
  case 'exitPractice':if(local?.solo)confirm('结束这次练习','回到刚才的场地。本局不计胜负。','backToMap','回校园');break;
  case 'backToMap':
   if(room?.stage==='result'||local?.solo&&room?.stage==='play'){
    goBack=true;send(room.stage==='play'?'exitPractice':'lobby');dismiss()
   }else if(room?.stage==='lobby')map();
   break;
  case 'quit':confirm('确认认输','本局记为对方获胜。结算后可以更换项目或再次开局。','resign','认输');break;
  case 'resign':send('quit');dismiss();break;
  case 'undo':case 'draw':if(room.stage==='play')act('ask',{what:k});break;
  case 'agree':case 'refuse':send('answer',{ok:k==='agree',ask:room.ask?.id});dismiss();break;
  case 'withdraw':send('cancelAsk');dismiss();break;
  case 'lobby':send('lobby');dismiss();break;
  case 'result':result();break;
  case 'review':reviewed=true;dismiss();hide('review',false);break;
  case 'campus':map();break;
  case 'close':if(panel==='direct'&&local?.solo)local.cancel();dismiss();break;
  case 'retryScene':location.reload();break
 }
});
window.addEventListener('keydown',e=>{
 if(d.open){if(e.code==='Enter'&&panel==='name')d.querySelector('[data-do=saveName]').click();return}
 if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.code==='Escape'){
  e.preventDefault();
  if(room?.stage==='play')$('tools').querySelector('[data-do=menu]').click();else if(embedded)map()
 }
});
window.addEventListener('message',e=>{
 if(!embedded||!local&&e.origin!==location.origin||e.source!==parent||!e.data?.campus)return;
 const m=e.data;
 if(m.op==='pose'&&!local?.solo&&room?.stage==='lobby')send('pose',{pose:m.pose});
 if((m.op==='avatar'||m.op==='venue')&&room?.stage==='lobby'&&m.avatar&&player()?.avatar!==m.avatar&&!player()?.ready)send('profile',{avatar:m.avatar});
 if(m.op==='venue')atEvent=Object.hasOwn(GAMES,m.kind);
 if(m.op==='venue'&&room?.stage==='lobby'&&atEvent){
  const site=CampusGrounds.valid(m.kind,m.court)?m.court:0;
  if(kind()!==m.kind||site!==room.court){if(local&&mine()){wantGame=m.kind;wantCourt=site;autoGo=!!(m.quick&&local.solo);pendingPick=m.kind}send('pick',{kind:m.kind,court:site})}
  else if(m.quick&&local?.solo&&!loading&&!player()?.ready)ready()
 }
 if(m.op==='resize'){scene?.resize();tables.render()}
});
window.addEventListener('resize',()=>{if(playing&&arrived){scene?.resize();tables.render();court.update()}});
window.addEventListener('pagehide',()=>{if(ws){ws.onclose=null;ws.close()}});
window.addEventListener('pageshow',e=>{if(e.persisted)connect()});
window.club={get local(){return local?.role||'lan'},get five(){return five},get room(){return room},get field(){return scene},get status(){return {online,loading,arrived,playing,ms,prepared}},get current(){return useGame()}};
options();icons();connect();
})();

