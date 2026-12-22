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
 let a=await client(local,{host:true,name:'甲',avatar:'little'});
 const remote=a.room.links[0]?.addr.split('/')[2]||local;log.network=remote!==local;
 let b=await client(remote,{pin:a.room.pin,name:'乙',avatar:'pink'});
 const same=async()=>{await wait(()=>b.room?.version===a.room?.version)};
 await same();
 const toggle=async q=>{const r=q.room;await q.act({op:'ready',on:!r.players[r.seat].ready,format:r.netFormat,mode:r.fullMode,length:r.fullLength,court:r.court});await same()};
 const choose=async(kind,court)=>{
  if(a.room.stage==='result'){await b.act({op:'lobby'});await same()}
  await a.act({op:'pick',kind,court});await same();assert.equal(a.room.kind,kind);assert.equal(b.room.court,court)
 };
 const wake=async()=>{
  await toggle(a);await toggle(b);assert.equal(a.room.stage,'play');
  await b.act({op:'wake'});await same();await pause(120);await a.act({op:'wake'});await same();
  await wait(()=>a.frame?.mid===a.room.mid&&b.frame?.mid===a.room.mid&&!a.frame.delay&&!b.frame.delay,5900)
 };
 const cmd=(q,key,slot,from)=>q.send({op:'act',key,from,slot,mid:q.room.mid,serial:q.frame.game.serial});
 const rejoin=async()=>{
  b.ws.terminate();await wait(()=>!a.room.players[1].online);const {t,kind}=a.room.game;
  const court=a.room.court;await pause(177);
  b=await client(remote,{token:b.token});await same();
  assert.equal(b.room.game.t,t);assert.equal(b.room.court,court);assert.equal(b.room.kind,kind);assert(!b.room.players[1].awake);
  await b.act({op:'wake'});await same();await wait(()=>b.frame?.mid===a.room.mid&&b.frame.delay===0,4900)
 };
 await choose('full',1);assert.equal(b.room.fullMode,'versus');
 await toggle(b);assert(a.room.players[1].ready);
 await a.act({op:'teamMode',mode:'versus',length:120});await same();assert(a.room.players.every(p=>!p.ready));
 await b.act({op:'teamMode',mode:'coop',length:60},false);await pause(146);assert.equal(a.room.fullMode,'versus');
 await wake();assert.deepEqual(a.room.game.control,[0,5]);assert.equal(b.room.game.length,120);
 cmd(a,'swap',2);cmd(b,'pairSwap',1,4);
 await wait(()=>a.frame.game.p[9].role===1&&b.frame.game.p[0].role===2);
 assert.equal(b.frame.game.p[2].role,0);assert.equal(a.frame.game.p[6].role,4);
 cmd(a,'passTo',1);await wait(()=>b.frame.game.holder===1&&b.frame.game.phase==='live');
 assert.equal(b.frame.game.control[0],1);
 await rejoin();assert.equal(b.frame.game.p[0].role,2);assert.equal(b.frame.game.control[0],1);
 await a.act({op:'quit'});await same();assert.equal(b.room.records.full.wins[1],1);
 ok('篮球南场，默认对抗、每节时长、双方换位、指定传球和掉线恢复');
 await choose('full',0);await toggle(b);await a.act({op:'teamMode',mode:'coop',length:60});await same();
 assert(b.room.players.every(p=>!p.ready));await wake();assert.deepEqual(b.room.game.control,[0,1]);
 cmd(a,'pick',1);cmd(b,'pick',0);await pause(80);
 assert.deepEqual(a.frame.game.control,[0,1]);cmd(a,'passTo',1);await wait(()=>b.frame.game.holder===1);
 cmd(b,'passTo',0);await wait(()=>a.frame.game.holder===0);assert.deepEqual(b.frame.game.control,[0,1]);
 const old=a.room.players.map(p=>p.wins);await b.act({op:'quit'});await same();
 assert.equal(b.room.game.end.winner,1);assert.deepEqual(a.room.players.map(p=>p.wins),old);
 assert.equal(b.room.records.fullCoop.wins[1],1);
 ok('同队不接管队友，互传，同队认输与对抗战绩独立');
 for(const [k,index,fmt] of [['volleyball',0,7],['pingpong',35,7],['tennis',5,3]]){
  await choose(k,index);await toggle(b);const original=a.room.netFormat;
  await b.act({op:'netMode',format:fmt},false);await pause(140);assert.equal(a.room.netFormat,original);
  await a.act({op:'netMode',format:fmt});await same();assert(b.room.players.every(p=>!p.ready));
  await b.act({op:'ready',on:true,format:original,court:index});await same();assert(!a.room.players[1].ready);
  await b.act({op:'ready',on:true,format:fmt,court:index+1});await same();assert(!a.room.players[1].ready);
  await wake();assert.equal(b.room.game.format,fmt);assert.equal(a.room.game.p.length,k==='volleyball'?12:2);
  cmd(b,'main');await pause(88);assert.equal(a.frame.game.rally,0);cmd(a,'main');
  await wait(()=>b.frame.game.rally===1);if(k==='pingpong')await rejoin();
  await wait(()=>b.frame.game.guide?.soon);cmd(b,'main');await wait(()=>a.frame.game.rally===2);
  if(k==='volleyball'){
   await wait(()=>b.frame.game.rally===2&&b.frame.game.guide?.soon);cmd(b,'main');
   await wait(()=>b.frame.game.rally===3&&b.frame.game.guide?.soon);cmd(b,'smash');await wait(()=>a.frame.game.rally===4)
  }
  await wait(()=>a.frame.game.phase==='point'&&b.frame.game.phase==='point',4700);
  assert.deepEqual(a.frame.game.s,b.frame.game.s);
  await a.act({op:'quit'});await same();assert.equal(b.room.records[k].rounds,1);
  ok(k+' 修改赛制，重新准备，场地编号，过期操作，接发球与同步比分')
 }
 await b.act({op:'leave'},false);await wait(()=>!a.room.players[1]);await a.act({op:'leave'},false);await pause(100);
 console.log('VERIFIED',log);require('fs').writeFileSync('net_extended.json',JSON.stringify(log,null,2));process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)})
