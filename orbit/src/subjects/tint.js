import {T,mesh} from '../../../src/core.js'
import {rigidBodies} from './fragments.js'
import wasm from '../../geometry/tint.wasm'

let module
function paper(data,frames,target){
  const {meta,page,sleeve,paperShape,tables}=data
  const width=tables.sleeve.shape[1]
  // Unpack each strip separately. The sheets have their own time samples.
  const sets=meta.strips.map(([base,n],k)=>{
    const [first,length,pos]=meta.sheetKeys[k],step=n*width*3
    const last=first+length-1
    const id=sleeve[8*base*width]
    return {id,first,last,pos,step,to:base*width*3}
  })
  if(!data.unfolded){
    for(const {pos,step,first,last} of sets){
      const end=pos+(last-first+1)*step
      for(let i=pos+step;i<end;i++)paperShape[i]+=paperShape[i-step]
    }
    data.unfolded=true
  }
  return ()=>{
    for(const piece of sets){
      const {id,first,last,pos,step,to}=piece
      const f=frames[id]
      let a=first,b=last
      while(b-a>1){
        const k=(a+b)>>1
        if(page[k]<=f)a=k;else b=k
      }
      const w=Math.min(1,Math.max(0,(f-page[a])/(page[b]-page[a])))
      let start=pos+(a-first)*step
      for(let i=to;i<to+step;i++,start++){
        const x=paperShape[start]
        target[i]=(x+w*(paperShape[start+step]-x))*.008
      }
    }
  }
}
export function coat(stage,data,{material,sections}){
  module??=new WebAssembly.Module(wasm)
  const kernel=new WebAssembly.Instance(module).exports
  const {meta,tables,slice,sleeve,deform}=data
  const view=(id,type,size)=>new type(kernel.memory.buffer,kernel.slot(id),size)
  const floats=(k,size)=>view(k,Float32Array,size)
  const pose=rigidBodies(data),m=pose.matrices,total=pose.count
  const frames=new Float32Array(total)
  const bones=floats(0,16*total)
  floats(1,slice.length).set(slice)
  const strips=meta.strips.flat()
  view(2,Int32Array,strips.length).set(strips)
  floats(3,sleeve.length).set(sleeve)
  const [rows,cols]=tables.sleeve.shape
  const cover=paper(data,frames,floats(4,3*rows*cols))
  const count=kernel.create(total,meta.strips.length,rows,cols,meta.die,meta.seconds)
  if(!count)throw Error('纸套网格过大')
  const geometry=new T.BufferGeometry()
  function add(name,slot,n,dynamic=false){
    const attr=new T.BufferAttribute(floats(slot,count*n),n)
    if(dynamic)attr.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,attr)
    return attr
  }
  const vertex=add('position',6,3,true),norm=add('normal',7,3,true),stress=add('state',8,2,true)
  add('coord',9,3);add('sampleUV',10,4);add('region',12,1)
  sections.value=new T.DataTexture(floats(13,total*18*16),72,total,T.RGBAFormat,T.FloatType)
  const full=kernel.length(0),shadow=kernel.length(1)
  const indices=new Uint32Array(full+shadow)
  indices.set(view(5,Uint32Array,full))
  indices.set(view(11,Uint32Array,shadow),full)
  geometry.setIndex(new T.BufferAttribute(indices,1))
  geometry.setDrawRange(0,full)
  const part=mesh(stage.rig.piece,geometry,material)
  const hide=new T.Mesh(geometry,new T.MeshBasicMaterial({side:material.side,colorWrite:false}))
  hide.renderOrder=-3;stage.rig.piece.add(hide)
  part.frustumCulled=hide.frustumCulled=false
  const last=tables.motion.shape[0]-1,r=tables.deform.scale
  let prior=-1,h=-1,version=-1
  function draw(s){
    const times=s.detached?.part
    const v=s.detached?.version??-1
    if(prior===s.i&&h===s.gap&&v===version)return
    prior=s.i;h=s.gap;version=v
    for(let i=0;i<total;i++){
      frames[i]=Math.min(last,times&&times[i]>=0?times[i]*meta.sampleHz:s.i)
    }
    pose.sample(s.i,frames)
    for(let j=0;j<total;j++){
      const f=frames[j],a=Math.floor(f),t=f-a
      const p=(a*total+j)*5,q=(Math.min(a+1,last)*total+j)*5
      const get=i=>(deform[p+i]+t*(deform[q+i]-deform[p+i]))*r[i]
      const A=get(0),B=get(1),C=get(2),D=get(3)
      const u=j*16
      for(let k=0;k<3;k++){
        const d=12*j+4*k
        bones[u+k]=m[d]*A+m[d+2]*D
        bones[u+k+3]=m[d+1]*B
        bones[u+k+6]=m[d]*D+m[d+2]*C
        bones[u+k+9]=m[d+3]
      }
      bones[u+12]=get(4);bones[u+13]=f/meta.sampleHz;bones[u+14]=pose.active[j]
    }
    cover();kernel.update(s.gap);sections.value.needsUpdate=true
    vertex.needsUpdate=norm.needsUpdate=stress.needsUpdate=true
  }
  return {draw,indirect(q){
    hide.visible=!q
    if(q)geometry.setDrawRange(full,shadow)
    else geometry.setDrawRange(0,full)
  }}
}
