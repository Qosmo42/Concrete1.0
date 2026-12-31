import fs from 'node:fs';
const base='proof/optical/copper/'+(process.env.CU_RECHECK?'revision/':'');
import {w,opt,f32} from './native.mjs';
const A=16,S=26,L=144,H=67.2,T=2.05,stop=+(process.argv[2]||6.3);
opt.set([A,S,4,L,H,T,66.91,stop,0,36.2,109,132000,.34,76,315,.54,169,8.9e-9,.373,.165,2050,.031,.42,1,15,.00187,.0036,.72,1,9810,0,1,5]);
w.init();
const q=f32(1,70),pose=f32(2,(A+2)*S*8),modes=f32(5,144);
const fps=30,step=240,frames=[],physics=[],events=[],cues=[];
const start=performance.now();
let firstYield=0,fold=0,pinch=0,release=0,lastGap=H,refuse=0;
function record(t,gap,phase) {
 const k=w.ring(0,0),tubeModes=Array.from(modes.subarray(0,k));w.snapshot();
 const id=frames.length;
 fs.writeFileSync(base+'cache/'+id+'.bin',Buffer.from(pose.buffer,pose.byteOffset,pose.byteLength));
 frames.push({t,gap,phase,force:q[1],peak:q[57],area:q[3],stress:q[1]/Math.max(.001,q[3]),energy:q[15]*.001,plasticWork:q[17],slipWork:q[18]+q[19],elastic:q[11]+q[14],contacts:q[7],width:q[36],tubeModes});
 if(id%10===0)console.log(id,t,gap,q[1],q[36],q[8],q[48],q[53],k,(performance.now()-start)/1000);
}
function event(kind,t,gain,label) {events.push({kind,t,gain,force:q[1],x:q[44],width:q[36]}); if(label)cues.push({t,label})}
function advance(from,to,t,dt,n=0) {
 const k=w.step(dt,H-to,0,0,n?25:18,n>=1?1:0);
 if(k<0&&n<8){
    ++refuse;const mid=(from+to)/2;
    advance(from,mid,t-dt/2,dt/2,n+1);advance(mid,to,t,dt/2,n+1);return;
 }
 if(k<0||!Number.isFinite(q[1]+q[36]+q[53])||q[8]>.72||q[26]<.40||q[53]>1e4)throw Error('bad step '+k+' t '+t+' gap '+to+' probes '+[q[1],q[8],q[26],q[53]]);
 if(!firstYield&&q[17]>.4) {firstYield=t;event('yield',t,.44)}
 if(!fold&&q[36]>H*1.14){fold=t;event('fold',t,.57,'管壁弯折')}
 if(!pinch&&to<13.8){pinch=t;event('pinch',t,.79,'侧翼收紧')}
 if(!release&&t>3.2&&to>from&&q[1]<.5){release=t;event('springback',t,.47)}
 physics.push({t,gap:to,force:q[1],q:Array.from(q.slice(0,63))});
}
for(let i=0;i<=128*8;i++){
 const t=i/step;
 let phase='down',gap=H+20*(1-i/96);
 if(i===96){event('contact',t,.55,'压头接触');phase='load'}
 if(i>96){
   let z=Math.min(1,(i-96)/(86*8));
   if(z>.88)z=.88+.12*(1-(1-(z-.88)/.12)**1.36);
   gap=H-(H-stop)*z;
   phase=z<1?'load':'dwell';
   if(i>102*8){
      const u=Math.min(1,(i-102*8)/(22*8));
      gap=stop+(H+20-stop)*u*u*(3-2*u);phase=u<1?'up':'settle';
   }
   if(!(gap>H&&lastGap>H))advance(lastGap,gap,t,1/step);
   if(i===98*8)event('bottom',t,.53,'压实');
   if(i===102*8)event('release',t,.55,'卸载回弹');
   lastGap=gap;
 }
 if(i%8===0)record(t,gap,phase);
}
console.log('peak',q[57],'work',q[15]*.001,'cuts',refuse,'events',events);
fs.writeFileSync(base+'track.json',JSON.stringify({fps,frames,events,cues,A,S,H,T,L,stop}));
fs.writeFileSync(base+'physics.json',JSON.stringify(physics));
