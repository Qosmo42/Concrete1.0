const F=require('./lan/full.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const n=+(process.argv[2]||24);
let events={},actions={},w=[0,0],avg={},s=0,large=0,overtime=0,score=0;
for(let k=0;k<n;k++){
 const g=F.start(k%2,['pink','little'],k%2?'coop':'versus',60,k*1009+214999);
 let id=0;
 for(let i=0;i<49000&&!g.end;i++){
  g.control=[-1,-1];
  F.tick(g,1/90);
  if(i%23===0){
   assert(g.p.every(p=>Math.abs(p.x)<=7.24&&Math.abs(p.z)<=13.74&&Number.isFinite(p.up)&&Number.isFinite(p.vx)));
   for(let t of [0,1])assert.equal(new Set(g.p.filter(p=>p.team===t).map(q=>q.role)).size,5);
   assert(g.clock>=0&&g.left>=0&&Number.isFinite(g.b.x)&&Number.isFinite(g.b.y)&&Number.isFinite(g.b.z));
   if(g.phase==='live')assert.equal(g.p[g.holder].team,g.turn);
   if(g.phase==='pass')assert.equal(g.p[g.pass.by].team,g.p[g.pass.to].team);
   const size=JSON.stringify(F.view(g)).length;large=Math.max(large,size)
  }
  if(g.event.id!==id){
   id=g.event.id;const e=g.event;events[e.name]=(events[e.name]||0)+1;
   const k=e.name==='turn'?e.txt:e.name==='shoot'?e.txt.split(' · ')[0]:'';
   if(k)actions[k]=(actions[k]||0)+1
  }
 }
 assert(g.end&&g.s[0]!==g.s[1]);assert(g.s[g.end.winner]>g.s[1-g.end.winner]);
 for(let t of [0,1]){
  assert.equal(g.totals[t].pts,g.s[t]);assert.equal(g.totals[t].fg*2+g.totals[t].three,g.s[t]);
  for(const [key,v] of Object.entries(g.totals[t]))avg[key]=(avg[key]||0)+v
 }
 s+=g.t;w[g.end.winner]++;if(g.quarter>4)overtime++;score+=g.s[0]+g.s[1]
}
for(const k of Object.keys(avg))avg[k]=+(avg[k]/2/n).toFixed(3)
const res={n,events,actions,w,avg,meanDuration:s/n,overtime,large,score};console.log(res);fs.writeFileSync('full_league.json',JSON.stringify(res,null,2))
