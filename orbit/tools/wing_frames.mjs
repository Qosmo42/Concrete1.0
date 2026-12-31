// Measure the formed lips from the WASM mesh that actually reaches
// the screen. This code runs at bake time, not in a shipping viewer.
import {build} from 'esbuild'
import {take} from './take.mjs'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const tray=process.env.PRESS_TRAY
const seed=process.argv[2]
if(!/^[a-zA-Z0-9]+$/.test(tray)||!/^(52|39)$/.test(seed))throw Error('Need a staged tower')
const dir=path.resolve('proof/orbit/testing/'+tray+'/jobs/bricks/'+seed)
const output=path.join(dir,'measure.mjs')
await build({stdin:{contents:"export {register} from './bricks.js'",resolveDir:path.resolve('orbit/src/subjects')},bundle:true,format:'esm',loader:{'.wasm':'binary'},outfile:output})
const {register}=await import(output)
const d=take('bricks-'+seed),m=d.meta,K=m.packing.start
delete m.splits
const shell=register(d)
const geo=shell.geometry
const {position,normal,origin,fatigue}=geo.attributes
function state(i){
  const gap=d.clock[i*4+1]
  return {i,t:i/m.sampleHz,gap,materialGap:gap}
}
const spans=[]
let base=0
for(let i=0;i<m.half;i++){
  const k=m.blocks[i>>1][0]*2+(i&1)
  const start=m.shapes.slice(0,k).reduce((s,x)=>s+x.n,0),n=m.shapes[k].n
  if(d.retained[i]){
    for(let j=1;j<=3;j++){
      let lo=n,end=0
      for(let v=0;v<n;v++){
        if(d.surface[start+v]>>6!==j)continue
        lo=Math.min(lo,v);end=Math.max(end,v+1)
      }
      assert(lo<end)
      for(let v=lo;v<end;v++)assert.equal(d.surface[start+v]>>6,j)
      spans.push({i,j,base:lo+base,count:end-lo,first:base,last:base+n})
    }
  }
  base+=n
}
const stat=path.join(dir,'lip-start.f32')
if(process.argv[3]!=='capture'){
  shell.pose(state(K))
  fs.writeFileSync(path.join(dir,'parts.json'),JSON.stringify(spans))
  fs.writeFileSync(stat,position.array)
  fs.writeFileSync(path.join(dir,'lip-rest.f32'),origin.array)
  console.log('Eligible',spans.length,position.count,K)
}else{
  const choices=JSON.parse(fs.readFileSync(path.join(dir,'slits.json'),'utf8'))
  const n=choices.reduce((sum,a)=>sum+spans[a.slot].count,0)
  const result=new Float32Array(6*n)
  let i=0
  const wear=new Float32Array(2*n)
  for(const a of choices){
    const {base:b,count:c}=spans[a.slot]
    shell.pose(state(a.frame))
    wear.set(fatigue.array.subarray(2*b,2*b+2*c),i/3)
    for(let v=b;v<b+c;v++)for(const src of [position,normal]){
      result.set(src.array.subarray(v*3,v*3+3),i)
      i+=3
    }
  }
  assert.equal(i,result.length)
  fs.writeFileSync(path.join(dir,'lip-frozen.f32'),result)
  fs.writeFileSync(path.join(dir,'lip-wear.f32'),wear)
  console.log('Cuts',choices.length,'points',n)
}
