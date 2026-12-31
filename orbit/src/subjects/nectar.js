import {T} from '../../../src/core.js'
import code from '../../geometry/nectar.wasm'

let module
// Two volumes cover the chamber and the separate space beneath the die.
// The millimetre transform is also used by the light integration shader.
export function opticalField(n,y,dx,floor,exposure) {
  const w=new WebAssembly.Instance(module??=new WebAssembly.Module(code)).exports
  const mem=w.memory.buffer
  const a=new Uint8Array(mem,w.data(),4*n*y*n)
  const map=new T.Data3DTexture(a,n,y,n)
  map.format=T.RGBAFormat;map.type=T.UnsignedByteType
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true
  const texel=new T.Vector3(1/(n*dx),1/(y*dx),1/(n*dx))
  const sites=new Float32Array(mem,w.sites(),240000),color=new Float32Array(mem,w.absorb(),240000)
  const uniforms={medium:{value:map},scaled:{value:texel},floorY:{value:floor}}
  function project(count){
    if(w.draw(count,n,y,n,dx,floor,exposure)<0)throw Error('糖体光学范围不足')
    map.needsUpdate=true
  }
  return {uniforms,sites,color,project,dispose(){map.dispose()}}
}

export function bearField(data,field){
  const {hues,meta,centres}=data
  for(let j=0;j<centres.length;j+=3){
    const i=4*j/3,b=Math.floor(j/(3*meta.particleCount))
    const tint=meta.palette[hues[b]]
    for(let k=0;k<3;k++)field.color[i+k]=absorption(tint[k])
    field.color[i+3]=1
  }
  return function(a,b,scale,t){
    const src=field.sites
    for(let j=0;j<centres.length;j+=3){
      const i=4*j/3
      for(let k=0;k<3;k++)src[i+k]=centres[j+k]+(a[j+k]+t*(b[j+k]-a[j+k]))*scale
      src[i+3]=src[i+1]<=meta.plate+.043?.22:3.037
    }
    field.project(centres.length/3)
  }
}
function absorption(v){return Math.min(1.,.073-.313*Math.log(Math.max(9,v)/255.))}
export function lineField(data,field){
  const {dye,tables}=data
  const [n,h,w]=tables.dye.shape
  // Interpolate the transverse mean extinction over the length of a strand.
  const rows=new Float32Array(n*h*3)
  for(let j=0;j<n*h;j++){
    for(let i=0;i<w;i++)for(let c=0;c<3;c++)rows[j*3+c]+=absorption(dye[4*(j*w+i)+c])/w
  }
  const {sites,color}=field
  let count=0
  return {add(l,p,r,s,ds){
    if(r<.34||ds<=.001)return
    const id=4*count++,row=(h-1)*s/l.end,k=l.i*h+Math.floor(row),u=row-Math.floor(row)
    const hi=Math.min(k+1,(l.i+1)*h-1)
    p.toArray(sites,id)
    sites[id+3]=1.41*r
    const mass=1.221*ds/r
    for(let j=0;j<3;j++)color[id+j]=mass*(rows[3*k+j]*(1-u)+rows[3*hi+j]*u)
    color[id+3]=mass
  },update(){
    if(count)field.project(count)
    count=0
  }}
}
