import {T} from '../../../src/core.js'
/**
 * Keep material on the same side of the piston as it passes around the
 * edge. Choosing the nearer of two independent projections leaves a long
 * diagonal connecting one face to the other. Adjacent points at the die
 * corner should converge to the same line, even as the load reverses.
 */
export function conformEdge(p,j,x,y,z,r2,radius,gap){
  const r=Math.sqrt(r2),inset=radius-r,over=y-gap
  // A point wholly on the underside has no lateral motion. Only share
  // the correction within the transition between the two support planes.
  const span=Math.min(over,inset)
  const t=Math.max(0,1-Math.abs(inset-over)/(.84+span*1.41))
  const shear=span*t*t*(3-2*t)
  if(over<=inset||r<.00001){
    const scale=r>1.e-5?1+(shear+.008*t)/r:1
    p[j]=x*scale;p[j+1]=gap-.002-.008*t;p[j+2]=z*scale
  }else{
    const scale=(radius+.012)/r
    p[j]=x*scale;p[j+1]=y-shear;p[j+2]=z*scale
  }
}

// Bisect only the long material edges. Adjacent faces share new vertices
// and keep their original winding. Topology stays fixed over the whole
// stroke and every material attribute follows the same barycentric map.
export function refineContact(g,rest,die,limit,passes=3,recompute=false,active=null){
  const base=rest.length/3,mids=[],points=Array.from(rest),limit2=limit*limit
  let index=g.index.array
  for(let k=0;k<passes;k++){
    const prev=points.length/3
    const seen=new Map(),out=[]
    function side(a,b){
      if(active&&a<base&&b<base&&!active[a]&&!active[b])return -1
      const i=a*3,j=b*3
      const x=points[i]-points[j],y=points[i+1]-points[j+1],z=points[i+2]-points[j+2]
      if(x*x+y*y+z*z<=limit2)return -1
      const key=a<b?a*prev+b:b*prev+a
      const existing=seen.get(key)
      if(existing!==undefined)return existing
      const at=points.length/3
      seen.set(key,at);mids.push(a,b)
      for(let t=0;t<3;t++)points.push((points[i+t]+points[j+t])*.5)
      return at
    }
    function two(a,b,c,u,v){
      out.push(a,u,c,u,b,v,u,v,c)
    }
    for(let j=0;j<index.length;j+=3){
      const a=index[j],b=index[j+1],c=index[j+2]
      const u=side(a,b),v=side(b,c),w=side(c,a)
      if(u>=0&&v>=0&&w>=0)out.push(a,u,w,b,v,u,c,w,v,u,v,w)
      else if(u>=0&&v>=0)two(a,b,c,u,v)
      else if(v>=0&&w>=0)two(b,c,a,v,w)
      else if(w>=0&&u>=0)two(c,a,b,w,u)
      else if(u>=0)out.push(a,u,c,u,b,c)
      else if(v>=0)out.push(b,v,a,v,c,a)
      else if(w>=0)out.push(c,w,b,w,a,b)
      else out.push(a,b,c)
    }
    if(!seen.size)break
    index=new Uint32Array(out)
  }
  if(!mids.length)return ()=>{}
  const ab=new Uint32Array(mids)
  g.setIndex(new T.BufferAttribute(index,1))
  const live=[]
  for(const [name,attr] of Object.entries(g.attributes)){
    const {array:src,itemSize:n}=attr
    const a=new src.constructor(n*points.length/3)
    attr.array=a;attr.count=a.length/n
    if(name==='normal'&&recompute)continue
    const fill=()=>{
      a.set(src)
      let q=src.length
      for(let i=0;i<ab.length;i+=2){
        let u=ab[i]*n,v=ab[i+1]*n
        for(let j=0;j<n;j++)a[q++]=(a[u++]+a[v++])*.5
      }
    }
    if(attr.usage===T.DynamicDrawUsage)live.push(fill)
    else fill()
  }
  const p=g.attributes.position.array
  return gap=>{
    for(const update of live)update()
    for(let i=base*3;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2],r2=x*x+z*z
      if(y>gap-.002&&r2<die*die)conformEdge(p,i,x,y,z,r2,die,gap-.002)
    }
  }
}
