const S=require('./lan/sports.js'),assert=require('node:assert/strict');
const dt=1/90;
let g,cues=[],ticks=0;
function step(n=1){
 for(let j=0;j<n;j++){
  S.tick(g,dt);ticks++;
  if(g.event.id!==cues.at(-1)?.id)cues.push(g.event);
  assert(g.p.every(a=>isFinite(a.x)&&isFinite(a.z)&&isFinite(a.yaw))&&isFinite(g.b.y)&&isFinite(g.b.x))
 }
}
function reset(kind,i=0,h=[1.62,1.36]){g=S.start(kind,i,h);cues=[g.event]}
function fire(i,key='main'){S.action(g,i,{key,serial:g.serial})}
function steer(i,x,z){S.steer(g,i,{x,z})}
function until(fn,limit=6){
 for(let k=0;k<limit/dt&&!fn();k++)step();
 assert(fn(),JSON.stringify([g.phase,g.turn,g.s,g.b,g.event]))
}
reset('badminton');
fire(1);assert.equal(g.phase,'serve');fire(0);assert.equal(g.phase,'live');
assert(S.crossing(g.fly)>1.548);assert(g.fly.x<0&&g.fly.z< -2&&g.fly.z> -6.7);
until(()=>g.phase==='point');assert.equal(g.s[0],1);
for(let l=1;l<7;l++){
 until(()=>g.phase==='serve');assert.equal(g.turn,0);fire(0,l%2?'soft':'main');
 assert(S.crossing(g.fly)>1.548);until(()=>g.phase==='point')
}
assert.equal(g.end.winner,0);
reset('badminton',1);
for(let k=0;k<40;k++){
 const a=g.turn;
 if(k===0)fire(a);else {
  let player=g.p[a];
  until(()=>{
   const {x,z}=g.fly||g.b,dx=x-player.x,dz=z-player.z,u=a===0?1:-1,w=Math.max(.21,Math.hypot(dx,dz));
   steer(a,u*dx/w,u*dz/w);
   return g.phase==='point'||(g.b.vy<0&&g.b.y<2.09&&Math.hypot(g.b.x-player.x,g.b.z-player.z)<1.4&&Math.abs(g.b.z)>.5)
  });
  if(g.phase==='point')break;
  steer(a,0,0);fire(a,k===39?'smash':k%3===0?'soft':'main')
 }
 assert(g.fly);if(g.turn===a)until(()=>g.turn!==a,.46);assert.notEqual(g.turn,a)
}
console.log('rally',g.rally);assert(g.run>=20);
reset('badminton');g.s=[6,6];fire(0);until(()=>g.phase==='point');assert(!g.end);
until(()=>g.phase==='serve');fire(0);until(()=>g.phase==='point');assert.equal(g.end.winner,0);
reset('badminton',1);g.s=[9,9];fire(1);until(()=>g.phase==='point');assert.equal(g.end.winner,1);
reset('badminton',0);steer(1,1,1);step(20);assert(g.p[1].x< -1.2);step(1370);assert(g.phase==='live');
console.log('badminton OK');
function good(i=g.turn,offset=0){
 fire(i);assert(g.p[i].charge===0);let at=g.meter.centre+offset;until(()=>g.meter.at>=at);fire(i,'release');assert.equal(g.phase,'shot')
}
for(let h of [1.21,1.36,1.52,1.61,1.62])for(let i of [0,1])for(let [x,z]of [[1.32,7.98],[.01,1.21],[.59,4.31],[6.81,-.86],[-2,8],[.27,12],[1.97,-.824],[.39,-.2],[6.1,.8]]){
 reset('hoops',i,[h,h]);g.p[i].x=x;g.p[i].z=z;step(1);const three=g.meter.three;good();
 until(()=>g.phase==='point');if(!g.points)console.log('failed',h,i,x,z,g.event,g.b,cues.slice(-3));
 assert.equal(g.s[i],three?3:2);assert.equal(g.turn,1-i)
}
reset('hoops');
for(let k=0;k<7;k++){if(k)until(()=>g.phase==='live');good();until(()=>g.phase==='point')}
assert(g.end.winner===0&&g.s[0]===12);
reset('hoops');step(1629);assert.equal(g.phase,'point');assert.equal(g.turn,1);
reset('hoops');fire(0);step(9);fire(0,'release');
until(()=>g.phase==='free'||g.phase==='point',5);assert(!g.points);
reset('hoops');step(120);
g.p[0].z=3;g.p[1].z=2;g.p[1].x=g.p[0].x;fire(1,'soft');
assert.equal(g.turn,1);assert(g.clear);fire(1);assert(g.p[1].charge<0);
steer(1,1,.22);step(39);steer(1,1,.22);step(39);steer(1,1,.22);step(39);steer(1,1,.22);step(22);
assert(!g.clear);fire(1);step(6);S.clear(g,1);assert(g.p[1].charge<0);
reset('hoops');g.p[0].z=4;g.p[0].x=0;g.p[1].z=3.141;g.p[1].x=0;
fire(0);step(28);fire(1);until(()=>g.meter.at>=g.meter.centre);fire(0,'release');
step(46);assert(cues.some(e=>e.name==='block'));
console.log('basketball OK',ticks,'physics steps')

