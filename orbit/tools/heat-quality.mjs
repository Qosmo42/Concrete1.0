import {nr,nz,station} from '../../src/physics/steel-system.js'

// Geometry checks on the exported float32 field. Cell volume alone cannot
// identify a folded quadrilateral. Also test the two-by-two quadrature
// and the convex side of the diagonal used in the thermal triangles.
export function quality(sys){
  const q=sys.profile,R=sys.blank.radius,h=sys.h,r=sys.blank.bore
  let inside=Infinity,lo=0,hi=0,gauss=1e9,corner=1e9,thermal=1e9
  let coord=[]
  const cross=(i,j,k)=>(q[j]-q[i])*(q[k+1]-q[i+1])-(q[j+1]-q[i+1])*(q[k]-q[i])
  const f=(R-r)*sys.blank.height/nr/nz
  for(let y=0;y<=nz;y++){
    const a=station(0,y)
    inside=Math.min(inside,q[a])
    for(let x=0;x<=nr;x++){
      const i=station(x,y)
      lo=Math.max(lo,-q[i+1])
      hi=Math.max(hi,q[i+1]-h)
      if(x===nr||y===nz)continue
      const j=i+4,k=station(x+1,y+1),l=k-4
      const a=cross(i,j,l),b=cross(j,k,i),c=cross(k,l,j),d=cross(l,i,k)
      const min=Math.min(a,b,c,d),mean=.25*(a+b+c+d)
      const jac=mean+(min-mean)/Math.sqrt(3)
      const tri=Math.max(Math.min(a,c),Math.min(b,d))
      if(jac<gauss){gauss=jac;coord=[x,y]}
      if(min<corner)corner=min
      if(tri<thermal)thermal=tri
    }
  }
  const k=sys.q
  return {gauss:gauss/f,corner:corner/f,triangle:thermal/f,coord,lo,hi,inside,
    inner:[k[49],k[50]],outer:[k[47]-nr,k[48]-nr],div:k[33],bridge:k[54]}
}
