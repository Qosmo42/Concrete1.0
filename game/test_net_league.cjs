'use strict';
const N=require('./lan/netgames.cjs'),R=require('./lan/rules.js'),A=require('node:assert/strict'),fs=require('node:fs');
const results=[],games=Number(process.argv[2])||7;
let seed=108574;const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(const k of ['pingpong','volleyball','tennis'])for(let [format] of R.GAMES[k].formats){
 let metrics={kind:k,format,games,w:[0,0],longest:0,events:{},stats:{},min:1e9,max:0,size:0};
 for(let j=0;j<games;j++){
  let avatars=['frog','pink','little','soy','mouse'];
  const g=N.start(k,j%2,[avatars[j%5],avatars[(j+3)%5]],format);
  let current='',dead=false,soft,hard,x,z,last=0,lag,served=0;
  for(let i=0;i<680000&&!g.end;i++){
   const who=g.turn,sign=1-who*2;
   const act=key=>N.action(g,who,{key,serial:g.serial});
   if(g.phase!=='point'&&i%4===0){
    let a=g.serial+'|'+g.rally;
    if(a!==current){
     current=a;dead=random()<(k==='volleyball'&&!g.fly?.over?.02:.108);
     soft=random()<.19;hard=random()<.39;x=(random()-.5)*2;z=(random()-.5)*1.92;
     lag=.14+random()*.142
    }
    if(g.phase==='serve'){
     N.steer(g,who,{x,z});act(soft?'soft':hard?'smash':'main');served++;
    }else if(!dead&&g.liveTime>lag){
     if(N.readBlock(g,1-who)>=0&&random()<.055)N.action(g,1-who,{serial:g.serial,key:'smash'});
     const f=N.forecast(g),p=g.p[g.control[who]];
     A([f.x,f.z,f.time,f.in].every(Number.isFinite));
     const dx=f.x-p.x-.061*p.vx,dz=f.z-p.z-.061*p.vz,m=Math.max(.232,Math.hypot(dx,dz));
     N.steer(g,who,{x:sign*dx/m,z:sign*dz/m});
     if(k==='volleyball'&&f.block&&random()<.28)act('smash');
     else if(f.soon&&f.in<.103){
      N.steer(g,who,{x,z});
      act(k==='volleyball'&&g.touches<2?'main':soft?'soft':hard||k==='volleyball'?'smash':'main')
     }
    }
   }
   N.tick(g,1/90);
   if(last!==g.step){
    last=g.step;
    let txt=g.event.txt.split(' ')[0];
    if(!/^\d+$/.test(txt))metrics.events[txt]=(metrics.events[txt]||0)+1
   }
   if(i%26===0){
    A(g.s.every(x=>Number.isInteger(x)&&x>=0));
    A(g.p.every(p=>[p.x,p.z,p.yaw,p.up].every(Number.isFinite)&&p.z*(1-p.team*2)>0));
    A(g.control.every((num,t)=>g.p[num].team===t));
    A(g.touches<=3);A(Object.values(g.b).every(Number.isFinite));
    if(i%260===0)metrics.size=Math.max(metrics.size,JSON.stringify(N.view(g)).length)
   }
  }
  A(g.end,JSON.stringify([k,format,g.t,g.s,g.games,g.phase,g.event]));
  A.equal(g.total,g.stats[0].points+g.stats[1].points);
  const s=k==='tennis'&&format!==7?g.games:g.s;
  A(s[g.end.winner]>s[1-g.end.winner]);
  metrics.w[g.end.winner]++;
  metrics.longest=Math.max(g.run,metrics.longest);
  metrics.min=Math.min(metrics.min,Math.round(g.t));metrics.max=Math.max(metrics.max,Math.round(g.t));
  for(let stat of g.stats)for(const [key,n] of Object.entries(stat))metrics.stats[key]=(metrics.stats[key]||0)+n;
 }
 console.log(k,format,metrics.w,metrics.longest,metrics.min,metrics.max,metrics.stats);
 results.push(metrics)
}
fs.writeFileSync('net_league.json',JSON.stringify(results,null,2));
