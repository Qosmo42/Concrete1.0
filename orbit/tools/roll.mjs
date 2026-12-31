// Cold-form a tube under a free-spinning roll. The carriage stroke is
// prescribed, the nip height, slip and wheel rotation are solved together.
import fs from 'node:fs'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
const out='proof/orbit/copper/'+(process.env.TEST||'72')
const cache=out+'/native/'
fs.mkdirSync(cache,{recursive:true})
// Retain the bore contact constraint while withdrawing the carriage.
const tool=fs.readFileSync('solver/copper-tool.h','utf8').replace('self=min(gap,rest)<19.;','self=self||min(gap,rest)<19.;')
if(!tool.includes('self=self||'))throw Error('Tube unloading source mismatch')
fs.writeFileSync(cache+'copper-tool.h',tool)
for(const file of ['copper.cpp','copper-modes.h']) fs.copyFileSync('solver/'+file,cache+file)
execFileSync('clang++',['-std=c++20','-O3','-mcpu=native','-bundle','-undefined','dynamic_lookup','-I',path.resolve(process.execPath,'../../include/node'),'-I',cache,'-I','solver','optical/copper/native.cpp','-o',cache+'roller.node'])
const run=createRequire(import.meta.url)(path.resolve(cache+'roller.node'))
const f32=(id,n)=>new Float32Array(run(0,id,4*n)),opt=new Float64Array(run(0,0,8*64))
const A=+(process.env.A||34),S=+(process.env.S||30),sx=+(process.env.SX||3),ss=+(process.env.SS||4)
const H=67.2,T=2.05,stop=+(process.env.STOP||7.24),L=183,span=91,R=36.2
if(A>40||A<5||S>36||S<6||(A*sx+1)*(S*ss+1)>13189)throw Error('Unsupported shell')
opt.set([A,S,ss,L,H,T,66.91,stop,span,R,95,132000,.34,76,315,.54,169,8.9e-9,.373,.165,+(process.env.K||5380),.031,.42,1,15,.00187,.0036,.72,0,9810,0,1,sx])
run(1)
const q=f32(1,70),pose=f32(2,(A+2)*S*8),modes=f32(5,144)
const fps=120,sub=+(process.env.SUB||4),rate=fps*sub,begin=48,pass=+(process.env.PASS||132),end=begin+4*pass,dwell=end+17,rise=dwell+101,total=rise+41
const start=performance.now()
const frames=[],events=[],physics=[],cues=[],summary={retries:0,penetration:0,residual:0,minJ:1,iterations:0,maxSpeed:0}
const file=fs.openSync(out+'/pose.bin','w')
const mark=(kind,t,label)=>{
  events.push({kind,t,x:q[31],force:q[1]})
  if(label)cues.push({t,label})
}
function sample(t,gap,x){
  run(2);fs.writeSync(file,Buffer.from(pose.buffer,pose.byteOffset,pose.byteLength))
  const f=frames.length
  const k=f%2===0?run(3,Math.round(x*100/L),t>dwell/fps?2:0):0
  const energy=(q[15]+q[16])*.001
  const frame={t,gap,force:q[1],peak:q[57],energy,x,angle:q[29],surface:q[30],travel:q[32],side:q[6],width:q[36],wall:q[35],bed:q[19],slide:q[18],work:q[17],stopper:q[49],stick:q[47],spot:q[44],speed:q[22],modes:Array.from(modes.subarray(0,k))}
  for(const v of Object.values(frame))if(typeof v==='number'&&!Number.isFinite(v))throw Error('Non-finite controller')
  frames.push(frame)
  if(f%24===0||f===total)console.log(f,'t,gap,x,force,J,span,pen,err,Hz,elapsed',...[t,gap,x,q[1],energy,q[36],q[8],q[53],k,(performance.now()-start)*.001].map(v=>Math.round(v*1000)*.001))
}
const travel=u=>-span*Math.cos(4*Math.PI*u)
const depth=u=>(H-stop)*u
let contact=false,yielding=false,pinch=false,releaseH=stop
function advance(dt,t,prev,target,x0,x,stiff,depth=0){
  const n=run(4,dt,target,x,stiff,depth?27:20,depth>=4?1:0)
  if(n<0&&depth<7){
    summary.retries++
    const mid=(prev+target)/2,half=(x+x0)/2
    advance(.5*dt,t-dt*.5,prev,mid,x0,half,stiff,depth+1)
    advance(.5*dt,t,mid,target,half,x,stiff,depth+1)
    return
  }
  if(n<0||!Number.isFinite(q[1]+q[36]+q[53])||q[8]>.68||q[26]<.42||q[53]>4300)throw Error('bad step '+n+' t '+t+' target '+target+' probes '+[q[1],q[8],q[26],q[53]])
  summary.iterations+=n
  summary.penetration=Math.max(summary.penetration,q[8]);summary.residual=Math.max(summary.residual,q[53])
  summary.minJ=Math.min(summary.minJ,q[26]);summary.maxSpeed=Math.max(summary.maxSpeed,q[22])
  if(!contact&&q[1]>1){contact=true;mark('contact',t,'辊轮触管')}
  if(!yielding&&q[17]>.28){yielding=true;mark('yield',t)}
  if(!pinch&&q[47]>25){pinch=true;mark('pinch',t)}
  physics.push([t,...q.slice(1,63)])
}
for(let i=0;i<=total*sub;i++){
  const f=i/sub,t=f/fps
  let gap=H+24*(1-f/begin),x=-span
  if(f>begin&&f<=dwell){
    const u=Math.min(1,(f-begin)/(4*pass)),prior=Math.min(1,(f-1/sub-begin)/(4*pass))
    x=travel(u)
    advance(1/rate,t,depth(prior),depth(u),travel(prior),x,18640)
    gap=H-q[33]
    if(f===begin+pass)mark('reverse',t,'第一次换向')
    if(f===begin+pass*2)mark('reverse',t,'二次辊压')
    if(f===begin+pass*3)mark('reverse',t,'末道换向')
    if(f===end)mark('bottom',t,'辊至左端')
    if(f===dwell){releaseH=gap;mark('release',t,'回程')}
  }else if(f>dwell){
    const lift=f=>{const u=Math.min(1,(f-dwell)/(rise-dwell));return releaseH+(H+24-releaseH)*u*u*(3-2*u)}
    gap=lift(f)
    advance(1/rate,t,H-lift(f-1/sub),H-gap,x,x,0)
    if(f===rise)mark('home',t)
  }
  if(i%sub===0)sample(t,gap,x)
}
fs.closeSync(file)
const src={A,S,H,T,L,R,span,ss,sx,stop,fps,rate,frames,events,cues,summary}
fs.writeFileSync(out+'/track.json',JSON.stringify(src))
fs.writeFileSync(out+'/physics.json',JSON.stringify(physics))
console.log(out,events,summary)
