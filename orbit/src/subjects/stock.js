import {T,TAU,mesh,clamp} from '../../../src/core.js'
import code from '../../geometry/cast.wasm'

import {bearField} from './nectar.js'
let module
function palette(meta,k){
  return new T.Color().setRGB(...meta.palette[k].map(a=>a/255),T.SRGBColorSpace)
}
export function gummies(root,data,material,medium){
  const extinction=bearField(data,medium)
  const {meta,cast,faces,restPose,weights,groups,gel,hues,tables}=data
  const n=cast.length/3,m=meta.bearCount,count=n*m
  const wasm=new WebAssembly.Instance(module??=new WebAssembly.Module(code)).exports
  const g=new T.BufferGeometry(),mem=wasm.memory.buffer
  function add(k,n,address=null,live=false){
    const a=address===null?new Float32Array(n*count):new Float32Array(mem,address,n*count)
    const attr=new T.BufferAttribute(a,n);g.setAttribute(k,attr)
    if(live)attr.setUsage(T.DynamicDrawUsage)
    return attr
  }
  const p=add('position',3,wasm.positions(),true),dir=add('normal',3,wasm.normals(),true)
  const coord=add('sugarCoord',3).array,color=add('colour',3).array
  const rest=new Float32Array(mem,wasm.ref(),3*count)
  const index=new Uint32Array(m*faces.length)
  const k=meta.particleCount*m*3
  const a=new Int16Array(mem,wasm.bottom(),k),b=new Int16Array(mem,wasm.top(),k)
  new Uint16Array(mem,wasm.index(),faces.length).set(faces)
  new Uint16Array(mem,wasm.basis(),groups.length).set(groups)
  new Float32Array(mem,wasm.weights(),weights.length).set(weights)
  for(let j=0;j<m;j++){
    const v=j*n,z=restPose.subarray(12*j,12*j+12)
    const ink=palette(meta,hues[j])
    for(let w=0;w<cast.length;w+=3){
      const x=cast[w],y=cast[w+1],u=cast[w+2]
      for(let c=0;c<3;c++){
        const t=c*4,at=v*3+w+c
        rest[at]=z[t]*x+z[t+1]*y+z[t+2]*u+z[t+3]
        coord[at]=cast[w+c]+(c===0?j*15.221:0)
      }
      ink.toArray(color,3*v+w)
    }
    for(let i=0;i<faces.length;i++)index[faces.length*j+i]=v+faces[i]
  }
  g.setIndex(new T.BufferAttribute(index,1))
  const item=mesh(root,g,material)
  item.frustumCulled=false
  let ceiling=-1,previous=-1,previousFrame=-1
  return s=>{
    const t=clamp((s.i-meta.initial)/meta.skinStep,0,tables.gel.shape[0]-1)
    if(t===previous&&ceiling===s.gap)return
    previous=t;ceiling=s.gap
    const i=t|0
    if(previousFrame!==i){
      const j=Math.min(i+1,tables.gel.shape[0]-1)
      a.set(gel.subarray(k*i,k*(i+1)))
      b.set(gel.subarray(k*j,k*(j+1)))
      previousFrame=i
    }
    extinction(a,b,tables.gel.scale[0],t-i)
    if(wasm.draw(m,meta.particleCount,n,meta.weightCount,faces.length/3,tables.gel.scale[0],t-i,
       meta.die-.024,meta.plate+.006,s.gap-.016)<0)throw Error('软糖网格超出预期范围')
    p.needsUpdate=dir.needsUpdate=true
  }
}
export function layers(root,data,material){
  const {meta,shelf,tables}=data
  const n=meta.rings,b=meta.palette.length,r=meta.die-.018
  const positions=[],uv=[],face=[],colors=[],tag=[]
  for(let j=0;j<b;j++){
    const col=palette(meta,j)
    let last=-1
    const ring=(T,rho,offset,frac)=>{
      const start=positions.length/3
      for(let i=0;i<n;i++){
        const a=TAU*i/n,x=rho*Math.sin(a),z=rho*Math.cos(a)
        positions.push(x,0,z);uv.push(x,13.7*j+T*9.4,z);colors.push(col.r,col.g,col.b)
        tag.push({T,offset,frac,j,i})
        if(last>=0){
          const k=(i+1)%n
          face.push(last+i,last+k,start+i,start+i,last+k,start+k)
        }
      }
      last=start
    }
    ring(0.,0,0,0);ring(0.,r*.71,0,.41);ring(0.,r-.61,0,1)
    ring(0.,r-.18,.134,1);ring(0.,r,.413,1)
    ring(.5,r,0,1)
    ring(1.,r,-.413,1);ring(1.,r-.18,-.134,1)
    ring(1.,r-.61,0,1);ring(1.,r*.71,0,.41);ring(1.,0.,0,0)
  }
  const g=new T.BufferGeometry()
  const pos=new T.Float32BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',pos)
  g.setAttribute('sugarCoord',new T.Float32BufferAttribute(uv,3))
  g.setAttribute('colour',new T.Float32BufferAttribute(colors,3))
  g.setIndex(face)
  const m=mesh(root,g,material);m.frustumCulled=false
  const bands=new Float32Array(n*b),average=new Float32Array(b)
  let ceiling=-1,previous=-1
  return s=>{
    const t=clamp((s.i-meta.initial)/meta.skinStep,0,tables.shelf.shape[0]-1)
    if(t===previous&&ceiling===s.gap)return
    previous=t;ceiling=s.gap
    const k=Math.floor(t),u=t-k,x=k*n*b,z=Math.min(shelf.length-b*n,x+b*n)
    average.fill(0)
    for(let j=0;j<b*n;j++){
      const v=(shelf[x+j]+(shelf[z+j]-shelf[x+j])*u)*tables.shelf.scale
      bands[j]=Math.min(s.gap-.007,v)
      average[j%b]+=bands[j]/n
    }
    for(let k=0;k<tag.length;k++){
      const {T,offset,frac,i,j}=tag[k]
      const lo=j===0?meta.plate+.007:average[j-1]*(1.-frac)+frac*bands[i*b+j-1]
      const hi=average[j]*(1.-frac)+frac*bands[i*b+j]
      pos.array[3*k+1]=lo+T*(hi-lo)+offset*clamp((hi-lo)*.977)
    }
    pos.needsUpdate=true;g.computeVertexNormals()
  }
}
