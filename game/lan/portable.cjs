/* In-process browser room. Practice uses identical match rules to LAN play.
   An optional, ordered WebRTC data channel replaces the opponent seat. */
'use strict';
module.exports=function portable({R,S,N,F,createRoom,practice,config}){
 const randomInt=(lo,hi)=>{
  if(hi==null){hi=lo;lo=0}
  const a=new Uint32Array(1),n=hi-lo,lim=Math.floor(4294967296/n)*n;
  do{crypto.getRandomValues(a)}while(a[0]>=lim);
  return lo+a[0]%n
 };
 const randomBytes=n=>{const bytes=crypto.getRandomValues(new Uint8Array(n));return {toString:()=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}};
 const brain=practice(R,S,N);
 let port,home,bot,remote,pc,channel,role='solo',lastChoice='',due=0,lastNotice='',epoch=0,waitTimer=0;
 let display=()=>{};
 const tell=msg=>{lastNotice=msg;display(msg,role)};
 const core=createRoom({R,S,N,F,grounds:CampusGrounds,randomInt,randomBytes,getLinks:()=>[],getPort:()=>0,hasMap:()=>true,beforeStep:(g,dt)=>{if(role==='solo')brain.step(g,dt)}});
 function pipe(ip,push,close){
  return {ip,index:-1,readyState:1,get bufferedAmount(){return ip==='peer'?channel?.bufferedAmount||0:0},
   send(s){if(this.readyState===1)push(s)},close(){this.readyState=3;close?.()}}
 }
 function deliver(s){
  const p=port;
  queueMicrotask(()=>{if(p===port&&p.readyState===1)p.onmessage?.({data:s})})
 }
 function computer(){
  if(!core.seats[0]?.ws||core.seats[1]||role!=='solo')return;
  bot=pipe('bot',()=>{});
  core.onMessage(bot,{op:'join',pin:core.pin,name:'练习对手',avatar:core.seats[0].avatar==='mouse'?'pink':'mouse'});
  if(core.mode==='coop'){
   const k=core.kind;core.lobby('full');core.onMessage(home,{op:'teamMode',mode:'versus',length:core.length});
   core.lobby(k);core.sync()
  }
 }
 function opponent(){
  if(role!=='solo'||!home||!core.seated(home))return;
  computer();if(!bot||!core.seated(bot))return;
  const me=core.seats[0],other=core.seats[1],mid=core.mid;
  if(core.stage!=='play'){
   if(me.ready&&!other.ready)core.onMessage(bot,{op:'ready',kind:core.kind,mode:core.mode,length:core.length,format:core.format,on:true,mid,stage:core.stage});
   if(core.stage!=='play')return
  }
  if(!other.awake)core.onMessage(bot,{op:'wake',mid:core.mid});
  const g=core.game;if(!g||g.end||R.GAMES[core.kind].sport)return;
  const task=core.ask?.id||0,key=[mid,g.step,task].join('/');
  if(key!==lastChoice){lastChoice=key;due=performance.now()+(core.ask?362:core.kind==='landlord'?636:424)}
  if(performance.now()<due||!me.awake)return;
  if(core.ask){
   core.onMessage(bot,{op:'answer',mid,ok:true,ask:core.ask.id});return
  }
  if(g.turn!==1)return;
  due=performance.now()+370;
  const ans=brain.tabletop(g);
  if(ans)core.onMessage(bot,{mid,step:g.step,...ans})
 }
 let idle=0;
 setInterval(()=>{
  if(!home||role==='guest')return;
  if(core.stage==='play'&&(!document.hidden||role==='host'))core.pump();
  if(performance.now()>=idle){idle=performance.now()+71;opponent()}
 },9);
 function connect(){
  if(port)port.readyState=3;
  const socket={readyState:0,send(s){
   if(socket.readyState!==1)return;
   if(role==='guest'){if(channel?.readyState==='open')channel.send(s);return}
   const msg=JSON.parse(s);
   if(msg.op==='join'){
    if(!msg.token)Object.assign(msg,{host:true,avatar:config.avatar||msg.avatar,name:msg.name==='同学 1'?'同学':msg.name});
    if(core.seated(home)){core.sync();return}
   }
   if(role==='solo'&&msg.op==='exitPractice'&&core.stage==='play'&&msg.mid===core.mid){
    core.lobby();core.sync();return
   }
   if(role==='solo'&&msg.op==='teamMode'&&msg.mode==='coop')return;
   core.onMessage(home,msg);opponent()
  },close(){socket.readyState=3}};
  port=socket;
  if(!home)home=pipe('127.0.0.1',s=>{if(role!=='guest')deliver(s)});
  queueMicrotask(()=>{socket.readyState=1;socket.onopen?.({})});return socket
 }
 function restore(msg='已返回本机练习'){
  const old=role;role='solo';epoch++;
  clearTimeout(waitTimer);
  const prev=channel;channel=null;
  if(prev){prev.onclose=prev.onmessage=prev.onopen=null;try{prev.close()}catch{}}
  if(pc){pc.onconnectionstatechange=null;pc.close();pc=null}
  remote=null;
  if(old==='host'){if(core.seats[1])core.remove(1,'连接已结束');computer()}
  if(old!=='solo'&&core.seated(home))core.sync();
  tell(old!=='solo'&&!msg.includes('练习')?msg+'，已切回练习':msg)
 }
 function cancel(){if(role==='solo')restore('已取消连接')}
 function offerJoin(data,guest,session){
  channel=data;data.binaryType='arraybuffer';
  data.onopen=()=>{
   if(session!==epoch||core.stage==='play'){data.close();return}
   clearTimeout(waitTimer);
   role=guest?'guest':'host';
   if(guest){
    const player=core.seats[0];
    data.send(JSON.stringify({op:'join',name:player?.name==='同学'?'朋友':player?.name||'朋友',avatar:player?.avatar||'mouse'}))
   }else{
    if(core.seats[1])core.remove(1,'切换到双人');
    remote=pipe('peer',s=>{if(data.readyState==='open')data.send(s)},()=>restore())
   }
   tell('已与朋友直连')
  };
  let since=0,count=0;
  data.onmessage=e=>{
   if(session!==epoch||typeof e.data!=='string')return;
   if(guest){
    if(e.data.length<=65536)deliver(e.data);
    return
   }
   if(e.data.length>4096||!remote)return;
   const now=performance.now();if(now-since>1000){since=now;count=0}
   if(++count>135)return;
   let m;try{m=JSON.parse(e.data)}catch{return}
   if(!m||typeof m!=='object'||Array.isArray(m))return;
   if(m.op==='join')m={op:'join',name:m.name,avatar:m.avatar,pin:core.pin};
   core.onMessage(remote,m)
  };
  data.onclose=()=>{if(session===epoch)restore('直连已结束，已切回练习')};
  data.onerror=()=>{if(session===epoch)restore('连接已中断，请重新交换口令')}
 }
 const encode=d=>'YZ1-'+(d.type==='offer'?'H':'G')+'-'+btoa(d.sdp);
 function parse(token,side){
  const value=String(token).replace(/\s/g,'');
  if(value.length>24576||!value.startsWith('YZ1-'+(side==='offer'?'H':'G')+'-'))throw Error('请粘贴对方完整的'+(side==='offer'?'邀请口令':'回应口令'));
  const sdp=atob(value.slice(6));
  if(!sdp.startsWith('v=0')||!sdp.includes('m=application')||/m=(?:audio|video)/.test(sdp))throw Error('口令格式无效');
  return {type:side,sdp}
 }
 async function start(guest,code){
  if(role!=='solo'||core.stage==='play')throw Error('请先返回大厅');
  if(!window.RTCPeerConnection)throw Error('当前浏览器不支持直连，请用新版 Edge 或 Chrome');
  const incoming=guest?parse(code,'offer'):null;
  restore('正在生成本地口令…');
  const session=epoch;
  const conn=pc=new RTCPeerConnection({iceServers:[]});
  conn.onconnectionstatechange=()=>{
   if(session!==epoch)return;
   if(['closed','failed'].includes(conn.connectionState))restore('无法直连，检查同一网络是否允许设备互访');
   else if(conn.connectionState==='disconnected'){
    clearTimeout(waitTimer);waitTimer=setTimeout(()=>{if(session===epoch&&conn.connectionState==='disconnected')restore('连接中断')},9500)
   }
  };
  if(guest){
   conn.ondatachannel=e=>{if(e.channel.label==='yuzhong'&&!channel)offerJoin(e.channel,true,session);else e.channel.close()};
   await conn.setRemoteDescription(incoming)
  }else offerJoin(conn.createDataChannel('yuzhong',{ordered:true}),false,session);
  await conn.setLocalDescription(guest?await conn.createAnswer():await conn.createOffer());
  if(conn.iceGatheringState!=='complete')await new Promise(r=>{
   const finish=()=>{if(conn.iceGatheringState==='complete'){conn.removeEventListener('icegatheringstatechange',finish);r()}};
   conn.addEventListener('icegatheringstatechange',finish);setTimeout(r,3500)
  });
  if(session!==epoch||conn!==pc)throw Error('口令已失效');
  if(!conn.localDescription.sdp.includes('a=candidate:'))throw Error('没有可用的本地连接，请检查网络和浏览器权限');
  if(guest)tell('把回应口令交给房主，等待房主确认。');else tell('将邀请口令交给朋友。收到回应口令后在下方确认。');
  return encode(conn.localDescription)
 }
 async function accept(value){
  const reply=parse(value,'answer');
  if(!pc||pc.signalingState!=='have-local-offer')throw Error('请先创建邀请口令');
  await pc.setRemoteDescription(reply);tell('正在直连…')
 }
 return {connect,start,accept,cancel,restore,subscribe(f){display=f},setup:brain.setup,get level(){return brain.level},
  get solo(){return role==='solo'},get role(){return role},get notice(){return lastNotice}}
}
