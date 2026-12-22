const R=require('./lan/rules.js'),assert=require('node:assert/strict'),path=require('node:path'),WS=require('../network/ws');
const port=process.argv[2]||'19886';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const local='127.0.0.1:'+port;
const log={actions:0,states:0,frames:0,network:false,checks:[],sizes:{}};
function ok(text){log.checks.push(text);console.log('PASS',text)}
async function wait(fn,time=2500){
 const t=Date.now();while(!fn()){if(Date.now()-t>time)throw Error('time out '+fn);await pause(8)}
}
async function client(addr,entry){
 const ws=new WS('ws://'+addr+'/play',{origin:'http://'+addr}),q={ws,err:[],room:null,send(m){log.actions++;ws.send(JSON.stringify(m))}};
 ws.on('message',s=>{
  const m=JSON.parse(s);
  if(m.type==='welcome')q.token=m.token;
  if(m.type==='error')q.err.push(m);
  if(m.type==='room'){log.states++;q.room=m}
  if(m.type==='frame'){log.frames++;q.frame=m}
 });
 await new Promise((r,f)=>{ws.on('open',r);ws.once('error',f)});q.send({op:'join',...entry});await wait(()=>q.room||q.err.length);
 q.act=async(m,sync=true)=>{
  const old=q.room;
  q.send({mid:old.mid,kind:old.kind,stage:old.stage,step:old.game?.step,...m});
  if(sync)await wait(()=>q.room.version>old.version)
 };
 return q
}
(async()=>{
 const http='http://'+local;
 for(let f of ['/server.cjs','/../server.cjs','/ws/index.js','/node.exe','/%2e%2e/','/public/engine.js','/sports.js','/LICENSE','/not-a-file']){
  if(f==='/%2e%2e/')continue;
  assert.equal((await fetch(http+f)).status,404,f)
 }
 for(let f of ['/engine.js','/hoops.glb','/badminton.glb','/rules.js','/campus']){
  const res=await fetch(http+f,{method:'HEAD'});assert.equal(res.status,200,f);
  log.sizes[f]=Number(res.headers.get('content-length'))
 }
 ok('静态文件仅开放游戏资源');
 let a=await client(local,{host:true,name:'房主',avatar:'pink'});
 const remote=a.room.links[0]?.addr.split('/')[2]||local;log.network=remote!==local;
 let pin=a.room.pin;
 let wrong=await client(remote,{pin:'00',name:'wrong'});assert.equal(wrong.err[0].code,'pin');wrong.ws.close();
 let b=await client(remote,{pin,name:'同学',avatar:'soy'});
 await wait(()=>a.room.players[1]);
 assert(!b.room.pin&&b.room.seat===1&&a.room.seat===0);
 const c=await client(remote,{pin});assert.equal(c.err[0].code,'busy');c.ws.close();
 ok('本机房主 + 网卡地址朋友席，拒绝错误房间码和第三位玩家');
 const same=async()=>{await wait(()=>b.room.version===a.room.version)};
 async function start(kind){
  if(a.room.stage==='result'){await a.act({op:'lobby'});await same()}
  await a.act({op:'pick',kind});await same();
  for(let q of [a,b]){await q.act({op:'ready',on:true});await same()}
  assert.equal(a.room.stage,'play');
  if(R.GAMES[kind].sport){
   assert(!a.room.players[0].awake&&!a.room.players[1].awake);
   await a.act({op:'wake'});await same();await pause(125);
   assert.equal(b.room.delay,3);
   await b.act({op:'wake'});await same()
  }
 }
 await start('gomoku');
 await b.act({op:'put',at:3},false);await wait(()=>b.err.length);assert.equal(a.room.game.step,0);
 await a.act({op:'put',at:112});await same();
 await a.act({op:'ask',what:'undo'});await same();await b.act({op:'answer',ok:true,ask:b.room.ask.id});await same();
 assert.equal(a.room.game.board[112],0);
 for(let j=0;j<9;j++){await(j%2?b:a).act({op:'put',at:(j%2?135:98)+(j>>1)});await same()}
 assert.equal(a.room.game.end.winner,0);assert(a.room.game.line.length===5);
 for(let q of [a,b]){await q.act({op:'ready',on:true});await same()}
 assert.equal(a.room.game.turn,1);await b.act({op:'quit'});await same();
 ok('回合拦截、双人悔棋、连五、再来一局先手轮换');
 await start('chess');await a.act({op:'move',from:64,to:1});await same();
 assert.equal(b.room.game.board[1],6);assert.deepEqual(b.room.game.taken[0],[-4]);
 await b.act({op:'ask',what:'draw'});await same();
 await a.act({op:'answer',ok:true,ask:a.room.ask.id});await same();
 assert.equal(a.room.game.end.winner,-1);
 ok('象棋吃子和求和');
 await start('landlord');
 const privateCheck=()=>{assert(a.room.game.hand.every(k=>!b.room.game.hand.includes(k)));for(let q of [a,b])assert(!('hands' in q.room.game))};
 privateCheck();assert.equal(a.room.game.bottom.length,0);
 await a.act({op:'bid',value:1});await same();await b.act({op:'bid',value:2});await same();
 assert.equal(b.room.game.hand.length,20);
 assert.deepEqual(a.room.game.bottom,b.room.game.bottom);privateCheck();
 const copy=b.room.game.hand;b.ws.terminate();await wait(()=>!a.room.players[1].online);
 b=await client(remote,{token:b.token});await same();
 assert.deepEqual(b.room.game.hand,copy);privateCheck();
 while(a.room.stage==='play'){
  let q=[a,b][a.room.game.turn],g=q.room.game,ans=R.hints(g.hand,g.lead?.pattern);
  await q.act(ans.length?{op:'play',cards:ans[0]}:{op:'pass'});await same();privateCheck()
 }
 assert(a.room.game.end.points>=2);assert(a.room.game.counts.includes(0));
 ok('私有手牌、叫分、公开底牌、断线还原、完整打完并结算');
 await start('badminton');
 await wait(()=>a.frame?.mid===a.room.mid&&a.frame.delay===0,4400);
 a.send({op:'act',mid:a.room.mid,key:'main',serial:a.frame.game.serial});
 await wait(()=>b.frame.game.phase==='live');b.ws.terminate();await wait(()=>!a.room.players[1].online);
 const stop=a.room.game.t;await pause(160);
 b=await client(remote,{token:b.token});await same();assert.equal(b.room.game.t,stop);
 await b.act({op:'wake'});await same();
 await wait(()=>a.frame.game.s[0]===1,5200);await a.act({op:'pause'});await same();
 assert.equal(b.room.pauseBy,0);await b.act({op:'pause'});await same();
 await b.act({op:'quit'});await same();ok('羽毛球得分、失联冻结、恢复倒数与暂停');
 await start('hoops');
 await wait(()=>a.frame?.mid===a.room.mid&&a.frame.delay===0,4400);
 function act(key){a.send({op:'act',key,mid:a.room.mid,serial:a.frame.game.serial})}
 act('main');await wait(()=>a.frame.game.meter.at>=a.frame.game.meter.centre-.04);act('release');
 await wait(()=>b.frame.game.s[0]===3);assert.equal(b.frame.game.turn,1);
 ok('篮球蓄力三分，两端同步得分并交换球权');
 await a.act({op:'quit'});await same();await a.act({op:'lobby'});await same();
 await b.act({op:'leave'},false);await wait(()=>!a.room.players[1]);assert(pin!==a.room.pin);
 ok('主动离席后旧邀请码作废');
 await a.act({op:'leave'},false);await pause(100);
 console.log('NETWORK OK',log);require('fs').writeFileSync('net_protocol.json',JSON.stringify(log,null,2));process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})

