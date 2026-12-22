const assert=require('node:assert/strict'),R=require('./lan/rules.js'),S=require('./lan/sports.js'),F=require('./lan/full.cjs'),N=require('./lan/netgames.cjs');
const brain=require('./lan/practice.cjs')(R,S,N);
const rand=n=>Math.floor(Math.random()*n);
for(const k of ['chess','gomoku','landlord']){
 for(let i=0;i<4;i++){
  const g=k==='landlord'?R.deal(i%2,rand):R[k](i%2);
  for(let j=0;j<600&&!g.end;j++){
   let a=brain.tabletop(k==='landlord'&&g.turn===0?{...g,hands:[g.hands[1],g.hands[0]]}:g);
   assert(a);const problem=R.action(g,g.turn,a,rand);
   if(problem)throw Error(k+' '+problem+' '+JSON.stringify(a));
  }
  assert(g.end);console.log(k,g.step,g.end.why)
 }
}
for(const k of ['badminton','hoops','volleyball','pingpong','tennis','full']){
 const E=R.GAMES[k].net?N:k==='full'?F:S;
 for(let i=0;i<2;i++){
  const g=E===N?N.start(k,i,['frog','pink']):E===F?F.start(i,['frog','pink']):S.start(k,i);
  for(let j=0;j<70000&&!g.end;j++){
   brain.step(g);E.tick(g,1/90);
   if(j%270===0){
    const view=E.view(g);
    assert(Number.isFinite(view.b.x)&&Number.isFinite(view.b.y)&&Number.isFinite(view.b.z));
    assert(view.p.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)))
   }
  }
  console.log(k,g.t.toFixed(1),g.s,g.end?.why);assert(g.end);assert.equal(g.end.winner,1)
 }
}
