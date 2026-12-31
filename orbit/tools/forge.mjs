// Capture the hot compression kernel and the thermal/rigid oxide skin in one
// pass. Floating point data are left in their original solver units here.
import fs from 'node:fs'
import {fixture} from '../geometry/anvil-gap.js'
import {Drive} from '../../src/physics/drive.js'
import {plan} from './heat-profile.mjs'
import {quality} from './heat-quality.mjs'
import {Millscale} from '../../src/physics/millscale.js'
const tray=process.env.PRESS_TRAY
if(tray&&!/^[a-zA-Z0-9]+$/.test(tray))throw Error('Invalid staging area')
const base=tray?'proof/orbit/testing/'+tray+'/jobs':'proof/orbit'
const profile=process.env.HEAT||'ringK'
for(const seed of process.argv.slice(2).map(Number)){
  const dir=base+'/forge/'+seed+'/'
  fs.mkdirSync(dir,{recursive:true})
  const cracks=[],launch=[],hits=[]
  const tape={tool:seed===52?35.78:28.67,hz:3,count:seed===52?1716:657,min:1.46e-10,
    crack(f,t,strain,x,y,z){cracks.push([t,f.id,x,y,z,f.heat,strain])},
    launch(f,t,E){const {p,v}=f.free;launch.push([t,f.id,p.x,p.y,p.z,f.heat,E,v.x,v.y,v.z])},
    hit(f,t,E,face){const {p,v}=f.free;hits.push([t,f.id,p.x,p.y,p.z,f.heat,E,face,v.x,v.y,v.z])}
  }
  if(!process.env.OLD_HOT_SUPPORT)Object.assign(tape,fixture(tape.tool))
  const {model,sys}=plan(seed,profile,{advance:(s,p,d)=>mill.advance(s,p,d)})
  const mill=new Millscale(sys,tape)
  const check={minGauss:1,minTri:1,minRadius:Infinity,error:0,heat:0,balance:0,bridge:0,drop:0,lo:0,hi:0,widest:0,form:0,inner:Infinity}
  const records=[],reservoir=[]
  const packet=new Uint16Array(sys.w.memory.buffer,sys.w.storage(),sys.w.heatColumns())
  function storeHeat(force){
    sys.w.recordHeat(force)
    reservoir.push(Buffer.from(packet.slice().buffer))
  }
  storeHeat(0)
  function watch(s){
    storeHeat(s.force)
    const q=quality(sys)
    check.minGauss=Math.min(check.minGauss,q.gauss)
    check.minTri=Math.min(check.minTri,q.triangle)
    check.lo=Math.max(check.lo,q.lo);check.hi=Math.max(check.hi,q.hi)
    check.error=Math.max(check.error,sys.q[43])
    check.heat=Math.max(check.heat,sys.q[28])
    check.bridge=Math.max(check.bridge,sys.q[54])
    check.balance=Math.max(check.balance,Math.abs(sys.q[19]))
    check.widest=Math.max(check.widest,sys.q[3])
    check.form=Math.max(check.form,sys.set)
    check.minRadius=Math.min(check.minRadius,q.inside)
    check.inner=Math.min(check.inner,sys.q[52])
    const n=3*sys.q[45]
    records.push({top:s.dieRings?Array.from(s.dieRings):[],low:s.force>0?Array.from(sys.tractions.subarray(0,n)):[]})
  }
  const d=new Drive(model);d.setFeed(1);d.setLimit(199900);d.start()
  let t=performance.now()
  while(!d.finished&&d.state.i<2040){
    const s=d.step()
    watch(s)
    if(s.i%120===0)console.log(s.i,s.t,s.phase,s.pass,s.gap,Math.round(s.force),Math.round(s.oxideLost),Math.round(performance.now()-t))
    if(d.canSleep&&!d.finished)throw Error('Safety relief before dwell at '+s.gap)
  }
  if(!d.finished||d.history.length!==mill.strips.length)throw Error('Invalid trajectory')
  const frames=d.history.map(({i,t,gap,indent,widest,pass,phase,force,energy,peak,slipPower,formed,oxideCracks,oxideHits,scaleEnergy,oxideLost,topHeat,upsetRate,feed,lowBore,topBore,topRadius,bottomRadius,cold,hot,bulk,dieArea,elasticJ,plasticPower,slip,volume,upsetHeat})=>({i,t,gap,indent,widest,pass,phase,force,energy,peak,slipPower,formed,oxideCracks,oxideHits,scaleEnergy,oxideLost,topHeat,upsetRate,feed,lowBore,topBore,topRadius,bottomRadius,cold,hot,bulk,dieArea,elasticJ,plasticPower,slip,volume,upsetHeat}))
  if(check.error>1.e-6||check.minGauss<.169||check.minTri<.09||check.lo>.00005||check.hi>.00005||check.heat>.0005||check.bridge>.024||check.widest>43.6)throw Error(JSON.stringify(check))
  console.log(check)
  fs.writeFileSync(dir+'validation.json',JSON.stringify(check,null,2))
  fs.writeFileSync(dir+'taps.json',JSON.stringify({cracks,hits,launch}))
  fs.writeFileSync(dir+'radial.json',JSON.stringify([{top:[],low:[]},...records]))
  const events=d.events.filter(e=>e.kind!=='approach')
  fs.writeFileSync(dir+'track.json',JSON.stringify({fps:120,settings:sys.settings,stock:sys.blank,seed,frames,events,profile,tool:tape.tool,pace:tape.hz}))
  fs.writeFileSync(dir+'reservoir.u16',Buffer.concat(reservoir))
  fs.writeFileSync(dir+'strips.f32',Buffer.concat(mill.strips.map(a=>Buffer.from(new Float32Array([a.h,...a.rings,...a.caps,...a.heat]).buffer))))
  fs.writeFileSync(dir+'state.u16',Buffer.concat(mill.states.map(a=>Buffer.from(a.buffer))))
  if(sys.blank.bore)fs.writeFileSync(dir+'bore.f32',Buffer.concat(mill.strips.map(a=>Buffer.from(a.inner.buffer))))
  const buffers=[]
  let ptr=0
  const patches=mill.patches.map(f=>{
    const {x,y,j,t,theta,u,v,outline,start,radius,tint,thick,sx,sy,curl,turn,birth}=f
    const q={x,y,j,t,theta,u,v,outline,radius,tint,thick,sx,sy,curl,turn,area:f.area,flaw:f.flaw,mass:f.mass,sleep:f.free?.sleep,hidden:f.free?.hidden,birth:Number.isFinite(birth)?birth:1e7}
    if(f.poses?.length){
      q.packet=[ptr,ptr+f.poses.length]
      buffers.push(Buffer.from(new Float32Array(f.poses).buffer))
      ptr+=f.poses.length
    }
    return q
  })
  fs.writeFileSync(dir+'patches.json',JSON.stringify(patches))
  fs.writeFileSync(dir+'poses.f32',Buffer.concat(buffers))
  console.log(seed,frames.length,frames.at(-1).peak,frames.at(-1).energy,'patches',patches.length,'shed',mill.flakes,ptr/7)
}
