'use strict';
const A=require('node:assert/strict'),N=require('./lan/netgames.cjs'),R=require('./lan/rules.js'),fs=require('node:fs');
let cases=0;
const play=(k,f,i=0)=>N.start(k,i,['frog','mouse'],f);
const hit=(g,key='main',i=g.turn,slot=-1)=>N.action(g,i,{key,slot,serial:g.serial});
const frame=(g,n=1)=>{for(let j=0;j<n;j++)N.tick(g,1/90)};
function until(g,ok,n=650){
 for(let j=0;!ok();j++){if(j>=n)throw Error('condition '+ok+' for '+[g.kind,g.phase,g.rally,g.t,g.event.txt]);frame(g)}
}
const test=(name,f)=>{f();console.log('PASS',++cases,name)};
function point(g,i){N.award(g,i,'test');if(!g.end)N.prepare(g)}
function bounce(g,i,key){
 hit(g,key);until(g,()=>g.fly?.stage===2||g.phase==='point')
}
test('service alternation + tie extension + winner',()=>{
 for(const first of [0,1]){
  const g=play('tennis',7,first);
  for(let i=0;i<14;i++){
   A.equal(g.server,first^Math.ceil(i/2)%2);point(g,i%2);A(!g.end)
  }
  point(g,1);A(!g.end);point(g,1);A.equal(g.end.winner,1);A.deepEqual(g.s,[7,9])
 }
});
test('deuce, advantage, break and both set formats',()=>{
 const g=play('tennis',6);
 for(let i=0;i<6;i++)point(g,i%2);
 A.deepEqual(N.publicScore(g),['0局 40','0局 40']);point(g,1);A.equal(N.publicScore(g)[1],'0局 AD');
 point(g,0);point(g,0);point(g,0);A.deepEqual(g.games,[1,0]);A.equal(g.server,1);
 for(const fmt of [3,6]){
  let x=play('tennis',fmt);
  for(let i=0;i<fmt*4;i++)point(x,1);A.deepEqual(x.games,[0,fmt]);A.equal(x.end.winner,1);
  let y=play('tennis',fmt),n=fmt===3?2:6;
  for(let j=0;j<n*2;j++)for(let i=0;i<4;i++)point(y,j%2);
  A(y.tie);A.deepEqual(y.games,[n,n]);
  for(let i=0;i<7;i++)point(y,0);A.deepEqual(y.games,[n+1,n]);A.equal(y.end.winner,0)
 }
});
test('first service fault, let on second serve, double fault, stay on the correct side',()=>{
 const g=play('tennis',7);const orig=g.p[0].x;
 N.steer(g,0,{x:-1,z:0});hit(g,'smash');
 until(g,()=>g.phase==='point');A.equal(g.faults,1);A.equal(g.total,0);A.match(g.event.txt,/二发/);
 N.prepare(g);N.serviceMiss(g,'',true);A.equal(g.faults,1);A.equal(g.stats[0].faults,1);N.prepare(g);
 A.equal(g.p[0].x,orig);N.steer(g,0,{x:-1,z:0});hit(g,'smash');until(g,()=>g.phase==='point');
 A.match(g.event.txt,/双误/);A.equal(g.stats[0].faults,2);A.equal(g.stats[0].errors,1);A.equal(g.s[1],1);A.equal(g.faults,0);
});
test('tennis must bounce on return of serve, two bounces lose, illegal or old actions ignored',()=>{
 const g=play('tennis',7);hit(g,'main',1);A.equal(g.phase,'serve');N.action(g,0,{serial:0,key:'main'});A.equal(g.phase,'serve');
 hit(g);A.equal(g.rally,1);hit(g,'main',0);A.equal(g.rally,1);until(g,()=>g.b.z<=-.1);A(!N.hit(g,1,'main'));
 until(g,()=>g.fly.stage===2);A(g.b.z<0);A(g.b.vy>0);until(g,()=>g.phase==='point');A.equal(g.s[0],1);A.equal(g.stats[0].aces,1);
 let old=g.serial;N.prepare(g);N.action(g,1,{key:'main',serial:old});A.equal(g.rally,0)
});
test('table service both sides bounce in order, queued return when legal',()=>{
 for(const i of [0,1])for(const key of ['main','soft','smash']){
  const g=play('pingpong',11,i);hit(g,key);A.equal(g.fly.stage,0);
  until(g,()=>g.fly.stage===1);A(g.b.z*(1-2*i)>0);A(Math.abs(g.b.y-.78)<.001);A(!N.hit(g,1-i,'main'));
  until(g,()=>g.fly.stage===2);A(g.b.z*(1-2*i)<0);A(Math.abs(g.b.y-.78)<.001);
  until(g,()=>N.forecast(g).soon);hit(g,'main');until(g,()=>g.rally===2);A.equal(g.turn,i)
 }
});
test('TT service rotation including 10-10 and 6-6, service let, second bounce loses',()=>{
 for(const f of [7,11])for(const first of [0,1]){
  const g=play('pingpong',f,first);
  N.serviceMiss(g,'',true);A.equal(g.total,0);N.prepare(g);
  for(let j=0;j<2*f;j++){A.equal(g.server,first^((j>=2*f-2?j:Math.floor(j/2))%2));point(g,j%2)}
  A(!g.end);point(g,0);point(g,0);A.equal(g.end.winner,0)
 }
 const g=play('pingpong',11);hit(g);until(g,()=>g.phase==='point');A.equal(g.s[0],1);A.equal(g.stats[0].aces,1)
});
test('clear queued input, no early returns, 15 second automatic serve',()=>{
 for(const kind of Object.keys(N.profile)){
  const g=play(kind);frame(g,1352);A.equal(g.rally,1);A.equal(g.turn,1);
  hit(g);A(g.queued[1]);N.clear(g,1);A.equal(g.queued[1],null);A.equal(g.input[1].x,0);
  until(g,()=>g.phase==='point');A.equal(g.s[0],1)
 }
});
test('volleyball clockwise rotation and serve possession, 3 lengths',()=>{
 for(const f of [7,15,25]){
  const g=play('volleyball',f);A.equal(g.p.length,12);
  const q=g.control[0];hit(g,'pick',0,3);A.equal(g.control[0],q);
  point(g,1);A.deepEqual(g.rotation,[0,1]);A.equal(g.server,1);A.equal(g.p[g.control[1]].role,0);A.equal(g.p[g.control[1]].slot,1);
  point(g,1);A.equal(g.rotation[1],1);
  for(let j=0;j<3;j++){point(g,0);point(g,1)}
  A.deepEqual(g.rotation,[3,4]);A.equal(g.control[1],9);A.equal(g.p[g.control[1]].role,0);
  A(g.p.every(p=>p.role===(6+p.slot-g.rotation[p.team])%6));
 }
 const zs=['soft','main','smash'].map(k=>{const g=play('volleyball');hit(g,k);return Math.abs(g.fly.z)});
 A(zs[0]<zs[1]&&zs[1]<zs[2])
});
test('volleyball playable bump, set, spike and timed block',()=>{
 const g=play('volleyball',7);hit(g);A.equal(N.blockable(g,1),-1);
 for(const [idx,key] of ['main','main','smash'].entries()){
  until(g,()=>N.forecast(g)?.soon);const prev=g.previous;
  hit(g,key);until(g,()=>g.rally===2+idx);A.notEqual(g.previous,prev);
  A.equal(g.touches,(1+idx)%3);A.equal(g.fly.stroke,['bump','set','spike'][idx])
 }
 A.equal(g.turn,0);A.equal(g.stats[1].attacks,1);
 until(g,()=>N.blockable(g,0)>=0);hit(g,'smash');A(g.fly.block>=0);A.equal(g.event.name,'jump');
 until(g,()=>g.fly?.stroke==='block'||g.phase==='point');
 A.equal(g.stats[0].blocks,1);A.equal(g.touches,0);A.equal(g.turn,1)
});
test('early block only at set and a tip can beat that read',()=>{
 for(const stroke of ['smash','soft']){
  const g=play('volleyball',7);hit(g);hit(g,'smash',0);A.equal(g.read,null);
  for(let j=2;j<=3;j++){until(g,()=>N.forecast(g)?.soon);hit(g);until(g,()=>g.rally===j)}
  until(g,()=>N.view(g).readSlot>=0);hit(g,'smash',0);A.equal(g.read.team,0);A.equal(g.p[g.control[0]].role>=1,true);
  until(g,()=>N.forecast(g)?.soon);hit(g,stroke);until(g,()=>g.rally===4);
  A.equal(g.read,null);
  until(g,()=>g.rally===5||g.phase==='point');A.equal(g.stats[0].blocks,Number(stroke==='smash'))
 }
});
test('rally inside, outside, net, second contact by same player, 4th touch',()=>{
 function fake(x,y,z=-6){
  const g=play('volleyball',7);hit(g);const b={x:0,y:3.4,z:4};
  g.fly={...N.arc(b,x,.105,z,y,.128,9.81),stage:1,over:true,serve:false,stroke:'hit'};g.b=N.sample(g.fly,0);
  until(g,()=>g.phase==='point');return g
 }
 A.equal(fake(4.50,1.72).s[0],1);A.equal(fake(4.6,1.72).s[1],1);
 A.match(fake(1,.21).event.txt,/下网/);
 const g=play('volleyball',7);hit(g);until(g,()=>N.forecast(g)?.soon);
 g.touches=3;hit(g);until(g,()=>g.phase==='point');A.match(g.event.txt,/四次/);
 const h=play('volleyball',7);hit(h);until(h,()=>N.forecast(h)?.soon);
 hit(h);until(h,()=>h.rally===2);A.equal(h.touches,1);A.notEqual(h.previous,h.control[1]);
 hit(h,'pick',1,h.p[h.previous].slot);A(!N.canContact(h,h.p[h.previous],h.b,h.fly));
 hit(h,'switch',1);A.equal(h.control[1],h.goal)
});
test('air drag trajectory endpoints and score view',()=>{
 for (const k of Object.keys(N.profile))for(const [f] of R.GAMES[k].formats){
  const g=play(k,f);hit(g);const a=g.fly,b=N.sample(a,a.time);
  for(let axis of ['x','y','z'])A(Math.abs(a[axis]-b[axis])<1e-6);
  const view=N.view(g);A.equal(view.format,f);A(!('queued'in view));A(!('input'in view));
  for(const j of ['x','z','time'])A(Number.isFinite(view.guide[j]))
 }
});
console.log('verified',cases)
