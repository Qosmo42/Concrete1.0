// Area-weighted normals on the current, deformed surface. The mesh stays in
// one interleaved topology so the renderer never reallocates vertex buffers.
import {T} from '../../../src/core.js'
export function dynamicSurface(g,bounds=310){
  const face=g.index.array,pat=g.attributes.position,nat=g.attributes.normal
  const p=pat.array,n=nat.array
  pat.setUsage(T.DynamicDrawUsage);nat.setUsage(T.DynamicDrawUsage)
  g.boundingSphere=new T.Sphere(new T.Vector3(),bounds)
  return (normalize=true)=>{
    n.fill(0)
    for(let k=0;k<face.length;k+=3){
      const a=face[k]*3,b=face[k+1]*3,c=face[k+2]*3
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
      const i=y*w-z*v,j=z*u-x*w,l=x*v-y*u
      n[a]+=i;n[a+1]+=j;n[a+2]+=l
      n[b]+=i;n[b+1]+=j;n[b+2]+=l
      n[c]+=i;n[c+1]+=j;n[c+2]+=l
    }
    if(normalize)for(let k=0;k<n.length;k+=3){
      const x=n[k],y=n[k+1],z=n[k+2],r=1/(Math.sqrt(x*x+y*y+z*z)||1)
      n[k]=x*r;n[k+1]=y*r;n[k+2]=z*r
    }
    pat.needsUpdate=nat.needsUpdate=true
  }
}
export function live(g,n=240){
  if(!g.attributes.normal)g.setAttribute('normal',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3))
  return dynamicSurface(g,n)
}
export function keyed(take,key,emit){
  const a=take[key],table=take.tables[key],n=table.shape[0]
  const stride=a.length/n,width=table.shape.at(-1),scale=Array.isArray(table.scale)?table.scale:Array(width).fill(table.scale||1)
  let last=-1
  const record=new Float64Array(width)
  return function update(state,after=null){
    if(last===state.i)return
    last=state.i
    const f=Math.min(Math.floor(last),n-1),fraction=last-f
    let a0=f*stride,b0=Math.min(a0+stride,a.length-stride)
    for(let j=0;j<stride/width;j++){
      for(let i=0;i<width;i++,a0++,b0++){
        const x=a[a0]
        record[i]=(x+fraction*(a[b0]-x))*scale[i]
      }
      emit(j,record,state)
    }
    if(after)after(state)
  }
}
