import {T} from '../../../src/core.js'

// The ray sampler only keeps one site where adjacent triangles share
// position, material and body. Expand to smooth attributes as time moves.
// Interpolation uses the very same interval when inspecting in reverse.
export function exposureChannels(data){
  const col=new Uint8Array(data.vertices.length/3*2)
  const attr=new T.BufferAttribute(col,2,true)
  attr.setUsage(T.DynamicDrawUsage)
  if(!data.light)return {attr,update(){}}
  const {blocked:rgb,frames,sites,meta}=data.light
  if(sites.length!==col.length/2)throw Error('表面照明数据与碎片不匹配')
  const stride=meta.vertices*2
  let prev=-1,from=-1,to=-1
  function update(f){
    if(f===prev)return
    prev=f
    let lo=0,hi=frames.length-1
    while(hi>lo+1){
      const k=(lo+hi)>>1
      if(frames[k]<=f)lo=k
      else hi=k
    }
    const t=Math.min(1,Math.max(0,(f-frames[lo])/(frames[hi]-frames[lo])))
    if(from===lo&&to===t)return
    from=lo;to=t
    let a=lo*stride,b=hi*stride
    for(let i=0;i<sites.length;i++){
      const k=sites[i]*2
      col[i*2]=.5+rgb[a+k]*(1-t)+rgb[b+k]*t
      col[i*2+1]=.5+rgb[a+k+1]*(1-t)+rgb[b+k+1]*t
    }
    attr.needsUpdate=true
  }
  return {attr,update}
}
