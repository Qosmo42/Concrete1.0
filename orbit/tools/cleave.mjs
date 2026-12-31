// Bisect a convex glass fragment in material coordinates. Keep exterior
// polygons; close each exposed surface with a flat, oppositely wound fan.
import {Vector3,Quaternion} from 'three'
const modulo=(n,m)=>n-m*Math.floor(n/m)
export function divide(o,index){
  const {body:b,s,i}=o
  if(!b||!s.surface||(s.level||0)>=6)return null
  const rot=new Quaternion().copy(b.rotation())
  const u=modulo(i*1237.47+index*3571.11,5.71)
  const slope=(s.level||0)<3?.23:.126
  const normal=new Vector3(slope*Math.cos(u),1,slope*Math.sin(u)).normalize().applyQuaternion(rot.invert())
  const triangles=s.surface,out=[[],[]],split=[]
  const verts=[],projection=[]
  for(let i=0;i<triangles.length;i+=3){
    const point=new Vector3().fromArray(triangles,i)
    verts.push(point);projection.push(point.dot(normal))
  }
  let lo=Infinity,hi=-Infinity
  for(const v of projection){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  const plane=lo+(hi-lo)*(.5+.091*Math.sin(2.49*u))
  for(let j=0;j<verts.length;j+=3){
    const a=[verts[j],verts[j+1],verts[j+2]]
    const v=[projection[j]-plane,projection[j+1]-plane,projection[j+2]-plane]
    for(let half=0;half<2;half++){
      const sign=half?-1:1,row=[]
      for(let k=0;k<3;k++){
        const next=(k+1)%3,f=v[k],g=v[next]
        if(sign*f<=0)row.push(a[k])
        if((f>0)!==(g>0)){
          const q=a[k].clone().lerp(a[next],f/(f-g))
          row.push(q)
          if(!half&&!split.some(p=>p.distanceToSquared(q)<.000000001))split.push(q)
        }
      }
      for(let k=1;k<row.length-1;k++)out[half].push(row[0],row[k],row[k+1])
    }
  }
  if(split.length<3||!out[0].length||!out[1].length)return null
  const mid=split.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(split.length)
  const t=new Vector3(Math.abs(normal.x)<.76?1:0,0,Math.abs(normal.x)<.76?0:1).cross(normal).normalize()
  const m=normal.clone().cross(t)
  const getAngle=p=>Math.atan2(p.dot(m)-mid.dot(m),p.dot(t)-mid.dot(t))
  split.sort((a,b)=>getAngle(a)-getAngle(b))
  const count=split.length
  for(let k=0;k<count;k++){
    const p=split[k],q=split[(k+1)%count]
    out[0].push(mid,p,q);out[1].push(mid,q,p)
  }
  const base={first:index,parent:i,spin:[0,0,0],level:(s.level||0)+1,shrink:s.shrink,mu:s.mu,e:s.e,density:s.density,cap:count,shard:s.shard}
  return out.map((triangle,h)=>{
    const localCenter=triangle.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(triangle.length)
    const points=[],surface=[],unique=new Set()
    let extent=0
    for(const vertex of triangle){
      const p=vertex.clone().sub(localCenter)
      surface.push(p.x,p.y,p.z)
      const code=[p.x,p.y,p.z].map(q=>Math.round(q*1e5)).join('/')
      if(unique.has(code))continue
      unique.add(code)
      extent=Math.max(extent,p.length())
      points.push(p.x*s.shrink,p.y*s.shrink,p.z*s.shrink)
    }
    const velocity=t.clone().multiplyScalar((h?1:-1)*(106+48*Math.cos(u)))
    velocity.addScaledVector(m,(h?1:-1)*87)
    return {...base,p:localCenter.toArray(),v:velocity.toArray(),surface,points,extent}
  })
}
