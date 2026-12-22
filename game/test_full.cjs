'use strict';
const F=require('./lan/full.cjs'),R=require('./lan/rules.js'),A=require('node:assert/strict');
const roster=['pink','little'],dt=1/90;
let cases=0;
const create=(mode='versus',first=0)=>F.start(first,roster,mode,60,85);
function run(label,fn){fn();console.log('PASS',++cases,label)}
function step(g,n=1){for(let i=0;i<n;i++)F.tick(g,dt)}
function until(g,fn,n=450){for(let i=0;!fn();i++){if(i>=n)throw Error('timeout '+[fn,g.phase,g.event.txt,g.clock]);step(g)}}
function act(g,key,slot,from,seat=0){F.action(g,seat,{key,slot,from,serial:g.serial})}
function spot(g,d,x=0){
 g.front=true;Object.assign(g.p[g.holder],{z:12.425-d,x});step(g);
}
function away(g){
 for(let j=5;j<=9;j++)Object.assign(g.p[j],{x:-6.61+(j-5)*.25,z:-7+(j-5)*1.3});
}
run('5v5 roster, default opponents, each avatar, mirrored attack',()=>{
 const g=create();A.equal(g.p.length,10);A.deepEqual(g.control,[0,5]);A.deepEqual(g.teams,[0,1]);
 A.equal(g.p[0].avatar,roster[0]);A.equal(g.p[5].avatar,roster[1]);
 A.equal(F.hoop(g,0).z,12.425);A.equal(F.hoop(g,1).z,-12.425);
 A(!('seed'in F.view(g)));A(!('stats'in F.view(g)))
});
run('fixed jersey number versus role exchange and plans',()=>{
 const g=create();act(g,'swap',1);A.equal(g.p[0].role,1);A.equal(g.p[1].role,0);
 act(g,'pairSwap',4,2);A.deepEqual(g.p.slice(0,5).map(p=>p.role),[1,0,4,3,2]);A.equal(F.view(g).routes.length,4);
 act(g,'pairSwap',3,0,1);A.equal(g.p[5].role,3);A.equal(g.p[8].role,0);
 A(g.p.every((p,i)=>p.slot===i%5));act(g,'plan');A.deepEqual(g.plan,[1,0]);
 act(g,'pick',4);A.equal(g.control[0],4);act(g,'switch');A.equal(g.control[0],0);
 act(g,'screen');A(g.screen.mate!==0&&g.screen.mate<5);step(g,310);A(g.screen.roll);
});
run('invalid seat, invalid team slot, speed normalization, reset on stop',()=>{
 const g=create();F.action(g,1,{key:'pick',slot:4,serial:-2});
 act(g,'pick',5);act(g,'pick',-1);act(g,'pick',2.1);act(g,'pick',2,0,5);A.deepEqual(g.control,[0,5]);
 F.steer(g,0,{x:2,z:2,sprint:true});A(Math.hypot(g.input[0].x,g.input[0].z)<1.0001);
 step(g,27);A(g.p[0].stamina<1);step(g,24);A.equal(g.input[0].x,0);
 act(g,'main');step(g,16);A(g.p[0].charge>0);F.clear(g,0);A.equal(g.p[0].charge,-1)
});
run('same team blocks stealing teammate control yet lets them exchange assignments',()=>{
 const g=create('coop');A.deepEqual(g.control,[0,1]);A.deepEqual(g.teams,[0,0]);
 A.equal(g.p[1].avatar,roster[1]);act(g,'pick',1);act(g,'pick',0,0,1);A.deepEqual(g.control,[0,1]);
 act(g,'swap',1);A.equal(g.p[0].role,1);A.equal(g.p[1].role,0);A(g.messages[1].txt.includes('换位'));
 act(g,'smash',0,0,1);A(g.messages[0].txt.includes('要球'));A.equal(g.holder,0);
 act(g,'screen');A(g.screen.mate>1);
 act(g,'passTo',1);A.equal(g.phase,'pass');until(g,()=>g.phase==='live');
 A.deepEqual(g.control,[0,1]);A.equal(g.holder,1);act(g,'passTo',0,0,1);until(g,()=>g.phase==='live');A.equal(g.holder,0);
});
run('switching during a pass preserves the manual selection',()=>{
 const g=create();act(g,'passTo',1);act(g,'pick',3);until(g,()=>g.phase==='live');A.equal(g.control[0],3);A.equal(g.holder,1);
 act(g,'smash');until(g,()=>g.holder===3);A.equal(g.control[0],3)
});
run('8 second violation, possession serial and delayed action',()=>{
 const g=create(),s=g.serial;step(g,722);A.equal(g.phase,'point');A.match(g.event.txt,/8 秒/);
 A.equal(g.turn,1);A.equal(g.stats[0].tov,1);until(g,()=>g.phase==='live');
 A.equal(g.serial,s+1);F.action(g,1,{serial:s,key:'main'});A.equal(g.p[5].charge,-1)
});
run('24 seconds and backcourt restrictions',()=>{
 const g=create();spot(g,9);g.left=.01;step(g);A.match(g.event.txt,/24 秒/);
 const v=create();v.p[0].z=1;step(v);A.equal(v.front,true);act(v,'passTo',2);A.match(v.messages[0].txt,/后场/);A.equal(v.phase,'live');
 v.p[0].z=-.4;step(v);A.match(v.event.txt,/回场/);
});
run('3 point line + buzzer beater counts after release',()=>{
 const g=create();away(g);spot(g,7.9);A(F.three(g,g.p[0]));A(!F.three(g,{team:0,x:0,z:6}));
 act(g,'main');until(g,()=>g.meter.at>=g.meter.centre);g.clock=.02;g.quarter=4;
 act(g,'release');step(g,10);A.equal(g.clock,0);A.equal(g.phase,'shot');
 until(g,()=>!!g.end);A.equal(g.s[0],3);A.equal(g.stats[0].three,1);A.equal(g.end.winner,0);
 A(F.view(g).stats);A.equal(g.trace[0][1],0)
});
run('assisted layup, sprint dunk and defensive block',()=>{
 for(const slam of [false,true]){
  const g=create();away(g);spot(g,1.39);g.assist={by:2,to:0,at:g.t};
  F.steer(g,0,{x:0,z:0,sprint:slam});act(g,'main');act(g,'release');A(g.shot);A.equal(g.shot.slam,slam);
  until(g,()=>g.phase==='point');A.equal(g.s[0],2);A.equal(g.stats[2].ast,1);A.equal(g.stats[0].fg,1)
 }
 const g=create();away(g);spot(g,3);Object.assign(g.p[5],{x:0,z:g.p[0].z+.847});
 act(g,'main',0,0,1);step(g,19);act(g,'main');act(g,'release');step(g,3);A.equal(g.stats[5].blk,1)
});
run('rebound reset, steal turnover and assist window',()=>{
 const g=create();g.left=2;F.acquire(g,2,'in','rebound');A.equal(g.left,14);A.equal(g.stats[2].reb,1);
 F.acquire(g,7,'out','rebound');A.equal(g.left,24);A.equal(g.turn,1);A.equal(g.control[1],7);
 F.acquire(g,4,'steal','steal');A.equal(g.stats[7].tov,1);A.equal(g.stats[4].stl,1);A.equal(g.control[0],4)
});
run('quarter order, halftime and consecutive overtimes',()=>{
 for(let i=0;i<2;i++){
  const g=create('versus',i);
  for(let n=2;n<=6;n++){
   g.clock=.001;step(g);A.equal(g.phase,'break');until(g,()=>g.phase==='live');
   A.equal(g.quarter,n);A.equal(g.dir,n>=3?-1:1);A.equal(g.clock,n>4?30:60);
   A.equal(g.turn,i^[0,0,1,1,0,1,0][n])
  }
  g.s[1]=1;g.clock=.001;step(g);A.equal(g.end.winner,1);A.match(g.end.why,/加时/)
 }
});
console.log('verified',cases);
